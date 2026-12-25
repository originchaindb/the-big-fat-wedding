import { t, tn } from '../i18n.js';
import { S, add, avatar, bySide, canMoney, celebrate, fmt, form, get, html, icon, list, paidFor, photoStrip, photosOf, refresh, ring, save, saveMany, spot, toast, ui, ceremonyName } from '../core.js';
import { bigPicture, ceremonyOf, costText, detailsOf, gone, group, lead, line, moneyActions, moneyPanel, notesPanel, plain, quick, saw, strip, tabs } from './shop.js';

const grams = (n) => t('{n} g', { n: +Number(n).toFixed(2) }), weigh = (items) => items.reduce((t_, i) => t_ + (Number(i.data.weight) || 0), 0);
const statusOf = (i) => i.data.status || 'to buy';
const stepsOf = (d) => d.rented ? [['to buy', t('To book')], ['ordered', t('Booked')], ['collected', t('With us')], ['returned', t('Given back')]] : [['to buy', t('To buy')], ['ordered', t('Ordered')], ['collected', t('With us')]];
const statusText = (i) => stepsOf(i.data).find(([k]) => k === statusOf(i))?.[1] || t('Given back');
const inHand = (i) => statusOf(i) === 'collected';
const metal = (d) => { const p = plain(d.purity), m = d.metal && d.metal !== 'other' ? d.metal : ''; return fmt.label(!m || (p && p.toLowerCase().includes(m)) ? p : `${p} ${fmt.label(m).toLowerCase()}`.trim()); };

// The day to give a rented piece back is a normal task, so it also shows in the wedding list. It is found by its title.
const backTitle = (i) => t('Give back: {name}', { name: i.data.name }).slice(0, 160);
// Someone else in the family may have made it in another language: then its place in the list and the name of the piece tell.
const backTask = (i) => { const open = list('task').filter((x) => !x.data.done); return open.find((x) => [backTitle(i), `Give back: ${i.data.name}`.slice(0, 160)].includes(x.data.title)) || open.find((x) => x.data.area === 'jewellery' && x.data.off == null && x.data.title.includes(`: ${i.data.name}`)); };
const backDue = (i) => backTask(i)?.data.due || null;

const row = (i) => {
  const d = i.data, due = d.rented && inHand(i) && backDue(i);
  return html`<li>${ui.row({ title: d.name, sub: line(metal(d), d.weight > 0 && grams(d.weight), d.rented && t('rented'), inHand(i) && plain(d.keeper) && t('with {name}', { name: plain(d.keeper) }), due && t('give back by {date}', { date: fmt.date(due) })), lead: lead(i, spot('jewellery')), right: costText(i) || icon('next', 20), href: `/jewellery/${i.id}` })}</li>`;
};
// Order matters: each piece goes in the first part that fits, and only there.
const PARTS = [[t('Rented, to give back'), (i) => i.data.rented && inHand(i)], [t('To buy or book'), (i) => statusOf(i) === 'to buy'], [t('Ordered or booked'), (i) => statusOf(i) === 'ordered'], [t('With us'), inHand], [t('Given back'), () => true]];

function goldPanel(all) {
  const gold = all.filter((i) => i.data.metal === 'gold' && !i.data.rented && statusOf(i) !== 'returned');
  if (!gold.length) return false;
  const at = (s) => gold.filter((i) => statusOf(i) === s), have = weigh(at('collected')), sum = weigh(gold), noMark = at('collected').filter((i) => !plain(i.data.hallmark)).length, noWeight = gold.filter((i) => !(i.data.weight > 0)).length;
  return html`<section class="panel"><div class="flex">${ring(sum ? (have / sum) * 100 : 0, 84)}<div class="grow"><span class="sub">${t('Gold with us')}</span><b class="big">${grams(have)}</b><span class="sub">${sum ? t('of {weight} planned', { weight: grams(sum) }) : t('No weights written down yet')}</span></div></div>
    ${noWeight > 0 && sum > 0 && html`<p class="small">${tn('{n} gold piece has no weight yet.', '{n} gold pieces have no weight yet.', noWeight)}</p>`}
    ${noMark > 0 && html`<p class="small">${tn('{n} piece with us has no hallmark number. It is on the bill.', '{n} pieces with us have no hallmark number. It is on the bill.', noMark)}</p>`}</section>`;
}

