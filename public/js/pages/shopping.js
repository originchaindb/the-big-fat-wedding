import { t, tn } from '../i18n.js';
import { S, add, canMoney, celebrate, fmt, form, get, html, icon, list, openAdd, paidFor, photoStrip, photosOf, refresh, remove, ring, save, spot, store, toast, ui, ceremonyName } from '../core.js';
import { bigPicture, byName, ceremonyOf, costText, detailsOf, gone, group, isClothes, clothes, lead, line, moneyActions, moneyPanel, notesPanel, plain, saw, shareSheet, sideName, step, strip, tabs } from './shop.js';

const STEPS = [['to buy', t('To buy')], ['ordered', t('Ordered')], ['collected', t('We have it')]];
const statusOf = (i) => i.data.status === 'fitting' ? 'ordered' : STEPS.some(([k]) => k === i.data.status) ? i.data.status : 'to buy';
const got = (i) => statusOf(i) === 'collected';
const PICTURE = { 'Puja items': 'lamp', Decor: 'flower', 'Return gifts': 'gifts', Invitations: 'cards', Beauty: 'person', Home: 'home' };
const art = (i) => spot(PICTURE[i.data.category] || 'shopping');
const BY = [['category', t('Type')], ['shop', t('Shop')], ['person', t('Person')]];
const KEY = { category: (i) => t(i.data.category || 'Other'), shop: (i) => plain(i.data.shop) || t('No shop chosen'), person: (i) => plain(i.data.forWhom) || sideName[i.data.side] || sideName.both };
let show = 'left', find = '', pictured = false;   // pictures at the side only when someone has added photos
const by = () => BY.some(([k]) => k === store.get('shop:by')) ? store.get('shop:by') : 'category';
const rest = (g) => [t('No shop chosen'), t('Other')].includes(g.name);   // these go last
const things = () => list('item').filter((i) => !isClothes(i));

const row = (i) => html`<li class="flex"><button class="tick-btn" style="margin-left:-11px" type="button" data-act="got" data-id="${i.id}" aria-pressed="${got(i)}" aria-label="${t('We have {name}', { name: i.data.name })}"><span class="tick ${got(i) ? 'on' : ''}">${icon('check', 16)}</span></button>${ui.row({ title: i.data.name, sub: line(statusOf(i) === 'ordered' && t('Ordered'), by() !== 'shop' && plain(i.data.shop), by() !== 'category' && t(i.data.category), by() !== 'person' && plain(i.data.forWhom), ceremonyName(ceremonyOf(i))), right: costText(i) || icon('next', 20), lead: pictured && lead(i, art(i)), href: `/shopping/${i.id}` })}</li>`;

function listText() {
  const left = things().filter((i) => !got(i) && statusOf(i) !== 'ordered');
  return [t('Things to buy for the wedding'), ...group(left, KEY[by()]).sort(byName).map((g) => `\n${g.name}\n${g.items.map((i) => `- ${i.data.name}`).join('\n')}`)].join('\n');
}

