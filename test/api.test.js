import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { gunzipSync } from 'node:zlib';
import { startLocal } from './stand-in.js';
import * as planner from '../public/js/plan.js';
const { buildPlan, personalList } = planner;
import { createDb } from '../server/db.js';
import { createApp, startProblem } from '../server/index.js';
import { clientIp, rateLimiter, readPhone, sha } from '../server/auth.js';
import { visible } from '../server/api.js';
import { KINDS } from '../public/js/schema.js';

// Most tests use a two-item plan so counts are easy to read; one test below uses the real buildPlan.
const tinyPlan = ({ wedding }) => [
  { id: randomUUID(), kind: 'ceremony', data: { name: 'Haldi', key: 'haldi', date: wedding.date, plate: 900 } },
  { id: randomUUID(), kind: 'task', data: { title: 'Book the hall' } },
];

let clock = 0, sent = [], events = [], local, db, app, base, dir;
const now = () => Date.now() + clock, DAY = 864e5;
const later = async (ms, fn) => { clock = ms; try { return await fn(); } finally { clock = 0; } };
const mail = { ready: true, async send(kind, to, data) { sent.push({ kind, to, data }); } };
const notify = { emit(e) { events.push(e); }, start() {}, stop() {}, routes: [], features: { push: false } };
const myList = ({ relation }) => [{ kind: 'todo', data: { title: `A list for ${relation}` } }];
const loose = Object.fromEntries(['start', 'move', 'link', 'email', 'mailFrom', 'mailAll', 'token', 'write', 'upload', 'code', 'prove'].map((k) => [k, [1e6, 1000]]));
const start = async (opts) => {
  const s = createApp({ db, buildPlan: tinyPlan, publicDir: dir, env: {}, mail, notify, limits: loose, now, ...opts });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { s, url: `http://127.0.0.1:${s.address().port}`, stop: () => { s.closeAllConnections(); s.close(); } };
};
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'wed-'));
  await mkdir(join(dir, 'data/t'), { recursive: true });
  await writeFile(join(dir, 'index.html'), `<!doctype html><title>home</title>${' '.repeat(2000)}`);
  await writeFile(join(dir, 'app.js'), 'export default 1;');
  await writeFile(join(dir, '.secret'), 'no');
  await writeFile(join(dir, 'data/t/kannada.json'), '{"id":"kannada"}');
  local = await startLocal();
  db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN });
  await db.init();
  app = await start(); base = app.url;
});
after(async () => { app.stop(); await local.close(); await rm(dir, { recursive: true }); });

