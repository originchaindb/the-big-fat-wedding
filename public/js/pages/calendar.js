// The calendar: a month to look at, or everything in order. Ceremonies, tasks, fittings, visits and payments.
import { S, ceremonyMeaning, canEdit, canMoney, fmt, get, hrefOf, html, icon, list, officiant, openAdd, sheet, spot, spotFor, store, ui, ceremonyName } from '../core.js';
import { dateText, label, t, tn } from '../i18n.js';
import { ceremonyEvent, doer, iso, saveCalendar, shortDate, taskActions, taskRow, tickBtn, todoSheet } from './tasks.js';

const dayWords = (style) => Array.from({ length: 7 }, (_, i) => dateText(new Date(2023, 0, 1 + i, 12), { weekday: style }));   // 1 January 2023 was a Sunday
const DAYS = dayWords('long'), LETTERS = dayWords('narrow'), SHORT = dayWords('short');
const view = { as: store.get('calendar') === 'list' ? 'list' : 'month', what: 'all', month: null, day: null, past: false };
const full = (d) => dateText(new Date(`${d}T12:00`), { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const monthName = (m) => dateText(new Date(+m.slice(0, 4), +m.slice(5) - 1, 1), { month: 'long', year: 'numeric' });
const step = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return iso(d).slice(0, 7); };

// Everything with a date: {date, time, tone, item, title, sub}
function events() {
  const out = [], put = (item, date, time, tone, title, sub) => date && out.push({ item, date, time: time || '', tone, title, sub: [time && fmt.time(time), ...sub].filter(Boolean).join(', ') });
  const mine = view.what === 'mine', only = view.what === 'big', place = (d) => ceremonyName(get(d.ceremony));
  for (const c of list('ceremony')) put(c, c.date, c.time, 'big', ceremonyName(c), [c.venue]);
  if (only) return sort(out);
  for (const it of list('task')) if (!mine || it.assignee === S.user.id) put(it, it.due, '', 'task', it.title, [place(it), doer(it)]);
  for (const it of list('todo')) put(it, it.due, it.remind, 'task', it.title, [t('Just for me')]);
  if (mine) return sort(out);
  for (const o of list('outfit')) if (o.status !== 'ready') put(o, o.fittingDate, o.fittingTime, 'visit', t('Fitting: {name}', { name: o.name }), [o.forWhom, o.shop]);
  for (const b of list('booking')) put(b, b.date, b.time, 'visit', b.name, [label(b.role) || t(officiant()), b.place]);
  if (canMoney()) for (const p of list('payment')) if (p.state !== 'paid') put(p, p.date, '', 'money', t('Pay: {label}', { label: p.label }), [get(p.for)?.name, fmt.inr(p.amount)]);
  return sort(out);
}
const RANK = { big: 0, visit: 1, money: 2, task: 3 }, sort = (all) => all.sort((a, b) => a.date.localeCompare(b.date) || RANK[a.tone] - RANK[b.tone] || (a.time || '99').localeCompare(b.time || '99'));
const COLOUR = { visit: 'var(--due-text)', money: 'var(--ok-text)', task: 'var(--grey)' };

function line(e) {
  const { item: i } = e;
  if (i.kind === 'task') return taskRow(i, [ceremonyName(get(i.ceremony)), !i.assignee && i.who].filter(Boolean).join(', '));
  if (i.kind === 'todo') return html`<li class="flex">${tickBtn(i, true)}<button class="row ${i.done ? 'done' : ''}" style="padding-left:6px" type="button" data-act="openTodo" data-id="${i.id}"><span class="row-main"><span class="row-title">${e.title}</span><span class="row-sub">${e.sub}</span></span></button></li>`;
  return html`<li>${ui.row({ title: e.title, sub: e.sub, lead: spot(i.kind === 'ceremony' ? 'ceremonies' : spotFor(i)), href: hrefOf(i), right: icon('next', 20) })}</li>`;
}
const lines = (all) => html`<ul class="list">${all.map(line)}</ul>`;

function month(all) {
  const m = view.month, first = new Date(+m.slice(0, 4), +m.slice(5) - 1, 1), days = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), today = fmt.today();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
  const by = Map.groupBy ? Map.groupBy(all, (e) => e.date) : all.reduce((o, e) => o.set(e.date, [...(o.get(e.date) || []), e]), new Map());
  const cell = (d) => {
    if (!d) return html`<span></span>`;
    const has = by.get(d) || [], big = has.some((e) => e.tone === 'big'), on = d === view.day, rest = [...new Set(has.filter((e) => e.tone !== 'big' && !e.item.done).map((e) => e.tone))];
    const paint = on ? 'background:var(--accent);color:var(--on-accent)' : big ? 'background:var(--soft);color:var(--link);box-shadow:inset 0 0 0 1.5px var(--link)' : d === today ? 'background:var(--soft)' : 'background:none';
    return html`<button type="button" data-act="day" data-id="${d}" aria-pressed="${on}" ${d === today && html`aria-current="date"`} aria-label="${full(d)}${has.length ? `, ${has.filter((e) => e.tone === 'big').map((e) => e.title).join(', ') || tn('{n} thing', '{n} things', has.length)}` : ''}" style="min-width:0;min-height:52px;padding:4px 0;border:0;border-radius:var(--r1);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-weight:${has.length || d === today ? 600 : 400};${paint}"><span>${+d.slice(8)}</span><span style="display:flex;gap:3px;height:6px">${rest.map((it) => html`<i style="width:6px;height:6px;border-radius:50%;background:${on ? 'currentColor' : COLOUR[it]}"></i>`)}</span></button>`;
  };
  const here = by.get(view.day) || [], next = all.find((e) => e.date >= today && e.date.slice(0, 7) >= m && e.tone === 'big') || all.find((e) => e.date > `${m}-31`), empty = !all.some((e) => e.date.startsWith(m));
  return html`<div class="cols"><div><section class="panel" style="padding:12px">
      <div class="flex" style="gap:4px"><button class="icon-btn" type="button" data-act="turn" data-id="-1" aria-label="${t('Month before')}">${icon('back')}</button><h2 class="grow center" aria-live="polite" style="font-size:var(--f20);margin:0">${monthName(m)}</h2><button class="icon-btn" style="margin:0" type="button" data-act="turn" data-id="1" aria-label="${t('Next month')}">${icon('next')}</button></div>
      <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px 2px">${DAYS.map((d, i) => html`<span class="center small muted" style="padding:4px 0"><span aria-hidden="true">${LETTERS[i]}</span><span class="sr">${d}</span></span>`)}${cells.map(cell)}</div></section>
      <div class="chips"><span class="flex small muted" style="gap:6px"><i style="width:18px;height:18px;border-radius:6px;background:var(--soft);box-shadow:inset 0 0 0 1.5px var(--link)"></i>${t('Ceremony')}</span>${[ view.what !== 'big' && [COLOUR.task, t('Task')], view.what === 'all' && [COLOUR.visit, t('Visit or fitting')], view.what === 'all' && canMoney() && [COLOUR.money, t('Payment')]].filter(Boolean).map(([c, l]) => html`<span class="flex small muted" style="gap:6px"><i style="width:10px;height:10px;border-radius:50%;background:${c}"></i>${l}</span>`)}</div></div>
    <div><section><div class="h2row"><h2>${view.day === today ? t('Today') : full(view.day)}</h2>${view.day !== today && html`<button type="button" data-act="today">${t('Go to today')}</button>`}</div>${here.length ? lines(here) : html`<p class="muted">${t('Nothing on this day.')}</p>`}
      ${canEdit() ? html`<button class="btn ghost small" type="button" data-act="addHere">${icon('plus', 20)}${t('Add for this day')}</button>` : html`<button class="btn ghost small" type="button" data-act="addMine">${icon('plus', 20)}${t('Add to my list')}</button>`}</section>
      ${empty && next && html`<button class="pick" type="button" data-act="jump" data-id="${next.date}">${spot('ceremonies')}<span><b>${t('Nothing this month')}</b>${t('Next is {title}, {date}', { title: next.title, date: fmt.date(next.date) })}</span></button>`}</div></div>`;
}
function agenda(all) {
  const today = fmt.today(), past = all.filter((e) => e.date < today && !(e.item.done && e.tone === 'task')), coming = all.filter((e) => e.date >= today && !(e.item.done && e.tone === 'task')), show = view.past ? [...past, ...coming] : coming, months = [...new Set(show.map((e) => e.date.slice(0, 7)))];
  const card = (e) => html`<a class="card" href="${hrefOf(e.item)}"><div><b>${e.title}</b><span class="sub">${[ceremonyMeaning(e.item), e.sub].filter(Boolean).join(', ')}</span></div></a>`;
  return html`${past.length > 0 && html`<button class="btn ghost small" type="button" data-act="past">${view.past ? t('Hide earlier days') : t('Show {n} from earlier days', { n: past.length })}</button>`}
    ${months.map((m) => html`<section><h2>${monthName(m)}</h2>${[...new Set(show.filter((e) => e.date.startsWith(m)).map((e) => e.date))].map((d) => { const day = show.filter((e) => e.date === d), rest = day.filter((e) => e.tone !== 'big'); return html`<div style="display:grid;grid-template-columns:52px minmax(0,1fr);gap:12px;align-items:start"><h3 class="center" style="padding-top:10px" aria-label="${full(d)}"><span class="small ${d === today ? 't-accent' : 'muted'}" style="display:block;font-weight:600">${d === today ? t('Today') : SHORT[new Date(`${d}T12:00`).getDay()]}</span><span class="num" style="font-size:var(--f28);line-height:1">${+d.slice(8)}</span></h3><div class="stack" style="gap:8px">${day.filter((e) => e.tone === 'big').map(card)}${rest.length > 0 && lines(rest)}</div></div>`; })}</section>`)}
    ${!coming.length && ui.empty({ picture: 'calendar', title: t('Nothing coming up'), text: t('Ceremonies and tasks with a date show here.'), action: view.what !== 'all' ? { label: t('Show everything'), act: 'what', id: 'all' } : { label: t('See the ceremonies'), href: '/ceremonies' } })}`;
}