function all() {
  const every = things(), have = every.filter(got).length, left = every.length - have, wear = clothes().length, q = find.trim().toLowerCase();
  const seen = every.filter((i) => (show === 'all' || got(i) === (show === 'got')) && (!q || `${i.data.name} ${i.data.shop || ''} ${i.data.forWhom || ''} ${i.data.category || ''}`.toLowerCase().includes(q)));
  pictured = seen.some((i) => photosOf(i.id).length);
  const sum = canMoney() ? every.map(paidFor).reduce((t_, m) => ({ cost: t_.cost + m.cost, paid: t_.paid + m.paid }), { cost: 0, paid: 0 }) : null;
  const composer = html`<form class="field" data-submit="quick" novalidate><label for="shop-new">${t('Add a thing to buy')}</label><div class="flex" style="gap:8px"><input class="grow" id="shop-new" name="name" maxlength="160" autocomplete="off" enterkeyhint="done"><button class="btn small" type="submit">${t('Add')}</button></div><button class="btn link small" type="button" data-act="more">${t('Add with a photo, shop and price')}</button></form>`;
  const dressRow = wear > 0 && html`<ul class="list"><li>${ui.row({ title: t('Clothes are on the Dress page'), sub: tn('{n} outfit', '{n} outfits', wear), lead: spot('dress'), right: icon('next', 20), href: '/dress' })}</li></ul>`;
  return html`${ui.head({ title: t('Shopping'), sub: every.length ? left ? tn('{n} thing still to get', '{n} things still to get', left) : t('You have everything') : t('Puja items, decor, return gifts and more') })}${strip('shopping')}<main>
    ${!every.length ? html`${composer}${ui.empty({ picture: 'shopping', title: t('Nothing on the list yet'), text: t('Write the first thing above, one at a time.') })}${dressRow}` : html`<div class="cols"><div>
      ${composer}
      ${tabs([['left', t('To get {n}', { n: left })], ['got', t('We have {n}', { n: have })], ['all', t('All')]], show, 'show')}
      <div class="two">${(every.length > 12 || q) && html`<div class="field"><label for="shop-find">${t('Find')}</label><div class="search">${icon('search', 22)}<input type="search" id="shop-find" data-change="find" autocomplete="off" value="${find}"></div></div>`}<div class="field"><label for="shop-by">${t('Group by')}</label><select id="shop-by" data-change="by">${BY.map(([k, name]) => html`<option value="${k}" ${k === by() && 'selected'}>${name}</option>`)}</select></div></div>
      ${seen.length ? group(seen, KEY[by()]).sort((a, b) => rest(a) - rest(b) || byName(a, b)).map((g) => html`<section><div class="h2row"><h2>${g.name}</h2><span>${g.items.length}</span></div><ul class="list">${g.items.sort((a, b) => got(a) - got(b) || a.data.name.localeCompare(b.data.name)).map((i) => row(i))}</ul></section>`)
      : q ? ui.empty({ picture: 'explore', title: t('Nothing matches that'), text: t('Try fewer letters, or look under All.') }) : show === 'left' ? ui.empty({ picture: 'check', title: t('All done'), text: t('Everything on the list is with you.') }) : ui.empty({ picture: 'shopping', title: t('Nothing here yet'), text: t('Tap the circle beside a thing when you have it.') })}
    </div><div>
      <section class="panel"><div class="flex">${ring((have / every.length) * 100, 84)}<div class="grow"><b class="big">${t('{done} of {total}', { done: have, total: every.length })}</b><span class="sub">${t('things with you')}</span>${sum?.cost > 0 && html`<span class="sub">${t('{cost} in all, {paid} paid', { cost: fmt.inr(sum.cost), paid: fmt.inr(sum.paid) })}</span>`}</div></div></section>
      ${left > 0 && html`<button class="btn" type="button" data-act="share">${icon('chat', 20)}${t('Send the list on WhatsApp')}</button>`}
      ${dressRow}
    </div></div>`}</main>`;
}

function one(id) {
  const i = get(id);
  if (i?.kind !== 'item') return gone(id, t('Shopping'), '/shopping');
  saw(id);
  const d = i.data, c = ceremonyOf(i);
  return html`${ui.head({ title: d.name, sub: line(t(d.category), plain(d.forWhom) && t('for {name}', { name: plain(d.forWhom) })), back: '/shopping', action: { icon: 'edit', label: t('Change details'), act: 'edit', id } })}<main><div class="cols"><div>
    ${photosOf(id).length > 0 && bigPicture(i)}
    <section><h2>${t('Where is it now?')}</h2>${tabs(STEPS, statusOf(i), 'status')}</section>
    ${moneyPanel(i)}
  </div><div>
    ${S.photos && html`<section><h2>${t('Photos')}</h2><p class="muted">${t('A picture of what you want, or the bill.')}</p>${photoStrip(id, { add: true })}</section>`}
    ${detailsOf(i)}
    ${notesPanel(i)}
  </div></div></main>`;
}

export default {
  title: (p) => (p?.id && get(p.id)?.data.name) || t('Shopping'),
  render: ({ id }) => id ? one(id) : all(),
  actions: {
    ...moneyActions,
    more() { openAdd('item'); },
    show(el) { show = el.dataset.id; refresh(); },
    by(el) { store.set('shop:by', el.value); refresh(); },
    find(el) { find = el.value; },
    share() { shareSheet(t('Send the list'), listText()); },
    edit(el) { const item = get(el.dataset.id); if (item) form('item', { item }); },
    async quick(el) {
      const name = plain(el.elements.name.value);
      if (!name) return el.elements.name.focus();
      const made = await add('item', { name });
      if (!made) return;
      el.elements.name.value = ''; const box = document.getElementById('shop-new'); if (box) { box.value = ''; box.focus({ preventScroll: true }); }
      if (show === 'got') { show = 'left'; refresh(); }
      toast(t('{name} added', { name }), { undo: () => remove(made.id) });
    },
    async got(el) {
      const i = get(el.dataset.id), was = i.data.status || 'to buy', have = got(i);
      if (!have) celebrate(el.querySelector('.tick'));
      if (await save(i.id, { status: have ? 'to buy' : 'collected' })) toast(have ? t('{name} is back on the list', { name: i.data.name }) : t('You have {name}', { name: i.data.name }), { undo: () => save(i.id, { status: was }) });
    },
    status(el) { const i = get(location.pathname.split('/').pop()), to = el.dataset.id; return step(i, to, { last: 'collected', words: t('{name}: {status}', { name: i.data.name, status: STEPS.find(([k]) => k === to)[1].toLowerCase() }), from: statusOf(i) }, el); },
  },
};
