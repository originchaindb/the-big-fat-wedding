import { KINDS, LIMITS, clean } from './schema.js';
import { dateText, isLanguage, offered, label, language, parts, problem, setLanguage, t, tn, word } from './i18n.js';
import * as art from './art.js';
import { LOOKS, choose, chosen, isLook, mode, setMode } from './look.js';
import { control, details, dropDrafts, fields, form, showErrors, withReply } from './forms.js';
export { fields, form, showErrors, withReply };
export { chosenLanguage, dateText, label, LANGUAGES, language, listText, locale, numberText, parts, problem, t, tn, word } from './i18n.js';

// ---------- html: escapes everything except html`` and html.raw ----------
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v, attr) => v instanceof Html ? v.s : Array.isArray(v) ? v.map((x) => put(x)).join('') : v === null || v === undefined ? ''
  : typeof v === 'boolean' ? (attr ? String(v) : '') : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
// true and false print only as a whole attribute value (aria-pressed="${on}"), so ${x && html`..`} is safe elsewhere.
export function html(parts, ...vals) { return new Html(parts.reduce((s, p, i) => s + put(vals[i - 1], /=["']$/.test(parts[i - 1])) + p)); }
html.raw = (s) => new Html(String(s ?? ''));

// ---------- storage, events ----------
const box = (kind) => ({
  get: (k) => { try { return window[kind].getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null || v === undefined ? window[kind].removeItem(k) : window[kind].setItem(k, v); } catch { /* private mode */ } },
});
export const store = box('localStorage'), brief = box('sessionStorage');
export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
export const refresh = () => emit('change');   // ask the router to draw the page again

let sideNow = 'all';
export const S = {
  user: null, weddings: [], wid: null, wedding: null, role: null, members: [], theme: null, canReset: false,
  photos: null,      // {itemId: [photoId]}, or null when the server keeps no photos
  comments: {},      // {itemId: how many}
  sounds: null,      // voice notes: {itemId: [{id, seconds}]}, or null when the server keeps none
  arrivals: {},      // {guestId: {ceremonyId: people who came}}
  guestPhotos: null, // photos from guests, for planners: {waiting, total}
  can: {},           // {gifts, door}: may I enter gifts, may I check guests in
  unread: 0,         // messages behind the bell
  down: false,       // the internet works, but the server does not answer
  prefs: {}, device: null,
  features: {},      // what the server has set up: {ai, email, push}. Hide a choice whose feature is off
  get side() { return sideNow; },
  set side(v) { sideNow = ['bride', 'groom'].includes(v) ? v : 'all'; if (S.wid) store.set(`side:${S.wid}`, sideNow); },
};
export const canEdit = () => S.role === 'owner' || S.role === 'editor';
export const me = () => S.members.find((m) => m.id === S.user?.id) || null;
export const canMoney = () => canEdit() ? me()?.money !== false && me()?.money !== 0 : !!me()?.money;
// Who may write what: planners everything, helpers tasks, everyone their own private list.
export const canWrite = (kind) => canEdit() || (!!KINDS[kind]?.owner && !!S.role) || (kind === 'task' && S.role === 'helper');

// ---------- network ----------
const native = !!window.Capacitor?.isNativePlatform?.();
export const API_BASE = native ? document.querySelector('meta[name="api-base"]')?.content || '' : '';
let fresh = false, loaded = null;
export class ApiError extends Error { constructor(message, status, fields) { super(message); this.status = status; this.fields = fields; } }

async function send(method, path, body, last) {   // last: the page is closing, so nobody waits for the answer
  const headers = { 'accept-language': language() }, token = native && store.get('token'), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let res, out;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: native ? 'omit' : 'same-origin', cache: 'no-store', signal: stop.signal, keepalive: !!last });
    out = await res.json().catch(() => null);
  } catch {
    S.down = false; emit('net', false);
    throw new ApiError(t('We could not reach the internet. Please check it and try again.'), 0);
  } finally { clearTimeout(timer); }
  S.down = false; emit('net', true);
  if (!res.ok || !out) throw new ApiError(out?.error || t('Something went wrong. Please try again.'), res.ok ? 500 : res.status, out?.fields);
  return out;
}

export async function api(method, path, body) {
  method = method.toUpperCase();
  path = '/api/' + path.replace(/^\/?(api\/)?/, '');
  let out;
  if (path === '/api/logout') await sendRemovals();
  try { out = await send(method, path, body); } catch (e) {
    if (e.status === 401 && S.user && !/^\/api\/(login|start|move)/.test(path)) { signedOut(); emit('signedout'); }
    throw e;
  }
  if (method !== 'GET') afterWrite(method, path, out);
  return out;
}
// Keeps S right whichever page made the call.
function afterWrite(method, path, out) {
  const is = (m, re) => method === m && re.test(path);
  if (out.token && out.user) { if (native) store.set('token', out.token); S.user = out.user; fresh = false; }
  if (is('POST', /^\/api\/logout$/) || is('DELETE', /^\/api\/account$/)) signedOut();
  else if (is('POST', /^\/api\/(weddings|invites\/[^/]+)$/)) { fresh = false; if (out.id) useWedding(out.id); }
  else if (is('DELETE', /^\/api\/weddings\/[^/]+$/) || (S.user && is('DELETE', new RegExp(`/members/${S.user.id}$`)))) { fresh = false; forgetPlan(S.wid); useWedding(null); }
  else if (/^\/api\/weddings\//.test(path)) { if (out.wedding && path.endsWith(S.wid)) { S.wedding = { ...S.wedding, ...out.wedding }; emit('change'); } sync(); }
}
function clear() { sendRemovals(true); base.clear(); ops = []; rev = 0; loaded = null; Object.assign(S, { wedding: null, role: null, members: [], theme: null, photos: null, comments: {}, sounds: null, arrivals: {}, guestPhotos: null, can: {} }); rebuild(); }
// Nothing of a plan stays on a phone whose person is no longer in it.
function forgetPlan(wid) { clearTimeout(keepTimer); vault(null); dropPhotos(); dropDrafts(wid); }
// Check-ins and gifts that never reached the server. They stay when a phone is signed out, and go out when the same person opens the plan here again.
const waitingKeys = () => { try { return Object.keys(localStorage).filter((k) => /^(gift|door):/.test(k)); } catch { return []; } };
export const unsent = () => waitingKeys().reduce((n, k) => { try { const v = JSON.parse(store.get(k)); return n + (Array.isArray(v) ? v.length : v?.id ? (v.gone ? 0 : 1) : Object.keys(v || {}).length); } catch { return n; } }, 0);
export const dropUnsent = () => waitingKeys().forEach((k) => store.set(k, null));
function signedOut() {
  for (const k of ['token', 'wid']) store.set(k, null);
  if (S.wid) store.set(`side:${S.wid}`, null);
  vault(null); dropPhotos(); dropDrafts();
  brief.set('next', null); Object.assign(S, { user: null, weddings: [], wid: null }); sideNow = 'all'; clear(); fresh = true;
}
// The language is kept for the person, on every phone they use. The phone keeps a copy, so the first screen is right too.
export async function chooseLanguage(code) {
  if (!isLanguage(code)) return;
  if (S.user) { await api('PATCH', '/account', { prefs: { language: code } }); S.prefs = { ...S.prefs, language: code }; }
  await setLanguage(code);
}
async function sameLanguage() {
  const theirs = S.prefs.language;
  if (isLanguage(theirs)) await setLanguage(theirs);
  else if (language() !== 'en') { const mine = language(); S.prefs = { ...S.prefs, language: mine }; api('PATCH', '/account', { prefs: { language: mine } }).catch(() => {}); }
}
export function useWedding(id) { S.wid = id; store.set('wid', id); }   // the next page load brings its items

// Makes sure S matches the signed-in person and the chosen wedding. The router calls it before each page.
// A server that is slow or does not answer never hides the plan: the copy on this phone shows first, and the answer is used when it comes.
let asking = null, held = false;   // held: what shows is the copy of this phone
const has = (id) => S.weddings.some((w) => w.id === id), down = (e) => e.status === 0 || e.status >= 500;
const askMe = () => asking ||= api('GET', '/me').then(async (r) => {
  Object.assign(S, { user: r.user, weddings: r.weddings || [], canReset: !!r.canReset, features: r.features || {}, prefs: r.prefs || {}, device: r.device || null, ...(Number.isFinite(r.unread) ? { unread: r.unread } : {}) }); fresh = true;
  if (!S.user) return vault(null);
  vault().then((v) => { if (v && (v.user?.id !== S.user?.id || !has(v.wid))) forgetPlan(v.wid); });
  await sameLanguage();
}).finally(() => { asking = null; });
function caughtUp() {   // the server answered after the copy was shown
  held = false;
  if (!S.user) { signedOut(); emit('signedout'); } else if (!has(S.wid)) emit('route'); else if (loaded) sync();
}
// true: the server answered. false: the copy of this phone shows. It throws when there is neither.
async function orKept(answer, wid) {
  const first = answer.then(() => true, async (e) => { if (!down(e) || !(await fromVault(wid))) throw e; if (e.status) serverDown(); return false; });
  const late = new Promise((ok) => setTimeout(ok, 2500)).then(async () => (await fromVault(wid)) ? false : first);
  late.catch(() => {});
  const got = await Promise.race([first, late]);
  if (!got) { held = true; answer.then(caughtUp, () => {}); }
  return got;
}
const serverDown = () => { S.down = true; emit('net', false); };
export async function ensure() {
  if (!fresh) {
    const answer = askMe();
    if (held && S.user && loaded && loaded === S.wid) { answer.then(caughtUp, () => {}); return; }
    if (!(await orKept(answer))) return;
  }
  if (!S.user) return;
  if (!has(S.wid)) useWedding(has(store.get('wid')) ? store.get('wid') : S.weddings[0]?.id ?? null);
  if (loaded !== S.wid) clear();
  if (S.wid && !loaded) await orKept(pull(true), S.wid);
}

// The last plan this phone saw, so it opens without internet. Reading only; it is removed on sign out.
const db = () => new Promise((ok, no) => { const q = indexedDB.open('big-fat-wedding', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function vault(value) {
  try {
    const d = await db(), t = d.transaction('kv', value === undefined ? 'readonly' : 'readwrite'), o = t.objectStore('kv'), q = value === undefined ? o.get('last') : value === null ? o.clear() : o.put(value, 'last');
    return await new Promise((ok) => { t.oncomplete = () => { d.close(); ok(q.result); }; t.onerror = t.onabort = () => { d.close(); ok(null); }; });
  } catch { return null; }
}
let keepTimer;
const keepCopy = () => { clearTimeout(keepTimer); keepTimer = setTimeout(() => { if (S.user && loaded === S.wid && S.wid) vault({ user: S.user, weddings: S.weddings, wid: S.wid, wedding: S.wedding, role: S.role, members: S.members, photos: S.photos, sounds: S.sounds, arrivals: S.arrivals, guestPhotos: S.guestPhotos, can: S.can, features: S.features, rev, items: [...base.values()].map(({ id, kind, data, rev: v, rsvp }) => ({ id, kind, data, rev: v, rsvp })) }); }, 1500); };
async function fromVault(wid) {   // wid: only this wedding will do, because the server already said who I am
  if (S.user && loaded && loaded === S.wid) return true;
  const v = await vault(), known = !!wid && fresh;
  if (S.user && loaded && loaded === S.wid) return true;
  if (!v?.user || !v.wid || (wid ? v.wid !== wid || v.user.id !== S.user?.id : fresh || (S.wid && S.wid !== v.wid))) return false;
  clear();
  for (const it of v.items) base.set(it.id, wrap(it));
  Object.assign(S, { ...(known ? {} : { user: v.user, weddings: v.weddings, features: { ...v.features, ai: false } }), wid: v.wid, wedding: v.wedding, role: v.role, members: v.members, photos: v.photos, sounds: v.sounds || null, arrivals: v.arrivals || {}, guestPhotos: v.guestPhotos || null, can: v.can || {} });
  rev = v.rev; loaded = v.wid; sideNow = store.get(`side:${v.wid}`) || 'all'; rebuild();
  return true;
}

// ---------- items: what the server has (base), with unsaved changes (ops) on top ----------
const base = new Map(), order = { ceremony: ['date', 'time', 'off'], slot: ['time'], task: ['due'], todo: ['due'], payment: ['date'], trip: ['date', 'time'], performance: ['order'], contact: ['order'] };
let live = new Map(), ops = [], rev = 0, chain = Promise.resolve(), pulling = null;
// Fields sit on the item as well as in .data, so item.name and item.data.name both work.
// The starting plan is stored in English, so each person reads it in their own language. Only sentences of our own are found; words people typed stay as they are.
const OURS = { ceremony: ['name', 'localName', 'about', 'setup'], task: ['title', 'notes'], todo: ['title', 'notes'], outfit: ['name', 'forWhom', 'notes'], item: ['name', 'forWhom', 'notes'], jewel: ['name', 'notes'], booking: ['name'], payment: ['label'] };
const spoken = (it) => {
  if (language() === 'en' || !OURS[it.kind]) return it;
  const own = Object.fromEntries(OURS[it.kind].filter((k) => it.data[k]).map((k) => [k, t(it.data[k])]).filter(([k, v]) => v !== it.data[k]));
  return Object.keys(own).length ? wrap({ ...it, data: { ...it.data, ...own } }) : it;
};
export const stored = (it) => base.get(it?.id)?.data || it?.data || it;   // as it is saved, for reading a kind or a colour from its words
const wrap = (it) => ({ ...it.data, id: it.id, kind: it.kind, rev: it.rev, rsvp: it.rsvp, data: it.data });
function rebuild() {
  live = language() === 'en' ? new Map(base) : new Map([...base].map(([id, it]) => [id, spoken(it)]));
  for (const o of ops) {
    if (o.del) o.del.forEach((id) => live.delete(id));
    for (const it of o.add || []) if (!live.has(it.id)) live.set(it.id, spoken(wrap(it)));
    for (const e of o.edit || []) { const it = live.get(e.id); if (it) live.set(e.id, wrap({ ...it, data: { ...it.data, ...e.data } })); }
  }
}
const queue = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const cmp = (a, b) => a === b ? 0 : a === null || a === undefined || a === '' ? 1 : b === null || b === undefined || b === '' ? -1 : a < b ? -1 : 1;
export function list(kind) {
  const out = [...live.values()].filter((i) => i.kind === kind), keys = order[kind];
  if (kind === 'ceremony' && S.wedding?.date) { const zero = day(S.wedding.date).getTime(), at = (d) => d.date ? Math.round((day(d.date) - zero) / 864e5) : Math.floor(d.off ?? 0); return out.sort((a, b) => at(a.data) - at(b.data) || cmp(a.data.time, b.data.time)); }   // no date yet: its usual place around the wedding day
  return keys ? out.sort((a, b) => keys.reduce((r, k) => r || cmp(a.data[k], b.data[k]), 0)) : out;
}
export const get = (id) => live.get(id);
export const bySide = (items) => S.side === 'all' ? items : items.filter((i) => { const s = i.data ? i.data.side : i.side; return !s || s === 'both' || s === S.side; });

function pull(full) {
  if (pulling && !full) return pulling;
  const wid = S.wid;
  const p = queue(async () => {
    if (wid !== S.wid) return;
    let r = await api('GET', `/weddings/${wid}/sync?since=${full ? 0 : rev}`), all = full;
    if (r.full) all = true;
    else if (!full && ((S.role && r.role !== S.role) || r.rev < rev)) { r = await api('GET', `/weddings/${wid}/sync?since=0`); all = true; }
    if (wid !== S.wid) return;
    const now = () => JSON.stringify([S.wedding, S.role, S.members, S.photos, S.comments, S.unread, S.sounds, S.arrivals, S.guestPhotos, S.can]), was = now();
    if (all) base.clear();
    for (const it of r.items) base.set(it.id, wrap(it));
    for (const id of r.removed || []) base.delete(id);
    Object.assign(S, { wedding: { id: wid, ...r.wedding }, role: r.role, members: r.members || [], ...(r.photos ? { photos: r.photos } : {}), ...(r.comments ? { comments: r.comments } : {}), ...Object.fromEntries(['sounds', 'arrivals', 'guestPhotos', 'can'].filter((k) => r[k]).map((k) => [k, r[k]])), ...(Number.isFinite(r.unread) ? { unread: r.unread } : {}) });
    rev = r.rev;
    if (!loaded) { loaded = wid; const kept = store.get(`side:${wid}`); sideNow = kept || (['bride', 'groom'].includes(S.wedding.side) ? S.wedding.side : 'all'); }
    if (all || r.items.length || r.removed?.length || was !== now()) { rebuild(); emit('change'); keepCopy(); }
  }).finally(() => { if (pulling === p) pulling = null; });
  return pulling = p;
}
export async function sync() {
  if (!S.user || !loaded || loaded !== S.wid) return;
  const wid = S.wid;
  try { await pull(); if (held) { held = false; if (!fresh) askMe().then(caughtUp, () => {}); } } catch (e) {
    if (e.status >= 500) serverDown();
    if (e.status === 404 && wid === S.wid) { fresh = false; forgetPlan(wid); useWedding(null); clear(); toast(t('This plan is no longer shared with you.')); emit('signedout'); }
  }
}

async function write(op, sends, kinds) {
  if (!kinds.every(canWrite)) throw new ApiError(t('You can look at this plan, but not change it.'), 403);
  const wid = S.wid;
  if (!ops.includes(op)) ops.push(op);
  rebuild(); emit('change');
  try {
    await queue(async () => {
      for (const [method, body] of sends) {
        const r = await send(method, `/api/weddings/${wid}/items`, body);
        if (wid !== S.wid) continue;
        for (const it of r.items || []) base.set(it.id, wrap(it));
        for (const id of method === 'DELETE' ? body.ids : []) base.delete(id);
      }
    });
  } catch (e) {
    if (e.status === 401) { signedOut(); emit('signedout'); throw e; }
    if ((down(e) || e.status === 409) && wid === S.wid && await landed(op, e)) return;
    setTimeout(sync, 300); throw e;
  } finally { ops = ops.filter((o) => o !== op); rebuild(); emit('change'); keepCopy(); }
}
// The answer to a save can be lost although the save arrived. So ask the server what it has before saying anything.
const alike = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
async function landed(op, e) {
  const online = navigator.onLine;
  try { await Promise.race([pull(), new Promise((_, no) => setTimeout(no, 10000, e))]); } catch {
    if (online && e.status === 0) throw Object.assign(new ApiError(t('The answer did not come back, so we are not sure this was saved. You can safely try again: nothing is saved twice.'), 0), { unsure: true });
    return false;
  }
  return (op.add || []).every((it) => base.has(it.id)) && (op.edit || []).every((x) => base.has(x.id) && Object.entries(x.data).every(([k, v]) => alike(base.get(x.id).data[k], v))) && (op.del || []).every((id) => !base.has(id));
}
const cut = (a) => Array.from({ length: Math.ceil(a.length / LIMITS.batch) }, (_, i) => a.slice(i * LIMITS.batch, (i + 1) * LIMITS.batch));
const known = (kind, data) => Object.fromEntries(Object.entries(data.data && typeof data.data === 'object' ? data.data : data).filter(([k]) => Object.hasOwn(KINDS[kind].f, k)));
function tidy(kind, data, partial) {
  const r = clean(kind, known(kind, data), partial), first = Object.values(r.errors)[0];
  if (first) throw new ApiError(problem(first), 400, r.errors);
  return r.data;
}
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
// The same thing sent again keeps its ids, so a second try never makes a second copy. ids: the ones a form made for itself.
const sentBefore = new Map(), tried = new Set();
async function create(kind, rows, ids) {
  const data = rows.map((d) => tidy(kind, d, false)), key = JSON.stringify([S.wid, kind, data]);
  ids = sentBefore.get(key) || ids || data.map(uuid);
  const items = data.map((d, i) => ({ id: ids[i], kind, data: d }));
  let left = items;
  if (ids.some((id) => tried.has(id))) {   // the last try had no answer: part of it may be there
    await pull(); left = items.filter((it) => !base.has(it.id));
    const other = items.filter((it) => base.has(it.id) && Object.entries(it.data).some(([k, v]) => !alike(base.get(it.id).data[k], v)));
    if (other.length) await change(other.map(({ id, data: d }) => ({ id, data: d })));
  }
  if (left.length) {
    sentBefore.set(key, ids); for (const id of ids) tried.add(id);
    try { await write({ add: left }, cut(left).map((part) => ['POST', { items: part }]), [kind]); } catch (e) { if (!down(e)) { sentBefore.delete(key); if (left.length <= LIMITS.batch) for (const id of ids) tried.delete(id); } throw e; }
  }
  sentBefore.delete(key); for (const id of ids) tried.delete(id);
  return items.map((i) => get(i.id)).filter(Boolean);
}
async function change(edits) {
  // A sentence of ours that was only shown in another language is not a change.
  const news = (id, data) => { const now = get(id).data, was = base.get(id)?.data; return was ? Object.fromEntries(Object.entries(data).filter(([k, v]) => !(v === now[k] && was[k] !== v && t(was[k]) === v))) : data; };
  const rows = edits.filter((e) => get(e.id)).map((e) => ({ id: e.id, data: tidy(get(e.id).kind, news(e.id, e.data), true) }));
  if (rows.length) await write({ edit: rows }, cut(rows).map((part) => ['PATCH', { items: part }]), rows.map((r) => get(r.id).kind));
}
const tell = async (fn) => { try { return await fn(); } catch (e) { if (!(e instanceof ApiError)) console.error(e); toast(e.unsure ? e.message : e instanceof ApiError ? t('{why} Your change was not saved.', { why: e.message }) : t('Something went wrong. Please try again.')); return null; } };
export const add = (kind, data) => tell(async () => { const out = await create(kind, [data].flat()); return Array.isArray(data) ? out : out[0]; });
export const save = (id, data) => saveMany([{ id, data }]);
export const saveMany = (edits) => tell(async () => { await change(edits); return true; });
export const remove = (ids) => tell(async () => { ids = [ids].flat().filter((id) => get(id)); if (ids.length) await write({ del: ids }, cut(ids).map((part) => ['DELETE', { ids: part }]), ids.map((id) => get(id).kind)); return true; });

// Deletes with a real Undo: the things are hidden at once, and the server is told only when the message with Undo has gone. So their photos, comments, payments and links are all still there after Undo.
const leaving = new Map();   // op → {wid, ids}
export function removeSoon(ids, text) {
  ids = [ids].flat().filter((id) => get(id));
  if (!ids.length) return false;
  if (!ids.every((id) => canWrite(get(id).kind))) { toast(t('You can look at this plan, but not change it.')); return false; }
  const op = { del: ids }; leaving.set(op, { wid: S.wid, ids });
  ops.push(op); rebuild(); emit('change');
  toast(text, { undo: () => { leaving.delete(op); ops = ops.filter((o) => o !== op); rebuild(); emit('change'); },
    gone: () => { if (leaving.delete(op)) tell(() => write(op, cut(ids).map((part) => ['DELETE', { ids: part }]), [])); } });
  return true;
}
function sendRemovals(last) { const all = [...leaving.values()]; leaving.clear(); return Promise.allSettled(all.flatMap(({ wid, ids }) => cut(ids).map((part) => send('DELETE', `/api/weddings/${wid}/items`, { ids: part }, last)))); }
addEventListener('pagehide', () => sendRemovals(true));

// ---------- words, dates and money ----------
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const num = (n) => Number(n) || 0, two = (n) => String(n).padStart(2, '0');
export const fmt = {
  inr: (n) => `${num(n) < 0 ? '-' : ''}₹${Math.abs(Math.round(num(n))).toLocaleString('en-IN')}`,
  lakh: (n) => {
    const a = Math.abs(num(n)), sign = num(n) < 0 ? '-' : '', short = (x) => String(Math.round(x * 100) / 100);
    return a < 99999.5 ? fmt.inr(n) : a / 1e5 < 99.995 ? sign + t('₹{n} L', { n: short(a / 1e5) }) : sign + t('₹{n} Cr', { n: short(a / 1e7) });
  },
  date: (d) => {
    const x = day(d), far = x && Math.abs(fmt.daysTo(d)) > 300;
    if (x && language() !== 'en') return dateText(x, { weekday: 'short', day: 'numeric', month: 'short', ...(far && { year: 'numeric' }) });
    return x ? `${DAYS[x.getDay()]} ${x.getDate()} ${MONTHS[x.getMonth()]}${far ? ` ${x.getFullYear()}` : ''}` : '';
  },
  time: (v) => { const m = /^(\d\d):(\d\d)/.exec(v || ''); return m && language() !== 'en' ? dateText(new Date(2000, 0, 1, +m[1], +m[2]), { hour: 'numeric', minute: '2-digit', hour12: true }) : m ? `${m[1] % 12 || 12}:${m[2]} ${m[1] < 12 ? 'am' : 'pm'}` : ''; },
  daysTo: (d) => { const x = day(d); return x ? Math.round((x - day(fmt.today())) / 864e5) : null; },
  // "3 guests" alone. In a longer sentence use tn('{n} guest is coming', '{n} guests are coming', n).
  plural: (n, one, many = `${one}s`) => tn(`{n} ${one}`, `{n} ${many}`, num(n)),
  today: () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; },
  label,
};

export function headcount(ceremonyId) {
  const out = { invited: 0, coming: 0, waiting: 0, cookFor: 0, jain: 0, nonveg: 0, veg: 0 };
  for (const { data: g } of list('guest')) {
    const asked = !ceremonyId || g.invited?.includes(ceremonyId), size = num(g.count ?? 1);
    const here = g.status === 'coming' && (!ceremonyId || (g.attending?.length ? g.attending.includes(ceremonyId) : asked));
    if (asked) out.invited += size;
    const n = here ? num(g.coming ?? size) : g.status !== 'coming' && g.status !== 'not coming' && asked ? size : 0;
    out[here ? 'coming' : 'waiting'] += n;
    const nonveg = Math.min(num(g.nonveg), n);
    out.nonveg += nonveg; out.jain += Math.min(num(g.jain), n - nonveg);
  }
  out.cookFor = out.coming + out.waiting; out.veg = out.cookFor - out.nonveg - out.jain;
  return out;
}

// Names of groups of costs. They are kept in English; money() gives them in the person's language.
const capital = (v) => (v ? v[0].toUpperCase() + v.slice(1) : '');
export const GROUPS = { 'bride clothes': 'Clothes', 'groom clothes': 'Clothes', 'family clothes': 'Clothes', catering: word('Food'), 'sweets and cake': 'Food', photography: word('Photos and video'), video: 'Photos and video', flowers: word('Venue and decor'), 'tent and furniture': 'Venue and decor', 'lighting and sound': 'Venue and decor', venue: 'Venue and decor', decor: 'Venue and decor' };
// A price from a vendor you are still looking at is a quote, not a cost, until some money is paid.
export const isQuote = (kind, d) => kind === 'vendor' && (d.status || 'looking') === 'looking' && !num(d.paid);
// Everything that can cost money, and the payment records that belong to it.
export const COSTS = ['item', 'outfit', 'jewel', 'vendor', 'booking', 'expense'];
// What is paid and due for one thing: {cost, paid, due, next (the next unpaid payment), list}. Old single values still count.
export function paidFor(item) {
  const d = item.data || item, all = list('payment').filter((p) => p.data.for === item.id), sum = (st) => all.filter((p) => p.data.state === st).reduce((t, p) => t + num(p.data.amount), 0);
  const paid = num(d.paid) + sum('paid'), cost = Math.max(num(d.cost), paid + sum('due')), open = all.filter((p) => p.data.state !== 'paid');
  return { cost, paid, due: cost - paid, next: open[0]?.data || (d.due && cost > paid ? { date: d.due, amount: cost - paid } : null), list: all };
}
export function money() {
  const groups = new Map(), bySide = { bride: 0, groom: 0, both: 0 }, out = { planned: num(S.wedding?.budget), used: 0, paid: 0, due: 0 }, known = new Set();
  const count = (raw, side, cost, paid) => {
    const name = GROUPS[raw.toLowerCase()] || raw, key = name.toLowerCase(), g = groups.get(key) || { key, name: t(name), cost: 0, paid: 0 };
    g.cost += cost; g.paid += paid; groups.set(key, g);
    out.used += cost; out.paid += paid; bySide[side in bySide ? side : 'both'] += cost;
  };
  for (const kind of COSTS) for (const it of list(kind)) {
    known.add(it.id);
    const d = it.data, { cost, paid } = paidFor(it);
    if (!cost || (isQuote(kind, d) && !paid) || (kind === 'booking' && (d.status || 'looking') === 'looking' && !paid)) continue;
    count({ jewel: 'Jewellery', outfit: 'Clothes', booking: 'Priest or officiant' }[kind] || capital((d.category || '').trim()) || 'Other', d.side, cost, paid);
  }
  for (const { data: p } of list('payment')) if (!known.has(p.for) && num(p.amount)) count('Other', 'both', num(p.amount), p.state === 'paid' ? num(p.amount) : 0);
  return { ...out, due: out.used - out.paid, byCategory: [...groups.values()].sort((a, b) => b.cost - a.cost), bySide };
}

// ---------- pictures: silk, swatches and thin line icons (art.js) ----------
export const icon = (name, size = 24) => html.raw(`<svg width="${+size || 24}" height="${+size || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art.iconPath(name)}</svg>`);
export const silk = (colour, opts) => html.raw(art.silk(colour, opts));
// colour: a word, a hex, or an item (its colour, or a colour in its name)
export const swatch = (colour) => { const d = colour?.data ? stored(colour) : colour; return html.raw(art.swatch(d && typeof d === 'object' && !Array.isArray(d) ? d.colour || d.name : d)); };
export const spot = (name) => html.raw(art.spot(name));
// Names in a hero: smaller letters for a long name, so it is never cut in the middle. <h1 style="${nameSize('Lakshmipriyadarshini')}">
export const nameSize = (...names) => { const n = Math.max(0, ...names.flatMap((x) => String(x || '').split(/\s+/)).map((w) => [...w].length)); return n > 11 ? `font-size:min(var(--f44),calc((min(100vw,640px) - 44px)/${(n * 0.6).toFixed(1)}))` : ''; };
export const spotFor = (item) => art.spotFor(item?.data ? { ...item, ...stored(item), data: stored(item) } : item);
// Older names. They never draw a cartoon: scene is silk, outfitArt a swatch, marigold a step mark.
export const scene = (name, theme) => silk(theme && theme !== S.theme ? theme : null);
export const sceneFor = (ceremony) => art.sceneFor(ceremony?.data ? stored(ceremony) : ceremony, S.theme?.faith);
export { sceneFor as ceremonyKind };
export const outfitArt = swatch;
export const marigold = (size = 52, tone = 'done') => { const px = +size || 52; return html.raw(`<svg class="step-mark ${tone === 'bud' ? 'later' : tone === 'next' ? 'now' : 'done'}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${tone === 'done' ? '<path d="M8 12.300l2.800 2.800L16 9.500"/>' : tone === 'next' ? '<circle class="dot-in" cx="12" cy="12" r="3.500"/>' : ''}</svg>`); };

// ---------- every page of the app: navigation, the All page and search all read this ----------
// [path, name, picture (art spot), icon, group, who may open it, other words people may look for]
const faithIs = (re) => re.test(S.theme?.faith || '');
// The English word, also used to choose a role. Show it with t(officiant()).
export const officiant = () => faithIs(/muslim/i) ? 'Qazi' : faithIs(/sikh/i) ? 'Granthi' : faithIs(/christ/i) ? 'Priest' : faithIs(/buddh/i) ? word('Monk') : faithIs(/hindu|jain|lingayat/i) ? 'Purohit' : word('Officiant');
export const PAGES = [
  ['/', 'Home', 'home', 'home', '', 'all'],
  ['/my', 'My list', 'my', 'my', 'Plan', 'all', 'personal private tasks to do mine'], ['/checklist', 'Wedding list', 'checklist', 'checklist', 'Plan', 'all', 'tasks checklist to do shared'], ['/ceremonies', 'Ceremonies', 'ceremonies', 'ceremonies', 'Plan', 'all', 'events functions haldi mehendi sangeet nikah reception'], ['/calendar', 'Calendar', 'calendar', 'calendar', 'Plan', 'all', 'dates month'], ['/today', 'On the day', 'today', 'sun', 'Plan', 'all', 'today now next schedule'], ['/sangeet', 'Sangeet', 'sangeet', 'music', 'Plan', 'all', 'dance song performance practice running order'], ['/help-now', 'Emergency numbers', 'help-now', 'sos', 'Plan', 'all', 'doctor driver electrician help now 112 ambulance police fire hospital'], ['/after', 'After the wedding', 'after', 'heart', 'Plan', 'all', 'marriage certificate registration registrar name change return rentals thank you'],
  ['/guests', 'Guests', 'guests', 'guests', 'People', 'edit', 'invited rsvp reply families'], ['/family', 'Family', 'family', 'family', 'People', 'all', 'team admin invite helpers roles'], ['/vendors', 'Vendors', 'vendors', 'vendors', 'People', 'edit', 'caterer photographer decorator venue shops'], ['/purohit', officiant, 'purohit', 'lamp', 'People', 'edit', 'purohit pandit priest qazi granthi puja'], ['/seating', 'Tables and rooms', 'seating', 'seat', 'People', 'edit', 'seating hotel stay'], ['/travel', 'Travel and pickups', 'travel', 'train', 'People', 'edit', 'arrival departure train flight bus car driver station airport'], ['/checkin', 'Guest check-in', 'checkin', 'qr', 'People', 'door', 'scan qr arrived count gate welcome'], ['/tree', 'Family tree', 'tree', 'tree', 'People', 'edit', 'relatives parents cousins uncles aunts not invited'],
  ['/cards', 'Wedding cards', 'cards', 'cards', 'People', 'edit', 'invitation send whatsapp card'],
  ['/dress', 'Dress', 'dress', 'dress', 'Shopping', 'edit', 'clothes saree lehenga sherwani outfit fitting tailor'], ['/jewellery', 'Jewellery', 'jewellery', 'jewellery', 'Shopping', 'edit', 'gold silver ornaments'], ['/shopping', 'Shopping', 'shopping', 'shopping', 'Shopping', 'edit', 'things to buy items'], ['/food', 'Food', 'food', 'food', 'Shopping', 'all', 'menu catering dishes meals'], ['/gifts', 'Gifts', 'gifts', 'gifts', 'Shopping', 'edit', 'thank you presents cash'],
  ['/budget', 'Budget', 'budget', 'budget', 'Money', 'money', 'money cost spend'], ['/payments', 'Payments', 'payments', 'receipt', 'Money', 'money', 'paid due advance receipt'], ['/quotes', 'Compare quotes', 'quotes', 'scales', 'Money', 'money', 'price offers vendors per plate choose'], ['/shagun', 'Gift register', 'shagun', 'gifts', 'Money', 'gifts', 'shagun cash envelope upi gold venue entry'],
  ['/photos', 'Photos', 'photos', 'photos', 'Memories and ideas', 'all', 'album pictures finished work'], ['/guest-photos', 'Guest photos', 'guest-photos', 'camera', 'Memories and ideas', 'all', 'qr share pictures from guests approve'], ['/notes', 'Notes', 'notes', 'note', 'Memories and ideas', 'edit', 'remember ideas songs'], ['/explore', 'Traditions', 'explore', 'map', 'Memories and ideas', 'all', 'state city customs ideas'], ['/themes', 'Themes', 'themes', 'themes', 'Memories and ideas', 'all', 'colours theme look silk dark'],
  ['/ask', 'Ask AI', 'ask', 'ask', 'Help', 'ai', 'question ai helper'], ['/notifications', 'Reminders', 'notifications', 'bell', 'Help', 'all', 'messages alerts notifications inbox'], ['/devices', 'My phones', 'devices', 'device', 'Help', 'all', 'devices sign out logout'], ['/move', 'Move to a new phone', 'move', 'move', 'Help', 'all', 'change phone recovery code'], ['/settings', 'Settings', 'settings', 'settings', 'Help', 'all', 'names date account language delete'], ['/help', 'Help', 'help', 'help', 'Help', 'all', 'questions how to support'],
].map(([path, name, picture, pic, group, need, words = '']) => ({ path, get name() { return t(typeof name === 'function' ? name() : name); }, get groupName() { return t(group); }, picture, icon: pic, group, need, words, key: path.slice(1) || 'home' }));
export const canOpen = (need) => { const p = typeof need === 'string' ? need : need?.need; return p === 'edit' ? canEdit() : p === 'money' ? canMoney() : p === 'gifts' ? (canEdit() && canMoney()) || !!S.can.gifts : p === 'door' ? canEdit() || !!S.can.door : p === 'ai' ? !!S.features.ai && S.role !== null : true; };
export const pagesNow = () => PAGES.filter(canOpen);
const HUBS = { plan: ['/my', '/checklist', '/ceremonies', '/calendar'], people: ['/guests', '/family', '/vendors', '/purohit'] };
export const hubOf = (key) => Object.keys(HUBS).find((h) => HUBS[h].includes(`/${key}`)) || null;
export const hubPages = (name) => pagesNow().filter((p) => HUBS[name].includes(p.path));
// The tabs of Plan or People. The app puts them under the heading by itself; call this only to place them somewhere else.
export const hub = (name, tab) => html`<nav class="hub" aria-label="${name === 'plan' ? t('Plan') : t('People')}">${hubPages(name).map((p) => html`<a href="${p.path}" ${p.key === tab && html`aria-current="page"`}>${p.name}</a>`)}</nav>`;

// The name families say comes first ("Haldi"), the plain meaning goes under it.
export function ceremonyName(c) {
  const d = c?.data || c, own = (d?.localName || '').replace(/\s*\([^)]*\)?/g, '').trim();
  const one = own.split(/\s*\/\s*/)[0];   // "Sagai / Nichayathartham": the first is enough for a title, the form shows both
  return (one.length > 34 ? one.split(/\s*[,;]\s*/)[0] : one) || d?.name || '';
}
export const ceremonyMeaning = (c) => { const name = (c?.data || c)?.name || ''; return name.toLowerCase() === ceremonyName(c).toLowerCase() ? '' : name; };

// Voice notes of one item: [{id, seconds}]. voice.js records and plays them.
export const soundsOf = (itemId) => S.sounds?.[itemId] || [];

// Where one thing lives.
export function hrefOf(item) {
  const own = { task: 'task', guest: 'guest', vendor: 'vendor', outfit: 'outfit', note: 'note', ceremony: 'ceremony', card: 'card', payment: 'payment', jewel: 'jewellery', item: 'shopping', gift: 'gifts' }[item.kind];
  return own ? `/${own}/${item.id}` : item.kind === 'dish' && item.data?.ceremony ? `/food/${item.data.ceremony}` : item.kind === 'slot' && item.data?.ceremony ? `/ceremony/${item.data.ceremony}` : { booking: '/purohit', dish: '/food', expense: '/budget', todo: '/my', quote: '/quotes', trip: '/travel', performance: '/sangeet', relative: '/tree', contact: '/help-now' }[item.kind] || '/';
}

// ---------- people ----------
// member: a member, a member's id, a plain name, or nothing for "no one yet".
const letters = (name) => { const w = name.replace(/\b(and|the|family|aunty|uncle)\b|[&().]/gi, ' ').trim().split(/\s+/).filter(Boolean); return (w.length ? w : [name]).slice(0, 2).map((x) => [...x][0]).join('').toUpperCase(); };
export function avatar(member, size = 42) {
  const m = typeof member === 'string' ? S.members.find((x) => x.id === member) || { name: member } : member, name = (m?.name || '').trim(), px = Math.max(20, +size || 42);
  return html`<span class="avatar ${!name && 'none'}" style="width:${px}px;height:${px}px;font-size:${Math.round(px * 0.35)}px" aria-hidden="true">${name ? letters(name) : icon('user', Math.round(px * 0.5))}</span>`;
}
export const memberName = (id) => S.members.find((m) => m.id === id)?.name || '';
// Asks who does a task, saves it, and answers with the new person (or undefined when closed).
export function assignPicker(task) {
  const job = get(task.id) || task, d = job.data || job, mine = S.user?.id;
  if (!canEdit()) return canWrite('task') && (!d.assignee || d.assignee === mine) ? save(job.id, { assignee: d.assignee ? null : mine }).then((ok) => { if (ok) toast(d.assignee ? t('Given back') : t('This is yours now')); return ok ? (d.assignee ? null : mine) : undefined; }) : Promise.resolve(undefined);
  return new Promise((done) => {
    let out, giving = false;
    const people = [...S.members].filter((m) => m.role !== 'viewer').sort((a, b) => (b.id === mine) - (a.id === mine) || a.name.localeCompare(b.name));
    const open = (id) => list('task').filter((x) => x.data.assignee === id && !x.data.done).length;
    const s = sheet({ title: t('Who will do this?'), body: html`<p class="muted">${d.title}</p><div class="list">${people.map((m) => html`<button class="row" type="button" data-pick="${m.id}" aria-pressed="${m.id === d.assignee}">${avatar(m, 44)}<span class="row-main"><span class="row-title">${m.id === mine ? t('{name} (you)', { name: m.name }) : m.name}</span><span class="row-sub">${open(m.id) ? tn('{n} task to do', '{n} tasks to do', open(m.id)) : t('Nothing to do yet')}</span></span><span class="tick">${icon('check', 16)}</span></button>`)}
        ${(d.assignee || d.who) && html`<button class="row" type="button" data-pick="">${avatar(null, 44)}<span class="row-main"><span class="row-title">${t('No one yet')}</span></span></button>`}</div>
        <form data-other class="field"><label for="who-else">${t('Someone who is not in the app')}</label><div class="flex"><input id="who-else" name="who" maxlength="160" autocomplete="off" placeholder="${t('Their name')}" value="${d.assignee ? '' : d.who}"><button class="btn soft small" type="submit">${t('Give')}</button></div></form>`,
    onReady(root, close) {
      const give = async (data, who) => { giving = true; close(); const before = { assignee: d.assignee || null, who: d.who || null }; if (await save(job.id, data)) { out = data.assignee; toast(who ? t('Given to {name}', { name: who }) : t('No one is doing this now'), { undo: () => save(job.id, before) }); } done(out); done = () => {}; };
      root.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) give({ assignee: b.dataset.pick || null, who: null }, memberName(b.dataset.pick)); });
      root.querySelector('[data-other]').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const who = e.target.elements.who.value.trim(); if (who) give({ assignee: null, who }, who); });
    } });
    s.root.addEventListener('close', () => { if (!giving) done(undefined); });
  });
}
const digits = (phone) => { const d = String(phone || '').replace(/[^\d+]/g, ''); return d.startsWith('+') ? d.slice(1) : d.length === 10 ? `91${d}` : d.length === 11 && d[0] === '0' ? `91${d.slice(1)}` : d.replace(/^00/, ''); };
export const telHref = (phone) => `tel:+${digits(phone)}`;
export const whatsappHref = (phone, text = '') => `https://wa.me/${digits(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export function call(phone) { if (!digits(phone)) return toast(t('There is no phone number yet.')); location.href = telHref(phone); }
export function whatsapp(phone, text) { const w = window.open(whatsappHref(phone, text), '_blank'); if (w) w.opener = null; }   // no number: WhatsApp asks whom to send to
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const box = document.createElement('textarea'), host = top() || document.body;
    box.value = text; box.style.cssText = 'position:fixed;opacity:0'; host.append(box); box.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } box.remove();
    if (!ok) { toast(t('That could not be copied. Please press and hold the words to copy them.')); return false; }
  }
  toast(t('Copied')); return true;
}
const base64 = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
// Opens the phone's share sheet with a picture. Answers 'shared', 'stopped' (closed by the person) or 'saved' (downloaded, where sharing is not possible).
export async function shareImage(blob, text = '', name = 'big-fat-wedding.png') {
  const cap = window.Capacitor?.Plugins;
  try {
    if (native && cap?.Share && cap?.Filesystem) { const { uri } = await cap.Filesystem.writeFile({ path: name, data: await base64(blob), directory: 'CACHE' }); await cap.Share.share({ text, files: [uri] }); return 'shared'; }
    const file = new File([blob], name, { type: blob.type || 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return 'shared'; }
  } catch (e) { if (e.name === 'AbortError' || /cancel/i.test(e.message)) return 'stopped'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t('The picture is saved in your downloads.'));
  return 'saved';
}

// ---------- photos ----------
const pictures = new Map(), BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
function dropPhotos() { for (const u of pictures.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u); pictures.clear(); }
// The address of a photo. The phone apps must send their key with it, so there the picture appears a moment later.
export function photoUrl(pid, thumb) {
  const path = `/api/photos/${encodeURIComponent(pid)}${thumb ? '?thumb=1' : ''}`;
  if (!native) return path;
  if (!pictures.has(path)) {
    pictures.set(path, BLANK);
    fetch(API_BASE + path, { headers: { authorization: `Bearer ${store.get('token')}` } }).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => {
      const url = URL.createObjectURL(b); pictures.set(path, url);
      for (const i of document.querySelectorAll('img[data-photo-src]')) if (i.dataset.photoSrc === path) i.src = url;
      emit('change');
    }).catch(() => pictures.delete(path));
  }
  return pictures.get(path);
}
export const photosOf = (itemId) => S.photos?.[itemId] || [];
export const photoImg = (pid, { thumb = true, alt = '', cls = '' } = {}) => html`<img class="${cls}" src="${photoUrl(pid, thumb)}" data-photo-src="/api/photos/${encodeURIComponent(pid)}${thumb ? '?thumb=1' : ''}" alt="${alt}" loading="lazy" decoding="async">`;
// Photo tiles for one item. Tap to see it large. add: show "Add photo" to people who may.
export function photoStrip(itemId, { add: adding = false } = {}) {
  const kind = get(itemId)?.kind, may = adding && S.photos && (canEdit() || (kind && canWrite(kind))), ids = photosOf(itemId);
  return (ids.length > 0 || may) && html`<div class="photos">${ids.map((pid, i) => html`<button class="photo" type="button" data-act="app-photo" data-id="${pid}" data-item="${itemId}" aria-label="${t('Open photo {n}', { n: i + 1 })}">${photoImg(pid)}</button>`)}${may && ids.length < 12 && html`<button class="photo add" type="button" data-act="app-photo-add" data-id="${itemId}">${icon('camera', 26)}<span>${t('Add photo')}</span></button>`}</div>`;
}
async function shrink(file, side, most) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, side / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
  for (let q = 0.84; q > 0.2; q -= 0.12) { const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b && b.size <= most) return base64(b); }
  throw new ApiError(t('That photo is too large. Please try another one.'), 0);
}
export const pickPhotos = (many = true) => new Promise((done) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = many; i.hidden = true; document.body.append(i);
  i.onchange = () => { done([...i.files]); i.remove(); }; i.oncancel = () => { done([]); i.remove(); }; i.click();
});
// Lets the person choose photos (or uses the files given) and adds them to an item. Answers with how many were saved.
export async function addPhoto(itemId, files) {
  const chosen = (files || await pickPhotos()).slice(0, Math.max(0, 12 - photosOf(itemId).length)), wid = S.wid;
  let saved = 0;
  if (chosen.length) toast(chosen.length > 1 ? tn('Adding {n} photo', 'Adding {n} photos', chosen.length) : t('Adding the photo'));
  for (const f of chosen) try {
    let image, thumb;
    try { [image, thumb] = [await shrink(f, 1280, 690e3), await shrink(f, 320, 58e3)]; } catch (e) { throw e instanceof ApiError ? e : new ApiError(t('We could not open that picture. Please choose a photo.'), 0); }
    const r = await api('POST', `/weddings/${wid}/photos`, { item: itemId, image, thumb }); saved++;
    const pid = r.id || r.photo?.id;
    if (pid && wid === S.wid) { S.photos = { ...S.photos, [itemId]: [...new Set([...photosOf(itemId), pid])] }; emit('change'); }
  } catch (e) { if (!(e instanceof ApiError)) console.error(e); toast(e instanceof ApiError ? e.message : t('That photo was not added. Please try again.')); return saved; }
  if (saved) toast(saved > 1 ? tn('{n} photo added', '{n} photos added', saved) : t('Photo added'));
  return saved;
}
function viewPhoto(pid, itemId) {
  const ids = photosOf(itemId).length ? photosOf(itemId) : [pid], item = get(itemId);
  let at = Math.max(0, ids.indexOf(pid));
  const s = sheet({ title: item?.data.title || item?.data.name || t('Photo'), body: html`<div data-stage></div>` }), stage = s.root.querySelector('[data-stage]');
  const draw = () => { stage.innerHTML = html`${photoImg(ids[at], { thumb: false, cls: 'photo-full', alt: t('Photo') })}<div class="flex" style="margin-top:12px">${ids.length > 1 && html`<button class="icon-btn soft" type="button" data-step="-1" aria-label="${t('Photo before')}">${icon('back')}</button><span class="grow center muted">${t('{at} of {all}', { at: at + 1, all: ids.length })}</span><button class="icon-btn soft" type="button" data-step="1" aria-label="${t('Next photo')}">${icon('next')}</button>`}${item && canWrite(item.kind) && html`<button class="btn link small" type="button" data-drop>${icon('trash', 20)}${t('Delete photo')}</button>`}${item && html`<button class="btn link small" type="button" data-report>${t('Report')}</button>`}</div>`; };
  draw();
  s.root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-step]');
    if (b) { at = (at + +b.dataset.step + ids.length) % ids.length; draw(); s.root.querySelector(`[data-step="${b.dataset.step}"]`)?.focus(); }
    if (e.target.closest('[data-report]')) return report('photo', ids[at]);
    if (e.target.closest('[data-drop]') && await confirmSheet({ title: t('Delete this photo?'), body: t('It will be gone for everyone. You cannot undo this.'), yes: t('Delete') })) try {
      await api('DELETE', `/photos/${ids[at]}`);
      S.photos = { ...S.photos, [itemId]: photosOf(itemId).filter((x) => x !== ids[at]) }; emit('change'); s.close(); toast(t('Photo deleted')); sync();
    } catch (err) { toast(err instanceof ApiError ? err.message : t('That did not work. Please try again.')); }
  });
}

// ---------- small joys ----------
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
// Finishing something: the tick draws itself. The router then folds the row away. from: the tick, or a button that holds it
export function celebrate(from) {
  const tick = from?.matches?.('.tick') ? from : from?.querySelector?.('.tick');
  if (tick && !tick.classList.contains('on')) tick.classList.add('on', 'just');
  navigator.vibrate?.(10);
}
export function ring(pct, size = 64, text) {   // text: what to write inside. Leave it out for the percentage, false for nothing
  const p = Math.max(0, Math.min(100, Math.round(num(pct)))), px = +size || 64, w = Math.max(4, Math.round(px * 0.11));
  return html`<span class="ring ${p === 100 ? 'full' : ''}" role="img" aria-label="${t('{n} percent', { n: p })}" style="width:${px}px;height:${px}px"><svg width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" fill="none" stroke-width="${w}" aria-hidden="true"><circle class="t" cx="${px / 2}" cy="${px / 2}" r="${(px - w) / 2}"/>${p > 0 && html`<circle class="v" cx="${px / 2}" cy="${px / 2}" r="${(px - w) / 2}" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - p}" stroke-linecap="round"/>`}</svg>${text !== false && html`<span style="font-size:${Math.max(12, Math.round(px * 0.27))}px">${text ?? `${p}%`}</span>`}</span>`;
}
// The add sheet. tab: guest, task, outfit, item, note, vendor, payment, todo. preset: values to start with, such as {ceremony: id}
export const openAdd = (tab, preset) => import('./add.js').then((m) => m.openAdd(tab, preset)).catch((e) => { console.error(e); toast(t('That did not open. Please check your internet.')); });
const voice = (fn) => import('./voice.js').then(fn);
export const report = (kind, id) => import('./report.js').then((m) => m.report(kind, id)).catch((e) => { console.error(e); toast(t('That did not open. Please check your internet.')); });
// Buttons that work on every page.
export const appActions = {
  'app-add': (el) => openAdd(el.dataset.id), 'app-photo': (el) => viewPhoto(el.dataset.id, el.dataset.item), 'app-photo-add': (el) => addPhoto(el.dataset.id), 'app-call': (el) => call(el.dataset.id), 'app-whatsapp': (el) => whatsapp(el.dataset.id, el.dataset.text),
  'app-look': (el) => pickLook(el.dataset.id), 'app-mode': (el) => { setMode(el.dataset.id); refresh(); },
  'app-voice': (el) => voice((m) => m.play(el.dataset.id, +el.dataset.seconds)), 'app-voice-add': (el) => voice((m) => m.add(el.dataset.id)), 'app-voice-drop': (el) => voice((m) => m.drop(el.dataset.id, el.dataset.item)),
  'app-report': (el) => report(el.dataset.kind, el.dataset.id),
  'app-language': (el) => chooseLanguage(el.value),
  'app-hint': (el) => { store.set(`hint:${el.dataset.id}`, '1'); refresh(); },
};

