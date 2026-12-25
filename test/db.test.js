import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { startLocal } from './stand-in.js';
import { createDb, loadManifests, parseManifest } from '../server/db.js';

const run = promisify(execFile), root = new URL('..', import.meta.url).pathname;
const connect = (local, more) => createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN, ...more });
const user = (id, email = `${id}@x.in`) => ({ id, name: 'Asha', email, email_ok: 0, phone: '', recovery: '', prefs: '{}', created: 1 });
// No table of the app has a unique column today; the client still supports one, so it is tested with its own.
const people = 'version = 1\nnamespace = "check"\ntable = "people"\nprimary_key = ["id"]\n[[columns]]\nname = "id"\nty = "str"\nrequired = true\n[[columns]]\nname = "email"\nty = "str"\n[[indexes]]\nname = "one_email"\ncolumns = ["email"]\nunique = true\n';
const wed = (id, rev = 0) => ({ id, data: '{}', rev, created: 1 });

async function setup(t, more) {
  const local = await startLocal(); t.after(() => local.close());
  const db = connect(local, more); await db.init();
  return { local, db };
}
// Loses the reply (after) or the request (before) of the first matching call.
const lossy = (match, when, times = 1) => async (url, o) => {
  const hit = times > 0 && match(url, o);
  if (hit) times--;
  if (hit && when === 'before') throw new TypeError('fetch failed');
  const r = await fetch(url, o);
  if (hit) { await r.text(); throw new TypeError('fetch failed'); }
  return r;
};

const oldScript = /pass: 'x'/.test(readFileSync(join(root, 'scripts/check-db.js'), 'utf8'));
test('the full live check passes on the stand-in, and says what it ran on', { skip: oldScript && 'scripts/check-db.js still writes the old users table' }, async (t) => {
  const local = await startLocal(); t.after(() => local.close());
  const { stdout } = await run(process.execPath, ['scripts/check-db.js'], { cwd: root, env: { ...process.env, ...local.env } });
  assert.match(stdout, /stand-in, not the real database/);
  assert.deepEqual(await (await fetch(`${local.env.OC_URL}/schemas`, { headers: { authorization: `Bearer ${local.env.OC_TOKEN}` } })).json(), []);
});

test('tables match the plan', () => {
  const m = Object.fromEntries(Object.entries(loadManifests()).map(([k, v]) => [k, parseManifest(v)]));
  assert.deepEqual(Object.keys(m).sort(), ['ai_reports', 'arrivals', 'comments', 'counters', 'devices', 'guest_links', 'guest_photos', 'guest_senders', 'invites', 'items', 'mail_blocks', 'members', 'moves', 'notices', 'photo_bytes', 'photos', 'sends', 'sounds', 'users', 'weddings']);
  for (const [k, x] of Object.entries(m)) { assert.equal(x.id, `big_fat_wedding.${k}`); assert.deepEqual(x.primary_key, ['id']); }
});

test('bad input is refused before it is sent', async (t) => {
  const { db } = await setup(t);
  for (const p of [db.put('users', { ...user('a'), admin: 1 }), db.put('users', { id: 'a' }), db.put('users', { ...user('a'), created: '1' }),
    db.get('nope', 'a'), db.get('users', ''), db.get('users', '..'), db.find('users', {}), db.find('users', { name: 'x' }), db.find('items', { wedding_id: { a: 1 } }), db.find('users', { email: 'x' }, { orderBy: 'id;' })]) await assert.rejects(p, { code: 'bad_row' });
});

test('ids with odd characters work', async (t) => {
  const { db } = await setup(t), id = 'w1:u/2?#% é';
  await db.put('members', { id, wedding_id: 'w1', user_id: 'u', role: 'owner', relation: '', side: 'both', money: 1, rev: 1, joined: 1 });
  assert.equal((await db.get('members', id)).role, 'owner');
  assert.equal(await db.del('members', id), true);
  assert.equal(await db.get('members', id), null);
});

test('a lost reply does not lose or double a write', async (t) => {
  const { local } = await setup(t);
  const put = connect(local, { fetch: lossy((u) => u.includes('/rows/'), 'after') });
  await put.put('weddings', wed('w'));
  assert.equal((await put.get('weddings', 'w')).id, 'w');
  const del = connect(local, { fetch: lossy((u, o) => o.method === 'DELETE', 'after') });
  assert.equal(await del.del('weddings', 'w'), true);
});

for (const when of ['before', 'after']) test(`a commit whose ${when === 'after' ? 'reply' : 'request'} is lost is saved once`, async (t) => {
  const { local, db } = await setup(t); await db.put('weddings', wed('w'));
  const shaky = connect(local, { fetch: lossy((u) => u.endsWith('/commit'), when) });
  let runs = 0;
  await shaky.tx(async (x) => { runs++; const w = await x.get('weddings', 'w'); x.put('weddings', { ...w, rev: w.rev + 1 }); });
  assert.equal(runs, 1); assert.equal((await db.get('weddings', 'w')).rev, 1);
});

test('no answer about a commit is reported as unknown, not as success', async (t) => {
  const { local } = await setup(t); let down = false;
  const db = connect(local, { fetch: async (u, o) => { down ||= u.endsWith('/commit'); if (down) throw new TypeError('fetch failed'); return fetch(u, o); } });
  await assert.rejects(db.tx((x) => x.put('weddings', wed('w'))), { code: 'unknown_outcome' });
});

