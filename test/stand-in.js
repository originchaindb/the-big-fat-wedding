// A small stand-in for OriginChainDB, for the tests only. The app itself never uses it. It is NOT the database:
// it covers just the endpoints server/db.js uses, in memory, with an optional JSON file.
//
//   node test/stand-in.js           OC_LOCAL_PORT (8099), OC_LOCAL_FILE (nothing is kept without it)
//   const local = await startLocal({ port: 0 })   →  { env: { OC_URL, OC_TOKEN }, url, close() }
//
import http from 'node:http';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseManifest } from '../server/db.js';

const TENANT = '01hzx0nv7k8yq4m2c5r9t3w6ab', TOKEN = 'local-development-only';
const MAX_BODY = 8 * 1024 * 1024;
const MAX_OPS = 4096, MAX_OPEN = 64;
const MAX_ANSWER = 64 * 1024 * 1024;
const IDLE = 300_000;
class Fail extends Error { constructor(status, body, headers) { super('fail'); Object.assign(this, { status, body: typeof body === 'string' ? { error: body } : body, headers }); } }
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)); // text sorts in byte order

export async function startLocal({ port = 0, file, token = TOKEN, maxAnswer = MAX_ANSWER } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('test/stand-in.js is a development stand-in and does not run in production');
  const tables = new Map(), txs = new Map(), replies = new Map();
  let seq = 1, timer;

  const register = (toml) => { const m = parseManifest(toml); const t = { m, toml, rows: new Map(), changed: new Map() }; tables.set(m.id, t); return t; };
  if (file && existsSync(file)) for (const t of JSON.parse(readFileSync(file, 'utf8')).tables) { const x = register(t.toml); for (const r of t.rows) x.rows.set(r.id, r); }
  const save = () => {
    clearTimeout(timer); timer = null;
    writeFileSync(`${file}.tmp`, JSON.stringify({ standIn: true, tables: [...tables.values()].map((t) => ({ toml: t.toml, rows: [...t.rows.values()] })) }), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  const dirty = () => { if (file) timer ??= setTimeout(save, 100); };

  // Missing table: 404
  const table = (id) => tables.get(id) || (() => { throw new Fail(404, `schema "${id}" not registered for tenant ${TENANT}`); })();
  // Required and typed columns are checked, undeclared ones are not. 400 text
  const validate = (t, row, prefix) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Fail(400, `${prefix}: row is not a JSON object`);
    for (const c of t.m.columns) {
      const v = row[c.name];
      if (v === undefined || v === null) { if (c.required) throw new Fail(400, { error: `${prefix}: missing required field: ${c.name}`, sqlstate: '23502' }); }
      else if (c.ty === 'str' ? typeof v !== 'string' : !Number.isInteger(v)) throw new Fail(400, `${prefix}: type mismatch on field ${c.name}`);
    }
  };
  // UNIQUE, NULLs exempt
  const clash = (t, row, rowsAfter = t.rows) => t.m.indexes.find((i) => i.unique && i.columns.every((c) => row[c] != null) && [...rowsAfter.values()].some((r) => r.id !== row.id && i.columns.every((c) => r[c] === row[c])));
  const write = (t, id, row, at) => { if (row) t.rows.set(id, row); else t.rows.delete(id); t.changed.set(id, at); };
  const rowMissing = (id, tail = '') => new Fail(404, `row "${id}" not found${tail}`);
  // SELECT only, in the one shape db.js sends. A NULL cell is an absent key
  function select({ sql, params = [] }) {
    const q = /^SELECT \* FROM ([\w.]+) WHERE (.+) ORDER BY id LIMIT (\d+)$/.exec(sql || '');
    if (!q) throw new Fail(400, 'the stand-in only answers the SELECT that server/db.js sends');
    const t = table(q[1]);
    const conds = q[2].split(' AND ').map((c) => {
      const [, col, op, n] = /^(\w+) (=|>) \$(\d+)$/.exec(c) || [];
      if (!col || !t.m.columns.some((x) => x.name === col) || n > params.length) throw new Fail(400, `sql: cannot read "${c}"`);
      const want = params[n - 1];
      return op === '=' ? (r) => r[col] === want : (r) => byBytes(r[col], want) > 0;
    });
    const rows = [...t.rows.values()].filter((r) => conds.every((ok) => ok(r))).sort((a, b) => byBytes(a.id, b.id)).slice(0, +q[3]);
    if (rows.reduce((n, r) => n + Object.values(r).reduce((m, v) => m + (typeof v === 'string' ? v.length : 8), 0), 0) > maxAnswer) throw new Fail(413, { error: 'result_too_large' });
    return { kind: 'select', rows: rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null))), columns: t.m.columns.map((c) => c.name) };
  }

  // Unknown id 404, finished 409
  function active(id) {
    const x = txs.get(id);
    if (!x) throw new Fail(404, `unknown tx_id ${id}`);
    if (x.state === 'active' && Date.now() - x.last > IDLE) x.state = 'expired';
    if (x.state !== 'active') throw new Fail(409, `tx ${id} is not active (state ${x.state})`);
    x.last = Date.now();
    return x;
  }
  const key = (t, id) => `${t.m.id}\0${id}`;

  // All checks, then all writes, in one turn of the event loop.
  function commit(id) {
    const x = active(id);
    // A row read earlier (or read as missing) has changed: 409 tx_conflict
    for (const r of x.reads.values()) if (JSON.stringify(r.t.rows.get(r.id)) !== r.seen) { x.state = 'conflict'; throw new Fail(409, { error: 'tx_conflict', tx_id: id, _preview: true }); }
    // A row written here was changed by someone else since begin
    for (const w of x.writes.values()) if ((w.t.changed.get(w.id) || 0) > x.readTs) { x.state = 'conflict'; throw new Fail(409, { error: 'serialization_failure', conflict: 'write_write', tx_id: id, _preview: true }); }
    const after = new Map();
    for (const w of x.writes.values()) { if (!after.has(w.t)) after.set(w.t, new Map(w.t.rows)); if (w.row) after.get(w.t).set(w.id, w.row); else after.get(w.t).delete(w.id); }
    // A broken UNIQUE rolls everything back
    for (const w of x.writes.values()) if (w.row && clash(w.t, w.row, after.get(w.t))) { x.state = 'rolled_back'; throw new Fail(409, { error: 'constraint_violation', constraint: 'unique', tx_id: id, detail: `UNIQUE constraint violation on index "${clash(w.t, w.row, after.get(w.t)).name}"`, _preview: true }); }
    const at = ++seq;
    for (const w of x.writes.values()) write(w.t, w.id, w.row, at);
    x.state = 'committed'; dirty();
    return { committed: true, tx_id: id, lsn: { segment: 0, offset: at }, _preview: true };
  }

  function route(method, parts, query, body) {
    const [a, b, c, d, e] = parts, at = `${method} ${a}`;
    if (at === 'GET schemas' && !b) return [...tables.keys()].sort();
    if (at === 'POST schemas' && !b) {
      const m = parseManifest(body);
      if (!m.namespace || !m.table || !m.primary_key || !m.columns.length) throw new Fail(400, 'manifest: missing field');
      if (tables.has(m.id)) throw new Fail(409, { error: `schema "${m.id}" already exists`, class: 'schema_already_exists' });
      register(body); dirty();
      return { id: m.id, tenant: TENANT };
    }
    if (a === 'schemas' && b && !c) {
      const t = tables.get(b);
      if (!t) throw new Fail(404, `schema "${b}" not registered`);
      if (method === 'GET') return t.toml; // text/plain
      if (method === 'DELETE') {
        const n = t.rows.size, sure = query.get('purge_rows') === 'true';
        if (n && !sure) throw new Fail(409, { error: 'schema_not_empty', schema: b, rows: n, required_param: 'purge_rows=true', irreversible: true });
        tables.delete(b); dirty();
        return n ? { schema: b, rows_deleted: n, keys_removed: n, irreversible: true } : undefined;
      }
    }
    if (at === 'POST rows' && b && !c) { // upsert
      const t = table(b); validate(t, body, 'put_row');
      const bad = clash(t, body); // 409
      if (bad) throw new Fail(409, { error: 'constraint_violation', constraint: 'unique', detail: `UNIQUE constraint violation on index "${bad.name}"`, sqlstate: '23505' });
      write(t, body.id, body, ++seq); dirty();
      return { ok: true };
    }
    if (a === 'rows' && c && !d) {
      const t = table(b);
      if (method === 'GET') { if (!t.rows.has(c)) throw rowMissing(c); return t.rows.get(c); }
      if (method === 'DELETE') { const had = t.rows.has(c); if (had) { write(t, c, null, ++seq); dirty(); } return { deleted: had }; }
    }
    if (at === 'POST sql' && !b) return select(body);
    if (at === 'POST tx' && b === 'begin' && !c) {
      const now = Date.now();
      for (const [id, x] of txs) if (now - x.last > IDLE) txs.delete(id);
      const open = [...txs.values()].filter((x) => x.state === 'active').length;
      if (open >= MAX_OPEN) throw new Fail(429, { error: 'tx_open_cap_exceeded', open, cap: MAX_OPEN, _preview: true }, { 'retry-after': '1' });
      const id = randomUUID();
      txs.set(id, { state: 'active', readTs: seq, last: now, reads: new Map(), writes: new Map() });
      return { tx_id: id, read_ts: seq, isolation: 'snapshot_isolation', _preview: true };
    }
    if (a === 'tx' && b) {
      if (method === 'GET' && !c) { const x = txs.get(b); if (!x) throw new Fail(404, `unknown tx_id ${b}`); return { tx_id: b, read_ts: x.readTs, state: x.state, isolation: 'snapshot_isolation', _preview: true }; }
      if (method === 'POST' && c === 'commit') return commit(b);
      if (method === 'POST' && c === 'rollback') { active(b).state = 'rolled_back'; return { rolled_back: true, tx_id: b, _preview: true }; }
      if (c === 'rows' && d) {
        const t = table(d), x = active(b);
        if (method === 'GET' && e) { // own writes first
          const own = x.writes.get(key(t, e)), row = own ? own.row : t.rows.get(e);
          if (!own && !x.reads.has(key(t, e))) x.reads.set(key(t, e), { t, id: e, seen: JSON.stringify(row) });
          if (!row) throw rowMissing(e, ` in "${d}" at tx ${b} snapshot`);
          return { row, tx_id: b, _preview: true };
        }
        const put = method === 'POST' && !e;
        if (put || (method === 'DELETE' && e)) {
          if (x.writes.size >= MAX_OPS) throw new Fail(413, { error: 'tx_buffer_cap_exceeded', tx_id: b, cap: MAX_OPS, _preview: true });
          if (put) validate(t, body, 'tx put');
          const id = put ? body.id : e;
          x.writes.set(key(t, id), { t, id, row: put ? body : null });
          return { tx_id: b, op: put ? 'put' : 'delete', buffered: true, _preview: true };
        }
      }
    }
    throw new Fail(404, 'the stand-in does not have this endpoint');
  }

  const server = http.createServer(async (req, res) => {
    const send = (status, body, headers = {}) => {
      const text = typeof body === 'string';
      res.writeHead(status, { 'x-oc-stand-in': 'test/stand-in.js', ...(body === undefined ? {} : { 'content-type': text ? 'text/plain; charset=utf-8' : 'application/json' }), ...headers });
      res.end(body === undefined ? undefined : text ? body : JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://local'), chunks = [];
      let size = 0;
      for await (const c of req) { size += c.length; if (size <= MAX_BODY) chunks.push(c); }
      if (size > MAX_BODY) throw new Fail(413, 'length limit exceeded');
      if (req.headers.authorization !== `Bearer ${token}`) throw new Fail(401, 'missing Authorization: Bearer <token>');
      const [, v1, tenants, tenant, ...parts] = url.pathname.split('/').map(decodeURIComponent);
      if (v1 !== 'v1' || tenants !== 'tenants' || tenant !== TENANT) throw new Fail(404, 'the stand-in does not have this endpoint');
      let body = Buffer.concat(chunks).toString();
      if (/^application\/json/.test(req.headers['content-type'] || '')) try { body = JSON.parse(body); } catch { throw new Fail(400, 'the body is not JSON'); }
      // A repeated Idempotency-Key gets the first answer
      const idem = req.headers['idempotency-key'];
      if (idem && replies.has(idem)) return send(200, replies.get(idem));
      const out = route(req.method, parts, url.searchParams, body);
      if (idem) { replies.set(idem, out); if (replies.size > 10_000) replies.delete(replies.keys().next().value); }
      send(out === undefined ? 204 : 200, out);
    } catch (e) {
      if (e instanceof Fail) return send(e.status, e.body, e.headers);
      send(500, { error: `stand-in fault: ${e.message}` });
    }
  });
  await new Promise((ok, bad) => server.once('error', bad).listen(port, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  console.error(`Stand-in for OriginChainDB at ${url} (development only, ${file ? `saved in ${file}` : 'kept in memory'})`);
  return {
    url, env: { OC_URL: `${url}/v1/tenants/${TENANT}`, OC_TOKEN: token },
    async close() { if (timer) save(); server.closeAllConnections(); await new Promise((r) => server.close(r)); },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const local = await startLocal({ port: Number(process.env.OC_LOCAL_PORT || 8099), file: process.env.OC_LOCAL_FILE });
    console.log(Object.entries(local.env).map(([k, v]) => `export ${k}=${v}`).join('\n'));
    for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => local.close().then(() => process.exit(0)));
  } catch (e) { console.error(e.message); process.exit(1); }
}
