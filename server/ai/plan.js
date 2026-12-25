// The read-only tools of Ask AI. One reader is made for one question and one person: the wedding comes from the
// route, every row passes visible() first, and all sums and counts are made here, never by the model.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS } from '../../public/js/schema.js';
import { isFull, seesMoney } from '../auth.js';
import { seesKind } from '../photos.js';
import { ON_CARD, mask, plain } from './safe.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../../public');
const DAY = 864e5, SHOW = 25, SHOW_DAYS = 40;
const HIDE = new Set(['phone', 'shopPhone', 'whatsapp', 'email', 'address', 'map', 'reference', 'hallmark', 'driverPhone']);  // never sent; the card in the app has them
const SKIP = new Set(['key', 'off', 'sent', 'design', 'colours', 'pinned', 'order']);
const COSTS = ['item', 'outfit', 'jewel', 'vendor', 'booking', 'expense'];
const WHEN = { task: 'due', todo: 'due', ceremony: 'date', outfit: 'fittingDate', booking: 'date', payment: 'date', trip: 'date', performance: 'practiceDate' };
const PERSON = { task: ['who'], outfit: ['forWhom'], item: ['forWhom'], jewel: ['keeper'], payment: ['paidBy'], guest: ['invitedBy'], slot: ['who'], vendor: ['contact'], gift: ['from'], trip: ['name', 'driver'], performance: ['performers'] };
const PAGES = { task: ['/checklist', 'Wedding list'], todo: ['/my', 'My list'], ceremony: ['/ceremonies', 'Ceremonies'], slot: ['/ceremonies', 'Ceremonies'], dish: ['/food', 'Food'], guest: ['/guests', 'Guests'], item: ['/shopping', 'Shopping'], outfit: ['/dress', 'Clothes'], note: ['/notes', 'Notes'], booking: ['/purohit', 'Purohit or officiant'], jewel: ['/jewellery', 'Jewellery'], vendor: ['/vendors', 'Vendors'], expense: ['/budget', 'Budget'], payment: ['/payments', 'Payments'], card: ['/cards', 'Wedding cards'], gift: ['/gifts', 'Gifts'],
  quote: ['/quotes', 'Compare quotes'], trip: ['/travel', 'Travel and pickups'], performance: ['/sangeet', 'Sangeet planner'], relative: ['/tree', 'Family tree'], contact: ['/help-now', 'Emergency numbers'] };
const ROLE = { owner: 'admin', editor: 'can change the plan', helper: 'helper', viewer: 'can look' };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const inr = (n) => `₹${Math.round(num(n)).toLocaleString('en-IN')}`;
const utc = (d) => new Date(`${d}T00:00:00Z`), iso = (t) => new Date(t).toISOString().slice(0, 10), isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(utc(d)) && iso(utc(d)) === d;
export const longDate = (d, locale = 'en-IN') => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utc(d));
export const niceTime = (t, locale = 'en-US') => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(new Date(`2000-01-01T${t}:00Z`));
const words = (s) => plain(s).toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set('the a an of for to in on at is are was were be do does did we our us my me i it and or who what when where which how many much with from by any all have has had will need still left there this that please tell show about give list'.split(' '));
const has = (hay, w) => hay.includes(w) || (w.length > 3 && w.endsWith('s') && hay.includes(w.slice(0, -1)));
const titleOf = (d) => d.name || d.title || d.from || d.label || '';
// GROUPS and the rules about quotes follow public/js/core.js, so the numbers are the same as on the Budget page.
const GROUPS = { 'bride clothes': 'Clothes', 'groom clothes': 'Clothes', 'family clothes': 'Clothes', catering: 'Food', 'sweets and cake': 'Food', photography: 'Photos and video', video: 'Photos and video', flowers: 'Venue and decor', 'tent and furniture': 'Venue and decor', 'lighting and sound': 'Venue and decor', venue: 'Venue and decor', decor: 'Venue and decor' };