export default {
  title: t('Calendar'),
  render() {
    const all = events(), next = all.find((e) => e.tone === 'big' && e.date >= fmt.today());
    view.day ||= fmt.today(); view.month ||= view.day.slice(0, 7);
    return html`${ui.head({ title: t('Calendar'), sub: next ? t('Next: {title}, {date}', { title: next.title, date: shortDate(next.date) }) : t('All your dates in one place'), action: { icon: 'download', label: t('Save to phone'), act: 'save', any: true } })}<main>
      <div class="stack" style="gap:16px">${ui.tabs([['month', t('Month')], ['list', t('In order')]], view.as, 'as', { label: t('Month or list') })}${ui.tabs([['all', t('Everything')], ['big', t('Ceremonies')], ['mine', t('For me')]], view.what, 'what', { chips: true })}</div>
      ${view.as === 'month' ? month(all) : html`<div class="stack" style="gap:28px">${agenda(all)}</div>`}</main>`;
  },
  actions: {
    ...taskActions,
    as(el) { view.as = el.dataset.id; store.set('calendar', view.as); },
    what(el) { view.what = el.dataset.id; },
    day(el) { view.day = el.dataset.id; },
    turn(el) { view.month = step(view.month, +el.dataset.id); const it = fmt.today(); view.day = it.startsWith(view.month) ? it : events().find((e) => e.date.startsWith(view.month))?.date || `${view.month}-01`; },
    jump(el) { view.day = el.dataset.id; view.month = view.day.slice(0, 7); },
    today() { view.day = fmt.today(); view.month = view.day.slice(0, 7); },
    past() { view.past = !view.past; },
    openTodo(el) { todoSheet(el.dataset.id); },
    addHere() { openAdd('task', { due: view.day }); },
    addMine() { openAdd('todo', { due: view.day }); },
    save() {
      const days = list('ceremony').filter((c) => c.date).map(ceremonyEvent), mine = [...list('task').filter((it) => it.assignee === S.user.id), ...list('todo')].filter((it) => it.due && !it.done).map((it) => ({ id: it.id, title: it.title, date: it.due, time: it.remind, hours: 0.5, text: it.notes }));
      const s = sheet({ title: t('Save to my calendar'), body: html`<p class="muted">${t('This makes a file for the calendar on your phone or computer. If a date changes here later, save it again.')}</p><div class="list">${days.length > 0 && html`<button class="row" type="button" data-save="days">${spot('ceremonies')}<span class="row-main"><span class="row-title">${t('The ceremonies')}</span><span class="row-sub">${tn('{n} date', '{n} dates', days.length)}</span></span>${icon('download', 20)}</button>`}${mine.length > 0 && html`<button class="row" type="button" data-save="all">${spot('my')}<span class="row-main"><span class="row-title">${days.length ? t('Ceremonies and my own list') : t('My own list')}</span><span class="row-sub">${tn('{n} date', '{n} dates', days.length + mine.length)}</span></span>${icon('download', 20)}</button>`}</div>${!days.length && !mine.length && html`<p class="notice">${t('There are no dates yet. Give a ceremony a date first.')}</p>`}` });
      s.root.addEventListener('click', (e) => { const k = e.target.closest('[data-save]')?.dataset.save; if (k) { s.close(); saveCalendar(k === 'days' ? days : [...days, ...mine], 'big-fat-wedding-wedding.ics'); } });
    },
  },
};
