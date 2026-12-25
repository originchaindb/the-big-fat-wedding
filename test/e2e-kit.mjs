// What every browser part shares: the real app in this process with a stand-in database, a pretend post office and a pretend AI model.
// No hosted service is touched and .env is never read.
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { startLocal } from './stand-in.js';
import { createDb } from '../server/db.js';
import { createApp } from '../server/index.js';
import { createAI } from '../server/ai.js';
import { visible } from '../server/photos.js';
import { buildPlan, personalList } from '../public/js/plan.js';

// Playwright is not a dependency, so that starting the app stays quick: npm install --no-save playwright && npx playwright install chromium
export const { chromium } = await (async () => { try { return createRequire(import.meta.url)(process.env.PLAYWRIGHT ? resolve(process.env.PLAYWRIGHT) : 'playwright'); } catch { console.error('First run: npm install --no-save playwright && npx playwright install chromium'); process.exit(2); } })();

export const mails = [];
const mail = { ready: true, async send(kind, to, data) { mails.push({ kind, to, data }); } };
export const until = async (fn, why = 'something') => { for (let i = 0; i < 400; i++) { const x = await fn(); if (x) return x; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`waited too long for ${why}`); };
export const mailTo = (to, kind) => until(() => mails.findLast((m) => m.to === to && (!kind || m.kind === kind)), `the ${kind || ''} email`);

// The pretend model: to a question it first asks for a tool, then answers from what the tool gave. To "write" it gives a draft with slots.
export const asked = [];
const reply = (content, stop_reason) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content, stop_reason, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 90, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } });
async function model(url, init) {
  const body = JSON.parse(init.body), json = (v) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } }), say = (v) => json(reply([{ type: 'text', text: JSON.stringify(v) }], 'end_turn'));
  asked.push(body);
  if (!body.tools?.length) return say({ text: 'Please join us for the wedding of {couple} on {date}.' });
  const last = body.messages.at(-1).content, results = Array.isArray(last) ? last.filter((b) => b.type === 'tool_result').map((b) => JSON.parse(b.content)) : [];
  if (!results.length) return json(reply([{ type: 'tool_use', id: 't0', name: 'find_items', input: { kind: 'vendor', text: '', filters: { status: '', side: '', ceremony: '', person: '', when: '' } } }], 'tool_use'));
  const hit = results[0].records?.[0];
  return say(hit ? { found: true, about: 'plan', answer: `Your vendor is ${hit.name}.`, sources: [hit.id] } : { found: false, about: 'plan', answer: '', sources: [] });
}

const local = await startLocal();
export const db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN });
await db.init();
const client = new Anthropic({ apiKey: 'test-only', fetch: model, maxRetries: 0, baseURL: 'http://model.invalid' });
// Many people start from one address here, so the limits by address are lifted. Everything else is as in production.
const limits = Object.fromEntries(['start', 'move', 'link', 'email', 'mailFrom', 'token'].map((k) => [k, [1e6, 1000]]));
const app = createApp({ db, buildPlan, personalList, env: {}, mail, limits, ai: createAI({ db, env: {}, visible, client }) });
await new Promise((ok) => app.listen(0, 'localhost', ok));
export const base = `http://localhost:${app.address().port}`;
export const browser = await chromium.launch();
export async function stop() { await browser.close(); app.closeAllConnections(); app.close(); await local.close(); }