async function call(method, path, { token, cookie, origin, body, raw, headers = {}, at = base } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (cookie) h.cookie = cookie;
  if (origin) h.origin = origin;
  if (body !== undefined || raw !== undefined) h['content-type'] ??= 'application/json';
  const r = await fetch(at + path, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, h: r.headers, json, text };
}
let n = 0;
const until = async (fn) => { for (let i = 0; i < 200; i++) { const x = fn(); if (x) return x; await new Promise((r) => setTimeout(r, 10)); } assert.fail('waited too long'); };
const mailTo = (to) => until(() => sent.findLast((m) => m.to === to));
async function person(name = 'Asha', contact = `p${++n}@example.com`) {
  const r = await call('POST', '/api/start', { body: { name, contact, device: { name: `${name}'s phone`, platform: 'android' } } });
  assert.equal(r.status, 201, r.text);
  return { ...r.json.user, token: r.json.token, cookie: r.h.get('set-cookie').split(';')[0] };
}
const as = (who, method, path, body) => call(method, path, { token: who?.token, body });
const ok = (r) => { assert.ok(r.status < 300, `${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const no = async (status, p, note) => { const r = await p; assert.equal(r.status, status, `${note || ''} ${r.text.slice(0, 200)}`); return r.json; };
async function prove(p) { const { ticket } = ok(await as(p, 'POST', '/api/email', { email: p.email })); const { code } = (await mailTo(p.email)).data; ok(await as(p, 'POST', '/api/email/confirm', { ticket, code })); }
const W = { bride: 'Asha', groom: 'Ravi', side: 'bride', date: '2027-02-13', budget: 1840000, ceremonies: ['haldi'] };
const plan = async (owner, more) => ok(await as(owner, 'POST', '/api/weddings', { ...W, ...more })).id;
const sync = async (who, wid, since = 0) => ok(await as(who, 'GET', `/api/weddings/${wid}/sync?since=${since}`));
const add = async (who, wid, ...items) => ok(await as(who, 'POST', `/api/weddings/${wid}/items`, { items })).items;
const edit = (who, wid, id, data) => as(who, 'PATCH', `/api/weddings/${wid}/items`, { items: [{ id, data }] });
const del = (who, wid, ...ids) => as(who, 'DELETE', `/api/weddings/${wid}/items`, { ids });
const invite = async (owner, wid, role, more = { group: true }) => ok(await as(owner, 'POST', `/api/weddings/${wid}/invites`, { role, ...more })).url.split('/join/')[1];
async function join_(owner, wid, role) {
  const p = await person(role), r = ok(await as(p, 'POST', `/api/invites/${await invite(owner, wid, role)}`));
  assert.deepEqual([r.id, r.role], [wid, role]);
  return p;
}
const JPG = (size = 200) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size, 5)]).toString('base64');
const photo = (who, wid, item, more) => as(who, 'POST', `/api/weddings/${wid}/photos`, { item, image: JPG(5000), thumb: JPG(), ...more });

test('starting needs a name and one contact, and never says who is known', async () => {
  const a = await person('Asha', ' Asha@Example.com '), b = await person('Someone', 'asha@example.com');
  assert.equal(a.email, 'asha@example.com'); assert.notEqual(a.id, b.id); assert.equal(a.emailOk, false);
  const p = await person('Amma', '098450 12345');
  assert.deepEqual([p.phone, p.email], ['+919845012345', null]);
  for (const [body, field] of [[{ name: '', contact: 'a@b.in' }, 'name'], [{ name: 'A' }, 'contact'], [{ name: 'A', contact: '12345' }, 'contact'], [{ name: 'A', contact: { a: 1 } }, 'contact']]) assert.ok((await no(400, call('POST', '/api/start', { body }))).fields[field], field);
  assert.ok(!JSON.stringify(await db.find('devices', { user_id: a.id })).includes(a.token), 'only the hash of a phone key is stored');
  await no(409, as(a, 'POST', '/api/start', { name: 'A', contact: 'a@b.in' }));
  assert.equal((await call('GET', '/api/me', { cookie: a.cookie })).json.user.id, a.id);
  const me = ok(await as(a, 'GET', '/api/me'));
  assert.deepEqual(me.features, { push: false, mail: true, ai: false, site: { name: '', email: '' } });
  assert.equal(ok(await call('POST', '/api/logout', { cookie: a.cookie, origin: base })).ok, true);
  assert.equal((await as(a, 'GET', '/api/me')).json.user, null);
  for (const [t, want] of [['+91 98450-12345', '+919845012345'], ['919845012345', '+919845012345'], ['+1 (415) 555 2671', '+14155552671'], ['0044 20 7946 0958', '+442079460958'], ['5845012345', ''], ['+91 1234567890', '']]) assert.equal(readPhone(t), want, t);
});

test('a phone stays signed in while it is used, and its cookie is renewed', async () => {
  const p = await person();
  await later(300 * DAY, async () => { const r = await call('GET', '/api/me', { cookie: p.cookie }); assert.equal(r.json.user.id, p.id); assert.match(r.h.get('set-cookie'), /Max-Age=34560000/); assert.equal((await call('GET', '/api/me', { cookie: p.cookie })).h.get('set-cookie'), null, 'once a day is enough'); });
  await later(3000 * DAY, async () => assert.equal((await as(p, 'GET', '/api/me')).json.user.id, p.id));
});

test('name, phone and settings can be changed', async () => {
  const p = await person();
  ok(await as(p, 'PATCH', '/api/account', { name: 'Asha Rao', phone: '9845012345', prefs: { quiet: true, late: false } }));
  const r = ok(await as(p, 'PATCH', '/api/account', { prefs: { quiet: null } }));
  assert.deepEqual([r.user.name, r.user.phone, r.prefs], ['Asha Rao', '+919845012345', { late: false }]);
  for (const b of [{ name: '' }, { phone: '1' }, { prefs: [] }, { prefs: { a: 'x'.repeat(5000) } }]) await no(400, as(p, 'PATCH', '/api/account', b));
});

// ---------- moving to a new phone ----------
const NEW = { device: { name: 'New phone', platform: 'ios' } };

test('move 1: the old phone shows a code and says yes', async () => {
  const p = await person(), wid = await plan(p);
  const first = ok(await as(p, 'POST', '/api/moves')), { code, url } = ok(await as(p, 'POST', '/api/moves'));
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/); assert.ok(url.endsWith(`/move?code=${code.replace('-', '')}`));
  await no(400, call('POST', '/api/move/code', { body: { code: first.code, ...NEW } }), 'a newer code ends the older one');
  events = [];
  const { ticket } = ok(await call('POST', '/api/move/code', { body: { code: code.toLowerCase(), ...NEW } }));
  await no(400, call('POST', '/api/move/code', { body: { code, ...NEW } }), 'a code works once');
  assert.equal(events[0].type, 'move');
  assert.equal(ok(await call('POST', '/api/move/check', { body: { ticket } })).state, 'waiting');
  assert.equal((await call('GET', '/api/me', { token: ticket })).json.user, null, 'the key opens nothing before the yes');
  const [m] = ok(await as(p, 'GET', '/api/moves')).moves;
  assert.deepEqual([m.state, m.device.name], ['asked', 'New phone']);
  await no(404, as(await person(), 'POST', `/api/moves/${m.id}`, { approve: true }), 'only the owner may say yes');
  ok(await as(p, 'POST', `/api/moves/${m.id}`, { approve: true }));
  for (let i = 0; i < 2; i++) { const r = await call('POST', '/api/move/check', { body: { ticket } }); assert.deepEqual([r.json.state, r.json.user.id, r.json.token], ['done', p.id, ticket]); assert.match(r.h.get('set-cookie'), /HttpOnly/); }
  assert.equal((await as(p, 'GET', '/api/me')).json.user, null, 'the old phone is signed out');
  assert.equal((await sync({ token: ticket }, wid)).role, 'owner');
});

test('move 1: keep both, refuse, and too late', async () => {
  const p = await person(), go = async (answer) => {
    const { code } = ok(await as(p, 'POST', '/api/moves')), { ticket } = ok(await call('POST', '/api/move/code', { body: { code, ...NEW } }));
    const m = ok(await as(p, 'GET', '/api/moves')).moves.find((x) => x.state === 'asked');
    ok(await as(p, 'POST', `/api/moves/${m.id}`, answer));
    return (await call('POST', '/api/move/check', { body: { ticket } })).json.state;
  };
  assert.equal(await go({ approve: false }), 'refused');
  assert.equal(await go({ approve: true, keepBoth: true }), 'done');
  const { devices } = ok(await as(p, 'GET', '/api/devices'));
  assert.deepEqual(devices.map((d) => [d.name, d.current]).sort(), [["Asha's phone", true], ['New phone', false]]);
  await no(404, as(await person(), 'DELETE', `/api/devices/${devices[0].id}`));
  ok(await as(p, 'DELETE', `/api/devices/${devices.find((d) => !d.current).id}`));
  assert.equal(ok(await as(p, 'GET', '/api/devices')).devices.length, 1);
  const { code } = ok(await as(p, 'POST', '/api/moves'));
  await later(601e3, () => no(400, call('POST', '/api/move/code', { body: { code, ...NEW } })));
});

const askEmail = async (email, more) => ok(await call('POST', '/api/move/email', { body: { email, ...NEW, ...more } })).ticket;
test('move 2: a proved email opens at once with the right code', async () => {
  const p = await person(); await prove(p); sent = [];
  const ticket = await askEmail(p.email.toUpperCase()), m = await mailTo(p.email);
  assert.deepEqual([m.kind, m.data.purpose, m.data.minutes], ['code', 'move', 10]); assert.match(m.data.code, /^\d{6}$/);
  assert.ok(!JSON.stringify(await db.find('moves', { kind: 'email' })).includes(m.data.code), 'the code is stored as a hash');
  const wrong = m.data.code === '111111' ? '222222' : '111111', check = (code, t = ticket) => call('POST', '/api/move/email/check', { body: { ticket: t, code } });
  for (let i = 0; i < 4; i++) await no(400, check(wrong));
  assert.equal(ok(await check(m.data.code)).state, 'done');
  assert.equal((await as(p, 'GET', '/api/me')).json.user, null);
  assert.equal(ok(await call('GET', '/api/me', { token: ticket })).user.emailOk, true);
  const again = await askEmail(p.email); sent = []; const third = await askEmail(p.email), c = (await mailTo(p.email)).data.code;
  for (let i = 0; i < 5; i++) await no(400, check(c === '111111' ? '222222' : '111111', third));
  await no(404, check(c, third), 'five tries, then it is over');
  await later(601e3, () => no(404, check('123456', again)));
});

test('move 2: an unknown email gets the same answers and no mail', async () => {
  const known = await person('Known');
  sent = [];
  const a = await call('POST', '/api/move/email', { body: { email: 'nobody@example.com', ...NEW } });
  assert.deepEqual([a.status, Object.keys(a.json)], [201, ['ticket']]);
  await no(400, call('POST', '/api/move/email/check', { body: { ticket: a.json.ticket, code: '123456' } }));
  assert.equal(sent.length, 0);
  const s = await start({ limits: { ...loose, email: [3, 36e5] } });
  try { for (const email of ['nobody@example.com', known.email]) { const st = []; for (let i = 0; i < 4; i++) st.push((await call('POST', '/api/move/email', { at: s.url, body: { email } })).status); assert.deepEqual(st, [201, 201, 201, 429]); } } finally { s.stop(); }
});

test('move 2: an email that was only typed waits a day, and the old phone can refuse', async () => {
  const p = await person(); events = []; sent = [];
  const enter = async () => { sent = []; const ticket = await askEmail(p.email), r = ok(await call('POST', '/api/move/email/check', { body: { ticket, code: (await mailTo(p.email)).data.code } })); assert.equal(r.state, 'waiting'); assert.equal(r.token, undefined); return ticket; };
  const one = await enter(); assert.equal(events.at(-1).type, 'move');
  const [m] = ok(await as(p, 'GET', '/api/moves')).moves;
  ok(await as(p, 'POST', `/api/moves/${m.id}`, { approve: false }));
  await later(25 * 36e5, () => no(404, call('POST', '/api/move/check', { body: { ticket: one } })));
  const two = await enter(), check = () => call('POST', '/api/move/check', { body: { ticket: two } });
  assert.equal((await later(23 * 36e5, check)).json.state, 'waiting');
  assert.equal((await later(25 * 36e5, check)).json.state, 'done');
  assert.equal((await as(p, 'GET', '/api/me')).json.user, null);
});

test('move 2: when several people typed one email, they choose', async () => {
  const email = 'family@example.com', a = await person('Amma', email), b = await person('Appa', email); await plan(a); await prove(b); sent = [];
  const ticket = await askEmail(email, { keepBoth: true }), r = ok(await call('POST', '/api/move/email/check', { body: { ticket, code: (await mailTo(email)).data.code } }));
  assert.equal(r.state, 'choose');
  assert.deepEqual(r.accounts.map((x) => [x.name, x.weddings]).sort(), [['Amma', ['Asha & Ravi']], ['Appa', []]]);
  await no(400, call('POST', '/api/move/choose', { body: { ticket, user: randomUUID() } }), 'not on the list');
  assert.equal(ok(await call('POST', '/api/move/choose', { body: { ticket, user: b.id } })).user.name, 'Appa');
  assert.equal((await as(b, 'GET', '/api/me')).json.user.id, b.id, 'both phones are kept');
});

test('move 3: a recovery code works once, and a new one replaces it', async () => {
  const p = await person(), one = ok(await as(p, 'POST', '/api/recovery')).code, two = ok(await as(p, 'POST', '/api/recovery')).code;
  assert.match(two, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/); assert.ok(!JSON.stringify(await db.get('users', p.id)).includes(two.replaceAll('-', '')));
  const use = (code) => call('POST', '/api/move/recovery', { body: { code, ...NEW } });
  await no(400, use(one)); assert.equal(ok(await use(two.toLowerCase())).user.recovery, false); await no(400, use(two));
  assert.equal((await as(p, 'GET', '/api/me')).json.user, null);
});

test('move 4: the admin gives a family member a new phone', async () => {
  const o = await person(), wid = await plan(o), old = await join_(o, wid, 'editor'), at = `/api/weddings/${wid}/members`;
  ok(await as(o, 'PATCH', `${at}/${old.id}`, { relation: 'Mother', money: false }));
  const [t] = await add(o, wid, { kind: 'task', data: { title: 'Sweets', assignee: old.id } }); await add(old, wid, { kind: 'todo', data: { title: 'Private' } });
  await no(403, as(old, 'POST', `${at}/${o.id}/phone`)); await no(400, as(o, 'POST', `${at}/${o.id}/phone`));
  const token = ok(await as(o, 'POST', `${at}/${old.id}/phone`)).url.split('/join/')[1];
  assert.equal(ok(await call('GET', `/api/invites/${token}`)).kind, 'phone');
  await no(400, as(old, 'POST', `/api/invites/${token}`));
  const r = ok(await call('POST', `/api/invites/${token}`, { body: NEW })), next = { token: r.token }, s = await sync(next, wid);
  assert.equal(r.user.name, 'editor');
  assert.deepEqual(s.members.map((m) => [m.role, m.relation, m.money]).sort(), [['editor', 'Mother', false], ['owner', 'Bride', true]]);
  assert.equal(s.items.find((i) => i.id === t.id).data.assignee, r.user.id); assert.ok(!JSON.stringify(s).includes('Private'));
  await no(404, as(old, 'GET', `/api/weddings/${wid}/sync`)); await no(404, call('GET', `/api/invites/${token}`));
});

test('cookie writes need our own origin; app shells use bearer with CORS', async () => {
  const p = await person();
  for (const origin of [undefined, 'https://evil.example', 'capacitor://localhost']) assert.equal((await call('POST', '/api/weddings', { cookie: p.cookie, origin, body: W })).status, 403);
  assert.equal((await call('POST', '/api/weddings', { cookie: p.cookie, origin: base, body: W })).status, 201);
  for (const origin of ['capacitor://localhost', 'https://localhost']) {
    const pre = await call('OPTIONS', '/api/weddings', { origin });
    assert.equal(pre.status, 204);
    assert.equal(pre.h.get('access-control-allow-origin'), origin);
    assert.match(pre.h.get('access-control-allow-headers'), /Authorization/);
    const r = await call('POST', '/api/weddings', { token: p.token, origin, body: W });
    assert.equal(r.status, 201);
    assert.equal(r.h.get('access-control-allow-credentials'), null);
  }
  assert.equal((await call('OPTIONS', '/api/me', { origin: 'https://evil.example' })).h.get('access-control-allow-origin'), null);
  assert.equal((await call('POST', '/api/start', { origin: 'https://evil.example', body: {} })).status, 403);
});

test('unknown keys are refused', async () => {
  const p = await person(), wid = await plan(p), at = `/api/weddings/${wid}/sync`;
  for (const o of [{ token: 'x'.repeat(43) }, { token: 'x'.repeat(43), cookie: p.cookie }, {}]) await no(401, call('GET', at, o), 'a bad bearer never falls back to the cookie');
});

test('a wedding starts with its plan, and sync sends only what changed', async () => {
  const p = await person(), wid = await plan(p), first = await sync(p, wid);
  assert.equal(first.rev, 1);
  assert.equal(first.role, 'owner');
  assert.equal(first.wedding.budget, 1840000);
  assert.deepEqual([first.full, first.money], [true, true]);
  assert.deepEqual(first.members.map(({ joined, ...m }) => m), [{ id: p.id, name: 'Asha', role: 'owner', relation: 'Bride', side: 'bride', money: true, gifts: true, door: true }]);
  assert.deepEqual(first.items.map((i) => i.kind).sort(), ['ceremony', 'task']);
  assert.deepEqual((await call('GET', '/api/me', { token: p.token })).json.weddings, [{ id: wid, title: 'Asha & Ravi', role: 'owner' }]);
  const id = randomUUID(), [it] = await add(p, wid, { id, kind: 'dish', data: { name: 'Bisi bele bath' } });
  assert.deepEqual([it.id, it.data.course, it.rev], [id, 'Mains', 2]);
  assert.deepEqual((await sync(p, wid, 1)).items, [it]);
  assert.deepEqual((await sync(p, wid, 2)).items, []);
  assert.equal((await sync(p, wid, 99)).items.length, 3, 'a rev from the future means start again');
  const del = await call('DELETE', `/api/weddings/${wid}/items`, { token: p.token, body: { ids: [id] } });
  assert.equal(del.json.rev, 3);
  assert.deepEqual((await sync(p, wid, 2)).removed, [id]);
  assert.deepEqual((await sync(p, wid)).removed, []);
  assert.equal((await db.get('items', id)).data, '{}');
  assert.equal((await call('PATCH', `/api/weddings/${wid}/items`, { token: p.token, body: { items: [{ id, data: { name: 'x' } }] } })).status, 404);
});

test('the real plan is saved whole, with or without a date', async () => {
  const s = await start({ buildPlan, personalList });
  try {
    const p = await person();
    for (const body of [{ ...W, ceremonies: [], traditionId: 'kannada' }, { bride: 'A', groom: 'B' }]) {
      const r = await call('POST', '/api/weddings', { at: s.url, token: p.token, body });
      assert.equal(r.status, 201, r.text);
      const { items } = await sync(p, r.json.id), kinds = new Set(items.map((i) => i.kind));
      assert.ok(items.length > 20 && kinds.has('ceremony') && kinds.has('task'));
      const built = buildPlan({ wedding: body, today: '2026-12-23' });
      if (!body.date) assert.equal(items.filter((i) => i.kind !== 'todo').length, built.length, 'nothing was dropped');
    }
  } finally { s.stop(); }
});

test('a database that is down gives a kind message', async () => {
  const down = async () => { throw Object.assign(new Error('x'), { code: 'unavailable' }); }, s = await start({ db: { get: down, find: down } });
  try {
    const r = await call('GET', '/api/me', { at: s.url, token: 'x'.repeat(43) });
    assert.equal(r.status, 503); assert.match(r.json.error, /try again/);
  } finally { s.stop(); }
});

test('wedding details are checked and merged', async () => {
  const p = await person(), wid = await plan(p), at = `/api/weddings/${wid}`;
  const r = await call('PATCH', at, { token: p.token, body: { city: 'Mysuru', traditionId: 'kannada' } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.rev, r.json.wedding.city, r.json.wedding.bride], [2, 'Mysuru', 'Asha']);
  for (const [k, v] of Object.entries({ bride: '', side: 'x', date: '2027-02-30', budget: -1, traditionId: '../../package', secondTraditionId: 'nope', ceremonies: 'all', city: {} })) {
    const bad = await call('PATCH', at, { token: p.token, body: { [k]: v } });
    assert.equal(bad.status, 400, k); assert.ok(bad.json.fields[k], k);
  }
  assert.equal((await call('POST', '/api/weddings', { token: p.token, body: {} })).status, 400);
});

test('members of one wedding cannot see or change another', async () => {
  const a = await person(), b = await person(), wa = await plan(a), wb = await plan(b), [mine] = (await sync(a, wa)).items;
  const at = `/api/weddings/${wa}`, own = `/api/weddings/${wb}/items`;
  for (const [m, path, body] of [
    ['GET', `${at}/sync`], ['PATCH', at, { city: 'X' }], ['DELETE', at], ['POST', `${at}/items`, { items: [{ kind: 'task', data: { title: 'x' } }] }],
    ['PATCH', `${at}/items`, { items: [{ id: mine.id, data: {} }] }], ['DELETE', `${at}/items`, { ids: [mine.id] }], ['POST', `${at}/invites`, { role: 'viewer', group: true }], ['DELETE', `${at}/members/${a.id}`],
    ['PATCH', own, { items: [{ id: mine.id, data: { name: 'stolen' } }] }], ['DELETE', own, { ids: [mine.id] }], ['GET', '/api/weddings/nope/sync'],
  ]) assert.equal((await call(m, path, { token: b.token, body })).status, 404, `${m} ${path}`);
  assert.equal((await call('POST', own, { token: b.token, body: { items: [{ id: mine.id, kind: 'task', data: { title: 'x' } }] } })).status, 409);
  assert.deepEqual((await sync(a, wa)).items.find((i) => i.id === mine.id), mine);
});

// ---------- who may see and do what ----------
test('visible(): every kind for every role', () => {
  const see = (role, money = 0, uid = 'me') => ({ wedding_id: 'w', user_id: uid, role, money });
  const row = (kind, data = {}, user_id = 'other') => ({ id: kind, wedding_id: 'w', user_id, kind, rev: 1, deleted: 0, rsvp: kind === 'guest' ? 'secret' : '', data: JSON.stringify({ name: 'x', cost: 5, paid: 1, plate: 9, amount: 7, stray: 'no', ...data }) });
  const kinds = (m) => Object.keys(KINDS).filter((k) => visible(m, row(k))).sort(), all = Object.keys(KINDS).filter((k) => k !== 'todo').sort(), costs = ['booking', 'expense', 'payment', 'quote', 'vendor'], everyone = ['ceremony', 'contact', 'task'];
  assert.deepEqual(kinds(see('owner')), all);
  assert.deepEqual(kinds(see('editor', 1)), all);
  assert.deepEqual(kinds(see('editor')), all.filter((k) => !['payment', 'expense', 'quote'].includes(k)));
  assert.deepEqual(kinds(see('helper')), everyone);
  assert.deepEqual(kinds(see('viewer')), [...everyone, 'dish', 'performance', 'slot'].sort());
  assert.deepEqual(kinds(see('helper', 1)), [...costs, ...everyone].sort());
  assert.deepEqual(kinds(see('viewer', 1)), [...costs, ...everyone, 'dish', 'performance', 'slot'].sort());
  for (const m of [see('nobody', 1), null, undefined, { ...see('owner'), wedding_id: 'other' }]) assert.deepEqual(kinds(m), []);
  for (const role of ['owner', 'editor', 'helper', 'viewer']) { assert.ok(visible(see(role), row('todo', {}, 'me')), role); assert.equal(visible(see(role, 1), row('todo')), null, `${role} never sees another's list`); }
  assert.equal(visible(see('owner'), { ...row('task'), deleted: 1 }), null);
  assert.equal(visible(see('owner'), row('constructor')), null);
  assert.deepEqual(visible(see('editor'), row('vendor')).data, { name: 'x' });
  assert.deepEqual(visible(see('viewer'), row('ceremony')).data, { name: 'x' });
  assert.equal(visible(see('viewer', 1), row('ceremony')).data.plate, 9);
  assert.equal(visible(see('editor'), row('guest')).rsvp, 'secret');
  for (const [assignee, want] of [[null, true], ['me', true], ['other', false]]) { assert.equal(Boolean(visible(see('helper'), row('task', { assignee }))), want); assert.ok(visible(see('viewer'), row('task', { assignee }))); }
});

