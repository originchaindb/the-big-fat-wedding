// The album: finished work with who did it, and every photo of the wedding plan.
import { S, addPhoto, chosenIn, avatar, canWrite, get, html, icon, list, memberName, photoImg, photosOf, sheet, spot, spotFor, ui, ceremonyName } from '../core.js';
import { t, tn } from '../i18n.js';
import { doneDay, newest, ordered, when } from './tasks.js';

const view = { show: 'work', at: 'all', many: 24 };
const doneTasks = () => list('task').filter((it) => it.done).sort(newest);
const byWhom = (it) => memberName(it.doneBy) || memberName(it.assignee) || it.who || '';
const NAMES = { task: t('Tasks'), outfit: t('Dress'), jewel: t('Jewellery'), item: t('Shopping'), gift: t('Gifts'), note: t('Notes'), vendor: t('Vendors'), payment: t('Receipts'), ceremony: t('Ceremonies'), booking: t('Purohit or priest'), todo: t('My list'), dish: t('Food'), card: t('Cards') };
const total = () => Object.entries(S.photos || {}).filter(([id]) => get(id)).reduce((n, [, p]) => n + p.length, 0);

const about = (it) => { const who = byWhom(it), day = doneDay(it); return [who && who.split(' ')[0], day && when(day).replace(/^[TY]/, (c) => c.toLowerCase())].filter(Boolean).join(', '); };
function tile(it) {
  const pic = photosOf(it.id)[0];
  return html`<a class="card up" href="/task/${it.id}"><span class="photo" style="flex:none;aspect-ratio:1.1;padding:0">${photoImg(pic)}${photosOf(it.id).length > 1 && html`<span class="chip" style="position:absolute;right:8px;bottom:8px">${t('{n} photos', { n: photosOf(it.id).length })}</span>`}</span>
    <span><b>${it.title}</b><span class="sub">${about(it)}</span></span></a>`;
}
// Finished, with no photo yet: a plain line, and a way to add one.
const plainRow = (it) => html`<li class="flex">${ui.row({ title: it.title, sub: about(it), lead: html`<span class="tick on">${icon('check', 16)}</span>`, href: `/task/${it.id}` })}${S.photos && canWrite('task') && html`<button class="icon-btn" type="button" data-act="app-photo-add" data-id="${it.id}" aria-label="${t('Add a photo of {title}', { title: it.title })}">${icon('camera', 22)}</button>`}</li>`;
function work(all, top) {
  const at = view.at === 'all' ? all : all.filter((it) => (view.at === 'none' ? !get(it.ceremony) : it.ceremony === view.at)), parts = ordered().filter((c) => all.some((it) => it.ceremony === c.id));
  const tabs = [['all', t('All')], ...(all.some((it) => !get(it.ceremony)) ? [['none', t('Whole wedding')]] : []), ...parts.map((c) => [c.id, ceremonyName(c)])];
  const pics = at.filter((it) => photosOf(it.id).length && !(view.at === 'all' && it.id === top?.id)), rest = at.filter((it) => !photosOf(it.id).length), few = Math.max(6, view.many - pics.length);
  return html`${tabs.length > 2 && ui.which(t('Which ceremony?'), tabs, view.at, 'at')}
    ${pics.length > 0 && html`<div class="grid2 auto" style="gap:16px 12px">${pics.slice(0, view.many).map(tile)}</div>`}
    ${rest.length > 0 && html`<section><div class="h2row"><h2>${S.photos ? t('Finished, no photo yet') : t('Finished')}</h2><span>${rest.length}</span></div><ul class="list">${rest.slice(0, few).map(plainRow)}</ul></section>`}
    ${(pics.length > view.many || rest.length > few) && html`<button class="btn ghost" type="button" data-act="more">${t('Show more')}</button>`}`;
}
function pictures() {
  const groups = Object.keys(NAMES).map((kind) => [kind, list(kind).filter((i) => photosOf(i.id).length)]).filter(([, l]) => l.length);
  return groups.length ? groups.map(([kind, l]) => html`<section><div class="h2row"><h2>${NAMES[kind]}</h2><span>${tn('{n} photo', '{n} photos', l.reduce((n, i) => n + photosOf(i.id).length, 0))}</span></div><div class="photos">${l.flatMap((i) => photosOf(i.id).map((pid) => html`<button class="photo" type="button" data-act="app-photo" data-id="${pid}" data-item="${i.id}" aria-label="${t('Open photo of {name}', { name: i.title || i.name || i.from || i.label })}">${photoImg(pid)}</button>`))}</div></section>`)
    : ui.empty({ picture: 'photos', title: t('No photos yet'), text: t('Photos of the flowers, the sarees, the cards. Everything you add in the plan comes together here.'), action: canWrite('task') && list('task').length > 0 ? { label: t('Add a photo'), act: 'add' } : null });
}

