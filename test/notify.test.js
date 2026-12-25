import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createVerify, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { startLocal } from './stand-in.js';
import { createDb } from '../server/db.js';
import { createApp } from '../server/index.js';
import { at, createNotify, dayOf, isQuiet, lockSafe } from '../server/notify.js';
import { createPush, encrypt, newVapidKeys, readSubscription } from '../server/push.js';
import { compose, createMail, signAws } from '../server/mail.js';
import { sha } from '../server/auth.js';

// ---------- one server, one clock that only moves when a test says so ----------
let T = at('2027-01-04', '12:00'), local, db, notify, app, base, pushed = [], answer = () => 'sent';
const now = () => T, MIN = 60_000, HOUR = 60 * MIN;
const push = { features: { push: true, vapid: 'x', apps: true }, async send(device, m) { pushed.push({ device: device.id, ...m }); return answer(device); } };
const loose = Object.fromEntries(['start', 'move', 'link', 'email', 'token', 'write'].map((k) => [k, [1e6, 1000]]));
const boot = () => createNotify({ db, now, push });
async function serve() {
  notify = boot();
  app?.closeAllConnections(); app?.close();
  const emit = (e) => { const p = Promise.resolve(notify.emit(e)).finally(() => pending.delete(p)); pending.add(p); return p; };
  app = createApp({ db, buildPlan: () => [], env: {}, now, notify: { ...notify, emit, start() {}, stop() {} }, limits: loose, mail: { ready: false } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.address().port}`;
}
before(async () => { local = await startLocal(); db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN }); await db.init(); await serve(); });
after(async () => { app.closeAllConnections(); app.close(); await local.close(); });
beforeEach(() => { pushed = []; answer = () => 'sent'; });

async function call(who, method, path, body, status) {
  const r = await fetch(base + path, { method, headers: { ...(who ? { authorization: `Bearer ${who.token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const out = await r.json();
  if (status) assert.equal(r.status, status, JSON.stringify(out)); else assert.ok(r.ok, `${r.status} ${JSON.stringify(out)}`);
  return out;
}
let n = 0;
async function person(name, reach = true) {
  const r = await call(null, 'POST', '/api/start', { name, contact: `n${++n}@example.com`, device: { name: `${name} phone`, platform: 'android' } });
  const p = { ...r.user, token: r.token, device: sha(r.token) };
  if (reach) await call(p, 'POST', '/api/push', { kind: 'fcm', fid: `fid-number-${n}` });
  return p;
}
async function wedding(owner) { return (await call(owner, 'POST', '/api/weddings', { bride: 'Asha', groom: 'Ravi', side: 'bride', date: '2027-02-13', ceremonies: [] })).id; }
async function joins(owner, wid, p, role) { const { url } = await call(owner, 'POST', `/api/weddings/${wid}/invites`, { name: p.name, relation: 'Friend', side: 'both', role }); await call(p, 'POST', `/api/invites/${url.split('/').pop()}`, {}); }
const add = async (p, wid, kind, data) => (await call(p, 'POST', `/api/weddings/${wid}/items`, { items: [{ kind, data }] })).items[0].id;
const edit = (p, wid, id, data) => call(p, 'PATCH', `/api/weddings/${wid}/items`, { items: [{ id, data }] });
const pending = new Set();   // the server does not wait for emit, so we do
const settle = async () => { do { await new Promise((r) => setTimeout(r, 20)); await Promise.allSettled(pending); } while (pending.size); };
const go = async (day, time) => { const to = at(day, time); assert.ok(to >= T, 'the clock goes forward only'); T = to; await notify.tick(); };
const tick = async (ms = MIN) => { await settle(); T += ms; await notify.tick(); };
const to = (p) => pushed.filter((m) => m.device === p.device);
const inbox = async (p) => (await call(p, 'GET', '/api/notices')).notices;

test('India time and the quiet hours', () => {
  assert.equal(dayOf(at('2027-01-05', '00:10')), '2027-01-05');
  assert.equal(dayOf(at('2027-01-05', '23:50')), '2027-01-05');
  assert.deepEqual(['07:59', '08:00', '21:29', '21:30', '02:00'].map((x) => isQuiet(at('2027-01-05', x))), [true, false, false, true, true]);
});
test('nothing private on a lock screen', () => {
  const guests = new Set(['ramesh']);
  for (const bad of ['Call 98450 12345', 'Pay ₹5,000 to the hall', 'Pay Rs 500', 'Give 2 lakh', 'Pick up Ramesh', 'Ring 9845012345']) assert.equal(lockSafe(bad, guests), '', bad);
  for (const good of ['Book the hall', 'Buy 12 sarees', 'Ramya’s blouse']) assert.equal(lockSafe(good, guests), good);
});

test('a task given to me: one message a minute later, none to the giver, grouped when several', async () => {
  const a = await person('Asha'), b = await person('Meera'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await tick(); pushed = [];
  const one = await add(a, wid, 'task', { title: 'Book the hall', assignee: b.id });
  await settle(); await notify.tick(); assert.equal(pushed.length, 0, 'waits a minute for more');
  await tick();
  assert.equal(to(b).length, 1); assert.equal(to(a).length, 0);
  assert.equal(to(b)[0].title, 'Asha gave you a task'); assert.equal(to(b)[0].body, 'Book the hall'); assert.match(to(b)[0].url, /^\/notifications\?open=/);
  const [note] = await inbox(b);
  assert.equal(note.href, `/task/${one}`); assert.equal(note.seen, false);
  assert.equal((await call(b, 'GET', `/api/weddings/${wid}/sync?since=0`)).unread, 1);
  for (const title of ['Call the band', 'Order flowers', 'Ring 9845012345']) await add(a, wid, 'task', { title, assignee: b.id });
  await tick();
  assert.equal(to(b).length, 2); assert.equal(to(b)[1].title, 'Asha gave you 3 tasks'); assert.doesNotMatch(to(b)[1].body, /98450/);
  // Finished before the message went out: no message.
  const quick = await add(a, wid, 'task', { title: 'Buy fruit', assignee: b.id }); await settle(); await edit(b, wid, quick, { done: true }); await tick();
  assert.equal(to(b).length, 2);
});

test('finished tasks reach the admin once, together', async () => {
  const a = await person('Uma'), b = await person('Kiran'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await tick(); pushed = [];
  const ids = []; for (const title of ['One', 'Two', 'Three']) ids.push(await add(a, wid, 'task', { title }));
  for (const id of ids) { await edit(b, wid, id, { done: true }); await settle(); }
  await tick(); assert.equal(to(a).length, 0);
  await tick(15 * MIN);
  assert.equal(to(a).length, 1); assert.equal(to(a)[0].title, 'Kiran finished 3 tasks'); assert.equal(to(b).length, 0);
});

test('due tomorrow, today and late: once a morning at 9, never again after a restart', async () => {
  const a = await person('Leela'), b = await person('Dev'), h = await person('Hari'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await joins(a, wid, h, 'helper');
  const mine = await add(b, wid, 'task', { title: 'Pay the band', due: '2027-01-06', assignee: b.id });
  await add(a, wid, 'task', { title: 'Nobody has this', due: '2027-01-06' });
  await add(b, wid, 'todo', { title: 'My secret', due: '2027-01-06' });
  await notify.tick(); pushed = [];
  await go('2027-01-05', '08:59'); assert.equal(pushed.filter((m) => m.tag === 'due').length, 0);
  await go('2027-01-05', '09:00');
  assert.equal(to(b).length, 1); assert.equal(to(b)[0].title, '2 things to do tomorrow'); assert.match(to(b)[0].body, /Pay the band/);
  assert.equal(to(a)[0].body, 'Nobody has this', 'tasks of nobody go to the admin, private lists never do');
  assert.equal(to(h).length, 0);
  await serve(); await notify.tick(); T += MIN; await notify.tick();
  assert.equal(to(b).length, 1, 'a restart repeats nothing');
  await add(b, wid, 'task', { title: 'Added at noon', due: '2027-01-05', assignee: b.id }); await tick(); await tick();
  assert.equal(to(b).length, 1);
  pushed = []; await go('2027-01-06', '09:00'); assert.equal(to(b)[0].title, '2 things to do today');
  await edit(b, wid, mine, { done: true });
  pushed = []; await go('2027-01-07', '09:01'); assert.equal(to(b)[0].title, '1 thing is late'); assert.equal(to(b)[0].body, 'My secret');
  pushed = []; await go('2027-01-08', '09:01'); assert.equal(to(b).length, 0, 'late is said once');
});

test('ceremonies: the day before and two hours before, for everyone; not when moved or finished', async () => {
  const a = await person('Nila'), v = await person('Vani'), wid = await wedding(a);
  await joins(a, wid, v, 'viewer');
  const haldi = await add(a, wid, 'ceremony', { name: 'Haldi', date: '2027-01-10', time: '16:30', venue: 'Home', plate: 900 });
  await add(a, wid, 'ceremony', { name: 'Early puja', date: '2027-01-10', time: '05:30' });
  await go('2027-01-08', '12:00'); await notify.tick(); pushed = [];
  await go('2027-01-09', '10:00');
  assert.deepEqual(to(v).map((m) => m.title).sort(), ['Early puja is tomorrow', 'Haldi is tomorrow']);
  assert.match(to(v).find((m) => /Haldi/.test(m.title)).body, /^At 4:30 pm, Home$/);
  pushed = []; await go('2027-01-10', '08:00'); assert.equal(to(v).length, 0, 'the early one is over by then');
  await go('2027-01-10', '14:29'); assert.equal(pushed.length, 0);
  await go('2027-01-10', '14:30'); assert.equal(to(v)[0].title, 'Haldi starts at 4:30 pm'); assert.equal((await inbox(v))[0].href, `/ceremony/${haldi}`);
  await go('2027-01-10', '14:35'); assert.equal(to(v).length, 1);
});

test('payments: 3 days and 1 day before, only for people who may see money, no amount', async () => {
  const a = await person('Rani'), h = await person('Hema'), e = await person('Esha'), wid = await wedding(a);
  await joins(a, wid, h, 'viewer'); await joins(a, wid, e, 'editor'); await call(a, 'PATCH', `/api/weddings/${wid}/members/${e.id}`, { money: false });
  const vendor = await add(a, wid, 'vendor', { name: 'Raju Decor' }), pay = await add(a, wid, 'payment', { for: vendor, label: 'Advance', amount: 50000, date: '2027-01-15' });
  await notify.tick(); pushed = [];
  await go('2027-01-12', '10:30');
  assert.equal(to(a).length, 1); assert.equal(to(a)[0].title, 'A payment is due in 3 days'); assert.doesNotMatch(JSON.stringify(pushed), /50,?000|Raju/);
  assert.equal(to(h).length + to(e).length, 0);
  assert.match((await inbox(a))[0].text, /Advance, Raju Decor/);
  await edit(a, wid, pay, { state: 'paid' });
  pushed = []; await go('2027-01-14', '10:30'); assert.equal(to(a).length, 0, 'paid already');
});

test('fittings and the purohit the day before, and my own reminder at its time', async () => {
  const a = await person('Tara'), v = await person('Veda'), wid = await wedding(a);
  await joins(a, wid, v, 'viewer');
  await add(a, wid, 'outfit', { name: 'Red saree', fittingDate: '2027-01-17', fittingTime: '11:00' });
  await add(a, wid, 'booking', { name: 'Shastri ji', role: 'Purohit', date: '2027-01-17', phone: '9845012345' });
  await add(v, wid, 'todo', { title: 'Take the pills', due: '2027-01-16', remind: '14:20' });
  await add(v, wid, 'todo', { title: 'Pack', due: '2027-01-16', remind: '23:00' });
  await notify.tick(); pushed = [];
  await go('2027-01-16', '10:00');
  assert.deepEqual(to(a).map((m) => m.title).sort(), ['Fitting tomorrow', 'Purohit tomorrow']); assert.equal(to(v).length, 0);
  await go('2027-01-16', '14:19'); assert.equal(to(v).length, 0);
  await go('2027-01-16', '14:20'); assert.deepEqual([to(v)[0].title, to(v)[0].body], ['Your reminder', 'Take the pills']);
  await go('2027-01-16', '21:25'); assert.equal(to(v)[1].body, 'Pack', 'late ones come just before the quiet hours');
});

test('guest replies come once, at 7 in the evening, without names', async () => {
  const a = await person('Gita'), wid = await wedding(a), c = await add(a, wid, 'ceremony', { name: 'Wedding', date: '2027-02-13' });
  for (const name of ['Sharma', 'Verma']) await add(a, wid, 'guest', { name, count: 4, invited: [c] });
  const { items } = await call(a, 'GET', `/api/weddings/${wid}/sync?since=0`);
  await go('2027-01-17', '11:00'); pushed = [];
  for (const g of items.filter((i) => i.kind === 'guest')) await call(null, 'POST', `/api/rsvp/${g.rsvp}`, { status: 'coming', coming: 2, attending: [c] });
  await tick(); assert.equal(pushed.length, 0);
  await go('2027-01-17', '19:00');
  assert.equal(to(a).length, 1); assert.equal(to(a)[0].title, '2 guests replied'); assert.doesNotMatch(JSON.stringify(to(a)), /Sharma|Verma/);
  assert.match((await inbox(a))[0].text, /Sharma: coming/);
});

test('quiet at night, except a phone move; the wait survives a restart', async () => {
  const a = await person('Isha'), b = await person('Jay'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await tick();
  await go('2027-01-17', '21:45'); pushed = [];
  await add(a, wid, 'task', { title: 'Late idea', assignee: b.id }); await tick(5 * MIN);
  assert.equal(to(b).length, 0); assert.equal((await inbox(b))[0].type, 'assigned', 'the inbox has it at once');
  const { code } = await call(b, 'POST', '/api/moves', {});
  await call(null, 'POST', '/api/move/code', { code, device: { name: 'New Pixel', platform: 'android' } }); await settle();
  assert.equal(to(b).length, 1); assert.equal(to(b)[0].urgent, true); assert.doesNotMatch(to(b)[0].body, /Pixel/);
  const move = (await inbox(b)).find((x) => x.type === 'move'); assert.ok(move.move); assert.match(move.text, /New Pixel/);
  await serve(); await go('2027-01-18', '07:59'); assert.equal(to(b).length, 1);
  await go('2027-01-18', '08:00'); assert.equal(to(b).length, 2); assert.equal(to(b)[1].body, 'Late idea');
});

test('at most 5 a day, small news 3, then one summary', async () => {
  const a = await person('Omana'), b = await person('Pari'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await tick(); await go('2027-01-19', '10:00'); pushed = [];
  for (let i = 0; i < 8; i++) { await add(a, wid, 'task', { title: `Job ${i}`, assignee: b.id }); await tick(2 * MIN); }
  assert.equal(to(b).length, 5);
  await go('2027-01-19', '20:29'); assert.equal(to(b).length, 5);
  await go('2027-01-19', '20:30'); assert.equal(to(b).length, 6); assert.equal(to(b)[5].title, 'You have 8 new updates');
  await add(a, wid, 'task', { title: 'One more', assignee: b.id }); await tick(5 * MIN); assert.equal(to(b).length, 6);
  const task = await add(a, wid, 'task', { title: 'Talk' }); await go('2027-01-20', '10:30'); pushed = [];
  for (let i = 0; i < 5; i++) { await call(b, 'POST', `/api/weddings/${wid}/comments`, { item: task, text: `Hello ${i}` }); await tick(2 * MIN); }
  assert.equal(to(a).length, 3);
});

test('kinds can be turned off, read messages are not pushed, dead phones are forgotten', async () => {
  const a = await person('Sita'), b = await person('Tej'), wid = await wedding(a);
  await joins(a, wid, b, 'editor'); await tick(); await go('2027-01-21', '11:00'); pushed = [];
  await call(b, 'PATCH', '/api/account', { prefs: { n_assigned: false } });
  await add(a, wid, 'task', { title: 'Quiet one', assignee: b.id }); await tick(); assert.equal(to(b).length, 0); assert.equal((await inbox(b)).length, 0);
  await call(b, 'PATCH', '/api/account', { prefs: { n_assigned: null } });
  await add(a, wid, 'task', { title: 'Read at once', assignee: b.id }); await settle();
  assert.equal((await call(b, 'POST', '/api/notices/seen', { all: true })).unread, 0); await tick(); assert.equal(to(b).length, 0);
  answer = () => 'gone';
  await add(a, wid, 'task', { title: 'To a dead phone', assignee: b.id }); await tick(); assert.equal(to(b).length, 1);
  assert.equal((await db.get('devices', b.device)).push, ''); assert.equal((await call(b, 'GET', '/api/notices')).push.on, false);
  await call(b, 'DELETE', '/api/notices', { all: true }); assert.equal((await inbox(b)).length, 0);
});

test('people see and change only their own; what they may no longer see is gone from the inbox', async () => {
  const a = await person('Wafa'), b = await person('Yash'), x = await person('Zoya'), wid = await wedding(a);
  await joins(a, wid, b, 'helper'); await tick();
  await add(a, wid, 'task', { title: 'For Yash', assignee: b.id }); await tick();
  const [m] = await inbox(b);
  await call(x, 'DELETE', '/api/notices', { ids: [m.id] }); await call(x, 'POST', '/api/notices/seen', { ids: [m.id] });
  assert.equal((await inbox(b))[0].seen, false);
  await edit(a, wid, (await db.find('items', { wedding_id: wid })).find((r) => r.kind === 'task').id, { assignee: a.id });
  assert.doesNotMatch(JSON.stringify(await inbox(b)), /For Yash/);
  await call(null, 'GET', '/api/notices', null, 401);
  await call(a, 'DELETE', `/api/weddings/${wid}/members/${b.id}`); assert.equal((await inbox(b)).length, 0);
  await call(b, 'DELETE', '/api/account', { confirm: 'DELETE' });
  assert.equal((await db.find('sends', { user_id: b.id })).length, 0);
  await tick(); await notify.tick();
});

// ---------- web push and Firebase ----------
test('a ceremony that is moved closer is told to everyone', async () => {
  const a = await person('Asha'), b = await person('Bina'), wid = await wedding(a); await joins(a, wid, b, 'editor');
  await go('2027-01-26', '21:28');
  const haldi = await add(a, wid, 'ceremony', { name: 'Haldi', date: '2027-01-27', time: '18:00' }), sangeet = await add(a, wid, 'ceremony', { name: 'Sangeet', date: '2027-02-05', time: '18:00' }), hall = await add(a, wid, 'payment', { label: 'Advance', amount: 5, date: '2027-02-06' });
  await go('2027-01-27', '10:20'); await tick(); await go('2027-01-27', '14:30'); pushed = [];
  await edit(a, wid, haldi, { time: '16:00' }); await edit(a, wid, sangeet, { date: '2027-01-28', time: '11:00' }); await edit(a, wid, hall, { date: '2027-01-28' }); await tick(); await tick();
  for (const p of [a, b]) { const all = (await inbox(p)).map((x) => x.title).join('. '); assert.match(all, /Haldi starts at 4 pm/); assert.match(all, /Sangeet is on Thu 28 Jan/); assert.match(all, /payment is due on Thu 28 Jan/i); }
  const said = pushed.length; await tick(); assert.equal(pushed.length, said, 'once');
});

test('web push: the example of RFC 8291, and only real push services', () => {
  const raw = (s) => Buffer.from(s, 'base64url');
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal(encrypt('When I grow up, I want to be a watermelon', keys, { secret: raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: raw('DGv6ra1nlYgDCS1FRnbzlw') }).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.ok(readSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys }));
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) assert.equal(readSubscription({ endpoint, keys }), null, endpoint);
  assert.equal(readSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { ...keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url') } }), null);
});
test('web push and Firebase requests are signed; dead addresses are reported', async () => {
  const k = newVapidKeys(), phone = createECDH('prime256v1'); phone.generateKeys();
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const calls = []; let status = 201;
  const fetch = async (url, init) => { calls.push({ url: String(url), ...init }); return /oauth2/.test(url) ? Response.json({ access_token: 'tok' }) : new Response('{}', { status }); };
  const p = createPush({ fetch, now, env: { VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, APP_URL: 'https://x.example', FIREBASE_SERVICE_ACCOUNT: Buffer.from(JSON.stringify({ project_id: 'demo', client_email: 'a@b.c', private_key_id: '1', private_key: privateKey })).toString('base64') } });
  assert.deepEqual(p.features, { push: true, vapid: k.publicKey, apps: true });
  const web = { push_kind: 'web', push: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: phone.getPublicKey('base64url'), auth: Buffer.alloc(16, 7).toString('base64url') }) }, m = { id: '1', title: 'Hello', body: 'You', url: '/x' };
  assert.equal(await p.send(web, m), 'sent');
  const [, jwt, key] = /^vapid t=(\S+), k=(\S+)$/.exec(calls[0].headers.authorization), [h, b, s] = jwt.split('.'), pub = Buffer.from(key, 'base64url');
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
  assert.ok(verify('sha256', Buffer.from(`${h}.${b}`), { key: createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  calls.length = 0; status = 200;
  assert.equal(await p.send({ push_kind: 'fcm', push: 'the-fid' }, m), 'sent'); await p.send({ push_kind: 'fcm', push: 'the-fid' }, m);
  assert.equal(calls.length, 3, 'the Google pass is asked once');
  const claim = calls[0].body.get('assertion').split('.'); assert.ok(createVerify('sha256').update(claim.slice(0, 2).join('.')).verify(publicKey, Buffer.from(claim[2], 'base64url')));
  assert.equal(calls[1].url, 'https://fcm.googleapis.com/v1/projects/demo/messages:send'); assert.equal(JSON.parse(calls[1].body).message.fid, 'the-fid');
  status = 410; assert.equal(await p.send(web, m), 'gone'); status = 404; assert.equal(await p.send({ push_kind: 'fcm', push: 'the-fid' }, m), 'gone');
  status = 400; assert.equal(await p.send(web, m), 'failed');
  assert.equal(await createPush().send(web, m), 'off'); assert.equal(createPush().features.push, false);
});

test('Firebase without a key: Google trusts the AWS role of the server', async () => {
  const calls = [], trust = '//iam.googleapis.com/projects/12/locations/global/workloadIdentityPools/aws/providers/server', FIREBASE_SENDER = 'push@demo-app.iam.gserviceaccount.com';
  const fetch = async (url, init) => {
    calls.push({ url: String(url), ...init });
    if (/api\/token$/.test(url)) return new Response('imds'); if (/security-credentials\/$/.test(url)) return new Response('the-role');
    if (/security-credentials\/the-role$/.test(url)) return Response.json({ AccessKeyId: 'AK', SecretAccessKey: 'SK', Token: 'ST', Expiration: new Date(now() + 6 * 3600_000).toISOString() });
    if (/sts\.googleapis/.test(url)) return Response.json({ access_token: 'first' }); if (/iamcredentials/.test(url)) return Response.json({ accessToken: 'second' });
    return new Response('{}');
  };
  const p = createPush({ fetch, now, env: { FIREBASE_TRUST: trust, FIREBASE_SENDER } }), phone = { push_kind: 'fcm', push: 'the-fid' }, m = { id: '1', title: 'Hello', body: 'You', url: '/x' };
  assert.equal(p.features.apps, true); assert.equal(await p.send(phone, m), 'sent'); await p.send(phone, m);
  assert.equal(calls.length, 7, 'the pass is asked once');
  const swap = JSON.parse(calls[3].body), asked = JSON.parse(decodeURIComponent(swap.subjectToken)), head = Object.fromEntries(asked.headers.map((h) => [h.key.toLowerCase(), h.value]));
  assert.equal(swap.audience, trust); assert.equal(head['x-goog-cloud-target-resource'], trust); assert.equal(head.host, 'sts.ap-south-1.amazonaws.com'); assert.equal(head['x-amz-security-token'], 'ST');
  assert.match(head.authorization, /SignedHeaders=host;x-amz-date;x-amz-security-token;x-goog-cloud-target-resource/); assert.doesNotMatch(calls[3].body, /SK/);
  assert.equal(calls[4].headers.authorization, 'Bearer first'); assert.match(calls[4].url, /serviceAccounts\/push%40demo-app\.iam\.gserviceaccount\.com:generateAccessToken$/);
  assert.equal(calls[5].headers.authorization, 'Bearer second'); assert.equal(calls[5].url, 'https://fcm.googleapis.com/v1/projects/demo-app/messages:send');
  assert.equal(createPush({ env: { FIREBASE_TRUST: 'x', FIREBASE_SENDER } }).features.apps, false);
});

// ---------- email ----------
test('AWS signing: the published example', () => {
  const h = signAws({ method: 'GET', url: 'https://example.amazonaws.com/', region: 'us-east-1', service: 'service', keys: { id: 'AKIDEXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' }, time: Date.parse('2015-08-30T12:36:00Z') });
  assert.match(h.authorization, /Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/);
});
const CARD = { name: '<b>Ravi</b>', title: 'Asha & Ravi', type: 'invitation', subject: 'You are\r\nBcc: invited', heading: 'Come', words: 'Line one\nLine two', url: 'https://x.example/rsvp/1', unsubscribe: 'https://x.example/api/unsubscribe/1', image: { mime: 'image/png', base64: 'AAAA' } };
test('every letter has words for both kinds of mail app, and nothing typed becomes code', () => {
  for (const [kind, d] of [['code', { name: 'A', code: '123456', minutes: 10, purpose: 'move' }], ['invite', { name: 'A', from: 'B', title: 'C', url: 'https://x.example/join/1', days: 14 }], ['card', CARD], ['receipt', { name: 'A', device: 'Pixel', when: T }]]) {
    const m = compose(kind, d); assert.ok(m.subject && m.text && m.html); assert.doesNotMatch(m.html, /<b>|undefined|null/); assert.doesNotMatch(m.text, /undefined|null/); assert.doesNotMatch(m.subject, /[\r\n]/);
  }
});
test('Amazon SES: the server role, the letter, and addresses that bounced', async () => {
  const calls = [], rows = [], json = (x) => Response.json(x);
  const fetch = async (url, init = {}) => {
    calls.push({ url, ...init });
    if (url.endsWith('/api/token')) return new Response('imds'); if (url.endsWith('/security-credentials/')) return new Response('app-role');
    if (url.endsWith('/app-role')) return json({ AccessKeyId: 'ID', SecretAccessKey: 'SECRET', Token: 'SESSION', Expiration: new Date(T + 6 * HOUR).toISOString() });
    return url.includes('suppression') ? json({ SuppressedDestinationSummaries: [{ EmailAddress: 'Gone@Example.com', Reason: 'BOUNCE' }] }) : json({ MessageId: '1' });
  };
  const mail = createMail({ MAIL_PROVIDER: 'ses', MAIL_FROM: 'hello@x.example', AWS_REGION: 'ap-south-1' }, { db: { async put(t, r) { rows.push([t, r]); } }, fetch, now });
  assert.equal(mail.ready, true); await mail.send('card', 'a@b.example', CARD); await settle();
  const post = calls.find((c) => c.url === 'https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails'), body = JSON.parse(post.body);
  assert.match(post.headers.authorization, /Credential=ID\/\d{8}\/ap-south-1\/ses\/aws4_request/); assert.equal(post.headers['x-amz-security-token'], 'SESSION');
  assert.deepEqual(body.Content.Simple.Headers.map((h) => h.Name), ['List-Unsubscribe', 'List-Unsubscribe-Post']); assert.equal(body.Content.Simple.Attachments[0].ContentId, 'card');
  assert.deepEqual([rows[0][0], rows[0][1].id, rows[0][1].reason], ['mail_blocks', sha('gone@example.com'), 'bounce']);
  await mail.send('code', 'a@b.example', { name: 'A', code: '1', minutes: 10 }); assert.equal(calls.filter((c) => c.url.includes('suppression')).length, 1);
});
test('Mailjet, its bounce messages, and errors without the address', async () => {
  let status = 200, tries = 0; const rows = [], key = 'k'.repeat(24);
  const fetch = async () => { tries++; return Response.json({ Messages: [{ Status: 'success' }] }, { status }); };
  const mail = createMail({ MAIL_PROVIDER: 'mailjet', MAIL_FROM: 'The Big Fat Wedding <hello@x.example>', MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b', MAILJET_HOOK_KEY: key }, { db: { async put(t, r) { rows.push(r); } }, fetch, now, wait: async () => {} });
  await mail.send('code', 'a@b.example', { name: 'A', code: '1', minutes: 10 }); assert.equal(tries, 1);
  status = 429; tries = 0; await assert.rejects(mail.send('code', 'secret@b.example', { name: 'A', code: '1', minutes: 10 }), (e) => !/secret/.test(e.message) && e.code === 'status 429'); assert.equal(tries, 3);
  const [, , , hook] = mail.routes[0];
  await assert.rejects(hook({ body: {} }, 'wrong')); await hook({ body: { event: 'bounce', hard_bounce: false, email: 'x@y.example' } }, key); assert.equal(rows.length, 0);
  await hook({ body: { event: 'spam', email: 'x@y.example' } }, key); assert.equal(rows[0].id, sha('x@y.example'));
  assert.equal(createMail({}).ready, false); assert.equal(createMail({ MAIL_PROVIDER: 'ses' }).ready, false);
  for (const bad of ['a@originchaindb.com', 'The Big Fat Wedding <a@mail.originchain.ai>']) assert.equal(createMail({ MAIL_PROVIDER: 'ses', MAIL_FROM: bad }).ready, false);
});

test('guest photos and journeys: told to the planners only, grouped, and no names on the lock screen', async () => {
  const a = await person('Asha'), k = await person('Kiran'), wid = await wedding(a);
  await joins(a, wid, k, 'helper'); await tick(); T = Math.max(T, at(dayOf(T + 24 * HOUR), '10:00')); pushed = [];
  const guest = await add(a, wid, 'guest', { name: 'Farzana Begum' }), trip = await add(a, wid, 'trip', { name: 'Farzana Begum', guest, number: '12627' });
  await notify.emit({ type: 'guest_photo', wid, state: 'waiting' }); await notify.emit({ type: 'guest_photo', wid, state: 'waiting' }); await notify.emit({ type: 'guest_photo_asked', wid }); await notify.emit({ type: 'trip', wid, item: trip });
  const list = (await inbox(a)).filter((n) => /guest_photo|trip/.test(n.type)), of = (type) => list.filter((n) => n.type === type);
  assert.deepEqual([of('guest_photo').length, of('guest_photo_asked').length, of('trip').length], [1, 1, 1]);
  assert.deepEqual([of('guest_photo')[0].href, of('trip')[0].href, of('trip')[0].text], ['/guest-photos', '/travel', 'Farzana Begum']);
  assert.equal((await inbox(k)).filter((n) => /guest_photo|trip/.test(n.type)).length, 0);
  await tick(31 * MIN); assert.ok(to(a).length > 0); assert.ok(!/Farzana|12627/.test(JSON.stringify(to(a)))); assert.equal(to(k).length, 0);
});