test('every way in, for every role', async () => {
  const o = await person('owner'), wid = await plan(o), at = `/api/weddings/${wid}`;
  const who = { owner: o, editor: await join_(o, wid, 'editor'), helper: await join_(o, wid, 'helper'), viewer: await join_(o, wid, 'viewer'), stranger: await person('stranger'), nobody: null };
  const order = Object.keys(who), [task, vendor, card] = await add(o, wid, { kind: 'task', data: { title: 'Open task' } }, { kind: 'vendor', data: { name: 'Hall', cost: 5 } }, { kind: 'card', data: { title: 'Card' } });
  const tid = task.id, one = async (kind, data) => (await add(o, wid, { kind, data }))[0].id;
  const rows = [  // name, what to do, then the answer for owner, editor, helper, viewer, stranger, nobody
    ['read the plan', () => ['GET', `${at}/sync`], 200, 200, 200, 200, 404, 401],
    ['change the wedding', () => ['PATCH', at, { city: 'X' }], 200, 200, 403, 403, 404, 401],
    ['change the budget', () => ['PATCH', at, { budget: 9 }], 200, 200, 403, 403, 404, 401],
    ['turn the AI helper off', () => ['PATCH', at, { ai: false }], 200, 403, 403, 403, 404, 401],
    ['add a task', () => ['POST', `${at}/items`, { items: [{ kind: 'task', data: { title: 'x' } }] }], 201, 201, 403, 403, 404, 401],
    ['add a payment', () => ['POST', `${at}/items`, { items: [{ kind: 'payment', data: { label: 'x', amount: 1 } }] }], 201, 201, 403, 403, 404, 401],
    ['add to my own list', () => ['POST', `${at}/items`, { items: [{ kind: 'todo', data: { title: 'x' } }] }], 201, 201, 201, 201, 404, 401],
    ['tick a task', () => ['PATCH', `${at}/items`, { items: [{ id: tid, data: { done: true } }] }], 200, 200, 200, 403, 404, 401],
    ['untick a task', () => ['PATCH', `${at}/items`, { items: [{ id: tid, data: { done: false } }] }], 200, 200, 200, 403, 404, 401],
    ['rename a task', () => ['PATCH', `${at}/items`, { items: [{ id: tid, data: { title: 'y' } }] }], 200, 200, 403, 403, 404, 401],
    ['give a task to the owner', () => ['PATCH', `${at}/items`, { items: [{ id: tid, data: { assignee: o.id } }] }], 200, 200, null, 403, 404, 401],
    ['take the task back', () => ['PATCH', `${at}/items`, { items: [{ id: tid, data: { assignee: null } }] }], 200, 200, null, 403, 404, 401],
    ['change a vendor', () => ['PATCH', `${at}/items`, { items: [{ id: vendor.id, data: { phone: '1' } }] }], 200, 200, 404, 404, 404, 401],
    ['delete a task', async () => ['DELETE', `${at}/items`, { ids: [await one('task', { title: 'z' })] }], 200, 200, 403, 403, 404, 401],
    ['delete a vendor', async () => ['DELETE', `${at}/items`, { ids: [await one('vendor', { name: 'z' })] }], 200, 200, 404, 404, 404, 401],
    ['comment on a task', () => ['POST', `${at}/comments`, { item: tid, text: 'Hello' }], 201, 201, 201, 403, 404, 401],
    ['read comments', () => ['GET', `${at}/comments?item=${tid}`], 200, 200, 200, 200, 404, 401],
    ['photo on a task', () => ['POST', `${at}/photos`, { item: tid, image: JPG(), thumb: JPG() }], 201, 201, 201, 403, 404, 401],
    ['photo on a vendor', () => ['POST', `${at}/photos`, { item: vendor.id, image: JPG(), thumb: JPG() }], 201, 201, 404, 404, 404, 401],
    ['photos of a task', () => ['GET', `${at}/photos?item=${tid}`], 200, 200, 200, 200, 404, 401],
    ['photos of a vendor', () => ['GET', `${at}/photos?item=${vendor.id}`], 200, 200, 404, 404, 404, 401],
    ['see invitations', () => ['GET', `${at}/invites`], 200, 403, 403, 403, 404, 401],
    ['invite someone', () => ['POST', `${at}/invites`, { name: 'Ravi', role: 'viewer' }], 201, 403, 403, 403, 404, 401],
    ['change a role', () => ['PATCH', `${at}/members/${who.viewer.id}`, { role: 'viewer' }], 200, 403, 403, 403, 404, 401],
    ['show someone the money', () => ['PATCH', `${at}/members/${who.viewer.id}`, { money: false }], 200, 403, 403, 403, 404, 401],
    ['a new phone for someone', () => ['POST', `${at}/members/${who.viewer.id}/phone`], 201, 403, 403, 403, 404, 401],
    ['remove a person', () => ['DELETE', `${at}/members/${randomUUID()}`], 404, 403, 403, 403, 404, 401],
    ['email a card', () => ['POST', `${at}/send`, { card: card.id, guests: [randomUUID()] }], 403, 403, 403, 403, 404, 401],
    ['my data', () => ['GET', '/api/export'], 200, 200, 200, 200, 200, 401],
    ['delete the plan', (r) => (r === 'owner' ? null : ['DELETE', at]), null, 403, 403, 403, 404, 401],
  ];
  for (const [name, make, ...want] of rows) for (const [i, r] of order.entries()) {
    const c = want[i] === null ? null : await make(r);
    if (c) await no(want[i], as(who[r], ...c), `${r}: ${name}`);
  }
});

