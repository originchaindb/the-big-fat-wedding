// OriginChainDB client over HTTP.
//
//   const db = createDb({ url, token })    // the address and key of one database: OC_URL and OC_TOKEN
//   await db.init()
//   await db.find('items', { wedding_id }, { limit, orderBy: 'rev' })     // '-rev' = newest first
//   await db.tx(async (t) => { const w = await t.get('weddings', id); t.put('weddings', { ...w, rev: w.rev + 1 }) })
//
// The function given to tx() can run up to 5 times, so it must only read and write through `t`.
// One transaction holds at most 4096 writes. Errors are DbError with a `code`:
//   unique (another row has this value), conflict (still busy after 5 tries), bad_row, too_many,
//   unavailable (try later), unknown_outcome (a commit that may or may not have been saved), refused.
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const DIR = new URL('../db/', import.meta.url);
const PAGE = 1000, MAX_WRITES = 4096, TX_TRIES = 5, TRIES = 3, WAKE_TRIES = 8, PARALLEL = 16;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const backoff = (n, base = 100) => sleep(base * 2 ** n * (0.5 + Math.random()));

export class DbError extends Error {
  constructor(code, message, status, body) { super(message); this.name = 'DbError'; this.code = code; this.status = status; Object.defineProperty(this, 'body', { value: body }); }
}

// Reads only the parts of a manifest this app uses.
export function parseManifest(toml) {
  const m = { columns: [], indexes: [] };
  let at = m;
  for (const raw of toml.split('\n')) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    if (line[0] === '[') {
      const list = line === '[[columns]]' ? m.columns : line === '[[indexes]]' ? m.indexes : null;
      at = {}; list?.push(at); continue;
    }
    const kv = /^(\w+)\s*=\s*(.+)$/.exec(line);
    if (kv) try { at[kv[1]] = JSON.parse(kv[2]); } catch { /* a value this app does not use */ }
  }
  m.id = `${m.namespace}.${m.table}`;
  return m;
}

export function loadManifests(dir = DIR) {
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.toml')).map((f) => [f.slice(0, -5), readFileSync(new URL(f, dir), 'utf8')]));
}

// A free database answers 30 requests a second, and 60 at once. We stay a little below that and wait our turn, instead of being refused.
export function pacer({ rate, burst }, now = () => performance.now(), wait = sleep) {
  let left = burst, at = now(), line = Promise.resolve();
  return () => (line = line.then(async () => {
    left = Math.min(burst, left + (now() - at) / 1000 * rate); at = now();
    if (left < 1) { await wait((1 - left) / rate * 1000); left = Math.min(burst, left + (now() - at) / 1000 * rate); at = now(); }
    left--;
  }));
}
const FREE = /\.free\.originchain\.ai$/, FREE_PACE = { rate: 25, burst: 50 };

