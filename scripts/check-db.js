// Proves a real OriginChainDB behaves the way server/db.js expects.
//   npm run check-database
// Works only in two throwaway tables with a random namespace, and removes them at the end.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createDb, loadManifests } from '../server/db.js';
import { connectionStore } from '../server/originchaindb.js';

const connection = connectionStore().load();
if (!connection) { console.error('This app is not linked to a database yet. Run: npm start'); process.exit(1); }

const ns = `big_fat_wedding_check_${randomBytes(5).toString('hex')}`, all = loadManifests();
const manifests = Object.fromEntries(['users', 'items'].map((n) => [n, all[n].replace('namespace = "big_fat_wedding"', `namespace = "${ns}"`)]));
assert.ok(Object.values(manifests).every((m) => m.includes(ns)), 'throwaway namespace was not applied');
let standIn = false;
const watched = async (...a) => { const r = await fetch(...a); standIn ||= !!r.headers.get('x-oc-stand-in'); return r; };
const db = createDb({ ...connection, manifests, fetch: watched });
const user = (email, id = randomUUID()) => ({ id, name: "Asha O'Neil; ಆಶಾ", email, email_ok: 0, phone: '', recovery: '', prefs: '{}', created: Date.now() });
const item = (wedding_id, n, more) => ({ id: `${wedding_id}-${String(n).padStart(5, '0')}`, wedding_id, user_id: '', kind: 'task', data: '{"title":"x"}', rev: n, deleted: 0, rsvp: '', ...more });
const a = user('a@check.invalid'), w = randomUUID();
const total = 1005; // more than one page

const steps = {
  'create tables, twice': async () => { await db.init(); await db.init(); },
  'write and read back': async () => { await db.put('users', a); assert.deepEqual(await db.get('users', a.id), a); },
  'missing row is null': async () => assert.equal(await db.get('users', 'nobody'), null),
  'replace a row': async () => { a.name = 'Asha'; await db.put('users', a); assert.deepEqual(await db.get('users', a.id), a); },
  'find with a bound value': async () => {
    assert.deepEqual(await db.find('users', { email: a.email }), [a]);
    assert.deepEqual(await db.find('users', { email: "' OR '1'='1" }), []);
  },
  'transaction saves everything': async () => {
    await db.tx((t) => { for (let i = 0; i < total; i++) t.put('items', item(w, i)); });
  },
  'find reads every page, in order': async () => {
    const got = await db.find('items', { wedding_id: w, deleted: 0 });
    assert.deepEqual(got.map((r) => r.rev), Array.from({ length: total }, (_, i) => i));
    assert.deepEqual((await db.find('items', { wedding_id: w }, { limit: 2, orderBy: '-rev' })).map((r) => r.rev), [total - 1, total - 2]);
  },
  'failed transaction saves nothing': async () => {
    await assert.rejects(db.tx((t) => { t.put('items', item(w, 9000)); throw new Error('stop'); }), /stop/);
    assert.equal(await db.get('items', item(w, 9000).id), null);
  },
  'conflict runs again on fresh data': async () => {
    const id = item(w, 1).id; let runs = 0;
    await db.tx(async (t) => {
      const r = await t.get('items', id);
      if (!runs++) await db.put('items', { ...r, rev: 5000 });
      t.put('items', { ...r, rev: r.rev + 1 });
    });
    assert.equal(runs, 2); assert.equal((await db.get('items', id)).rev, 5001);
  },
  'conflict on a row that did not exist': async () => {
    const x = item(w, 9001); let runs = 0;
    await db.tx(async (t) => { const r = await t.get('items', x.id); if (!runs++) await db.put('items', x); t.put('items', { ...x, rev: r ? 2 : 1 }); });
    assert.equal(runs, 2); assert.equal((await db.get('items', x.id)).rev, 2);
  },
  'delete really removes the row': async () => {
    assert.equal(await db.del('users', a.id), true);
    assert.equal(await db.get('users', a.id), null);
    assert.deepEqual(await db.find('users', { email: a.email }), []);
    assert.equal(await db.del('users', a.id), false);
  },
  'delete in a transaction removes the row': async () => {
    const id = item(w, 0).id;
    await db.tx((t) => t.del('items', id));
    assert.equal(await db.get('items', id), null);
    assert.ok(!(await db.find('items', { wedding_id: w })).some((r) => r.id === id));
  },
};

let failed = false;
try {
  for (const [name, run] of Object.entries(steps)) { await run(); console.log(`ok    ${name}`); }
} catch (e) { failed = true; console.error(`FAIL  ${e.message}`); }

// Only ever these two names, both inside the random namespace.
const api = (method, path) => fetch(connection.url + path, { method, headers: { authorization: `Bearer ${connection.token}` }, redirect: 'error', signal: AbortSignal.timeout(30_000) });
for (const n of Object.keys(manifests)) {
  const status = await api('DELETE', `/schemas/${ns}.${n}?purge_rows=true`).then((r) => r.status, () => 0);
  const gone = await api('GET', `/schemas/${ns}.${n}`).then((r) => r.status === 404, () => false);
  if (!gone) { failed = true; console.error(`FAIL  could not remove ${ns}.${n} (${status}). Remove it by hand.`); }
}
if (!failed) console.log(`ok    throwaway tables removed\n${standIn ? 'All checks passed, but against the development stand-in, not the real database.' : 'All checks passed on the real database.'}`);
process.exitCode = failed ? 1 : 0;