export default {
  title: t('Photos'),
  render() {
    const all = doneTasks(), n = total(), latest = all.find((it) => photosOf(it.id).length), may = S.photos && canWrite('task') && list('task').length > 0;
    if (view.at !== 'all' && view.at !== 'none' && !get(view.at)) view.at = 'all';
    return html`${ui.head({ title: t('Photos'), sub: [tn('{n} task finished', '{n} tasks finished', all.length), S.photos && tn('{n} photo', '{n} photos', n)].filter(Boolean).join(', '), action: may && { icon: 'camera', label: t('Add a photo'), act: 'add', any: true } })}<main>
      ${latest && view.show === 'work' && view.at === 'all' && html`<a href="/task/${latest.id}" style="display:block;color:inherit;text-decoration:none;border:1px solid var(--line);border-radius:var(--r2);overflow:hidden"><span class="photo" style="aspect-ratio:auto;height:clamp(220px,34vw,360px);border-radius:0">${photoImg(photosOf(latest.id)[0], { thumb: false })}</span><span class="flex" style="display:flex;gap:12px;padding:12px 16px">${byWhom(latest) && avatar(latest.doneBy || latest.assignee || latest.who, 36)}<span class="grow"><b style="display:block;line-height:1.2">${latest.title}</b><span class="small muted">${latest.doneBy === S.user.id ? t('Finished by you') : byWhom(latest) ? t('Finished by {name}', { name: byWhom(latest) }) : t('Finished last')}</span></span></span></a>`}
      ${S.photos && (all.length > 0 || n > 0) && ui.tabs([['work', t('Finished work')], ['all', t('All photos')]], view.show, 'show')}
      ${view.show === 'all' && S.photos ? html`<div class="stack" style="gap:28px">${pictures()}</div>` : all.length ? work(all, latest) : ui.empty({ picture: 'photos', title: t('Your album starts here'), text: t('When someone finishes a task it shows here, with a photo if they add one.'), action: { label: t('See what needs doing'), href: '/checklist' } })}</main>`;
  },
  actions: {
    show(el) { view.show = el.dataset.id; },
    at(el) { view.at = chosenIn(el); view.many = 24; },
    more() { view.many += 24; },
    // Which task is the photo for? Finished ones without a photo come first.
    add() {
      const rank = (it) => (it.done ? (photosOf(it.id).length ? 2 : 0) : 1), all = list('task').filter((it) => photosOf(it.id).length < 12).sort((a, b) => rank(a) - rank(b) || newest(a, b)).slice(0, 40);
      const s = sheet({ title: t('What is the photo of?'), body: html`<ul class="list">${all.map((it) => html`<li><button class="row" type="button" data-for="${it.id}">${spot(spotFor(it))}<span class="row-main"><span class="row-title">${it.title}</span><span class="row-sub">${[ceremonyName(get(it.ceremony)), it.done ? t('Finished') : ''].filter(Boolean).join(', ')}</span></span>${icon('camera', 20)}</button></li>`)}</ul>` });
      s.root.addEventListener('click', (e) => { const id = e.target.closest('[data-for]')?.dataset.for; if (id) { s.close(); addPhoto(id); } });
    },
  },
};
