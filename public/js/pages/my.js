// My list: private things and the wedding tasks given to me, in one place.
import { S, add, canEdit, fmt, get, html, icon, list, refresh, remove, ring, toast, ui, ceremonyName } from '../core.js';
import { t, tn } from '../i18n.js';
import { dueText, isLate, justTicked, moveSheet, newest, taskActions, taskRow, tickBtn, todoSheet } from './tasks.js';

const view = { show: 'all', done: false };
const everything = () => [...list('todo'), ...list('task').filter((it) => it.assignee === S.user?.id)].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.remind || '99').localeCompare(b.remind || '99'));
const GROUPS = [[t('Waiting a little longer'), (n) => n !== null && n < 0], [t('Today'), (n) => n === 0], [t('This week'), (n) => n > 0 && n <= 7], [t('Later'), (n) => n > 7], [t('Any time'), (n) => n === null]];

const todoRow = (it) => html`<li class="flex">${tickBtn(it, true)}<button class="row ${it.done ? 'done' : ''}" style="padding-left:6px;padding-right:8px" type="button" data-act="openTodo" data-id="${it.id}"><span class="row-main"><span class="row-title">${it.title}</span><span class="row-sub" style="display:flex;flex-wrap:wrap;gap:0 12px;align-items:center"><span class="flex" style="gap:4px">${icon('user', 16)}${t('Just for me')}</span>${get(it.ceremony) && html`<span>${get(it.ceremony).name}</span>`}${it.due && html`<span>${dueText(it)}${!it.done && it.remind && `, ${fmt.time(it.remind)}`}</span>`}</span></span></button>
  ${!it.done && html`<button class="icon-btn" type="button" data-act="openTodo" data-id="${it.id}" aria-label="${t('More for {title}', { title: it.title })}">${icon('more2', 22)}</button>`}</li>`;
const row = (it) => (it.kind === 'todo' ? todoRow(it) : taskRow(it, ceremonyName(get(it.ceremony)) || t('For the whole wedding')));

export default {
  title: t('My list'),
  render() {
    const all = everything(), some = view.show === 'all' ? all : all.filter((it) => it.kind === (view.show === 'mine' ? 'todo' : 'task')), kept = justTicked();
    const open = some.filter((it) => !it.done || kept.has(it.id)), done = all.filter((it) => it.done), left = all.length - done.length, late = some.filter(isLate), past = some.filter((it) => it.done && !kept.has(it.id)).sort(newest);
    const today = all.filter((it) => !it.done && fmt.daysTo(it.due) === 0).length, both = all.some((it) => it.kind === 'todo') && all.some((it) => it.kind === 'task');
    return html`${ui.head({ title: t('My list'), sub: t('Your own things and what the family gave you') })}<main>
      <div class="cols aside-first"><div>${all.length > 0 && html`<div class="flex" style="gap:16px">${ring((done.length / all.length) * 100, 64)}<div class="grow"><p>${!left ? t('All done. Take some rest.') : today ? tn('{n} thing for today', '{n} things for today', today) : late.length ? tn('{n} thing waiting a little longer', '{n} things waiting a little longer', late.length) : t('Nothing has to be done today')}</p><p class="small muted">${left ? t('{n} of {total} done', { n: done.length, total: all.length }) : t('New things will show here.')}</p></div></div>`}
      <form class="field" data-submit="quick"><label for="quick-todo">${t('Add something just for you')}</label><div class="flex" style="gap:8px"><input class="grow" id="quick-todo" name="title" maxlength="160" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit">${t('Add')}</button></div></form>
      ${ui.hint('mylist', t('Only you can see things marked "Just for me".'))}
      </div><div>${both && ui.tabs([['all', t('All')], ['mine', t('Just for me')], ['given', t('Wedding')]], view.show, 'show')}
      ${open.length > 0 ? html`<div class="stack" style="gap:24px">${GROUPS.map(([name, test]) => [name, open.filter((it) => test(fmt.daysTo(it.due)))]).filter(([, l]) => l.length).map(([name, l], i) => html`<section><div class="h2row"><h2>${name}</h2>${l.some(isLate) && (canEdit() || late.every((it) => it.kind === 'todo')) ? html`<button type="button" data-act="newDates">${t('Give new dates')}</button>` : html`<span>${l.filter((it) => !it.done).length || t('Done')}</span>`}</div><ul class="list">${l.map(row)}</ul></section>`)}</div>`
        : ui.empty({ picture: all.length ? 'check' : 'my', title: all.length ? t('Nothing left here') : t('Your list is empty'), text: all.length ? t('You have done everything on this list. Well done.') : t('Write anything you want to remember. Tasks the family gives you come here too.'), action: view.show === 'mine' ? null : { label: t('See the wedding list'), href: '/checklist' } })}
      ${past.length > 0 && html`<section><button class="btn ghost small wide" type="button" data-act="done" aria-expanded="${view.done}">${view.done ? tn('Hide {n} finished thing', 'Hide {n} finished things', past.length) : tn('Show {n} finished thing', 'Show {n} finished things', past.length)}</button>${view.done && html`<ul class="list">${past.slice(0, 100).map(row)}</ul>`}</section>`}</div></div></main>`;
  },
  actions: {
    ...taskActions,
    show(el) { view.show = el.dataset.id; },
    done() { view.done = !view.done; },
    openTodo(el) { todoSheet(el.dataset.id); },
    newDates() { moveSheet(everything().filter((it) => isLate(it) && (view.show === 'all' || it.kind === (view.show === 'mine' ? 'todo' : 'task'))).map((it) => it.id), t('Give new dates')); },
    async quick(el) {
      const input = el.elements.title, title = input.value.trim();
      if (!title) return input.focus();
      input.value = '';
      const it = await add('todo', { title });
      if (it) { if (view.show === 'given') { view.show = 'all'; refresh(); } return toast(t('Added. Tap it to set a day or a reminder.'), { undo: () => remove(it.id) }); }
      const again = document.getElementById('quick-todo'); if (again && !again.value) again.value = title;
    },
  },
};