test('writers at the same time do not overwrite each other', async (t) => {
  const { db } = await setup(t); await db.put('weddings', wed('w'));
  const done = await Promise.allSettled(Array.from({ length: 4 }, () => db.tx(async (x) => { const w = await x.get('weddings', 'w'); x.put('weddings', { ...w, rev: w.rev + 1 }); })));
  const ok = done.filter((d) => d.status === 'fulfilled').length;
  assert.equal((await db.get('weddings', 'w')).rev, ok);
  assert.ok(done.every((d) => d.status === 'fulfilled' || d.reason.code === 'conflict'));
});

test('a transaction gives up after 5 tries', async (t) => {
  const { db } = await setup(t); await db.put('weddings', wed('w')); let runs = 0;
  await assert.rejects(db.tx(async (x) => { const w = await x.get('weddings', 'w'); await db.put('weddings', { ...w, rev: ++runs }); x.put('weddings', w); }), { code: 'conflict' });
  assert.equal(runs, 5);
});

test('a transaction sees its own writes and saves all or nothing', async (t) => {
  const { db } = await setup(t);
  await db.tx(async (x) => { x.put('users', user('b')); assert.equal((await x.get('users', 'b')).id, 'b'); x.del('users', 'b'); assert.equal(await x.get('users', 'b'), null); });
  await assert.rejects(db.tx((x) => { for (let i = 0; i < 4097; i++) x.put('weddings', wed(`w${i}`)); }), { code: 'too_many' });
});

test('a unique column is kept unique, alone and in a transaction', async (t) => {
  const { db } = await setup(t, { manifests: { ...loadManifests(), people } });
  await db.put('people', { id: 'a', email: 'a@x.in' });
  await assert.rejects(db.put('people', { id: 'b', email: 'a@x.in' }), { code: 'unique' });
  await assert.rejects(db.tx((x) => { x.put('weddings', wed('w')); x.put('people', { id: 'c', email: 'a@x.in' }); }), { code: 'unique' });
  assert.equal(await db.get('weddings', 'w'), null);
});

test('a row as big as the biggest photo is kept whole', async (t) => {
  const { db } = await setup(t), data = Buffer.alloc(700 * 1024, 7).toString('base64');
  await db.tx((x) => x.put('photo_bytes', { id: 'p', data }));
  assert.equal((await db.get('photo_bytes', 'p')).data, data);
});

test('a slow database times out, and a busy one is tried again', async (t) => {
  const { local, db } = await setup(t); await db.put('weddings', wed('w'));
  const slow = connect(local, { timeout: 30, fetch: (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))) });
  const alive = setTimeout(() => {}, 5000);
  await assert.rejects(slow.get('weddings', 'w'), { code: 'unavailable' }); clearTimeout(alive);
  let n = 0;
  const busy = connect(local, { fetch: async (u, o) => (n++ ? fetch(u, o) : new Response('{"error":"overloaded"}', { status: 503 })) });
  assert.equal((await busy.get('weddings', 'w')).id, 'w');
});

test('a wrong token or a missing table is an error, never "no row"', async (t) => {
  const { local } = await setup(t);
  await assert.rejects(connect(local, { token: 'secret-wrong' }).get('users', 'a'), (e) => e.code === 'refused' && !JSON.stringify(e).includes('secret-wrong') && !e.message.includes('secret-wrong'));
  const empty = await startLocal(); t.after(() => empty.close());
  await assert.rejects(connect(empty).get('users', 'a'), { status: 404 });
  await assert.rejects(connect(empty).tx((x) => x.get('users', 'a')), { status: 404 });
});

test('init makes an old empty table again, and never touches one with rows', async (t) => {
  const { local, db } = await setup(t), m = loadManifests(), users = `${m.users}\n[[columns]]\nname = "nick"\nty = "str"\n`;
  await db.put('users', user('a'));
  await assert.rejects(connect(local, { manifests: { users } }).init(), /has rows and needs a migration. Differs: nick/);
  assert.equal((await db.get('users', 'a')).name, 'Asha');
  await db.del('users', 'a');
  const next = connect(local, { manifests: { users } }); await next.init();
  await next.put('users', { ...user('a'), nick: 'Ashu' });
  assert.equal((await next.get('users', 'a')).nick, 'Ashu');
  await next.del('users', 'a'); await db.init(); // a needed column that is no longer known counts as different only when it is required
});

test('the token is only sent over https', () => {
  assert.throws(() => createDb({ url: 'http://db.example.com/v1/tenants/t', token: 'k' }), /https/);
  assert.throws(() => createDb({}), /not linked/);
});

test('the stand-in keeps its file and refuses production', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oc-local-')), file = join(dir, 'db.json'); t.after(() => rmSync(dir, { recursive: true }));
  const one = await startLocal({ file }); const a = connect(one); await a.init(); await a.put('weddings', wed('w')); await one.close();
  const two = await startLocal({ file }); t.after(() => two.close()); const b = connect(two); await b.init();
  assert.equal((await b.get('weddings', 'w')).id, 'w');
  await assert.rejects(run(process.execPath, ['test/stand-in.js'], { cwd: root, env: { ...process.env, NODE_ENV: 'production' } }), (e) => e.code === 1 && /does not run in production/.test(e.stderr));
  await assert.rejects(run(process.execPath, ['--input-type=module', '-e', "import {createDb} from './server/db.js'; await createDb({url:process.env.OC_URL,token:process.env.OC_TOKEN}).init()"], { cwd: root, env: { ...process.env, ...two.env, NODE_ENV: 'production' } }), /development stand-in, not OriginChainDB/);
});