// ---------- shared pieces ----------
export const chosenIn = (el) => (el.matches('select') ? el.value : el.dataset.id);   // for ui.which
const act = (a, id) => html`data-act="${a}" ${id !== undefined && id !== null ? html`data-id="${id}"` : ''}`;
export const lookNow = () => { const w = S.wedding ? S.wedding.theme || 'peacock' : chosen(); return isLook(w) || w === 'tradition' ? w : 'own'; };
async function pickLook(id) {
  if (!S.wid) { choose(id); return refresh(); }
  const before = S.wedding.theme || null, dress = (w) => api('PATCH', `/weddings/${S.wid}`, { theme: w });
  if (id === lookNow() || id === 'own') return;
  await dress(id); emit('look');
  toast(id === 'tradition' ? t('Everyone in the plan now sees your tradition’s colours') : t('Everyone in the plan now sees {look}', { look: t(LOOKS.find((l) => l[0] === id)[1]) }), { undo: () => dress(before).then(() => emit('look')).catch((e) => toast(e.message)) });
}
export const ui = {
  // Search, Ask and the bell. ui.head adds them to every page without a back button.
  topbar: () => S.user && S.wedding && html`<div class="topbar no-print"><a class="icon-btn" href="/search" aria-label="${t('Search')}">${icon('search')}</a>${canOpen('ai') && html`<a class="icon-btn" href="/ask" aria-label="${t('Ask AI')}">${icon('ask')}</a>`}<a class="icon-btn" href="/notifications" aria-label="${S.unread ? tn('Reminders, {n} new', 'Reminders, {n} new', S.unread) : t('Reminders')}">${icon('bell')}${S.unread > 0 && html`<span class="dot" aria-hidden="true">${S.unread > 99 ? '99+' : S.unread}</span>`}</a></div>`,
  head: ({ title, sub, back: to, action, tone }) => {
    const longest = language() === 'en' ? 0 : Math.max(...String(title).split(/\s+/).map((w) => w.length));
    const back = !hubOf(location.pathname.split('/')[1]) && to, show = action && (action.icon || canEdit() || action.any), short = (action?.label || '').length <= 8;
    if (back) return html`<header class="head bar-head ${String(title).length > 40 && 'long'}"><div class="head-row"><a class="icon-btn back" href="${typeof back === 'string' ? back : '/'}" data-act="app-back" aria-label="${t('Back')}">${icon('back')}</a><div class="head-title"><h1 tabindex="-1">${title}</h1>${sub && html`<p>${sub}</p>`}</div>${show ? short ? html`<button class="head-act" type="button" ${act(action.act, action.id)}>${action.label}</button>` : html`<button class="icon-btn dark" type="button" ${act(action.act, action.id)} aria-label="${action.label}">${icon(action.icon || 'plus')}</button>` : html`<span class="head-gap"></span>`}</div></header>`;
    return html`<header class="head main-head ${tone || ''} ${String(title).length > 12 && 'long'}"><div class="head-row"><h1 tabindex="-1" ${longest > 7 && html`style="font-size:${longest > 11 ? 1.25 : 1.4375}rem"`}>${title}</h1>${ui.topbar()}</div>${(sub || show) && html`<div class="head-sub">${sub && html`<p>${sub}</p>`}${show && html`<button class="head-act" type="button" ${act(action.act, action.id)}>${icon(action.icon || 'plus', 20)}${action.label}</button>`}</div>`}</header>`; },
  // One field by hand. See docs/design.md. fields.wire(root) makes it work, fields.value(root, name) reads it.
  field: (spec) => control(spec),
  // Every filled field of an item, in the same groups as its form.
  details: (item, opts) => details(item, opts),
  // The silk chooser. It saves by itself.
  looks: () => {
    const own = S.wedding?.traditionId && S.theme, now = lookNow(), may = !S.wid || canEdit(), colours = own && (S.theme.decor?.colours || []);
    const one = (id, name, sub, colour) => html`<button class="look" type="button" data-act="app-look" data-id="${id}" aria-pressed="${now === id}" ${!may && 'disabled'}><span class="look-silk">${silk(colour)}</span><span class="look-name"><b>${name}</b><small>${sub}</small></span></button>`;
    return html`<div class="looks" role="group" aria-label="${t('Theme')}">${LOOKS.map(([id, name, sub]) => one(id, t(name), t(sub), id))}${own && colours.length > 1 && !(S.wedding.theme || '').includes('--') && one('tradition', t('Our tradition'), S.theme.name, colours)}${now === 'own' && one('own', t('Our own colours'), t('Mixed by you'), colours)}</div>${!may && html`<p class="hint">${t('The planners of this wedding choose the theme.')}</p>`}`;
  },
  modes: () => ui.tabs([['auto', t('Same as phone')], ['light', t('Light')], ['dark', t('Dark')]], mode(), 'app-mode', { label: t('Light or dark') }),
  // Works by itself on every page, signed in or not. The name of the field stays readable for someone who opened the wrong language.
  languages: () => offered().length < 2 ? '' : html`<div class="field"><label for="app-lang">${language() === 'en' ? 'Language' : `${t('Language')} (Language)`}</label><select id="app-lang" data-change="app-language">${offered().map((l) => html`<option value="${l.code}" lang="${l.code}" ${l.code === language() && 'selected'}>${l.name}</option>`)}</select></div>`,
  // picture: a name for spot()
  empty: ({ title, text, action, picture = 'empty' }) => html`<div class="empty">${spot(picture)}<h2>${title}</h2>${text && html`<p>${text}</p>`}${action && (action.href
    ? html`<a class="btn" href="${action.href}">${action.label}</a>` : html`<button class="btn" type="button" ${act(action.act, action.id)}>${action.label}</button>`)}</div>`,
  error: ({ title = t('This did not open'), text = t('Please try again in a moment.'), picture = 'offline', label = t('Try again'), act: a = 'app-retry' } = {}) => ui.empty({ title, text, picture, action: { label, act: a } }),
  // One line of help, shown until the person closes it. key: any short name
  hint: (key, text) => !store.get(`hint:${key}`) && html`<div class="hintline"><span>${text}</span><button class="icon-btn" type="button" data-act="app-hint" data-id="${key}" aria-label="${t('Close this tip')}">${icon('close', 20)}</button></div>`,
  picture: (name) => spot(name),
  // A picture with a name under it, for shortcuts.
  place: ({ href, act: a, id, name, picture }) => href ? html`<a class="place" href="${href}">${spot(picture)}<span>${name}</span></a>` : html`<button class="place" type="button" ${act(a, id)}>${spot(picture)}<span>${name}</span></button>`,
  // Faces in a row to filter by person. people: members. current: an id, or 'all'
  faces: (people, current, a, all = t('Everyone')) => html`<div class="faces" role="group" aria-label="${t('Choose a person')}">${all && html`<button type="button" ${act(a, 'all')} aria-pressed="${current === 'all'}"><span class="avatar all" style="width:52px;height:52px" aria-hidden="true">${t('All').length > 4 ? icon('guests', 22) : t('All')}</span><span>${all}</span></button>`}${people.map((m) => html`<button type="button" ${act(a, m.id)} aria-pressed="${m.id === current}">${avatar(m, 52)}<span>${m.name.split(' ')[0]}</span></button>`)}</div>`,
  bar: (pct, tone) => { const p = Math.max(0, Math.min(100, Math.round(num(pct)))); return html`<div class="bar ${tone || ''}" role="img" aria-label="${t('{n} percent', { n: p })}"><i style="width:${p}%"></i></div>`; },
  chip: (text, tone) => html`<span class="chip ${({ done: 'leaf', green: 'leaf', good: 'leaf', ok: 'leaf', wait: 'sand', petal: 'sand', due: 'sand', sun: 'sand', no: 'grey', rani: 'accent' })[tone] || tone || ''}">${text}</span>`,
  row: ({ title, sub, right, act: a, id, href, tick, done, lead }) => {
    const on = !!(tick ?? done), inner = html`${typeof tick === 'boolean' && html`<span class="tick ${on ? 'on' : ''}">${icon('check', 16)}</span>`}${lead}<span class="row-main"><span class="row-title">${title}</span>${sub && html`<span class="row-sub">${sub}</span>`}</span>${right !== undefined && right !== null && right !== false && html`<span class="row-right">${right}</span>`}`;
    const cls = html`class="row ${on ? 'done' : ''}"`;
    return href ? html`<a ${cls} href="${href}">${inner}</a>` : a ? html`<button ${cls} type="button" ${act(a, id)} ${typeof tick === 'boolean' && html`aria-pressed="${tick}"`}>${inner}</button>` : html`<div ${cls}>${inner}</div>`;
  },
  // Which ceremony, which group: chips while they fit, a labelled list when there are many. The action reads chosenIn(el).
  which: (label, items, current, a) => items.length < 6 ? ui.tabs(items, current, a, { chips: true, label }) : html`<div class="field which"><label for="which-${a}">${label}</label><select id="which-${a}" data-change="${a}">${items.map(([k, name]) => html`<option value="${k}" ${k === current ? 'selected' : ''}>${name}</option>`)}</select></div>`,
  // label: what the choice is about, for screen readers
  tabs: (items, current, a, { chips = false, label: about = t('Show') } = {}) => html`<div class="tabs ${chips || items.length > 4 ? 'scroll' : 'seg-tabs'}" role="group" aria-label="${about}">${items.map((x) => {
    const [key, name] = Array.isArray(x) ? x : typeof x === 'object' ? [x.id ?? x.key ?? x.value, x.name ?? x.label ?? x.title] : [x, fmt.label(x)];
    return html`<button type="button" ${act(a, key)} aria-pressed="${key === current}">${name}</button>`;
  })}</div>`,
  loading: (text = t('One moment'), rows = 4) => html`<div class="skel" role="status"><span class="sr">${text}</span><i class="t"></i>${Array.from({ length: rows }, () => html`<i></i>`)}</div>`,
};

