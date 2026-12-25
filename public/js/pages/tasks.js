// Everything the task pages share: rows, finishing, giving work to people, sharing it out, new dates, calendar files.
import { ApiError, S, add, addPhoto, assignPicker, avatar, bySide, canEdit, canWrite, celebrate, copy, fields, fmt, form, get, html, icon, list, memberName, photosOf, refresh, remove, removeSoon, save, saveMany, sheet, showErrors, toast, ui, whatsapp, ceremonyName } from '../core.js';
import { dateText, language, listText, parts, t, tn } from '../i18n.js';
import { KINDS } from '../schema.js';

const and = (names) => listText(names.filter(Boolean));
// ---------- ceremonies in order, and sides (home and ceremonies use these too) ----------
const STAGES = KINDS.ceremony.f.stage.o, last = '9999';
// Same day and no time: the order in which the tradition does them. Nothing stores an order, so it is read from the tradition.
const usual = (c) => { const i = (S.theme?.ceremonies || []).findIndex((x) => x.name === c.name); return i >= 0 ? i : c.key === 'wedding' ? -1 : 99; };
export const ordered = () => list('ceremony').sort((a, b) => (a.date || last).localeCompare(b.date || last)
  || (a.date ? 0 : (a.off ?? 999) - (b.off ?? 999)) || (a.time && b.time ? a.time.localeCompare(b.time) : 0)
  || STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || usual(a) - usual(b) || a.id.localeCompare(b.id));
export const isOver = (c) => !!c.done || (!!c.date && c.date < fmt.today());
export const nextUp = () => ordered().find((c) => !isOver(c));
export const SIDES = [['all', t('Everyone')], ['bride', t('Bride')], ['groom', t('Groom')]];
export const sideTabs = () => html`<div>${ui.tabs(SIDES, S.side, 'side', { label: t('Whose side') })}</div>`;
export const pickSide = (el) => { S.side = el.dataset.id; refresh(); };

// ---------- words and dates ----------
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// "12 Feb", with the year when it is far away. The weekday is left out.
export const shortDate = (d) => {
  const s = fmt.date(d);
  if (!s || language() === 'en') return s.replace(/^\w+ /, '');
  return dateText(new Date(`${String(d).slice(0, 10)}T12:00`), { day: 'numeric', month: 'short', ...(Math.abs(fmt.daysTo(d)) > 300 && { year: 'numeric' }) });
};
export const monthOf = (d) => (language() === 'en' ? shortDate(d).split(' ')[1] || '' : dateText(new Date(`${String(d).slice(0, 10)}T12:00`), { month: 'short' }));
const two = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const plusDays = (n, from) => { const d = from ? new Date(`${from}T12:00`) : new Date(); d.setDate(d.getDate() + n); return iso(d); };
export const when = (d) => { const n = fmt.daysTo(d); return n === null ? '' : n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : n === -1 ? t('Yesterday') : shortDate(d); };
export const isLate = (it) => !it.done && !!it.due && it.due < fmt.today();
// The day something was finished, here and not in London. doneAt is a full time written by the server.
export const doneDay = (it) => (it.doneAt ? iso(new Date(it.doneAt)) : '');
export const newest = (a, b) => (b.doneAt || '').localeCompare(a.doneAt || '');
export function dueText(it) {
  if (!it.due) return '';
  const day = when(it.due);
  return it.done ? day : isLate(it) ? html`<span style="color:var(--due-text)">${fmt.daysTo(it.due) === -1 ? t('Was for yesterday') : t('Was for {date}', { date: day })}</span>` : fmt.daysTo(it.due) === 0 ? html`<span style="color:var(--due-text)">${t('Today')}</span>` : day;
}
export const doer = (it) => memberName(it.assignee) || it.who?.trim() || '';

// Ticked on this visit: they stay in view, so nothing jumps away under a finger. A new page starts afresh.
const fresh = { key: '', ids: new Set() };
export const justTicked = () => { const k = history.state?.k || ''; if (fresh.key !== k) { fresh.key = k; fresh.ids.clear(); } return fresh.ids; };

