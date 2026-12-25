// Guest photos, voice notes, check-in, gifts at the venue, journeys, language, and their permissions, export and deletion.
import { OPEN } from '../public/js/i18n.js';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLocal } from './stand-in.js';
import { createDb } from '../server/db.js';
import { createApp } from '../server/index.js';
import { audioType, readImage } from '../server/photos.js';

const DAY = 864e5, tinyPlan = ({ wedding }) => [{ id: randomUUID(), kind: 'ceremony', data: { name: 'Haldi', date: wedding.date } }, { id: randomUUID(), kind: 'ceremony', data: { name: 'Wedding', localName: 'Muhurtham', date: wedding.date } }, { id: randomUUID(), kind: 'task', data: { title: 'Book the hall' } }];
let clock = 0, sent = [], events = [], local, db, app, base, dir, n = 0;
const now = () => Date.now() + clock;
const later = async (ms, fn) => { clock = ms; try { return await fn(); } finally { clock = 0; } };
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'wed4-'));
  await mkdir(join(dir, 'data/t'), { recursive: true });
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>home</title>');
  await writeFile(join(dir, 'data/t/kannada.json'), '{"id":"kannada"}');
  local = await startLocal();
  db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN });
  await db.init();
  app = createApp({ db, buildPlan: tinyPlan, publicDir: dir, env: { MAIL_REPLY_TO: 'support@x.example' }, now, limits: { start: [1e6, 1e6], link: [1e6, 1e6], write: [1e6, 1e6], upload: [1e6, 1e6], mailFrom: [1e6, 1e6] },
    mail: { ready: true, async send(kind, to, data) { sent.push({ kind, to, data }); } }, notify: { emit(e) { events.push(e); }, start() {}, stop() {}, routes: [], features: {} }, personalList: () => [] });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(async () => { app.closeAllConnections(); app.close(); await local.close(); await rm(dir, { recursive: true }); });

