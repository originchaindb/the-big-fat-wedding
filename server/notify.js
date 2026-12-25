// Notifications: the inbox behind the bell, and push messages to phones and browsers.
//
// createNotify({ db, env, now }) → { emit(event), start(), stop(), routes, features, tick() }
//   emit is called after a change is saved. It returns at once and never throws. Events:
//     { type: 'assigned', wid, by, items: [{ id, title, to }] }   a task was given to someone
//     { type: 'done', wid, by, items: [{ id, title }] }           tasks were finished
//     { type: 'rsvp', wid, item }                                 a guest replied
//     { type: 'comment', wid, by, item, title, to }               a comment on a task (to = its assignee or null)
//     { type: 'guest_photo', wid, state }                         a guest added a photo
//     { type: 'guest_photo_asked', wid }                          someone asked to take a guest's photo down
//     { type: 'trip', wid, item }                                 a guest told us how they travel
//     { type: 'joined', wid, uid, name }                          someone joined
//     { type: 'move', uid, move, device }                         a new phone asks to be let in (send at once)
//     { type: 'moved', uid, device, kept }                        a phone move is finished
//   features = { push, vapid, apps } goes to the app in GET /api/me.
//   tick() runs every minute: it finds reminders that are due and sends what is waiting. Tests call it with their own clock.
//
//   GET /api/notices?before= → { notices: [{ id, wid, type, title, text, href, created, seen, move? }], more, push: { on } }
//   POST /api/notices/seen { ids } or { all: true }    DELETE /api/notices { ids } or { all: true }
//   POST /api/push { kind: 'web', subscription } or { kind: 'fcm', fid }    DELETE /api/push    POST /api/push/test
//   A person turns a kind off with PATCH /api/account { prefs: { n_<kind>: false } }: assigned, done, due, ceremony, payment, visit, rsvp, comment, joined, guest_photo, trip.
//
// How nothing is sent twice: a reminder and its row in `sends` are saved together, and a waiting push is taken off the list before it goes out.
// Rows of `sends`: `r:…` a reminder that was made, `n:<day>:…` one push of that day, `sum:<day>:…` the day's summary,
//   `p:<notice>` a push that waits until `created` (wedding_id '@push'), `person:<id>` someone to look after (wedding_id '@people').
import { randomUUID } from 'node:crypto';
import { fail, isFull, seesMoney, visible } from './auth.js';
import { speakerOf } from './i18n.js';
import { createPush, readSubscription } from './push.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, INDIA = 5.5 * HOUR;
const PER_DAY = 5, SMALL_PER_DAY = 3, SMALL = new Set(['done', 'rsvp', 'comment', 'joined', 'guest_photo', 'trip']);  // small news leaves room for reminders
const PEOPLE_EVERY = 10 * MIN, LOOK_AT = 300, PAGE = 40, KEEP = 200, KEEP_DAYS = 60;
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ALWAYS = new Set(['move', 'moved', 'remind', 'guest_photo_asked']);

