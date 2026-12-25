// Linking a copy of the app to a free database: the address, the key, the setup page and the first start.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb, pacer } from '../server/db.js';
import { checkAddress, checkToken, connectionStore, createAccount, createGoogle, shortId } from '../server/originchaindb.js';
import { createSetup } from '../server/setup.js';
import { codespace } from '../server/index.js';
import { DATABASE_ID, startAccounts } from './account.js';
import { startLocal } from './stand-in.js';

const TOKEN = 'a-pretend-database-key-1234';
let local, dir;
before(async () => { local = await startLocal({ token: TOKEN }); dir = mkdtempSync(join(tmpdir(), 'wedding-')); });
after(async () => { await local.close(); rmSync(dir, { recursive: true }); });
const accounts = async (t, people, google) => { const a = await startAccounts({ endpoint: local.url, token: TOKEN, people, google }); t.after(() => a.close()); return a; };
const until = async (get, ms = 10_000) => { for (const end = Date.now() + ms; ;) { const v = await get(); if (v) return v; if (Date.now() > end) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 25)); } };

test('the address of a database', () => {
  assert.equal(shortId('01890a5d-ac96-774b-bcce-b302099a8057'), '01h455vb4pex5vsknk084sn02q');
  assert.equal(`${local.url}/v1/tenants/${shortId(DATABASE_ID)}`, local.env.OC_URL);
  assert.throws(() => shortId('../../x'), /do not understand/);
  assert.equal(checkAddress(' https://a.free.originchain.ai/v1/tenants/01h455vb4pex5vsknk084sn02q/ '), 'https://a.free.originchain.ai/v1/tenants/01h455vb4pex5vsknk084sn02q');
  for (const bad of ['', 'a.example', 'http://a.example/v1/tenants/x', 'https://a.example/', 'https://a.example/v1/tenants/x/rows', 'https://u:p@a.example/v1/tenants/x', 'https://a.example/v1/tenants/x?y=1', 'file:///v1/tenants/x', 'http://localhost.example/v1/tenants/x']) assert.throws(() => checkAddress(bad), /database address/, bad);
  for (const bad of ['', 'short', 'two words in this key', `${'x'.repeat(20)}\nnext: line`]) assert.throws(() => checkToken(bad), /database key/, bad);
});

test('the link is kept in a private file, and settings come first', () => {
  const at = join(dir, 'store'), store = connectionStore({ DATA_DIR: at }), one = { url: 'https://a.example/v1/tenants/x', token: TOKEN };
  assert.equal(store.load(), null); store.save(one); assert.deepEqual(store.load(), one);
  assert.equal(statSync(store.file).mode & 0o777, 0o600); assert.equal(statSync(at).mode & 0o777, 0o700);
  assert.throws(() => store.save({ ...one, url: 'http://a.example/v1/tenants/x' })); assert.deepEqual(store.load(), one);
  assert.deepEqual(connectionStore({ DATA_DIR: at, OC_URL: 'https://b.example/v1/tenants/y', OC_TOKEN: `${TOKEN}5` }).load(), { url: 'https://b.example/v1/tenants/y', token: `${TOKEN}5` });
  assert.throws(() => connectionStore({ DATA_DIR: at, OC_URL: 'https://b.example/v1/tenants/y' }).load(), /both/);
  writeFileSync(store.file, '{'); assert.throws(() => store.load(), /npm run link/);
});

test('a new person gets an account and a database, and the sign-in ends', async (t) => {
  const a = await accounts(t), me = createAccount({ api: a.api });
  assert.deepEqual(await me.sendCode({ email: 'new@example.com', name: 'Asha' }), { isNew: true });
  await assert.rejects(me.enterCode('000000'), /not right/); assert.deepEqual(await me.enterCode('123456'), { second: false });
  assert.deepEqual(await me.freeDatabase(), { url: local.env.OC_URL, token: TOKEN });
  assert.equal(a.sessions.size, 1); await me.signOut(); assert.equal(a.sessions.size, 0);
  await assert.rejects(me.enterCode('123456'), /start again/i); await assert.rejects(me.freeDatabase(), /sign in/);
});

