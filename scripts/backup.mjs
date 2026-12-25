// Every row of the database, one JSON line each, to keep a copy somewhere safe.
//   node scripts/backup.mjs > rows.ndjson                  writes them all; the last line is {"end": how many}
//   RESTORE_FILE=rows.ndjson node scripts/backup.mjs       checks the whole file, then puts the rows back
// It never holds more than a few rows in memory, however big the photos are. Uses the database this app is linked to.
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createDb, loadManifests } from '../server/db.js';
import { connectionStore } from '../server/originchaindb.js';

const BIG = new Set(['photo_bytes']), TRIES = 5, AT_ONCE = 8;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const linked = (env) => { const c = connectionStore(env).load(); if (!c) throw new Error('This app is not linked to a database yet. Run: npm start'); return c; };
export async function backup({ env, out, pause = 500 }) {
  const { url, token } = linked(env), address = `${url}/sql`;
  async function read(table, after, limit) {
    for (let n = 1; ; n++) {
      let status = 0, body;
      try {
        const res = await fetch(address, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ sql: `SELECT * FROM big_fat_wedding.${table} WHERE id > $1 ORDER BY id LIMIT ${limit}`, params: [after] }),
        });
        status = res.status; body = await res.json();
      } catch { /* no answer: try again */ }
      if (status === 200 && Array.isArray(body?.rows)) return body.rows;
      if (body?.error === 'result_too_large') return null;
      if (n >= TRIES || (status && status < 500 && status !== 429)) throw new Error(`${table}: ${status || 'no answer'}`);
      await wait(pause * 2 ** n);
    }
  }
  let n = 0;
  const write = async (value) => { if (!out.write(`${JSON.stringify(value)}\n`)) await once(out, 'drain'); };
  for (const table of Object.keys(loadManifests())) for (let page = BIG.has(table) ? 20 : 500, after = ''; ;) {
    const rows = await read(table, after, page);
    if (!rows) { if (page < 2) throw new Error(`${table}: one row is too large to read`); page >>= 1; continue; }
    for (const row of rows) { await write({ table, row }); n++; }
    if (rows.length < page) break;
    after = rows.at(-1).id;
  }
  await write({ end: n });
  return n;
}

const lines = (file) => createInterface({ input: createReadStream(file), crlfDelay: Infinity });
export async function restore({ env, file }) {
  const tables = loadManifests();
  let n = 0, end = null;
  for await (const line of lines(file)) {   // the whole file first, so half a copy changes nothing
    if (!line) continue;
    if (end !== null) throw new Error('There are lines after the end line. Nothing was restored.');
    let x;
    try { x = JSON.parse(line); } catch { throw new Error(`Line ${n + 1} cannot be read. Nothing was restored.`); }
    if ('end' in x) end = x.end;
    else if (Object.hasOwn(tables, x.table) && x.row?.id) n++;
    else throw new Error(`Line ${n + 1} is not a row of this app. Nothing was restored.`);
  }
  if (end !== n) throw new Error(`The file is not complete: ${n} rows, but the end line says ${end ?? 'nothing'}. Nothing was restored.`);
  const db = createDb({ ...linked(env), timeout: 60_000 }), busy = new Set();
  await db.init();
  let failed;
  for await (const line of lines(file)) {
    const { table, row } = line ? JSON.parse(line) : {};
    if (!table) continue;
    const job = db.put(table, row).catch((e) => { failed ??= e; }).finally(() => busy.delete(job));
    busy.add(job);
    if (busy.size >= AT_ONCE) await Promise.race(busy);
    if (failed) break;
  }
  await Promise.all(busy);
  if (failed) throw failed;
  return n;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.env.RESTORE_FILE) console.error(`restored ${await restore({ env: process.env, file: process.env.RESTORE_FILE })} rows`);
    else console.error(`copied ${await backup({ env: process.env, out: process.stdout })} rows`);
  } catch (e) { console.error(`backup.mjs: ${e.message}`); process.exitCode = 1; }
}
