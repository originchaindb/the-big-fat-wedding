// The purohit, qazi, granthi or priest: who they are, when they come, what to give, and what they asked for.
import { t, tn } from '../i18n.js';
import { avatar, canEdit, fmt, form, get, html, icon, list, officiant, photoStrip, spot, ui, ceremonyName } from '../core.js';
import { editSheet, moneyPanel, payActions } from './payments.js';
import { ceremoniesOf, ceremonyTiles, contactCard, setStatus, statusTabs, workActions, workList } from './vendors.js';

const ROLES = { Purohit: 'Purohit', Qazi: 'Qazi', Granthi: 'Granthi', Priest: 'Priest' };
const OFFER = { Purohit: t('Dakshina'), Qazi: t('Gift or fee'), Granthi: t('Bheta'), Priest: t('Offering') };
const EG = { Purohit: t('Add one thing, such as 11 coconuts'), Qazi: t('Add one thing, such as copies of ID cards'), Granthi: t('Add one thing, such as rumala sahib'), Priest: t('Add one thing, such as baptism certificates') };
let at = null;
const now = () => get(at), first = () => list('booking').sort((a, b) => ({ booked: 0, looking: 1, finished: 2 })[a.data.status || 'looking'] - ({ booked: 0, looking: 1, finished: 2 })[b.data.status || 'looking']);
const start = () => form('booking', { preset: { role: ROLES[officiant()] || 'Other' }, onSaved: (b) => { if (b) at = b.id; } });

// Things the tradition's guide lists for the same ceremonies, which are in the wedding list already.
function fromGuide(b) {
  const at_ = ceremoniesOf(b).map((c) => c.id), all = list('task').filter((t_) => t_.data.area === 'need' && !t_.data.booking && at_.includes(t_.data.ceremony)), left = all.filter((t_) => !t_.data.done);
  return all.length > 0 && html`<section><div class="h2row"><h2>${t('Also needed for the ceremony')}</h2><span>${t('{done} of {total}', { done: all.length - left.length, total: all.length })}</span></div><p class="muted small">${t('From the guide for your tradition. Check it with {name}.', { name: b.data.name })}</p>
    <details class="more"><summary><span>${left.length ? t('{n} still to get', { n: left.length }) : t('All ready')}</span></summary><ul class="list" style="margin-top:8px">${[...left, ...all.filter((t_) => t_.data.done)].map((t_) => html`<li>${ui.row({ title: t_.data.title, sub: ceremonyName(get(t_.data.ceremony)), tick: !!t_.data.done, act: 'work', id: t_.id, right: t_.data.assignee && avatar(t_.data.assignee, 32) })}</li>`)}</ul></details></section>`;
}
const questions = (b) => { const qs = ceremoniesOf(b).filter((c) => c.data.ask); return qs.length > 0 && html`<section><h2>${t('Good to ask')}</h2>${qs.map((c) => html`<div class="panel"><h3>${ceremonyName(c)}</h3><ul style="padding-left:20px">${c.data.ask.split('\n').filter((x) => x.trim()).map((x) => html`<li style="padding-block:4px">${x.trim()}</li>`)}</ul></div>`)}</section>`; };

export default {
  title: () => t(officiant()),
  render(params) {
    const word = officiant(), all = first(), may = canEdit(), asked = params.q?.id && get(params.q.id)?.kind === 'booking' && params.q.id;
    if (asked && !now()) at = asked;
    if (!all.some((b) => b.id === at)) at = all[0]?.id || null;
    const b = now(), hired = list('vendor').filter((v) => v.data.category === 'Priest or officiant');
    const also = hired.length > 0 && html`<section><h2>${t('In your vendors')}</h2><ul class="list">${hired.map((v) => html`<li>${ui.row({ title: v.data.name, sub: fmt.label(v.data.status || 'looking'), lead: spot('purohit'), href: `/vendor/${v.id}` })}</li>`)}</ul></section>`;
    if (!b) return html`${ui.head({ title: t(word), sub: t('Who will lead the ceremony') })}<main>${ui.empty({ picture: 'purohit', title: { Purohit: t('Add your Purohit'), Qazi: t('Add your Qazi'), Granthi: t('Add your Granthi'), Priest: t('Add your Priest'), Monk: t('Add your Monk') }[word] || t('Add your officiant'), text: t('Keep their number, the timings and the list of what they ask you to bring.'), action: may && { label: t('Add their details'), act: 'add' } })}${also}</main>`;
    const d = b.data, role = d.role && d.role !== 'Other' ? d.role : word, day = d.date && fmt.daysTo(d.date);
    const line = d.status === 'booked' && d.date && day >= 0 ? day === 0 ? t('Coming today') : day === 1 ? t('Coming tomorrow') : tn('Coming in {n} day', 'Coming in {n} days', day) : { booked: t('Booked'), looking: t('Not booked yet'), finished: t('Finished') }[d.status || 'looking'];
    return html`${ui.head({ title: t(word), sub: line, action: { icon: 'edit', label: t('Change details'), act: 'edit' } })}<main>
      ${all.length > 1 && ui.tabs(all.map((x) => [x.id, x.data.name]), at, 'pick')}
      <div class="cols"><div>${contactCard(b, { picture: spot('purohit'), lines: [[t(role), d.place].filter(Boolean).join(', '), d.languages] })}
      ${statusTabs(b)}
      ${d.date && html`<div class="panel flex">${icon('clock')}<p class="grow"><b>${[fmt.date(d.date), fmt.time(d.time)].filter(Boolean).join(', ')}</b><span style="display:block">${t('When they come')}</span></p><button class="btn small ghost" type="button" data-act="when">${t('Change')}</button></div>`}
      ${workList(b, { title: t('What they asked for'), none: t('Write what they ask you to bring or keep ready. Then tick each one.'), eg: EG[word] || t('Add one thing'), paste: true })}
      ${fromGuide(b)}</div>
      <div>${ceremonyTiles(b, t('Booked for'))}
      ${!d.date && html`<button class="btn ghost" type="button" data-act="when">${icon('clock', 20)}${t('Set the day and time')}</button>`}
      ${moneyPanel(b, { title: OFFER[word] || t('Fee'), fee: true })}
      ${questions(b)}
      <section><h2>${t('Photos')}</h2>${photoStrip(b.id, { add: true }) || html`<p class="muted">${t('No photos yet.')}</p>`}</section>
      <section><div class="h2row"><h2>${t('Details')}</h2>${may && html`<button type="button" data-act="edit">${t('Edit')}</button>`}</div>${ui.details(b, { skip: ['name', 'status', 'cost', 'paid', 'due', 'notes'] })}</section>
      ${d.notes && html`<section><h2>${t('Notes')}</h2><div class="panel" style="white-space:pre-wrap">${d.notes}</div></section>`}
      ${also}
      ${may && html`<button class="btn ghost" type="button" data-act="add">${icon('plus', 20)}${t('Add another person')}</button>`}</div></div></main>`;
  },
  actions: {
    ...payActions, ...workActions, add: start,
    edit: () => { const item = now(); if (item) form('booking', { item }); },
    pick: (el) => { at = el.dataset.id; },
    phone: () => editSheet(now(), ['phone', 'place', 'languages'], t('How to reach them')),
    where: () => editSheet(now(), ['ceremonies'], t('Booked for')),
    when: () => editSheet(now(), ['date', 'time'], t('When they come')),
    status: (el) => setStatus(at, el.dataset.id, el),
  },
};