// ---------- sheets and messages ----------
const top = () => [...document.querySelectorAll('dialog.sheet[open]:not(.out)')].at(-1);
export const sheetOpen = () => !!top();
export const closeSheet = () => top()?.leave();
function open(title, inner, guard, { before = '', page = false } = {}) {
  const d = document.createElement('dialog');
  d.className = page ? 'sheet page' : 'sheet'; d.setAttribute('aria-labelledby', 'sheet-title');
  const head = page ? html`<div class="page-head"><button class="icon-btn" type="button" data-close aria-label="${t('Back')}">${icon('back')}</button><h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2><button class="head-act" type="button" data-close>${t('Cancel')}</button></div>`
    : html`<div class="sheet-head"><h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2><button class="icon-btn" type="button" data-close aria-label="${t('Close')}">${icon('close')}</button></div>`;
  d.innerHTML = html`${before}${head}${inner}`;
  const close = () => {
    if (!d.open || d.classList.contains('out')) return;
    if (calm()) return d.close();
    d.style.translate = ''; d.classList.remove('drag'); d.classList.add('out'); setTimeout(() => { if (d.open) d.close(); }, 170);
  };
  // Pull the top of the sheet down to close it.
  let y0 = null, t0 = 0;
  d.addEventListener('pointerdown', (e) => { if (e.isPrimary && e.target.closest('.sheet-head') && !e.target.closest('button') && innerWidth < 700) { y0 = e.clientY; t0 = e.timeStamp; d.setPointerCapture(e.pointerId); } });
  d.addEventListener('pointermove', (e) => { if (y0 === null) return; d.classList.add('drag'); d.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`; });
  const drop = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0, fast = dy / Math.max(1, e.timeStamp - t0) > 0.6; y0 = null;
    if (e.type === 'pointerup' && (dy > 130 || (fast && dy > 40))) d.leave();
    if (!d.classList.contains('out')) { d.animate([{ translate: d.style.translate }, { translate: '0 0' }], { duration: calm() ? 0 : 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); d.style.translate = ''; }
  };
  d.addEventListener('pointerup', drop); d.addEventListener('pointercancel', drop);
  d.leave = async () => { if (!guard || await guard()) close(); };
  let down = null;
  d.addEventListener('pointerdown', (e) => { down = e.target; });
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || (e.target === d && down === d)) { e.preventDefault(); d.leave(); } });
  d.addEventListener('cancel', (e) => { if (e.target === d) { e.preventDefault(); d.leave(); } });
  d.addEventListener('close', (e) => { if (e.target !== d) return; const said = d.querySelector('.toast'); if (said) (top() || document.body).append(said); d.remove(); });
  document.body.append(d); d.showModal();
  return { root: d, close };
}
// foot: buttons that stay at the bottom. guard: async () => false keeps it open. page: true fills the screen, with Cancel.
export function sheet({ title, body, foot, onReady, guard, before, page }) {
  const s = open(title, html`<div class="sheet-body">${body}</div>${foot && html`<div class="sheet-foot">${foot}</div>`}`, guard, { before, page });
  onReady?.(s.root, s.close);
  return s;
}
export function confirmSheet({ title, body, yes = t('Yes'), no = t('Go back') }) {
  return new Promise((done) => {
    const s = open(title, html`<div class="sheet-body">${body && (body instanceof Html ? body : html`<p>${body}</p>`)}</div><div class="sheet-foot"><button class="btn ghost" type="button" data-close>${no}</button><button class="btn" type="button" data-yes>${typeof yes === 'string' ? yes : t('Yes')}</button></div>`);
    let ok = false;
    s.root.querySelector('[data-yes]').onclick = () => { ok = true; s.close(); };
    s.root.addEventListener('close', () => { done(ok); if (ok && typeof yes === 'function') yes(); });
  });
}
let toastTimer, toastOver = null;
// undo: what the Undo button does. gone: called once when the message has gone without Undo.
export function toast(text, { undo, gone } = {}) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastTimer);
  const before = toastOver; toastOver = null;
  const box = document.createElement('div'), host = top(), end = (fn) => { box.remove(); if (toastOver === over) { clearTimeout(toastTimer); toastOver = null; } fn?.(); }, over = () => end(gone);
  toastOver = over;
  box.className = 'toast'; if (host) box.setAttribute('role', 'alert');
  box.innerHTML = html`<span>${text}</span><button type="button" ${undo && 'data-undo'}>${undo ? t('Undo') : t('OK')}</button>`;
  box.querySelector('button').onclick = () => end(undo || gone);
  (host || document.body).append(box);
  // Never over the main button at the foot of a page: the person needs it for the next guest.
  const bar = host ? null : document.querySelector('#page .foot-bar')?.getBoundingClientRect();
  if (bar?.height && bar.top < innerHeight && bar.bottom > innerHeight - 160) box.style.bottom = `${Math.round(innerHeight - bar.top + 8)}px`;
  const say = document.getElementById('say'); if (say) say.textContent = undo ? `${text} ${t('Undo is available.')}` : text;
  // With Undo it waits while someone points at it or has it in focus. A plain message always goes on time.
  const wait = () => { clearTimeout(toastTimer); toastTimer = setTimeout(over, Math.max(undo ? 20000 : 5000, text.length * 80)); }, stay = () => clearTimeout(toastTimer);
  if (undo) { box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') stay(); }); box.addEventListener('pointerleave', wait); box.addEventListener('focusin', stay); box.addEventListener('focusout', wait); }
  wait(); before?.();
}
// Ctrl+Z or Cmd+Z takes back the last thing, when nobody is typing.
document.addEventListener('keydown', (e) => {
  const b = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && document.querySelector('.toast [data-undo]');
  if (b && !e.target.closest?.('input:not([type=checkbox],[type=radio]), textarea, select, [contenteditable]')) { e.preventDefault(); b.click(); }
});
export function go(path, { replace } = {}) {
  if (typeof path === 'number') return history.go(path);
  history[replace ? 'replaceState' : 'pushState']({ k: uuid() }, '', path);
  emit('route');
}
// For forms.js only.
export const inner = { open, create, change, tidy, uuid };
