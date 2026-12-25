// One vendor: how to reach them, where they work, money, tasks for them and photos.
import { t } from '../i18n.js';
import { canEdit, canMoney, canWrite, fmt, form, get, html, icon, list, photoStrip, ui } from '../core.js';
import { editSheet, moneyPanel, payActions } from './payments.js';
import { addQuote, isChosen, perText, quotesHref, totalOf } from './quotes.js';
import { ceremonyTiles, contactCard, jobArt, setStatus, statusTabs, workActions, workList } from './vendors.js';

const IDEAS = { Venue: [t('Ask when we can enter the hall'), t('Check power backup and parking')], Catering: [t('Fix the tasting day'), t('Tell them the final head count')], Decor: [t('Choose the stage design')], Flowers: [t('Fix the delivery time')], Photography: [t('Share the list of family photos')], Video: [t('Share the list of family photos')], 'Makeup and hair': [t('Book a trial')], 'Music and DJ': [t('Send the song list')], Transport: [t('Share the pick-up times')], 'Hotel and rooms': [t('Send the room list')] };
const ideas = (d) => [...(IDEAS[d.category] || []), t('Get the price and dates in writing'), t('Share the address and timings')].slice(0, 3);
let id = null;
// What they asked for each kind of work. Tap one to see it beside the others.
const quotes = (v) => {
  const all = list('quote').filter((q) => q.data.vendor === v.id), may = canWrite('quote');
  return canMoney() && (all.length > 0 || may) && html`<section><div class="h2row"><h2>${t('Quotes')}</h2>${may && html`<button type="button" data-act="quote">${t('Add')}</button>`}</div>${all.length ? html`<ul class="list">${all.map((q) => html`<li>${ui.row({ title: t(q.data.job), sub: q.data.per === 'everything' ? t('One price for everything') : perText(q.data.per, q.data.amount), right: html`<b>${fmt.inr(totalOf(q) || q.data.amount)}</b>${isChosen(q) && html`<br>${ui.chip(t('Chosen'), 'leaf')}`}`, href: quotesHref(q.data.job) })}</li>`)}</ul>` : html`<p class="muted">${t('Add what they ask, and compare it with others for the same work.')}</p>`}</section>`;
};
const text = (title, value, keys, none, may) => html`<section><div class="h2row"><h2>${title}</h2>${may && html`<button type="button" data-act="part" data-id="${keys}" aria-label="${value ? t('Change: {name}', { name: title }) : t('Add: {name}', { name: title })}">${value ? t('Change') : t('Add')}</button>`}</div>${value ? html`<div class="panel" style="white-space:pre-wrap">${value}</div>` : html`<p class="muted">${none}</p>`}</section>`;

export default {
  title: (p) => get(p.id)?.data.name || t('Vendor'),
  render(params) {
    id = params.id;
    const v = get(id);
    if (v?.kind !== 'vendor') return html`${ui.head({ title: t('Vendor'), back: '/vendors' })}<main>${ui.empty({ picture: 'vendors', title: t('This vendor is not here'), text: t('Someone may have deleted it.'), action: { label: t('See all vendors'), href: '/vendors' } })}</main>`;
    const d = v.data, may = canEdit();
    return html`${ui.head({ title: t('Vendor'), back: '/vendors', action: { icon: 'edit', label: t('Change details'), act: 'edit' } })}<main><div class="cols"><div>
      ${contactCard(v, { picture: jobArt(d.category), lines: [[d.category, ...(d.also || [])].filter(Boolean).map((x) => t(x)).join(', '), d.contact && t('Ask for {name}', { name: d.contact })] })}
      ${statusTabs(v)}
      ${moneyPanel(v)}
      ${quotes(v)}
      ${workList(v, { title: t('Tasks for them'), none: t('Things to ask, send or check with them.'), eg: t('Add a task for them'), ideas: ideas(d) })}</div>
      <div>${ceremonyTiles(v, t('Working at'))}
      ${text(t('What is included'), d.includes, 'includes', t('Write what they promised, so nobody forgets.'), may)}
      <section><h2>${t('Agreement and photos')}</h2>${photoStrip(v.id, { add: true }) || html`<p class="muted">${t('No photos yet.')}</p>`}</section>
      <section><div class="h2row"><h2>${t('Details')}</h2>${may && html`<button type="button" data-act="edit">${t('Edit')}</button>`}</div>${ui.details(v, { skip: ['name', 'status', 'cost', 'paid', 'due', 'includes', 'notes'] })}</section>
      ${text(t('Notes'), d.notes, 'notes', t('Anything else to remember.'), may)}
      ${may && html`<button class="btn ghost" type="button" data-act="edit">${icon('edit', 20)}${t('Change details')}</button>`}</div></div></main>`;
  },
  actions: {
    ...payActions, ...workActions,
    quote: () => { const v = get(id); if (v) addQuote({ vendor: id, job: v.data.category }); },
    edit: () => { const item = get(id); if (item) form('vendor', { item }); },
    phone: () => editSheet(get(id), ['phone', 'whatsapp', 'contact'], t('How to reach them')),
    where: () => editSheet(get(id), ['ceremonies', 'arrive'], t('Working at')),
    part: (el) => editSheet(get(id), [el.dataset.id], el.dataset.id === 'notes' ? t('Notes') : t('What is included')),
    status: (el) => setStatus(id, el.dataset.id, el),
  },
};