const str = (description) => ({ type: 'string', description }), pick = (list, description) => ({ type: 'string', enum: list, description });
const tool = (name, description, properties) => ({ name, description, strict: true, input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } });
const LISTED = Object.keys(KINDS).filter((k) => k !== 'card');
export const TOOLS = [
  tool('find_items', `Search the records of this wedding. Gives the full count and the totals of everything that matches, and up to ${SHOW} records. Kinds: task = shared to-do list, todo = the asker's own private list, slot = timings inside a ceremony, dish = menu, item = shopping, outfit = clothes, booking = purohit, qazi, granthi or priest, jewel = jewellery, expense = other costs, payment = money paid or due, quote = prices vendors asked, not yet a cost unless chosen, trip = journeys and pickups of guests, performance = songs and dances of the sangeet, relative = people of the family tree, contact = who to call in an emergency. If nothing matches, try again with fewer words or kind "any" before saying it is not there.`, {
    kind: pick(['any', ...LISTED], 'What to look through'), text: str('Words to look for in names and notes, in the language of the records (usually English). Empty for all.'),
    filters: { type: 'object', additionalProperties: false, required: ['status', 'side', 'ceremony', 'person', 'when'], properties: {
      status: str('Empty for all. task, todo: "to do" or "done". guest: "waiting", "coming", "not coming". vendor, booking: "looking", "booked", "finished". outfit, item: "to buy", "ordered", "fitting", "ready", "collected". payment: "due", "paid".'),
      side: pick(['', 'bride', 'groom', 'both'], 'Empty for all'), ceremony: str('Name of a ceremony, or empty'), person: str('Name of a person, "me", "nobody" (not given to anyone), or empty'),
      when: pick(['', 'overdue', 'today', 'tomorrow', 'next_7_days', 'next_30_days', 'no_date'], 'By the date of the record. Empty for all') } } }),
  tool('get_item', 'Everything about one record, with its comments, payments and related records.', { id: str('An id from an earlier tool result, like s3') }),
  tool('budget_totals', 'The planned budget, what is used, paid and still to pay, in total, by category and by family. Already added up.', {}),
  tool('headcount', 'How many people are invited, coming, waiting to reply, how many to cook for, veg, non-veg and Jain meals, and rooms needed. Already added up.', { ceremony: str('Name of a ceremony, or empty for the whole wedding and each ceremony') }),
  tool('schedule', 'What happens between two dates, in order: the wedding date, ceremonies and their timings, tasks and payments due, fittings, purohit visits, vendor arrivals.', { from: str('YYYY-MM-DD, or empty for today'), to: str('YYYY-MM-DD, or empty for everything after') }),
  tool('people', 'The family members and helpers in this plan: relation, side, role, and how many tasks each has done and still to do.', {}),
  tool('tradition_guide', "The app's own guide to this wedding's tradition: what usually happens and what is usually needed. General guide, not this family's records.", {
    topic: pick(['ceremonies', 'dress', 'jewellery', 'food', 'decor', 'music', 'ask_elders'], 'Part of the guide'), ceremony: str('For topic "ceremonies": the name of one ceremony for its details, or empty for the list') }),
];

