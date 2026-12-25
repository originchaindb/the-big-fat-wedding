// The running order of songs and dances, practice times, and the list for the DJ. /sangeet, /sangeet?at=<ceremony>, /sangeet?show=<performance>
import { API_BASE, S, add, calm, canEdit, celebrate, ceremonyName, copy, fmt, form, get, go, html, icon, list, refresh, save, saveMany, spot, toast, ui, whatsapp } from '../core.js';
import { listText, t, tn } from '../i18n.js';
import { sings } from './ceremonies.js';
import { ordered, saveCalendar, when, willRemind } from './tasks.js';

const and = (names) => listText(names.filter(Boolean));
const GUESS = 4, GAP = 2;   // minutes: for a performance with no length yet, and between two performances
const view = { wid: null, at: null, order: false };

// ---------- the running order ----------
const at = (id) => (get(id)?.kind === 'ceremony' ? id : '');
const placeOf = (p) => p.order ?? 1e5;
export const performances = (ceremony) => list('performance').filter((p) => ceremony === undefined || at(p.ceremony) === ceremony).sort((a, b) => placeOf(a) - placeOf(b) || a.rev - b.rev || (a.id < b.id ? -1 : 1));
const lastPlace = (ceremony) => Math.min(9999, Math.max(-1, ...performances(ceremony).map((p) => p.order ?? 0)) + 1);
const mins = (it) => { const m = /^(\d\d):(\d\d)/.exec(it || ''); return m ? +m[1] * 60 + +m[2] : null; };
const clock = (n) => { const m = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
// The family can say when the dances begin. It is an ordinary time in the ceremony's own list.
const startSlot = (c) => list('slot').find((s) => s.ceremony === c && s.time && (/perform|dances? begin/i.test(s.title) || s.title === t('Performances begin')));
// → { rows: [{ p, n, time }], total, unknown, start }. Times are a guide.
export function programme(ceremony) {
  const all = performances(ceremony), start = mins(startSlot(ceremony)?.time || get(ceremony)?.time);
  let now = start ?? 0, total = 0;
  const rows = all.map((p, i) => { const time = start === null ? '' : clock(now), long = p.minutes || GUESS; now += long + GAP; total += p.minutes || 0; return { p, n: i + 1, time }; });
  return { rows, total, unknown: all.filter((p) => !p.minutes).length, start, end: start === null || !all.length ? '' : clock(now - GAP) };
}
// Gives every performance its place. Only the ones that moved are saved.
const setOrder = (ids) => { const edits = ids.map((id, i) => ({ id, data: { order: i } })).filter((e) => get(e.id)?.order !== e.data.order); return edits.length ? saveMany(edits) : null; };
function step(id, by) {
  const ids = performances(at(get(id)?.ceremony)).map((p) => p.id), i = ids.indexOf(id), to = i + by;
  if (i < 0 || to < 0 || to >= ids.length) return;
  [ids[i], ids[to]] = [ids[to], ids[i]];
  setOrder(ids);   // not awaited, so quick taps all count
  const say = document.getElementById('say'); if (say) say.textContent = t('{title}, now {n} of {total}', { title: get(id).title, n: to + 1, total: ids.length });
}
// Which ceremony's list to show: the one asked for, the one with performances, or the sangeet itself.
const places = () => ordered().filter((c) => sings(c) || performances(c.id).length);
function chosen() {
  const all = places().map((c) => c.id), loose = performances('').length > 0;
  const own = view.at !== null && (view.at ? at(view.at) : loose);
  return own ? view.at : all.find((id) => performances(id).length) ?? (loose ? '' : all[0] ?? '');
}

// ---------- words ----------
const minutes = (n) => tn('{n} minute', '{n} minutes', n);
const about = (p) => [p.performers, p.song].filter(Boolean).join(', ');
const practice = (p) => [when(p.practiceDate), fmt.time(p.practiceTime), p.practicePlace].filter(Boolean).join(', ');
const nextPractice = (p) => !!p.practiceDate && p.practiceDate >= fmt.today();
const names = () => and([S.wedding?.bride, S.wedding?.groom]);
const heading = (c) => (c ? `${ceremonyName(get(c))}${names() ? `, ${names()}` : ''}` : names() || t('Performances'));
function asText(c) {
  const { rows, total, end } = programme(c), day = get(c);
  return [`*${heading(c)}*`, day && [day.date && fmt.date(day.date), day.venue].filter(Boolean).join(', '), '',
    ...rows.map(({ p, n, time }) => `${n}. ${time ? `${fmt.time(time)}: ` : ''}${p.title}${p.minutes ? ` (${t('{minutes} min', { minutes: p.minutes })})` : ''}${about(p) ? `\n    ${about(p)}` : ''}`), '',
    total ? (end ? t('About {minutes} of performances, ending near {time}.', { minutes: minutes(total), time: fmt.time(end) }) : t('About {minutes} of performances.', { minutes: minutes(total) })) : ''].filter((x, i, a) => x || (i && a[i - 1])).join('\n').trim();
}
const event = (p) => ({ id: `practice-${p.id}`, title: t('Practice: {title}', { title: p.title }), date: p.practiceDate, time: p.practiceTime, hours: 1, place: p.practicePlace, text: about(p) });

// ---------- practice reminders: a private line in My list, one hour before ----------
const reminderTitle = (p) => t('Practice: {title}', { title: p.title }).slice(0, 160);
const reminder = (p) => list('todo').find((it) => !it.done && (it.title === reminderTitle(p) || it.title === `Practice: ${p.title}`.slice(0, 160)) && it.due === p.practiceDate);
async function remind(p) {
  const m = mins(p.practiceTime), time = m === null ? '09:00' : clock(Math.max(0, m - 60)), now = new Date(), here = clock(now.getHours() * 60 + now.getMinutes());
  if (`${p.practiceDate} ${time}` <= `${fmt.today()} ${here}`) return toast(t('This practice starts soon, so there is no time left for a reminder.'));
  const made = await add('todo', { title: reminderTitle(p), due: p.practiceDate, remind: time, ceremony: at(p.ceremony) || null, notes: [p.practiceTime && t('Starts at {time}', { time: fmt.time(p.practiceTime) }), p.practicePlace].filter(Boolean).join(', ') || null });
  if (made) toast(`${willRemind(p.practiceDate, time)}. ${t('It is in My list.')}`);
}

// ---------- the list ----------
const chip = (p) => (p.ready ? ui.chip(t('Ready'), 'leaf') : '');
const row = ({ p, n, time }) => html`<li><a class="row" href="/sangeet?show=${p.id}"><b class="num" aria-hidden="true" style="flex:none;width:28px;font-size:var(--f20)">${n}</b><span class="row-main"><span class="row-title">${p.title}</span>${about(p) && html`<span class="row-sub">${about(p)}</span>`}<span class="row-sub">${[time && fmt.time(time), p.minutes ? t('{minutes} min', { minutes: p.minutes }) : t('length not set')].filter(Boolean).join(', ')}</span></span>${p.ready && html`<span class="row-right">${chip(p)}</span>`}${icon('next', 20)}</a></li>`;
const mover = ({ p, n }, all) => html`<li class="flex" data-item="${p.id}" style="background:var(--ground)"><span class="icon-btn" data-drag aria-hidden="true" style="margin-left:-12px;touch-action:none;cursor:grab">${icon('drag')}</span><div class="row" style="padding-left:4px"><span class="row-main"><span class="row-title">${p.title}</span><span class="row-sub">${p.performers || (p.minutes ? t('{minutes} min', { minutes: p.minutes }) : '')}</span></span></div>
  ${[['up', -1, n === 1], ['down', 1, n === all.length]].map(([way, , end]) => html`<button class="icon-btn" type="button" data-act="${way}" data-id="${p.id}" aria-label="${way === 'up' ? t('Move up: {title}', { title: p.title }) : t('Move down: {title}', { title: p.title })}" ${end && html`aria-disabled="true" style="opacity:.3"`}><span style="display:flex;${way === 'up' ? 'transform:rotate(180deg)' : ''}">${icon('down', 22)}</span></button>`)}</li>`;
const printed = (c, { rows, total, end }) => html`<div class="print-only"><h2>${heading(c)}</h2><p>${[get(c)?.date && fmt.date(get(c).date), get(c)?.venue, total && t('about {minutes}', { minutes: minutes(total) }), end && t('ending near {time}', { time: fmt.time(end) })].filter(Boolean).join(', ')}</p><table style="width:100%;border-collapse:collapse;margin-top:12px"><thead><tr>${['', t('Time'), t('Performance'), t('Who'), t('Song'), t('Min')].map((h) => html`<th style="text-align:left;padding:6px 8px 6px 0;border-bottom:1px solid var(--ink)">${h}</th>`)}</tr></thead>
  <tbody>${rows.map(({ p, n, time }) => html`<tr>${[n, fmt.time(time), html`<b>${p.title}</b>`, p.performers, p.song, p.minutes].map((v) => html`<td style="padding:8px 8px 8px 0;border-bottom:1px solid var(--line);vertical-align:top">${v}</td>`)}</tr>`)}</tbody></table></div>`;

function practices(all) {
  const next = all.filter(nextPractice).sort((a, b) => `${a.practiceDate} ${a.practiceTime || '99'}`.localeCompare(`${b.practiceDate} ${b.practiceTime || '99'}`));
  if (!next.length) return canEdit() && html`<section><h2>${t('Practice')}</h2><p class="muted">${t('Open a performance and give it a practice day. It then shows here, with a reminder.')}</p></section>`;
  return html`<section><h2>${t('Practice')}</h2><ul class="list">${next.map((p) => { const on = !!reminder(p); return html`<li class="flex">${ui.row({ title: p.title, sub: practice(p), lead: spot('calendar'), href: `/sangeet?show=${p.id}` })}<button class="icon-btn" type="button" data-act="remind" data-id="${p.id}" aria-label="${on ? t('Reminder is set') : t('Remind me')}: ${p.title}" ${on && html`style="color:var(--link)"`}>${icon(on ? 'check' : 'bell', 22)}</button></li>`; })}</ul>
    <button class="btn ghost small" type="button" data-act="calendar">${icon('calendar', 20)}${t('Add to my calendar')}</button></section>`;
}
function listPage() {
  const c = chosen(), all = places(), prog = programme(c), { rows, total, unknown, start, end } = prog, ready = rows.filter((r) => r.p.ready).length, day = get(c), loose = performances('').length > 0, moving = view.order && canEdit() && rows.length > 1;
  const tabs = [...all.map((x) => [x.id, ceremonyName(x)]), ...(loose ? [['', all.length ? t('No ceremony') : t('All')]] : [])];
  return html`${ui.head({ title: t('Sangeet planner'), back: '/ceremonies' })}<main>
    ${tabs.length > 1 && html`<div class="no-print">${ui.tabs(tabs, c, 'at')}</div>`}
    ${!rows.length && ui.empty({ picture: 'sangeet', title: t('No performances yet'), text: S.role === 'helper' ? t('The planners can see and change the running order. Ask them when it is your turn.') : canEdit() ? t('Add each song or dance. We work out the order, the time and the length of the evening.') : t('The family is still planning the songs and dances.'), action: canEdit() && { label: t('Add a performance'), act: 'add' } })}
    ${rows.length > 0 && html`<div class="nums"><div><b>${rows.length}</b>${rows.length === 1 ? t('performance') : t('performances')}</div><div><b>${total}</b>${total === 1 ? t('minute') : t('minutes')}</div><div><b>${ready}</b>${t('ready')}</div></div>
    <div class="cols"><div><section class="no-print"><div class="h2row"><h2>${t('Running order')}</h2>${canEdit() && rows.length > 1 && html`<button type="button" data-act="order">${moving ? t('Done') : t('Change order')}</button>`}</div>
      ${moving && html`<p class="muted">${t('Drag by the dots, or use the arrows.')}</p>`}
      <ol class="list" ${moving && 'data-order'}>${moving ? rows.map((r) => mover(r, rows)) : rows.map(row)}</ol>
      ${!moving && start !== null && html`<p class="small muted">${end ? t('Times are a guide, ending near {time}.', { time: fmt.time(end) }) : t('Times are a guide.')} ${unknown ? t('We leave {gap} minutes between two performances and count {minutes} minutes where there is no length.', { gap: GAP, minutes: GUESS }) : t('We leave {gap} minutes between two performances.', { gap: GAP })}</p>`}</section>${printed(c, prog)}</div>
      <div class="no-print">${day && html`<section><h2>${t('When it starts')}</h2><div class="panel flex"><span class="grow"><b>${start === null ? t('No time yet') : fmt.time(clock(start))}</b><span class="sub">${[ceremonyName(day), day.date && fmt.date(day.date)].filter(Boolean).join(', ')}</span></span>${canEdit() && html`<button class="btn link small" style="margin:0" type="button" data-act="start" data-id="${c}">${start === null ? t('Set the time') : t('Change')}</button>`}</div></section>`}
      ${practices(rows.map((r) => r.p))}
      <section><h2>${t('Share the running order')}</h2><p class="muted">${t('For the DJ, the host and everyone performing.')}</p><div class="actions"><button class="btn ghost small" type="button" data-act="share">${icon('chat', 20)}${t('WhatsApp')}</button><button class="btn ghost small" type="button" data-act="copy">${icon('copy', 20)}${t('Copy')}</button>${!API_BASE && html`<button class="btn ghost small" type="button" data-act="print">${icon('print', 20)}${t('Print')}</button>`}</div></section></div></div>
    ${canEdit() && html`<div class="foot-bar no-print"><button class="btn" type="button" data-act="add">${icon('plus', 22)}${t('Add a performance')}</button></div>`}`}</main>`;
}

// ---------- one performance ----------
function onePage(p) {
  const c = at(p.ceremony), { rows } = programme(c), mine = rows.find((r) => r.p.id === p.id), on = reminder(p);
  return html`${ui.head({ title: p.title, back: '/sangeet', action: { label: t('Edit'), act: 'edit', id: p.id } })}<main><div class="nums"><div><b>${mine.n}</b>${t('of {n}', { n: rows.length })}</div>${mine.time && html`<div><b>${fmt.time(mine.time)}</b>${t('about')}</div>`}<div><b>${p.minutes || t('Not set')}</b>${p.minutes === 1 ? t('minute') : p.minutes ? t('minutes') : t('length')}</div></div>
    <div class="cols"><div>${ui.details(p, { skip: ['title', 'ready', 'practiceDate', 'practiceTime', 'practicePlace'] })}
      ${canEdit() && html`<button class="btn ${p.ready ? 'ghost' : ''}" type="button" data-act="ready" data-id="${p.id}">${p.ready ? t('Not ready after all') : html`${icon('check', 22)}${t('Mark as ready')}`}</button>`}</div>
    <div><section><h2>${t('Next practice')}</h2>${p.practiceDate ? html`<div class="panel"><b>${fmt.date(p.practiceDate)}${p.practiceTime && `, ${fmt.time(p.practiceTime)}`}</b>${p.practicePlace && html`<p>${p.practicePlace}</p>`}${!nextPractice(p) && html`<p class="muted">${t('This day is over.')}</p>`}</div>
        ${nextPractice(p) && html`<div class="actions">${on ? html`<a class="btn ghost small" href="/my">${icon('check', 20)}${t('Reminder set')}</a>` : html`<button class="btn ghost small" type="button" data-act="remind" data-id="${p.id}">${icon('bell', 20)}${t('Remind me')}</button>`}<button class="btn ghost small" type="button" data-act="calendar" data-id="${p.id}">${icon('calendar', 20)}${t('Calendar')}</button><button class="btn ghost small" type="button" data-act="tell" data-id="${p.id}">${icon('chat', 20)}${t('Tell them')}</button></div>`}` : html`<p class="muted">${t('No practice day yet.')}</p>`}
        ${canEdit() && html`<button class="btn link small" type="button" data-act="practice" data-id="${p.id}">${p.practiceDate ? t('Choose another day') : t('Choose a practice day')}</button>`}</section></div></div></main>`;
}

// ---------- dragging ----------
function dragging(ol) {
  ol.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('[data-drag]'), li = grip?.closest('li');
    if (!li || e.button || !e.isPrimary) return;
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    let from = e.pageY, y = e.clientY, raf = 0;
    const was = [...ol.children].map((x) => x.dataset.item).join();
    li.style.cssText += ';position:relative;z-index:2;box-shadow:var(--sh2);border-radius:var(--r1)';
    const put = () => {
      let dy = y + scrollY - from;
      const up = li.previousElementSibling, down = li.nextElementSibling;
      if (up && dy < -up.offsetHeight / 2) { from -= up.offsetHeight; dy += up.offsetHeight; up.before(li); } else if (down && dy > down.offsetHeight / 2) { from += down.offsetHeight; dy -= down.offsetHeight; down.after(li); }
      li.style.transform = `translateY(${dy}px)`;
    };
    const roll = () => { const by = y < 110 ? -8 : y > innerHeight - 170 ? 8 : 0; if (by) { scrollBy(0, by); put(); } raf = requestAnimationFrame(roll); };
    const move = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; put(); } };
    const end = async (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
      if (!calm()) await li.animate([{ transform: li.style.transform }, { transform: 'none' }], { duration: 150 }).finished.catch(() => {});
      li.style.cssText = 'background:var(--ground)';
      const ids = [...ol.children].map((x) => x.dataset.item);
      if (!ol.isConnected || ev.type === 'pointercancel') return refresh();   // the list changed under the finger
      if (ids.join() !== was) setOrder(ids);
    };
    // On the page, not on the dots: a row that changes its place lets go of the finger, and the drag would stop there.
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    raf = requestAnimationFrame(roll);
  });
}

