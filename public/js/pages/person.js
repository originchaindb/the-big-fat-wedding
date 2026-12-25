// One person of the family: their tasks, how far they are, and what the admin may change.
import { S, api, avatar, canEdit, canWrite, celebrate, confirmSheet, fmt, get, go, html, icon, list, memberName, refresh, ring, save, saveMany, sheet, sync, toast, ui, ceremonyName } from '../core.js';
import { t, tn } from '../i18n.js';
import { ROLES, about, attempt, changeMember, first, formSheet, isAdmin, loadInvites, newPhone, relationField, rolePicks, sideField, workOf } from './team.js';

const find = (id) => S.members.find((m) => m.id === id);
const joined = (ms) => { const it = new Date(ms); return fmt.date(`${it.getFullYear()}-${String(it.getMonth() + 1).padStart(2, '0')}-${String(it.getDate()).padStart(2, '0')}`); };
let open = { id: null, done: false, all: false };
const late = (it) => it.data.due && fmt.daysTo(it.data.due) < 0;
const when = (d) => { const n = fmt.daysTo(d); return n === null ? null : n < 0 ? ui.chip(t('Late'), 'sand') : n === 0 ? ui.chip(t('Today'), 'sand') : n === 1 ? ui.chip(t('Tomorrow'), 'sand') : fmt.date(d); };
function task(it) {
  const d = it.data, may = canWrite('task') && (canEdit() || !d.assignee || d.assignee === S.user.id);
  return html`<li class="flex">${may && html`<button class="tick-btn" style="margin-left:-11px" type="button" data-act="tick" data-id="${it.id}" aria-pressed="${!!d.done}" aria-label="${d.done ? t('Not done yet') : t('Done')}: ${d.title}"><span class="tick ${d.done ? 'on' : ''}">${icon('check', 16)}</span></button>`}
    <a class="row ${d.done ? 'done' : ''}" href="/task/${it.id}" ${may && html`style="padding-left:6px"`}><span class="row-main"><span class="row-title">${d.title}</span><span class="row-sub">${[ceremonyName(get(d.ceremony)) || t('Whole wedding'), d.done && d.doneAt && t('finished {date}', { date: joined(d.doneAt) })].filter(Boolean).join(', ')}</span></span>${!d.done && d.due && html`<span class="row-right">${when(d.due)}</span>`}</a></li>`;
}

// Tick several tasks that nobody has, and give them all at once.
function giveSheet(m) {
  const free = list('task').filter((it) => !it.data.done && !it.data.assignee);
  if (!free.length) return toast(t('Every open task already has someone. Use the plus button to add one.'));
  sheet({
    title: t('Give {name} tasks', { name: first(m.name) }),
    body: html`<p class="muted">${t('Tick what {name} will do. These have no one yet.', { name: first(m.name) })}</p>${free.length > 8 && html`<div class="field"><label for="give-find">${t('Find a task')}</label><div class="search">${icon('search')}<input type="search" id="give-find" data-find autocomplete="off"></div></div>`}
      <form id="give"><div class="checks">${free.map((it) => html`<label class="check" data-words="${`${it.data.title} ${ceremonyName(get(it.data.ceremony))}`.toLowerCase()}"><input type="checkbox" name="t" value="${it.id}"><span>${it.data.title}<span class="sub">${[ceremonyName(get(it.data.ceremony)), it.data.due && fmt.date(it.data.due), it.data.who].filter(Boolean).join(', ')}</span></span></label>`)}</div></form><p class="muted hide" data-none>${t('No task has those words.')}</p>`,
    foot: html`<button class="btn" type="submit" form="give" disabled>${t('Choose tasks')}</button>`,
    onReady(root, close) {
      const form = root.querySelector('form'), btn = root.querySelector('.sheet-foot .btn'), ids = () => [...form.querySelectorAll('input:checked')].map((x) => x.value);
      form.addEventListener('change', () => { const n = ids().length; btn.disabled = !n; btn.textContent = n ? tn('Give {n} task', 'Give {n} tasks', n) : t('Choose tasks'); });
      root.querySelector('[data-find]')?.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); let n = 0; for (const l of form.querySelectorAll('.check')) { const hit = l.dataset.words.includes(q); l.classList.toggle('hide', !hit); n += hit; } root.querySelector('[data-none]').classList.toggle('hide', n > 0); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const back = ids().map((id) => ({ id, data: { assignee: null, who: get(id)?.data.who || null } }));
        if (!back.length || btn.disabled) return;
        btn.disabled = true;
        if (await saveMany(back.map(({ id }) => ({ id, data: { assignee: m.id, who: null } })))) { close(); toast(tn('{n} task given to {name}', '{n} tasks given to {name}', back.length, { name: first(m.name) }), { undo: () => saveMany(back) }); } else btn.disabled = false;
      });
    },
  });
}

