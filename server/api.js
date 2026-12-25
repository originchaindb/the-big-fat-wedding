import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { KINDS, LIMITS, clean } from '../public/js/schema.js';
import { deviceCookie, deviceRow, fail, isFull, isMoney, newToken, readContact, readDevice, readEmail, readPhone, readSession, seesMoney, sha } from './auth.js';
import { createGuestPhotos, guestPhotoRows } from './guestphotos.js';
import { OPEN } from '../public/js/i18n.js';
import { speakerOf } from './i18n.js';
import { createMoves } from './moves.js';
import { REMIND_FROM, REMIND_LAST, at, dayOf } from './notify.js';
import { createPhotos, photoRows, readImage, seesKind, soundRows, visible } from './photos.js';

export { visible };

// What the app can ask (all JSON; errors are { error, fields? }). `user` = { id, name, email, emailOk, phone, recovery }.
//   POST /api/start { name, contact, device: { name, platform: ios|android|web } } → { user, token }      POST /api/logout
//   GET /api/me → { user, device, prefs, weddings: [{ id, title, role }], features: { mail, ai, … } }
//   PATCH /api/account { name?, phone?, prefs? }    DELETE /api/account { confirm: 'DELETE' }    GET /api/export (a file)
//   POST /api/email { email } → { ticket | null, emailOk }, then POST /api/email/confirm { ticket, code }
//   GET /api/devices, DELETE /api/devices/:id
//   Moving, old phone: POST /api/moves → { code, url, expires }; GET /api/moves → { moves: [{ id, kind, state: open|asked|done, device, ready }] };
//     POST /api/moves/:id { approve, keepBoth? }.   POST /api/recovery → { code }
//   Moving, new phone: POST /api/move/code { code, device } → { ticket }; POST /api/move/email { email, device, keepBoth? } → { ticket };
//     POST /api/move/email/check { ticket, code }; POST /api/move/choose { ticket, user, keepBoth? }; POST /api/move/recovery { code, device, keepBoth? };
//     POST /api/move/check { ticket }: ask every 3 seconds. These last four answer { state: waiting|choose|refused|done, ready?, accounts?, user?, token? }.
//   POST /api/weddings { …, relation? }, PATCH, DELETE /api/weddings/:id (also theme, ai), GET …/sync?since= (see there)
//   POST …/reports { kind: comment|photo|sound|guestphoto|person, id, reason: rude|private|unsafe|other } keeps a report for whoever runs the app
//   POST, PATCH, DELETE …/items    GET …/comments?item=, POST …/comments { item, text }, DELETE …/comments/:id
//   POST …/photos { item, image, thumb } → { photo: { id } }, GET …/photos?item=, GET /api/photos/:id[?thumb=1], DELETE /api/photos/:id
//   GET …/invites, POST …/invites { name, relation, side, role, email?, phone?, send?: 'email' } or { group: true, role } → { id, url, … },
//     POST …/invites/:id/resend { send? }, DELETE …/invites/:id    GET /api/invites/:token, POST /api/invites/:token { name?, contact?, keepEmail?, relation?, side?, device }
//   PATCH …/members/:user { role?, money?, relation?, side? }, DELETE …/members/:user, POST …/members/:user/phone → { url }
//   Voice notes, guest photos, check-in, gifts at the venue, journeys from the reply page: see guestphotos.js, photos.js and the routes below.
//   POST …/send { card, guests: [ids], image? } → { sent, skipped: [{ id, why }], left }    GET, POST /api/rsvp/:token
//
// Routes everywhere in server/ are [method, path, options, handler(c, ...pathParts)].
//   options: user: true (must be signed in), limit: a rule of auth.js counted by address, max: body bytes (64 KB),
//            wedding: 'view' | 'edit' | 'own' (the first path part is a wedding id; c.wedding and c.member are then checked and set).
//   c: user, device, body, query, origin, wedding (row; its data is a JSON string), member (row for visible()),
//      guestKey (header X-Guest-Key, see guestphotos.js), ip, access(wid, need) → { wedding, member }, take(rule, who, max?, ms?) counts a limit and answers 429.
//   handlers give { status?, body } as JSON, or { raw: Buffer, type, headers?, ranges? }. HttpError (auth.js) is an answer for a person.
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const DAY = 864e5, MAX_WEDDINGS = 20, MAX_MEMBERS = 100, MAX_INVITES = 200, BIG = 2 * 1024 * 1024, MAX_TODOS = 500, MAILS_A_DAY = 200, MAILS_FIRST_DAY = 50, NEW_SHARE = 0.25, NEW_DAYS = 3, MAILS_PER_DOMAIN = 200, KEEP_INVITES = 3 * DAY, KEEP_COUNTS = 3 * DAY, MAX_LEFT = 500;
export const RELATIONS = ['Bride', 'Groom', 'Mother', 'Father', 'Brother', 'Sister', 'Friend', 'Relative', 'Planner', 'Other'];
export const LANGUAGES = ['en', 'hi', 'kn', 'ta', 'te', 'ml', 'mr', 'gu', 'bn', 'pa'];
const MAX_TRIPS = 6, DESK_BATCH = 200, TRIP_FIELDS = ['way', 'mode', 'number', 'place', 'date', 'time', 'people', 'pickup', 'name', 'notes'];
// The QR a guest shows at the door. Made from their link, but it cannot open or change the reply.
const passOf = (row) => sha(`pass:${row.rsvp}`).slice(0, 24);
const ROLES = ['editor', 'helper', 'viewer'], SIDES = ['both', 'bride', 'groom'];
const noPlan = () => fail(404, 'We could not find that plan.');
const NOT_FOUND = 'We could not find that.', LOOK_ONLY = 'You can look at this plan, but not change it.', NO_MONEY = 'Only people who may see costs can change them.';
export const languageOf = (c) => { const own = c.user && JSON.parse(c.user.prefs || '{}').language; return LANGUAGES.includes(own) ? own : (c.languages || []).find((x) => OPEN.includes(x)) || 'en'; };
const CARD_LANGUAGES = { English: 'en', Hindi: 'hi', Kannada: 'kn', Tamil: 'ta', Telugu: 'te', Malayalam: 'ml', Marathi: 'mr', Gujarati: 'gu', Bengali: 'bn', Punjabi: 'pa' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const title = (w) => `${w.bride} & ${w.groom}`;
const todayIn = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
const parse = (row) => JSON.parse(row.data);
const pub = (u) => ({ id: u.id, name: u.name, email: u.email || null, emailOk: Boolean(Number(u.email_ok)), phone: u.phone || null, recovery: Boolean(u.recovery) });
const RANK = { viewer: 0, helper: 1, editor: 2, owner: 3 };
const lower = (a, b) => (RANK[a] <= RANK[b] ? a : b), higher = (a, b) => (RANK[a] >= RANK[b] ? a : b);
// Mail from us must never carry someone's own link: it would be a gift to people who send spam.
// Endings that are no words and no names. The others count only when the whole address is in small letters and long enough,
// so that "P.De Souza", "Rao.In" and "Please come.Today" stay fine.
const SURE = 'com|net|org|info|biz|xyz|app|link|site|online|shop|store|click|website|icu|buzz|zip|mov|promo|casino|mobi|tk|ml|cf|gq|pw|ws|ru|cn|studio|dev';
const SMALL = 'in|co|io|me|us|uk|eu|es|fr|it|pl|ua|ir|vn|pk|br|gl|ly|gd|gg|cc|tv|sh|su|top|live|club|vip|win|page|web|blog|space|tech|design|digital|cloud|agency|bet|cam|bio|host|press|pro|example';
const CLEAR = new RegExp(`https?:|www\\.|[a-z0-9-]{2,}\\.[a-z]{2,}/|[\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d-]+\\.(${SURE})(?![\\p{L}\\p{M}\\d])`, 'iu');
const MAYBE = new RegExp(`(?<![\\p{L}\\p{M}\\d.])([a-z0-9][a-z0-9-]{2,}\\.(${SMALL})|[A-Z0-9][A-Z0-9-]{2,}\\.(${SMALL.toUpperCase()}))(?![\\p{L}\\p{M}\\d])`, 'u');
const hasLink = (...texts) => texts.some((s) => { const x = String(s || '').normalize('NFKC').replace(/[\u3002\uFF61\u2024]/g, '.').replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, ''); return CLEAR.test(x) || MAYBE.test(x); });
// Mail services of millions of people. Any other domain can be one person with a thousand addresses.
const BIG_MAIL = /^(gmail\.com|(yahoo|ymail|outlook|hotmail|live|msn|rediffmail|icloud|me|aol|zoho|zohomail|proton|protonmail)\.(com|co\.in|in|me))$/;
const moneyByDefault = (role) => (role === 'owner' || role === 'editor' ? 1 : 0);