test('an account that is there already, also with an authenticator app and a database', async (t) => {
  const a = await accounts(t, { 'old@example.com': { second: true, database: true } }), me = createAccount({ api: a.api });
  assert.deepEqual(await me.sendCode({ email: 'old@example.com', name: 'Asha' }), { isNew: false });
  assert.deepEqual(await me.enterCode('123456'), { second: true });
  await assert.rejects(me.enterSecondCode('111111'), /not right/); await me.enterSecondCode('654321');
  assert.deepEqual(await me.freeDatabase(), { held: { id: DATABASE_ID, name: 'my-free-db' } });
  assert.ok(!a.seen.some((x) => x.name.includes('rotate')), 'the old key works until the person says so');
  assert.deepEqual(await me.renewKey(DATABASE_ID), { url: local.env.OC_URL, token: TOKEN });
});

test('the database is always in a workspace of their own', async (t) => {
  const a = await accounts(t, { 'work@example.com': { work: true }, 'two@example.com': { database: true, later: true, work: true }, 'guest@example.com': { work: true, own: false } });
  const inside = async (email) => { const me = createAccount({ api: a.api }); await me.sendCode({ email, name: 'Asha' }); await me.enterCode('123456'); return me; };
  assert.deepEqual(await (await inside('work@example.com')).freeDatabase(), { url: local.env.OC_URL, token: TOKEN });
  const two = await inside('two@example.com'); assert.deepEqual(await two.freeDatabase(), { held: { id: DATABASE_ID, name: 'my-free-db' } }); assert.deepEqual(await two.renewKey(DATABASE_ID), { url: local.env.OC_URL, token: TOKEN });
  const before = a.seen.filter((x) => x.name.includes('provision')).length; await assert.rejects((await inside('guest@example.com')).freeDatabase(), /workspace of your own/); assert.equal(a.seen.filter((x) => x.name.includes('provision')).length, before, 'nothing is made at their employer’s');
});