export const is = (ok, why) => { if (!ok) throw new Error(why); };
export const same = (a, b, why) => is(JSON.stringify(a) === JSON.stringify(b), `${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
export const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + n * 864e5);

// ---------- one person with their own browser ----------
export async function person(t, name, { token, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'en-IN', timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...opts });
  if (token) await ctx.addCookies([{ name: 'sid', value: token, url: base }]);
  const p = await ctx.newPage(), problem = (s) => { if (!t.expect.some((x) => s.includes(x))) t.problems.push(`${name} at ${new URL(p.url()).pathname}: ${s}`); };
  p.setDefaultTimeout(20000 * (Number(process.env.SLOW) || 1));   // SLOW=4 waits longer on a busy computer; it checks the same things
  p.on('pageerror', (e) => problem(e.stack?.split('\n').slice(0, 3).join(' ') || e.message));
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/Failed to load resource|Service Worker registration blocked/.test(m.text())) problem(m.text().slice(0, 300)); });
  p.on('response', (r) => { if (r.status() >= 400) problem(`${r.status()} ${new URL(r.url()).pathname}`); });
  p.context().on('page', (w) => { if (w !== p) { (p.opened ||= []).push(w.url()); w.on('framenavigated', () => p.opened.push(w.url())); } });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => { (p.outside ||= []).push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: 'outside' }); });
  p.open = async (path) => { await p.goto(base + path, { waitUntil: 'domcontentloaded' }); await p.ready(); };
  p.ready = async () => { await p.locator('#page h1').first().waitFor(); await p.waitForFunction(() => !document.querySelector('#page .skel')); };
  p.act = (a, id) => p.locator(`#page [data-act="${a}"]${id ? `[data-id="${id}"]` : ''}`).first();
  p.sheet = () => p.locator('dialog.sheet[open]').last();
  p.shut = () => p.waitForFunction(() => !document.querySelector('dialog.sheet[open]'));
  p.toast = (text) => p.locator('.toast', { hasText: text }).first().waitFor();
  p.sees = (text) => p.locator('#page', { hasText: text }).waitFor();
  p.fill1 = async (values, where = p.sheet()) => {
    for (const [k, v] of Object.entries(values)) {
      const all = where.locator(`[name="${k}"]`), f = all.first(), type = await f.evaluate((e) => { const d = e.closest('details'); if (d) d.open = true; return e.type; });
      if (type === 'radio') await where.locator(`[name="${k}"][value="${v}"]`).evaluate((e) => e.click());
      else if (type === 'checkbox') for (const x of [v].flat()) await (x === true ? f : where.locator(`[name="${k}"][value="${x}"]`)).evaluate((e) => { if (!e.checked) e.click(); });
      else if (type === 'select-one') await f.selectOption(String(v)); else await f.fill(String(v));
    }
  };
  p.save = async () => { await p.sheet().locator('.sheet-foot [type=submit]').last().click(); await p.shut(); };
  p.api = (method, path, body) => p.evaluate(async ([m, u, b]) => { const r = await fetch(`/api${u}`, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => null) }; }, [method, path, body]);
  p.wid = () => p.evaluate(async () => (await import('/js/core.js')).S.wid);
  p.items = async (kind, test = () => true) => { const r = await p.api('GET', `/weddings/${await p.wid()}/sync?since=0`); return r.json.items.filter((i) => i.kind === kind && test(i.data)); };
  p.saved = (kind, test) => until(async () => (await p.items(kind, test))[0], `${kind} in the database`);
  p.done = () => ctx.close();
  return p;
}

// ---------- the same through the API, for a part that needs a full plan and is not about making it ----------
export async function call(token, method, path, body) {
  const r = await fetch(`${base}/api${path}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }), json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json)}`);
  return json;
}
let n = 0;
export const newPerson = async (name) => { const { user, token } = await call(null, 'POST', '/start', { name, contact: `${name.toLowerCase().replace(/\W/g, '')}${++n}@example.com`, device: { name: 'Test phone', platform: 'web' } }); return { ...user, token }; };
export async function plan(owner, more = {}) {
  const { id } = await call(owner.token, 'POST', '/weddings', { bride: 'Meera', groom: 'Arjun', side: 'both', date: day(53), city: 'Mysuru', state: 'Karnataka', traditionId: 'karnataka-kannada-brahmin', budget: 2500000, ceremonies: [], relation: 'Bride', ...more });
  const items = (await call(owner.token, 'GET', `/weddings/${id}/sync?since=0`)).items;
  return { id, items, main: items.find((i) => i.data.key === 'wedding') };
}
export const put = async (who, wid, rows) => (await call(who.token, 'POST', `/weddings/${wid}/items`, { items: rows.map(([kind, data]) => ({ id: randomUUID(), kind, data })) })).items;
export async function joinAs(owner, wid, name, role, more = {}) {
  const { url } = await call(owner.token, 'POST', `/weddings/${wid}/invites`, { name, role, side: 'both', relation: 'Relative', ...more });
  const { user, token } = await call(null, 'POST', `/invites/${url.split('/join/')[1]}`, { name, device: { name: 'Test phone', platform: 'web' } });
  return { ...user, token };
}
// A real picture, made by the browser itself.
const pics = {};
export async function picture(width = 900) {
  if (pics[width]) return pics[width];
  const p = await browser.newPage({ viewport: { width, height: Math.round(width * 0.75) } });
  await p.setContent('<body style="margin:0;height:100vh;background:repeating-linear-gradient(104deg,#0000 0 60px,#fff3 90px,#0002 130px,#0000 170px),radial-gradient(circle at 70% 20%,#e9c98f,#b4703f 45%,#5d2430)">');
  pics[width] = await p.screenshot({ type: 'jpeg', quality: 80 }); await p.close();
  return pics[width];
}
export const file = async (name = 'photo.jpg') => ({ name, mimeType: 'image/jpeg', buffer: await picture() });

