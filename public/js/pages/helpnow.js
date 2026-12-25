// Emergency numbers: 112 first, then the people this family chose. Everyone in the wedding sees them. Works without internet, from the copy on the phone.
import { S, add, canEdit, ceremonyName, copy, fmt, form, get, html, icon, list, officiant, saveMany, spot, telHref, toast, ui, whatsapp } from '../core.js';
import { label, listText, t } from '../i18n.js';
import { isOver, ordered } from './tasks.js';
import { placeLink } from './ceremonies.js';

const and = (names) => listText(names.filter(Boolean));
const PIC = { Doctor: 'sos', Driver: 'car', Electrician: 'lamp', 'Venue manager': 'pin', Caterer: 'food', 'Purohit or officiant': 'purohit', Security: 'lock', Family: 'family', Other: 'person' };
const JOB = { Transport: 'Driver', Venue: 'Venue manager', Catering: 'Caterer', 'Lighting and sound': 'Electrician', Security: 'Security', 'Priest or officiant': 'Purohit or officiant' };
const FIRST = ['Doctor', 'Driver', 'Electrician', 'Venue manager'];
const nice = (p) => { const d = bare(p); return d.length === 10 && !/^\+(?!91)/.test(String(p).trim()) ? `${d.slice(0, 5)} ${d.slice(5)}` : p; };
const bare = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const sorted = () => list('contact').map((c, i) => [c, i]).sort(([a, i], [b, j]) => (a.order ?? 500) - (b.order ?? 500) || i - j).map(([c]) => c);
const roleOf = (c) => (c.role === 'Purohit or officiant' ? t(officiant()) : c.role === 'Other' ? '' : label(c.role));
// People already booked in the plan whose number is not here yet.
function known() {
  const have = new Set(list('contact').map((c) => bare(c.phone)));
  return [...list('vendor').filter((v) => v.status !== 'looking' && JOB[v.category]).map((v) => ({ id: v.id, name: [v.name, v.contact].filter(Boolean).join(', ').slice(0, 160), phone: v.phone, role: JOB[v.category] })), ...list('booking').filter((b) => b.status !== 'looking').map((b) => ({ id: b.id, name: b.name, phone: b.phone, role: 'Purohit or officiant' }))]
    .filter((x) => bare(x.phone) && !have.has(bare(x.phone)));
}
function place() {   // what to tell the ambulance: where we are today, or where we will be next
  const c = ordered().find((x) => !isOver(x) && x.venue);
  return c && html`<section class="panel"><h2>${c.date === fmt.today() ? t('Tell them where you are') : t('Where the next ceremony is')}</h2><p style="font-size:var(--f20);line-height:1.35">${c.venue}</p>${c.date !== fmt.today() && html`<p class="muted">${[ceremonyName(c), fmt.date(c.date)].filter(Boolean).join(', ')}</p>`}<div class="actions"><button class="btn small ghost" type="button" data-act="copyPlace" data-text="${c.venue}">${icon('copy', 20)}${t('Copy')}</button><a class="btn small ghost" href="${placeLink(c.venue)}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}${t('Map')}</a></div></section>`;
}
const card = (c, i) => html`<li style="padding:12px 0"><div class="flex" style="gap:12px">${spot(PIC[c.role] || 'person')}<div class="grow" style="min-width:0"><b style="display:block;font-size:var(--f20);line-height:1.25;overflow-wrap:anywhere">${c.name}</b><span class="muted">${[roleOf(c), c.notes].filter(Boolean).join('. ')}</span></div>${canEdit() && html`<button class="icon-btn" type="button" data-act="edit" data-id="${c.id}" aria-label="${t('Change {name}', { name: c.name })}">${icon('edit', 20)}</button>`}</div>
  <div class="flex" style="gap:8px;margin-top:8px"><a class="btn grow" style="min-height:60px;font-size:var(--f20)" href="${telHref(c.phone)}" aria-label="${t('Call {name}, {phone}', { name: c.name, phone: c.phone })}">${icon('phone', 24)}${nice(c.phone)}</a>${canEdit() && i > 0 && html`<button class="icon-btn soft" type="button" data-act="up" data-id="${c.id}" aria-label="${t('Move {name} up', { name: c.name })}">${icon('up', 22)}</button>`}</div></li>`;