// ---------- India time (it has no summer time) ----------
export const dayOf = (t) => new Date(t + INDIA).toISOString().slice(0, 10);
export const at = (day, time) => Date.parse(`${day}T${time}:00.000Z`) - INDIA;
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const clock = (t) => new Date(t + INDIA).toISOString().slice(11, 16);
export const REMIND_FROM = '08:00', REMIND_LAST = '21:25';   // personal reminders keep out of the quiet hours
export const isQuiet = (t) => { const c = clock(t); return c < '08:00' || c >= '21:30'; };
const said = (time, say) => { const [h, m] = time.split(':').map(Number); return say.code !== 'en' ? say.dateText(Date.UTC(2000, 0, 1, h, m), { hour: 'numeric', ...(m && { minute: '2-digit' }), hour12: true, timeZone: 'UTC' }) : `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };

// ---------- words ----------
const COMMON = new Set('family families and the uncle aunty auntie aunt mama mami friends friend office group kids with from their home side party puja wedding team school college neighbours neighbour doctor sister brother mother father parents'.split(' '));
const wordsIn = (s) => String(s || '').toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
// A lock screen is seen by anyone near the phone: no amounts, no phone numbers, no guest names.
export function lockSafe(text, guests) {
  const s = String(text || '');
  return /\d{4}|\d[\s-]?\d{3}|₹|\brs\b|rupee|\d\s*(k|l|lakhs?|lacs?|crores?)\b/i.test(s.replace(/,/g, '')) || wordsIn(s).some((w) => guests.has(w)) ? '' : s.slice(0, 120);
}
// n: { type, data }. x: { item(id) → what this person may see or null, member(id) → name, lock, say: the reader's language }. Gives { title, text, href } or null when nothing is left of it.
function words({ type, data: d }, { item, member, lock, clean, say: { t, tn }, say }) {
  const names = (list, n) => { const l = list.filter(Boolean).slice(0, 2), known = l.join(', '); return l.length && n > l.length ? t('{names} and {n} more', { names: known, n: n - l.length }) : known; };
  const ids = d.items || [], found = ids.map(item).filter(Boolean), one = found[0], titles = names(found.map((i) => clean(i.data.title || i.data.name)), Math.max(found.length, d.n || 0)), who = member(d.by) || t('Someone');
  const tidy = lock ? t('Open The Big Fat Wedding to see it.') : '', many = found.length, day = d.day && niceDay(d.day, say), dated = d.day && !lock;   // in the inbox "tomorrow" may be read days later
  if (['assigned', 'done', 'comment', 'ceremony', 'visit', 'payment', 'remind', 'due', 'trip'].includes(type) && !one) return null;
  switch (type) {
    case 'assigned': return { title: many === 1 ? t('{who} gave you a task', { who }) : tn('{who} gave you {n} task', '{who} gave you {n} tasks', many, { who }), text: titles || tidy, href: many === 1 ? `/task/${one.id}` : '/my' };
    case 'done': return { title: !d.by ? tn('{n} task is finished', '{n} tasks are finished', many) : many === 1 ? t('{who} finished a task', { who }) : tn('{who} finished {n} task', '{who} finished {n} tasks', many, { who }), text: titles || tidy, href: many === 1 ? `/task/${one.id}` : '/checklist' };
    case 'comment': return { title: t('{who} wrote about a task', { who }), text: titles || tidy, href: `/task/${one.id}` };
    case 'due': {
      const of = (list) => (list || []).map(item).filter((i) => i && !(lock && i.data.done)), now = of(d.today), next = of(d.tomorrow), late = of(d.late);
      const top = now.length ? now : next.length ? next : late;
      if (!top.length) return null;
      const on = (n) => ({ day: niceDay(plus(d.day, n), say) });
      const title = now.length ? lock ? tn('{n} thing to do today', '{n} things to do today', now.length) : tn('{n} thing for {day}', '{n} things for {day}', now.length, on(0))
        : next.length ? lock ? tn('{n} thing to do tomorrow', '{n} things to do tomorrow', next.length) : tn('{n} thing for {day}', '{n} things for {day}', next.length, on(1))
          : tn('{n} thing is late', '{n} things are late', late.length);
      const more = [now.length && next.length ? lock ? t('{n} more tomorrow.', { n: next.length }) : t('{n} more the day after.', { n: next.length }) : '', top !== late && late.length ? tn('{n} is late.', '{n} are late.', late.length) : ''].filter(Boolean).join(' ');
      const list = names(top.map((i) => clean(i.data.title)), top.length);
      return { title, text: [list && (more ? `${list}.` : list), more].filter(Boolean).join(' ') || tidy, href: top.length + late.length + next.length === 1 && top[0].kind === 'task' ? `/task/${top[0].id}` : d.shared ? '/checklist' : '/my' };
    }
    case 'ceremony': {
      const name = clean(called(one.data)) || t('A ceremony'), place = clean(one.data.venue), href = `/ceremony/${one.id}`;
      if (d.when === 'soon') return { title: t('{name} starts at {time}', { name, time: said(one.data.time || '00:00', say) }), text: place || t('See the plan for the day.'), href };
      const time = one.data.time && said(one.data.time, say);
      return { title: dated ? t('{name} is on {day}', { name, day }) : t('{name} is tomorrow', { name }), text: [time && t('At {time}', { time }), place].filter(Boolean).join(', ') || t('See what is still needed.'), href };
    }
    case 'visit': {
      const at_ = one.data.fittingTime || one.data.time, text = [clean(one.data.name), at_ && t('at {time}', { time: said(at_, say) })].filter(Boolean).join(', ') || tidy;
      if (one.kind === 'outfit') return { title: dated ? t('Fitting on {day}', { day }) : t('Fitting tomorrow'), text, href: `/outfit/${one.id}` };
      const what = one.data.role && one.data.role !== 'Other' ? t(one.data.role) : t('Visit');
      return { title: dated ? t('{what} on {day}', { what, day }) : t('{what} tomorrow', { what }), text, href: '/purohit' };
    }
    case 'payment': return {
      title: many > 1 ? lock ? tn('{n} payment is due soon', '{n} payments are due soon', many) : tn('{n} payment is due on {day}', '{n} payments are due on {day}', many, { day })
        : !lock ? t('A payment is due on {day}', { day }) : d.in === 1 ? t('A payment is due tomorrow') : tn('A payment is due in {n} day', 'A payment is due in {n} days', d.in),
      text: lock ? tidy : names(found.map((i) => [t(i.data.label), item(i.data.for)?.data.name].filter(Boolean).join(', ')), many), href: '/payments' };
    case 'remind': return { title: t('Your reminder'), text: titles || tidy, href: '/my' };
    case 'rsvp': return { title: tn('{n} guest replied', '{n} guests replied', many || d.n || ids.length), text: lock || !one ? t('See who is coming.') : found.slice(0, 3).map((g) => `${g.data.name}: ${t(g.data.status)}`).join('. ') + (many > 3 ? `. ${t('And {n} more.', { n: many - 3 })}` : ''), href: many === 1 ? `/guest/${one.id}` : '/guests' };
    case 'guest_photo': return { title: t('Guests added photos'), text: d.state === 'waiting' ? t('Choose which ones everyone can see.') : t('See the new photos in the guest album.'), href: '/guest-photos' };
    case 'guest_photo_asked': return { title: t('Someone asked to remove a guest photo'), text: t('It is hidden for now. Please decide whether to keep it.'), href: '/guest-photos' };
    case 'trip': return { title: many === 1 ? t('A guest told you how they are travelling') : tn('{n} journey from guests', '{n} journeys from guests', many), text: lock ? tidy : names(found.map((i) => i.data.name), many), href: '/travel' };
    case 'joined': return { title: t('{who} joined the plan', { who: member(d.who) || t('Someone new') }), text: t('You can give them tasks now.'), href: member(d.who) ? `/person/${d.who}` : '/family' };
    case 'move': return { title: t('A new phone wants to open your plan'), text: lock ? t('Open The Big Fat Wedding to say yes or no.') : t('{phone} asked to be let in. If this was not you, say no.', { phone: d.device || t('A phone') }), href: null };
    case 'moved': return { title: t('Your plan was opened on a new phone'), text: lock ? t('If this was not you, please check your phones.') : t('{phone} can now open it. If this was not you, sign it out.', { phone: d.device || t('A phone') }), href: '/devices' };
    default: return null;
  }
}
// Families say "Haldi", not "Turmeric ceremony". The same choice as ceremonyName in public/js/core.js.
const called = (d) => { const own = String(d.localName || '').replace(/\s*\([^)]*\)?/g, '').trim(); return (own.length > 34 ? own.split(/\s*[/,;]\s*/)[0] : own) || d.name; };
const niceDay = (day, say) => { const s = say.dateText(new Date(`${day}T00:00:00Z`), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); return say.code === 'en' ? s.replace(',', '') : s; };

// ---------- which reminders are due ----------
const parse = (row) => ({ ...row, data: typeof row.data === 'string' ? JSON.parse(row.data) : row.data });
const dated = (r) => !Number(r.deleted) && !r.data.done && ({ ceremony: r.data.date, task: r.data.due, todo: r.data.due || r.data.remind, outfit: r.data.fittingDate && r.data.status !== 'ready', booking: r.data.date && r.data.status !== 'finished', payment: r.data.date && r.data.state !== 'paid' })[r.kind];
const sameSide = (m, s) => !s || s === 'both' || !m.side || m.side === 'both' || m.side === s;
// Pure: everything that should be on its way at time t. rows: dated items, already parsed. Each has a key that is used only once.
export function reminders({ wid, rows, members }, t) {
  const today = dayOf(t), tomorrow = plus(today, 1), yesterday = plus(today, -1), out = [];
  const put = (m, type, key, from, until, data) => { if (from <= t && t < until) out.push({ uid: m.user_id, wid, type, key: `r:${type}:${m.user_id}:${key}`, from, until, data }); };
  for (const m of members) {
    const mine = rows.filter((r) => visible(m, r)), full = isFull(m), money = seesMoney(m);
    const jobs = mine.filter((r) => r.data.due && ((r.kind === 'task' && (r.data.assignee ? r.data.assignee === m.user_id : m.role === 'owner')) || r.kind === 'todo'));
    const on = (day) => jobs.filter((r) => r.data.due === day && !(r.kind === 'todo' && r.data.remind && day !== yesterday)).map((r) => r.id);
    const d = { today: on(today), tomorrow: on(tomorrow), late: on(yesterday) }, items = [...d.today, ...d.tomorrow, ...d.late];
    if (items.length) put(m, 'due', `${wid}:${today}`, at(today, '09:00'), at(today, '14:00'), { ...d, items, day: today, shared: jobs.some((r) => items.includes(r.id) && r.kind === 'task' && r.data.assignee !== m.user_id) });
    const bills = {};
    for (const r of mine) {
      const x = r.data;
      if (r.kind === 'ceremony' && sameSide(m, x.side)) {
        if (x.date === tomorrow) put(m, 'ceremony', `${r.id}:${x.date}:day`, at(today, '10:00'), at(today, '20:00'), { items: [r.id], when: 'day', day: x.date });
        if (x.time && x.date === today) {
          const start = at(x.date, x.time), early = start - 2 * HOUR, from = isQuiet(early) ? at(today, '08:00') : early;
          if (from <= start - 15 * MIN) put(m, 'ceremony', `${r.id}:${x.date}:${x.time}`, from, start - 15 * MIN, { items: [r.id], when: 'soon' });
        }
      }
      if (r.kind === 'outfit' && full && sameSide(m, x.side) && x.fittingDate === tomorrow) put(m, 'visit', `${r.id}:${x.fittingDate}`, at(today, '10:00'), at(today, '20:00'), { items: [r.id], day: x.fittingDate });
      if (r.kind === 'booking' && full && x.date === tomorrow) put(m, 'visit', `${r.id}:${x.date}`, at(today, '10:00'), at(today, '20:00'), { items: [r.id], day: x.date });
      if (r.kind === 'payment' && money) for (const n of [1, 3]) if (x.date === plus(today, n)) (bills[n] ??= []).push(r.id);
      if (r.kind === 'todo' && x.remind && (!x.due || x.due === today)) {
        const time = x.remind < REMIND_FROM ? REMIND_FROM : x.remind > REMIND_LAST ? REMIND_LAST : x.remind, from = at(today, time);   // not in the quiet hours
        put(m, 'remind', `${r.id}:${x.due || ''}:${x.remind}`, from, from + 2 * HOUR, { items: [r.id] });
      }
    }
    for (const [n, ids] of Object.entries(bills)) put(m, 'payment', `${wid}:${plus(today, +n)}:${n}`, at(today, '10:30'), at(today, '20:00'), { items: ids, day: plus(today, +n), in: +n });
  }
  return out;
}

export function createNotify({ db, env = {}, now = Date.now, push = createPush({ env, now }) }) {
  const queues = new Map(), weddings = new Map(), people = new Set(), waiting = new Map(), made = new Set();
  let timer, stopped = false, ready = null, scanned = 0, cleaned = '', running = null;
  function turn(uid, fn) {   // one thing at a time for each person
    const run = (queues.get(uid) || Promise.resolve()).then(fn), tail = run.catch(() => {}).then(() => { if (queues.get(uid) === tail) queues.delete(uid); });
    queues.set(uid, tail);
    return run;
  }
  async function each(list, fn, n = 8) {
    const all = [...list]; let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, all.length) }, async () => { while (i < all.length) { const x = all[i++]; try { await fn(x); } catch (e) { console.error('notify:', e?.code || e?.message); } } }));
  }
  const know = (wid) => { if (wid && !weddings.has(wid)) weddings.set(wid, { wid, rev: -1, rows: [], members: [], guests: new Set(), checked: 0 }); return weddings.get(wid); };

  // What waits is read back once after a start.
  const wake = () => (ready ??= (async () => {
    for (const r of await db.find('sends', { wedding_id: '@push' })) {
      const id = r.id.slice(2), notice = id.startsWith('sum:') ? null : await db.get('notices', id);
      if (!id.startsWith('sum:') && !notice) { await db.del('sends', r.id); continue; }
      const type = notice?.type || 'sum';
      waiting.set(notice ? keyOf(notice) : id, { id, uid: r.user_id, type, at: Number(r.created) });
    }
  })().catch((e) => { ready = null; throw e; }));
  const keyOf = (n) => (['assigned', 'done', 'rsvp', 'comment', 'trip', 'guest_photo', 'guest_photo_asked'].includes(n.type) ? `${n.type}:${n.wedding_id}:${n.user_id}${n.type === 'comment' ? `:${JSON.parse(n.data).items[0]}` : ''}` : n.id);

  // There is no list of all weddings, so we keep our own list of people. New people are found here before they can fall through.
  async function scan() {
    const t = now(), known = await db.find('sends', { wedding_id: '@people' }), kept = new Set(known.map((r) => r.user_id));
    const users = new Set((await Promise.all(['recovery', 'email', 'phone'].map((k) => db.find('users', { [k]: '' })))).flat().map((u) => u.id));
    await each([...users].filter((id) => !kept.has(id)), (id) => db.put('sends', { id: `person:${id}`, user_id: id, wedding_id: '@people', created: t }));
    people.clear(); for (const id of [...users, ...kept]) people.add(id);
    await each(people, async (uid) => { for (const m of await db.find('members', { user_id: uid })) know(m.wedding_id); });
    scanned = t;
  }
  // Reads a wedding again only when it changed.
  async function look(w) {
    const t = now(), row = await db.get('weddings', w.wid);
    if (!row) { weddings.delete(w.wid); return; }
    const before = w.checked;
    if (Number(row.rev) !== w.rev) {
      const [items, members] = await Promise.all([db.find('items', { wedding_id: w.wid }), db.find('members', { wedding_id: w.wid })]);
      const had = before && new Set(reminders(w, before).map((r) => r.key)), users = await Promise.all(members.map((m) => db.get('users', m.user_id)));
      const was = new Map(w.rows.map((r) => [r.id, r.data])), all = items.filter((r) => !Number(r.deleted)).map(parse), info = JSON.parse(row.data), ours = new Set([info.bride, info.groom, ...users.map((u) => u?.name)].flatMap(wordsIn));
      Object.assign(w, { rev: Number(row.rev), members, rows: all.filter(dated), guests: new Set(all.filter((r) => r.kind === 'guest').flatMap((r) => wordsIn(r.data.name)).filter((x) => x.length > 2 && !COMMON.has(x) && !ours.has(x))) });
      // Someone who adds "today" at noon does not need to be told so a minute later.
      // But a ceremony that was moved closer is news for everyone, and so is a visit or payment with a new date. A reminder a person set is always sent.
      const now_ = new Map(w.rows.map((r) => [r.id, r.data])), when = (d) => [d.date, d.time, d.fittingDate, d.fittingTime].join();
      const moved = (r) => ['visit', 'payment'].includes(r.type) && r.data.items.some((id) => was.has(id) && when(was.get(id)) !== when(now_.get(id)));
      if (had) for (const r of reminders(w, t)) if (r.from <= before && !had.has(r.key) && r.type !== 'ceremony' && r.type !== 'remind' && !moved(r)) made.add(r.key);
    }
    w.checked = t;
  }

  // Saves one notice, or adds to one that still waits. key: a reminder that is made only once.
  async function note(uid, wid, type, data, { wait = 0, when, key } = {}) {
    await wake();
    return turn(uid, async () => {
      if (key && made.has(key)) return;
      const user = await db.get('users', uid);
      if (!user) return;
      if (!ALWAYS.has(type) && JSON.parse(user.prefs || '{}')[`n_${type}`] === false) { if (key) made.add(key); return; }
      const t = now(), row = { id: randomUUID(), user_id: uid, wedding_id: wid, type, data: JSON.stringify(data), created: t, seen: 0 }, group = keyOf(row), open = waiting.get(group);
      const old = open && await db.get('notices', open.id);
      if (old && !Number(old.seen)) {
        const o = JSON.parse(old.data), items = [...new Set([...(o.items || []), ...(data.items || [])])];
        const next = { ...o, items: items.slice(-50), n: items.length > 50 ? Math.max(o.n || 0, items.length) : undefined, by: o.by === data.by ? o.by : null };
        await db.tx(async (x) => { if (await x.get('notices', old.id)) await x.put('notices', { ...old, data: JSON.stringify(next), created: t }); });
        return;
      }
      const due = when ?? t + wait;
      const saved = await db.tx(async (x) => {
        if (key && await x.get('sends', key)) return false;
        if (wid && !(await x.get('members', `${wid}:${uid}`))) return false;
        if (key) await x.put('sends', { id: key, user_id: uid, wedding_id: wid, created: t });
        await x.put('notices', row);
        await x.put('sends', { id: `p:${row.id}`, user_id: uid, wedding_id: '@push', created: due });
        return true;
      });
      if (key) made.add(key);
      if (saved) waiting.set(group, { id: row.id, uid, type, at: due });
    });
  }

  // ---------- sending ----------
  const sayTo = async (uid) => speakerOf(JSON.parse((await db.get('users', uid))?.prefs || '{}').language);
  const shown = async (uid, n, lock, say) => {
    const data = JSON.parse(n.data), member = n.wedding_id ? await db.get('members', `${n.wedding_id}:${uid}`) : null;
    if (n.wedding_id && !member) return null;
    const items = new Map(), w = lock && n.wedding_id ? know(n.wedding_id) : null, load = async (id) => { if (!id || items.has(id)) return; const r = UUID.test(id) ? await db.get('items', id) : null; items.set(id, visible(member, r)); };
    if (w && w.rev < 0) await look(w);
    const ids = data.items || [];
    await Promise.all(ids.map(load));
    if (n.type === 'payment') await Promise.all(ids.map((id) => load(items.get(id)?.data.for)));
    const crew = new Map(await Promise.all([data.by, data.who].filter(Boolean).map(async (id) => [id, (await db.get('members', `${n.wedding_id}:${id}`)) && (await db.get('users', id))?.name])));
    if (lock && ['assigned', 'due', 'remind'].includes(n.type)) for (const [id, i] of items) if (i?.data.done || (n.type === 'assigned' && i && i.data.assignee !== uid)) items.set(id, null);
    if (lock && n.type === 'done') for (const [id, i] of items) if (i && !i.data.done) items.set(id, null);
    if (lock && n.type === 'payment') for (const [id, i] of items) if (i?.data.state === 'paid') items.set(id, null);
    if (lock && n.type === 'ceremony' && [...items.values()].some((i) => i?.data.done)) return null;
    return words({ type: n.type, data }, { lock, say, item: (id) => items.get(id) || null, member: (id) => crew.get(id) || '', clean: (s) => say.t(lock ? lockSafe(s, w?.guests || new Set()) : s) });   // sentences of our starting plan are known in every language
  };
  async function deliver(devices, message) {
    let ok = false;
    for (const d of devices) {
      const r = await push.send(d, message);
      if (r === 'sent') ok = true;
      if (r === 'gone') await db.tx(async (x) => { const v = await x.get('devices', d.id); if (v && v.push === d.push) await x.put('devices', { ...v, push: '', push_kind: '' }); });
    }
    return ok;
  }
  const open = (id) => `/notifications?open=${id}`;
  async function flushOne(uid, time) {
    const quiet = isQuiet(time), day = dayOf(time), due = [...waiting].filter(([, p]) => p.uid === uid && p.at <= time && (!quiet || p.type === 'move'));
    if (!due.length) return;
    const devices = push.features.push ? (await db.find('devices', { user_id: uid })).filter((d) => d.push) : [], list = [], say = await sayTo(uid), { t, tn } = say;
    for (const [key, p] of due) {   // off the list first: a crash may lose one, but never sends it twice
      waiting.delete(key);
      await db.del('sends', `p:${p.id}`);
      if (!devices.length) continue;
      if (p.type === 'sum') { list.push({ type: 'sum' }); continue; }
      const n = await db.get('notices', p.id);
      if (!n || Number(n.seen)) continue;
      const told = await shown(uid, n, true, say);
      if (told) list.push({ ...n, say: told });
    }
    for (const n of list.filter((x) => x.type === 'move')) await deliver(devices, { id: n.id, title: n.say.title, body: n.say.text, url: open(n.id), tag: 'move', urgent: true });
    const rest = list.filter((x) => x.type !== 'move' && x.type !== 'sum');
    if (!rest.length && !list.some((x) => x.type === 'sum')) return;
    const sent = (await db.find('sends', { user_id: uid })).filter((r) => r.id.startsWith(`n:${day}:`) || r.id.startsWith(`sum:${day}:`)), done = sent.some((r) => r.id.startsWith('sum:'));
    let used = sent.filter((r) => r.id.startsWith('n:')).length;
    const slot = () => db.put('sends', { id: `n:${day}:${uid}:${++used}`, user_id: uid, wedding_id: '', created: time });
    let over = false;
    const fits = (n) => used < (SMALL.has(n.type) ? SMALL_PER_DAY : PER_DAY);
    if (rest.length > 3 && used < PER_DAY) { await slot(); await deliver(devices, { id: rest[0].id, title: tn('You have {n} new update', 'You have {n} new updates', rest.length), body: t('Open The Big Fat Wedding to see them.'), url: '/notifications', tag: 'many' }); }
    else for (const n of rest.sort((a, b) => SMALL.has(a.type) - SMALL.has(b.type) || a.created - b.created)) {
      if (!fits(n)) { over = true; continue; }
      await slot();
      await deliver(devices, { id: n.id, title: n.say.title, body: n.say.text, url: open(n.id), tag: n.type === 'due' ? 'due' : n.id });
    }
    if (done) return;
    if (list.some((x) => x.type === 'sum')) {
      const n = (await db.find('notices', { user_id: uid })).filter((x) => !Number(x.seen) && Number(x.created) >= at(day, '00:00')).length;
      await db.put('sends', { id: `sum:${day}:${uid}`, user_id: uid, wedding_id: '', created: time });
      if (n) await deliver(devices, { id: 'sum', title: tn('You have {n} new update', 'You have {n} new updates', n), body: t('Open The Big Fat Wedding to see today’s news.'), url: '/notifications', tag: 'many' });
    } else if (over && !waiting.has(`sum:${day}:${uid}`)) {
      const id = `sum:${day}:${uid}`, when = Math.max(time, at(day, '20:30'));
      await db.put('sends', { id: `p:${id}`, user_id: uid, wedding_id: '@push', created: when });
      waiting.set(id, { id, uid, type: 'sum', at: when });
    }
  }
  const flush = async (only) => { const t = now(); await each(new Set([...waiting.values()].filter((p) => p.at <= t && (!only || p.uid === only)).map((p) => p.uid)), (uid) => turn(uid, () => flushOne(uid, t))); };

  // Old news is thrown away once a day.
  async function clean() {
    const day = dayOf(now());
    if (cleaned === day) return;
    cleaned = day;
    await each(people, async (uid) => {
      const old = now() - KEEP_DAYS * DAY, list = (await db.find('notices', { user_id: uid })).sort((a, b) => b.created - a.created).filter((n, i) => i >= KEEP || Number(n.created) < old);
      const gone = (await db.find('sends', { user_id: uid })).filter((r) => !r.wedding_id.startsWith('@') && Number(r.created) < old);
      for (const n of list) await db.del('notices', n.id);
      for (const r of gone) await db.del('sends', r.id);
    }, 4);
    if (made.size > 20_000) made.clear();   // the database still knows
  }
  async function run() {
    await wake();
    if (!scanned || now() - scanned >= PEOPLE_EVERY) await scan();
    await each([...weddings.values()].sort((a, b) => a.checked - b.checked).slice(0, LOOK_AT), look);
    for (const w of weddings.values()) {
      if (!w.checked) continue;
      const fresh = reminders(w, now()).filter((r) => !made.has(r.key));
      if (fresh.length && w.checked < now()) await look(w).catch(() => {});
      await each(fresh.length ? reminders(w, now()).filter((r) => !made.has(r.key)) : [], (r) => note(r.uid, r.wid, r.type, r.data, { key: r.key }));
    }
    await flush();
    await clean();
  }
  const tick = () => (running ??= run().finally(() => { running = null; }));

  async function handle(e) {
    if (e.wid) know(e.wid);
    const team = e.wid ? await db.find('members', { wedding_id: e.wid }) : [], admins = team.filter((m) => m.role === 'owner').map((m) => m.user_id);
    if (e.type === 'assigned') for (const to of new Set(e.items.map((i) => i.to))) { if (to !== e.by) await note(to, e.wid, 'assigned', { items: e.items.filter((i) => i.to === to).map((i) => i.id), by: e.by }, { wait: MIN }); }
    else if (e.type === 'done') for (const uid of admins) { if (uid !== e.by) await note(uid, e.wid, 'done', { items: e.items.map((i) => i.id), by: e.by }, { wait: 15 * MIN }); }
    else if (e.type === 'comment') for (const uid of new Set([e.to, ...admins])) { if (uid && uid !== e.by) await note(uid, e.wid, 'comment', { items: [e.item], by: e.by }, { wait: MIN }); }
    else if (e.type === 'rsvp') {
      const t = now(), today = dayOf(t), when = at(clock(t) < '19:00' ? today : plus(today, 1), '19:00');
      for (const m of team) if (isFull(m)) await note(m.user_id, e.wid, 'rsvp', { items: [e.item] }, { when });
    } else if (e.type === 'guest_photo' || e.type === 'guest_photo_asked') { for (const m of team) if (isFull(m)) await note(m.user_id, e.wid, e.type, { state: e.state }, { wait: e.type === 'guest_photo' ? 30 * MIN : MIN }); }
    else if (e.type === 'trip') { for (const m of team) if (isFull(m)) await note(m.user_id, e.wid, 'trip', { items: [e.item] }, { wait: 15 * MIN }); }
    else if (e.type === 'joined') for (const uid of admins) { if (uid !== e.uid) { await note(uid, e.wid, 'joined', { who: e.uid }); await flush(uid); } }
    else if (e.type === 'move') { await note(e.uid, '', 'move', { move: e.move, device: e.device }); await flush(e.uid); }
    else if (e.type === 'moved') { await note(e.uid, '', 'moved', { device: e.device }); await flush(e.uid); }
  }

  // ---------- what the app asks ----------
  const chosen = async (c) => {
    const ids = c.body.all === true ? null : Array.isArray(c.body.ids) && c.body.ids.length <= 500 && c.body.ids.every((x) => UUID.test(x)) ? new Set(c.body.ids) : fail(400, 'Please choose a message.');
    return (await db.find('notices', { user_id: c.user.id })).filter((n) => !ids || ids.has(n.id));
  };
  const setPush = (c, value, kind) => db.tx(async (t) => { const d = await t.get('devices', c.device.id); if (d) await t.put('devices', { ...d, push: value, push_kind: kind }); return Boolean(d); });
  const routes = [
    ['GET', '/api/notices', { user: true }, async (c) => {
      const uid = c.user.id, say = await sayTo(uid), before = Number(c.query.get('before')) || Infinity;
      const all = (await db.find('notices', { user_id: uid })).filter((n) => Number(n.created) < before).sort((a, b) => b.created - a.created), page = all.slice(0, PAGE);
      const live = page.some((n) => n.type === 'move') ? new Set((await db.find('moves', { user_id: uid })).filter((m) => m.state === 'asked' && Number(m.expires) > now()).map((m) => m.id)) : new Set();
      const list = await Promise.all(page.map(async (n) => {
        const told = (await shown(uid, n, false, say).catch(() => null)) || { title: say.t('This was changed or deleted'), text: '', href: null }, move = n.type === 'move' && JSON.parse(n.data).move;
        return { id: n.id, wid: n.wedding_id || null, type: n.type, ...told, created: Number(n.created), seen: Boolean(Number(n.seen)), ...(move && live.has(move) ? { move, href: '/devices' } : {}) };
      }));
      const device = await db.get('devices', c.device.id);
      return { body: { notices: list, more: all.length > PAGE, push: { on: Boolean(device?.push) } } };
    }],
    ['POST', '/api/notices/seen', { user: true }, async (c) => {
      const list = (await chosen(c)).filter((n) => !Number(n.seen));
      await each(list, (n) => db.tx(async (t) => { const x = await t.get('notices', n.id); if (x) await t.put('notices', { ...x, seen: now() }); }));
      return { body: { ok: true, unread: (await db.find('notices', { user_id: c.user.id })).filter((n) => !Number(n.seen)).length } };
    }],
    ['DELETE', '/api/notices', { user: true }, async (c) => {
      const list = await chosen(c);
      for (let i = 0; i < list.length; i += 200) await db.tx(async (t) => { for (const n of list.slice(i, i + 200)) { await t.del('notices', n.id); await t.del('sends', `p:${n.id}`); } });
      return { body: { ok: true } };
    }],
    ['POST', '/api/push', { user: true }, async (c) => {
      const { kind } = c.body, off = () => fail(503, 'Messages to this phone are not set up yet.');
      if (kind === 'web') { if (!push.features.vapid) off(); const s = readSubscription(c.body.subscription) || fail(400, 'This browser cannot get messages.'); await setPush(c, JSON.stringify(s), 'web'); }
      else if (kind === 'fcm') { if (!push.features.apps) off(); if (typeof c.body.fid !== 'string' || !/^[\w:-]{10,400}$/.test(c.body.fid)) fail(400, 'This phone cannot get messages.'); await setPush(c, c.body.fid, 'fcm'); }
      else fail(400, 'This phone cannot get messages.');
      return { body: { on: true } };
    }],
    ['DELETE', '/api/push', { user: true }, async (c) => { await setPush(c, '', ''); return { body: { on: false } }; }],
    ['POST', '/api/push/test', { user: true }, async (c) => {
      c.take('token', `pushtest:${c.user.id}`, 5, HOUR);
      const d = await db.get('devices', c.device.id), say = await sayTo(c.user.id);
      if (!d?.push) fail(400, 'Please turn on messages for this phone first.');
      if (!(await deliver([d], { id: 'test', title: say.t('It works'), body: say.t('The Big Fat Wedding can send reminders to this phone.'), url: '/notifications', tag: 'test' }))) fail(503, 'The message did not go out. Please turn messages off and on again.');
      return { body: { ok: true } };
    }],
  ];

  const safe = (p) => p.catch((e) => console.error('notify:', e?.code || e?.message));
  return {
    routes, features: push.features, tick,
    emit: (e) => safe((async () => handle(e))()),
    start() { stopped = false; const next = (ms) => { timer = setTimeout(() => safe(tick()).then(() => { if (!stopped) next(MIN - (Date.now() % MIN) + 500); }), ms); timer.unref(); }; next(3000); },
    stop() { stopped = true; clearTimeout(timer); },
  };
}