test('viewers and helpers get no private field at all', async () => {
  const o = await person(), wid = await plan(o), v = await join_(o, wid, 'viewer'), h = await join_(o, wid, 'helper'), e = await join_(o, wid, 'editor');
  await add(o, wid, { kind: 'ceremony', data: { name: 'Sangeet', plate: 1200, venue: 'Hall', notes: 'Bring flowers' } }, { kind: 'dish', data: { name: 'Payasa' } }, { kind: 'todo', data: { title: 'Secret' } },
    ...['item', 'jewel', 'vendor', 'expense', 'outfit', 'booking'].map((kind) => ({ kind, data: { name: 'Secret', cost: 5 } })), { kind: 'payment', data: { label: 'Secret', amount: 5 } }, { kind: 'note', data: { title: 'Secret' } }, { kind: 'guest', data: { name: 'Secret' } }, { kind: 'gift', data: { from: 'Secret', amount: 5 } });
  for (const p of [v, h]) { const s = await sync(p, wid); assert.ok(!/Secret|plate|cost|"paid"|rsvp|budget/.test(JSON.stringify(s))); assert.ok(!/Secret|budget/.test((await as(p, 'GET', '/api/export')).text)); assert.equal(s.items.find((i) => i.data.name === 'Sangeet').data.notes, 'Bring flowers'); }
  const full = await sync(e, wid), guest = full.items.find((i) => i.kind === 'guest');
  assert.ok(guest.rsvp.length > 20); assert.equal(full.items.filter((i) => JSON.stringify(i).includes('Secret')).length, 10, 'an editor sees all but the private list');
  ok(await del(e, wid, guest.id));
  assert.deepEqual((await sync(v, wid, full.rev)).removed, []);
});

test('money: cash in a gift is hidden from people who may not see money', async () => {
  const o = await person(), wid = await plan(o), e = await join_(o, wid, 'editor'), at = `/api/weddings/${wid}`;
  const [gift] = await add(o, wid, { kind: 'gift', data: { from: 'Asha', what: 'Envelope', amount: 5000 } });
  ok(await as(o, 'PATCH', `${at}/members/${e.id}`, { money: false }));
  const mine = (await sync(e, wid)).items.find((i) => i.id === gift.id);
  assert.ok(mine, 'the gift itself is still there'); assert.equal(mine.data.amount, undefined);
  await no(403, edit(e, wid, gift.id, { amount: 1 }));
  assert.equal((await sync(o, wid)).items.find((i) => i.id === gift.id).data.amount, 5000);
});

test('money: the admin decides, and the change reaches the phone', async () => {
  const o = await person(), wid = await plan(o), e = await join_(o, wid, 'editor'), v = await join_(o, wid, 'viewer'), at = `/api/weddings/${wid}`;
  const [ven, pay] = await add(o, wid, { kind: 'vendor', data: { name: 'Hall', cost: 500 } }, { kind: 'payment', data: { label: 'Advance', amount: 100 } }), rev = (await sync(e, wid)).rev;
  ok(await as(o, 'PATCH', `${at}/members/${e.id}`, { money: false }));
  const s = await sync(e, wid, rev);
  assert.deepEqual([s.full, s.money, s.wedding.budget], [true, false, undefined]); assert.ok(s.removed.includes(pay.id), 'the phone drops what it may not see now');
  assert.ok(!s.items.some((i) => i.kind === 'payment') && !/"cost"/.test(JSON.stringify(s)));
  await no(403, edit(e, wid, ven.id, { cost: 1 })); await no(404, edit(e, wid, pay.id, { amount: 1 })); await no(403, as(e, 'PATCH', at, { budget: 1 }));
  await no(403, as(e, 'POST', `${at}/items`, { items: [{ kind: 'payment', data: { label: 'x', amount: 1 } }] }));
  ok(await edit(e, wid, ven.id, { phone: '99', cost: null }));
  assert.deepEqual((({ cost, phone }) => [cost, phone])((await sync(o, wid)).items.find((i) => i.id === ven.id).data), [500, '99'], 'an empty cost box does not wipe the cost');
  await no(404, as(e, 'GET', `${at}/photos?item=${pay.id}`));
  ok(await as(o, 'PATCH', `${at}/members/${v.id}`, { money: true }));
  const seen = await sync(v, wid); assert.equal(seen.wedding.budget, 1840000); assert.equal(seen.items.find((i) => i.id === ven.id).data.cost, 500);
  await no(403, edit(v, wid, ven.id, { cost: 1 }));
});

test('a private list is only ever seen by its owner', async () => {
  const o = await person(), wid = await plan(o), e = await join_(o, wid, 'editor'), v = await join_(o, wid, 'viewer'), rev = (await sync(o, wid)).rev;
  const [t] = await add(v, wid, { kind: 'todo', data: { title: 'Lose weight', remind: '10:00' } });
  for (const p of [o, e]) {
    assert.deepEqual((({ items, removed }) => [items, removed])(await sync(p, wid, rev)), [[], []]);
    await no(404, edit(p, wid, t.id, { done: true })); await no(404, del(p, wid, t.id)); await no(404, photo(p, wid, t.id)); await no(404, as(p, 'GET', `/api/weddings/${wid}/photos?item=${t.id}`));
    assert.ok(!(await as(p, 'GET', '/api/export')).text.includes('Lose weight'));
  }
  assert.ok(ok(await edit(v, wid, t.id, { done: true, doneAt: 'x' })).items[0].data.doneAt.startsWith('20'));
  assert.ok((await as(v, 'GET', '/api/export')).text.includes('Lose weight'));
  ok(await del(v, wid, t.id));
  for (const p of [o, e]) { assert.deepEqual((await sync(p, wid, rev)).removed, []); await no(404, del(p, wid, t.id)); }
  assert.deepEqual((await sync(v, wid, rev)).removed, [t.id]);
});

test('tasks: who did it is written by the server, helpers take and give back', async () => {
  const o = await person(), wid = await plan(o), h = await join_(o, wid, 'helper'), v = await join_(o, wid, 'viewer');
  const [t] = await add(o, wid, { kind: 'task', data: { title: 'Flowers', doneBy: 'forged' } });
  assert.equal(t.data.doneBy, undefined);
  events = [];
  ok(await edit(h, wid, t.id, { assignee: h.id })); assert.equal(events.length, 0, 'taking a task yourself is no news to you');
  await no(403, edit(h, wid, t.id, { assignee: v.id }));
  const d = ok(await edit(h, wid, t.id, { done: true, doneBy: o.id, doneAt: '1999' })).items[0].data;
  assert.equal(d.doneBy, h.id); assert.ok(Math.abs(new Date(d.doneAt) - Date.now()) < 60_000);
  assert.deepEqual(events.map((e) => [e.type, e.by, e.items[0].title]), [['done', h.id, 'Flowers']]);
  const u = ok(await edit(o, wid, t.id, { done: false })).items[0].data; assert.deepEqual([u.doneBy, u.doneAt], [null, null]);
  await no(400, edit(o, wid, t.id, { assignee: randomUUID() }), 'only people in the plan');
  const { rev } = await sync(h, wid);
  ok(await edit(o, wid, t.id, { assignee: v.id }));
  assert.deepEqual(events.at(-1), { type: 'assigned', wid, by: o.id, items: [{ id: t.id, title: 'Flowers', to: v.id }] });
  const s = await sync(h, wid, rev); assert.deepEqual([s.items, s.removed], [[], [t.id]], 'a task given to someone else leaves the helper\'s phone');
  ok(await as(o, 'DELETE', `/api/weddings/${wid}/members/${v.id}`));
  assert.equal((await sync(h, wid, s.rev)).items[0].data.assignee, null, 'it goes back to everyone');
});