// ---------- one line of a list ----------
const counts = (id) => { const p = photosOf(id).length, c = S.comments[id] || 0; return html`${p > 0 && html`<span class="flex" style="gap:4px">${icon('camera', 16)}<span class="sr">${t('Photos:')} </span>${p}</span>`}${c > 0 && html`<span class="flex" style="gap:4px">${icon('chat', 16)}<span class="sr">${t('Comments:')} </span>${c}</span>`}`; };
export const tickBtn = (it, may) => may ? html`<button class="tick-btn" style="margin-left:-11px" type="button" data-act="tick" data-id="${it.id}" aria-pressed="${!!it.done}" aria-label="${t('Finished')}: ${it.title}"><span class="tick ${it.done ? 'on' : ''}">${icon('check', 16)}</span></button>`
  : html`<span class="tick-btn" style="margin-left:-11px" role="img" aria-label="${it.done ? t('Done') : t('Not done yet')}"><span class="tick ${it.done ? 'on' : ''}" ${!it.done && html`style="border-color:var(--track)"`}>${icon('check', 16)}</span></span>`;
// The circle finishes it, the words open it, the face gives it to someone. A finished one asks for a photo instead.
export function taskRow(it, sub) {
  const may = canWrite('task'), who = doer(it), about = [sub ?? (!it.assignee && it.who), it.done ? '' : dueText(it)].filter(Boolean);
  return html`<li class="flex">${tickBtn(it, may)}<a class="row ${it.done ? 'done' : ''}" style="padding-left:6px;padding-right:8px" href="/task/${it.id}"><span class="row-main"><span class="row-title">${it.title}</span><span class="row-sub" style="display:flex;flex-wrap:wrap;gap:0 12px;align-items:center">${about.map((x) => html`<span>${x}</span>`)}${counts(it.id)}</span></span></a>
    ${it.done && may && S.photos && !photosOf(it.id).length ? html`<button class="icon-btn" type="button" data-act="app-photo-add" data-id="${it.id}" aria-label="${t('Add a photo of {title}', { title: it.title })}">${icon('camera', 22)}</button>`
      : may && !it.done ? html`<button class="icon-btn" type="button" data-act="give" data-id="${it.id}" aria-label="${who ? t('{name} is doing this. Change', { name: who }) : t('Give to someone')}: ${it.title}">${avatar(it.assignee || it.who, 36)}</button>`
        : who && html`<span class="icon-btn" role="img" aria-label="${who}">${avatar(it.assignee || it.who, 36)}</span>`}</li>`;
}

// ---------- finishing ----------
export async function finish(id, el, done = true) {
  const it = get(id);
  if (!it || !canWrite(it.kind)) return false;
  if (done) { justTicked().add(id); celebrate(el?.querySelector?.('.tick') || el); }
  if (!(await save(id, { done }))) return false;
  if (done) toast(t('Done: {title}', { title: it.title }), { undo: () => save(id, { done: false }) });
  return true;
}
export const taskActions = {
  async tick(el) { const it = get(el.dataset.id); if (it) await finish(it.id, el, !it.done); },
  async give(el) { const it = get(el.dataset.id); if (it) await assignPicker(it); },
  editTask(el) { const item = get(el.dataset.id); if (item) taskForm({ item }); },
};
export function taskForm(opts = {}) {
  // A date someone picks by hand stays put when the wedding moves.
  const onSaved = async (it, data) => { if (opts.item && it && 'due' in data && Number.isFinite(it.off)) await save(it.id, { off: null }); await opts.onSaved?.(it, data); };
  return form('task', { fields: ['title', 'due', 'ceremony', 'side', 'area', 'notes'], ...opts, onSaved });
}