function all() {
  const every = list('jewel'), mine = bySide(every), sum = canMoney() ? every.map(paidFor).reduce((t_, m) => ({ cost: t_.cost + m.cost, paid: t_.paid + m.paid }), { cost: 0, paid: 0 }) : null;
  const head = html`${ui.head({ title: t('Jewellery'), sub: every.length ? line(tn('{n} piece', '{n} pieces', every.length), t('{n} with us', { n: every.filter(inHand).length })) : t('Gold, silver, rented sets and more'), ...(every.length ? { action: { label: t('Add jewellery'), act: 'add' } } : {}) })}${strip('jewellery')}`;
  if (!every.length) return html`${head}<main>${ui.empty({ picture: 'jewellery', title: t('No jewellery yet'), text: t('Add each piece, so you always know where it is and who is keeping it.'), action: { label: t('Add jewellery'), act: 'add' } })}</main>`;
  let rest = mine;
  const parts = PARTS.map(([name, fits]) => { const items = rest.filter(fits); rest = rest.filter((i) => !fits(i)); return { name, items }; }).filter((p) => p.items.length);
  const kept = group(mine.filter(inHand), (i) => plain(i.data.keeper)).sort((a, b) => !a.name - !b.name || a.name.localeCompare(b.name));
  return html`${head}<main>${tabs([['all', t('All')], ['bride', t('Bride')], ['groom', t('Groom')]], S.side, 'side', t('Whose side'))}
    <div class="cols"><div>
      ${parts.map((p) => html`<section><div class="h2row"><h2>${p.name}</h2><span>${p.items.length}</span></div><ul class="list">${p.items.map(row)}</ul></section>`)}
      ${!mine.length && ui.empty({ picture: 'jewellery', title: t('Nothing on this side yet'), text: t('Pieces for both families show here too.'), action: { label: t('Add jewellery'), act: 'add' } })}
    </div><div>
      ${goldPanel(every)}
      ${sum?.cost > 0 && html`<section class="panel"><h2>${t('All jewellery')}</h2><b class="big">${fmt.inr(sum.cost)}</b>${ui.bar((sum.paid / sum.cost) * 100, sum.paid >= sum.cost ? 'leaf' : '')}<p class="small muted">${sum.cost > sum.paid ? t('{paid} paid, {left} still to pay', { paid: fmt.inr(sum.paid), left: fmt.inr(sum.cost - sum.paid) }) : t('{amount} paid', { amount: fmt.inr(sum.paid) })}</p></section>`}
      ${kept.length > 0 && html`<section><h2>${t('Who is keeping it')}</h2><ul class="list">${kept.map((k) => html`<li><details><summary style="padding:8px 0;min-height:64px;color:inherit;gap:12px">${avatar(k.name, 44)}<span class="row-main"><span class="row-title">${k.name || t('Not written down')}</span><span class="row-sub">${tn('{n} piece', '{n} pieces', k.items.length)}</span></span></summary><ul class="list" style="box-shadow:none">${k.items.map(row)}</ul></details></li>`)}</ul></section>`}
    </div></div></main>`;
}