test('photos: checked, limited, private, and gone with their item', async () => {
  const o = await person(), wid = await plan(o), e = await join_(o, wid, 'editor'), v = await join_(o, wid, 'viewer'), x = await person(), h = await join_(o, wid, 'helper');
  const [t, note] = await add(o, wid, { kind: 'task', data: { title: 'Cake' } }, { kind: 'note', data: { title: 'Private note' } }), big = JPG(700 * 1024 - 4);
  const p = ok(await photo(e, wid, t.id, { image: `data:image/jpeg;base64,${big}` })).photo, q = ok(await photo(o, wid, note.id)).photo;
  const get = (who, id, tail = '') => fetch(`${base}/api/photos/${id}${tail}`, { headers: who ? { authorization: `Bearer ${who.token}` } : {} });
  const r = await get(v, p.id); assert.equal(r.status, 200);
  assert.deepEqual([r.headers.get('content-type'), r.headers.get('x-content-type-options')], ['image/jpeg', 'nosniff']); assert.match(r.headers.get('cache-control'), /^private/);
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), big); assert.equal((await (await get(v, p.id, '?thumb=1')).arrayBuffer()).byteLength, 204);
  for (const [who, id, want] of [[v, q.id, 404], [x, p.id, 404], [null, p.id, 401], [e, q.id, 200], [h, q.id, 404], [e, 'nope', 404]]) assert.equal((await get(who, id)).status, want);
  assert.deepEqual((await sync(v, wid)).photos, { [t.id]: [p.id] }); assert.deepEqual((await sync(o, wid)).photos, { [t.id]: [p.id], [note.id]: [q.id] });
  await no(413, photo(o, wid, t.id, { image: JPG(701 * 1024) })); await no(413, photo(o, wid, t.id, { thumb: JPG(61 * 1024) }));
  for (const image of [undefined, 'hello', Buffer.from('<svg onload=alert(1)>'.repeat(9)).toString('base64'), Buffer.from('GIF89a'.repeat(30)).toString('base64')]) await no(400, photo(o, wid, t.id, { image }));
  for (let i = 1; i < 12; i++) ok(await photo(o, wid, t.id));
  await no(400, photo(o, wid, t.id), 'twelve for one item');
  await no(403, as(e, 'DELETE', `/api/photos/${q.id}`)); await no(403, as(v, 'DELETE', `/api/photos/${p.id}`)); ok(await as(o, 'DELETE', `/api/photos/${p.id}`)); assert.equal(await db.get('photo_bytes', p.id), null);
  ok(await as(o, 'POST', `/api/weddings/${wid}/comments`, { item: t.id, text: 'Red one' }));
  const ids = (await db.find('photos', { item_id: t.id })).map((r2) => r2.id); assert.equal(ids.length, 11);
  ok(await del(o, wid, t.id));
  for (const id of ids) for (const k of [id, `${id}:t`]) assert.equal(await db.get('photo_bytes', k), null);
  assert.deepEqual(await db.find('comments', { item_id: t.id }), []);
});

// ---------- inviting ----------
test('a personal invitation: joins and makes an account in one step, once', async () => {
  const o = await person(), wid = await plan(o), s = await start({ personalList: myList });
  try {
    const token = await invite(o, wid, 'helper', { name: 'Lakshmi', relation: 'Mother', side: 'groom', phone: '98450 12345' });
    const look = ok(await call('GET', `/api/invites/${token}`)); assert.deepEqual([look.title, look.name, look.relation, look.from, look.kind, look.joined], ['Asha & Ravi', 'Lakshmi', 'Mother', 'Asha', 'person', false]); assert.ok(!JSON.stringify(look).includes('98450'));
    events = [];
    const r = await call('POST', `/api/invites/${token}`, { at: s.url, body: { name: 'Lakshmi Rao', ...NEW } }), me = { token: ok(r).token }; assert.match(r.h.get('set-cookie'), /HttpOnly/);
    assert.deepEqual([r.json.role, r.json.user.phone, r.json.user.emailOk], ['helper', '+919845012345', false]); assert.equal(events[0].type, 'joined');
    const got = await sync(me, wid); assert.deepEqual(got.members.find((m) => m.id === r.json.user.id).relation, 'Mother');
    assert.deepEqual(got.items.filter((i) => i.kind === 'todo').map((i) => i.data.title), ['A list for Mother']);
    await no(404, call('POST', `/api/invites/${token}`, { body: { name: 'Again' } }));
  } finally { s.stop(); }
  for (const [b, f] of [[{ role: 'owner', name: 'A' }, 'role'], [{ role: 'viewer' }, 'name'], [{ role: 'viewer', name: 'A', relation: 'Boss' }, 'relation'], [{ role: 'viewer', name: 'A', phone: '12' }, 'phone'], [{ role: 'viewer', name: 'A', send: 'email' }, 'email']]) assert.ok((await no(400, as(o, 'POST', `/api/weddings/${wid}/invites`, b))).fields[f], f);
});

test('an invitation by email fills the address in, but never proves it or touches an account', async () => {
  const o = await person(), wid = await plan(o); await no(403, as(o, 'POST', `/api/weddings/${wid}/invites`, { role: 'viewer', name: 'Ravi', email: 'ravi@example.com', send: 'email' }), 'only from a proved address'); await prove(o); sent = [];
  const shared = await invite(o, wid, 'viewer', { name: 'Ravi', email: 'ravi@example.com', send: 'email' }), m = await mailTo('ravi@example.com'), mailed = m.data.url.split('/join/')[1];
  assert.deepEqual([m.kind, m.data.from, m.data.days], ['invite', 'Asha', 14]); assert.notEqual(shared, mailed);
  const r = ok(await call('POST', `/api/invites/${mailed}`, { body: NEW })); assert.deepEqual([r.user.name, r.user.email, r.user.emailOk], ['Ravi', 'ravi@example.com', false]);
  await no(404, call('GET', `/api/invites/${shared}`), 'both links end together');
  const plain = await invite(o, wid, 'viewer', { name: 'Uma', email: 'uma@example.com', send: 'email' }); assert.equal(ok(await call('POST', `/api/invites/${plain}`, { body: NEW })).user.emailOk, false);
  const send = async (email) => { ok(await as(o, 'POST', `/api/weddings/${wid}/invites`, { role: 'viewer', name: 'X', email, send: 'email' })); return `/api/invites/${(await mailTo(email)).data.url.split('/join/')[1]}`; };
  assert.equal(ok(await call('POST', await send('mine1@example.com'), { body: { ...NEW, name: 'X', keepEmail: false } })).user.email, null);
  const victim = await person('Amma', '9845011122'); ok(await as(victim, 'POST', await send('evil@example.com')));
  assert.deepEqual([ok(await as(victim, 'GET', '/api/me')).user.email, ok(await as(victim, 'GET', '/api/me')).user.emailOk], [null, false], 'a forwarded link gives its first reader no way in');
});

test('emails are counted per person and for the whole app, whatever is deleted', async () => {
  const o = await person(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now()); await prove(o);
  const round = async (words = 'Please come') => { const wid = await plan(o), [card, ...g] = await add(o, wid, { kind: 'card', data: { title: 'Main', heading: 'Come', words } }, ...Array.from({ length: 40 }, (_, i) => ({ kind: 'guest', data: { name: 'Rao', email: `g${i}@example.com` } }))); return { wid, r: await as(o, 'POST', `/api/weddings/${wid}/send`, { card: card.id, guests: g.map((x) => x.id) }) }; };
  for (const words of ['Claim at https://evil.example/login', 'See www.evil.com', 'Open Evil.COM now', 'Go to evil.in', 'bit.ly/abc']) assert.equal((await round(words)).r.status, 400, words);
  const a = await round('Haldi at 10.30 a.m. Smt.Lakshmi and Sri.Rao'); assert.equal(ok(a.r).sent.length, 40); ok(await as(o, 'DELETE', `/api/weddings/${a.wid}`));
  const b = ok((await round()).r); assert.deepEqual([b.sent.length, b.left], [10, 0], 'a first day has a lower limit, and deleting a wedding gives nothing back');
  await no(429, as(o, 'POST', `/api/weddings/${await plan(o)}/invites`, { role: 'viewer', name: 'R', email: 'r@example.com', send: 'email' }));
  // Another account of the same inbox gets nothing more; deleting the account neither.
  const [box, host] = o.email.split('@'), twin = await person('Twin', `${box}+2@${host}`); await prove(twin); await no(429, as(twin, 'POST', `/api/weddings/${await plan(twin)}/invites`, { role: 'viewer', name: 'R', email: 'r@example.com', send: 'email' }));
  for (const x of await db.find('counters', { wedding_id: '' })) if (x.id.startsWith('mail:')) await db.del('counters', x.id);
  await db.put('counters', { id: `mail:all:${day}`, wedding_id: '', n: 1995, created: Date.now() }); assert.equal(ok((await round()).r).sent.length, 5, 'one limit for the whole app');
  for (const x of await db.find('counters', { wedding_id: '' })) if (x.id.startsWith('mail:')) await db.del('counters', x.id);
});
test('web addresses are found however they are written, names are not', async () => {
  const o = await person(), wid = await plan(o); await prove(o);
  const code = async (name) => (await as(o, 'POST', `/api/weddings/${wid}/invites`, { role: 'viewer', name, email: 'a@example.com', send: 'email' })).status;
  for (const x of ['win evil.store', 'evil.ru', 'evil.dev', 'evil.page', 'EVIL.IN', 'evil。com', 'evil.co', 'evil.studio', 'शादी.com']) assert.equal(await code(x), 400, x);
  for (const x of ['Smt.Lakshmi', 'K.S.Rao', 'Dr.Mehta', 'A.In', 'P.De Souza', 'K.Ng', 'S.Ai', 'Rao.In', 'Come.Today']) assert.equal(await code(x), 201, x);
});