// ---------- giving work to people ----------
export const helpers = () => S.members.filter((m) => m.role !== 'viewer').sort((a, b) => (b.id === S.user?.id) - (a.id === S.user?.id) || a.name.localeCompare(b.name));
const openFor = (id) => list('task').filter((it) => it.assignee === id && !it.done).length;
const load = (m) => { const n = openFor(m.id); return n ? tn('{n} task to do', '{n} tasks to do', n) : t('Nothing to do yet'); };
// Asks for one person. Answers {assignee, who} to save, with their name, or null when closed.
export function pickPerson({ title = t('Who will do this?'), text, nobody = false } = {}) {
  return new Promise((done) => {
    let out = null;
    const s = sheet({ title, body: html`${text && html`<p class="muted">${text}</p>`}<div class="list">${helpers().map((m) => html`<button class="row" type="button" data-pick="${m.id}">${avatar(m, 44)}<span class="row-main"><span class="row-title">${m.id === S.user.id ? t('{name} (you)', { name: m.name }) : m.name}</span><span class="row-sub">${load(m)}</span></span>${icon('next', 20)}</button>`)}
      ${nobody && html`<button class="row" type="button" data-pick="">${avatar(null, 44)}<span class="row-main"><span class="row-title">${t('No one for now')}</span></span></button>`}</div>
      <form class="field" data-other><label for="pick-who">${t('Someone who is not in the app')}</label><div class="flex"><input id="pick-who" name="who" maxlength="160" autocomplete="off"><button class="btn ghost small" type="submit">${t('Give')}</button></div></form>`,
    onReady(root, close) {
      root.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; out = { data: { assignee: b.dataset.pick || null, who: null }, name: memberName(b.dataset.pick) }; close(); });
      root.querySelector('[data-other]').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const who = e.target.elements.who.value.trim(); if (who) { out = { data: { assignee: null, who }, name: who }; close(); } });
    } });
    s.root.addEventListener('close', (e) => { if (e.target === s.root) done(out); });
  });
}
// Saves many changes at once, with one Undo for all of them.
export async function changeMany(edits, said) {
  const before = edits.map(({ id, data }) => { const it = get(id); return it && { id, data: Object.fromEntries(Object.keys(data).map((k) => [k, it[k] ?? (k === 'done' ? false : null)])) }; }).filter(Boolean);
  if (!before.length || !(await saveMany(edits))) return false;
  toast(said, { undo: () => saveMany(before.filter((e) => get(e.id))) });
  return true;
}
export async function giveMany(ids) {
  const picked = await pickPerson({ text: tn('{n} task chosen', '{n} tasks chosen', ids.length), nobody: true });
  return !!picked && changeMany(ids.map((id) => ({ id, data: picked.data })), picked.name ? tn('{n} task given to {name}', '{n} tasks given to {name}', ids.length, { name: picked.name }) : t('No one is doing these now'));
}

// Shares out work nobody has yet. Each task goes to the person with the least to do, on the right side of the family first.
export function shareOut(tasks, people, load = {}) {
  const n = Object.fromEntries(people.map((p) => [p.id, load[p.id] || 0]));
  return [...tasks].sort((a, b) => (a.side === 'both' || !a.side) - (b.side === 'both' || !b.side) || (a.due || last).localeCompare(b.due || last)).map((it) => {
    const near = it.side && it.side !== 'both' ? people.filter((p) => p.side === it.side) : [], from = near.length ? near : people;
    const p = from.reduce((best, x) => (n[x.id] < n[best.id] ? x : best)); n[p.id]++;
    return { id: it.id, data: { assignee: p.id, who: null } };
  });
}
export function shareSheet() {
  const free = bySide(list('task')).filter((it) => !it.done && !doer(it)), soon = free.filter((it) => it.due && fmt.daysTo(it.due) <= 30);
  if (!free.length) return toast(t('Every task already has someone.'));
  const people = helpers();
  let which = soon.length && soon.length < free.length ? 'soon' : 'all';
  const s = sheet({ title: t('Share the work'), body: html`<p class="muted">${t('Choose who can help. Each task goes to the person with the least to do, and you can change any of them later.')}</p>
    ${soon.length > 0 && soon.length < free.length && html`<fieldset class="field"><legend>${t('Which tasks')}</legend><div class="seg">${[['soon', t('Next 30 days ({n})', { n: soon.length })], ['all', t('All ({n})', { n: free.length })]].map(([k, l]) => html`<label><input type="radio" name="which" value="${k}" ${k === which ? 'checked' : ''}><span>${l}</span></label>`)}</div></fieldset>`}
    <div class="list">${people.map((m) => html`<label class="row">${avatar(m, 44)}<span class="row-main"><span class="row-title">${m.id === S.user.id ? t('{name} (you)', { name: m.name }) : m.name}</span><span class="row-sub" data-gets="${m.id}">${load(m)}</span></span><input type="checkbox" name="person" value="${m.id}" checked></label>`)}</div>
    ${people.length < 2 && html`<p class="notice">${t('Only you are here so far.')} ${parts('{link} to share the work.', { link: html`<a href="/family">${t('Invite your family')}</a>` })}</p>`}`,
  foot: html`<button class="btn" type="button" data-share>${t('Share')}</button>` });
  const root = s.root, btn = root.querySelector('[data-share]');
  let edits = [];
  const count = () => {
    which = root.querySelector('[name=which]:checked')?.value || which;
    const on = new Set([...root.querySelectorAll('[name=person]:checked')].map((x) => x.value)), chosen = people.filter((p) => on.has(p.id));
    edits = chosen.length ? shareOut(which === 'soon' ? soon : free, chosen, Object.fromEntries(chosen.map((p) => [p.id, openFor(p.id)]))) : [];
    for (const el of root.querySelectorAll('[data-gets]')) { const n = edits.filter((e) => e.data.assignee === el.dataset.gets).length, has = openFor(el.dataset.gets); el.textContent = on.has(el.dataset.gets) ? has ? t('Gets {n} more, has {now} now', { n, now: has }) : t('Gets {n} more', { n }) : t('Not this time'); }
    btn.disabled = !edits.length; btn.textContent = edits.length ? tn('Share {n} task', 'Share {n} tasks', edits.length) : t('Choose someone');
  };
  root.addEventListener('change', count); count();
  btn.onclick = async () => { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); if (await changeMany(edits, tn('{n} task shared out', '{n} tasks shared out', edits.length))) s.close(); else { btn.disabled = false; btn.removeAttribute('aria-busy'); } };
}