test('no internet is said in words', async () => {
  const me = createAccount({ fetch: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(me.sendCode({ email: 'a@example.com', name: 'Asha' }), /did not answer/);
});

async function setup(t, { people, google, link = async () => {}, ...more } = {}) {
  const a = await accounts(t, people, google), done = [];
  const s = createSetup({ account: createAccount({ api: a.api }), google: createGoogle({ api: a.api, home: a.api }), link, linger: 20, pause: 10, ...more, onDone: () => done.push(1), serve: async (req, res, path) => { res.writeHead(200); res.end(path); } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); });
  const base = `http://127.0.0.1:${s.address().port}`;
  const call = async (name, body, key = s.key) => { const r = await fetch(`${base}/setup/api/${name}`, { method: body ? 'POST' : 'GET', headers: { 'x-setup-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  // sent: what was sent about a person. Whether one click is offered is asked before.
  return { a, base, call, done, key: s.key, sent: () => a.seen.filter((x) => x.name !== 'GET /v1/auth/google'), settled: () => until(async () => { const v = await call('state'); return v.step !== 'working' && v; }) };
}
const HER = { name: 'Asha', email: 'asha@example.com', terms: true };

test('the setup page, from a name to a linked database', async (t) => {
  const links = [], s = await setup(t, { link: async (c, isNew) => links.push([c, isNew]) });
  assert.equal((await s.call('state')).step, 'details');
  for (const [body, words] of [[{ ...HER, name: ' ' }, /name/], [{ ...HER, email: 'asha' }, /email/], [{ ...HER, terms: false }, /terms/], [{ ...HER, terms: 'on' }, /terms/]]) { const r = await s.call('start', body); assert.equal(r.status, 400); assert.match(r.error, words); }
  assert.deepEqual(s.sent(), [], 'nothing is sent before the person agrees');
  const sent = await s.call('start', HER); assert.deepEqual([sent.step, sent.email, sent.isNew], ['code', 'asha@example.com', true]);
  assert.match((await s.call('code', { code: '12' })).error, /6 numbers/); const bad = await s.call('code', { code: '000 000' }); assert.equal(bad.step, 'code'); assert.match(bad.error, /not right/);
  assert.match((await s.call('code', { code: '123 456' })).step, /working|done/);
  assert.equal((await s.settled()).step, 'done'); assert.deepEqual(links, [[{ url: local.env.OC_URL, token: TOKEN, isNew: true }, true]]);
  await until(() => !s.a.sessions.size); await until(() => s.done.length);
  assert.match((await s.call('restart', {})).error, /already linked/);
  assert.ok(!JSON.stringify(await s.call('state')).includes(TOKEN), 'the page never sees the key');
});

test('a database that is there is linked only after a yes', async (t) => {
  const links = [], s = await setup(t, { people: { 'asha@example.com': { second: true, database: true } }, link: async (c) => links.push(c) });
  await s.call('start', HER); assert.equal((await s.call('code', { code: '123456' })).step, 'second');
  const held = await s.call('code', { code: '654321' }); assert.deepEqual([held.step, held.name], ['held', 'my-free-db']);
  assert.match((await s.call('renew', {})).error, /tick/); assert.equal(links.length, 0); assert.ok(!s.a.seen.some((x) => x.name.includes('rotate')));
  await s.call('renew', { sure: true }); assert.equal((await s.settled()).step, 'done'); assert.equal(links.length, 1);
});

// Presses Continue with Google and follows the browser until it is back on the setup page.
async function click(s) {
  const { go } = await s.call('google', { from: s.base }); let at = go;
  for (let i = 0; i < 3; i++) { const r = await fetch(at, { redirect: 'manual' }), to = r.headers.get('location'); if (!to) break; at = new URL(to, at).href; if (new URL(at).pathname === '/setup') break; }
  return { go, at };
}
test('one click with Google, and the planner knows who it is', async (t) => {
  const links = [], s = await setup(t, { google: { email: 'asha.rao@example.com', name: 'Asha Rao' }, link: async (c, isNew) => links.push([c, isNew]) });
  assert.deepEqual(await s.call('state'), { status: 200, step: 'details', oneClick: true });
  for (const from of ['https://a.example', 'http://a.example:8080', 'http://localhost:8080/x', 'http://localhost.a.example', '', 5]) assert.match((await s.call('google', { from })).error, /on the computer that runs the app/);
  const { go, at } = await click(s), sent = new URL(go).searchParams;
  assert.equal(sent.get('redirect_uri'), `${s.base}/setup/google`); assert.equal(at, `${s.base}/setup#${s.key}`, 'the code is gone from the address, and the setup key is back');
  assert.ok(!go.includes(s.key), 'the setup key stays here');
  const end = await s.settled(); assert.deepEqual([end.step, end.me], ['done', { name: 'Asha Rao', email: 'asha.rao@example.com' }]); assert.deepEqual(links, [[{ url: local.env.OC_URL, token: TOKEN, isNew: true }, true]]);
  assert.ok(!JSON.stringify(end).includes(TOKEN)); assert.ok(!s.a.seen.some((x) => /signup|otp/.test(x.name)));
});
test('one click finds the database that is there, and asks before it makes a new key', async (t) => {
  const links = [], s = await setup(t, { people: { 'asha.rao@example.com': { database: true } }, google: { email: 'asha.rao@example.com', name: 'Asha' }, link: async (c) => links.push(c) }), keys = () => s.a.seen.filter((x) => x.body.new_key).length;
  await click(s); const held = await s.settled(); assert.deepEqual([held.step, held.name], ['held', 'my-free-db']); assert.match((await s.call('renew', {})).error, /tick/); assert.deepEqual([links.length, keys()], [0, 0]);
  await s.call('renew', { sure: true }); const end = await s.settled(); assert.deepEqual([end.step, end.me, links.length, keys()], ['done', undefined, 1, 1], 'a planner that is there already knows its people');
});
test('one click that does not work says why, and the other ways are there', async (t) => {
  const google = { email: 'asha.rao@example.com', error: 'link_needed' }, s = await setup(t, { google });
  await click(s); let now = await s.settled(); assert.deepEqual([now.step, now.oneClick], ['details', true]); assert.match(now.error, /already.*your email/);
  for (const [error, words] of [['cancelled', /closed the Google page/], ['constructor', /did not let us in/]]) { google.error = error; await click(s); now = await s.settled(); assert.equal(now.step, 'details'); assert.match(now.error, words); }
  // Someone else's way back: no key for them, and nothing happens. Nor a second time for ours.
  delete google.error; const { go } = await s.call('google', { from: s.base }), back = (await fetch(go, { redirect: 'manual' })).headers.get('location'), get = async (u) => (await fetch(u, { redirect: 'manual' })).headers.get('location');
  assert.equal(await get(`${s.base}/setup/google?code=x&state=${'a'.repeat(43)}`), '/setup'); assert.equal(await get(`${s.base}/setup/google`), '/setup'); now = await s.call('state'); assert.deepEqual([now.step, now.error], ['details', undefined], 'an old message is not shown again');
  assert.equal(await get(back), `/setup#${s.key}`); assert.equal(await get(back), '/setup'); assert.equal((await s.settled()).step, 'done');
  // No place for a key: said before the person goes to Google.
  const file = join(dir, 'b-file'); writeFileSync(file, ''); const full = await setup(t, { google, check: connectionStore({ DATA_DIR: join(file, 'data') }).check });
  assert.match((await full.call('google', { from: full.base })).error, /cannot write in the folder/);
  const off = await setup(t); assert.equal((await off.call('state')).oneClick, false);
  // A service that does not answer is not asked at every look.
  let n = 0, at = 0; const flaky = createGoogle({ now: () => at, fetch: async () => { if (!n++) throw new Error('no internet'); return Response.json({ apps: true }); } });
  assert.deepEqual([await flaky.offered(), await flaky.offered(), n], [false, false, 1]); at = 10_001; assert.deepEqual([await flaky.offered(), await flaky.offered(), n], [true, true, 2]);
  // A way back that is too old, or only looked at.
  const slow = createGoogle({ now: () => at, fetch: async () => Response.json({ msa: { version: '1' } }) }), trip = async () => new URLSearchParams({ code: 'x', state: new URL(await slow.begin('http://localhost:1/setup/google')).searchParams.get('state') });
  let q = await trip(); at += 19 * 60_000; assert.equal(typeof slow.returned(q), 'function'); q = await trip(); at += 21 * 60_000; assert.equal(slow.returned(q), null);
  const look = await setup(t, { google }), way = (await fetch((await look.call('google', { from: look.base })).go, { redirect: 'manual' })).headers.get('location');
  assert.equal((await fetch(way, { method: 'HEAD', redirect: 'manual' })).headers.get('location'), '/setup'); assert.equal((await fetch(way, { redirect: 'manual' })).headers.get('location'), `/setup#${look.key}`);
});
test('one click stays there after a new start', async (t) => {
  const google = { email: 'asha.rao@example.com', name: 'Asha' }, s = await setup(t, { people: { 'asha.rao@example.com': { database: true } }, google });
  await click(s); assert.equal((await s.settled()).step, 'held'); const fresh = await s.call('restart', {}); assert.deepEqual([fresh.step, fresh.oneClick], ['details', true]);
  await click(s); assert.equal((await s.settled()).step, 'held'); s.a.codes.clear();
  const late = await s.call('renew', { sure: true }); assert.deepEqual([late.status, late.step, late.oneClick], [400, 'details', true]); assert.match(late.error, /expired/);
  assert.equal((await s.call('google', { from: s.base })).oneClick, true);
});
test('two tabs never link two databases', async (t) => {
  // The email way is making a database when the browser comes back from Google.
  let ready; const links = [], mine = { url: local.env.OC_URL, token: TOKEN }, account = { sendCode: async () => ({ isNew: true }), enterCode: async () => ({ second: false }), freeDatabase: () => new Promise((r) => { ready = () => r(mine); }), signOut() {} };
  const google = { email: 'asha.rao@example.com', name: 'Asha' }, s = await setup(t, { google, account, link: async (c) => links.push(c) });
  const { go } = await s.call('google', { from: s.base }); await s.call('start', HER); const code = s.call('code', { code: '123456' }); await until(() => ready);
  assert.equal((await s.call('state')).step, 'working', 'the other tab waits too');
  const back = (await fetch(go, { redirect: 'manual' })).headers.get('location'); assert.equal((await fetch(back, { redirect: 'manual' })).status, 302);
  ready(); await code; assert.equal((await s.settled()).step, 'done'); assert.equal(links.length, 1); assert.ok(!s.a.seen.some((x) => x.name.endsWith('/connect')), 'the second one is not even made');
  // A tab that gives up at Google does not disturb the one that waits for a code.
  const two = await setup(t, { google: { ...google, error: 'cancelled' } }), trip = (await two.call('google', { from: two.base })).go; await two.call('start', HER);
  await fetch((await fetch(trip, { redirect: 'manual' })).headers.get('location'), { redirect: 'manual' }); assert.deepEqual(await two.settled(), { status: 200, step: 'code', email: 'asha@example.com', isNew: true });
});
test('a typed database can have people, so nobody is added to it', async (t) => {
  t.mock.method(console, 'error', () => {});
  let bad = true; const s = await setup(t, { google: { email: 'asha.rao@example.com', name: 'Asha' }, link: async () => { if (bad) throw new Error('asleep'); } });
  await click(s); assert.equal((await s.settled()).step, 'retry'); bad = false;
  await s.call('paste', { url: local.env.OC_URL, token: TOKEN }); const end = await s.settled(); assert.deepEqual([end.step, end.me], ['done', undefined]);
});

test('only the person with the link can set up', async (t) => {
  const s = await setup(t);
  assert.deepEqual(await (await fetch(`${s.base}/healthz`)).json(), { ok: true, setup: true }); assert.equal((await fetch(`${s.base}/api/me`)).status, 503);
  const home = await fetch(`${s.base}/`, { redirect: 'manual' }); assert.deepEqual([home.status, home.headers.get('location')], [302, '/setup']);
  assert.equal(await (await fetch(`${s.base}/setup`)).text(), '/setup/index.html'); assert.equal((await fetch(`${s.base}/js/app.js`, { redirect: 'manual' })).status, 302);
  assert.equal((await s.call('nothing', {})).status, 404); assert.equal((await s.call('constructor', {})).status, 404);
  for (let i = 0; i < 25; i++) assert.equal((await s.call('start', HER, i % 2 ? 'wrong' : '')).status, 403);
  assert.equal((await s.call('state')).step, 'details', 'strangers cannot lock the owner out'); assert.deepEqual(s.sent(), []);
  assert.equal(await (await fetch(`${s.base}/sw.js`)).text(), '/sw.js', 'a browser that has used the app gets the newest worker');
});

test('a database that is not ready can be tried again, a typed key that is refused cannot', async (t) => {
  let answer = new Error('asleep'); const s = await setup(t, { link: async () => { if (answer) throw answer; } });
  t.mock.method(console, 'error', () => {});
  const mine = { url: local.env.OC_URL, token: TOKEN };
  assert.match((await s.call('paste', { ...mine, url: 'nothing' })).error, /address/);
  await s.call('paste', mine); assert.equal((await s.settled()).step, 'retry');
  assert.equal((await s.call('restart', {})).step, 'details', 'a wrong address is not a dead end'); await s.call('paste', mine); assert.equal((await s.settled()).step, 'retry');
  answer = Object.assign(new Error('no'), { status: 401 }); await s.call('again', {}); const no = await s.settled(); assert.equal(no.step, 'details'); assert.match(no.error, /did not accept/);
  answer = null; await s.call('paste', mine); assert.equal((await s.settled()).step, 'done');
});

test('a key that was made just now is never lost', async (t) => {
  t.mock.method(console, 'error', () => {});
  // It is kept before anything waits, also before the sign-in ends.
  const order = [], one = await setup(t, { link: async (c, isNew) => order.push(isNew, one.a.seen.some((x) => x.name.includes('signout'))) });
  await one.call('start', HER); await one.call('code', { code: '123456' }); await one.settled(); assert.deepEqual(order, [true, false]);
  // The database can need some time to hear of a new key.
  let n = 0; const late = await setup(t, { link: async () => { if (++n < 6) throw Object.assign(new Error('no'), { status: 401 }); } });
  await late.call('start', HER); await late.call('code', { code: '123456' }); assert.equal((await late.settled()).step, 'done'); assert.equal(n, 6);
  const never = await setup(t, { patience: 30, link: async () => { throw Object.assign(new Error('no'), { status: 401 }); } });
  await never.call('start', HER); await never.call('code', { code: '123456' }); assert.equal((await never.settled()).step, 'retry');
  // No key is made when there is no place for it.
  const file = join(dir, 'a-file'); writeFileSync(file, ''); const store = connectionStore({ DATA_DIR: join(file, 'data') }), full = await setup(t, { check: store.check });
  await full.call('start', HER); const r = await full.call('code', { code: '123456' }); assert.equal(r.step, 'signedIn'); assert.match(r.error, /cannot write in the folder/);
  assert.ok(!full.a.seen.some((x) => x.name.includes('provision')));
});

test('a new sign-in can start while the last one ends', async () => {
  const sent = []; let end; const me = createAccount({ fetch: async (url, o) => { const path = new URL(url).pathname; sent.push([path, o.headers.cookie]); if (path.endsWith('signout')) await new Promise((r) => { end = r; }); return Response.json({ msa: { version: '1' } }, { headers: { 'set-cookie': `oc_session=${sent.length}` } }); } });
  await me.sendCode({ email: 'a@example.com', name: 'Asha' }); await me.enterCode('123456'); const out = me.signOut();
  await me.sendCode({ email: 'b@example.com', name: 'Asha' }); await me.enterCode('123456'); end(); await out;
  await me.enterSecondCode('123456'); assert.deepEqual(sent.map((x) => x[1]), [undefined, 'oc_session=1', 'oc_session=2', 'oc_session=3', undefined, 'oc_session=5', 'oc_session=6', 'oc_session=7']);
});

test('a free database is asked at a calm pace, and gets time to wake up', async () => {
  let at = 0; const waits = [], turn = pacer({ rate: 25, burst: 50 }, () => at, async (ms) => { waits.push(ms); at += ms; });
  await Promise.all(Array.from({ length: 100 }, turn)); assert.equal(waits.length, 50); assert.ok(Math.abs(at - 2000) < 1, `${at}`);
  at += 60_000; waits.length = 0; await Promise.all(Array.from({ length: 50 }, turn)); assert.equal(waits.length, 0);
  let n = 0; const fetch = async () => (++n < 6 ? new Response('{"error":"waking"}', { status: 503, headers: { 'retry-after': '0.01' } }) : Response.json({ rows: [] }));
  const free = { url: 'https://a.free.originchain.ai/v1/tenants/x', token: TOKEN, fetch };
  await createDb(free).find('users', { email: 'a' }); assert.equal(n, 6);
});

// ---------- the real start ----------
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function start(t, env, ...args) {
  const port = await freePort(), { OC_URL, OC_TOKEN, APP_URL, NODE_ENV, ...clean } = process.env, app = spawn(process.execPath, ['server/index.js', ...args], { env: { ...clean, PORT: port, OPEN_BROWSER: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = ''; for (const s of [app.stdout, app.stderr]) s.on('data', (x) => { said += x; });
  const ended = new Promise((r) => app.on('exit', r)); t.after(() => { app.kill(); return ended; });
  return { base: `http://localhost:${port}`, port, said: () => said, says: (x) => until(() => x.exec(said)), stop: async () => { app.kill(); return ended; }, ended };
}

test('first start: the link in the terminal, then the app; next start: the app at once', async (t) => {
  const DATA_DIR = join(dir, 'first'), file = join(DATA_DIR, 'connection.json'), one = await start(t, { DATA_DIR });
  const [, key] = await one.says(/\/setup#([\w-]{20,})/), send = (name, body) => fetch(`${one.base}/setup/api/${name}`, { method: 'POST', headers: { 'x-setup-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const state = async () => (await fetch(`${one.base}/setup/api/state`, { headers: { 'x-setup-key': key } })).json();
  const page = await fetch(`${one.base}/setup`); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'none'/); assert.match(await page.text(), /Set up The Big Fat Wedding/);
  await send('paste', { url: local.env.OC_URL, token: 'the-wrong-key-for-this-one' }); assert.match((await until(async () => { const s = await state(); return s.step !== 'working' && s; })).error, /did not accept/);
  assert.ok(!existsSync(file), 'a key that does not work is not kept');
  await send('paste', { url: local.env.OC_URL, token: TOKEN }); await until(async () => (await state().catch(() => ({ step: 'done' }))).step === 'done');
  await one.says(/is running/); assert.deepEqual(await (await fetch(`${one.base}/healthz`)).json(), { ok: true });
  assert.equal((await fetch(`${one.base}/setup/api/state`, { headers: { 'x-setup-key': key } })).status, 200); assert.equal((await fetch(`${one.base}/api/me`)).status, 200);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { url: local.env.OC_URL, token: TOKEN }); assert.ok(!one.said().includes(TOKEN)); await one.stop();

  const two = await start(t, { DATA_DIR, OPERATOR_NAME: 'Asha', OPERATOR_EMAIL: 'asha@example.com' }); await two.says(/is running/); assert.doesNotMatch(two.said(), /setup#/);
  assert.deepEqual((await (await fetch(`${two.base}/api/me`)).json()).features.site, { name: 'Asha', email: 'asha@example.com' }); await two.stop();

  writeFileSync(file, JSON.stringify({ url: local.env.OC_URL, token: 'a-key-that-was-changed-later' }));
  const three = await start(t, { DATA_DIR }); await three.says(/setup#/); assert.match(three.said(), /does not accept the saved key/); await three.stop();
});

test('a start that cannot work says why', async (t) => {
  for (const [env, words, ...args] of [[{ APP_URL: 'http://a.example' }, /APP_URL/], [{ OC_URL: local.env.OC_URL }, /both/], [{ ...local.env, OC_TOKEN: 'the-wrong-key-for-this-one' }, /401/], [{ ...local.env, OC_TOKEN: TOKEN }, /come first/, '--link'], [{ DATA_DIR: join(process.execPath, 'x') }, /cannot write/]]) {
    const s = await start(t, { DATA_DIR: join(dir, 'none'), ...env }, ...args); assert.equal(await s.ended, 1); assert.match(s.said(), words);
  }
});

test('GitHub Codespaces', () => {
  assert.equal(codespace({ CODESPACE_NAME: 'happy-wedding', GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev' }), 'https://happy-wedding-8080.app.github.dev'); assert.equal(codespace({}), '');
});