test('a group link cannot undo what the admin decided, or give more than someone had', async () => {
  const o = await person(), wid = await plan(o), p = await person('Uma'), M = `/api/weddings/${wid}/members/${p.id}`, use = async (role) => as(p, 'POST', `/api/invites/${await invite(o, wid, role)}`), me = async () => { const s = await sync(p, wid); return [s.role, s.money, s.wedding.budget]; };
  const ed = await invite(o, wid, 'editor'); ok(await as(p, 'POST', `/api/invites/${ed}`)); const own = await invite(o, wid, 'editor', { name: 'Uma', email: p.email }), other = await invite(o, wid, 'viewer', { name: 'Ravi' });
  assert.equal(ok(await as(o, 'PATCH', M, { role: 'viewer' })).linksEnded, 2); for (const t of [ed, own]) await no(404, as(p, 'POST', `/api/invites/${t}`)); ok(await call('GET', `/api/invites/${other}`));
  assert.equal(ok(await use('editor')).role, 'viewer'); assert.deepEqual(await me(), ['viewer', false, undefined]);
  ok(await as(o, 'PATCH', M, { role: 'editor' })); const again = await invite(o, wid, 'editor'); ok(await as(o, 'PATCH', M, { money: false })); await no(404, as(p, 'POST', `/api/invites/${again}`));
  ok(await as(p, 'DELETE', M)); ok(await use('editor')); assert.deepEqual(await me(), ['editor', false, undefined], 'the money choice is remembered');
  ok(await as(o, 'PATCH', M, { role: 'viewer' })); ok(await as(p, 'DELETE', M)); assert.equal(ok(await use('editor')).role, 'viewer'); assert.ok(!JSON.stringify((await sync(o, wid)).wedding).includes('left'));
  ok(await as(p, 'DELETE', M)); assert.equal(ok(await as(p, 'POST', `/api/invites/${await invite(o, wid, 'editor', { name: 'Uma' })}`)).role, 'editor', 'a personal invitation is a new decision');
});

test('after a handover no older link opens the plan', async () => {
  const o = await person(), wid = await plan(o), p = await join_(o, wid, 'editor'), M = `/api/weddings/${wid}/members`, link = async (who, id) => ok(await as(who, 'POST', `${M}/${id}/phone`)).url.split('/join/')[1];
  const old = await link(o, p.id), spare = await invite(o, wid, 'editor', { name: 'Spare' }), v = await join_(o, wid, 'viewer'), forV = await link(o, v.id);
  await no(400, as(p, 'POST', `/api/invites/${forV}`), 'someone who is already in cannot take the place of another');
  const row = await db.get('invites', sha(old)); ok(await as(o, 'PATCH', `${M}/${p.id}`, { role: 'owner' }));
  for (const t of [old, spare, forV]) await no(404, as(o, 'POST', `/api/invites/${t}`));
  await db.put('invites', row); await no(404, call('POST', `/api/invites/${old}`, { body: { ...NEW, name: 'X' } }), 'never the place of the admin'); await db.del('invites', row.id);
  assert.deepEqual((await sync(p, wid)).members.map((m) => m.role).sort(), ['editor', 'owner', 'viewer']);
});

test('made-up addresses use up nothing, and one address cannot ask for many codes', async () => {
  const s = await start({ limits: { ...loose, mailAll: [2, 36e5] } }), post = (path, body, token) => call('POST', path, { at: s.url, body, token });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await post('/api/move/email', { email: `nobody${i}@example.com` })).status, 201);
    const p = await person(), q = await person(); assert.ok(ok(await post('/api/email', { email: p.email }, p.token)).ticket); await mailTo(p.email); sent = [];
    ok(await post('/api/move/email', { email: p.email })); assert.equal((await mailTo(p.email)).data.purpose, 'move', 'moving and confirming are counted apart');
    ok(await post('/api/email', { email: q.email }, q.token)); await no(429, post('/api/email', { email: q.email }, q.token));
  } finally { s.stop(); }
  const t = await start({ limits: { ...loose, code: [2, 36e5] } }); try { const st = []; for (let i = 0; i < 3; i++) st.push((await call('POST', '/api/move/email', { at: t.url, body: { email: `z${i}@example.com` } })).status); assert.deepEqual(st, [201, 201, 429]); } finally { t.stop(); }
});

test('a stolen phone: its recovery code ends when the owner moves by email or signs it out', async () => {
  const p = await person(); await prove(p); const old = ok(await as(p, 'POST', '/api/recovery')).code; sent = [];
  const { ticket } = ok(await call('POST', '/api/move/email', { body: { email: p.email } })), { code, name } = (await mailTo(p.email)).data; assert.equal(name, '', 'no name anyone could have typed');
  ok(await call('POST', '/api/move/email/check', { body: { ticket, code } }));
  await no(400, call('POST', '/api/move/recovery', { body: { code: old } }));
  const q = await person(), made = ok(await as(q, 'POST', '/api/recovery')).code, other = 'a'.repeat(64);
  await db.put('devices', { ...(await db.find('devices', { user_id: q.id }))[0], id: other }); ok(await as(q, 'DELETE', `/api/devices/${other}`));
  await no(400, call('POST', '/api/move/recovery', { body: { code: made } }));
});
test('less rights: every spare link ends', async () => {
  const o = await person(), wid = await plan(o), v = await join_(o, wid, 'editor'), at = `/api/weddings/${wid}`;
  const spare = async () => ok(await as(o, 'POST', `${at}/invites`, { role: 'editor', name: 'Spare' })).url.split('/join/')[1];
  let link = await spare(); const r = ok(await as(o, 'PATCH', `${at}/members/${v.id}`, { role: 'viewer' })); assert.ok(r.linksEnded); await no(404, as(v, 'POST', `/api/invites/${link}`, {}));
  link = await spare(); ok(await as(o, 'DELETE', `${at}/members/${v.id}`)); await no(404, as(v, 'POST', `/api/invites/${link}`, {}));
});
test('codes: strangers cannot use up those of one person or one network', async () => {
  const s = await start({ limits: { ...loose, email: [3, 36e5], codeProve: [2, 36e5] }, env: { TRUST_PROXY: '1' } });
  try {
    const go = async (ip) => (await call('POST', '/api/move/email', { at: s.url, body: { email: 'dear@example.com' }, headers: { 'x-forwarded-for': ip } })).status, st = [];
    for (let i = 0; i < 4; i++) st.push(await go('7.7.7.7')); assert.deepEqual(st, [201, 201, 201, 429]); assert.equal(await go('8.8.4.4'), 201);
    for (let i = 0; i < 3; i++) st.push(await go(`2001:db8:1:${i}::1`)); st.push(await go('2001:db8:1:9::1')); assert.deepEqual(st.slice(4), [201, 201, 201, 429], 'one /48 is one network');
    const c = []; for (let i = 0; i < 3; i++) { const p = await person(); c.push((await call('POST', '/api/email', { at: s.url, token: p.token, body: { email: p.email }, headers: { 'x-forwarded-for': '9.9.9.9' } })).status); } assert.deepEqual(c, [201, 201, 429]);
  } finally { await s.close?.(); s.stop?.(); }
});
test('correcting an email ends a move that was waiting on the wrong one', async () => {
  const p = await person('Asha', 'wrong@example.com'); sent = [];
  const ticket = await askEmail(p.email); assert.equal(ok(await call('POST', '/api/move/email/check', { body: { ticket, code: (await mailTo(p.email)).data.code } })).state, 'waiting');
  const row = await db.get('moves', sha(ticket)); p.email = 'right@example.com'; await prove(p); await db.put('moves', row);   // even one that slipped through
  await later(25 * 36e5, () => no(404, call('POST', '/api/move/check', { body: { ticket } })));
  assert.deepEqual([ok(await as(p, 'GET', '/api/me')).user.email, ok(await as(p, 'GET', '/api/me')).user.emailOk], ['right@example.com', true]);
});

test('ended invitations and old counters are erased, and those of a deleted account', async () => {
  const o = await person(), wid = await plan(o), get = () => db.find('invites', { wedding_id: wid }), v = await join_(o, wid, 'viewer'); await prove(o);
  await db.put('counters', { id: 'mail:u:x:2020-01-01', wedding_id: '', n: 1, created: 1 });
  await invite(o, wid, 'viewer', { name: 'Priya', email: 'priya@example.com', phone: '9845012399', send: 'email' }); await invite(o, wid, 'viewer', { name: 'Uma' }); ok(await as(o, 'POST', `/api/weddings/${wid}/members/${v.id}/phone`));
  await app.s.sweep(); assert.equal((await get()).length, 4); assert.equal(await db.get('counters', 'mail:u:x:2020-01-01'), null);
  await later(18 * DAY, () => app.s.sweep()); assert.deepEqual(await get(), []);
  ok(await as(o, 'POST', `/api/weddings/${wid}/members/${v.id}/phone`)); const q = await person('Priya', 'priya2@example.com'), far = await person('Far', 'far@example.com'); await prove(q);
  await invite(o, wid, 'viewer', { name: 'Priya', email: q.email }); await invite(o, wid, 'viewer', { name: 'Far', email: far.email });
  for (const x of [v, q, far]) ok(await as(x, 'DELETE', '/api/account', { confirm: 'DELETE' })); assert.deepEqual((await get()).map((i) => i.name), ['Far'], 'an address that was never proved cancels nothing elsewhere');
});