export function createDb({ url: address, token, manifests = loadManifests(), fetch = globalThis.fetch, timeout, pace }) {
  if (!address || !token) throw new Error('This app is not linked to a database. Run: npm start');
  const url = new URL(address), free = FREE.test(url.hostname), limit = pace === undefined ? (free ? FREE_PACE : null) : pace, turn = limit ? pacer(limit) : null;
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('OC_URL must start with https:// so the key stays private');
  timeout ??= free ? 25_000 : 10_000;   // a free database sleeps when nobody uses it, and needs some seconds to wake up
  const base = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  const tables = Object.fromEntries(Object.entries(manifests).map(([name, toml]) => {
    const m = parseManifest(toml);
    return [name, { ...m, toml, cols: Object.fromEntries(m.columns.map((c) => [c.name, c])), indexed: new Set(['id', ...m.indexes.map((i) => i.columns[0])]) }];
  }));

  const table = (name) => { if (!Object.hasOwn(tables, name)) throw new DbError('bad_row', `Unknown table ${name}`); return tables[name]; };
  const checkId = (id) => { if (typeof id !== 'string' || !id || id === '.' || id === '..') throw new DbError('bad_row', 'A row id must be a non-empty string'); return id; };
  const checkValue = (t, k, v) => {
    const c = Object.hasOwn(t.cols, k) && t.cols[k];
    if (!c) throw new DbError('bad_row', `${t.table} has no column ${k}`);
    if (c.ty === 'str' ? typeof v !== 'string' : !Number.isSafeInteger(v)) throw new DbError('bad_row', `${t.table}.${k} must be a ${c.ty === 'str' ? 'string' : 'whole number'}`);
  };
  const checkRow = (t, row) => {
    checkId(row?.id);
    const out = {};
    for (const [k, v] of Object.entries(row)) { if (v === null || v === undefined) continue; checkValue(t, k, v); out[k] = v; }
    for (const c of t.columns) if (c.required && !(c.name in out)) throw new DbError('bad_row', `${t.table}.${c.name} is needed`);
    return out;
  };
  // A NULL cell comes back as an absent key, and the engine may add its own keys.
  const shape = (t, row) => Object.fromEntries(t.columns.map((c) => [c.name, row[c.name] ?? null]));

  function toError(status, body, what) {
    const constraint = body?.error === 'constraint_violation' && body.constraint;
    const code = constraint === 'unique' ? 'unique' : status === 409 && !constraint ? 'conflict' : status === 429 || status >= 500 ? 'unavailable' : 'refused';
    const why = typeof body?.error === 'string' ? body.error.slice(0, 200) : '';
    return new DbError(code, `Database ${what}: ${status} ${why}`.trim(), status, body);
  }

  async function once(method, path, { json, text, key } = {}) {
    const headers = { authorization: `Bearer ${token}` };
    if (json !== undefined) headers['content-type'] = 'application/json';
    if (text !== undefined) headers['content-type'] = 'text/plain; charset=utf-8';
    if (key) headers['idempotency-key'] = key;
    const what = `${method} ${path.split('/')[1].split('?')[0]}`;
    let res, raw;
    await turn?.();
    try {
      res = await fetch(base + path, { method, headers, redirect: 'error', body: json !== undefined ? JSON.stringify(json) : text, signal: AbortSignal.timeout(timeout) });
      raw = await res.text();
    } catch (e) {
      throw Object.assign(new DbError('unavailable', `Database ${what}: no answer (${e.name})`), { noAnswer: true });
    }
    let body = raw;
    try { body = raw ? JSON.parse(raw) : null; } catch { /* a manifest, or a proxy's error page */ }
    if (!res.ok) throw Object.assign(toError(res.status, body, what), { retryAfter: Number(res.headers.get('retry-after')) || 0 });
    return { body, headers: res.headers };
  }

  // Only for calls that are safe to send twice: reads, and writes that carry an Idempotency-Key or set a whole row.
  async function call(method, path, opts) {
    for (let n = 0; ; n++) {
      try { return (await once(method, path, opts)).body; } catch (e) {
        if (n + 1 >= (e.status === 503 && e.retryAfter ? WAKE_TRIES : TRIES) || !(e.noAnswer || [429, 502, 503, 504].includes(e.status))) throw e;
        if (e.retryAfter) await sleep(Math.min(e.retryAfter, 5) * 1000); else await backoff(n);
      }
    }
  }

  // 404 means "no such row" or "no such table"; only the first is an ordinary answer.
  const orNull = async (p) => { try { return await p; } catch (e) { if (e.status === 404 && /^row .* not found/s.test(e.body?.error)) return null; throw e; } };
  const rowPath = (t, id) => `/rows/${t.id}/${encodeURIComponent(checkId(id))}`;

  async function init() {
    const { body: have, headers } = await (async () => { for (let n = 0; ; n++) try { return await once('GET', '/schemas'); } catch (e) { if (n >= (free ? 9 : 4) || e.code !== 'unavailable') throw e; if (e.retryAfter) await sleep(Math.min(e.retryAfter, 10) * 1000); else await backoff(Math.min(n, 4), 250); } })();
    if (process.env.NODE_ENV === 'production' && headers.get('x-oc-stand-in')) throw new Error('OC_URL is the development stand-in, not OriginChainDB');
    for (const t of Object.values(tables)) {
      if (!have.includes(t.id)) {
        try { await call('POST', '/schemas', { text: t.toml, key: randomUUID() }); continue; } catch (e) { if (e.body?.class !== 'schema_already_exists') throw e; }
      }
      const live = parseManifest(await call('GET', `/schemas/${t.id}`));
      const lacks = [...t.columns.filter((c) => !live.columns.some((x) => x.name === c.name)).map((c) => c.name),
        ...t.indexes.filter((i) => !live.indexes.some((x) => x.columns?.[0] === i.columns[0] && !!x.unique === !!i.unique)).map((i) => `index ${i.name}`)];
      // Columns an older version filled and this one no longer knows would make every new row fail.
      lacks.push(...live.columns.filter((c) => c.required && !Object.hasOwn(t.cols, c.name)).map((c) => `old column ${c.name}`));
      if (!lacks.length) continue;
      // An old table with nothing in it is simply made again. One with rows is never touched.
      const { rows } = await call('POST', '/sql', { json: { sql: `SELECT * FROM ${t.id} WHERE id > $1 ORDER BY id LIMIT 1`, params: [''] } });
      if (!Array.isArray(rows) || rows.length) throw new Error(`Table ${t.id} is out of date, has rows and needs a migration. Differs: ${lacks.join(', ')}`);
      await call('DELETE', `/schemas/${t.id}`, { key: randomUUID() });
      await call('POST', '/schemas', { text: t.toml, key: randomUUID() });
    }
  }

  async function get(name, id) {
    const t = table(name), row = await orNull(call('GET', rowPath(t, id)));
    return row && shape(t, row);
  }
  async function put(name, row) {
    const t = table(name);
    await call('POST', `/rows/${t.id}`, { json: checkRow(t, row), key: randomUUID() });
  }
  async function del(name, id) { return (await call('DELETE', rowPath(table(name), id), { key: randomUUID() })).deleted; }

  async function find(name, where, { limit = Infinity, orderBy = 'id' } = {}) {
    const t = table(name), keys = Object.keys(where || {});
    if (!keys.some((k) => t.indexed.has(k))) throw new DbError('bad_row', `find on ${name} needs a column that has an index: ${[...t.indexed].join(', ')}`);
    for (const k of keys) checkValue(t, k, where[k]);
    const [, minus, col] = /^(-?)(\w+)$/.exec(orderBy) || [];
    if (!col || !Object.hasOwn(t.cols, col)) throw new DbError('bad_row', `${name} cannot be sorted by ${orderBy}`);
    const byId = col === 'id' && !minus, rows = [];
    // Read in id order, a page at a time, so nothing is cut short; other orders are sorted here.
    for (let page = PAGE, after; !byId || rows.length < limit;) {
      const params = keys.map((k) => where[k]), conds = keys.map((k, i) => `${k} = $${i + 1}`);
      if (after !== undefined) { params.push(after); conds.push(`id > $${params.length}`); }
      const want = byId ? Math.min(page, limit - rows.length) : page;
      let got;
      try { got = (await call('POST', '/sql', { json: { sql: `SELECT * FROM ${t.id} WHERE ${conds.join(' AND ')} ORDER BY id LIMIT ${want}`, params } })).rows; } catch (e) {
        if (e.body?.error !== 'result_too_large' || page < 2) throw e;
        page >>= 1; continue;
      }
      if (!Array.isArray(got)) throw new DbError('unavailable', 'Database sent an answer without rows');
      for (const r of got) rows.push(shape(t, r));
      if (got.length < want) break;
      after = got.at(-1).id;
    }
    if (!byId) rows.sort((a, b) => (a[col] === b[col] ? 0 : a[col] === null ? 1 : b[col] === null ? -1 : (a[col] < b[col] ? -1 : 1) * (minus ? -1 : 1)));
    return rows.slice(0, limit);
  }

  async function each(jobs, run) {
    let i = 0, failed;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
      while (i < jobs.length && !failed) try { await run(jobs[i++]); } catch (e) { failed ??= e; }
    }));
    if (failed) throw failed;
  }

  // Returns true when saved, false when the whole transaction should run again.
  async function commit(path) {
    for (let n = 0; ; n++) {
      let err;
      try { await once('POST', `${path}/commit`); return true; } catch (e) { err = e; }
      if (['tx_conflict', 'serialization_failure'].includes(err.body?.error)) return false;
      if (err.body?.error === 'constraint_violation' || (err.status && err.status !== 409 && err.status < 500 && err.status !== 429)) throw err;
      // No clear answer: ask what happened to it before doing anything else.
      let state = 'committing';
      for (let i = 0; state === 'committing' && i < 6; i++) {
        if (i) await backoff(i, 50);
        try { state = (await call('GET', path)).state; } catch { state = 'unknown'; }
      }
      if (state === 'committed') return true;
      if (state === 'active' && n < TRIES) { await backoff(n); continue; }
      if (state === 'active') throw err;
      if (state === 'unknown' || state === 'committing') throw new DbError('unknown_outcome', 'The database stopped answering while saving', err.status, err.body);
      if (err.status === 500 || err.status === 501) throw err;
      return false;
    }
  }

  async function tx(fn) {
    for (let n = 0; n < TX_TRIES; n++) {
      if (n) await backoff(n, 25);
      const writes = new Map();
      const { tx_id } = await call('POST', '/tx/begin'), path = `/tx/${tx_id}`;
      const slot = (name, id) => `${name}\0${id}`;
      let result, done = false;
      const open = () => { if (done) throw new DbError('refused', 'This transaction is already finished'); };
      try {
        result = await fn({
          async get(name, id) {
            open();
            const t = table(name), own = writes.get(slot(name, checkId(id)));
            if (own) return own.row && shape(t, own.row);
            const got = await orNull(call('GET', path + rowPath(t, id)));
            return got && shape(t, got.row);
          },
          put(name, row) { open(); const t = table(name), clean = checkRow(t, row); writes.set(slot(name, clean.id), { t, id: clean.id, row: clean }); },
          del(name, id) { open(); writes.set(slot(name, checkId(id)), { t: table(name), id, row: null }); },
        });
        done = true;
        if (writes.size > MAX_WRITES) throw new DbError('too_many', `A transaction can hold ${MAX_WRITES} changes`);
        await each([...writes.values()], (w) => (w.row ? call('POST', `${path}/rows/${w.t.id}`, { json: w.row }) : call('DELETE', path + rowPath(w.t, w.id))));
      } catch (e) {
        done = true;
        await once('POST', `${path}/rollback`).catch(() => {}); // an abandoned one is dropped by the server after 5 minutes
        throw e;
      }
      if (await commit(path)) return result;
    }
    throw new DbError('conflict', 'The database is busy with other changes to the same rows', 409);
  }

  return { init, get, put, del, find, tx };
}
