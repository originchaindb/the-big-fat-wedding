// Everyone who plans together: who does how much, who is still invited, and adding someone.
import { S, avatar, canEdit, html, icon, list, refresh, ui } from '../core.js';
import { parts, t, tn, word } from '../i18n.js';
import { ROLES, about, familyOf, first, groupSheet, inviteNote, inviteSheet, invites, invitesFailed, isAdmin, loadInvites, openInvite, workOf } from './team.js';

const ORDER = ['owner', 'editor', 'helper', 'viewer'];
let side = 'all', wid = null;

function together() {
  const all = list('task'), done = all.filter((it) => it.data.done).length;
  if (S.role === 'helper') {   // helpers do not see the tasks of others, so the total would be wrong
    const w = workOf(S.user.id);
    return w.all.length > 0 && hero(w.done.length, w.all.length === 1 ? word('{count} of your {n} task finished') : word('{count} of your {n} tasks finished'), w.all.length, w.pct);
  }
  return all.length > 0 && hero(done, all.length === 1 ? word('{count} of {n} task finished together') : word('{count} of {n} tasks finished together'), all.length, Math.round((done / all.length) * 100));
}
const hero = (done, text, n, pct) => html`<section class="panel"><p>${parts(text, { n, count: html`<span class="num" style="font-size:var(--f28)" data-count="${done}">${done}</span>` })}</p>${ui.bar(pct, 'thin')}</section>`;

function person(m) {
  const mine = m.id === S.user.id, w = workOf(m.id), show = m.role !== 'viewer' && (S.role !== 'helper' || mine);
  return html`<li><a class="row" href="/person/${m.id}">${avatar(m, 52)}<span class="row-main"><span class="between" style="flex-wrap:wrap;gap:0 12px"><span class="row-title" style="flex:1 1 min-content">${mine ? t('{name} (you)', { name: m.name }) : m.name}</span><span class="small muted" style="flex:none">${ROLES[m.role]?.name}</span></span>
    ${about(m) && html`<span class="row-sub">${about(m)}</span>`}
    ${show && w.all.length > 0 ? html`<span class="flex" style="margin-top:6px"><span class="grow">${ui.bar(w.pct, 'thin')}</span><span class="small muted" style="flex:none">${t('{n} of {total}', { n: w.done.length, total: w.all.length })}</span></span>`
      : show && html`<span class="row-sub">${t('No tasks yet')}</span>`}</span></a></li>`;
}
function waiting() {
  const all = invites();
  if (!all) return invitesFailed() ? html`<p class="notice">${t('We could not load the open invitations.')} <button class="btn link small" type="button" data-act="retry">${t('Try again')}</button></p>` : ui.loading(t('Loading invitations'), 1);
  return all.length > 0 && html`<section><div class="h2row"><h2>${t('Not joined yet')}</h2><span>${all.length}</span></div><ul class="list">${all.map((i) => html`<li>${ui.row({
    title: i.kind === 'group' ? t('Link for many people') : i.name, sub: [i.kind === 'phone' ? t('New phone') : i.kind === 'group' ? ROLES[i.role].name : t(i.relation), inviteNote(i)].filter(Boolean).join('. '),
    lead: i.kind === 'group' ? html`<span class="avatar none" style="width:44px;height:44px">${icon('link', 22)}</span>` : avatar(i.name, 44), right: icon('next', 20), act: 'invited', id: i.id })}</li>`)}</ul></section>`;
}
// People who have tasks but are not in the app.
function outside() {
  const names = new Map();
  for (const it of list('task')) { const who = !it.data.assignee && !it.data.done && it.data.who?.trim(); if (who) names.set(who, (names.get(who) || 0) + 1); }
  const inside = new Set(S.members.map((m) => m.name.toLowerCase())), all = [...names].filter(([n]) => !inside.has(n.toLowerCase()));
  return isAdmin() && all.length > 0 && html`<section><h2>${t('Helping without the app')}</h2><ul class="list">${all.slice(0, 8).map(([name, n]) => html`<li>${ui.row({ title: name, sub: tn('{n} task to do', '{n} tasks to do', n), lead: avatar(name, 44), right: html`<span class="t-accent">${t('Invite')}</span>`, act: 'inviteNamed', id: name })}</li>`)}</ul></section>`;
}

export default {
  title: t('Family'),
  render() {
    if (wid !== S.wid) { wid = S.wid; side = 'all'; }
    const has = (s) => S.members.some((m) => m.side === s), tabs = [['all', t('All')], ...['bride', 'groom'].filter(has).map((s) => [s, familyOf(s)])];
    if (!tabs.some(([k]) => k === side)) side = 'all';
    const people = S.members.filter((m) => side === 'all' || m.side === side).sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
    const admin = S.members.find((m) => m.role === 'owner'), free = canEdit() ? list('task').filter((it) => !it.data.done && !it.data.assignee && !it.data.who).length : 0;
    return html`${ui.head({ title: t('Family'), sub: S.members.length > 1 ? t('{n} people, one plan', { n: S.members.length }) : t('Plan it together'), ...(isAdmin() ? { action: { label: t('Add a person'), act: 'invite' } } : {}) })}<main><div class="cols"><div>
      ${together()}
      <section>${tabs.length > 2 && ui.tabs(tabs, side, 'side', { label: t('Whose side') })}<ul class="list">${people.map(person)}</ul></section>
      ${S.members.length < 2 && isAdmin() && ui.empty({ picture: 'family', title: t('Weddings are a team effort'), text: t('Add parents, brothers, sisters and friends. Each gets their own list, and you see it get done.') })}
      </div><div>
      ${isAdmin() ? html`${waiting()}<button class="pick" type="button" data-act="group">${ui.picture('link')}<span class="grow"><b>${t('One link for many people')}</b>${t('For a family group on WhatsApp')}</span>${icon('next', 20)}</button>`
      : html`<p class="notice">${admin ? t('{name} is the admin and can add more people.', { name: first(admin.name) }) : t('The admin can add more people.')}</p>`}
      ${free > 0 && S.members.length > 1 && html`<a class="pick" href="/checklist">${ui.picture('checklist')}<span class="grow"><b>${tn('{n} task with no one yet', '{n} tasks with no one yet', free)}</b>${t('See them in the wedding list, or open a person to give them some.')}</span>${icon('next', 20)}</a>`}
      ${canEdit() && html`<a class="pick" href="/tree">${ui.picture('tree')}<span class="grow"><b>${t('Family tree')}</b>${t('Both sides, and who is not invited yet')}</span>${icon('next', 20)}</a>`}
      ${outside()}</div></div></main>`;
  },
  after() { loadInvites(); },
  actions: {
    side(el) { side = el.dataset.id; refresh(); },
    invite() { inviteSheet(); },
    inviteNamed(el) { inviteSheet({ name: el.dataset.id, role: 'helper' }); },
    group() { groupSheet(); },
    invited(el) { openInvite(el.dataset.id); },
    retry() { return loadInvites(true); },
  },
};