// ---------- new dates ----------
export function moveSheet(ids, title = t('Choose a new date')) {
  const s = sheet({ title, body: html`<p class="muted">${tn('{n} task. No hurry, pick what suits you.', '{n} tasks. No hurry, pick what suits you.', ids.length)}</p><div class="list">${[['1', t('Tomorrow')], ['7', t('In a week')], ['14', t('In two weeks')]].map(([n, l]) => html`<button class="row" type="button" data-in="${n}"><span class="row-main row-title">${l}</span><span class="row-right muted">${shortDate(plusDays(+n))}</span></button>`)}
      ${ids.length > 2 && html`<button class="row" type="button" data-in="spread"><span class="row-main"><span class="row-title">${t('Spread over the next two weeks')}</span><span class="row-sub">${t('A few each day')}</span></span></button>`}</div>
    <form class="field" data-day><label for="move-day">${t('Another day')}</label><div class="flex"><input id="move-day" name="day" type="date" required><button class="btn ghost small" type="submit">${t('Set')}</button></div></form>` });
  const set = (at) => { s.close(); return changeMany(ids.map((id, i) => ({ id, data: { due: at(i), ...(get(id)?.kind === 'task' && { off: null }) } })), ids.length > 1 ? t('New dates are set') : t('Moved to {date}', { date: shortDate(at(0)) })); };
  s.root.addEventListener('click', (e) => { const n = e.target.closest('[data-in]')?.dataset.in; if (n) set((i) => plusDays(n === 'spread' ? 1 + Math.floor((i * 14) / ids.length) : +n)); });
  s.root.querySelector('[data-day]').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const d = e.target.elements.day.value; if (d) set(() => d); });
}
// A list in plain words, for someone who is not in the app.
export function tellThem(ids) {
  const tasks = ids.map(get).filter(Boolean), names = and([S.wedding?.bride, S.wedding?.groom]);
  whatsapp('', `${names ? t('For the wedding of {names}', { names }) : t('For the wedding')}\n${tasks.length > 1 ? t('Please can you help with these:') : t('Please can you help with this:')}\n${tasks.map((it) => `- ${[it.title, get(it.ceremony) && t('for {ceremony}', { ceremony: ceremonyName(get(it.ceremony)) }), it.due && t('by {date}', { date: fmt.date(it.due) })].filter(Boolean).join(', ')}${it.notes && tasks.length === 1 ? `\n${it.notes}` : ''}`).join('\n')}`);
}