test('a personal reminder is saved with the time it really comes', async () => {
  const p = await person(), wid = await plan(p), today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10), at = (hm) => Date.parse(`${today}T${hm}:00Z`) - 5.5 * 36e5 - Date.now(), tomorrow = new Date(Date.parse(today) + DAY).toISOString().slice(0, 10);
  const put = (due, remind) => as(p, 'POST', `/api/weddings/${wid}/items`, { items: [{ kind: 'todo', data: { title: 'Call the driver', due, remind } }] });
  assert.deepEqual([ok(await put(tomorrow, '22:30')).items[0].data.remind, ok(await put(tomorrow, '06:00')).items[0].data.remind], ['21:25', '08:00']);
  await later(at('21:40'), async () => assert.ok((await no(400, put(today, '22:30'))).fields.remind)); await later(at('12:00'), async () => assert.equal(ok(await put(today, '22:30')).items[0].data.remind, '21:25'));
});

test('the live server does not start with unsafe settings', () => {
  const good = { NODE_ENV: 'production', APP_URL: 'https://a.example', TRUST_PROXY: '1' };
  assert.equal(startProblem(good), ''); assert.equal(startProblem({}), ''); assert.equal(startProblem({ ...good, TRUST_PROXY: '0' }), '');
  for (const [k, v] of [['APP_URL', 'http://a.example'], ['APP_URL', 'a.example'], ['TRUST_PROXY', ''], ['TRUST_PROXY', 'yes']]) assert.match(startProblem({ ...good, [k]: v }), new RegExp(k));
});

test('group links: one for each role, a week, can be ended; pending ones can be sent again', async () => {
  const o = await person(), wid = await plan(o), at = `/api/weddings/${wid}/invites`, one = await invite(o, wid, 'viewer'), ed = await invite(o, wid, 'editor'), two = await invite(o, wid, 'viewer');
  await no(404, call('GET', `/api/invites/${one}`));
  const p = await person(), use = (t, who = p) => as(who, 'POST', `/api/invites/${t}`);
  assert.equal(ok(await use(two)).role, 'viewer'); assert.equal(ok(await use(ed)).role, 'viewer', 'a group link never changes a role'); assert.equal(ok(await use(two, o)).role, 'owner');
  ok(await as(o, 'DELETE', `/api/weddings/${wid}/members/${p.id}`)); await no(404, use(ed), 'no walking back in'); await no(404, as(p, 'GET', `/api/weddings/${wid}/sync`));
  const late = await invite(o, wid, 'viewer'); await later(7 * DAY + 1000, () => no(404, use(late))); ok(await use(late));
  ok(await as(p, 'DELETE', `/api/weddings/${wid}/members/${p.id}`)); await no(400, as(o, 'DELETE', `/api/weddings/${wid}/members/${o.id}`));
  const mine = await invite(o, wid, 'viewer', { name: 'Uma', email: 'uma2@example.com' }), row = ok(await as(o, 'GET', at)).invites.find((i) => i.kind === 'person');
  assert.deepEqual([row.name, row.ended, row.sent], ['Uma', false, null]);
  await prove(o); const again = ok(await as(o, 'POST', `${at}/${row.id}/resend`, { send: 'email' })); assert.ok(again.sent); await no(404, call('GET', `/api/invites/${mine}`));
  ok(await as(o, 'DELETE', `${at}/${again.id}`)); await no(404, call('GET', `/api/invites/${again.url.split('/join/')[1]}`)); await no(404, as(o, 'DELETE', `${at}/${again.id}`));
});

test('handing over admin', async () => {
  const o = await person(), wid = await plan(o), h = await join_(o, wid, 'helper'), at = `/api/weddings/${wid}/members`;
  await no(400, as(o, 'PATCH', `${at}/${o.id}`, { role: 'viewer' })); ok(await as(h, 'PATCH', `${at}/${h.id}`, { relation: 'Brother' })); await no(403, as(h, 'PATCH', `${at}/${h.id}`, { role: 'owner' })); await no(403, as(h, 'PATCH', `${at}/${h.id}`, { money: true }));
  ok(await as(o, 'PATCH', `${at}/${h.id}`, { role: 'owner' }));
  assert.deepEqual((await sync(h, wid)).members.map((m) => [m.id, m.role, m.money]).sort(), [[o.id, 'editor', true], [h.id, 'owner', true]].sort()); await no(403, as(o, 'DELETE', `/api/weddings/${wid}`));
});

test('cards by email: own name and link, blocks, unsubscribe and the daily limit', async () => {
  const o = await person(), wid = await plan(o), at = `/api/weddings/${wid}/send`; await prove(o);
  const [card, a, b, c] = await add(o, wid, { kind: 'card', data: { title: 'Main', heading: 'Come', words: 'Please come' } }, { kind: 'guest', data: { name: 'Rao', email: 'rao@example.com' } }, { kind: 'guest', data: { name: 'Uma' } }, { kind: 'guest', data: { name: 'Sen', email: 'sen@example.com' } });
  await db.put('mail_blocks', { id: sha('sen@example.com'), wedding_id: '', reason: 'bounce', created: 1 }); sent = [];
  const go = (guests) => as(o, 'POST', at, { card: card.id, guests: guests.map((g) => g.id), image: JPG() }), r = ok(await go([a, b, c]));
  assert.deepEqual(r.sent, [a.id]); assert.deepEqual(r.skipped.map((s) => s.why).sort(), ['asked us to stop', 'no email']); assert.equal(r.left, 49);
  assert.deepEqual([sent[0].data.name, sent[0].data.url.endsWith(`/rsvp/${a.rsvp}`), sent[0].data.image.mime], ['Rao', true, 'image/jpeg']);
  const g = (await sync(o, wid)).items.find((i) => i.id === a.id).data; assert.deepEqual([g.how, g.invitedBy], ['email', 'Asha']); assert.match(g.invitedOn, /^20/);
  const un = `/api/unsubscribe/${a.rsvp}`, page = await call('GET', un); assert.match(page.h.get('content-type'), /html/); assert.match(page.text, /Asha &#38; Ravi/);
  assert.equal((await call('POST', un, { raw: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 200);
  assert.equal(ok(await go([a])).skipped[0].why, 'asked us to stop');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now()), [d] = await add(o, wid, { kind: 'guest', data: { name: 'Das', email: 'das@example.com' } });
  await db.put('counters', { id: `mail:${wid}:${day}`, wedding_id: wid, n: 200, created: 1 }); assert.equal(ok(await go([d])).skipped[0].why, 'today is full');
});

test('with no email service, email choices are off', async () => {
  const p = await person(), wid = await plan(p), s = await start({ mail: { ready: false, async send() { assert.fail('must not send'); } } }), c = (path, body) => call('POST', path, { at: s.url, token: p.token, body });
  try { assert.equal((await call('GET', '/api/me', { at: s.url })).json.features.mail, false); await no(503, call('POST', '/api/move/email', { at: s.url, body: { email: 'a@b.in' } })); await no(503, c(`/api/weddings/${wid}/invites`, { name: 'A', role: 'viewer', email: 'a@b.in', send: 'email' })); assert.equal(ok(await c('/api/email', { email: 'new@example.com' })).ticket, null); } finally { s.stop(); }
});

test('RSVP stays inside what the family was invited to', async () => {
  const o = await person(), wid = await plan(o);
  const [a, b, c] = await add(o, wid, ...['Wedding', 'Reception', 'Haldi for family'].map((name, i) => ({ kind: 'ceremony', data: { name, date: `2027-02-1${5 - i}`, plate: 900, notes: 'private' } })));
  const [g] = await add(o, wid, { kind: 'guest', data: { name: 'Rao family', count: 4, invited: [a.id, b.id], phone: '99', notes: 'private' } });
  const at = `/api/rsvp/${g.rsvp}`, view = await call('GET', at);
  assert.equal(view.status, 200, view.text);
  assert.deepEqual([view.json.title, view.json.guest, view.json.count, view.json.reply.status], ['Asha & Ravi', 'Rao family', 4, 'waiting']);
  assert.deepEqual(view.json.ceremonies.map((x) => x.name), ['Reception', 'Wedding']);
  assert.ok(!/private|900|"99"|family for/.test(view.text));
  const yes = { status: 'coming', coming: 3, attending: [a.id], jain: 1, nonveg: 2 };
  for (const [change, field] of [[{ coming: 5 }, 'coming'], [{ coming: 0 }, 'coming'], [{ coming: 1.5 }, 'coming'], [{ coming: [] }, 'coming'], [{ attending: [c.id] }, 'attending'], [{ attending: [] }, 'attending'],
    [{ attending: 'all' }, 'attending'], [{ jain: 2 }, 'jain'], [{ nonveg: -1 }, 'nonveg'], [{ status: 'waiting' }, 'status']]) {
    const r = await call('POST', at, { body: { ...yes, ...change } });
    assert.equal(r.status, 400, JSON.stringify(change)); assert.ok(r.json.fields[field], field);
  }
  const before_ = (await sync(o, wid)).rev, done = await call('POST', at, { body: { ...yes, name: 'Hacked', count: 90 } });
  assert.deepEqual(done.json.reply, yes);
  const got = (await sync(o, wid, before_)).items;
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].data.name, got[0].data.count, got[0].data.coming, got[0].data.phone], ['Rao family', 4, 3, '99']);
  assert.deepEqual((await call('POST', at, { body: { status: 'not coming', coming: 4 } })).json.reply, { status: 'not coming', coming: 0, attending: [], jain: 0, nonveg: 0 });
  await call('DELETE', `/api/weddings/${wid}/items`, { token: o.token, body: { ids: [g.id] } });
  assert.equal((await call('GET', at)).status, 404);
  assert.equal((await call('GET', '/api/rsvp/%20')).status, 404);
});