async function call(method, path, { token, key, body, headers = {} } = {}) {
  const r = await fetch(base + path, { method, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { 'x-guest-key': key } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const bytes = Buffer.from(await r.arrayBuffer()), text = bytes.toString();
  let json; try { json = JSON.parse(text); } catch { /* bytes */ }
  return { status: r.status, h: r.headers, json, text, bytes };
}
const as = (who, method, path, body) => call(method, path, { token: who?.token, body });
const ok = (r) => { assert.ok(r.status < 300, `${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const no = async (status, p, note) => { const r = await p; assert.equal(r.status, status, `${note || ''} ${r.text.slice(0, 200)}`); return r.json; };
async function person(name = 'Asha', more = {}) { const r = await call('POST', '/api/start', { body: { name, contact: `v${++n}@example.com`, device: { platform: 'web' }, ...more } }); ok(r); return { ...r.json.user, token: r.json.token }; }
const sync = async (who, wid, since = 0) => ok(await as(who, 'GET', `/api/weddings/${wid}/sync?since=${since}`));
const add = async (who, wid, ...items) => ok(await as(who, 'POST', `/api/weddings/${wid}/items`, { items })).items;
async function family(date = '2027-02-13') {
  const o = await person('Asha'), wid = ok(await as(o, 'POST', '/api/weddings', { bride: 'Asha', groom: 'Ravi', date, theme: 'rose', ceremonies: [] })).id, team = { o, wid };
  for (const role of ['editor', 'helper', 'viewer']) { const p = await person(role), { url } = ok(await as(o, 'POST', `/api/weddings/${wid}/invites`, { group: true, role })); ok(await as(p, 'POST', `/api/invites/${url.split('/join/')[1]}`)); team[role[0]] = p; }
  const items = (await sync(o, wid)).items; team.haldi = items.find((i) => i.data.name === 'Haldi').id; team.main = items.find((i) => i.data.name === 'Wedding').id; team.task = items.find((i) => i.kind === 'task').id;
  return team;
}
const seg = (m, body) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
const jpeg = (size = 300, extra = []) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0')), ...extra, seg(0xda, Buffer.alloc(6)), Buffer.alloc(size, 7), Buffer.from([0xff, 0xd9])]);
const JPG = (size) => jpeg(size).toString('base64'), pic = (id = randomUUID()) => ({ id, image: JPG(2000), thumb: JPG(300) });
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from(Array.from({ length: 996 }, (_, i) => i % 251))]);
const sound = (who, wid, item, more) => as(who, 'POST', `/api/weddings/${wid}/sounds`, { item, audio: `data:audio/webm;codecs=opus;base64,${WEBM.toString('base64')}`, seconds: 12.4, ...more });
const link = async (t, more = {}) => { const l = ok(await as(t.o, 'POST', `/api/weddings/${t.wid}/guest-photos/links`, { ceremony: t.haldi, ...more })); return { ...l, token: l.url.split('/p/')[1] }; };
const guest = async (token, name = 'Meera') => ok(await call('POST', `/api/p/${token}/join`, { body: { name, agree: true } })).key;

test('guest photos wait for the family, and the family decides', async () => {
  const t = await family(), G = `/api/weddings/${t.wid}/guest-photos`, l = await link(t), P = `/api/p/${l.token}`;
  assert.equal((await link(t)).id, l.id, 'one link for a ceremony'); assert.deepEqual([l.approve, l.open, l.ceremony], [true, true, t.haldi]);
  const page = ok(await call('GET', P)); assert.deepEqual([page.title, page.ceremony.name, page.theme, page.me, page.photos, page.max], ['Asha & Ravi', 'Haldi', 'rose', null, [], 20]);
  await no(400, call('POST', `${P}/join`, { body: { name: 'Meera' } })); await no(400, call('POST', `${P}/join`, { body: { name: ' ', agree: true } }));
  const meera = await guest(l.token), other = await guest(l.token, 'Kiran'), one = pic();
  await no(401, call('POST', `${P}/photos`, { body: one })); await no(400, call('POST', `${P}/photos`, { key: meera, body: { ...one, image: 'aGVsbG8=' } }));
  const first = ok(await call('POST', `${P}/photos`, { key: meera, body: one })); assert.deepEqual([first.photo.state, first.photo.mine, first.left], ['waiting', true, 19]);
  assert.equal(ok(await call('POST', `${P}/photos`, { key: meera, body: one })).left, 19, 'the same photo again is not a second one');
  await no(409, call('POST', `${P}/photos`, { key: other, body: one }));
  assert.equal(ok(await call('GET', P, { key: meera })).photos.length, 1); assert.equal(ok(await call('GET', P, { key: other })).photos.length, 0);
  const img = `${P}/photos/${one.id}`; await no(404, call('GET', img)); await no(404, call('GET', img, { key: other })); assert.equal((await call('GET', img, { key: meera })).h.get('content-type'), 'image/jpeg');
  assert.equal(events.at(-1).type, 'guest_photo');
  // every role
  const F = `/api/guest-photos/${one.id}`; for (const p of [t.o, t.e]) { assert.equal(ok(await as(p, 'GET', G)).photos.length, 1); assert.equal((await as(p, 'GET', `${F}?thumb=1`)).status, 200); assert.deepEqual((await sync(p, t.wid)).guestPhotos, { waiting: 1, total: 1 }); }
  for (const p of [t.h, t.v]) { assert.deepEqual(ok(await as(p, 'GET', G)), { links: [], senders: [], left: 0, photos: [] }); await no(404, as(p, 'GET', F)); await no(403, as(p, 'PATCH', G, { ids: [one.id], state: 'shown' })); await no(403, as(p, 'DELETE', G, { ids: [one.id] })); assert.equal((await sync(p, t.wid)).guestPhotos, undefined); }
  const stranger = await person(); await no(404, as(stranger, 'GET', G)); await no(404, as(stranger, 'GET', F)); await no(401, call('GET', F));
  await no(403, as(t.e, 'POST', `${G}/links`, { ceremony: t.main })); await no(403, as(t.e, 'PATCH', `${G}/links/${l.id}`, { open: false }));
  ok(await as(t.e, 'PATCH', G, { ids: [one.id, randomUUID()], state: 'shown' })); assert.equal((await call('GET', img)).status, 200); assert.equal(ok(await call('GET', P)).photos[0].name, 'Meera');
  const seen = ok(await as(t.v, 'GET', G)); assert.deepEqual([seen.photos.length, seen.photos[0].sender], [1, null]); assert.equal((await as(t.v, 'GET', F)).status, 200);
  // asked to take down: gone at once; kept once by the family, it stays
  assert.deepEqual(ok(await call('POST', `${img}/remove`, { key: other, body: {} })), { asked: true }); await no(404, call('GET', img)); assert.deepEqual(ok(await as(t.o, 'GET', G)).photos.map((p) => [p.state, p.asked]), [['waiting', true]]);
  ok(await as(t.o, 'PATCH', G, { ids: [one.id], state: 'shown' })); ok(await call('POST', `${img}/remove`, { body: {} })); assert.equal((await call('GET', img)).status, 200); assert.equal(ok(await as(t.o, 'GET', G)).photos[0].asked, true);
  assert.deepEqual(ok(await call('POST', `${img}/remove`, { key: meera, body: {} })), { gone: true }); for (const k of ['', ':t']) assert.equal(await db.get('photo_bytes', `g:${one.id}${k}`), null);
});

test('guest photos: limits, blocking, ending and renewing', async () => {
  const t = await family(), G = `/api/weddings/${t.wid}/guest-photos`, l = await link(t, { approve: false }), P = `/api/p/${l.token}`, a = await guest(l.token, 'A'), b = await guest(l.token, 'B');
  for (let i = 0; i < 20; i++) assert.equal(ok(await call('POST', `${P}/photos`, { key: a, body: pic() })).photo.state, 'shown');
  await no(400, call('POST', `${P}/photos`, { key: a, body: pic() })); const last = pic(); ok(await call('POST', `${P}/photos`, { key: b, body: last }));
  const { senders } = ok(await as(t.o, 'GET', G)), A = senders.find((s) => s.name === 'A'); assert.equal(A.photos, 20); assert.ok(!JSON.stringify(senders).includes(a), 'never the key itself');
  await no(403, as(t.e, 'PATCH', `${G}/senders/${A.id}`, { blocked: true })); assert.equal(ok(await as(t.o, 'PATCH', `${G}/senders/${A.id}`, { blocked: true })).hidden, 20);
  await no(403, call('POST', `${P}/photos`, { key: a, body: pic() })); assert.deepEqual(ok(await call('GET', P)).photos.map((p) => p.id), [last.id]); assert.equal(ok(await call('GET', P, { key: a })).me.blocked, true);
  // 300 in all
  const row = (await db.find('guest_photos', { wedding_id: t.wid }))[0]; for (let i = 21; i < 300; i += 50) await db.tx(async (x) => { for (let j = i; j < Math.min(300, i + 50); j++) await x.put('guest_photos', { ...row, id: randomUUID() }); });
  await no(400, call('POST', `${P}/photos`, { key: b, body: pic() })); assert.equal(ok(await call('GET', P, { key: b })).full, true);
  // a guest's id can never touch a family photo
  const fam = ok(await as(t.o, 'POST', `/api/weddings/${t.wid}/photos`, { item: t.task, image: JPG(900), thumb: JPG(100) })).photo.id, t2 = await family(), l2 = await link(t2), k2 = await guest(l2.token);
  ok(await call('POST', `/api/p/${l2.token}/photos`, { key: k2, body: pic(fam) })); assert.equal((await as(t.o, 'GET', `/api/photos/${fam}`)).bytes.length, jpeg(900).length);
  await no(401, call('POST', `/api/p/${l2.token}/photos`, { key: b, body: pic() }), 'a key of another wedding'); await no(404, call('GET', `/api/p/${l2.token}/photos/${last.id}`)); await no(404, as(t2.o, 'PATCH', G, { ids: [last.id], state: 'shown' })); await no(404, as(t2.o, 'PATCH', `/api/weddings/${t2.wid}/guest-photos`, { ids: [last.id], state: 'hidden' })); await no(404, as(t2.o, 'PATCH', `/api/weddings/${t2.wid}/guest-photos/links/${l.id}`, { open: false }));
  // closed, renewed, over, ended
  ok(await as(t.o, 'PATCH', `${G}/links/${l.id}`, { open: false })); await no(404, call('GET', P)); const again = ok(await as(t.o, 'PATCH', `${G}/links/${l.id}`, { renew: true })); await no(404, call('GET', P)); const Q = `/api/p/${again.url.split('/p/')[1]}`; assert.equal((await call('GET', Q)).status, 200);
  const wait = Date.parse('2027-03-15T12:00:00+05:30') - Date.now(); await later(wait, async () => assert.equal((await call('GET', Q)).status, 200)); await later(wait + 2 * DAY, async () => { await no(404, call('GET', Q)); await no(404, call('GET', `${Q}/photos/${last.id}`)); });
  ok(await as(t.o, 'DELETE', `${G}/links/${l.id}`)); await no(404, call('GET', Q)); assert.equal((await as(t.o, 'GET', `/api/guest-photos/${last.id}`)).status, 200, 'the photos stay');
  await no(404, call('GET', '/api/p/short')); await no(404, call('GET', `/api/p/${'x'.repeat(22)}`));
});

test('guest photos: a blocked guest who comes back waits for the family, and nobody can fill the list', async () => {
  const t = await family(), G = `/api/weddings/${t.wid}/guest-photos`, l = await link(t, { approve: false }), P = `/api/p/${l.token}`, bad = await guest(l.token, 'Bad'); ok(await call('POST', `${P}/photos`, { key: bad, body: pic() }));
  const id = async (name) => ok(await as(t.o, 'GET', G)).senders.find((s) => s.name === name)?.id, r = ok(await as(t.o, 'PATCH', `${G}/senders/${await id('Bad')}`, { blocked: true })); assert.deepEqual([r.link.approve, r.link.url], [true, l.url]);
  const back = await guest(l.token, 'New name'); assert.equal(ok(await call('POST', `${P}/photos`, { key: back, body: pic() })).photo.state, 'waiting');
  const r2 = ok(await as(t.o, 'PATCH', `${G}/senders/${await id('New name')}`, { blocked: true, renew: true })); assert.notEqual(r2.link.url, l.url); await no(404, call('GET', P)); const token = r2.link.url.split('/p/')[1];
  const row = (await db.find('guest_senders', { wedding_id: t.wid }))[0]; await db.tx(async (x) => { for (let i = 0; i < 1999; i++) await x.put('guest_senders', { ...row, id: `s${i}`, blocked: 0, created: now() }); });
  await guest(token, 'Real'); await later(2 * DAY, () => guest(token, 'Late')); assert.deepEqual(ok(await as(t.o, 'GET', G)).senders.map((s) => s.name).sort(), ['Bad', 'Late', 'New name'], 'names without a photo go after a day');
  const st = []; for (let i = 0; i < 401; i++) st.push((await call('POST', `/api/p/${token}/join`, { body: { name: 'x', agree: true } })).status); assert.deepEqual([st[390], st.at(-1)], [201, 429]);
});

test('where a photo was taken is removed on the server too', () => {
  const exif = seg(0xe1, Buffer.from('Exif\0\0GPS 12.97,77.59')), b64 = (b) => b.toString('base64'), bare = (b) => Buffer.from(readImage(b64(b), 1e6, 'image').base64, 'base64');
  assert.deepEqual(bare(jpeg(300, [exif, seg(0xfe, Buffer.from('a comment'))])), jpeg(300)); assert.deepEqual(bare(Buffer.concat([jpeg(300), Buffer.from('Exif\0\0GPS')])), jpeg(300)); assert.deepEqual(bare(jpeg(300, [seg(0xe2, Buffer.from('ICC_PROFILE\0x'))])), jpeg(300, [seg(0xe2, Buffer.from('ICC_PROFILE\0x'))]));
  assert.throws(() => bare(Buffer.concat([jpeg(300, [exif]).subarray(0, 36), Buffer.alloc(200)])), /could not read/);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32BE(body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body, Buffer.alloc(4)]); }, png = (...more) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', Buffer.alloc(13)), ...more, chunk('IDAT', Buffer.alloc(40)), chunk('IEND', Buffer.alloc(0))]);
  assert.deepEqual(bare(png(chunk('eXIf', Buffer.from('GPS')), chunk('iTXt', Buffer.from('XML:com')))), png());
  const riff = (type, body) => { const h = Buffer.alloc(8); h.write(type, 0, 'latin1'); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, body, Buffer.alloc(body.length % 2)]); }, webp = (flags, ...more) => { const b = Buffer.concat([riff('VP8X', Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0])), riff('VP8 ', Buffer.alloc(31)), ...more]), h = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); h.writeUInt32LE(b.length + 4, 4); return Buffer.concat([h, b]); };
  assert.deepEqual(bare(webp(0x1c, riff('EXIF', Buffer.from('GPS')))), webp(0x10));
});

test('voice notes follow the thing they are on', async () => {
  const t = await family(), S = `/api/weddings/${t.wid}/sounds`, id = randomUUID(), s = ok(await sound(t.h, t.wid, t.task, { id })).sound; assert.deepEqual([s.id, s.seconds, s.by], [id, 12, t.h.id]); ok(await sound(t.h, t.wid, t.task, { id })); assert.equal(ok(await as(t.o, 'GET', `${S}?item=${t.task}`)).sounds.length, 1, 'sent twice, kept once');
  assert.deepEqual((await sync(t.v, t.wid)).sounds, { [t.task]: [{ id, seconds: 12 }] });
  const all = await as(t.v, 'GET', `/api/sounds/${id}`); assert.deepEqual([all.h.get('content-type'), all.h.get('accept-ranges'), all.bytes.equals(WEBM)], ['audio/webm', 'bytes', true]);
  for (const [range, from, to] of [['bytes=0-1', 0, 2], ['bytes=990-', 990, 1000], ['bytes=-4', 996, 1000], ['bytes=10-9999', 10, 1000]]) { const r = await call('GET', `/api/sounds/${id}`, { token: t.o.token, headers: { range } }); assert.deepEqual([r.status, r.h.get('content-range')], [206, `bytes ${from}-${to - 1}/1000`]); assert.ok(r.bytes.equals(WEBM.subarray(from, to))); }
  assert.equal((await call('GET', `/api/sounds/${id}`, { token: t.o.token, headers: { range: 'bytes=5000-' } })).status, 416);
  await no(403, sound(t.v, t.wid, t.task)); await no(404, sound(await person(), t.wid, t.task)); await no(400, sound(t.o, t.wid, t.task, { audio: JPG() })); await no(400, sound(t.o, t.wid, t.task, { seconds: 75 })); await no(400, sound(t.o, t.wid, t.task, { seconds: 0 })); await no(413, sound(t.o, t.wid, t.task, { audio: 'A'.repeat(1.45e6) }));
  const [note, slot] = await add(t.o, t.wid, { kind: 'note', data: { title: 'N' } }, { kind: 'slot', data: { title: 'x' } }), n1 = ok(await sound(t.o, t.wid, note.id)).sound.id; await no(400, sound(t.o, t.wid, slot.id)); await no(404, as(t.v, 'GET', `/api/sounds/${n1}`)); await no(403, as(t.e, 'DELETE', `/api/sounds/${n1}`));
  // one's own list stays private, for the admin too
  const [todo] = await add(t.v, t.wid, { kind: 'todo', data: { title: 'Mine' } }), p1 = ok(await sound(t.v, t.wid, todo.id)).sound.id; await no(404, as(t.o, 'GET', `/api/sounds/${p1}`)); assert.ok(!JSON.stringify(await sync(t.o, t.wid)).includes(p1)); assert.ok((await as(t.v, 'GET', '/api/export')).text.includes(p1)); assert.ok(!(await as(t.o, 'GET', '/api/export')).text.includes(p1));
  ok(await as(t.v, 'DELETE', `/api/weddings/${t.wid}/items`, { ids: [todo.id] })); assert.deepEqual([await db.get('sounds', p1), await db.get('photo_bytes', `s:${p1}`)], [null, null]);
  ok(await as(t.o, 'DELETE', `/api/sounds/${id}`)); await no(404, as(t.o, 'GET', `/api/sounds/${id}`)); assert.equal(await db.get('photo_bytes', `s:${id}`), null);
  const [td] = await add(t.h, t.wid, { kind: 'todo', data: { title: 'Mine' } }), s2 = ok(await sound(t.h, t.wid, td.id)).sound.id, s3 = ok(await sound(t.h, t.wid, t.task)).sound.id; ok(await as(t.o, 'DELETE', `/api/weddings/${t.wid}/members/${t.h.id}`)); assert.equal(await db.get('sounds', s2), null); assert.ok(await db.get('sounds', s3), 'what they gave to the plan stays');
  const pad = Buffer.alloc(60); for (const [head, type] of [['OggS', 'ogg'], ['\0\0\0\x20ftypM4A ', 'mp4'], ['RIFF\0\0\0\0WAVE', 'wav'], ['\xff\xf1', 'aac'], ['ID3', 'mpeg'], ['\xff\xfb', 'mpeg']]) assert.equal(audioType(Buffer.concat([Buffer.from(head, 'latin1'), pad])), `audio/${type}`); assert.equal(audioType(pad), '');
});

const reply = (rsvp, body) => call('POST', `/api/rsvp/${rsvp}`, { body });
test('check-in: a QR that is useless elsewhere, phones without signal, and the latest tap wins', async () => {
  const t = await family(), C = `/api/weddings/${t.wid}/checkin`, [rao, das] = await add(t.o, t.wid, { kind: 'guest', data: { name: 'Rao family', count: 6, phone: '9845012345', invited: [t.haldi, t.main] } }, { kind: 'guest', data: { name: 'Das', count: 2, invited: [t.main] } });
  assert.equal(ok(await call('GET', `/api/rsvp/${rao.rsvp}`)).pass, null, 'no QR before they said yes'); const page = ok(await reply(rao.rsvp, { status: 'coming', coming: 5, attending: [t.main] })), { pass } = ok(await call('GET', `/api/rsvp/${rao.rsvp}`)); assert.match(pass, /^AR1\.[0-9a-f]{24}$/); assert.ok(page.title); assert.ok(!pass.includes(rao.rsvp)); await no(404, call('GET', `/api/rsvp/${pass.slice(4)}`));
  for (const p of [t.h, t.v]) { await no(403, as(p, 'GET', C)); await no(403, as(p, 'POST', C, { entries: [{ guest: rao.id, ceremony: t.main, n: 1 }] })); } await no(404, as(await person(), 'GET', C));
  await no(403, as(t.e, 'PATCH', `/api/weddings/${t.wid}/members/${t.h.id}`, { door: true })); ok(await as(t.o, 'PATCH', `/api/weddings/${t.wid}/members/${t.h.id}`, { door: true })); const hs = await sync(t.h, t.wid); assert.deepEqual(hs.can, { gifts: false, door: true }); assert.ok(!('desk' in hs.wedding)); assert.equal(hs.arrivals, undefined);
  const list = await as(t.h, 'GET', C); assert.ok(!list.text.includes('98450') && !list.text.includes(rao.rsvp)); assert.equal(`AR1.${ok(list).guests.find((g) => g.id === rao.id).pass}`, pass); assert.deepEqual(list.json.counts[t.main], { families: 0, expected: 5, arrived: 0 });
  // two phones offline: the later tap wins, whichever arrives first; the same batch twice changes nothing
  const at = Date.now() - 60_000, a = [{ pass, ceremony: t.main, n: 3, at }, { guest: das.id, ceremony: t.main, n: 2, at }], b = [{ guest: rao.id, ceremony: t.main, n: 5, at: at + 30_000 }];
  ok(await as(t.h, 'POST', C, { entries: b })); const m = ok(await as(t.e, 'POST', C, { entries: a })); assert.deepEqual(m.counts[t.main], { families: 2, expected: 5, arrived: 7 }); const { rev } = m; assert.equal(ok(await as(t.e, 'POST', C, { entries: a })).rev, rev); assert.equal(ok(await as(t.h, 'POST', C, { entries: b })).rev, rev);
  const s = await sync(t.e, t.wid); assert.deepEqual(s.arrivals, { [rao.id]: { [t.main]: 5 }, [das.id]: { [t.main]: 2 } }); const g = s.items.find((i) => i.id === rao.id).data; assert.deepEqual([g.arrived, g.arrivedAt, g.status], [5, [t.main], 'coming']);
  const odd = ok(await as(t.h, 'POST', C, { entries: [{ guest: randomUUID(), ceremony: t.main, n: 1 }, { guest: rao.id, ceremony: t.task, n: 1 }, { guest: rao.id, ceremony: t.main, n: -1 }, null, { guest: rao.id, ceremony: t.haldi, n: 4, at: Date.now() + 9e9 }] })); assert.deepEqual(odd.skipped.map((x) => x.why), ['guest', 'ceremony', 'number', 'guest']); assert.ok(odd.arrivals.find((x) => x.ceremony === t.haldi).at <= Date.now(), 'a clock that runs ahead does not win for ever');
  ok(await as(t.h, 'POST', C, { entries: [{ guest: das.id, ceremony: t.main, n: 0 }] })); assert.equal((await sync(t.o, t.wid)).arrivals[das.id], undefined);
  const t2 = await family(); assert.equal(ok(await as(t2.o, 'POST', `/api/weddings/${t2.wid}/checkin`, { entries: [{ pass, ceremony: t2.main, n: 1 }] })).skipped[0].why, 'guest', 'another wedding'); await no(400, as(t.h, 'POST', C, { entries: [] }));
  assert.equal(ok(await as(t.h, 'GET', '/api/export')).checkedIn.length, 3);
  ok(await as(t.h, 'DELETE', '/api/account', { confirm: 'DELETE' })); assert.ok(!JSON.stringify([await db.find('arrivals', { wedding_id: t.wid }), await db.get('weddings', t.wid)]).includes(t.h.id), 'no trace of them'); assert.equal((await sync(t.o, t.wid)).arrivals[rao.id][t.main], 5);
  ok(await as(t.o, 'DELETE', `/api/weddings/${t.wid}/items`, { ids: [rao.id] })); assert.ok(!(await db.find('arrivals', { wedding_id: t.wid })).some((x) => x.guest_id === rao.id));
});

test('gifts at the venue: entry without totals, and never twice', async () => {
  const t = await family(), D = `/api/weddings/${t.wid}/gift-desk`, [rao] = await add(t.o, t.wid, { kind: 'guest', data: { name: 'Rao', phone: '9845012345' } }, { kind: 'gift', data: { from: 'Secret aunt', how: 'cash', amount: 99999 } });
  for (const p of [t.h, t.v]) { await no(403, as(p, 'GET', D)); await no(403, as(p, 'POST', D, { gifts: [{ id: randomUUID(), data: { from: 'x' } }] })); } await no(404, as(await person(), 'GET', D)); ok(await as(t.e, 'GET', D));
  ok(await as(t.o, 'PATCH', `/api/weddings/${t.wid}/members/${t.h.id}`, { gifts: true })); assert.equal((await sync(t.o, t.wid)).members.find((m) => m.id === t.h.id).gifts, true);
  const one = { id: randomUUID(), data: { from: 'Rao', guest: rao.id, how: 'UPI', amount: 5001, ceremony: t.main } }, two = { id: randomUUID(), data: { from: 'Das', how: 'cash', amount: 'lots' } };
  const r = ok(await as(t.h, 'POST', D, { gifts: [one, two] })); assert.deepEqual([r.saved, r.skipped.map((x) => [x.id, x.why, Boolean(x.fields.amount)])], [[one.id], [[two.id, 'check', true]]]); for (const again of await Promise.all([1, 2].map(() => as(t.h, 'POST', D, { gifts: [one] })))) assert.deepEqual(ok(again).saved, [one.id]);
  const gifts = async () => (await sync(t.o, t.wid)).items.filter((i) => i.kind === 'gift'); assert.equal((await gifts()).length, 2);
  const desk = await as(t.h, 'GET', D); assert.deepEqual(ok(desk).mine.map((x) => x.data.amount), [5001]); assert.ok(!/Secret|99999|98450|total/.test(desk.text)); const s = JSON.stringify(await sync(t.h, t.wid)); assert.ok(!/5001|99999|"gift"|"guest"/.test(s));
  ok(await as(t.h, 'POST', D, { fix: true, gifts: [{ id: one.id, data: { from: 'Rao', amount: 1001 } }] })); const fixed = (await gifts()).find((g) => g.id === one.id).data; assert.deepEqual([fixed.amount, fixed.how, fixed.guest], [1001, 'UPI', rao.id], 'only what was sent changes');
  assert.equal(ok(await as(t.e, 'POST', D, { fix: true, gifts: [one] })).skipped[0].why, 'taken'); await no(404, as(t.e, 'DELETE', `${D}/${one.id}`)); ok(await as(t.h, 'DELETE', `${D}/${one.id}`)); ok(await as(t.h, 'DELETE', `${D}/${one.id}`)); assert.equal(ok(await as(t.h, 'POST', D, { gifts: [one] })).skipped[0].why, 'deleted', 'an old queue does not bring it back');
  await no(404, as(t.h, 'DELETE', `${D}/${rao.id}`)); assert.equal(ok(await as(t.h, 'POST', D, { gifts: [{ id: rao.id, data: { from: 'x' } }] })).skipped[0].why, 'taken');
  ok(await as(t.o, 'PATCH', `/api/weddings/${t.wid}/members/${t.e.id}`, { money: false })); await no(403, as(t.e, 'GET', D)); ok(await as(t.o, 'PATCH', `/api/weddings/${t.wid}/members/${t.h.id}`, { gifts: false })); await no(403, as(t.h, 'GET', D));
  await no(400, as(t.o, 'PATCH', `/api/weddings/${t.wid}/members/${t.h.id}`, { gifts: 'yes' }));
});

test('a lost phone keeps the desk and the door; leaving gives them back', async () => {
  const t = await family(), M = `/api/weddings/${t.wid}/members/${t.h.id}`; ok(await as(t.o, 'PATCH', M, { gifts: true, door: true, role: 'viewer' }));
  const { url } = ok(await as(t.o, 'POST', `${M}/phone`)), r = ok(await call('POST', `/api/invites/${url.split('/join/')[1]}`, { body: { name: 'helper', device: { platform: 'web' } } })); assert.deepEqual((await sync({ token: r.token }, t.wid)).can, { gifts: true, door: true }); assert.ok(!(await db.get('weddings', t.wid)).data.includes(t.h.id));
  ok(await as({ token: r.token }, 'DELETE', `/api/weddings/${t.wid}/members/${r.user.id}`)); assert.ok(!(await db.get('weddings', t.wid)).data.includes(r.user.id));
});

test('guests enter their own journey', async () => {
  const t = await family(), [rao, das] = await add(t.o, t.wid, { kind: 'guest', data: { name: 'Rao', count: 4, invited: [t.main] } }, { kind: 'guest', data: { name: 'Das' } }), R = `/api/rsvp/${rao.rsvp}/trips`;
  const [byFamily] = await add(t.o, t.wid, { kind: 'trip', data: { name: 'Rao', guest: rao.id, date: '2027-02-12', driver: 'Suresh', driverPhone: '9845011111', notes: 'Family only' } }, { kind: 'trip', data: { name: 'Someone else', date: '2027-02-12' } });
  const v = ok(await call('GET', `/api/rsvp/${rao.rsvp}`)); assert.deepEqual([v.theme, v.trips.length, v.trips[0].mine, v.trips[0].driver, v.trips[0].notes], ['rose', 1, false, 'Suresh', undefined]);
  const id = randomUUID(), trip = { id, way: 'arriving', mode: 'train', number: '12627', place: 'KSR Bengaluru', date: '2027-02-12', time: '06:40', people: 4, pickup: true, driver: 'me', status: 'reached', guest: das.id };
  const a = ok(await call('POST', R, { body: trip })).trip; assert.deepEqual([a.id, a.mine, a.name, a.driver, a.status], [id, true, 'Rao', null, 'planned']); ok(await call('POST', R, { body: trip }));
  const mine = (await sync(t.e, t.wid)).items.filter((i) => i.kind === 'trip' && i.data.guest === rao.id); assert.equal(mine.length, 2); ok(await as(t.e, 'PATCH', `/api/weddings/${t.wid}/items`, { items: [{ id, data: { driver: 'Suresh', vehicle: 'KA 01' } }] })); const b = ok(await call('POST', R, { body: { id, time: '07:10' } })).trip; assert.deepEqual([b.time, b.driver, b.number, b.name], ['07:10', 'Suresh', '12627', 'Rao']);
  assert.equal(events.filter((e) => e.type === 'trip' && e.wid === t.wid).length, 3); await no(400, call('POST', R, { body: { way: 'arriving' } })); await no(400, call('POST', R, { body: { ...trip, id: undefined, people: 'x' } })); await no(404, call('POST', R, { body: { id: byFamily.id, time: '01:00' } })); await no(404, call('POST', R, { body: { id: t.task, time: '01:00' } })); await no(404, call('POST', `/api/rsvp/${das.rsvp}/trips`, { body: { id, time: '01:00' } })); await no(404, call('DELETE', `/api/rsvp/${das.rsvp}/trips/${id}`)); await no(404, call('DELETE', `${R}/${byFamily.id}`));
  for (let i = 0; i < 5; i++) ok(await call('POST', R, { body: { ...trip, id: undefined } })); await no(400, call('POST', R, { body: { ...trip, id: undefined } })); ok(await call('DELETE', `${R}/${id}`)); assert.equal(ok(await call('GET', `/api/rsvp/${rao.rsvp}`)).trips.length, 6);
  for (const p of [t.h, t.v]) assert.ok(!(await sync(p, t.wid)).items.some((i) => i.kind === 'trip'));
});

test('language: kept with the person and given to every mail', async () => {
  const a = await person('Asha', { language: 'kn' }), b = await person('B', { language: 'xx' }), prefs = async (p) => ok(await as(p, 'GET', '/api/me')).prefs; assert.equal((await prefs(a)).language, 'kn'); assert.deepEqual(await prefs(b), {});
  await no(400, as(b, 'PATCH', '/api/account', { prefs: { language: 'fr' } })); ok(await as(b, 'PATCH', '/api/account', { prefs: { language: 'ta', other: 1 } })); assert.deepEqual(await prefs(b), { language: 'ta', other: 1 }); ok(await as(b, 'PATCH', '/api/account', { prefs: { language: null } })); assert.deepEqual(await prefs(b), { other: 1 });
  const mailed = async (to) => { for (let i = 0; i < 200; i++) { const m = sent.findLast((x) => x.to === to); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } assert.fail('no mail'); };
  ok(await as(a, 'POST', '/api/email', { email: a.email })); assert.equal((await mailed(a.email)).data.language, 'kn');
  ok(await call('POST', '/api/email', { token: b.token, headers: { 'accept-language': 'fr-FR,hi-IN;q=0.9' }, body: { email: b.email } })); assert.equal((await mailed(b.email)).data.language, OPEN.includes('hi') ? 'hi' : 'en', 'the phone’s language when none was chosen, once it is open to everyone');
});

test('deleting a wedding or a ceremony leaves nothing behind, and the browser may use the camera', async () => {
  const t = await family(), l = await link(t), key = await guest(l.token), p = pic(), [rao] = await add(t.o, t.wid, { kind: 'guest', data: { name: 'Rao' } }); ok(await call('POST', `/api/p/${l.token}/photos`, { key, body: p })); const s = ok(await sound(t.e, t.wid, t.task)).sound.id; ok(await as(t.e, 'POST', `/api/weddings/${t.wid}/checkin`, { entries: [{ guest: rao.id, ceremony: t.main, n: 1 }] }));
  const out = ok(await as(t.o, 'GET', '/api/export')).weddings[0]; assert.deepEqual([out.guestPhotos.length, out.guestPhotos[0].from, 'desk' in out.wedding], [1, 'Meera', false]); assert.deepEqual(ok(await as(t.v, 'GET', '/api/export')).weddings[0].guestPhotos, []);
  ok(await as(t.o, 'DELETE', `/api/weddings/${t.wid}/items`, { ids: [t.haldi, t.main] })); await no(404, call('GET', `/api/p/${l.token}`)); assert.equal((await db.find('arrivals', { wedding_id: t.wid })).length, 0); assert.equal(ok(await as(t.o, 'GET', `/api/weddings/${t.wid}/guest-photos`)).photos.length, 1);
  ok(await as(t.o, 'DELETE', '/api/account', { confirm: 'DELETE' })); for (const table of ['guest_links', 'guest_senders', 'guest_photos', 'sounds', 'arrivals', 'items']) assert.deepEqual(await db.find(table, { wedding_id: t.wid }), [], table); for (const k of [`g:${p.id}`, `g:${p.id}:t`, `s:${s}`]) assert.equal(await db.get('photo_bytes', k), null);
  const home = await call('GET', '/'); assert.match(home.h.get('permissions-policy'), /camera=\(self\)/); assert.match(home.h.get('content-security-policy'), /media-src 'self' data: blob:/); const pre = await call('OPTIONS', `/api/p/${l.token}`, { headers: { origin: 'capacitor://localhost' } }); assert.match(pre.h.get('access-control-allow-headers'), /X-Guest-Key/);
});

test('anyone in a plan can report what others added, and only what they may see', async () => {
  const t = await family(), W = `/api/weddings/${t.wid}`, send = (who, kind, id, reason = 'rude') => as(who, 'POST', `${W}/reports`, { kind, id, reason });
  const rows = () => db.find('ai_reports', { wedding_id: t.wid });
  const said = ok(await as(t.e, 'POST', `${W}/comments`, { item: t.task, text: 'A rude thing' })).comment, voice = ok(await sound(t.e, t.wid, t.task)).sound;
  const photo = ok(await as(t.e, 'POST', `${W}/photos`, { item: t.task, image: JPG(2000), thumb: JPG(300) })).photo;
  sent = [];
  for (const [kind, id] of [['comment', said.id], ['photo', photo.id], ['sound', voice.id], ['person', t.e.id]]) { ok(await send(t.o, kind, id)); ok(await send(t.v, kind, id, 'unsafe')); }
  const all = await rows(); assert.equal(all.length, 8);
  const one = all.find((r) => r.kind === 'comment' && r.user_id === t.o.id); assert.deepEqual([one.reason, one.body], ['rude', `comment ${said.id}\nby ${t.e.id}\nA rude thing`]);
  // The reports of a person are in their copy of their details, and nobody else in the plan is told.
  assert.equal(JSON.parse((await as(t.v, 'GET', '/api/export')).text).reports.length, 4); assert.ok(!JSON.stringify(await sync(t.e, t.wid)).includes('unsafe'));
  // Guest photos: the family sees all of them, the others only those that are shown.
  const l = await link(t), key = await guest(l.token), g = pic(); ok(await call('POST', `/api/p/${l.token}/photos`, { key, body: g }));
  ok(await send(t.o, 'guestphoto', g.id)); await no(404, send(t.v, 'guestphoto', g.id));
  ok(await as(t.o, 'PATCH', `${W}/guest-photos`, { ids: [g.id], state: 'shown' })); ok(await send(t.v, 'guestphoto', g.id));
  // Not one's own, not from another plan, not without a proper reason.
  await no(400, send(t.e, 'comment', said.id)); await no(400, send(t.e, 'person', t.e.id)); await no(400, send(t.o, 'comment', said.id, 'bad')); await no(400, send(t.o, 'constructor', said.id)); await no(400, send(t.o, ['photo'], photo.id));
  const x = await family(); await no(404, send(x.o, 'comment', said.id)); await no(404, as(x.o, 'POST', `/api/weddings/${x.wid}/reports`, { kind: 'comment', id: said.id, reason: 'rude' })); await no(404, as(x.o, 'POST', `/api/weddings/${x.wid}/reports`, { kind: 'person', id: t.e.id, reason: 'rude' }));
  await no(404, send(t.o, 'photo', randomUUID())); await no(404, send(t.o, 'person', 'x'));
  const mails = sent.filter((m) => m.kind === 'report'); assert.equal(mails.length, 10); assert.ok(mails.every((m) => m.to === 'support@x.example')); assert.ok(!JSON.stringify(mails).includes('A rude thing') && !JSON.stringify(mails).includes(t.e.id));
});