function one(id) {
  const i = get(id);
  if (i?.kind !== 'jewel') return gone(id, t('Jewellery'), '/jewellery');
  saw(id);
  const d = i.data, c = ceremonyOf(i), back = d.rented && statusOf(i) !== 'returned', due = back && backDue(i), late = due && due < fmt.today(), steps = stepsOf(d);
  return html`${ui.head({ title: d.name, sub: line(metal(d), d.weight > 0 && grams(d.weight), d.rented && t('rented')), back: '/jewellery', action: { icon: 'edit', label: t('Change details'), act: 'edit', id } })}<main><div class="cols"><div>
    ${photosOf(id).length > 0 && bigPicture(i)}
    <section><h2>${t('Where is it now?')}</h2>${tabs(steps, statusOf(i), 'status')}</section>
    ${back && html`<section class="panel "><span class="sub">${t('Give it back')}</span><b class="big">${due ? fmt.date(due) : t('No date yet')}</b>${late ? html`<p class="t-accent strong">${t('This date has passed.')}</p>` : !due && c?.data.date && html`<p>${t('It is for {ceremony} on {date}.', { ceremony: ceremonyName(c), date: fmt.date(c.data.date) })}</p>`}<div class="actions"><button class="btn small" type="button" data-act="back" data-id="${id}">${due ? t('Change the date') : t('Set a date')}</button></div></section>`}
    ${inHand(i) && html`<section class="panel"><div class="flex">${avatar(plain(d.keeper), 48)}<div class="grow"><span class="sub">${t('Kept by')}</span><b>${plain(d.keeper) || t('Not written down')}</b></div><button class="btn small ghost" type="button" data-act="keeper" data-id="${id}">${plain(d.keeper) ? t('Change') : t('Add')}</button></div></section>`}
    ${moneyPanel(i)}
  </div><div>
    ${S.photos && html`<section><h2>${t('Photos')}</h2><p class="muted">${t('The piece, the bill and the hallmark.')}</p>${photoStrip(id, { add: true })}</section>`}
    ${detailsOf(i)}${!d.rented && d.metal === 'gold' && !plain(d.hallmark) && html`<p class="small muted">${t('The hallmark number (HUID) has six letters and numbers. It is on the piece and on the bill.')}</p>`}
    ${notesPanel(i)}
  </div></div></main>`;
}

const keeper = (i) => quick({ title: t('Who is keeping it?'), kind: 'jewel', keys: ['keeper'], values: i.data, onSave: (d) => save(i.id, d) });
export default {
  title: (p) => (p?.id && get(p.id)?.data.name) || t('Jewellery'),
  render: ({ id }) => id ? one(id) : all(),
  actions: {
    ...moneyActions,
    add() { form('jewel', { title: t('Add jewellery') }); },
    edit(el) { const item = get(el.dataset.id); if (item) form('jewel', { item }); },
    side(el) { S.side = el.dataset.id; refresh(); },
    keeper(el) { keeper(get(el.dataset.id)); },
    back(el) {
      const i = get(el.dataset.id), t_ = backTask(i);
      quick({ title: t('Give it back by'), kind: 'task', keys: ['due'], values: { title: backTitle(i), due: t_?.data.due || null }, text: t('This also goes on the wedding list, so nobody forgets.'), onSave: (d) => t_ ? save(t_.id, d) : add('task', { title: backTitle(i), area: 'jewellery', side: i.data.side || 'both', ceremony: i.data.ceremony || null, ...d }) });
    },
    async status(el) {
      const i = get(location.pathname.split('/').pop()), to = el.dataset.id, from = statusOf(i), twins = list('jewel').filter((x) => x.data.name === i.data.name).length > 1;
      if (to === from) return;
      const t_ = to === 'returned' && !twins && backTask(i), move = (status, done) => saveMany([{ id: i.id, data: { status } }, ...(t_ ? [{ id: t_.id, data: { done } }] : [])]);
      if (to === 'returned' || (to === 'collected' && !i.data.rented)) celebrate(el);
      if (!await move(to, true)) return;
      if (to === 'collected' && !plain(i.data.keeper)) return keeper(get(i.id));
      toast(t('{name}: {status}', { name: i.data.name, status: stepsOf(i.data).find(([k]) => k === to)[1].toLowerCase() }), { undo: () => move(from, false) });
    },
  },
};
