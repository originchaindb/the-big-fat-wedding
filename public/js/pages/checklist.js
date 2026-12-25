// The wedding list: every shared task, who is doing it, and sharing the work out.
import { S, avatar, bySide, canEdit, fmt, get, html, icon, list, photoImg, photosOf, refresh, removeSoon, sheet, spot, ui, ceremonyName } from '../core.js';
import { t, tn } from '../i18n.js';
import { SIDES, changeMany, doer, giveMany, helpers, isLate, justTicked, moveSheet, newest, ordered, plain, shareSheet, taskActions, taskRow, tellThem } from './tasks.js';
export { SIDES, isOver, nextUp, ordered, pickSide, shortDate, sideTabs, taskActions, taskForm, taskRow } from './tasks.js';

const PART = 8;
const view = { q: '', by: 'date', who: 'all', done: false, more: new Set(), chosen: null };   // chosen: a Set while choosing many

function groupsOf(tasks) {
  const out = new Map(), put = (key, name, it) => { if (!out.has(key)) out.set(key, { key: `${view.by}:${key}`, name, items: [] }); out.get(key).items.push(it); };
  if (view.by === 'date') {
    const names = [t('Waiting a little longer'), t('Today'), t('Next 7 days'), t('Next 30 days'), t('Later'), t('No date yet')];
    const at = (it) => { const n = fmt.daysTo(it.due); return n === null ? 5 : n < 0 ? 0 : n === 0 ? 1 : n <= 7 ? 2 : n <= 30 ? 3 : 4; };
    names.forEach((name, i) => tasks.filter((it) => at(it) === i).forEach((it) => put(i, name, it)));
  } else if (view.by === 'person') {
    tasks.filter((it) => !doer(it)).forEach((it) => put('', t('No one yet'), it));
    for (const w of [...new Set(tasks.map(doer).filter(Boolean))].sort((a, b) => a.localeCompare(b))) tasks.filter((it) => doer(it) === w).forEach((it) => put(w, w, it));
  } else {
    const all = ordered(), known = new Set(all.map((c) => c.id));
    tasks.filter((it) => !known.has(it.ceremony)).forEach((it) => put('', t('For the whole wedding'), it));
    for (const c of all) tasks.filter((it) => it.ceremony === c.id).forEach((it) => put(c.id, ceremonyName(c), it));
  }
  return [...out.values()];
}
const mine = () => bySide(list('task')).filter((it) => view.who === 'all' || (view.who === 'none' ? !doer(it) : it.assignee === view.who));
function shown() {
  const q = plain(view.q).trim(), kept = justTicked();
  return mine().filter((it) => (q ? plain([it.title, doer(it), it.notes, get(it.ceremony)?.name, get(it.ceremony)?.localName].join(' ')).includes(q) : !it.done || view.done || kept.has(it.id)));
}