function controls(m, mine) {
  const n = first(m.name), line = (o) => html`<li>${ui.row({ right: icon('next', 20), ...o, lead: ui.picture(o.pic) })}</li>`;
  if (mine && !isAdmin()) return html`<section><h2>${t('You in this plan')}</h2><ul class="list">${line({ pic: 'edit', title: t('Who you are'), sub: about(m) || t('Mother, brother, friend'), act: 'who', id: m.id })}${line({ pic: 'settings', title: t('Your name and phones'), href: '/settings' })}${line({ pic: 'logout', title: t('Leave this plan'), act: 'leave', id: m.id })}</ul></section>`;
  if (mine) return html`<section><h2>${t('You in this plan')}</h2><ul class="list">${line({ pic: 'edit', title: t('Who you are'), sub: about(m) || t('Bride, mother, friend'), act: 'who', id: m.id })}${line({ pic: 'settings', title: t('Your name and phones'), href: '/settings' })}</ul>${S.members.length > 1 && html`<p class="small muted">${t('To let someone else be the admin, open that person and hand the plan over.')}</p>`}</section>`;
  if (!isAdmin()) return '';
  return html`<section><h2>${t('What {name} can do', { name: n })}</h2><ul class="list">${line({ pic: ROLES[m.role].icon, title: ROLES[m.role].name, sub: ROLES[m.role].text, act: 'role', id: m.id })}
    <li class="row">${ui.picture('budget')}<label class="row-main" for="see-money"><span class="row-title">${t('Can see money')}</span><span class="row-sub">${t('Prices, budget and payments')}</span></label><input class="switch" type="checkbox" role="switch" id="see-money" data-change="money" data-id="${m.id}" ${m.money && html`checked`}></li>
    ${!(m.role === 'editor' && m.money) && html`<li class="row">${ui.picture('gifts')}<label class="row-main" for="may-gifts"><span class="row-title">${t('Can write down gifts')}</span><span class="row-sub">${t('Sees only the gifts they enter, no totals')}</span></label><input class="switch" type="checkbox" role="switch" id="may-gifts" data-change="desk" data-what="gifts" data-id="${m.id}" ${m.gifts && html`checked`}></li>`}
    ${m.role !== 'editor' && html`<li class="row">${ui.picture('guests')}<label class="row-main" for="may-door"><span class="row-title">${t('Can check guests in')}</span><span class="row-sub">${t('Sees the names of guests at the door')}</span></label><input class="switch" type="checkbox" role="switch" id="may-door" data-change="desk" data-what="door" data-id="${m.id}" ${m.door && html`checked`}></li>`}</ul></section>
    <section><h2>${t('More')}</h2><ul class="list">${line({ pic: 'user', title: t('Who {name} is', { name: n }), sub: about(m) || t('Not chosen yet'), act: 'who', id: m.id })}${line({ pic: 'device', title: t('{name} has a new phone', { name: n }), sub: t('Move their place and tasks to it'), act: 'phone', id: m.id })}${line({ pic: 'star', title: t('Make {name} the admin', { name: n }), sub: t('You will still plan with everyone'), act: 'handover', id: m.id })}${line({ pic: 'logout', title: t('Remove {name}', { name: n }), sub: t('Takes them out of this plan'), act: 'remove', id: m.id })}</ul></section>`;
}