export function createApi({ db, buildPlan, personalList, publicDir, mail, notify, ai, limiter, now, appUrl, secure, mailsADay = 2000, support = '', site = {} }) {
  // One app process, so an in-memory queue per key is enough to keep writes in order.
  const reader = new AsyncLocalStorage();  // the language of the person who is asking
  const queues = new Map(), counts = new Map();  // counts: live items per wedding
  function lock(key, fn) {
    const run = (queues.get(key) || Promise.resolve()).then(fn);
    const tail = run.catch(() => {}).then(() => { if (queues.get(key) === tail) queues.delete(key); });
    queues.set(key, tail);
    return run;
  }
  const tell = { emit(e) { try { Promise.resolve(notify.emit(e)).catch((x) => console.error('notify failed:', x?.message)); } catch (x) { console.error('notify failed:', x?.message); } } };

  // ---------- email ----------
  const blockIds = (email, wid) => [sha(email), ...(wid ? [sha(`${wid}:${email}`)] : [])];
  const mayMail = async (email, wid) => !(await Promise.all(blockIds(email, wid).map((id) => db.get('mail_blocks', id)))).some(Boolean);
  const mailer = {
    get ready() { return Boolean(mail.ready); },
    // Not awaited: the answer comes as quickly for any address. data may be a function that gives null for "do not send".
    later(kind, to, data, wid) {
      if (!mail.ready) return;
      const language = reader.getStore() || 'en';
      (async () => { const d = typeof data === 'function' ? await data() : data; if (d && await mayMail(to, wid)) await mail.send(kind, to, { language, ...d }); })()
        .catch((e) => console.error(`${kind} mail failed:`, e?.code || e?.name));  // the message can hold an address
    },
  };
  async function titlesOf(uid) {
    const mine = await db.find('members', { user_id: uid }), rows = await Promise.all(mine.map((m) => db.get('weddings', m.wedding_id)));
    return rows.filter(Boolean).map((w) => title(parse(w)));
  }
  const signedIn = (c, user, token, more = {}, status = 200) => { c.setCookie(deviceCookie(token, secure)); return { status, body: { ...more, user: pub(user), token } }; };

  // ---------- reading and checking input ----------
  const check = (f, words = 'Please check the details below.') => { if (Object.keys(f).length) fail(400, words, f); };
  // A new person: name, one contact, and their phone.
  function newPerson(b, needContact, given = {}) {
    const f = {}, name = typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim() : '', contact = readContact(b.contact);
    if (!name || name.length > 80) f.name = 'Please enter your name';
    if (!contact) f.contact = 'Please check the email or phone number';
    else if (needContact && !contact.email && !contact.phone) f.contact = 'Please enter an email or a phone number';
    check(f);
    const email = contact.email || (b.keepEmail === false ? '' : given.email) || '', token = newToken(), id = randomUUID();
    const user = { id, name, email, email_ok: 0, phone: contact.phone || given.phone || '', recovery: '', prefs: LANGUAGES.includes(b.language) ? JSON.stringify({ language: b.language }) : '{}', created: now() };
    return { user, token, device: deviceRow(sha(token), id, readDevice(b.device), now()) };
  }

  async function tradition(id) {
    if (!id) return null;
    try { return JSON.parse(await readFile(join(publicDir, 'data/t', `${id}.json`), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  async function weddingInput(b, partial) {
    const out = {}, f = {};
    const each = (k, fn, d = null) => { if (k in b) out[k] = fn(b[k] === undefined || b[k] === '' ? null : b[k], k); else if (!partial) out[k] = fn(d, k); };
    const text = (max, need) => (v, k) => {
      if (v === null && !need) return null;
      if (typeof v !== 'string' || (need && !v.trim())) { f[k] = need ? 'Please enter a name' : 'Must be text'; return null; }
      if (v.trim().length > max) f[k] = `Keep it under ${max} characters`;
      return v.trim();
    };
    each('bride', text(80, true)); each('groom', text(80, true));
    each('side', (v, k) => { if (!['both', 'bride', 'groom'].includes(v)) f[k] = 'Pick one of the choices'; return v; }, 'both');
    each('date', (v, k) => { if (v !== null && (typeof v !== 'string' || clean('task', { due: v }, true).errors.due)) f[k] = 'Enter a valid date'; return v; });
    each('city', text(100)); each('state', text(100));
    for (const k of ['traditionId', 'secondTraditionId']) {
      each(k, (v) => { if (v !== null && (typeof v !== 'string' || !/^[a-z0-9-]{1,80}$/.test(v))) f[k] = 'Pick one from the list'; return v; });
      if (out[k] && !f[k] && !(await tradition(out[k]))) f[k] = 'Pick one from the list';
    }
    each('budget', (v, k) => {
      if (v === null) return null;
      const n = typeof v === 'object' ? NaN : Number(v);
      if (!(n >= 0 && n <= 1e10)) f[k] = 'Enter a valid number';
      return n;
    });
    each('theme', (v, k) => { if (v !== null && (typeof v !== 'string' || !/^[a-z0-9-]{1,80}$/.test(v))) f[k] = 'Pick one from the list'; return v; });
    if ('ai' in b) { if (typeof b.ai !== 'boolean') f.ai = 'Please choose yes or no'; out.ai = b.ai; }
    each('ceremonies', (v, k) => {
      if (!Array.isArray(v) || v.length > 60 || v.some((x) => typeof x !== 'string' || x.length > 60)) { f[k] = 'Pick from the list'; return []; }
      return [...new Set(v)];
    }, []);
    if (Object.keys(f).length) fail(400, 'Please check the details below.', f);
    return out;
  }
  function itemData(kind, input, partial) {
    if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) fail(400, 'We do not know that type of item.');
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'Some details are missing.');
    const { data, errors } = clean(kind, input, partial);
    for (const [k, f] of Object.entries(KINDS[kind].f)) if (!['refs', 'many'].includes(f.t) && input[k] && typeof input[k] === 'object') errors[k] = 'Please check this';
    check(errors);
    for (const k of ['doneBy', 'doneAt']) delete data[k];  // the server writes these
    return data;
  }
  function batch(list) {
    if (!Array.isArray(list) || !list.length) fail(400, 'There is nothing to save.');
    if (list.length > LIMITS.batch) fail(400, 'Please save {n} or fewer at a time.', undefined, { n: LIMITS.batch });
    return list;
  }
  function itemIds(ids) {
    if (ids.some((x) => typeof x !== 'string' || !UUID.test(x))) fail(404, NOT_FOUND);
    const low = ids.map((x) => x.toLowerCase());
    if (new Set(low).size < low.length) fail(400, 'The same item was sent twice.');
    return low;
  }
  function personal(b, need) {  // name, relation, side, email and phone of someone who is invited
    const f = {}, out = { name: typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim() : '', relation: b.relation || '', side: b.side || 'both', email: '', phone: '' };
    if ((need && !out.name) || out.name.length > 80) f.name = 'Please enter their name';
    if (out.relation && !RELATIONS.includes(out.relation)) f.relation = 'Pick one from the list';
    if (!SIDES.includes(out.side)) f.side = 'Pick one of the choices';
    if (b.email && !(out.email = readEmail(b.email))) f.email = 'Please check the email address';
    if (b.phone && !(out.phone = readPhone(b.phone))) f.phone = 'Please check the phone number';
    check(f);
    return out;
  }

  // ---------- access and writes ----------
  const showWedding = (row, member) => { const { desk, left, ...w } = { id: row.id, ai: true, ...parse(row) }; if (!seesMoney(member)) delete w.budget; return w; };
  const memberOf = (wid, uid) => (UUID.test(wid) && UUID.test(uid) ? db.get('members', `${wid}:${uid}`) : null);
  async function access(wid, user, need) {
    if (!UUID.test(wid)) noPlan();
    const [wedding, member] = await Promise.all([db.get('weddings', wid), memberOf(wid, user.id)]);
    if (!wedding || !member) noPlan();
    if (need === 'edit' && !isFull(member)) fail(403, LOOK_ONLY);
    if (need === 'own' && member.role !== 'owner') fail(403, 'Only the admin of this plan can do that.');
    return { wedding, member };
  }
  // Who else may enter gifts or check guests in is kept with the wedding: { gifts: [user ids], door: [user ids] }.
  const deskOf = (wedding, m) => {
    const d = parse(wedding).desk || {}, on = (k) => Boolean(d[k]?.includes(m.user_id));
    return { gifts: (isFull(m) && seesMoney(m)) || on('gifts'), door: isFull(m) || on('door') };
  };
  // The wedding's data with one person taken off those lists, or replaced by their new account. null: nothing to change.
  function offDesk(wedding, uid, next) {
    const w = parse(wedding), out = {};
    for (const [k, ids] of Object.entries(w.desk || {})) out[k] = [...new Set(ids.map((x) => (x === uid ? next : x)).filter(Boolean))];
    return w.desk && !same(w.desk, out) ? { ...w, desk: out } : null;
  }
  // The role and money choice of someone who left stay with the wedding, so a group link cannot give them more than they had.
  // Kept under a hash, so the wedding holds no trace of an account that is gone.
  const leftKey = (wid, uid) => sha(`left:${wid}:${uid}`).slice(0, 24);
  function remember(data, m) {
    const key = leftKey(m.wedding_id, m.user_id), { [key]: _, ...left } = data.left || {};
    return { ...data, left: Object.fromEntries([...Object.entries(left), [key, { role: m.role, money: Number(m.money) }]].slice(-MAX_LEFT)) };
  }
  function forget(data, wid, uid) {
    const key = leftKey(wid, uid);
    if (!data.left?.[key]) return data;
    const { [key]: _, ...left } = data.left;
    return { ...data, left };
  }
  // Runs fn under the wedding's lock. fn gives { data?, items?, puts?: [[table, row]], dels?: [[table, id]], added?, reply };
  // everything is saved in one transaction with the next rev. fn may run again, so it only collects changes.
  const write = (wid, allow, fn) => lock(wid, async () => {
    for (let i = 0; i < 5; i++) {
      const seen = await allow(), rev = Number(seen.wedding.rev) + 1, out = await fn({ ...seen, rev });
      if (!out.data && !out.items?.length && !out.puts?.length && !out.dels?.length) return { ...out.reply, rev: rev - 1 };
      const saved = await db.tx(async (t) => {
        const cur = await t.get('weddings', wid);
        if (!cur || Number(cur.rev) !== rev - 1) return false;
        await t.put('weddings', { ...cur, rev, data: out.data ? JSON.stringify(out.data) : cur.data });
        for (const row of out.items || []) await t.put('items', row);
        for (const [table, row] of out.puts || []) await t.put(table, row);
        for (const [table, id] of out.dels || []) await t.del(table, id);
        return true;
      });
      if (!saved) continue;
      if (out.added && counts.has(wid)) counts.set(wid, counts.get(wid) + out.added);
      return { ...out.reply, rev };
    }
    fail(409, 'Someone else is saving right now. Please try again.');
  });
  async function getAll(ids) {
    const rows = [];
    for (let i = 0; i < ids.length; i += 25) rows.push(...await Promise.all(ids.slice(i, i + 25).map((id) => db.get('items', id))));
    return rows;
  }
  // list of [table, id]
  async function deleteRows(list) {
    for (let i = 0; i < list.length; i += 200) await db.tx(async (t) => { for (const [table, id] of list.slice(i, i + 200)) await t.del(table, id); });
  }
  const rowsOf = async (table, where) => (await db.find(table, where)).map((r) => [table, r.id]);
  // The people and the wedding itself go last and together, so a failure half way can simply be tried again.
  async function deleteWedding(wid) {
    for (const [table, rows] of [['photos', photoRows], ['sounds', soundRows], ['guest_photos', guestPhotoRows]]) await deleteRows(rows(await db.find(table, { wedding_id: wid })));
    for (const table of ['items', 'comments', 'invites', 'notices', 'sends', 'counters', 'mail_blocks', 'ai_reports', 'arrivals', 'guest_links', 'guest_senders']) await deleteRows(await rowsOf(table, { wedding_id: wid }));
    const team = await rowsOf('members', { wedding_id: wid });
    await db.tx(async (t) => { for (const [table, id] of team) await t.del(table, id); await t.del('weddings', wid); });
    counts.delete(wid);
  }
  // Takes one person out: open tasks go back to everyone and their private list is erased. gone: the account itself ends.
  async function leaving(wid, uid, rev, gone) {
    const items = [], puts = [], dels = [['members', `${wid}:${uid}`]], lists = new Set();
    for (const r of await db.find('items', { wedding_id: wid })) {
      if (Number(r.deleted)) { if (gone && r.user_id === uid) items.push({ ...r, user_id: '' }); continue; }
      if (r.kind === 'todo' && r.user_id === uid) { dels.push(['items', r.id]); lists.add(r.id); continue; }
      const d = r.kind === 'task' ? parse(r) : {}, next = { ...d };
      if (d.assignee === uid && (gone || !d.done)) next.assignee = null;
      if (gone && d.doneBy === uid) next.doneBy = null;
      if (!same(d, next)) items.push({ ...r, rev, data: JSON.stringify(next), ...(gone && r.user_id === uid ? { user_id: '' } : {}) });
      else if (gone && r.user_id === uid) items.push({ ...r, user_id: '' });
    }
    dels.push(...soundRows((await db.find('sounds', { user_id: uid })).filter((x) => x.wedding_id === wid && (gone || lists.has(x.item_id)))));
    if (gone) {
      puts.push(...(await db.find('arrivals', { user_id: uid })).filter((x) => x.wedding_id === wid).map((x) => ['arrivals', { ...x, user_id: '' }]));
      dels.push(...photoRows((await db.find('photos', { user_id: uid })).filter((p) => p.wedding_id === wid)));
      dels.push(...(await db.find('comments', { user_id: uid })).filter((x) => x.wedding_id === wid).map((x) => ['comments', x.id]));
    }
    for (const table of ['notices', 'sends']) dels.push(...(await db.find(table, { user_id: uid })).filter((x) => x.wedding_id === wid).map((x) => [table, x.id]));
    return { items, puts, dels, added: -dels.filter(([t]) => t === 'items').length };
  }
  async function leave(wid, uid, allow, { gone = false, ended = async () => [] } = {}) {
    return write(wid, allow, async ({ rev, wedding }) => {
      const [out, m] = await Promise.all([leaving(wid, uid, rev, gone), memberOf(wid, uid)]), data = offDesk(wedding, uid) || parse(wedding);
      out.dels.push(...await ended());
      return { ...out, data: gone || !m ? forget(data, wid, uid) : remember(data, m), reply: { ok: true } };
    });
  }

  async function starterList(wedding, member, rev) {
    if (!personalList) return [];
    const w = { id: wedding.id, ...parse(wedding) };
    const ceremonies = wedding.items || (await db.find('items', { wedding_id: wedding.id })).filter((r) => r.kind === 'ceremony' && !Number(r.deleted));
    const list = await personalList({ relation: member.relation || 'Other', side: member.side, wedding: w, ceremonies: ceremonies.map((r) => ({ id: r.id, kind: r.kind, data: parse(r) })), today: todayIn(now()) });
    return (list || []).flatMap((x) => {
      const { data, errors } = clean('todo', x.data || x);
      if (Object.keys(errors).length) { console.error('starting list item skipped:', Object.keys(errors).join()); return []; }
      return [{ id: randomUUID(), wedding_id: wedding.id, kind: 'todo', user_id: member.user_id, data: JSON.stringify(data), rev, deleted: 0, rsvp: '' }];
    });
  }

  // ---------- invitations ----------
  const BAD_INVITE = 'This link has ended. Please ask for a new one.';
  async function liveInvite(token) {  // { invite, mailed }: mailed = this is the link that went to their inbox
    if (!/^[\w-]{20,100}$/.test(token)) fail(404, BAD_INVITE);
    const hash = sha(token);
    let invite = await db.get('invites', hash), mailed = false;
    if (!invite) { [invite] = await db.find('invites', { mail_hash: hash }, { limit: 1 }); mailed = Boolean(invite); }
    if (!invite || Number(invite.expires) <= now()) fail(404, BAD_INVITE);
    return { invite, mailed };
  }
  const joinUrl = (c, token) => `${appUrl || c.origin}/join/${token}`;
  const showInvite = (i) => ({ id: i.id, kind: i.kind, role: i.role, name: i.name || null, relation: i.relation || null, side: i.side, email: i.email || null, phone: i.phone || null, created: Number(i.created), expires: Number(i.expires), sent: Number(i.sent) || null, ended: Number(i.expires) <= now() });
  // Makes the link, saves the row, and sends the email when asked. old: rows this one replaces.
  async function makeInvite(c, wid, row, old, email) {
    if (email) {
      if (!mail.ready) fail(503, 'We cannot send emails yet. Please share the link another way.');
      if (!Number(c.user.email_ok)) fail(403, 'Please confirm your own email address first, in Settings.');
      if (hasLink(row.name, c.user.name, title(parse(c.wedding)))) fail(400, 'Please use names without web addresses.');
      limiter.take('mailFrom', c.user.id);
      if (!(await mailToday(c.user, wid, 1)).ok) fail(429, 'No more emails can go out today. Please share the link another way, or try again tomorrow.');
    }
    const token = newToken(), mailToken = email ? newToken() : '', days = row.kind === 'person' ? 14 : 7;
    const full = { ...row, id: sha(token), mail_hash: mailToken && sha(mailToken), created: now(), expires: now() + days * DAY, sent: email ? now() : 0 };
    await db.tx(async (t) => { for (const o of old) await t.del('invites', o.id); await t.put('invites', full); });
    if (email) mailer.later('invite', row.email, { name: row.name, from: c.user.name, title: title(parse(c.wedding)), url: joinUrl(c, mailToken), days }, wid);
    return { status: 201, body: { ...showInvite(full), url: joinUrl(c, token) } };
  }

  // Cards and invitations of one day: for the wedding, the person, their email address, one own domain, everyone in their first days together,
  // and the whole app. Only the first is tied to a wedding, so deleting a wedding or an account gives nothing back. Login codes have their own limit. Gives how many of n may go out.
  const mailToday = (user, wid, n) => lock('mail', () => db.tx(async (t) => {
    const day = todayIn(now()), isNew = now() - Number(user.created) < NEW_DAYS * DAY, host = oneBox(user.email).split('@')[1], mine = isNew ? MAILS_FIRST_DAY : MAILS_A_DAY;
    const limits = [[`mail:${wid}:${day}`, wid, MAILS_A_DAY], [`mail:u:${user.id}:${day}`, '', mine], [`mail:all:${day}`, '', mailsADay], [`mail:e:${sha(`mail:${oneBox(user.email)}`)}:${day}`, '', mine], ...(BIG_MAIL.test(host) ? [] : [[`mail:d:${sha(`mail:${host}`)}:${day}`, '', MAILS_PER_DOMAIN]]), ...(isNew ? [[`mail:new:${day}`, '', Math.ceil(mailsADay * NEW_SHARE)]] : [])];
    const rows = await Promise.all(limits.map(([id]) => t.get('counters', id))), used = rows.map((r) => Number(r?.n) || 0);
    const room = Math.max(0, Math.min(...limits.map(([, , max], i) => max - used[i]))), ok = Math.min(n, room);
    if (ok) limits.forEach(([id, wedding_id], i) => t.put('counters', { id, wedding_id, n: used[i] + ok, created: Number(rows[i]?.created) || now() }));
    if (used[2] < mailsADay * 0.8 && used[2] + ok >= mailsADay * 0.8) console.error(`ALERT: 80% of today's cards and invitations by email are used (${used[2] + ok} of ${mailsADay})`);
    return { ok, left: room - ok };
  }));
  // name+anything@ is one inbox, and Gmail ignores dots.
  const oneBox = (email) => { const [box, host] = String(email).toLowerCase().split('@'), b = box.split('+')[0]; return /^(gmail|googlemail)\.com$/.test(host) ? `${b.replaceAll('.', '')}@gmail.com` : `${b}@${host}`; };
  // There is no list of all invitations. A phone link has no mail_hash and every other one has no user_id, so together these are all.
  const allInvites = async () => [...new Map((await Promise.all([db.find('invites', { user_id: '' }), db.find('invites', { mail_hash: '' })])).flat().map((i) => [i.id, i])).values()];
  // Links made for one person. A group link never gives back more than they had, so it stays when they leave by themselves.
  async function linksOf(wid, uid) {
    const u = await db.get('users', uid);
    return (await db.find('invites', { wedding_id: wid })).filter((i) => i.user_id === uid || (u?.email && i.email === u.email) || (u?.phone && i.phone === u.phone)).map((i) => ['invites', i.id]);
  }

  // Nobody can tell who holds a spare link. So when someone is taken out every open link ends, and when someone may do or see less,
  // every link that gives more than they now have. The admin sends new ones.
  const allLinks = async (wid) => (await db.find('invites', { wedding_id: wid })).map((i) => ['invites', i.id]);
  async function linksAbove(wid, uid, { role, money }) {
    const own = new Set((await linksOf(wid, uid)).map(([, id]) => id));
    return (await db.find('invites', { wedding_id: wid })).filter((i) => own.has(i.id) || i.kind === 'phone' || RANK[i.role] > RANK[role] || (moneyByDefault(i.role) && !Number(money))).map((i) => ['invites', i.id]);
  }

  // ---------- RSVP: a guest with a link, no account ----------
  async function rsvpGuest(token) {
    const gone = () => fail(404, 'We could not find this invitation. Please ask the family for the link again.');
    if (!/^[\w-]{20,60}$/.test(token)) gone();
    const [row] = await db.find('items', { rsvp: token }, { limit: 1 });
    if (!row || Number(row.deleted) || row.kind !== 'guest') gone();
    const wedding = await db.get('weddings', row.wedding_id);
    return wedding ? { row, wedding } : gone();
  }
  // Journeys of this guest. user_id is 'guest' on those they entered themselves; only these may they change.
  const tripsOf = async (row) => (await db.find('items', { wedding_id: row.wedding_id })).filter((r) => r.kind === 'trip' && !Number(r.deleted) && parse(r).guest === row.id);
  const showTrip = (r) => { const d = parse(r), out = { id: r.id, mine: r.user_id === 'guest' }; for (const k of [...TRIP_FIELDS, 'driver', 'driverPhone', 'vehicle', 'status']) if (k !== 'notes' || out.mine) out[k] = d[k] ?? null; return out; };
  async function rsvpView({ row, wedding }) {
    const w = JSON.parse(wedding.data), look = await tradition(w.traditionId);
    const g = JSON.parse(row.data);
    const rows = await getAll((g.invited || []).filter((x) => UUID.test(x)));
    const ceremonies = rows.filter((r) => r && r.wedding_id === row.wedding_id && r.kind === 'ceremony' && !Number(r.deleted)).map((r) => {
      const d = JSON.parse(r.data), pick = { id: r.id };
      for (const k of ['name', 'localName', 'date', 'time', 'venue', 'dress']) pick[k] = d[k] ?? null;
      return pick;
    }).sort((a, b) => `${a.date || '9'} ${a.time || '99'}`.localeCompare(`${b.date || '9'} ${b.time || '99'}`));
    const ids = new Set(ceremonies.map((c) => c.id));
    return {
      title: title(w), colours: look?.decor?.colours || null, theme: w.theme || null, traditionId: w.traditionId || null, guest: g.name, count: g.count || 1, ceremonies,
      pass: g.status === 'coming' ? `AR1.${passOf(row)}` : null, trips: (await tripsOf(row)).map(showTrip),
      reply: { status: g.status || 'waiting', coming: g.coming ?? null, attending: (g.attending || []).filter((x) => ids.has(x)), jain: g.jain ?? null, nonveg: g.nonveg ?? null },
    };
  }
  function rsvpInput(b, view) {
    if (b.status === 'not coming') return { status: b.status, coming: 0, attending: [], jain: 0, nonveg: 0 };
    if (b.status !== 'coming') fail(400, 'Please tell us if you are coming.', { status: 'Pick one of the choices' });
    const f = {}, whole = (k, d) => {
      const v = b[k] === undefined || b[k] === null || b[k] === '' ? d : b[k], n = typeof v === 'object' ? NaN : Number(v);
      if (!Number.isInteger(n) || n < 0) f[k] = 'Enter a valid number';
      return n;
    };
    const out = { status: 'coming', coming: whole('coming', NaN), attending: [], jain: whole('jain', 0), nonveg: whole('nonveg', 0) };
    if (!f.coming && out.coming < 1) f.coming = 'Enter 1 or more';
    if (out.coming > view.count) f.coming = `This invitation is for ${view.count} ${view.count === 1 ? 'person' : 'people'}`;
    if (!f.jain && !f.nonveg && !f.coming && out.jain + out.nonveg > out.coming) f.jain = 'More meals than people. Please check';
    const ids = new Set(view.ceremonies.map((c) => c.id)), going = b.attending ?? [];
    if (!Array.isArray(going) || going.some((x) => !ids.has(x))) f.attending = 'Pick from the list';
    else if (!going.length && ids.size) f.attending = 'Pick at least one ceremony';
    else out.attending = [...new Set(going)];
    if (Object.keys(f).length) fail(400, 'Please check your reply.', f);
    return out;
  }

  const moves = createMoves({ db, lock, limiter, notify: tell, mailer, now, signedIn, titlesOf, appUrl });
  const photos = createPhotos({ db, write, memberOf, limiter, now }), guestPhotos = createGuestPhotos({ db, write, tell, now, appUrl, titleOf: title });

  const own = [
    // ---------- people and phones ----------
    ['POST', '/api/start', { limit: 'start' }, async (c) => {
      if (c.user) fail(409, 'This phone already has an account.');
      const p = newPerson(c.body, true);
      await db.tx(async (t) => { await t.put('users', p.user); await t.put('devices', p.device); });
      return signedIn(c, p.user, p.token, {}, 201);
    }],
    ['POST', '/api/logout', {}, async (c) => { if (c.token) await db.del('devices', sha(c.token)); c.signOut(); return { body: { ok: true } }; }],
    ['GET', '/api/me', {}, async (c) => {
      const features = { ...(notify.features || {}), mail: mailer.ready, ai: Boolean(ai.ready), site };
      if (!c.user) { if (c.via === 'cookie') c.signOut(); return { body: { user: null, weddings: [], features } }; }
      const mine = await db.find('members', { user_id: c.user.id }), rows = await Promise.all(mine.map((m) => db.get('weddings', m.wedding_id)));
      const weddings = mine.flatMap((m, i) => rows[i] ? [{ id: m.wedding_id, title: title(parse(rows[i])), role: m.role }] : []);
      return { body: { user: pub(c.user), device: c.device.id, prefs: JSON.parse(c.user.prefs || '{}'), weddings, features } };
    }],
    ['PATCH', '/api/account', { user: true }, async (c) => {
      const b = c.body, f = {}, edit = {};
      if ('name' in b) { edit.name = typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim() : ''; if (!edit.name || edit.name.length > 80) f.name = 'Please enter your name'; }
      if ('phone' in b) { edit.phone = b.phone ? readPhone(b.phone) : ''; if (b.phone && !edit.phone) f.phone = 'Please check the phone number'; }
      if ('prefs' in b && (!b.prefs || typeof b.prefs !== 'object' || Array.isArray(b.prefs))) f.prefs = 'Please check this';
      else if (b.prefs?.language != null && !LANGUAGES.includes(b.prefs.language)) f.language = 'Pick one from the list';
      check(f);
      const user = await db.tx(async (t) => {
        const u = await t.get('users', c.user.id);
        if (!u) return null;
        // Settings are merged one by one; null removes one.
        const prefs = Object.fromEntries(Object.entries({ ...JSON.parse(u.prefs || '{}'), ...b.prefs }).filter(([, v]) => v !== null)), text = JSON.stringify(prefs);
        if (text.length > 4000) fail(400, 'That is too much to save at once.');
        const next = { ...u, ...edit, prefs: text };
        await t.put('users', next);
        return next;
      });
      if (!user) fail(401, 'Please open the app again.');
      return { body: { user: pub(user), prefs: JSON.parse(user.prefs) } };
    }],
    ['DELETE', '/api/account', { user: true }, async (c) => {
      if (typeof c.body.confirm !== 'string' || c.body.confirm.trim().toUpperCase() !== 'DELETE') fail(400, 'Please type the word DELETE.', { confirm: 'Type the word DELETE' });
      const uid = c.user.id;
      await lock(`user:${uid}`, async () => {
        const mine = await db.find('members', { user_id: uid }), ours = new Set(mine.map((m) => m.wedding_id)), { email, phone, email_ok: proved } = c.user;
        for (const m of mine) {
          if (m.role === 'owner') await lock(m.wedding_id, () => deleteWedding(m.wedding_id));
          else await leave(m.wedding_id, uid, () => access(m.wedding_id, c.user), { gone: true });
        }
        await deleteRows(photoRows(await db.find('photos', { user_id: uid })));
        await deleteRows(soundRows(await db.find('sounds', { user_id: uid })));
        for (const table of ['comments', 'notices', 'sends', 'ai_reports', 'moves', 'devices']) await deleteRows(await rowsOf(table, { user_id: uid }));
        // Invitations that hold their details. An email or phone that was only typed may be someone else's, so it counts only in weddings they were in.
        await deleteRows([...await db.find('invites', { user_id: uid }), ...(await allInvites()).filter((i) => (email && i.email === email && (Number(proved) || ours.has(i.wedding_id))) || (phone && i.phone === phone && ours.has(i.wedding_id)))].map((i) => ['invites', i.id]));
        await db.del('users', uid);
      });
      c.signOut();
      return { body: { ok: true } };
    }],
    // Everything about me, as I may see it.
    ['GET', '/api/export', { user: true }, async (c) => {
      c.take('token', `export:${c.user.id}`, 20, 36e5);
      const uid = c.user.id, mine = await db.find('members', { user_id: uid }), weddings = [];
      const [devices, notices, uploads, words, reports, sounds, arrivals] = await Promise.all([db.find('devices', { user_id: uid }), db.find('notices', { user_id: uid }), db.find('photos', { user_id: uid }), db.find('comments', { user_id: uid }), db.find('ai_reports', { user_id: uid }), db.find('sounds', { user_id: uid }), db.find('arrivals', { user_id: uid })]);
      for (const m of mine) {
        const w = await db.get('weddings', m.wedding_id);
        if (!w) continue;
        const items = (await db.find('items', { wedding_id: w.id })).map((r) => visible(m, r)).filter(Boolean).map(({ id, kind, data }) => ({ id, kind, data }));
        const guestPics = (await db.find('guest_photos', { wedding_id: w.id })).filter((p) => isFull(m) || p.state === 'shown');
        weddings.push({
          wedding: showWedding(w, m), me: { role: m.role, relation: m.relation, side: m.side }, items,
          guestPhotos: guestPics.map((p) => ({ id: p.id, from: p.name, ceremony: p.ceremony_id || null, state: p.state, added: new Date(Number(p.created)).toISOString(), address: `/api/guest-photos/${p.id}` })),
        });
      }
      const day = (n) => new Date(Number(n)).toISOString();
      const body = {
        made: day(now()), person: { ...pub(c.user), created: day(c.user.created) }, settings: JSON.parse(c.user.prefs || '{}'),
        phones: devices.map((d) => ({ name: d.name, platform: d.platform, added: day(d.created), used: day(d.seen) })), weddings,
        photos: uploads.map((p) => ({ id: p.id, item: p.item_id, added: day(p.created), address: `/api/photos/${p.id}` })),
        voiceNotes: sounds.map((x) => ({ id: x.id, item: x.item_id, seconds: Number(x.seconds), added: day(x.created), address: `/api/sounds/${x.id}` })),
        checkedIn: arrivals.map((x) => ({ guest: x.guest_id, ceremony: x.ceremony_id, people: Number(x.n), at: day(x.at) })),
        comments: words.map((x) => ({ item: x.item_id, text: x.body, added: day(x.created) })),
        notices: notices.map((n) => ({ type: n.type, data: JSON.parse(n.data || '{}'), created: day(n.created) })),
        reports: reports.map((r) => ({ about: r.kind, reason: r.reason, text: r.body, added: day(r.created) })),
      };
      return { raw: Buffer.from(JSON.stringify(body, null, 2)), type: 'application/json; charset=utf-8', headers: { 'content-disposition': 'attachment; filename="big-fat-wedding-my-data.json"' } };
    }],

    // ---------- weddings ----------
    ['POST', '/api/weddings', { user: true }, async (c) => {
      const w = await weddingInput(c.body, false), id = randomUUID(), uid = c.user.id;
      const relation = c.body.relation || (w.side === 'bride' ? 'Bride' : w.side === 'groom' ? 'Groom' : 'Other');
      if (!RELATIONS.includes(relation)) fail(400, 'Please check the details below.', { relation: 'Pick one from the list' });
      const [first, second] = await Promise.all([tradition(w.traditionId), tradition(w.secondTraditionId)]);
      const items = [];
      for (const it of await buildPlan({ wedding: { id, ...w }, tradition: first, second, today: todayIn(now()) })) {
        const { data, errors } = Object.hasOwn(KINDS, it.kind) ? clean(it.kind, it.data) : { errors: { kind: 1 } };
        if (Object.keys(errors).length) { console.error('starting item skipped:', it.kind, Object.keys(errors).join()); continue; }
        items.push({ id: it.id || randomUUID(), wedding_id: id, kind: it.kind, user_id: uid, data: JSON.stringify(data), rev: 1, deleted: 0, rsvp: it.kind === 'guest' ? newToken(16) : '' });
      }
      const wedding = { id, data: JSON.stringify(w), rev: 1, created: now() };
      const member = { id: `${id}:${uid}`, wedding_id: id, user_id: uid, role: 'owner', relation, side: w.side, money: 1, rev: 1, joined: now() };
      items.push(...await starterList({ ...wedding, items: items.filter((r) => r.kind === 'ceremony') }, member, 1));
      await lock(`user:${uid}`, async () => {
        if (!(await db.get('users', uid))) fail(401, 'Please open the app again.');
        if ((await db.find('members', { user_id: uid })).filter((m) => m.role === 'owner').length >= MAX_WEDDINGS) fail(400, 'You can have up to {n} plans. Please delete one first.', undefined, { n: MAX_WEDDINGS });
        await db.tx(async (t) => { await t.put('weddings', wedding); await t.put('members', member); for (const row of items) await t.put('items', row); });
      });
      return { status: 201, body: { id } };
    }],
    ['PATCH', '/api/weddings/:id', { user: true, wedding: 'edit' }, async (c, wid) => {
      const edit = await weddingInput(c.body, true);
      return { body: await write(wid, () => c.access(wid, 'edit'), ({ wedding, member }) => {
        const old = parse(wedding), data = { ...old, ...edit };
        if ('budget' in edit && !seesMoney(member)) fail(403, NO_MONEY);
        if ('ai' in edit && member.role !== 'owner') fail(403, 'Only the admin of this plan can do that.');
        return { data: same(old, data) ? null : data, reply: { wedding: showWedding({ id: wid, data: JSON.stringify(data) }, member) } };
      }) };
    }],
    ['DELETE', '/api/weddings/:id', { user: true, wedding: 'own' }, async (c, wid) => {
      await lock(wid, async () => { await c.access(wid, 'own'); await deleteWedding(wid); });
      return { body: { ok: true } };
    }],
    // since = the last rev the phone has. full: true means "forget the old items": the first time, or when what this person may see has changed.
    // photos and comments come whenever items do: { itemId: [photo ids] } and { itemId: how many }.
    ['GET', '/api/weddings/:id/sync', { user: true, wedding: 'view' }, async (c, wid) => {
      const { wedding, member } = c, rev = Number(wedding.rev);  // read before items, so nothing is missed
      let since = Number(c.query.get('since'));
      if (!Number.isInteger(since) || since < 0 || since > rev) since = 0;
      const changed = since > 0 && since < Number(member.rev);  // their role or money choice is newer than what the phone has
      if (changed) since = 0;
      const load = (table) => (since === rev ? [] : db.find(table, { wedding_id: wid }));
      const [team, rows, pics, talk, inbox, notes, here, album] = await Promise.all([db.find('members', { wedding_id: wid }), load('items'), load('photos'), load('comments'), db.find('notices', { user_id: c.user.id }), load('sounds'), seesKind(member, 'guest') ? load('arrivals') : [], isFull(member) ? load('guest_photos') : []]);
      const users = await Promise.all(team.map((m) => db.get('users', m.user_id)));
      const items = [], removed = [], seen = new Set();
      for (const r of rows) {
        const it = visible(member, r);
        if (it) { seen.add(r.id); if (it.rev > since) items.push(it); continue; }
        // Gone, or a task that is now someone else's. Private lists of others are never mentioned.
        if (changed && (!KINDS[r.kind]?.owner || r.user_id === c.user.id)) { removed.push(r.id); continue; }
        if (since && Number(r.rev) > since && seesKind(member, r.kind) && (!KINDS[r.kind].owner || r.user_id === c.user.id)) removed.push(r.id);
      }
      const members = team.flatMap((m, i) => users[i] ? [{ id: m.user_id, name: users[i].name, role: m.role, relation: m.relation || null, side: m.side, money: seesMoney(m), ...deskOf(wedding, m), joined: Number(m.joined) }] : []);
      const body = { rev, full: since === 0, role: member.role, money: seesMoney(member), can: deskOf(wedding, member), wedding: showWedding(wedding, member), members, items, removed, unread: inbox.filter((x) => !Number(x.seen)).length };
      if (since !== rev) {
        body.photos = {}; body.comments = {}; body.sounds = {};
        for (const x of notes.sort((a, b) => a.created - b.created)) if (seen.has(x.item_id)) (body.sounds[x.item_id] ??= []).push({ id: x.id, seconds: Number(x.seconds) });
        if (seesKind(member, 'guest')) { body.arrivals = {}; for (const x of here) if (Number(x.n)) (body.arrivals[x.guest_id] ??= {})[x.ceremony_id] = Number(x.n); }
        if (isFull(member)) body.guestPhotos = { waiting: album.filter((p) => p.state === 'waiting').length, total: album.length };
        for (const p of pics.sort((a, b) => a.created - b.created)) if (seen.has(p.item_id)) (body.photos[p.item_id] ??= []).push(p.id);
        for (const x of talk) if (seen.has(x.item_id)) body.comments[x.item_id] = (body.comments[x.item_id] || 0) + 1;
      }
      return { body };
    }],

    // ---------- items ----------
    ['POST', '/api/weddings/:id/items', { user: true, wedding: 'view', max: BIG }, async (c, wid) => {
      const uid = c.user.id;
      const fresh = batch(c.body.items).map((it) => {
        if (it?.id != null && (typeof it.id !== 'string' || !UUID.test(it.id))) fail(400, 'That item has a wrong id.');
        return { id: it?.id?.toLowerCase() || randomUUID(), kind: it?.kind, data: itemData(it?.kind, it?.data, false), given: it?.id != null };
      });
      if (new Set(fresh.map((f) => f.id)).size < fresh.length) fail(400, 'The same item was sent twice.');
      let news;
      const body = await write(wid, () => c.access(wid, 'view'), async ({ member, rev }) => {
        for (const f of fresh) mayWrite(member, f.kind, f.data);
        await checkPeople(wid, fresh.map((f) => f.data.assignee));
        if ((await getAll(fresh.filter((f) => f.given).map((f) => f.id))).some(Boolean)) fail(409, 'This was already saved.');
        const todos = fresh.filter((f) => f.kind === 'todo').length;
        let live = counts.get(wid);
        if (live === undefined || todos) {
          const all = (await db.find('items', { wedding_id: wid })).filter((r) => !Number(r.deleted));
          counts.set(wid, live = all.length);
          if (todos && all.filter((r) => r.kind === 'todo' && r.user_id === uid).length + todos > MAX_TODOS) fail(400, 'Your list is full. Please delete some things first.');
        }
        if (live + fresh.length > LIMITS.itemsPerWedding) fail(400, 'This plan is full. Please delete some things first.');
        news = { assigned: [], done: [] };
        const items = fresh.map((f) => ({ id: f.id, wedding_id: wid, kind: f.kind, user_id: uid, data: JSON.stringify(stamp(f.kind, {}, f.data, uid, f.id, news)), rev, deleted: 0, rsvp: f.kind === 'guest' ? newToken(16) : '' }));
        return { items, added: items.length, reply: { items: items.map((r) => visible(member, r)).filter(Boolean) } };
      });
      tellTasks(wid, uid, news);
      return { status: 201, body };
    }],
    ['PATCH', '/api/weddings/:id/items', { user: true, wedding: 'view', max: BIG }, async (c, wid) => {
      const uid = c.user.id, ids = itemIds(batch(c.body.items).map((x) => x?.id));
      let news;
      const body = await write(wid, () => c.access(wid, 'view'), async ({ member, rev }) => {
        const rows = await getAll(ids);
        if (rows.some((r) => !visible(member, r))) fail(404, 'This was already deleted by someone else.');
        const edits = rows.map((r, i) => { const edit = itemData(r.kind, c.body.items[i].data, true); mayWrite(member, r.kind, edit, r); return edit; });
        await checkPeople(wid, edits.map((e) => e.assignee));
        news = { assigned: [], done: [] };
        const items = rows.map((r, i) => { const old = parse(r); return { ...r, rev, data: JSON.stringify(stamp(r.kind, old, { ...old, ...edits[i] }, uid, r.id, news)) }; });
        return { items, reply: { items: items.map((r) => visible(member, r)).filter(Boolean) } };
      });
      tellTasks(wid, uid, news);
      return { body };
    }],
    ['DELETE', '/api/weddings/:id/items', { user: true, wedding: 'view' }, async (c, wid) => {
      const ids = itemIds(batch(c.body.ids));
      return { body: await write(wid, () => c.access(wid, 'view'), async ({ member, rev }) => {
        const rows = await getAll(ids), dels = [];
        for (const r of rows) {
          if (!r || r.wedding_id !== wid || !(Number(r.deleted) ? seesKind(member, r.kind) && (r.kind !== 'todo' || r.user_id === member.user_id) : visible(member, r))) fail(404, NOT_FOUND);
          if (!isFull(member) && !KINDS[r.kind].owner) fail(403, LOOK_ONLY);
        }
        const live = rows.filter((r) => !Number(r.deleted));
        if (live.length) {
          const gone = new Set(live.map((r) => r.id)), [pics, talk, notes, here, links] = await Promise.all(['photos', 'comments', 'sounds', 'arrivals', 'guest_links'].map((t) => db.find(t, { wedding_id: wid })));
          dels.push(...soundRows(notes.filter((x) => gone.has(x.item_id))), ...here.filter((x) => gone.has(x.guest_id) || gone.has(x.ceremony_id)).map((x) => ['arrivals', x.id]), ...links.filter((x) => gone.has(x.ceremony_id)).map((x) => ['guest_links', x.id]));
          dels.push(...photoRows(pics.filter((p) => gone.has(p.item_id))), ...talk.filter((x) => gone.has(x.item_id)).map((x) => ['comments', x.id]));
        }
        return { items: live.map((r) => ({ ...r, rev, deleted: 1, data: '{}', rsvp: '' })), dels, added: -live.length, reply: { items: [], removed: ids } };
      }) };
    }],

    // Short comments on a task, for everyone who sees the task.
    ['GET', '/api/weddings/:id/comments', { user: true, wedding: 'view' }, async (c, wid) => {
      const id = (c.query.get('item') || '').toLowerCase();
      if (!UUID.test(id) || !visible(c.member, await db.get('items', id))) fail(404, NOT_FOUND);
      return { body: { comments: (await db.find('comments', { item_id: id })).sort((a, b) => a.created - b.created).map(showComment) } };
    }],
    ['POST', '/api/weddings/:id/comments', { user: true, wedding: 'view' }, async (c, wid) => {
      const id = typeof c.body.item === 'string' ? c.body.item.toLowerCase() : '', text = typeof c.body.text === 'string' ? c.body.text.trim() : '';
      if (!text || text.length > 500) fail(400, text ? 'Please keep it under 500 letters.' : 'Please write something first.', { text: 'Please check this' });
      let task;
      const body = await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        task = visible(member, UUID.test(id) ? await db.get('items', id) : null) || fail(404, NOT_FOUND);
        if (task.kind !== 'task') fail(400, 'Comments can be added to tasks only.');
        if (!isFull(member) && member.role !== 'helper') fail(403, LOOK_ONLY);
        if ((await db.find('comments', { item_id: id })).length >= 200) fail(400, 'This task has the most comments it can have.');
        const row = { id: randomUUID(), wedding_id: wid, item_id: id, user_id: c.user.id, body: text, created: now() };
        return { puts: [['comments', row]], reply: { comment: showComment(row) } };
      });
      tell.emit({ type: 'comment', wid, by: c.user.id, item: id, title: task.data.title, to: task.data.assignee || null });
      return { status: 201, body };
    }],
    ['DELETE', '/api/weddings/:id/comments/:comment', { user: true, wedding: 'view' }, async (c, wid, id) => ({
      body: await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        const x = UUID.test(id) && await db.get('comments', id);
        if (!x || x.wedding_id !== wid || !visible(member, await db.get('items', x.item_id))) fail(404, NOT_FOUND);
        if (x.user_id !== c.user.id && member.role !== 'owner') fail(403, 'Only the person who wrote this, or the admin, can delete it.');
        return { dels: [['comments', id]], reply: { ok: true } };
      }),
    })],
    // Something another person wrote, added or did, reported to whoever runs the app. Only what the reporter may see. The email to us says what
    // kind of thing it is and never holds it.
    ['POST', '/api/weddings/:id/reports', { user: true, wedding: 'view' }, async (c, wid) => {
      const { kind, reason } = c.body, id = typeof c.body.id === 'string' ? c.body.id.toLowerCase() : '', table = new Map([['comment', 'comments'], ['photo', 'photos'], ['sound', 'sounds'], ['guestphoto', 'guest_photos']]).get(kind);
      if (!['rude', 'private', 'unsafe', 'other'].includes(reason) || (kind !== 'person' && !table)) fail(400, 'Please choose what is wrong.');
      let by = id, text = '';
      if (kind === 'person') { if (!UUID.test(id) || !await db.get('members', `${wid}:${id}`)) fail(404, NOT_FOUND); } else {
        const x = UUID.test(id) && await db.get(table, id);
        const sees = x && x.wedding_id === wid && (kind === 'guestphoto' ? isFull(c.member) || x.state === 'shown' : visible(c.member, await db.get('items', x.item_id)));
        if (!sees) fail(404, NOT_FOUND);
        by = x.user_id || x.sender_id || ''; text = kind === 'comment' ? x.body : '';
      }
      if (by === c.user.id) fail(400, 'This is yours. You can change or delete it yourself.');
      c.take('report', c.user.id, 20, 36e5);
      const row = { id: randomUUID(), wedding_id: wid, user_id: c.user.id, kind, reason, body: [`${kind} ${id}`, by && by !== id && `by ${by}`, text].filter(Boolean).join('\n'), created: now() };
      await db.put('ai_reports', row);
      if (support) mailer.later('report', support, { language: 'en', id: row.id, about: kind, reason });
      return { status: 201, body: { ok: true } };
    }],

    // ---------- inviting people and the family ----------
    ['GET', '/api/weddings/:id/invites', { user: true, wedding: 'own' }, async (c, wid) => ({ body: { invites: (await db.find('invites', { wedding_id: wid })).sort((a, b) => b.created - a.created).map(showInvite) } })],
    // For one person { name, relation, side, role, email?, phone?, send?: 'email' }, or for many { group: true, role }.
    ['POST', '/api/weddings/:id/invites', { user: true, wedding: 'own' }, async (c, wid) => {
      const group = c.body.group === true, role = c.body.role;
      if (!ROLES.includes(role)) fail(400, 'Please choose what they can do.', { role: 'Pick one of the choices' });
      const p = group ? { name: '', relation: '', side: 'both', email: '', phone: '' } : personal(c.body, true), byMail = !group && c.body.send === 'email';
      if (byMail && !p.email) fail(400, 'Please enter their email address.', { email: 'Please enter their email address' });
      return lock(wid, async () => {
        await c.access(wid, 'own');
        const all = await db.find('invites', { wedding_id: wid });
        if (!group && all.length >= MAX_INVITES) fail(400, 'There are too many open invitations. Please cancel some first.');
        return makeInvite(c, wid, { wedding_id: wid, kind: group ? 'group' : 'person', role, ...p, user_id: '' }, group ? all.filter((i) => i.kind === 'group' && i.role === role) : [], byMail);
      });
    }],
    // A new link for the same person; the old one ends.
    ['POST', '/api/weddings/:id/invites/:invite/resend', { user: true, wedding: 'own' }, async (c, wid, id) => lock(wid, async () => {
      await c.access(wid, 'own');
      const i = await oneInvite(wid, id), byMail = c.body.send === 'email';
      if (byMail && !i.email) fail(400, 'There is no email address for this person.');
      return makeInvite(c, wid, i, [i], byMail);
    })],
    ['DELETE', '/api/weddings/:id/invites/:invite', { user: true, wedding: 'own' }, async (c, wid, id) => lock(wid, async () => {
      await c.access(wid, 'own');
      await db.del('invites', (await oneInvite(wid, id)).id);
      return { body: { ok: true } };
    })],
    ['GET', '/api/invites/:token', { limit: 'link' }, async (c, token) => {
      c.take('token', `invite:${sha(token)}`);
      const { invite: i, mailed } = await liveInvite(token), w = (await db.get('weddings', i.wedding_id)) || fail(404, BAD_INVITE);
      const admin = (await db.find('members', { wedding_id: i.wedding_id })).find((m) => m.role === 'owner'), from = admin && await db.get('users', admin.user_id);
      const joined = c.user ? Boolean(await memberOf(i.wedding_id, c.user.id)) : false;
      return { body: { title: title(parse(w)), kind: i.kind, role: i.role, name: i.name || null, relation: i.relation || null, side: i.side, from: from?.name || null, joined, ...(mailed ? { email: i.email } : {}) } };
    }],
    // Joins. Someone new sends { name, contact?, device } and gets an account in the same step.
    ['POST', '/api/invites/:token', { limit: 'link' }, async (c, token) => {
      c.take('token', `invite:${sha(token)}`);
      const first = await liveInvite(token), wid = first.invite.wedding_id;
      if (!c.user) c.take('start', 'joining', 20_000);
      const person = c.user ? null : newPerson({ ...c.body, name: c.body.name ?? first.invite.name }, false, { email: first.mailed ? first.invite.email : '', phone: first.invite.phone });
      const uid = person ? person.user.id : c.user.id;
      const reply = await lock(`user:${uid}`, () => write(wid, async () => ({ wedding: (await db.get('weddings', wid)) || fail(404, BAD_INVITE) }), async ({ wedding, rev }) => {
        const { invite: i } = await liveInvite(token), team = await db.find('members', { wedding_id: wid });
        const me = team.find((m) => m.user_id === uid), before = i.kind === 'phone' && (team.find((m) => m.user_id === i.user_id) || fail(404, BAD_INVITE));
        if (before?.role === 'owner') fail(404, BAD_INVITE);
        if (before && me) fail(400, 'Please open this link on the new phone.');
        if (!me && !before && team.length >= MAX_MEMBERS) fail(400, 'This plan already has the most people it can have.');
        const puts = [], dels = i.kind === 'group' ? [] : [['invites', i.id]], items = [];
        if (person) puts.push(['users', person.user], ['devices', person.device]);
        // Links get forwarded, so opening one never changes or proves the email of an account.
        else if (!(await db.get('users', uid))) fail(401, 'Please open the app again.');
        const given = i.kind === 'group' ? personal({ relation: c.body.relation, side: c.body.side }, false) : before ? before : i;
        // A group link says nothing about one person: it never changes the role of a member, and gives someone who left no more than they had.
        // A personal link can raise a role, never lower it.
        const was = i.kind === 'group' && !me ? parse(wedding).left?.[leftKey(wid, uid)] : null;
        const role = before ? before.role : me ? (i.kind === 'group' ? me.role : higher(me.role, i.role)) : was ? lower(was.role, i.role) : i.role;
        const next = me ? { ...me, role, relation: me.relation || given.relation, side: me.relation ? me.side : given.side }
          : { id: `${wid}:${uid}`, wedding_id: wid, user_id: uid, role, relation: given.relation, side: given.side, joined: now() };
        next.money = before ? Number(before.money) : me && role === me.role ? me.money : was ? Math.min(Number(was.money), moneyByDefault(role)) : moneyByDefault(role);
        next.rev = rev;
        puts.push(['members', next]);
        if (!me) items.push(...await starterList(wedding, next, rev));
        let added = items.length, data = forget(parse(wedding), wid, uid);
        if (before) {
          data = remember(forget(offDesk(wedding, before.user_id, uid) || data, wid, uid), before);  // the same person on a new phone: their tasks come along, their private list does not
          const out = await leaving(wid, before.user_id, rev, false);
          for (const r of await db.find('items', { wedding_id: wid })) {
            if (r.kind !== 'task' || Number(r.deleted)) continue;
            const d = parse(r);
            if (d.assignee === before.user_id || d.doneBy === before.user_id) items.push({ ...r, rev, data: JSON.stringify({ ...d, assignee: d.assignee === before.user_id ? uid : d.assignee, doneBy: d.doneBy === before.user_id ? uid : d.doneBy }) });
          }
          dels.push(...out.dels); added += out.added;
        }
        return { data: same(data, parse(wedding)) ? null : data, puts, dels, items, added, reply: { id: wid, role, isNew: !me } };
      }));
      const { isNew, rev, ...body } = reply;
      if (isNew) tell.emit({ type: 'joined', wid, uid, name: person ? person.user.name : c.user.name });
      return person ? signedIn(c, person.user, person.token, body, 201) : { body };
    }],
    // Only the admin: { role?, money?, gifts?, door?, relation?, side? }. role 'owner' hands the plan over. Everyone may change their own relation and side.
    ['PATCH', '/api/weddings/:id/members/:user', { user: true, wedding: 'view' }, async (c, wid, uid) => {
      const b = c.body, f = {};
      if ('role' in b && ![...ROLES, 'owner'].includes(b.role)) f.role = 'Pick one of the choices';
      for (const k of ['money', 'gifts', 'door']) if (k in b && typeof b[k] !== 'boolean') f[k] = 'Please choose yes or no';
      if ('relation' in b && !RELATIONS.includes(b.relation)) f.relation = 'Pick one from the list';
      if ('side' in b && !SIDES.includes(b.side)) f.side = 'Pick one of the choices';
      check(f);
      return { body: await write(wid, () => c.access(wid, uid === c.user.id && !['role', 'money', 'gifts', 'door'].some((k) => k in b) ? 'view' : 'own'), async ({ wedding, member, rev }) => {
        const m = (await memberOf(wid, uid)) || fail(404, 'We could not find that person.'), next = { ...m }, puts = [], dels = [];
        if (m.role === 'owner' && (('role' in b && b.role !== 'owner') || b.money === false)) fail(400, 'To stop being the admin, first hand the plan over to someone else.');
        if (b.relation) next.relation = b.relation;
        if (b.side) next.side = b.side;
        if ('role' in b && b.role !== m.role) {
          next.role = b.role; next.money = moneyByDefault(b.role);
          if (b.role === 'owner') puts.push(['members', { ...member, role: 'editor', money: 1, rev }]);
        }
        if ('money' in b && next.role !== 'owner') next.money = b.money ? 1 : 0;
        const w = parse(wedding), desk = { ...w.desk };
        for (const k of ['gifts', 'door']) if (k in b) desk[k] = [...(desk[k] || []).filter((x) => x !== uid), ...(b[k] ? [uid] : [])];
        const data = same(desk, { ...w.desk }) ? null : { ...w, desk };
        if (same(m, next)) return { data, reply: { ok: true } };
        if (next.role !== m.role || next.money !== m.money) next.rev = rev;  // their phone then loads everything again
        puts.push(['members', next]);
        // After a handover no older link may open the plan: it could give it back to the old admin.
        if (next.role === 'owner') dels.push(...await rowsOf('invites', { wedding_id: wid }));
        // Someone who may now do or see less could undo it with a link they still have.
        else if (RANK[next.role] < RANK[m.role] || Number(next.money) < Number(m.money)) dels.push(...await linksAbove(wid, uid, next));
        return { data, puts, dels, reply: { ok: true, ...(dels.length ? { linksEnded: dels.length } : {}) } };
      }) };
    }],
    ['DELETE', '/api/weddings/:id/members/:user', { user: true, wedding: 'view' }, async (c, wid, uid) => {
      const self = uid === c.user.id;
      const { ok } = await leave(wid, uid, async () => {
        const a = await c.access(wid, self ? 'view' : 'own');
        if (self && a.member.role === 'owner') fail(400, 'You are the admin, so you cannot leave. Hand the plan over first, or delete it.');
        if (!(await memberOf(wid, uid))) fail(404, 'We could not find that person.');
        return a;
      }, { ended: async () => {  // links they may still hold end too, or they could walk back in
        return self ? linksOf(wid, uid) : allLinks(wid);
      } });
      return { body: { ok } };
    }],
    // A family member lost their phone: a link that lets a new one take their place in this wedding.
    ['POST', '/api/weddings/:id/members/:user/phone', { user: true, wedding: 'own' }, async (c, wid, uid) => lock(wid, async () => {
      await c.access(wid, 'own');
      const m = (await memberOf(wid, uid)) || fail(404, 'We could not find that person.'), u = await db.get('users', uid);
      if (m.role === 'owner') fail(400, 'To move your own phone, open Settings on this phone.');
      const old = (await db.find('invites', { wedding_id: wid })).filter((i) => i.kind === 'phone' && i.user_id === uid);
      return makeInvite(c, wid, { wedding_id: wid, kind: 'phone', role: m.role, name: u?.name || '', relation: m.relation, side: m.side, email: '', phone: '', user_id: uid }, old, false);
    })],

    // ---------- guests: cards by email, and replies ----------
    // { card, guests: [ids], image? }: each guest gets their own name and reply link. The app sends WhatsApp ones itself.
    ['POST', '/api/weddings/:id/send', { user: true, wedding: 'edit', max: 1.2 * 1024 * 1024 }, async (c, wid) => {
      if (!mail.ready) fail(503, 'We cannot send emails yet. Please use WhatsApp.');
      if (!Number(c.user.email_ok)) fail(403, 'Please confirm your own email address first, in Settings.');
      const ids = itemIds(batch(c.body.guests)), cardId = itemIds([c.body.card])[0];
      const image = c.body.image ? readImage(c.body.image, 700 * 1024, 'image') : null;
      const card = visible(c.member, await db.get('items', cardId)), rows = await getAll(ids);
      if (card?.kind !== 'card' || rows.some((r) => r?.kind !== 'guest' || !visible(c.member, r))) fail(404, NOT_FOUND);
      if (hasLink(card.data.heading, card.data.words)) fail(400, 'Please take the web address out of the words. Every guest already gets their own link.');
      if (hasLink(title(parse(c.wedding)))) fail(400, 'Please use names without web addresses.');
      const skipped = [], todo = [];
      for (const r of rows) {
        const g = parse(r), to = readEmail(g.email || '');
        if (!to) skipped.push({ id: r.id, why: 'no email' }); else if (hasLink(g.name)) skipped.push({ id: r.id, why: 'could not send' }); else if (!(await mayMail(to, wid))) skipped.push({ id: r.id, why: 'asked us to stop' }); else todo.push({ r, g, to });
      }
      const { ok, left } = await mailToday(c.user, wid, todo.length);
      for (const x of todo.splice(ok)) skipped.push({ id: x.r.id, why: 'today is full' });
      const w = parse(c.wedding), d = card.data, sent = [], root = appUrl || c.origin;
      // A guest reads the language the family chose for the card.
      const language = CARD_LANGUAGES[d.language] || languageOf(c), say = speakerOf(language), about = { couple: title(w) };
      const subject = { invitation: say.t('You are invited: {couple}', about), update: say.t('News about the wedding of {couple}', about), 'thank you': say.t('Thank you from {couple}', about) }[d.type || 'invitation'];
      await Promise.all(Array.from({ length: 5 }, async () => {
        for (let x; (x = todo.shift());) {
          try {
            await mail.send('card', x.to, { language, name: x.g.name, title: title(w), type: d.type || 'invitation', subject, heading: d.heading || '', words: d.words || '', url: `${root}/rsvp/${x.r.rsvp}`, unsubscribe: `${root}/api/unsubscribe/${x.r.rsvp}`, image: image && { mime: image.mime, base64: image.base64 } });
            sent.push(x.r.id);
          } catch (e) { console.error('card mail failed:', e?.code || e?.name); skipped.push({ id: x.r.id, why: 'could not send' }); }
        }
      }));
      let rev;
      if (sent.length && (d.type || 'invitation') === 'invitation') ({ rev } = await write(wid, () => c.access(wid, 'edit'), async (w2) => ({
        items: (await getAll(sent)).filter((r) => r && !Number(r.deleted)).map((r) => ({ ...r, rev: w2.rev, data: JSON.stringify({ ...parse(r), how: 'email', invitedBy: c.user.name, invitedOn: todayIn(now()) }) })), reply: {},
      })));
      return { body: { sent, skipped, left, ...(rev ? { rev } : {}) } };
    }],
    // Opened from an email, so it is a plain page of its own. The POST also answers the mail app's own "unsubscribe" button.
    ['GET', '/api/unsubscribe/:token', { limit: 'link' }, async (c, token) => {
      const { wedding } = await rsvpGuest(token);
      const say = speakerOf(languageOf(c));
      return page(say, say.t('Stop these emails?'), say.t('You will get no more emails about the wedding of {couple}.', { couple: title(parse(wedding)) }), true);
    }],
    ['POST', '/api/unsubscribe/:token', { limit: 'link', form: true }, async (c, token) => {
      const { row } = await rsvpGuest(token), email = readEmail(parse(row).email || '');
      if (email) await db.put('mail_blocks', { id: sha(`${row.wedding_id}:${email}`), wedding_id: row.wedding_id, reason: 'asked', created: now() });
      const say = speakerOf(languageOf(c));
      return page(say, say.t('Done'), say.t('You will get no more emails about this wedding.'));
    }],
    ['GET', '/api/rsvp/:token', { limit: 'link' }, async (c, token) => { c.take('token', `rsvp:${sha(token)}`); return { body: await rsvpView(await rsvpGuest(token)) }; }],
    ['POST', '/api/rsvp/:token', { limit: 'link' }, async (c, token) => {
      c.take('token', `rsvp:${sha(token)}`);
      const { row: { wedding_id: wid, id } } = await rsvpGuest(token);
      let g;
      const { rev, ...body } = await write(wid, async () => (g = await rsvpGuest(token)), async (w) => {
        const view = await rsvpView(g), reply = rsvpInput(c.body, view);
        return { items: [{ ...g.row, rev: w.rev, data: JSON.stringify({ ...parse(g.row), ...reply }) }], reply: { ...view, reply } };
      });
      tell.emit({ type: 'rsvp', wid, item: id });
      return { body };
    }],
    // A guest's own journey. The same id again changes it.
    ['POST', '/api/rsvp/:token/trips', { limit: 'link' }, async (c, token) => {
      c.take('token', `rsvp:${sha(token)}`);
      const { row: { wedding_id: wid } } = await rsvpGuest(token), id = c.body.id == null ? randomUUID() : itemIds([c.body.id])[0], given = {};
      for (const k of TRIP_FIELDS) if (k in c.body) given[k] = c.body[k];
      let g;
      const { rev, ...body } = await write(wid, async () => (g = await rsvpGuest(token)), async (w) => {
        const old = await db.get('items', id), guest = parse(g.row);
        if (old && (old.user_id !== 'guest' || old.wedding_id !== wid || old.kind !== 'trip' || parse(old).guest !== g.row.id)) fail(404, NOT_FOUND);
        if (!given.name && !(old && !('name' in given))) given.name = guest.name;
        const edit = itemData('trip', given, Boolean(old)), data = old ? { ...parse(old), ...edit } : { ...edit, guest: g.row.id };
        if (!data.date) fail(400, 'Please check the details below.', { date: 'Please choose the day' });
        if (!old) {
          if ((await tripsOf(g.row)).filter((r) => r.user_id === 'guest').length >= MAX_TRIPS) fail(400, 'You can add up to {n} journeys. Please tell the family about the others.', undefined, { n: MAX_TRIPS });
          await room(wid, 1);
        }
        const row = { id, wedding_id: wid, kind: 'trip', user_id: 'guest', data: JSON.stringify(data), rev: w.rev, deleted: 0, rsvp: '' };
        return { items: old && same(parse(old), data) ? [] : [row], added: old ? 0 : 1, reply: { trip: showTrip(row) } };
      });
      tell.emit({ type: 'trip', wid, item: id });
      return { status: 201, body };
    }],
    ['DELETE', '/api/rsvp/:token/trips/:trip', { limit: 'link' }, async (c, token, trip) => {
      c.take('token', `rsvp:${sha(token)}`);
      const { row: { wedding_id: wid } } = await rsvpGuest(token), [id] = itemIds([trip]);
      let g;
      await write(wid, async () => (g = await rsvpGuest(token)), async (w) => {
        const old = (await tripsOf(g.row)).find((r) => r.id === id && r.user_id === 'guest') || fail(404, NOT_FOUND);
        const files = async (table, rows) => rows((await db.find(table, { item_id: id })).filter((x) => x.wedding_id === wid));
        return { items: [{ ...old, rev: w.rev, deleted: 1, data: '{}' }], dels: [...await files('photos', photoRows), ...await files('sounds', soundRows)], added: -1, reply: {} };
      });
      return { body: { ok: true } };
    }],

    // ---------- at the venue: guests at the door, gifts at the desk ----------
    ['GET', '/api/weddings/:id/checkin', { user: true, wedding: 'view' }, async (c, wid) => {
      need(c, 'door');
      const [all, here] = await Promise.all([db.find('items', { wedding_id: wid }), db.find('arrivals', { wedding_id: wid })]), rows = all.filter((r) => !Number(r.deleted));
      const guests = rows.filter((r) => r.kind === 'guest').map((r) => {
        const d = parse(r);
        return { id: r.id, name: d.name, side: d.side || 'both', group: d.group || null, count: d.count ?? 1, status: d.status || 'waiting', coming: d.coming ?? null, attending: d.attending || [], invited: d.invited || [], pass: passOf(r) };
      }).sort(byName);
      return { body: { guests, arrivals: here.map(showArrival), counts: countHere(rows, here) } };
    }],
    // Several phones may work without signal and send later, in any order: the latest tap for a guest and a ceremony counts.
    ['POST', '/api/weddings/:id/checkin', { user: true, wedding: 'view', max: 256 * 1024 }, async (c, wid) => {
      const list = deskList(c.body.entries), t = now();
      return { body: await write(wid, deskAllow(c, wid, 'door'), async ({ rev }) => {
        const [all, here] = await Promise.all([db.find('items', { wedding_id: wid }), db.find('arrivals', { wedding_id: wid })]);
        const rows = all.filter((r) => !Number(r.deleted)), byId = new Map(rows.map((r) => [r.id, r])), byPass = new Map(rows.filter((r) => r.kind === 'guest').map((r) => [passOf(r), r]));
        const now_ = new Map(here.map((x) => [x.id, x])), changed = new Map(), skipped = [];
        list.forEach((e, index) => {
          const text = (v) => (typeof v === 'string' ? v.toLowerCase() : ''), guest = e?.guest ? byId.get(text(e.guest)) : byPass.get(text(e?.pass).replace(/^ar1\./, '')), party = byId.get(text(e?.ceremony));
          const n = e?.n, at = Math.min(Number.isSafeInteger(e?.at) && e.at > 0 ? e.at : t, t);  // a phone's clock may run ahead
          const why = guest?.kind !== 'guest' ? 'guest' : party?.kind !== 'ceremony' ? 'ceremony' : !Number.isInteger(n) || n < 0 || n > 200 ? 'number' : '';
          if (why) return skipped.push({ index, why });
          const id = `${guest.id}:${party.id}`, old = now_.get(id);
          if (old && Number(old.at) >= at) return;
          const row = { id, wedding_id: wid, guest_id: guest.id, ceremony_id: party.id, n, at, user_id: c.user.id };
          now_.set(id, row); changed.set(id, row);
        });
        const items = [...new Set([...changed.values()].map((x) => x.guest_id))].flatMap((id) => {
          const row = byId.get(id), d = parse(row), inside = [...now_.values()].filter((x) => x.guest_id === id && Number(x.n));
          const next = { ...d, arrived: Math.max(0, ...inside.map((x) => Number(x.n))), arrivedAt: inside.map((x) => x.ceremony_id).sort() };
          return same(d, next) ? [] : [{ ...row, rev, data: JSON.stringify(next) }];
        });
        const latest = [...now_.values()];
        return { items, puts: [...changed.values()].map((x) => ['arrivals', x]), reply: { arrivals: latest.map(showArrival), counts: countHere(rows, latest), skipped } };
      }) };
    }],
    ['GET', '/api/weddings/:id/gift-desk', { user: true, wedding: 'view' }, async (c, wid) => {
      need(c, 'gifts');
      const rows = (await db.find('items', { wedding_id: wid })).filter((r) => !Number(r.deleted)), pick = (kind, keys) => rows.filter((r) => r.kind === kind).map((r) => { const d = parse(r); return Object.fromEntries([['id', r.id], ...keys.map((k) => [k, d[k] ?? null])]); });
      return { body: { guests: pick('guest', ['name', 'side', 'group']).sort(byName), ceremonies: pick('ceremony', ['name', 'localName', 'date', 'time']), mine: rows.filter((r) => r.kind === 'gift' && r.user_id === c.user.id).map((r) => ({ id: r.id, data: parse(r) })) } };
    }],
    // One wrong entry never holds up the others that wait on a phone.
    ['POST', '/api/weddings/:id/gift-desk', { user: true, wedding: 'view', max: 512 * 1024 }, async (c, wid) => {
      const uid = c.user.id, list = deskList(c.body.gifts), good = [], wrong = [];
      for (const g of list) {
        const id = typeof g?.id === 'string' ? g.id.toLowerCase() : '';
        if (!UUID.test(id)) fail(400, 'That gift has a wrong id.');
        if (good.some((x) => x.id === id)) continue;
        try { good.push({ id, data: itemData('gift', g.data, false), sent: g.data }); } catch (e) { if (!e.status) throw e; wrong.push({ id, why: 'check', fields: e.fields || {} }); }
      }
      return { status: 201, body: await write(wid, deskAllow(c, wid, 'gifts'), async ({ rev }) => {
        const old = await getAll(good.map((g) => g.id)), saved = [], skipped = [...wrong], items = [];
        let added = 0;
        good.forEach((g, i) => {
          const o = old[i];
          if (!o) { added++; items.push({ id: g.id, wedding_id: wid, kind: 'gift', user_id: uid, data: JSON.stringify(g.data), rev, deleted: 0, rsvp: '' }); return saved.push(g.id); }
          if (o.wedding_id !== wid || o.kind !== 'gift' || o.user_id !== uid) return skipped.push({ id: g.id, why: 'taken' });
          if (Number(o.deleted)) return skipped.push({ id: g.id, why: 'deleted' });
          const was = parse(o), next = { ...was };
          for (const k of Object.keys(g.data)) if (k in g.sent) next[k] = g.data[k];
          if (c.body.fix === true && !same(was, next)) items.push({ ...o, rev, data: JSON.stringify(next) });
          saved.push(g.id);
        });
        if (added) await room(wid, added);
        return { items, added, reply: { saved, skipped } };
      }) };
    }],
    ['DELETE', '/api/weddings/:id/gift-desk/:gift', { user: true, wedding: 'view' }, async (c, wid, gift) => {
      const [id] = itemIds([gift]);
      return { body: await write(wid, deskAllow(c, wid, 'gifts'), async ({ rev }) => {
        const o = await db.get('items', id);
        if (!o || o.wedding_id !== wid || o.kind !== 'gift' || o.user_id !== c.user.id) fail(404, NOT_FOUND);
        if (Number(o.deleted)) return { reply: { ok: true } };
        const [pics, notes] = await Promise.all([db.find('photos', { item_id: id }), db.find('sounds', { item_id: id })]);
        return { items: [{ ...o, rev, deleted: 1, data: '{}' }], dels: [...photoRows(pics), ...soundRows(notes)], added: -1, reply: { ok: true } };
      }) };
    }],
  ];

  // ---------- at the venue ----------
  async function room(wid, more) {  // is there still place in the plan?
    let live = counts.get(wid);
    if (live === undefined) counts.set(wid, live = (await db.find('items', { wedding_id: wid })).filter((r) => !Number(r.deleted)).length);
    if (live + more > LIMITS.itemsPerWedding) fail(400, 'This plan is full. Please delete some things first.');
  }
  const need = (c, what) => { if (!deskOf(c.wedding, c.member)[what]) fail(403, what === 'gifts' ? 'Please ask the admin to let you enter gifts.' : 'Please ask the admin to let you check guests in.'); };
  const deskAllow = (c, wid, what) => async () => { const a = await c.access(wid, 'view'); need(a, what); return a; };
  const deskList = (list) => (!Array.isArray(list) || !list.length ? fail(400, 'There is nothing to save.') : list.length > DESK_BATCH ? fail(400, 'Please save {n} or fewer at a time.', undefined, { n: DESK_BATCH }) : list);
  const byName = (a, b) => (a.name || '').localeCompare(b.name || '');
  // Families that are here, people expected and people here, for each ceremony.
  function countHere(rows, here) {
    const out = {}, guests = rows.filter((r) => r.kind === 'guest').map((r) => ({ id: r.id, d: parse(r) }));
    for (const r of rows) if (r.kind === 'ceremony') {
      const inside = here.filter((x) => x.ceremony_id === r.id && Number(x.n));
      const expected = guests.filter(({ d }) => d.status === 'coming' && (d.attending?.length ? d.attending : d.invited || []).includes(r.id)).reduce((n, { d }) => n + (d.coming ?? d.count ?? 1), 0);
      out[r.id] = { families: inside.length, expected, arrived: inside.reduce((n, x) => n + Number(x.n), 0) };
    }
    return out;
  }
  const showArrival = (x) => ({ guest: x.guest_id, ceremony: x.ceremony_id, n: Number(x.n), at: Number(x.at), by: x.user_id || null });

  // ---------- rules for changing items ----------
  const showComment = (x) => ({ id: x.id, item: x.item_id, by: x.user_id, text: x.body, created: Number(x.created) });
  async function oneInvite(wid, id) { const i = /^[0-9a-f]{64}$/.test(id) ? await db.get('invites', id) : null; return i?.wedding_id === wid ? i : fail(404, BAD_INVITE); }
  const page = (say, head, words, ask) => {
    const safe = (s) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`), big = 'font:600 18px/1.5 system-ui,sans-serif';
    return { type: 'text/html; charset=utf-8', raw: Buffer.from(`<!doctype html><html lang="${say.code}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${safe(head)}</title><body style="margin:0;padding:48px 24px;text-align:center;color:#1B2B2A;background:#EEF3F2"><h1 style="font:400 30px/1.25 Georgia,serif">${safe(head)}</h1><p style="${big}">${safe(words)}</p>${ask ? `<form method="post"><button style="${big};min-height:56px;padding:0 32px;border:0;border-radius:12px;color:#fff;background:#0B4F52">${safe(say.t('Yes, stop them'))}</button></form>` : ''}</body></html>`) };
  };
  // edit = the fields that are sent; row = what is there now, for a change.
  function mayWrite(member, kind, edit, row) {
    if (KINDS[kind].owner) return;  // the row was made by this person, or is new
    if (!isFull(member)) {
      if (member.role !== 'helper' || kind !== 'task' || !row) fail(403, LOOK_ONLY);
      if (Object.keys(edit).some((k) => !['done', 'assignee'].includes(k)) || (edit.assignee && edit.assignee !== member.user_id)) fail(403, 'You can tick this task or take it, but not change it.');
      return;
    }
    if (seesMoney(member)) return;
    if (!seesKind(member, kind)) fail(403, NO_MONEY);
    // A form may send empty cost boxes along; those are left as they are.
    for (const k of Object.keys(edit)) if (isMoney(kind, k)) { if (edit[k] !== null) fail(403, NO_MONEY); delete edit[k]; }
  }
  async function checkPeople(wid, ids) {
    for (const id of new Set(ids.filter(Boolean))) if (!(await memberOf(wid, id))) fail(400, 'That person is not in this plan any more.', { assignee: 'Please choose someone else' });
  }
  // Who finished it and when is written here, never taken from the phone. Also collects what to tell people.
  function stamp(kind, old, data, uid, id, news) {
    if (kind !== 'task' && kind !== 'todo') return data;
    const out = { ...data };
    // Reminders keep out of the quiet hours. The time that is saved, and shown, is the time it really comes.
    if (kind === 'todo' && data.remind && (data.remind !== old.remind || data.due !== old.due)) {
      out.remind = data.remind < REMIND_FROM ? REMIND_FROM : data.remind > REMIND_LAST ? REMIND_LAST : data.remind;
      const today = dayOf(now()), night = 'We do not send reminders from 9:30 at night to 8 in the morning. Please choose another time.';
      if (out.remind !== data.remind && data.due === today && now() >= at(today, out.remind)) fail(400, night, { remind: night });
    }
    if (Boolean(old.done) !== Boolean(data.done)) {
      out.doneAt = data.done ? new Date(now()).toISOString() : null;
      if (kind === 'task') { out.doneBy = data.done ? uid : null; if (data.done) news.done.push({ id, title: data.title }); }
    }
    if (kind === 'task' && data.assignee && data.assignee !== old.assignee && data.assignee !== uid && !data.done) news.assigned.push({ id, title: data.title, to: data.assignee });
    return out;
  }
  function tellTasks(wid, by, news) { for (const type of ['assigned', 'done']) if (news?.[type].length) tell.emit({ type, wid, by, items: news[type] }); }

  const routes = [...own, ...moves.routes, ...photos.routes, ...guestPhotos.routes, ...(notify.routes || []), ...(ai.routes || []), ...(mail.routes || [])]
    .map(([method, path, opts, fn]) => ({ method, path, opts, fn, re: new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`) }));

  return {
    match(method, path) {
      for (const r of routes) { const m = r.method === method && r.re.exec(path); if (m) return { ...r, params: m.slice(1) }; }
      return null;
    },
    session: (token) => readSession(db, token, now()),
    async run(route, c) {
      c.access = (wid, need) => access(wid, c.user, need);
      if (route.opts.wedding) Object.assign(c, await access(route.params[0], c.user, route.opts.wedding));
      return reader.run(languageOf(c), () => route.fn(c, ...route.params));
    },
    // Every hour: what has ended and holds someone's details goes away.
    async sweep() {
      await moves.sweep();
      await deleteRows((await allInvites()).filter((i) => Number(i.expires) < now() - KEEP_INVITES).map((i) => ['invites', i.id]));
      await deleteRows((await db.find('counters', { wedding_id: '' })).filter((x) => Number(x.created) < now() - KEEP_COUNTS).map((x) => ['counters', x.id]));
    },
  };
}
