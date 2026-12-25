import { S, api, avatar, canEdit, canMoney, celebrate, ceremonyMeaning, ceremonyName, confirmSheet, fmt, form, get, headcount, hrefOf, html, icon, list, bySide, memberName, officiant, photoImg, photosOf, photoStrip, refresh, ring, save, saveMany, sheet, silk, spot, toast, ui, whatsapp } from '../core.js';
import { label, listText, locale, t, tn } from '../i18n.js';
import { titleSize } from '../art.js';
import { cannotMove, reschedule, rescheduleAll } from '../plan.js';
import { drawOutfit } from './shop.js';
import { ceremonyEvent, isOver, nextUp, ordered, pickSide, saveCalendar, monthOf, sideTabs, taskActions, taskForm, taskRow } from './tasks.js';

const and = (names) => listText(names.filter(Boolean));
// A ceremony with songs and dances, for the Sangeet planner.
export const sings = (c) => c.key === 'sangeet' || /sangeet|music night|dholki|garba|cocktail|song evening/i.test(`${c.name} ${c.localName || ''}`);

// ---------- moving dates ----------
export const mainCeremony = () => list('ceremony').find((c) => c.key === 'wedding');
const dayNo = (d) => Date.parse(`${d}T00:00:00Z`) / 864e5;
const planItems = () => [...list('ceremony'), ...list('task')];

async function move(edits) {
  const old = edits.map((e) => ({ id: e.id, data: Object.fromEntries(Object.keys(e.data).map((k) => [k, get(e.id)?.data[k] ?? null])) }));
  if (await saveMany(edits)) toast(tn('{n} date moved', '{n} dates moved', edits.length), { undo: () => saveMany(old) });
}
async function offerTasks(c) {
  const edits = reschedule(planItems(), c.id, c.date, fmt.today());
  if (edits.length && await confirmSheet({ title: t('Move its tasks too?'), body: tn('{ceremony} is now on {date}. {n} open task can move to fit the new date.', '{ceremony} is now on {date}. {n} open tasks can move to fit the new date.', edits.length, { ceremony: ceremonyName(c), date: fmt.date(c.date) }), yes: t('Move them'), no: t('Leave them') })) await move(edits);
}
// The wedding moved from one day to another. Shows what still has an old day: ceremonies that cannot follow, bookings, payments, fittings and journeys.
export function checkOldDays(from, to) {
  const today = fmt.today(), by = from && to ? dayNo(to) - dayNo(from) : 0, plus = (d) => new Date((dayNo(d) + by) * 864e5).toISOString().slice(0, 10);
  const stuck = cannotMove(planItems(), to, today).map((it) => ({ it, d: it.data.date }));
  const dated = by ? [['booking', 'date'], ['payment', 'date'], ['outfit', 'fittingDate'], ['trip', 'date']].flatMap(([kind, key]) => list(kind).filter((it) => it.data[key] >= today && it.data.state !== 'paid' && it.data.status !== 'finished').map((it) => ({ it, d: it.data[key] }))) : [];
  if (!stuck.length && !dated.length) return;
  const can = dated.filter(({ it, d }) => ['booking', 'payment'].includes(it.kind) && plus(d) >= today);
  const name = ({ data: d, kind }) => kind === 'ceremony' ? ceremonyName(d) : kind === 'payment' ? [get(d.for)?.data.name, d.label].filter(Boolean).join(', ') : d.name;
  const rows = (all) => html`<ul class="list">${all.map(({ it, d }) => html`<li>${ui.row({ title: name(it), sub: d ? fmt.date(d) : t('No date yet'), href: hrefOf(it), right: icon('next', 20) })}</li>`)}</ul>`;
  const s = sheet({ title: t('Please check these days'), body: html`${stuck.length > 0 && html`<p>${t('These ceremonies did not move, because their new day would be in the past. Please choose a day for each.')}</p>${rows(stuck)}`}${dated.length > 0 && html`<p>${t('The wedding is on a new day. These still have their old days.')}</p>${rows(dated)}`}`,
    foot: html`<button class="btn ghost" type="button" data-close>${t('Leave them')}</button>${can.length > 0 && html`<button class="btn" type="button" data-move>${tn('Move {n} booking or payment', 'Move {n} bookings and payments', can.length)}</button>`}` });
  s.root.querySelector('[data-move]')?.addEventListener('click', () => { s.close(); move(can.map(({ it, d }) => ({ id: it.id, data: { date: plus(d) } }))); });
}
async function dateChanged(c, data) {
  if (c?.key !== 'wedding' || !data || !('date' in data) || !c.date) return moved(c, data);
  const from = S.wedding.date; await moved(c, data); checkOldDays(from, c.date);
}
async function moved(c, data) {
  if (!data || !('date' in data) || !c?.date) return;
  if (c.key !== 'wedding') {
    // Remember how far it is from the wedding, so it can follow if the wedding day moves.
    const off = S.wedding.date ? dayNo(c.date) - dayNo(S.wedding.date) : null;
    if (off !== null && Math.abs(off) <= 400 && off !== c.off && !await save(c.id, { off })) return;
    return offerTasks(c);
  }
  if (c.date !== S.wedding.date) {
    try { await api('PATCH', `/weddings/${S.wid}`, { date: c.date }); } catch (e) { return toast(t('{message} The countdown still shows the old date.', { message: e.message })); }
  }
  const edits = rescheduleAll(planItems(), c.date, fmt.today()).filter((e) => e.id !== c.id);
  const others = edits.filter((e) => get(e.id)?.kind === 'ceremony').length, tasks = edits.length - others;
  if (!others) return offerTasks(c);
  const body = [t('The wedding is now on {date}.', { date: fmt.date(c.date) }), tn('{n} other ceremony can move with it.', '{n} other ceremonies can move with it.', others), tasks && tn('{n} open task can move too.', '{n} open tasks can move too.', tasks)].filter(Boolean).join(' ');
  if (await confirmSheet({ title: t('Move the other ceremonies too?'), body, yes: t('Move them'), no: t('Leave them') })) return move(edits);
  return offerTasks(c);
}
export const editCeremony = (item, fields, title) => form('ceremony', { item, fields, title, onSaved: dateChanged });
export const addCeremony = () => form('ceremony', { onSaved: (c) => dateChanged(c, { date: c?.date }) });