export default {
  title: ({ id }) => memberName(id) || t('Person'),
  render({ id }) {
    const m = find(id);
    if (!m) return html`${ui.head({ title: t('Person'), back: '/family' })}<main>${ui.empty({ picture: 'person', title: t('This person is not in the plan'), text: t('They may have left, or moved to a new phone.'), action: { label: t('See the family'), href: '/family' } })}</main>`;
    if (open.id !== id) open = { id, done: false, all: false };
    const mine = id === S.user.id, n = first(m.name), w = workOf(id), sees = m.role !== 'viewer' && (S.role !== 'helper' || mine), over = w.open.filter(late).length;
    const done = [...w.done].sort((a, b) => String(b.data.doneAt || '').localeCompare(String(a.data.doneAt || ''))), some = open.done ? done : done.slice(0, 4), todo = open.all || w.open.length <= 7 ? w.open : w.open.slice(0, 6);
    return html`${ui.head({ title: mine ? t('You') : m.name, back: '/family' })}<main><div class="cols"><div>
      <section class="flex" style="gap:16px">${avatar(m, 64)}<div class="grow"><p>${about(m) || t('Part of the plan')}</p><p style="margin-top:4px">${ui.chip(ROLES[m.role]?.name)}</p></div></section>
      ${sees && w.all.length > 0 && html`<section class="panel flex" style="gap:20px">${ring(w.pct, 72)}<div class="grow"><b>${w.pct === 100 ? t('All done') : t('{n} of {total} done', { n: w.done.length, total: w.all.length })}</b><p class="muted">${w.pct === 100 ? t('Thank you, {name}.', { name: n }) : [t('{n} to do', { n: w.open.length }), over && t('{n} late', { n: over })].filter(Boolean).join(', ')}</p></div></section>`}
      ${sees ? html`<section><div class="h2row"><h2>${mine ? t('Your tasks') : t('{name}\'s tasks', { name: n })}</h2>${canEdit() && w.open.length > 0 && html`<button type="button" data-act="give" data-id="${id}">${t('Give tasks')}</button>`}</div>
        ${w.open.length ? html`<ul class="list">${todo.map(task)}</ul>${w.open.length > todo.length && html`<button class="btn ghost small" type="button" data-act="all">${t('Show all {n}', { n: w.open.length })}</button>`}` : html`<div>${ui.empty({ picture: w.done.length ? 'check' : 'checklist', title: w.done.length ? t('Nothing left to do') : t('No tasks yet'), text: canEdit() ? t('Pick a few things from the wedding list.') : mine ? t('The planners can give you something, or you can take one.') : '', action: canEdit() ? { label: mine ? t('Choose tasks') : t('Give {name} tasks', { name: n }), act: 'give', id } : mine && S.role === 'helper' && { label: t('See the wedding list'), href: '/checklist' } })}</div>`}</section>
        ${done.length > 0 && html`<section><div class="h2row"><h2>${t('Finished')}</h2><span>${done.length}</span></div><ul class="list">${some.map(task)}</ul>${done.length > some.length && html`<button class="btn ghost small" type="button" data-act="more">${t('Show all {n}', { n: done.length })}</button>`}</section>`}`
      : html`<p class="notice">${m.role === 'viewer' ? (mine ? t('You can look at the plan, but do not have tasks.') : t('{name} can look at the plan, but does not have tasks.', { name: n })) : t('Only the planners can see the tasks of others.')}</p>`}
      </div><div>${controls(m, mine)}${!mine && html`<button class="btn link small" type="button" data-act="app-report" data-kind="person" data-id="${m.id}">${t('Report {name}', { name: n })}</button>`}<p class="small muted">${m.joined ? (mine ? t('You joined on {date}.', { date: joined(m.joined) }) : t('{name} joined on {date}.', { name: n, date: joined(m.joined) })) : ''}</p></div></div></main>`;
  },
  actions: {
    all() { open.all = true; refresh(); },
    more() { open.done = true; refresh(); },
    give(el) { giveSheet(find(el.dataset.id)); },
    async tick(el) {
      const id = el.dataset.id, was = !!get(id)?.data.done;
      if (!was) celebrate(el);
      if (await save(id, { done: !was })) toast(was ? t('Back on the list') : t('Done. Well done!'), { undo: () => save(id, { done: was }) });
    },
    async money(el) {
      const m = find(el.dataset.id), on = el.checked;
      if (await changeMember(m, { money: on })) toast(on ? t('{name} can see money now', { name: first(m.name) }) : t('Money is hidden from {name}', { name: first(m.name) }), { undo: () => changeMember(m, { money: !on }) });
      else el.checked = !on;
    },
    async desk(el) {
      const m = find(el.dataset.id), k = el.dataset.what, on = el.checked, name = first(m.name);
      if (await changeMember(m, { [k]: on })) toast(k === 'gifts' ? (on ? t('{name} can write down gifts now', { name }) : t('{name} can no longer write down gifts', { name })) : on ? t('{name} can check guests in now', { name }) : t('{name} can no longer check guests in', { name }), { undo: () => changeMember(m, { [k]: !on }) });
      else el.checked = !on;
    },
    role(el) {
      const m = find(el.dataset.id), was = { role: m.role, money: m.money };
      formSheet({ title: t('What can {name} do?', { name: first(m.name) }), body: rolePicks(m.role), async onSave({ role }) {
        if (role === m.role) return true;
        if (!(await changeMember(m, { role }))) return null;
        return () => toast(`${first(m.name)}: ${ROLES[role].name.toLowerCase()}`, { undo: () => changeMember(m, was) });
      } });
    },
    who(el) {
      const m = find(el.dataset.id);
      formSheet({ title: m.id === S.user.id ? t('Who are you?') : t('Who is {name}?', { name: first(m.name) }), body: html`${relationField(m.relation, m.id === S.user.id ? t('You are the') : t('They are the'))}${sideField(m.side)}`, async onSave({ relation, side }) {
        const ok = await changeMember(m, { ...(relation ? { relation } : {}), side });
        return ok ? () => toast(t('Saved')) : null;
      } });
    },
    phone(el) { return newPhone(find(el.dataset.id)); },
    async handover(el) {
      const m = find(el.dataset.id), n = first(m.name);
      if (!(await confirmSheet({ title: t('Make {name} the admin?', { name: n }), body: t('{name} will choose who can do what, and can delete the plan. You will still see and change everything else. Only {name} can give it back.', { name: n }), yes: t('Hand over') }))) return;
      if (await changeMember(m, { role: 'owner' })) toast(t('{name} is the admin now', { name: n }));
    },
    async remove(el) {
      const m = find(el.dataset.id), n = first(m.name), count = workOf(m.id).open.length;
      if (!(await confirmSheet({ title: t('Remove {name}?', { name: n }), body: [t('{name} will not see this plan any more.', { name: n }), count > 0 && tn('Their open task goes back to the list.', 'Their {n} open tasks go back to the list.', count), t('What they added stays. Invitation links that nobody has used yet end too.')].filter(Boolean).join(' '), yes: t('Remove') }))) return;
      if (!(await attempt(() => api('DELETE', `/weddings/${S.wid}/members/${m.id}`)))) return;
      S.members = S.members.filter((x) => x.id !== m.id);
      go('/family', { replace: true }); toast(t('{name} was removed', { name: n })); sync(); loadInvites(true);
    },
    async leave(el) {
      if (!(await confirmSheet({ title: t('Leave this plan?'), body: t('You will not see it any more, and your private list for this wedding is deleted. Your open tasks go back to everyone. To come back you need a new link.'), yes: t('Leave') }))) return;
      if (await attempt(() => api('DELETE', `/weddings/${S.wid}/members/${el.dataset.id}`))) { go('/', { replace: true }); toast(t('You left the plan')); }
    },
  },
};