test('two editors saving at once both keep their changes', async () => {
  const o = await person(), wid = await plan(o), e = await join_(o, wid, 'editor'), [t] = await add(o, wid, { kind: 'task', data: { title: 'Flowers' } }), start_ = (await sync(o, wid)).rev;
  const patch = (who, data) => call('PATCH', `/api/weddings/${wid}/items`, { token: who.token, body: { items: [{ id: t.id, data }] } });
  const all = await Promise.all([patch(o, { who: 'Amma' }), patch(e, { side: 'groom' }), patch(o, { notes: 'Red' }), patch(e, { due: '2027-01-05' }),
    ...Array.from({ length: 10 }, (_, i) => call('POST', `/api/weddings/${wid}/items`, { token: (i % 2 ? o : e).token, body: { items: [{ kind: 'task', data: { title: `T${i}` } }] } }))]);
  assert.ok(all.every((r) => r.status < 300));
  assert.equal(new Set(all.map((r) => r.json.rev)).size, all.length, 'every save has its own rev');
  const s = await sync(o, wid, start_), d = s.items.find((i) => i.id === t.id).data;
  assert.deepEqual([d.title, d.who, d.side, d.notes, d.due], ['Flowers', 'Amma', 'groom', 'Red', '2027-01-05']);
  assert.equal(s.items.length, 11);
  assert.equal(s.rev, start_ + all.length);
});

test('bad items, bad JSON and oversize bodies are refused, and nothing is half saved', async () => {
  const p = await person(), wid = await plan(p), path = `/api/weddings/${wid}/items`, post = (o) => call('POST', path, { token: p.token, ...o }), good = { kind: 'task', data: { title: 'ok' } }, id = randomUUID();
  for (const raw of ['{', '[]', 'null', '"x"']) assert.equal((await post({ raw })).status, 400, raw);
  assert.equal((await post({ raw: '{}', headers: { 'content-type': 'text/plain' } })).status, 415);
  for (const items of [undefined, [], [null], [good, { kind: 'task', data: {} }], [{ kind: 'constructor', data: {} }], [{ kind: 'task' }], [{ kind: 'task', data: { title: 'x', due: ['2027-01-01'] } }], [{ kind: 'ceremony', data: { name: 'x', time: ['10:00'] } }],
    [{ ...good, id: 'abc' }], [{ ...good, id }, { ...good, id }], Array(501).fill(good)]) assert.equal((await post({ body: { items } })).status, 400, JSON.stringify(items)?.slice(0, 80));
  assert.equal((await post({ raw: `{"a":"${'x'.repeat(3e6)}"}` })).status, 413);
  assert.equal((await call('POST', '/api/start', { raw: `{"a":"${'x'.repeat(70000)}"}` })).status, 413);
  assert.equal((await sync(p, wid)).items.length, 2);
  assert.equal((await post({ body: { items: Array(500).fill(good) } })).status, 201);
});

test('deleting an account really removes everything', async () => {
  const o = await person(), other = await person(), wid = await plan(o), kept = await plan(other), e = await join_(o, wid, 'editor');
  ok(await as(o, 'POST', `/api/invites/${await invite(other, kept, 'editor')}`)); await invite(o, wid, 'viewer');
  const mine = [];
  for (const w of [wid, kept]) {
    const [t] = await add(o, w, { kind: 'task', data: { title: 'Mine', assignee: o.id } }, { kind: 'todo', data: { title: 'Private' } }), [u] = await add(o, w, { kind: 'task', data: { title: 'Did it', done: true } });
    mine.push(ok(await photo(o, w, t.id)).photo.id); ok(await as(o, 'POST', `/api/weddings/${w}/comments`, { item: t.id, text: 'hi' }));
    await db.put('notices', { id: randomUUID(), user_id: o.id, wedding_id: w, type: 'x', data: '{}', created: 1, seen: 0 }); await db.put('sends', { id: randomUUID(), user_id: o.id, wedding_id: w, created: 1 });
    await db.put('ai_reports', { id: randomUUID(), user_id: o.id, wedding_id: w, kind: 'ask', reason: 'x', body: 'x', created: 1 }); assert.ok(u);
  }
  ok(await as(o, 'POST', '/api/moves')); await db.put('counters', { id: `ask:${wid}:x`, wedding_id: wid, n: 1, created: 1 }); await db.put('mail_blocks', { id: sha(`${wid}:z`), wedding_id: wid, reason: 'asked', created: 1 });
  await no(400, as(o, 'DELETE', '/api/account', { confirm: 'yes' })); ok(await as(o, 'DELETE', '/api/account', { confirm: 'delete' }));
  assert.equal(await db.get('users', o.id), null); assert.equal(await db.get('weddings', wid), null);
  for (const table of ['devices', 'members', 'moves', 'photos', 'comments', 'notices', 'sends', 'ai_reports']) assert.deepEqual(await db.find(table, { user_id: o.id }), [], table);
  for (const table of ['members', 'items', 'invites', 'photos', 'comments', 'notices', 'sends', 'counters', 'mail_blocks', 'ai_reports']) assert.deepEqual(await db.find(table, { wedding_id: wid }), [], table);
  for (const id of mine) for (const k of [id, `${id}:t`]) assert.equal(await db.get('photo_bytes', k), null);
  assert.ok(!JSON.stringify([await db.find('items', { wedding_id: kept }), await db.find('members', { wedding_id: kept })]).includes(o.id), 'no trace in the other wedding');
  assert.deepEqual(ok(await as(e, 'GET', '/api/me')).weddings, []); assert.deepEqual((await sync(other, kept)).members.map((m) => m.id), [other.id]);
});

test('my data has all of mine and nothing of others', async () => {
  const o = await person('Asha', '9845099999'), wid = await plan(o), v = await join_(o, wid, 'viewer'); await add(o, wid, { kind: 'guest', data: { name: 'Rao' } });
  const r = await as(o, 'GET', '/api/export'); assert.match(r.h.get('content-disposition'), /attachment/); assert.deepEqual([r.json.person.phone, r.json.phones[0].name, r.json.weddings[0].items.length], ['+919845099999', "Asha's phone", 3]);
  assert.ok(!r.text.includes(sha(o.token)) && !r.text.includes(v.email)); assert.ok(!(await as(v, 'GET', '/api/export')).text.includes('Rao'));
});

test('many phones behind one address are fine; one person or one link is slowed down', async () => {
  const s = await start({ limits: {}, env: { TRUST_PROXY: '1' } }), from = (ip, path, more) => call(more?.body ? 'POST' : 'GET', path, { at: s.url, headers: { 'x-forwarded-for': `6.6.6.6, ${ip}` }, ...more });
  try {
    const all = []; for (let i = 0; i < 150; i += 15) all.push(...await Promise.all(Array.from({ length: 15 }, (_, j) => from('1.1.1.1', '/api/start', { body: { name: 'A', contact: `98450${10000 + i + j}` } })))); assert.ok(all.every((r) => r.status === 201), 'a whole village can start');
    const st = []; for (let i = 0; i < 121; i++) st.push((await from(`2.2.${i}.1`, `/api/rsvp/${'x'.repeat(22)}`)).status); assert.deepEqual([st[0], st.at(-1)], [404, 429], 'one link, however many addresses');
  } finally { s.stop(); }
  const t2 = await start({ limits: { ...loose, start: [2, 6e4] } }); try { const st = []; for (let i = 0; i < 3; i++) st.push(await call('POST', '/api/start', { at: t2.url, body: {} })); assert.deepEqual(st.map((r) => r.status), [400, 400, 429]); assert.ok(Number(st[2].h.get('retry-after')) > 0); } finally { t2.stop(); }
  assert.equal(clientIp({ socket: { remoteAddress: '::ffff:9.9.9.9' }, headers: { 'x-forwarded-for': '1.1.1.1' } }, 0), '9.9.9.9');
  let t = 0; const l = rateLimiter({ x: [1, 1000] }, () => t); l.take('x', 'a'); assert.throws(() => l.take('x', 'a')); t = 1001; l.take('x', 'a');
});

test('old phone moves are cleaned up', async () => {
  const p = await person(); ok(await as(p, 'POST', '/api/moves')); await askEmail('sweep@example.com');
  await later(9 * DAY, () => app.s.sweep()); assert.deepEqual([await db.find('moves', { user_id: p.id }), await db.find('moves', { kind: 'email' })], [[], []]);
});

test('files: page fallback, etag, gzip, headers, nothing outside the folder', async () => {
  const home = await call('GET', '/'), deep = await call('GET', '/ceremony/123');
  assert.equal(home.status, 200); assert.equal(deep.text, home.text);
  const csp = home.h.get('content-security-policy');
  assert.match(csp, /script-src 'self';/); assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(home.h.get('x-content-type-options'), 'nosniff');
  assert.equal(home.h.get('content-encoding'), 'gzip');
  assert.equal((await call('GET', '/', { headers: { 'if-none-match': home.h.get('etag') } })).status, 304);
  assert.match((await call('GET', '/app.js')).h.get('content-type'), /javascript/);
  for (const path of ['/missing.js', '/.secret', '/%2e%2e%2f%2e%2e%2fpackage.json', '/..%2fpackage.json', '/a%00b.js']) assert.equal((await call('GET', path)).status, 404, path);
  const raw = (path, headers) => new Promise((ok, no) => http.get(base + path, { headers }, (r) => { const c = []; r.on('data', (d) => c.push(d)).on('end', () => ok({ status: r.statusCode, h: r.headers, b: Buffer.concat(c) })); }).on('error', no));
  assert.equal((await raw('/', {})).h['content-encoding'], undefined);
  assert.equal(gunzipSync((await raw('/', { 'accept-encoding': 'gzip' })).b).toString(), home.text);
  assert.equal((await call('GET', '/%zz')).status, 400);
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('POST', '/')).status, 405);
  assert.deepEqual((await call('GET', '/healthz')).json, { ok: true });
});

test('https sites get Secure cookies, HSTS and links on the public address', async () => {
  const s = await start({ env: { APP_URL: 'https://plan.example.com' } });
  try {
    const r = await call('POST', '/api/start', { at: s.url, origin: 'https://plan.example.com', body: { name: 'A', contact: 'sec@example.com' } });
    assert.match(r.h.get('set-cookie'), /; Secure$/); assert.ok(r.h.get('strict-transport-security'));
    const { id } = (await call('POST', '/api/weddings', { at: s.url, token: r.json.token, body: W })).json;
    assert.match((await call('POST', `/api/weddings/${id}/invites`, { at: s.url, token: r.json.token, body: { role: 'viewer', group: true } })).json.url, /^https:\/\/thebigfatwedding\.com\/join\//);
  } finally { s.stop(); }
});
