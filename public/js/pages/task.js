// One task: who is doing it, the details, photos, comments, and finishing it.
import { API_BASE, ApiError, S, api, assignPicker, avatar, canEdit, canWrite, ceremonyMeaning, ceremonyName, confirmSheet, copy, fmt, get, hrefOf, html, icon, memberName, officiant, photoStrip, photosOf, refresh, save, spot, ui } from '../core.js';
import { t, tn } from '../i18n.js';
import { voiceStrip } from '../voice.js';
import { askPhoto, doer, doneDay, finish, isLate, taskForm, tellThem, when } from './tasks.js';

const talk = new Map();   // task id → {list, seen, error}
const AREAS = { plan: t('Planning'), need: t('Things to keep ready'), shopping: t('Shopping'), jewellery: t('Jewellery'), food: t('Food'), guests: t('Guests'), paperwork: t('Papers'), travel: t('Travel') };
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 6e4), d = new Date(ms), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return m < 1 ? t('Just now') : m < 60 ? tn('{n} minute ago', '{n} minutes ago', m) : `${when(day)}, ${fmt.time(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)}`; };
const path = () => `/weddings/${S.wid}/comments`;
async function hear(id) {
  const now = talk.get(id), n = S.comments[id] || 0;
  if (now && (now.busy || now.error || now.seen === n)) return;
  talk.set(id, { ...now, busy: true });
  try { const r = await api('GET', `${path()}?item=${encodeURIComponent(id)}`); talk.set(id, { list: r.comments, seen: n }); } catch (e) { talk.set(id, { list: now?.list, error: e instanceof ApiError ? e.message : t('The comments did not open.') }); }
  refresh();
}

function person(it) {
  const name = doer(it), mine = it.assignee === S.user.id, may = canWrite('task'), late = isLate(it);
  const day = it.due && (late ? t('It was for {date}', { date: fmt.date(it.due) }) : fmt.daysTo(it.due) === 0 ? t('For today') : t('By {date}', { date: fmt.date(it.due) }));
  if (it.done) return html`<div class="flex">${avatar(it.doneBy || it.assignee || it.who, 52)}<div class="grow"><p>${it.doneBy === S.user.id ? t('You finished this') : memberName(it.doneBy) ? t('{name} finished this', { name: memberName(it.doneBy) }) : t('This is finished')}</p>${doneDay(it) && html`<p class="small muted">${when(doneDay(it))}</p>`}</div>${icon('check', 28)}</div>`;
  return html`<section class="flex">${avatar(it.assignee || it.who, 52)}<div class="grow" style="margin:0"><p>${mine ? t('You are doing this') : name ? t('{name} is doing this', { name }) : t('No one is doing this yet')}</p>${day && html`<p class="small ${late ? 't-accent' : 'muted'}">${day}</p>`}</div>
    ${may && (canEdit() || !name || mine) && html`<button class="btn ghost small" type="button" data-act="assign" data-id="${it.id}">${canEdit() ? (name ? t('Change') : t('Give')) : mine ? t('Give back') : t('I will do it')}</button>`}</section>`;
}
function comments(it) {
  const c = talk.get(it.id), may = canWrite('task'), all = c?.list || [];
  return html`<section><div class="h2row"><h2>${t('Comments')}</h2>${all.length > 0 && html`<span>${all.length}</span>`}</div>
    ${!c?.list && !c?.error && html`<p class="muted" role="status">${t('Opening the comments')}</p>`}
    ${c?.error && html`<div class="notice flex"><span class="grow">${c.error}</span><button class="btn ghost small" type="button" data-act="again" data-id="${it.id}">${t('Try again')}</button></div>`}
    ${c?.list && !all.length && html`<p class="muted">${may ? t('Nothing written yet. Tell the family how it is going.') : t('Nothing written yet.')}</p>`}
    ${all.length > 0 && html`<ul class="stack" style="list-style:none;padding:0;gap:12px">${all.map((x) => html`<li class="flex" style="align-items:flex-start">${avatar(x.by, 42)}<div class="grow" style="display:flex"><div class="grow"><p><b>${x.by === S.user.id ? t('You') : memberName(x.by) || t('Someone who left')}</b> <span class="small muted">${ago(x.created)}</span></p><p style="white-space:pre-wrap;margin-top:2px">${x.text}</p>${x.by !== S.user.id && html`<button class="btn link small" type="button" data-act="app-report" data-kind="comment" data-id="${x.id}" aria-label="${t('Report this comment')}">${t('Report')}</button>`}</div>${(x.by === S.user.id || S.role === 'owner') && html`<button class="icon-btn" style="margin:-8px 0" type="button" data-act="unsay" data-id="${x.id}" aria-label="${t('Delete this comment')}">${icon('close', 18)}</button>`}</div></li>`)}</ul>`}
    ${may && html`<form class="field" data-submit="say" data-id="${it.id}"><label for="say-it">${t('Write a comment')}</label><div class="flex" style="gap:8px"><input class="grow" id="say-it" name="text" maxlength="1000" autocomplete="off" enterkeyhint="send"><button class="btn ghost" type="submit">${t('Send')}</button></div></form>`}</section>`;
}

