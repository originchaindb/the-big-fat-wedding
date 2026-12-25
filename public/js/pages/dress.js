import { t, tn } from '../i18n.js';
import { S, call, canEdit, canMoney, fmt, get, html, icon, list, openAdd, paidFor, photoImg, photosOf, refresh, ui, whatsapp, ceremonyName } from '../core.js';
import { byName, ceremonyOf, clothes, costText, drawOutfit, group, line, plain, strip, wearChip, wearerName, wearers, wearStatus, tabs } from './shop.js';

let who = null;
const FAMILY = 'family', EVENT = /haldi|mehe?ndi|sangeet|recep|walima|engage|roka|sagai|nikah|anand karaj|muhurth|wedding|nuptial|church|cocktail|garba/i;
const when = (i) => ceremonyOf(i)?.data.date || '9999';
const sort = (all) => [...all].sort((a, b) => when(a).localeCompare(when(b)) || a.data.name.localeCompare(b.data.name));
const ready = (all) => all.filter((i) => wearStatus(i) === 'ready').length;
export const fittingWords = (d) => line(fmt.date(d.fittingDate), fmt.time(d.fittingTime));

function card(i) {
  const p = photosOf(i.id)[0], c = ceremonyOf(i), price = costText(i);
  return html`<a class="card up" href="/outfit/${i.id}"><span style="position:relative;flex:none;width:100%;padding:0;display:flex;align-items:flex-end;aspect-ratio:1/.92;overflow:hidden;background:var(--soft)">${p ? html`<span class="photo" style="position:absolute;inset:0;border-radius:0;aspect-ratio:auto">${photoImg(p)}</span>` : drawOutfit(i)}<span style="position:absolute;left:10px;top:10px">${wearChip(i)}</span></span><span><b>${i.data.name}</b><span class="sub">${line(plain(i.data.colour) && !/^#/.test(i.data.colour) && fmt.label(i.data.colour), ceremonyName(c), price) || t('Tap to add details')}</span></span></a>`;
}
const adder = (words, id) => html`<button class="photo add" type="button" style="aspect-ratio:auto;min-height:180px" data-act="add" data-id="${id}">${icon('plus', 28)}<span>${words}</span></button>`;
const grid = (all, id) => html`<div class="grid2" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,9.3rem),1fr))">${sort(all).map(card)}${id !== undefined && adder(t('Add an outfit'), id)}</div>`;

function nextFitting(all) {
  const today = fmt.today(), next = all.filter((i) => i.data.fittingDate >= today && wearStatus(i) !== 'ready').sort((a, b) => `${a.data.fittingDate}${a.data.fittingTime || ''}`.localeCompare(`${b.data.fittingDate}${b.data.fittingTime || ''}`)), i = next[0];
  if (!i) return false;
  const d = i.data, days = fmt.daysTo(d.fittingDate), phone = plain(d.shopPhone);
  return html`<section class="panel"><a class="flex" style="color:inherit;text-decoration:none" href="/outfit/${i.id}"><span style="position:relative;flex:none;width:72px;height:80px;border-radius:var(--r1);overflow:hidden">${photosOf(i.id)[0] ? html`<span class="photo" style="position:absolute;inset:0;border-radius:0;aspect-ratio:auto">${photoImg(photosOf(i.id)[0])}</span>` : drawOutfit(i)}</span><span class="grow"><span class="sub">${days === 0 ? t('Next fitting is today') : days === 1 ? t('Next fitting is tomorrow') : t('Next fitting')}</span><b class="big">${fittingWords(d)}</b><span class="sub">${line(d.name, plain(d.shop))}</span></span>${icon('next', 20)}</a>
    ${phone && html`<div class="actions"><button class="btn small" type="button" data-act="ring" data-id="${i.id}">${icon('phone', 20)}${t('Call the shop')}</button><button class="btn small ghost" type="button" data-act="chat" data-id="${i.id}">${icon('chat', 20)}WhatsApp</button></div>`}
    ${next.length > 1 && html`<p class="small">${t('Then {list}.', { list: next.slice(1, 4).map((x) => t('{name} on {date}', { name: x.data.name, date: fmt.date(x.data.fittingDate) })).join(', ') })}</p>`}</section>`;
}
// Ceremonies this person has nothing to wear for yet.
function missing(mine) {
  if (who === FAMILY) return [];
  const have = new Set(mine.map((i) => i.data.ceremony)), today = fmt.today();
  return list('ceremony').filter((c) => EVENT.test(`${c.data.name} ${c.data.key || ''}`) && !have.has(c.id) && !c.data.done && !(c.data.date < today)).slice(0, 6);
}
const jobs = () => list('task').filter((t_) => !t_.data.done && /\b(fittings?|trials?|stitch\w*|tailor|blouses?|saris?|sarees?|lehengas?|sherwanis?|clothes|outfits?|dress(es)?|turbans?|footwear|shoes)\b/i.test(t_.data.title)).slice(0, 4);