const one = (params) => { const p = get(params.id || params.q?.show); return p?.kind === 'performance' ? p : null; };
export default {
  title: (params) => one(params)?.title || t('Sangeet planner'),
  render(params) {
    if (view.wid !== S.wid) Object.assign(view, { wid: S.wid, at: null, order: false });
    if (params.q?.at && view.asked !== params.q) Object.assign(view, { at: params.q.at, asked: params.q });
    const p = one(params);
    return p ? onePage(p) : listPage();   // a deleted one falls back to the list
  },
  after(root) { const ol = root.querySelector('[data-order]'); if (ol) dragging(ol); },
  actions: {
    at(el) { Object.assign(view, { at: el.dataset.id || '', order: false }); refresh(); },
    order() { view.order = !view.order; refresh(); },
    up(el) { step(el.dataset.id, -1); }, down(el) { step(el.dataset.id, 1); },
    add() { const c = chosen(); form('performance', { preset: c ? { ceremony: c } : {}, fix: (d) => ({ ...d, order: lastPlace(at(d.ceremony)) }) }); },
    edit(el) { const p = get(el.dataset.id); if (p) form('performance', { item: p }); },
    practice(el) { const p = get(el.dataset.id); if (p) form('performance', { item: p, fields: ['practiceDate', 'practiceTime', 'practicePlace'], title: t('Next practice') }); },
    async ready(el) { const p = get(el.dataset.id); if (!p) return; if (!p.ready) celebrate(el); if (await save(p.id, { ready: !p.ready }) && !p.ready) toast(t('{title} is ready', { title: p.title }), { undo: () => save(p.id, { ready: false }) }); },
    start(el) { const s = startSlot(el.dataset.id); form('slot', { title: t('When do the performances begin?'), fields: ['title', 'time'], again: false, ...(s ? { item: s } : { preset: { ceremony: el.dataset.id, title: t('Performances begin'), time: get(el.dataset.id)?.time || null } }) }); },
    remind(el) { const p = get(el.dataset.id); if (p) return reminder(p) ? go('/my') : remind(p); },
    calendar(el) { return saveCalendar((el.dataset.id ? [get(el.dataset.id)] : performances(chosen())).filter((p) => p && nextPractice(p)).map(event), 'practice.ics'); },
    tell(el) { const p = get(el.dataset.id); if (p) whatsapp('', `${t('Practice for {title}', { title: p.title })}\n${fmt.date(p.practiceDate)}${p.practiceTime ? `, ${fmt.time(p.practiceTime)}` : ''}${p.practicePlace ? `\n${p.practicePlace}` : ''}${p.song ? `\n${t('Song: {song}', { song: p.song })}` : ''}`); },
    share() { whatsapp('', asText(chosen())); },
    copy() { return copy(asText(chosen())); },
    print() { print(); },
  },
};