// ---------- my own list ----------
// Moves a private thing to the shared list. data: who gets it.
export async function shareTodo(id, data = {}, name = '') {
  const it = get(id), old = it && { ...it.data };
  if (!it || !canEdit()) return null;
  const made = await add('task', { title: it.title, due: it.due, ceremony: it.ceremony, notes: it.notes, side: ['bride', 'groom'].includes(S.side) ? S.side : 'both', ...data });
  if (!made) return null;
  if (!(await remove(id))) { await remove(made.id); return null; }   // never in both lists
  toast(name ? t('Given to {name}', { name }) : t('Everyone can see this now'), { undo: async () => { if (await add('todo', old)) await remove(made.id); } });
  return made;
}
export function todoSheet(id) {
  const it = get(id);
  if (!it) return;
  const at = ceremonyName(get(it.ceremony)), row = (act, pic, title, sub) => html`<button class="row" type="button" data-do="${act}">${icon(pic, 22)}<span class="row-main"><span class="row-title">${title}</span>${sub && html`<span class="row-sub">${sub}</span>`}</span></button>`;
  const s = sheet({ title: it.title, body: html`<p class="muted">${[at, it.due && fmt.date(it.due), it.due && it.remind && t('reminder at {time}', { time: fmt.time(it.remind) }), t('only you can see this')].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}</p>${it.notes && html`<div class="panel" style="white-space:pre-wrap">${it.notes}</div>`}
    <div class="list">${row('remind', 'bell', it.remind ? t('Change the reminder') : t('Remind me'), !it.remind && t('Pick a day and a time'))}${row('edit', 'edit', t('Change it'))}${canEdit() && row('give', 'user', t('Give to someone'), t('It moves to the wedding list'))}${canEdit() && row('share', 'family', t('Share with everyone'), t('It moves to the wedding list'))}${row('delete', 'trash', t('Delete'))}</div>`,
  foot: html`<button class="btn ${it.done ? 'soft' : ''}" type="button" data-do="done">${icon(it.done ? 'back' : 'check', 20)}${it.done ? t('Not done yet') : t('Mark as done')}</button>` });
  s.root.addEventListener('click', async (e) => {
    const what = e.target.closest('[data-do]')?.dataset.do;
    if (!what) return;
    s.close();
    if (what === 'done') await finish(id, null, !it.done);
    if (what === 'edit') form('todo', { item: it, fields: ['title', 'due', 'remind', 'ceremony', 'notes'] });
    if (what === 'remind') remindSheet(id);
    if (what === 'share') await shareTodo(id);
    if (what === 'give') { const p = await pickPerson({ text: it.title }); if (p) await shareTodo(id, p.data, p.name); }
    if (what === 'delete') removeSoon(id, t('Deleted'));
  });
}
// "We will remind you tomorrow at 9:00 am"
export const willRemind = (d, at) => {
  const n = fmt.daysTo(d), time = fmt.time(at);
  return n === 0 ? t('We will remind you today at {time}', { time }) : n === 1 ? t('We will remind you tomorrow at {time}', { time }) : t('We will remind you on {date} at {time}', { date: shortDate(d), time });
};
export function remindSheet(id) {
  const it = get(id);
  if (!it) return;
  const late = new Date().getHours() >= 20;
  const s = sheet({ title: t('Remind me'), body: html`<p class="muted">${it.title}</p><div class="quick">${[!late && ['0', '20:00', t('Tonight at 8')], ['1', '09:00', t('Tomorrow at 9')], ['7', '09:00', t('In a week')]].filter(Boolean).map(([d, h, l]) => html`<button type="button" data-at="${d} ${h}">${l}</button>`)}</div>
    <form data-when>${fields.html('todo', ['due', 'remind'], { due: it.due || fmt.today(), remind: it.remind || '09:00' })}<button class="btn wide" type="submit" style="margin-top:20px">${t('Set reminder')}</button></form>
    ${it.remind && html`<button class="btn link small" type="button" data-off>${t('Turn the reminder off')}</button>`}` });
  const set = async (due, remind) => { if (await save(id, { due, remind })) { s.close(); toast(remind ? willRemind(due, remind) : t('The reminder is off')); } };
  const f = s.root.querySelector('[data-when]');
  fields.wire(f);
  s.root.addEventListener('click', (e) => { const b = e.target.closest('[data-at]'); if (b) { const [d, h] = b.dataset.at.split(' '); set(plusDays(+d), h); } if (e.target.closest('[data-off]')) set(it.due, null); });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); e.stopPropagation();
    const { due, remind } = fields.read(f, 'todo', ['due', 'remind']), now = new Date();
    const wrong = { ...(!due && { due: t('Pick a day') }), ...(!remind && { remind: t('Pick a time') }) };
    if (due && remind && `${due} ${remind}` <= `${fmt.today()} ${two(now.getHours())}:${two(now.getMinutes())}`) wrong.remind = t('That time has passed');
    if (Object.keys(wrong).length) return showErrors(f, wrong);
    set(due, remind);
  });
}