// One second of a soft tone, as a WAV file.
function hum(rate = 8000) {
  const b = Buffer.alloc(44 + rate * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + rate * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++) b.writeInt16LE(Math.round(6000 * Math.sin(i * 0.35)), 44 + i * 2);
  return b;
}
// Every kind of thing, so that no page is empty. Gives the ids.
export async function fullPlan(owner) {
  const w = await plan(owner), c = w.items.filter((i) => i.kind === 'ceremony'), tasks = w.items.filter((i) => i.kind === 'task'), m = w.main.id, uid = owner.id;
  const appa = await joinAs(owner, w.id, 'Ramesh Rao', 'editor', { relation: 'Father', side: 'bride' }), kiran = await joinAs(owner, w.id, 'Kiran', 'helper', { relation: 'Brother' }), ajji = await joinAs(owner, w.id, 'Ajji', 'viewer');
  await call(owner.token, 'POST', `/weddings/${w.id}/invites`, { name: 'Divya', role: 'helper', relation: 'Friend', side: 'bride', phone: '9845012346' });
  const [cater, photo, priest, saree, sherwani, haar, bags, , , , note, card] = await put(owner, w.id, [
    ['vendor', { name: 'Lakshmi Caterers', category: 'Catering', phone: '9845055501', contact: 'Suresh', status: 'booked', ceremonies: [m], arrive: '06:00', cost: 400000, includes: 'Breakfast and lunch on banana leaf' }],
    ['vendor', { name: 'Pixel Stories', category: 'Photography', phone: '9845055502', status: 'looking', cost: 150000 }],
    ['booking', { name: 'Narasimha Bhat', role: 'Purohit', phone: '9845055503', status: 'booked', ceremonies: [m], date: day(53), time: '09:00', cost: 21000 }],
    ['outfit', { name: 'Wedding saree', colour: 'red', ceremony: m, forWhom: 'Meera', side: 'bride', status: 'fitting', fittingDate: day(1), fittingTime: '11:00', shop: 'Commercial Street', cost: 65000 }],
    ['outfit', { name: 'Sherwani', colour: 'gold', forWhom: 'Arjun', side: 'groom', status: 'ordered', cost: 42000 }],
    ['jewel', { name: 'Gold haara', side: 'bride' }], ['item', { name: 'Return gift bags', category: 'Return gifts', cost: 18000 }],
    ['dish', { name: 'Bisi bele bath', ceremony: m, course: 'Mains' }], ['dish', { name: 'Obbattu', ceremony: m, course: 'Sweets' }],
    ['gift', { from: 'Shah family', what: 'Silver lamp', side: 'bride' }], ['note', { title: 'Songs for the sangeet', body: 'Ask Kiran for the list', pinned: true }], ['card', { title: 'Our card' }],
    ['slot', { title: 'Family arrives', time: '07:30', ceremony: m }], ['slot', { title: 'Dhare', time: '10:20', ceremony: m }], ['slot', { title: 'Lunch', time: '12:30', ceremony: m }], ['todo', { title: 'Book my mehendi trial', due: day(0) }], ['expense', { name: 'Hall cleaning', cost: 5000 }],
  ]);
  const guests = await put(owner, w.id, [['Lakshmi aunty', 5, 'coming', 'WhatsApp'], ['Shah family', 3, 'waiting', 'not yet'], ['Dr Iyer', 2, 'not coming', 'phone'], ['Fernandes family', 4, 'coming', 'card by hand']].map(([name, count, status, how], i) => ['guest', { name, count, status, how, phone: `984505551${i}`, email: `guest${i}@example.com`, side: i % 2 ? 'groom' : 'bride', invited: [m], ...(status === 'coming' && { coming: count, nonveg: 1 }) }]));
  const pays = await put(owner, w.id, [['payment', { for: cater.id, label: 'Advance', amount: 100000, state: 'paid', date: day(-10), how: 'UPI' }], ['payment', { for: cater.id, label: 'Second', amount: 150000, state: 'due', date: day(4) }], ['payment', { for: saree.id, label: 'Advance', amount: 20000, state: 'due', date: day(-2) }]]);
  await call(owner.token, 'PATCH', `/weddings/${w.id}/items`, { items: [{ id: m, data: { venue: 'Sri Lakshmi Kalyana Mantapa', time: '09:00', dress: 'Silk sarees and white panche' } }, ...tasks.slice(0, 14).map((t, i) => ({ id: t.id, data: { done: i < 5, assignee: [uid, appa.id, kiran.id][i % 3], ...(i === 8 && { due: day(-1) }), ...(i === 9 && { due: day(0) }) } }))] });
  const [image, thumb] = [(await picture()).toString('base64'), (await picture(320)).toString('base64')];
  for (const item of [tasks[0].id, tasks[1].id, saree.id, note.id]) await call(owner.token, 'POST', `/weddings/${w.id}/photos`, { item, image, thumb });
  // The later features: prices, journeys, songs, the tree, who to call, guest photos, a voice note, a guest at the door.
  const day3 = await put(owner, w.id, [
    ['quote', { vendor: cater.id, job: 'Catering', amount: 800, per: 'one plate', count: 500, includes: 'Breakfast\nLunch', advance: 100000, rating: 4 }], ['quote', { vendor: photo.id, job: 'Photography', amount: 150000, includes: 'Two people\nAlbum' }],
    ['trip', { guest: guests[0].id, name: 'Lakshmi aunty', way: 'arriving', mode: 'train', number: '12627', place: 'Mysuru Junction', date: day(52), time: '07:40', people: 5, pickup: true }], ['trip', { name: 'Fernandes family', way: 'leaving', mode: 'flight', number: '6E 512', place: 'Bengaluru Airport', date: day(55), time: '18:20', people: 4, driver: 'Manju', driverPhone: '9845055510', vehicle: 'White Innova' }],
    ['performance', { title: 'Cousins dance', performers: 'Divya and Kiran', song: 'A medley', minutes: 5, order: 0, practiceDate: day(6), practiceTime: '18:00' }], ['performance', { title: 'Parents song', performers: 'Amma and Appa', minutes: 4, order: 1, ready: true }],
    ['contact', { name: 'Dr Kamath', role: 'Doctor', phone: '9845077701', notes: 'Day and night' }], ['contact', { name: 'Manju', role: 'Driver', phone: '9845055510' }], ['jewel', { name: 'Temple necklace', rented: true, status: 'collected', jeweller: 'Sri Ganesh', side: 'bride' }],
  ]);
  const amma = randomUUID(), father = randomUUID(), her = randomUUID();
  await call(owner.token, 'POST', `/weddings/${w.id}/items`, { items: [[her, { name: 'Meera', side: 'bride', relation: 'Bride', parents: [amma, father] }], [amma, { name: 'Savitri Rao', side: 'bride', relation: 'Mother', partner: father }], [father, { name: 'Ramesh Rao', side: 'bride', relation: 'Father', partner: amma }]].map(([id, data]) => ({ id, kind: 'relative', data })) });
  const { url } = await call(owner.token, 'POST', `/weddings/${w.id}/guest-photos/links`, {}), album = new URL(url).pathname, { key } = await call(null, 'POST', `${album}/join`, { name: 'Farah', agree: true }), snaps = [randomUUID(), randomUUID()];
  for (const id of snaps) { const r = await fetch(`${base}/api${album}/photos`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-guest-key': key }, body: JSON.stringify({ id, image, thumb }) }); is(r.ok, `a guest photo: ${r.status}`); }
  await call(owner.token, 'PATCH', `/weddings/${w.id}/guest-photos`, { ids: [snaps[0]], state: 'shown' });
  await call(owner.token, 'POST', `/weddings/${w.id}/sounds`, { item: tasks[6].id, audio: hum().toString('base64'), seconds: 1 });
  await call(owner.token, 'POST', `/weddings/${w.id}/checkin`, { entries: [{ guest: guests[3].id, ceremony: m, n: 4, at: Date.now() }] });
  return { ...w, m, album, snaps, appa, kiran, ajji, uid, ids: { task: tasks[6].id, done: tasks[0].id, guest: guests[0].id, vendor: cater.id, looking: photo.id, booking: priest.id, outfit: saree.id, jewel: haar.id, item: bags.id, note: note.id, card: card.id, trip: day3[2].id, song: day3[4].id, relative: amma, payment: pays[1].id, ceremony: m, first: c[0].id }, rsvp: guests[1].rsvp };
}
export const pickFile = async (p, tap) => { const [chooser] = await Promise.all([p.waitForEvent('filechooser'), tap()]); await chooser.setFiles(await file()); };