const pickRow = (it, sub) => html`<li><button class="row" type="button" data-act="choose" data-id="${it.id}" aria-pressed="${view.chosen.has(it.id)}"><span class="tick">${icon('check', 16)}</span><span class="row-main"><span class="row-title">${it.title}</span><span class="row-sub">${[sub, doer(it), it.due && fmt.date(it.due)].filter(Boolean).join(', ')}</span></span></button></li>`;
function groups(tasks) {
  const name = (it) => ceremonyName(get(it.ceremony));
  return groupsOf(tasks).map((g) => {
    const all = view.q || view.more.has(g.key) || g.items.length <= PART + 2, items = all ? g.items : g.items.slice(0, PART), left = g.items.filter((it) => !it.done).length, open = g.items.filter((it) => !it.done).map((it) => it.id);
    const sub = (it) => [view.by !== 'ceremony' && name(it), view.by !== 'person' && !it.assignee && it.who].filter(Boolean).join(', ');
    return html`<section><div class="h2row"><h2>${g.name}</h2>${view.chosen ? html`<button type="button" data-act="chooseGroup" data-id="${g.key}">${open.length && open.every((id) => view.chosen.has(id)) ? t('Clear') : t('Choose all')}</button>` : g.key === 'date:0' && canEdit() && left > 0 ? html`<button type="button" data-act="newDates">${t('Give new dates')}</button>` : html`<span>${left ? t('{left} left', { left }) : t('All done')}</span>`}</div>
      <ul class="list">${items.map((it) => (view.chosen ? pickRow(it, sub(it)) : taskRow(it, sub(it))))}</ul>
      ${!all && html`<button class="btn ghost small wide" type="button" data-act="more" data-id="${g.key}">${t('Show {n} more', { n: g.items.length - PART })}</button>`}</section>`;
  });
}
function finished() {
  const done = bySide(list('task')).filter((it) => it.done).sort(newest).slice(0, 3);
  return done.length > 0 && html`<section><div class="h2row"><h2>${t('Finished work')}</h2><a href="/photos">${t('See the album')}</a></div><ul class="list">${done.map((it) => html`<li>${ui.row({ title: it.title, lead: photosOf(it.id).length ? html`<span class="photo" style="width:48px;height:48px;flex:none">${photoImg(photosOf(it.id)[0])}</span>` : spot('check'), href: `/task/${it.id}`, right: icon('next', 20) })}</li>`)}</ul></section>`;
}
const face = (id, name, pic) => html`<button type="button" data-act="who" data-id="${id}" aria-pressed="${view.who === id}">${pic}<span>${name}</span></button>`;
function faces(all) {
  const people = helpers(), free = all.filter((it) => !it.done && !doer(it)).length;
  return html`<div class="faces" style="padding-block:8px 4px" role="group" aria-label="${t('Whose tasks')}">${face('all', t('Everyone'), html`<span class="avatar all" style="width:52px;height:52px" aria-hidden="true">${t('All').length > 4 ? icon('guests', 22) : t('All')}</span>`)}${free > 0 && face('none', t('No one yet'), avatar(null, 52))}${people.map((m) => face(m.id, m.id === S.user.id ? t('You') : m.name.split(' ')[0], avatar(m, 52)))}</div>`;
}
// How the work is shared: for each person, what they finished of what they have.
function people() {
  const all = list('task'), rows = helpers().map((m) => { const has = all.filter((it) => it.assignee === m.id || (it.done && it.doneBy === m.id)); return { m, n: has.length, done: has.filter((it) => it.done).length }; }).filter((x) => x.n);
  return S.members.length > 1 && rows.length > 0 && html`<section><div class="h2row"><h2>${t('Who is doing what')}</h2><a href="/family">${t('Family')}</a></div><ul class="list">${rows.map(({ m, n, done }) => html`<li><a class="row" href="/person/${m.id}">${avatar(m, 44)}<span class="row-main"><span class="row-title">${m.name}</span><span style="display:block;margin-top:8px">${ui.bar((done / n) * 100, 'thin')}</span></span><span class="row-right">${t('{done} of {n}', { done, n })}</span></a></li>`)}</ul></section>`;
}
function nothing(all) {
  if (view.q) return ui.empty({ picture: 'checklist', title: t('Nothing found'), text: t('Try a shorter word, or look under Everyone.'), action: { label: t('Show everything'), act: 'clear' } });
  if (!all.length) return ui.empty({ picture: 'checklist', title: t('No tasks yet'), text: canEdit() ? t('Write down the first thing that needs doing. The family can help with the rest.') : t('When the family adds tasks, they show here.'), action: canEdit() && { label: t('Add a task'), act: 'app-add', id: 'task' } });
  if (view.who === 'none') return ui.empty({ picture: 'family', title: t('Everything has someone'), text: t('Each task left has a person doing it.'), action: { label: t('Show everyone'), act: 'clear' } });
  if (view.who !== 'all') return ui.empty({ picture: 'person', title: t('Nothing to do here'), text: t('You can give a task by tapping the face beside it.'), action: { label: t('Show everyone'), act: 'clear' } });
  return ui.empty({ picture: 'check', title: t('All done'), text: t('Every task here is finished. Well done, everyone.') });
}