// ---------- calendar files (.ics) ----------
const native = !!window.Capacitor?.isNativePlatform?.();
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const utc = (d) => d.toISOString().replace(/[-:]|\.\d+/g, '');
// Lines may be at most 75 bytes; longer ones go on in the next line after a space.
function fold(line) {
  const out = []; let now = '', size = 0;
  for (const ch of line) { const n = new TextEncoder().encode(ch).length; if (size + n > 73) { out.push(now); now = ''; size = 0; } now += ch; size += n; }
  return [...out, now].join('\r\n ');
}
// events: [{id, title, date, time?, hours?, place?, text?}]. Times are Indian time.
export function icsOf(events, stamp = new Date()) {
  const body = events.filter((e) => e.date).flatMap((e) => {
    const start = e.time && new Date(`${e.date}T${e.time}:00+05:30`);
    return ['BEGIN:VEVENT', `UID:${e.id}@big-fat-wedding`, `DTSTAMP:${utc(stamp)}`, ...(start ? [`DTSTART:${utc(start)}`, `DTEND:${utc(new Date(+start + (e.hours || 2) * 36e5))}`] : [`DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${plusDays(1, e.date).replace(/-/g, '')}`]),
      `SUMMARY:${esc(e.title)}`, e.place && `LOCATION:${esc(e.place)}`, e.text && `DESCRIPTION:${esc(e.text)}`, 'END:VEVENT'].filter(Boolean);
  });
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Big Fat Wedding//Wedding plan//EN', 'CALSCALE:GREGORIAN', ...body, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
export const ceremonyEvent = (c) => ({ id: c.id, title: ceremonyName(c), date: c.date, time: c.time, hours: 3, place: c.venue, text: c.dress && t('Dress: {dress}', { dress: c.dress }) });
export async function saveCalendar(events, name = 'wedding.ics') {
  if (!events.some((e) => e.date)) return toast(t('There is no date to save yet.'));
  const text = icsOf(events), cap = window.Capacitor?.Plugins;
  if (native) {
    if (!cap?.Share || !cap?.Filesystem) return copy(events.map((e) => `${e.title}: ${fmt.date(e.date)} ${fmt.time(e.time)}`).join('\n'));
    try { const { uri } = await cap.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' }); await cap.Share.share({ files: [uri] }); } catch (e) { if (!/cancel/i.test(e.message)) throw new ApiError(t('That did not work. Please try again.'), 0); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t('Saved. Open the file to add it to your calendar.'));
}

// Asks for a photo of finished work, on pages where there is room for a question.
export async function askPhoto(id) {
  if (!S.photos || photosOf(id).length) return;
  const it = get(id), s = sheet({ title: t('Add a photo of it?'), body: html`<p>${it?.title ? t('The family will see "{title}" in the album of finished work.', { title: it.title }) : t('The family will see it in the album of finished work.')}</p>`,
    foot: html`<button class="btn ghost" type="button" data-close>${t('Not now')}</button><button class="btn" type="button" data-photo>${icon('camera', 20)}${t('Add a photo')}</button>` });
  s.root.querySelector('[data-photo]').onclick = () => { s.close(); addPhoto(id); };
}