export default {
  title: t('Emergency numbers'),
  render() {
    const all = sorted(), more = canEdit() ? known() : [], missing = canEdit() ? FIRST.filter((r) => !all.some((c) => c.role === r) && !more.some((x) => x.role === r)) : [];
    return html`${ui.head({ title: t('Emergency numbers'), back: '/today', action: { label: t('Add'), act: 'add' } })}<main><div class="cols"><div>
      <section class="panel" style="background:var(--bad-soft)"><h2>${t('Someone is hurt or in danger')}</h2><p>${t('Police, ambulance and fire, free from any phone in India.')}</p><a class="btn wide alarm" style="min-height:72px;font-size:var(--f28)" href="tel:112" aria-label="${t('Call 112')}">${icon('phone', 28)}${t('Call 112')}</a></section>
      ${all.length > 0 ? html`<section><h2>${t('Our people')}</h2><ul class="list">${all.map(card)}</ul></section>`
        : canEdit() ? html`<section><h2>${t('Our people')}</h2><p>${t('Add a doctor, a driver and the hall manager. Everyone in the wedding can then call them with one tap, even without internet.')}</p><button class="btn ghost" type="button" data-act="add">${icon('plus', 20)}${t('Add a number')}</button></section>`
          : html`<p class="muted">${t('The planners have not added other numbers yet.')}</p>`}</div><div>
      ${place()}
      ${more.length > 0 && html`<section><h2>${t('Already in your plan')}</h2><p class="small muted">${t('Tap Add and everyone in the wedding can call them.')}</p><ul class="list">${more.map((x) => html`<li>${ui.row({ title: x.name, sub: [x.role === 'Purohit or officiant' ? t(officiant()) : label(x.role), nice(x.phone)].join(', '), lead: spot(PIC[x.role]), right: html`<button class="btn small ghost" type="button" data-act="take" data-id="${x.id}" aria-label="${t('Add {name}', { name: x.name })}">${t('Add')}</button>` })}</li>`)}</ul></section>`}
      ${missing.length > 0 && html`<section><h2>${t('Good to have')}</h2><div class="chips">${missing.map((r) => html`<button class="btn soft small" type="button" data-act="add" data-role="${r}">${icon('plus', 18)}${label(r)}</button>`)}</div></section>`}
      ${all.length > 0 && html`<div class="actions"><button class="btn small ghost" type="button" data-act="send">${icon('chat', 20)}${t('Send these on WhatsApp')}</button></div>`}
      <p class="small muted">${t('This page is kept on your phone, so it opens without internet.')}</p></div></div></main>`;
  },
  actions: {
    add(el) { form('contact', { preset: { order: Math.min(1000, list('contact').length), ...(el.dataset.role ? { role: el.dataset.role } : {}) }, again: true }); },
    edit(el) { const item = get(el.dataset.id); if (item) form('contact', { item, fields: ['name', 'role', 'phone', 'notes'] }); },
    async take(el) { const x = known().find((k) => k.id === el.dataset.id); if (x && await add('contact', { name: x.name, phone: x.phone, role: x.role, order: Math.min(1000, list('contact').length) })) toast(t('{name} added', { name: x.name })); },
    async up(el) { const all = sorted(), i = all.findIndex((c) => c.id === el.dataset.id); if (i < 1) return; [all[i - 1], all[i]] = [all[i], all[i - 1]]; await saveMany(all.map((c, n) => ({ id: c.id, data: { order: n } })).filter((e, n) => all[n].order !== n)); },
    copyPlace: (el) => copy(el.dataset.text),
    send() { whatsapp('', [t('Emergency numbers, {couple} wedding', { couple: and([S.wedding?.bride, S.wedding?.groom]) }), t('Police, ambulance, fire: 112'), ...sorted().map((c) => `${c.name}${roleOf(c) ? ` (${roleOf(c)})` : ''}: ${c.phone}`)].join('\n')); },
  },
};