export async function openPlan({ db, visible, wedding, member, user, today, publicDir = PUBLIC }) {
  const w = JSON.parse(wedding.data), wid = wedding.id, money = seesMoney(member);
  const [rows, team] = await Promise.all([db.find('items', { wedding_id: wid }), db.find('members', { wedding_id: wid })]);
  const dateOf = (i) => `${(i.kind === 'ceremony' && i.data.date) || '9'} ${i.data.time || ''}`;
  const items = rows.map((r) => visible(member, r)).filter(Boolean).sort((a, b) => dateOf(a).localeCompare(dateOf(b))), byId = new Map(items.map((i) => [i.id, i])), of = (kind) => items.filter((i) => i.kind === kind);
  const people = (await Promise.all(team.map(async (m) => ({ m, u: await db.get('users', m.user_id) })))).filter((x) => x.u).map(({ m, u }) => ({ id: u.id, name: u.name, relation: m.relation || '', side: m.side || 'both', role: m.role }));
  const nameOf = (id) => people.find((p) => p.id === id)?.name || '';
  const guides = (await Promise.all([w.traditionId, w.secondTraditionId].filter((x) => /^[a-z0-9-]{1,80}$/.test(x || '')).map((id) => readFile(join(publicDir, 'data/t', `${id}.json`), 'utf8').then(JSON.parse, () => null)))).filter((g) => g?.name);

  // Every record, total or guide page that a tool returns gets a short id. Only these can be a source.
  const sources = new Map(), keys = new Map(), looked = new Set();
  let closed = false;
  function source(ref, facts) {
    const key = JSON.stringify([ref.kind, ref.id || '', ref.href || '', ref.part || '']);
    let id = keys.get(key);
    if (!id) { id = `s${keys.size + 1}`; keys.set(key, id); sources.set(id, { ref, facts: '' }); }
    sources.get(id).facts += ` ${JSON.stringify(facts)}`;
    return id;
  }
  const noEntry = () => { closed = true; return { error: 'The person who asks may not see this part of the plan. Say found: false.' }; };
  const page = (kind) => ({ kind: 'page', href: PAGES[kind][0], title: PAGES[kind][1] });

  // A quote has no name of its own.
  const nameIt = (it) => it.kind === 'quote' ? [titleOf(byId.get(it.data.vendor)?.data || {}), it.data.job].filter(Boolean).join(', ') : titleOf(it.data);

  // ---------- showing a record ----------
  const days = (d) => Math.round((utc(d) - utc(today)) / DAY);
  const when = (d) => { const n = days(d); return `${d}, ${longDate(d)}, ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`}`; };
  const time = (t) => `${t} (${niceTime(t)})`;
  const text = (v, max) => { const s = mask(v); return s.length > max ? `${s.slice(0, max)} (more on the card)` : s; };
  function paidFor(it) {
    const all = of('payment').filter((p) => p.data.for === it.id), sum = (st) => all.filter((p) => p.data.state === st).reduce((t, p) => t + num(p.data.amount), 0);
    const paid = num(it.data.paid) + sum('paid'), cost = Math.max(num(it.data.cost), paid + sum('due')), open = all.filter((p) => p.data.state !== 'paid').sort((a, b) => (a.data.date || '9').localeCompare(b.data.date || '9'));
    return { cost, paid, due: cost - paid, next: open[0]?.data || (it.data.due && cost > paid ? { date: it.data.due, amount: cost - paid } : null) };
  }
  const isDone = (d) => d.done === true;
  function show(it, full = false) {
    const { kind, data: d } = it, F = KINDS[kind].f, out = {};
    for (const [k, f] of Object.entries(F)) {
      const v = d[k];
      if (SKIP.has(k) || (COSTS.includes(kind) && (k === 'paid' || k === 'due')) || v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)) continue;
      if (f.money && !money) continue;
      if (kind === 'gift' && k === 'amount' && !money) continue;
      if (k === 'colour' && (kind !== 'outfit' || /^#/.test(v))) continue;
      if (HIDE.has(k)) out[k] = ON_CARD;
      else if (k === 'assignee') out.givenTo = nameOf(v) || 'someone who left';
      else if (k === 'doneBy') out.doneBy = nameOf(v) || undefined;
      else if (k === 'doneAt') { const day = iso(new Date(v).getTime() + 5.5 * 36e5); if (isDate(day)) out.doneOn = when(day); }
      else if (k === 'done') out.status = 'done';
      else if (kind === 'relative' && k === 'late') out.inLovingMemory = 'yes';
      else if (k === 'booking') out.askedForBy = titleOf(byId.get(v)?.data || {}) || undefined;
      else if (['about', 'setup', 'ask'].includes(k) && !full) continue;
      else if (f.t === 'date') out[k] = when(v);
      else if (f.t === 'time') out[k] = time(v);
      else if (f.t === 'ref') out[k] = mask(titleOf(byId.get(v)?.data || {})) || undefined;
      else if (f.t === 'refs') out[k] = v.map((x) => mask(titleOf(byId.get(x)?.data || {}))).filter(Boolean);
      else if (f.t === 'num') out[k] = f.money || (kind === 'gift' && k === 'amount') ? inr(v) : v;
      else if (f.t === 'bool') out[k] = 'yes';
      else out[k] = typeof v === 'string' ? text(v, full ? 4000 : 240) : v;
    }
    if ('done' in F && !isDone(d)) out.status = 'to do';
    if (['task', 'todo'].includes(kind) && !isDone(d) && isDate(d.due) && d.due < today) out.late = 'yes';
    if (kind === 'task' && !d.assignee && !d.who) out.givenTo = 'nobody yet';
    if (money && COSTS.includes(kind)) {
      const p = paidFor(it);
      if (p.cost) Object.assign(out, { cost: inr(p.cost), paid: inr(p.paid), stillToPay: inr(p.due) });
      // The next part can be less than all that is left, so it says so itself.
      if (p.next) out.nextPartToPay = `${inr(p.next.amount)}${isDate(p.next.date) ? `, ${when(p.next.date)}` : ''}${num(p.next.amount) < p.due ? ` (only the next part. All that is left is ${inr(p.due)})` : ''}`;
    }
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
  }
  const card = (it, full) => { const data = show(it, full); return { id: source({ kind: it.kind, id: it.id, title: nameIt(it) }, data), kind: it.kind, ...data }; };

  // ---------- finding ----------
  function findCeremony(name) {
    const all = of('ceremony'), ws = words(name), hay = (c) => plain(`${c.data.name} ${c.data.localName || ''}`).toLowerCase();
    if (!ws.length) return null;
    const exact = all.filter((c) => [c.data.name, c.data.localName].some((x) => x && plain(x).toLowerCase() === plain(name).trim().toLowerCase()));
    if (exact.length) return exact;
    const full = all.filter((c) => ws.every((x) => has(hay(c), x)));
    return full.length ? full : all.filter((c) => ws.some((x) => !['ceremony', 'day', 'function', 'puja'].includes(x) && has(hay(c), x)));
  }
  const names = () => of('ceremony').map((c) => c.data.name);
  function inTime(it, want) {
    const d = it.data[WHEN[it.kind]];
    if (want === 'no_date') return !!WHEN[it.kind] && !d;
    if (!isDate(d)) return false;
    const n = days(d), open = !isDone(it.data) && it.data.state !== 'paid' && it.data.status !== 'finished';
    return want === 'overdue' ? n < 0 && open && it.kind !== 'ceremony' : want === 'today' ? n === 0 : want === 'tomorrow' ? n === 1 : n >= 0 && n <= (want === 'next_7_days' ? 7 : 30);
  }
  const stateOf = (it) => ('done' in KINDS[it.kind].f && it.kind !== 'ceremony' ? (isDone(it.data) ? 'done' : 'to do') : it.data.status || it.data.state || (it.kind === 'guest' ? 'waiting' : ''));
  const blob = (it) => plain(JSON.stringify(show(it, true))).toLowerCase();

  const run = {
    find_items({ kind, text: q, filters: f }) {
      if (kind !== 'any' && !seesKind(member, kind)) return noEntry();
      if (kind !== 'any') looked.add(kind);
      let list = kind === 'any' ? items.filter((i) => i.kind !== 'card') : of(kind), loose = false;
      if (f.ceremony) {
        const at = findCeremony(f.ceremony);
        if (!at?.length) return { error: 'No ceremony with that name.', ceremonies: names() };
        const ids = new Set(at.map((c) => c.id));
        list = list.filter((i) => ids.has(i.id) || ids.has(i.data.ceremony) || (i.data.ceremonies || i.data.invited || []).some((x) => ids.has(x)));
      }
      if (f.side) list = list.filter((i) => (i.data.side || 'both') === f.side);
      if (f.status) list = list.filter((i) => stateOf(i) === f.status.toLowerCase().trim());
      if (f.when) list = list.filter((i) => inTime(i, f.when));
      if (f.person) {
        const who = plain(f.person).toLowerCase().trim(), ids = who === 'me' ? [user.id] : people.filter((p) => words(who).some((x) => plain(p.name).toLowerCase().split(/\s+/).includes(x)) || p.relation.toLowerCase() === who).map((p) => p.id);
        list = who === 'nobody' ? list.filter((i) => i.kind === 'task' && !i.data.assignee && !i.data.who)
          : list.filter((i) => ids.includes(i.data.assignee) || (who === 'me' && i.kind === 'todo') || (who !== 'me' && (PERSON[i.kind] || []).some((k) => words(who).some((x) => plain(i.data[k] || '').toLowerCase().includes(x)))));
      }
      const ws = words(q);
      if (ws.length) {
        const scored = list.map((i) => { const b = blob(i), t = plain(titleOf(i.data)).toLowerCase(); return { i, all: ws.every((x) => has(b, x)), n: ws.filter((x) => has(b, x)).length + ws.filter((x) => has(t, x)).length }; });
        const full = scored.filter((x) => x.all), some = full.length ? full : scored.filter((x) => x.n);
        loose = !full.length && some.length > 0;
        list = some.sort((a, b) => b.n - a.n).map((x) => x.i);
      } else list = [...list].sort((a, b) => String(a.data[WHEN[a.kind]] || '9').localeCompare(String(b.data[WHEN[b.kind]] || '9')));
      const out = { matches: list.length };
      // What the family wrote on the ceremony itself (dress colour, place, time) belongs to the answer too.
      if (f.ceremony && kind !== 'ceremony') out.theCeremony = findCeremony(f.ceremony).slice(0, 3).map((c) => card(c));
      if (loose) out.note = 'Only some of the words matched. Check that these are really what was asked.';
      if (list.length > SHOW) out.note = `Showing the first ${SHOW}. The totals are for all ${list.length}.`;
      if (kind !== 'any') {
        const by = {}; for (const i of list) { const s = stateOf(i); if (s) by[s] = (by[s] || 0) + 1; }
        if (Object.keys(by).length) out.byStatus = by;
        if (['task', 'todo'].includes(kind)) out.late = list.filter((i) => inTime(i, 'overdue')).length;
        if (kind === 'guest') Object.assign(out, count(list));
        if (kind === 'jewel') { const g = list.reduce((t, i) => t + num(i.data.weight), 0); if (g) out.totalWeightGrams = Math.round(g * 100) / 100; }
        if (money && COSTS.includes(kind)) { const p = list.map(paidFor); Object.assign(out, { totalCost: inr(p.reduce((t, x) => t + x.cost, 0)), totalPaid: inr(p.reduce((t, x) => t + x.paid, 0)), totalStillToPay: inr(p.reduce((t, x) => t + x.due, 0)) }); }
        if (kind === 'payment') out.totalAmount = inr(list.reduce((t, i) => t + num(i.data.amount), 0));
        if (kind === 'gift' && money) out.totalCash = inr(list.reduce((t, i) => t + num(i.data.amount), 0));
        out.id = source(page(kind), out);
      }
      out.records = list.slice(0, SHOW).map((i) => card(i));
      return out;
    },
    async get_item({ id }) {
      const s = sources.get(id), it = s && byId.get(s.ref.id);
      if (!it) return { error: 'Use an id that a tool gave in this conversation.' };
      const out = card(it, true), add = {};
      if (it.kind === 'task') { const said = (await db.find('comments', { item_id: it.id })).filter((x) => x.wedding_id === wid).sort((a, b) => a.created - b.created).slice(-20); if (said.length) add.comments = said.map((x) => ({ by: nameOf(x.user_id) || 'someone who left', text: text(x.body, 600) })); }
      source({ kind: it.kind, id: it.id, title: nameIt(it) }, add);
      const near = items.filter((x) => x.id !== it.id && x.kind !== 'guest' && (x.data.for === it.id || x.data.ceremony === it.id || x.data.booking === it.id || x.data.ceremonies?.includes(it.id)));
      return { ...out, ...add, ...(near.length ? { relatedCount: near.length, related: near.slice(0, 20).map((x) => card(x)) } : {}) };
    },
    budget_totals() {
      if (!money) return noEntry();
      const groups = new Map(), side = { bride: 0, groom: 0, both: 0 }, known = new Set();
      let used = 0, paid = 0;
      const add = (raw, s, c, p) => { const name = GROUPS[raw.toLowerCase()] || raw, g = groups.get(name.toLowerCase()) || { name, cost: 0, paid: 0 }; g.cost += c; g.paid += p; groups.set(name.toLowerCase(), g); used += c; paid += p; side[s in side ? s : 'both'] += c; };
      for (const kind of COSTS) for (const it of of(kind)) {
        known.add(it.id);
        const p = paidFor(it);
        if (!p.cost || (['vendor', 'booking'].includes(kind) && (it.data.status || 'looking') === 'looking' && !p.paid)) continue;
        add({ jewel: 'Jewellery', outfit: 'Clothes', booking: 'Priest or officiant' }[kind] || (it.data.category || '').trim() || 'Other', it.data.side, p.cost, p.paid);
      }
      for (const { data: p } of of('payment')) if (!known.has(p.for) && num(p.amount)) add('Other', 'both', num(p.amount), p.state === 'paid' ? num(p.amount) : 0);
      const planned = num(w.budget), out = {
        planned: planned ? inr(planned) : 'not set', used: inr(used), paid: inr(paid), stillToPay: inr(used - paid), ...(planned ? { [used > planned ? 'overBudgetBy' : 'leftInBudget']: inr(Math.abs(planned - used)), percentUsed: Math.round((used / planned) * 100) } : {}),
        byCategory: [...groups.values()].sort((a, b) => b.cost - a.cost).map((g) => ({ category: g.name, cost: inr(g.cost), paid: inr(g.paid), stillToPay: inr(g.cost - g.paid) })), byFamily: { bride: inr(side.bride), groom: inr(side.groom), both: inr(side.both) },
        note: 'Prices from vendors who are not booked yet are left out.',
      };
      return { id: source({ kind: 'page', href: '/budget', title: 'Budget' }, out), ...out };
    },
    headcount({ ceremony }) {
      if (!seesKind(member, 'guest')) return noEntry();
      looked.add('guest');
      const guests = of('guest');
      if (ceremony) {
        const at = findCeremony(ceremony);
        if (!at?.length) return { error: 'No ceremony with that name.', ceremonies: names() };
        return { ceremonies: at.map((c) => { const out = { ceremony: mask(c.data.name), ...count(guests, c.id) }; return { id: source({ kind: 'ceremony', id: c.id, title: c.data.name }, out), ...out }; }) };
      }
      const all = { invitations: guests.length, ...count(guests), roomsNeededForInvitations: guests.filter((g) => g.data.stay).length };
      return { id: source(page('guest'), all), wholeWedding: all, eachCeremony: of('ceremony').map((c) => { const out = { ceremony: mask(c.data.name), ...count(guests, c.id) }; return { id: source({ kind: 'ceremony', id: c.id, title: c.data.name }, out), ...out }; }) };
    },
    schedule({ from, to }) {
      if ((from && !isDate(from)) || (to && !isDate(to))) return { error: 'Dates must look like 2027-02-14.' };
      const a = from || today, b = to || '9999-12-31', list = [];
      const put = (date, at, what, it) => { if (isDate(date) && date >= a && date <= b) list.push({ date, at: at || '', what, it }); };
      for (const it of items) {
        const d = it.data;
        if (it.kind === 'ceremony') put(d.date, d.time, 'ceremony', it);
        if (it.kind === 'slot') put(byId.get(d.ceremony)?.data.date, d.time, 'timing', it);
        if ((it.kind === 'task' || it.kind === 'todo') && !isDone(d)) put(d.due, '99', it.kind === 'todo' ? 'my own task due' : 'task due', it);
        if (it.kind === 'payment' && d.state !== 'paid') put(d.date, '99', 'payment due', it);
        if (it.kind === 'outfit' && d.status !== 'ready') put(d.fittingDate, d.fittingTime, 'fitting', it);
        if (it.kind === 'booking') put(d.date, d.time, 'purohit or officiant', it);
        if (it.kind === 'trip') put(d.date, d.time, d.way === 'leaving' ? 'guest leaves' : 'guest arrives', it);
        if (it.kind === 'performance') put(d.practiceDate, d.practiceTime, 'practice', it);
        if (it.kind === 'vendor' && d.arrive) for (const c of [...new Set([...(d.ceremonies || []), d.ceremony].filter(Boolean))]) put(byId.get(c)?.data.date, d.arrive, 'vendor arrives', it);
      }
      list.sort((x, y) => `${x.date} ${x.at || '98'}`.localeCompare(`${y.date} ${y.at || '98'}`));
      const about = { wedding: mask(`${w.bride} & ${w.groom}`), weddingDate: isDate(w.date) ? when(w.date) : 'not set', city: mask([w.city, w.state].filter(Boolean).join(', ')) || 'not set' };
      return { today: `${today}, ${longDate(today)}`, wedding: { id: source({ kind: 'page', href: '/', title: `${w.bride} & ${w.groom}` }, about), ...about }, found: list.length, ...(list.length > SHOW_DAYS ? { note: `Showing the first ${SHOW_DAYS}. Ask for fewer days to see the rest.` } : {}),
        entries: list.slice(0, SHOW_DAYS).map((x) => ({ on: when(x.date), ...(x.at && x.at !== '99' ? { at: time(x.at) } : {}), what: x.what, ...card(x.it) })) };
    },
    people() {
      const tasks = of('task');
      const list = people.map((p) => {
        const mine = tasks.filter((t) => t.data.assignee === p.id), counts = { tasksToDo: mine.filter((t) => !isDone(t.data)).length, tasksDone: mine.filter((t) => isDone(t.data)).length, tasksLate: mine.filter((t) => inTime(t, 'overdue')).length };
        const out = { name: mask(p.name), relation: p.relation || undefined, side: p.side, role: ROLE[p.role], ...(member.role === 'helper' && p.id !== user.id ? {} : counts) };  // a helper cannot see the tasks of others
        return { id: source({ kind: 'person', id: p.id, title: p.name }, out), ...out };
      });
      return { id: source({ kind: 'page', href: '/family', title: 'Family' }, { count: people.length }), count: people.length, people: list };
    },
    tradition_guide({ topic, ceremony }) {
      if (!guides.length) return { error: 'No tradition is chosen for this wedding, so there is no guide.' };
      const own = topic === 'dress' ? of('ceremony').filter((c) => c.data.dress) : topic === 'ceremonies' && ceremony ? (findCeremony(ceremony) || []).slice(0, 3) : [];
      return { note: 'A general guide. This family may do things differently.', ...(own.length ? { thisFamilyDecided: own.map((c) => card(c)), useFirst: 'What this family decided comes before the guide.' } : {}), guide: guides.map((g) => {
        const give = (part, title, data) => ({ id: source({ kind: 'guide', href: `/explore/${g.id}`, title, part, tradition: g.name }, data), ...data });
        if (topic === 'ceremonies') {
          const ws = words(ceremony).filter((x) => x !== 'ceremony'), hay = (c) => plain(`${c.name} ${c.localName || ''}`).toLowerCase(), hit = ws.length ? g.ceremonies.filter((c) => ws.some((x) => has(hay(c), x))).slice(0, 4) : [];
          const day = (n) => (n === null || n === undefined ? undefined : n === 0 ? 'on the wedding day' : n < 0 ? `${-n} days before the wedding` : `${n} days after the wedding`);
          if (hit.length) return { tradition: g.name, ceremonies: hit.map((c) => give(c.key, c.name, { name: c.name, localName: c.localName || undefined, usually: day(c.daysFromWedding), side: c.side, what: c.what, needs: c.needs, setup: c.setup })) };
          return { tradition: g.name, ...(ws.length ? { note: 'No ceremony with that name in the guide. This is the list.' } : {}), ...give('ceremonies', g.name, { ceremonies: g.ceremonies.map((c) => ({ name: c.name, localName: c.localName || undefined, usually: day(c.daysFromWedding) })) }) };
        }
        const data = { dress: g.attire, jewellery: { pieces: g.jewellery }, food: g.food, decor: g.decor && { ...g.decor, colours: undefined }, music: { music: g.music }, ask_elders: { questions: g.askElders } }[topic];
        return { tradition: g.name, ...give(topic, g.name, data || { note: 'The guide has nothing on this.' }) };
      }) };
    },
  };
  function count(guests, cid) {  // the same rules as headcount() in core.js
    const out = { peopleInvited: 0, peopleComing: 0, peopleWaiting: 0, cookFor: 0, vegMeals: 0, nonVegMeals: 0, jainMeals: 0 };
    for (const { data: g } of guests) {
      const asked = !cid || g.invited?.includes(cid), size = num(g.count ?? 1), here = g.status === 'coming' && (!cid || (g.attending?.length ? g.attending.includes(cid) : asked));
      if (asked) out.peopleInvited += size;
      const n = here ? num(g.coming ?? size) : g.status !== 'coming' && g.status !== 'not coming' && asked ? size : 0, nv = Math.min(num(g.nonveg), n);
      out[here ? 'peopleComing' : 'peopleWaiting'] += n; out.nonVegMeals += nv; out.jainMeals += Math.min(num(g.jain), n - nv);
    }
    out.cookFor = out.peopleComing + out.peopleWaiting; out.vegMeals = out.cookFor - out.nonVegMeals - out.jainMeals;
    return out;
  }

  const faith = `${guides[0]?.faith || ''}`.toLowerCase();
  return {
    w, items, people, byId, guides, sources, looked, get closed() { return closed; },
    notOpen: [...(money ? [] : ['budget, costs and payments']), ...(seesKind(member, 'guest') ? [] : ['guests and headcount'])],
    canAdd: isFull(member), admin: people.find((p) => p.role === 'owner')?.name || '',
    officiant: /muslim/.test(faith) ? 'Qazi' : /sikh/.test(faith) ? 'Granthi' : /christ/.test(faith) ? 'Priest' : /buddh/.test(faith) ? 'Monk' : /hindu|jain|lingayat/.test(faith) ? 'Purohit' : 'Officiant',
    // Runs one tool call of the model. Anything unexpected in the input is an error for the model, not a guess.
    async use(name, input) {
      const t = TOOLS.find((x) => x.name === name), bad = t && !fits(t.input_schema, input);
      if (!t || bad) return { error: t ? 'Please fill in every field of the tool as described.' : 'There is no such tool.' };
      return run[name](input);
    },
  };
}
export function fits(schema, v) {
  if (schema.type === 'object') return !!v && typeof v === 'object' && !Array.isArray(v) && schema.required.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => Object.hasOwn(schema.properties, k) && fits(schema.properties[k], v[k]));
  if (schema.type === 'array') return Array.isArray(v) && v.every((x) => fits(schema.items, x));
  if (schema.type === 'boolean') return typeof v === 'boolean';
  return typeof v === 'string' && v.length <= 4000 && (!schema.enum || schema.enum.includes(v));
}