// ---------- the day of a ceremony, large ----------
export const dateBox = (d) => html`<span aria-hidden="true" style="flex:none;width:min-content;min-width:48px;text-align:center"><b class="num" style="display:block;font-size:var(--f28);line-height:1.05;font-weight:400">${d ? +d.slice(8) : icon('calendar')}</b><span class="small muted">${d ? monthOf(d) : ''}</span></span>`;
const gap = (d) => { const n = fmt.daysTo(d); return n === null ? '' : n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : n > 1 ? t('In {n} days', { n }) : n === -1 ? t('Yesterday') : t('Over'); };
// Some names come as two spellings, "Dhare / Dhareyeredu": the first is the title, the other goes with the meaning.
export const underTitle = (c) => { const [, ...other] = ((c?.data || c)?.localName || '').replace(/\s*\([^)]*\)?/g, '').split(/\s*\/\s*/).filter(Boolean); return [other.length && t('Also {names}', { names: new Intl.ListFormat(locale(), { type: 'disjunction' }).format(other) }), ceremonyMeaning(c)].filter(Boolean).join('. '); };
const short = (c) => { const n = ceremonyName(c); return n.replace(/\(.*|[,/:].*| (ceremony|day|night|function)$/gi, '').trim() || n; };
// The row of days on Home.
export function stories() {
  const all = ordered(), next = nextUp();
  return all.length > 0 && html`<section><div class="h2row"><h2>${t('Ceremonies')}</h2><a href="/ceremonies">${t('See all')}</a></div><div class="evs" data-stories>${all.map((c) => html`<a class="ev" href="/ceremony/${c.id}" ${c.id === next?.id && html`data-next`}>${c.date ? html`<b>${+c.date.slice(8)}</b><i>${monthOf(c.date)}</i>` : html`<i style="margin:0">${t('No date yet')}</i>`}<strong style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">${short(c)}</strong><span>${isOver(c) ? t('Done') : fmt.time(c.time) || leftOf(c)}</span></a>`)}</div></section>`;
}

// ---------- what belongs to one ceremony ----------
const tasksOf = (id) => list('task').filter((it) => it.ceremony === id);
export const worksAt = (v, ids) => ids.includes(v.ceremony) || (v.ceremonies || []).some((x) => ids.includes(x));
export const placeLink = (venue) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venue, S.wedding?.city].filter(Boolean).join(', '))}`;
const whenLine = (c) => [c.date ? fmt.date(c.date) : t('No date yet'), fmt.time(c.time)].filter(Boolean).join(', ');
const progress = (c) => { const all = tasksOf(c.id), done = all.filter((it) => it.done).length; return { all: all.length, done, pct: all.length ? (done / all.length) * 100 : 0 }; };

const leftOf = (c) => { const p = progress(c); return p.all > p.done ? t('{n} to do', { n: p.all - p.done }) : p.all ? t('Ready') : ''; };

// ---------- the list ----------
function bigCard(c) {
  const p = progress(c), more = tasksOf(c.id).filter((it) => !it.done).length;
  return html`<a class="hero card-hero" style="text-decoration:none" href="/ceremony/${c.id}">${silk()}<div class="hero-text"><div class="between" style="align-items:flex-end"><div class="grow"><span class="chip">${gap(c.date) || t('Next')}</span><h2 style="margin-top:12px;font-size:var(--f28);line-height:1.15">${ceremonyName(c)}</h2>${ceremonyMeaning(c) && html`<p>${ceremonyMeaning(c)}</p>`}<p>${[whenLine(c), c.venue].filter(Boolean).join(', ')}</p></div>
    ${p.all > 0 && html`<span class="chip sand" style="flex:none">${more ? t('{more} to do', { more }) : t('All ready')}</span>`}</div></div></a>`;
}
// The heading above says the day, so a row starts with its time, when most of that day have one.
function rowOf(c, i, day) {
  const p = progress(c), left = p.all - p.done, over = isOver(c), dates = over && dateBox(c.date), times = !over && day.filter((x) => x.time).length * 2 > day.length;
  return html`<li><a class="row" href="/ceremony/${c.id}">${dates || times && html`<b class="num" style="flex:none;width:76px">${fmt.time(c.time) || html`<span class="small muted" style="font-family:'Anek Latin',sans-serif">${t('Any time')}</span>`}</b>`}<span class="row-main"><span class="row-title">${ceremonyName(c)}</span><span class="row-sub">${[!times && fmt.time(c.time), ceremonyMeaning(c), c.venue].filter(Boolean).join(', ')}</span></span>
    <span class="row-right ${over ? 't-leaf' : 'muted'}">${c.done ? t('Finished') : over ? t('Over') : left ? t('{left} to do', { left }) : p.all ? t('Ready') : ''}</span></a></li>`;
}
function listPage() {
  const all = bySide(ordered()), next = all.find((c) => !isOver(c)), days = new Map(), over = all.filter(isOver);
  for (const c of all) if (!isOver(c) && c !== next) days.set(c.date || '', [...(days.get(c.date || '') || []), c]);
  const dated = all.filter((c) => c.date);
  return html`${ui.head({ title: t('Ceremonies'), sub: all.length ? [tn('{n} ceremony', '{n} ceremonies', all.length), over.length > 0 && t('{n} finished', { n: over.length })].filter(Boolean).join(', ') : '', action: { label: t('Add a ceremony'), act: 'addCeremony' } })}<main>${!all.length && sideTabs()}
    ${all.length > 0 && html`<div class="cols"><div>${sideTabs()}
      ${next && html`<section><div class="h2row"><h2>${t('Next')}</h2>${next.date && html`<span>${fmt.date(next.date)}</span>`}</div>${bigCard(next)}</section>`}
      ${[...days].map(([d, cs]) => html`<section><div class="h2row"><h2>${d ? fmt.date(d) : t('No date yet')}</h2><span>${d && gap(d)}</span></div><ul class="list">${cs.map(rowOf)}</ul></section>`)}
      ${over.length > 0 && html`<section><h2>${t('Already celebrated')}</h2><ul class="list">${over.map(rowOf)}</ul></section>`}</div><div><div class="stack" style="gap:12px">
      ${dated.length > 0 && html`<a class="pick" href="/today">${spot('today')}<span><b>${t('On the day')}</b>${t('What is on now, what comes next, and who to call')}</span></a><button class="pick" type="button" data-act="calendarAll">${spot('calendar')}<span><b>${t('Add all to my calendar')}</b>${tn('{n} ceremony with dates', '{n} ceremonies with dates', dated.length)}</span></button>`}
      ${S.role !== 'helper' && (canEdit() || list('performance').length > 0) && html`<a class="pick" href="/sangeet">${spot('sangeet')}<span><b>${t('Sangeet planner')}</b>${list('performance').length ? tn('{n} performance in order', '{n} performances in order', list('performance').length) : t('Songs, dances, practice times and the running order')}</span></a>`}
      <a class="pick" href="${S.wedding.traditionId ? `/explore/${S.wedding.traditionId}` : '/explore'}">${spot('explore')}<span><b>${t('Look for more ceremonies')}</b>${S.theme?.name ? t('See every step of a {name}', { name: S.theme.name }) : t('See how families do it, state by state')}</span></a></div></div></div>`}
    ${!all.length && ui.empty({ picture: 'ceremonies', title: t('No ceremonies here yet'), text: canEdit() ? t('Add the first one, for example the engagement.') : t('The family has not added any yet.'), action: canEdit() && { label: t('Add a ceremony'), act: 'addCeremony' } })}</main>`;
}

// ---------- one ceremony ----------
const view = { id: '', tab: 'plan' };
const TABS = [['plan', t('Plan')], ['people', t('People')], ['food', t('Food')], ['dress', t('Dress')], ['guide', t('Guide')]];
// Five parts in one bar, so none hides past the edge.
export const fiveTabs = (tabs, on) => html`<div class="tabs seg-tabs" role="group" aria-label="${t('Parts of this page')}">${tabs.map(([k, n]) => html`<button type="button" data-act="tab" data-id="${k}" aria-pressed="${k === on}">${n}</button>`)}</div>`;
const adds = (label, act, id) => canEdit() && html`<button type="button" data-act="${act}" data-id="${id}" aria-label="${label}">${t('Add')}</button>`;
const part = (title, right, body) => html`<section><div class="h2row"><h2>${title}</h2>${right}</div>${body}</section>`;
const paras = (s) => (s || '').split(/\n+/).filter((x) => x.trim()).map((x) => html`<p>${x}</p>`);
const quiet = (text) => html`<p class="muted">${text}</p>`;

// Songs and dances of this ceremony. The running order lives in the Sangeet planner.
function showPart(c) {
  const all = list('performance').filter((p) => p.ceremony === c.id).sort((a, b) => (a.order ?? 1e5) - (b.order ?? 1e5) || a.rev - b.rev), total = all.reduce((n, p) => n + (p.minutes || 0), 0);
  if (!all.length && !(sings(c) && canEdit())) return '';
  return part(t('Performances'), all.length > 0 && html`<a href="/sangeet?at=${c.id}">${t('Open the planner')}</a>`, all.length ? html`<ul class="list">${all.slice(0, 4).map((p, i) => html`<li>${ui.row({ title: `${i + 1}. ${p.title}`, sub: [p.performers, p.minutes && t('{minutes} min', { minutes: p.minutes })].filter(Boolean).join(', '), right: p.ready && ui.chip(t('Ready'), 'leaf'), href: `/sangeet?show=${p.id}` })}</li>`)}</ul>${(total > 0 || all.length > 4) && html`<p class="muted">${[tn('{n} performance', '{n} performances', all.length), total > 0 && tn('{n} minute', '{n} minutes', total)].filter(Boolean).join(', ')}</p>`}`
    : html`<a class="pick" href="/sangeet?at=${c.id}">${spot('sangeet')}<span><b>${t('Plan the songs and dances')}</b>${t('Who performs, in what order, and when to practise')}</span></a>`);
}
// Open work first; finished work folds away.
function work(tasks) {
  const open = tasks.filter((it) => !it.done), done = tasks.filter((it) => it.done);
  return html`${open.length > 0 && html`<ul class="list">${open.map((it) => taskRow(it))}</ul>`}${!open.length && html`<p class="muted">${done.length ? t('Everything here is ready.') : ''}</p>`}${done.length > 0 && html`<details class="more"><summary>${tn('{n} finished one', '{n} finished ones', done.length)}</summary><ul class="list">${done.map((it) => taskRow(it))}</ul></details>`}`;
}
function planTab(c, tasks) {
  const needs = tasks.filter((it) => it.area === 'need'), jobs = tasks.filter((it) => it.area !== 'need'), slots = list('slot').filter((s) => s.ceremony === c.id), ready = needs.filter((it) => it.done).length;
  return html`${(slots.length > 0 || canEdit()) && part(t('What happens when'), adds(t('Add a time'), 'addSlot', c.id), slots.length ? html`<ul class="list">${slots.map((s) => html`<li class="flex"><div class="row"><b class="num" style="flex:none;width:76px">${fmt.time(s.time) || t('Any time')}</b><span class="row-main"><span class="row-title">${s.title}</span>${s.who && html`<span class="row-sub">${s.who}</span>`}</span></div>${canEdit()
      && html`<button class="icon-btn" type="button" data-act="editItem" data-id="${s.id}" aria-label="${t('Change: {title}', { title: s.title })}">${icon('edit', 20)}</button>`}</li>`)}</ul>` : quiet(t('Write the order of the day, so everyone knows when to come.')))}
    ${showPart(c)}
    ${(needs.length > 0 || canEdit()) && part(t('What you need'), html`<span class="flex" style="gap:16px">${needs.length > 0 && html`<span>${t('{ready} of {n} ready', { ready, n: needs.length })}</span>`}${canEdit() && html`<button class="head-act" style="margin-block:-12px" type="button" data-act="addNeed" data-id="${c.id}" aria-label="${t('Add something you need')}">${t('Add')}</button>`}</span>`, needs.length ? work(needs) : quiet(t('Nothing on the list yet.')))}
    ${(jobs.length > 0 || canEdit()) && part(t('To do'), adds(t('Add a task'), 'addTask', c.id), jobs.length ? work(jobs) : quiet(t('Nothing to do for this one yet.')))}`;
}
const contact = (phone, name) => phone && html`<button class="icon-btn" type="button" data-act="app-call" data-id="${phone}" aria-label="${t('Call {name}', { name })}">${icon('phone', 22)}</button><button class="icon-btn" type="button" data-act="app-whatsapp" data-id="${phone}" aria-label="${t('WhatsApp {name}', { name })}">${icon('chat', 22)}</button>`;
function peopleTab(c, tasks) {
  const helping = [...new Set(tasks.map((it) => it.assignee).filter((id) => id && memberName(id)))], n = canEdit() && headcount(c.id);
  const vendors = list('vendor').filter((v) => worksAt(v, [c.id])), priests = list('booking').filter((b) => worksAt(b, [c.id]));
  return html`${canEdit() && part(t('Guests'), html`<a href="/guests">${t('See guests')}</a>`, n.invited ? html`<div class="panel"><div class="nums"><div><b data-count="${n.coming}">${n.coming}</b>${t('coming')}</div><div><b>${n.waiting}</b>${t('not replied')}</div><div><b>${n.cookFor}</b>${t('to cook for')}</div></div></div>` : quiet(t('No guests are invited to this one yet.')))}
    ${canEdit() && part(t(officiant()), html`<a href="/purohit">${t('Open')}</a>`, priests.length ? html`<ul class="list">${priests.map((b) => html`<li class="flex">${ui.row({ title: b.name, sub: [label(b.role), fmt.time(b.time)].filter(Boolean).join(', '), lead: spot('purohit'), href: '/purohit', right: ui.chip(fmt.label(b.status || 'looking'), b.status === 'booked' ? 'leaf' : 'sand') })}${contact(b.phone, b.name)}</li>`)}</ul>` : quiet(t('No one is booked for this ceremony yet.')))}
    ${canEdit() && part(t('Vendors'), adds(t('Add a vendor'), 'addVendor', c.id), vendors.length ? html`<ul class="list">${vendors.map((v) => html`<li class="flex">${ui.row({ title: v.name, sub: [label(v.category), v.arrive && t('comes at {time}', { time: fmt.time(v.arrive) })].filter(Boolean).join(', '), lead: spot('vendors'), href: `/vendor/${v.id}`, right: v.status !== 'booked' && ui.chip(fmt.label(v.status || 'looking'), 'sand') })}${contact(v.whatsapp || v.phone, v.name)}</li>`)}</ul>` : quiet(t('No one booked for this one yet.')))}
    ${part(t('Who is helping'), html`<a href="/family">${t('Family')}</a>`, helping.length ? html`<ul class="list">${helping.map((id) => { const mine = tasks.filter((it) => it.assignee === id), done = mine.filter((it) => it.done).length; return html`<li>${ui.row({ title: memberName(id), sub: tn('{done} of {n} task done', '{done} of {n} tasks done', mine.length, { done }), lead: avatar(id, 44), right: ring((done / mine.length) * 100, 44, false), href: `/person/${id}` })}</li>`; })}</ul>` : quiet(canEdit() ? t('Give a task to someone, and they show here.') : t('No one has a task here yet.')))}`;
}
function foodTab(c) {
  const dishes = list('dish').filter((d) => d.ceremony === c.id), groups = [...new Set(dishes.map((d) => d.course || 'Mains'))], n = canEdit() && headcount(c.id);
  return html`${n && n.cookFor > 0 && html`<div class="panel"><div class="nums"><div><b>${n.veg}</b>${t('veg')}</div><div><b>${n.jain}</b>${t('Jain')}</div><div><b>${n.nonveg}</b>${t('non-veg')}</div></div></div>`}
    ${part(t('Menu'), adds(t('Add a dish'), 'addDish', c.id), dishes.length ? html`<div class="stack">${groups.map((g) => html`<div class="panel"><h3>${label(g)}</h3><p>${dishes.filter((d) => (d.course || 'Mains') === g).map((d) => d.name).join(', ')}</p></div>`)}</div>` : ui.empty({ picture: 'food', title: t('No dishes yet'), text: canEdit() ? t('Add the first dish, or choose from ideas on the Food page.') : t('The family has not chosen the menu yet.') }))}
    <a class="btn ghost" href="/food">${t('Open the Food page')}</a>`;
}
function dressTab(c) {
  const clothes = list('outfit').filter((o) => o.ceremony === c.id);
  return html`${c.dress && html`<div class="panel"><h2>${t('What to wear')}</h2><p>${c.dress}</p></div>`}
    ${!c.dress && canEdit() && html`<button class="pick" type="button" data-act="setDress" data-id="${c.id}">${spot('dress')}<span><b>${t('Tell guests what to wear')}</b>${t('A colour or a style, such as yellow for haldi')}</span></button>`}
    ${!c.dress && !canEdit() && quiet(t('No dress code. Wear what you feel good in.'))}
    ${canEdit() && part(t('Outfits'), adds(t('Add an outfit'), 'addOutfit', c.id), clothes.length ? html`<div class="grid2 auto">${clothes.map((o) => html`<a class="card up" href="/outfit/${o.id}">${photosOf(o.id)[0] ? html`<span class="photo">${photoImg(photosOf(o.id)[0])}</span>` : drawOutfit(o)}<span><b>${o.name}</b><span class="sub">${[o.forWhom, fmt.label(o.status)].filter(Boolean).join(', ')}</span></span></a>`)}</div>` : quiet(t('No outfits for this one yet.')))}`;
}
function guideTab(c) {
  const lines = (c.ask || '').split(/\n+/).map((x) => x.trim()).filter(Boolean), step = (S.theme?.ceremonies || []).find((x) => x.name === c.name), it = S.theme;
  const ask = lines.length ? lines : [t('Does our family do this in its own way?'), t('Who should lead it?'), t('What should each side bring?')];
  return html`${c.about ? html`<section><h2>${t('What happens')}</h2>${paras(c.about)}</section>` : !c.setup && quiet(t('Write what happens in your family. Tap the pencil at the top and use Notes.'))}
    ${c.setup && html`<section><h2>${t('How to set it up')}</h2>${paras(c.setup)}</section>`}
    <section class="panel"><h2>${t('Ask your elders')}</h2><ul class="stack" style="gap:8px;padding-left:20px">${ask.map((x) => html`<li>${x}</li>`)}</ul></section>
    ${it?.confidence === 'low' && step && html`<p class="notice">${t('Little is written about this tradition. Please ask your elders to confirm.')}</p>`}
    ${S.wedding.traditionId && html`<a class="pick" href="/explore/${S.wedding.traditionId}">${spot('explore')}<span><b>${it?.name || t('Our tradition')}</b>${t('Every step, clothes, food and flowers')}</span></a>`}`;
}
// Photos of this ceremony and of the work done for it.
function photosPart(c) {
  if (!S.photos) return '';
  const others = [...tasksOf(c.id), ...list('outfit').filter((o) => o.ceremony === c.id)].flatMap((i) => photosOf(i.id).map((pid) => ({ pid, i }))).slice(0, 6);
  return html`<section><div class="h2row"><h2>${t('Photos')}</h2>${others.length + photosOf(c.id).length > 0 && html`<a href="/photos">${t('See all')}</a>`}</div>${photoStrip(c.id, { add: canEdit() })}${others.length > 0 && html`<div class="photos">${others.map(({ pid, i }) => html`<a class="photo" href="${hrefOf(i)}" aria-label="${i.title || i.name}">${photoImg(pid)}</a>`)}</div>`}
    ${!others.length && !photosOf(c.id).length && !canEdit() && html`<p class="muted">${t('Photos will show here.')}</p>`}</section>`;
}

function onePage({ id }) {
  const c = get(id);
  if (!c || c.kind !== 'ceremony') return html`${ui.head({ title: t('Ceremony'), back: '/ceremonies' })}<main>${ui.empty({ picture: 'ceremonies', title: t('This ceremony is not here'), text: t('Someone may have deleted it.'), action: { label: t('See all ceremonies'), href: '/ceremonies' } })}</main>`;
  if (view.id !== id) Object.assign(view, { id, tab: 'plan' });
  const tasks = tasksOf(id), p = progress(c), near = fmt.daysTo(c.date), soon = near !== null && near >= 0 && near <= 1;
  const body = { plan: () => planTab(c, tasks), people: () => peopleTab(c, tasks), food: () => foodTab(c), dress: () => dressTab(c), guide: () => guideTab(c) }[view.tab]();
  return html`<header class="hero">${silk()}
      <div class="flex no-print" style="position:absolute;z-index:1;inset:calc(8px + var(--st)) var(--pad) auto;justify-content:space-between"><a class="icon-btn" href="/ceremonies" data-act="app-back" aria-label="${t('Back')}">${icon('back')}</a>${canEdit() && html`<button class="icon-btn" type="button" data-act="editCeremony" data-id="${id}" aria-label="${t('Change this ceremony')}">${icon('edit')}</button>`}</div>
      <div class="hero-text"><span class="chip">${c.done ? t('Finished') : gap(c.date) || t('No date yet')}</span><h1 tabindex="-1" style="margin-top:12px;${titleSize(ceremonyName(c))}">${ceremonyName(c)}</h1>${underTitle(c) && html`<p>${underTitle(c)}</p>`}
      <p>${whenLine(c)}</p>${c.venue && html`<p>${c.venue}</p>`}</div></header><main>
    ${soon && !c.done && html`<a class="btn" href="/today">${icon('sun', 22)}${t('Open the day view')}</a>`}
    ${!c.date && canEdit() && html`<button class="btn" type="button" data-act="setDate" data-id="${id}">${icon('calendar', 22)}${t('Choose the date')}</button>`}
    ${(c.date || c.venue) && html`<div class="act-row">${c.date && !isOver(c) && html`<button class="btn ghost small" type="button" style="padding-inline:8px" data-act="calendar" data-id="${id}" aria-label="${t('Add to my calendar')}">${icon('calendar', 20)}${t('Calendar')}</button>`}${c.venue && html`<a class="btn ghost small" style="padding-inline:8px" href="${placeLink(c.venue)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}${t('Map')}</a>`}${c.date && html`<button class="btn ghost small" type="button" style="padding-inline:8px" data-act="tell" data-id="${id}" aria-label="${t('Tell someone on WhatsApp')}">${icon('share', 20)}${t('Share')}</button>`}</div>`}
    ${p.all > 0 && html`<div class="flex" style="gap:16px;max-width:560px"><div class="grow">${ui.bar(p.pct)}</div><span class="muted">${p.done === p.all ? t('All ready') : t('{done} of {all} done', { done: p.done, all: p.all })}</span></div>`}
    ${fiveTabs(TABS, view.tab)}
    <div class="cols"><div>${body}</div><div>
      ${photosPart(c)}
      ${c.notes && html`<section class="panel"><h2>${t('Notes')}</h2>${paras(c.notes)}</section>`}
      ${canMoney() && c.plate > 0 && html`<p class="muted">${t('Price per plate: {amount}', { amount: fmt.inr(c.plate) })}</p>`}
      ${canEdit() && html`<button class="btn ghost wide" type="button" data-act="finish" data-id="${id}">${c.done ? t('Not finished after all') : html`${icon('check', 22)}${t('Mark as finished')}`}</button>`}</div></div></main>`;
}

const forThis = (el) => { const c = get(el.dataset.id); return { ceremony: el.dataset.id, side: c?.side || 'both' }; };
export default {
  title: (params) => (get(params?.id)?.kind === 'ceremony' && ceremonyName(get(params.id))) || t('Ceremonies'),
  render: (params) => params?.id ? onePage(params) : listPage(),
  actions: {
    ...taskActions,
    side: pickSide,
    tab(el) { view.tab = el.dataset.id; refresh(); },
    addCeremony,
    editCeremony(el) { const c = get(el.dataset.id); if (c) editCeremony(c); },
    setDate(el) { const c = get(el.dataset.id); if (c) editCeremony(c, ['date', 'time'], t('Choose the date')); },
    setDress(el) { const c = get(el.dataset.id); if (c) form('ceremony', { item: c, fields: ['dress'], title: t('What should guests wear?') }); },
    addNeed(el) { taskForm({ title: t('What do you need?'), fields: ['title', 'due', 'side', 'notes'], preset: { ...forThis(el), area: 'need' } }); },
    addTask(el) { taskForm({ preset: forThis(el) }); },
    addSlot(el) { form('slot', { fields: ['title', 'time', 'who'], preset: { ceremony: el.dataset.id } }); },
    addVendor(el) { form('vendor', { preset: { ceremonies: [el.dataset.id] } }); },
    addDish(el) { form('dish', { preset: { ceremony: el.dataset.id } }); },
    addOutfit(el) { form('outfit', { preset: { ceremony: el.dataset.id } }); },
    editItem(el) { const item = get(el.dataset.id); if (item) form(item.kind, { item }); },
    calendar(el) { const c = get(el.dataset.id); if (c) return saveCalendar([ceremonyEvent(c)], 'ceremony.ics'); },
    calendarAll: () => saveCalendar(ordered().filter((c) => c.date).map(ceremonyEvent)),
    tell(el) {
      const c = get(el.dataset.id), names = and([S.wedding?.bride, S.wedding?.groom]);
      if (c) whatsapp('', [`${ceremonyName(c)}${ceremonyMeaning(c) ? ` (${ceremonyMeaning(c)})` : ''}${names ? `, ${names}` : ''}`, whenLine(c), c.venue, c.venue && placeLink(c.venue), c.dress && t('What to wear: {dress}', { dress: c.dress })].filter(Boolean).join('\n'));
    },
    async finish(el) {
      const id = el.dataset.id, c = get(id);
      if (!c) return;
      if (c.done) return save(id, { done: false });
      celebrate(el);
      const open = tasksOf(id).filter((it) => !it.done).length;
      if (await save(id, { done: true })) toast(open ? tn('{ceremony} is finished. {n} task still open.', '{ceremony} is finished. {n} tasks still open.', open, { ceremony: ceremonyName(c) }) : t('{ceremony} is finished', { ceremony: ceremonyName(c) }), { undo: () => save(id, { done: false }) });
    },
  },
};