export default {
  title: (p) => get(p.id)?.title || t('Task'),
  render({ id }) {
    const it = get(id);
    if (it?.kind !== 'task') return html`${ui.head({ title: t('Task'), back: '/checklist' })}<main>${ui.empty({ picture: 'checklist', title: t('This task is not here'), text: t('Someone may have deleted it, or it now belongs to someone else.'), action: { label: t('See the wedding list'), href: '/checklist' } })}</main>`;
    const at = get(it.ceremony), asked = get(it.booking), may = canWrite('task'), pics = photosOf(id).length;
    const facts = [[t('For'), at ? html`<a href="${hrefOf(at)}">${ceremonyName(at)}</a>${(ceremonyMeaning(at) || at.date) && html`<span class="sub">${[ceremonyMeaning(at), fmt.date(at.date)].filter(Boolean).join(', ')}</span>`}` : t('The whole wedding')], it.due && [t('Do by'), html`${fmt.date(it.due)}`], [t('Side'), it.side === 'bride' ? t('Bride') : it.side === 'groom' ? t('Groom') : t('Both families')], [t('Type'), AREAS[it.area] || t('Planning')], asked && [t('Asked by'), html`<a href="/purohit">${asked.name || t(officiant())}</a>`]].filter(Boolean);
    return html`${ui.head({ title: it.title, sub: ceremonyName(at) || t('For the whole wedding'), back: '/checklist', action: canEdit() && { icon: 'edit', label: t('Change this task'), act: 'edit', id } })}<main><div class="cols"><div>
      ${person(it)}
      ${may && !it.done && html`<button class="btn wide" type="button" data-act="done" data-id="${id}">${icon('check', 22)}${t('Mark as finished')}</button>`}
      ${it.notes ? html`<section><h2>${t('Notes')}</h2><p style="white-space:pre-wrap">${it.notes}</p></section>` : canEdit() && !it.done && html`<button class="pick" type="button" data-act="notes" data-id="${id}">${spot('notes')}<span><b>${t('Add the details')}</b>${t('How many, which shop, what to ask')}</span></button>`}
      ${S.photos && (pics > 0 || may) && html`<section><div class="h2row"><h2>${t('Photos')}</h2>${pics > 0 && html`<span>${t('{pics} added', { pics })}</span>`}</div>${photoStrip(id, { add: true })}</section>`}
      ${voiceStrip(id, { add: true }) && html`<section><h2>${t('Voice notes')}</h2>${voiceStrip(id, { add: true })}</section>`}
      ${comments(it)}</div>
      <div><section><h2>${t('Details')}</h2><ul class="kv">${facts.map(([k, v]) => html`<li><span>${k}</span><span class="grow">${v}</span></li>`)}</ul></section>
      <div class="actions">${!it.done && it.assignee !== S.user.id && html`<button class="btn ghost small" type="button" data-act="tell" data-id="${id}">${icon('chat', 20)}${t('WhatsApp')}</button>`}<button class="btn ghost small" type="button" data-act="link">${icon('link', 20)}${t('Copy link')}</button>${may && it.done && html`<button class="btn ghost small" type="button" data-act="undo" data-id="${id}">${t('Not finished yet')}</button>`}</div>
      </div></div></main>`;
  },
  after(root, { id }) { if (get(id)?.kind === 'task') return hear(id); },
  actions: {
    assign: (el) => assignPicker(get(el.dataset.id)),
    edit: (el) => { taskForm({ item: get(el.dataset.id) }); },
    notes: (el) => { taskForm({ item: get(el.dataset.id), fields: ['notes'], title: t('Add the details') }); },
    async done(el) { if (await finish(el.dataset.id, el)) askPhoto(el.dataset.id); },
    undo: (el) => save(el.dataset.id, { done: false }),
    tell: (el) => tellThem([el.dataset.id]),
    link: () => copy((API_BASE || location.origin) + location.pathname),
    again(el) { talk.delete(el.dataset.id); refresh(); },
    async say(el) {
      const id = el.dataset.id, input = el.elements.text, text = input.value.trim();
      if (!text) return input.focus();
      const r = await api('POST', path(), { item: id, text }), now = talk.get(id);
      const box = document.getElementById('say-it'); if (box) box.value = '';
      S.comments = { ...S.comments, [id]: (S.comments[id] || 0) + 1 };
      talk.set(id, { list: [...(now?.list || []), r.comment], seen: S.comments[id] }); refresh();
    },
    async unsay(el) {
      const cid = el.dataset.id, [id, now] = [...talk].find(([, v]) => v.list?.some((x) => x.id === cid)) || [];
      if (!id || !(await confirmSheet({ title: t('Delete this comment?'), body: t('It will be gone for everyone.'), yes: t('Delete') }))) return;
      await api('DELETE', `${path()}/${cid}`);
      S.comments = { ...S.comments, [id]: Math.max(0, (S.comments[id] || 1) - 1) };
      talk.set(id, { list: now.list.filter((x) => x.id !== cid), seen: S.comments[id] }); refresh();
    },
  },
};