export default {
  title: t('Dress'),
  render() {
    const all = clothes(), is = (k) => all.filter((i) => wearers(i).includes(k));
    who ||= S.side !== 'all' ? S.side : 'bride';
    const mine = is(who), n = ready(all), todo = jobs(), gaps = missing(mine), money = canMoney() ? all.map(paidFor).reduce((t_, m) => ({ cost: t_.cost + m.cost, paid: t_.paid + m.paid }), { cost: 0, paid: 0 }) : null, name = who === FAMILY ? t('Family') : S.wedding?.[who] || fmt.label(who);
    return html`${ui.head({ title: t('Dress'), sub: all.length ? tn('{done} of {n} outfit ready', '{done} of {n} outfits ready', all.length, { done: n }) : t('What everyone will wear'), ...(all.length && canEdit() ? { action: { label: t('Add an outfit'), act: 'add' } } : {}) })}${strip('dress')}<main>
      ${nextFitting(all)}
      ${tabs([['bride', t('Bride')], ['groom', t('Groom')], [FAMILY, t('Family')]], who, 'who', t('Whose side'))}
      <div class="cols"><div>
        ${mine.length ? who === FAMILY ? html`${group(mine, wearerName).sort(byName).map((g) => html`<section><div class="h2row"><h2>${g.name}</h2><span>${t('{done} of {total} ready', { done: ready(g.items), total: g.items.length })}</span></div>${grid(g.items)}</section>`)}<button class="btn ghost" type="button" data-act="add">${icon('plus', 20)}${t('Add an outfit')}</button>`
        : html`<section><div class="h2row"><h2>${name}</h2><span>${t('{done} of {total} ready', { done: ready(mine), total: mine.length })}</span></div>${grid(mine, '')}</section>`
        : ui.empty({ picture: 'dress', title: who === FAMILY ? t('Nothing for the family yet') : t('Nothing for {name} yet', { name }), text: t('Add an outfit, with a photo if you have one. Its colour shows as silk until then.'), action: { label: t('Add an outfit'), act: 'add' } })}
        ${gaps.length > 0 && html`<section><h2>${t('Still needs an outfit')}</h2><div class="quick">${gaps.map((c) => html`<button type="button" class="flex" style="gap:8px" data-act="add" data-id="${c.id}">${icon('plus', 18)}${ceremonyName(c)}</button>`)}</div></section>`}
      </div>${(money?.cost > 0 || todo.length > 0) && html`<div>
        ${money?.cost > 0 && html`<section class="panel"><h2>${t('Clothes for everyone')}</h2><b class="big">${fmt.inr(money.cost)}</b>${ui.bar((money.paid / money.cost) * 100, money.paid >= money.cost ? 'leaf' : '')}<p class="small muted">${money.cost > money.paid ? t('{paid} paid, {left} still to pay', { paid: fmt.inr(money.paid), left: fmt.inr(money.cost - money.paid) }) : t('{amount} paid', { amount: fmt.inr(money.paid) })}</p></section>`}
        ${todo.length > 0 && html`<section><h2>${t('To do for clothes')}</h2><ul class="list">${todo.map((t_) => html`<li>${ui.row({ title: t_.data.title, sub: t_.data.due ? t('By {date}', { date: fmt.date(t_.data.due) }) : t('No date yet'), right: icon('next', 20), href: `/task/${t_.id}` })}</li>`)}</ul></section>`}
      </div>`}</div></main>`;
  },
  actions: {
    who(el) { who = el.dataset.id; refresh(); },
    add(el) {
      const c = el.dataset.id && get(el.dataset.id);
      openAdd('outfit', { ...(who !== FAMILY ? { side: who, forWhom: S.wedding?.[who] || { bride: 'Bride', groom: 'Groom' }[who] } : { side: 'both' }), ...(c && { ceremony: c.id, name: t('{ceremony} outfit', { ceremony: ceremonyName(c) }) }) });
    },
    ring(el) { call(get(el.dataset.id)?.data.shopPhone); },
    chat(el) { const i = get(el.dataset.id); whatsapp(i.data.shopPhone, t('Hello, we are coming for the fitting of {name} on {date}. Is it ready?', { name: i.data.name, date: fittingWords(i.data) })); },
  },
};