export default {
  title: t('Wedding list'),
  render() {
    const all = bySide(list('task')), left = all.filter((it) => !it.done), done = all.length - left.length, free = left.filter((it) => !doer(it)).length, late = left.filter(isLate).length, tasks = shown(), c = view.chosen, hidden = S.side === 'all' ? 0 : list('task').filter((it) => !it.done).length - left.length;
    if (view.who !== 'all' && view.who !== 'none' && !S.members.some((m) => m.id === view.who)) view.who = 'all';
    return html`${ui.head({ title: c ? t('Choose tasks') : t('Wedding list'), sub: c ? t('Tap the ones you want') : all.length > 0 && t('{n} left, {done} finished', { n: left.length, done }), action: { icon: 'filter', label: t('Sort and filter'), act: 'filter', any: true } })}<main>
      ${hidden > 0 && html`<p class="notice" role="status">${tn('{n} task of the other family is hidden.', '{n} tasks of the other family are hidden.', hidden)} <button class="btn link small" type="button" data-act="allSides">${t('Show all')}</button></p>`}
      ${all.length > 0 && !c && html`${ui.bar((done / all.length) * 100, 'thin')}`}
      ${S.members.length > 1 && !c && all.length > 0 && faces(all)}
      ${(c || view.q) && html`<div class="field"><label for="task-search">${t('Find a task or a person')}</label><div class="search">${icon('search', 22)}<input type="search" id="task-search" data-change="search" value="${view.q}" autocomplete="off" enterkeyhint="search"></div></div>`}
      ${canEdit() && left.length > 0 && !c && html`<div class="actions">${free > 0 && html`<button class="btn small" type="button" data-act="shareWork">${t('Share the work')}</button>`}<button class="btn ghost small" type="button" data-act="start">${icon('checklist', 20)}${t('Choose many')}</button></div>`}
      ${canEdit() && !c && free > 0 && S.members.length > 1 && ui.hint('give', t('Tap the face beside a task to give it to someone.'))}
      ${!c && !view.q && late > 0 && view.by !== 'date' && html`<div class="notice flex"><span class="grow">${tn('{n} task waiting a little longer', '{n} tasks waiting a little longer', late)}</span>${canEdit() && html`<button class="btn ghost small" type="button" data-act="newDates">${t('New dates')}</button>`}</div>`}
      <div class="${c ? '' : 'cols'}"><div><div class="stack" style="gap:24px">${groups(tasks)}</div>
      ${!tasks.length && nothing(all)}
      ${!c && !view.q && view.who === 'all' && done > 0 && html`<button class="btn link" type="button" data-act="showDone">${view.done ? t('Hide finished tasks') : t('Show finished tasks here')}</button>`}
      </div>${!c && html`<div>${people()}${finished()}</div>`}</div>
      ${c && html`<div class="foot-bar"><div class="flex"><button class="icon-btn" type="button" data-act="stop" aria-label="${t('Stop choosing')}">${icon('close')}</button><span class="grow strong" role="status">${t('{n} chosen', { n: c.size })}</span>${c.size > 0 && html`<button class="icon-btn" type="button" data-act="others" aria-label="${t('More to do with these')}">${icon('more2')}</button><button class="btn small" type="button" data-act="giveAll">${t('Give to')}</button>`}</div></div>`}</main>`;
  },
  actions: {
    ...taskActions,
    search(el) { view.q = el.value; },
    who(el) { view.who = el.dataset.id === view.who ? 'all' : el.dataset.id; },
    allSides() { S.side = 'all'; refresh(); },
    clear() { view.q = ''; view.who = 'all'; const i = document.getElementById('task-search'); if (i) i.value = ''; },
    more(el) { view.more.add(el.dataset.id); },
    showDone() { view.done = !view.done; },
    shareWork() { shareSheet(); },
    newDates() { moveSheet(mine().filter(isLate).map((it) => it.id), t('Give new dates')); },
    filter() {
      const s = sheet({ title: t('Sort and filter'), body: html`<fieldset class="field"><legend>${t('Put in groups by')}</legend><div class="seg">${[['date', t('Date')], ['ceremony', t('Ceremony')], ['person', t('Person')]].map(([k, l]) => html`<label><input type="radio" name="by" value="${k}" ${view.by === k ? 'checked' : ''}><span>${l}</span></label>`)}</div></fieldset>
        <fieldset class="field"><legend>${t('Whose side')}</legend><div class="seg">${SIDES.map(([k, l]) => html`<label><input type="radio" name="side" value="${k}" ${S.side === k ? 'checked' : ''}><span>${l}</span></label>`)}</div></fieldset>
        <label class="check"><span>${t('Show finished tasks too')}</span><input class="switch" type="checkbox" role="switch" name="done" ${view.done ? 'checked' : ''}></label>`, foot: html`<button class="btn" type="button" data-close>${t('Show the list')}</button>` });
      s.root.addEventListener('change', (e) => { const { name, value, checked } = e.target; if (name === 'by') view.by = value; if (name === 'side') S.side = value; if (name === 'done') view.done = checked; refresh(); });
    },
    start() { view.chosen = new Set(); view.q = ''; },
    stop() { view.chosen = null; view.q = ''; },
    choose(el) { const c = view.chosen, id = el.dataset.id; if (!c.delete(id)) c.add(id); },
    chooseGroup(el) { const c = view.chosen, ids = (groupsOf(shown()).find((g) => g.key === el.dataset.id)?.items || []).filter((it) => !it.done).map((it) => it.id), on = ids.every((id) => c.has(id)); if (!on) view.more.add(el.dataset.id); ids.forEach((id) => (on ? c.delete(id) : c.add(id))); },
    async giveAll() { if (await giveMany([...view.chosen].filter(get))) { view.chosen = null; view.q = ''; refresh(); } },
    others() {
      const ids = [...view.chosen].filter(get), row = (k, pic, title, sub) => html`<button class="row" type="button" data-do="${k}">${icon(pic, 22)}<span class="row-main"><span class="row-title">${title}</span>${sub && html`<span class="row-sub">${sub}</span>`}</span></button>`;
      const s = sheet({ title: tn('{n} task chosen', '{n} tasks chosen', ids.length), body: html`<div class="list">${row('done', 'check', t('Mark as finished'))}${row('date', 'calendar', t('Set a new date'))}${row('tell', 'chat', t('Send on WhatsApp'), t('For someone who is not in the app'))}${row('delete', 'trash', t('Delete'))}</div>` });
      s.root.addEventListener('click', async (e) => {
        const what = e.target.closest('[data-do]')?.dataset.do;
        if (!what) return;
        s.close();
        if (what === 'tell') return tellThem(ids);
        if (what === 'date') moveSheet(ids);
        if (what === 'done') await changeMany(ids.filter((id) => !get(id).done).map((id) => ({ id, data: { done: true } })), tn('{n} task finished', '{n} tasks finished', ids.length));
        if (what === 'delete') {
          removeSoon(ids, tn('{n} task deleted', '{n} tasks deleted', ids.length));
        }
        view.chosen = null; view.q = ''; refresh();
      });
    },
  },
};
