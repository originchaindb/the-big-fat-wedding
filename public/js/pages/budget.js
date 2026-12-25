// Budget: every figure is a sum over the same lines, one for each thing with a cost, so a figure and the list behind it always agree.
// The rule for what counts is the one in money() in core.js.
import { dateText, parts, t, tn, word } from '../i18n.js';
import { COSTS, GROUPS, S, api, canEdit, closeSheet, fields, fmt, form, get, headcount, html, icon, isQuote, list, officiant, openAdd, paidFor, sheet, showErrors, spot, toast, ui } from '../core.js';
import { dueText, isLate, mayPay, moneyPanel, pageOf, payActions, unpaid } from './payments.js';
import { quoteJobs } from './quotes.js';
import { jobArt } from './vendors.js';

const FROM = { item: t('Shopping'), outfit: t('Dress'), jewel: t('Jewellery'), vendor: t('Vendor'), booking: t('Officiant'), expense: t('Other cost'), payment: t('Payment') };
const PAYER = { bride: t('Bride\'s family'), groom: t('Groom\'s family'), both: t('Shared by both') }, TINT = { bride: 'accent', groom: 'field', both: 'ok-text' };
const num = (n) => Number(n) || 0, sum = (ls, k = 'cost') => ls.reduce((t_, l) => t_ + l[k], 0);
const capital = (v) => (v ? v[0].toUpperCase() + v.slice(1) : '');   // the groups stay in English here and are shown with t()
const groupOf = (i) => { const raw = { jewel: 'Jewellery', outfit: 'Clothes', booking: 'Priest or officiant' }[i.kind] || capital((i.data.category || '').trim()) || 'Other'; return GROUPS[raw.toLowerCase()] || raw; };
const waiting = (i, paid) => !paid && (isQuote(i.kind, i.data) || (i.kind === 'booking' && (i.data.status || 'looking') === 'looking'));
function every() {
  const ids = new Set(), out = COSTS.flatMap(list).map((i) => { ids.add(i.id); const { cost, paid, due } = paidFor(i); return { id: i.id, item: i, kind: i.kind, name: i.data.name, cost, paid, left: due, cat: groupOf(i), payer: PAYER[i.data.side] ? i.data.side : 'both', quote: waiting(i, paid) }; });
  for (const p of list('payment')) if (!ids.has(p.data.for)) { const a = num(p.data.amount), paid = p.data.state === 'paid' ? a : 0; out.push({ id: p.id, item: p, kind: 'payment', name: p.data.label, cost: a, paid, left: a - paid, cat: 'Other', payer: 'both', quote: false }); }
  return out.filter((l) => l.cost > 0);
}
// Prices of people you have not booked. Those that wait on the quotes page are counted there, not here.
const loose = (all) => { const there = new Set(quoteJobs().flatMap((j) => j.all.map((q) => q.data.vendor))); return all.filter((l) => l.quote && !there.has(l.id)); };
const lines = () => every().filter((l) => !l.quote);
function cats(ls) { const m = new Map(); for (const l of ls) { const k = l.cat.toLowerCase(), c = m.get(k) || { k, name: l.cat, ls: [] }; c.ls.push(l); m.set(k, c); } return [...m.values()].sort((a, b) => sum(b.ls) - sum(a.ls)); }
// The same name and price under two headings is most likely one cost typed twice.
function twice(ls) { const m = new Map(); for (const l of ls) { const k = `${l.name.trim().toLowerCase()}|${l.cost}`; m.set(k, [...(m.get(k) || []), l]); } return [...m.values()].filter((g) => new Set(g.map((l) => l.kind)).size > 1).flat(); }
const noPrice = () => COSTS.flatMap(list).filter((i) => !paidFor(i).cost && ['booked', 'ordered', 'fitting', 'ready', 'collected'].includes(i.data.status));

function lineRow(l, k) {
  const to = l.kind === 'payment' ? `/payment/${l.id}` : pageOf(l.item), can = to || canEdit();
  return ui.row({ title: l.name, sub: [FROM[l.kind], PAYER[l.payer], k !== 'left' && (l.left ? t('{amount} left', { amount: fmt.inr(l.left) }) : t('all paid'))].filter(Boolean).join(', '), right: html`<b>${fmt.inr(l[k])}</b>`, ...(to ? { href: to } : can ? { act: 'thing', id: l.id } : {}) });
}
function open(title, ls, { k = 'cost', note } = {}) {
  ls = ls.filter((l) => l[k] > 0).sort((a, b) => b[k] - a[k]);
  sheet({ title, body: html`${note && html`<p class="muted">${note}</p>`}${ls.length ? html`<p class="between"><span>${tn('{n} cost', '{n} costs', ls.length)}</span><span class="num">${fmt.inr(sum(ls, k))}</span></p><ul class="list">${ls.map((l) => html`<li>${lineRow(l, k)}</li>`)}</ul>` : html`<p class="muted">${t('Nothing here yet.')}</p>`}` });
}
const key = (tone, n, text, id) => html`<button type="button" data-act="figure" data-id="${id}" style="flex:1 1 5.5em;white-space:nowrap;border:0;background:none;color:inherit;text-align:left;padding:8px 0;min-height:48px"><span class="flex small" style="gap:8px"><i style="width:12px;height:12px;border-radius:50%;flex:none;background:${tone}"></i>${text}</span><b class="num" style="display:block;font-size:var(--f20)">${fmt.lakh(n)}</b></button>`;
const monthOf = (d) => dateText(new Date(+d.slice(0, 4), d.slice(5, 7) - 1, 1), { month: 'long' });

function picture(plan, used, paid) {
  const over = Math.max(0, used - plan), free = Math.max(0, plan - used), whole = Math.max(plan, used) || 1, seg = (n, bg) => n > 0 && html`<span style="flex:${n / whole} 1 0;background:${bg}"></span>`;
  return html`<section class="panel"><div class="between" style="align-items:flex-start;flex-wrap:wrap"><p>${plan ? html`<b class="num" style="font-size:var(--f36);line-height:1.1">${fmt.lakh(over || free)}</b><span style="display:block;margin-top:4px">${over ? t('over your budget') : t('left of {amount}', { amount: fmt.lakh(plan) })}</span>` : html`<b class="num" style="font-size:var(--f36);line-height:1.1">${fmt.lakh(used)}</b><span style="display:block;margin-top:4px">${t('planned so far')}</span>`}</p>${mayPay() && html`<button class="btn small ghost" type="button" data-act="plan">${plan ? t('Change') : t('Set budget')}</button>`}</div>
    <div class="split" role="img" style="margin-top:20px" aria-label="${t(!plan ? word('{paid} paid, {left} still to pay') : over ? word('{paid} paid, {left} still to pay, {rest} over') : word('{paid} paid, {left} still to pay, {rest} not used'), { paid: fmt.inr(paid), left: fmt.inr(used - paid), rest: fmt.inr(over || free) })}">${seg(paid, 'var(--accent)')}${seg(used - paid, 'var(--field)')}</div>
    <div class="flex" style="align-items:flex-start;flex-wrap:wrap;gap:4px 12px">${key('var(--accent)', paid, t('Paid'), 'paid')}${key('var(--field)', used - paid, t('Still to pay'), 'left')}${plan > 0 && !over && html`<div style="flex:1 1 5.5em;white-space:nowrap;padding:8px 0"><span class="flex small" style="gap:8px"><i style="width:12px;height:12px;border-radius:50%;flex:none;background:var(--line)"></i>${t('Not used')}</span><b class="num" style="display:block;font-size:var(--f20)">${fmt.lakh(free)}</b></div>`}</div></section>`;
}

export default {
  title: t('Budget'),
  render() {
    const all = every(), ls = all.filter((l) => !l.quote), plan = canEdit() ? num(S.wedding?.budget) : 0, used = sum(ls), paid = sum(ls, 'paid'), quotes = loose(all), open = quoteJobs().filter((j) => !j.chosen.length), same = twice(ls), bare = noPrice(), groups = cats(ls), most = groups[0] ? sum(groups[0].ls) : 1;
    const head = ui.head({ title: t('Budget'), sub: ls.length ? tn('{amount} for {n} thing', '{amount} for {n} things', ls.length, { amount: fmt.lakh(used) }) : t('Where the money goes'), ...(mayPay() && ls.length ? { action: { label: t('Add a cost'), act: 'add' } } : {}) });
    const tip = (art, title, text, act) => html`<button class="pick" type="button" data-act="${act}">${art}<span class="grow"><b>${title}</b>${text}</span>${icon('next')}</button>`;
    const tips = [open.length > 0 && html`<a class="pick" href="/quotes">${spot('quotes')}<span class="grow"><b>${tn('{n} choice to make', '{n} choices to make', open.length)}</b>${tn('Compare {n} quote. None of them is counted yet', 'Compare {n} quotes. None of them is counted yet', open.reduce((n, j) => n + j.all.length, 0))}</span>${icon('next')}</a>`, quotes.length > 0 && tip(spot('vendors'), tn('{n} price not counted yet', '{n} prices not counted yet', quotes.length), t('{amount}, from people you have not booked', { amount: fmt.lakh(sum(quotes)) }), 'quotes'), bare.length > 0 && tip(spot('payments'), tn('{n} thing without a price', '{n} things without a price', bare.length), t('Booked or ordered, but the cost is missing'), 'bare'), same.length > 0 && tip(spot('help'), t('Added twice?'), t('Some costs have the same name and price'), 'same')].filter(Boolean);
    if (!ls.length) return html`${head}<main>${plan > 0 && picture(plan, 0, 0)}${ui.empty({ picture: 'budget', title: t('No costs yet'), text: t('Prices you add to vendors, dresses, jewellery and shopping come here by themselves.'), action: mayPay() && { label: t('Add a cost'), act: 'add' } })}${!plan && mayPay() && html`<button class="pick" type="button" data-act="plan">${spot('payments')}<span class="grow"><b>${t('Set your budget')}</b>${t('Write what you plan to spend, and see what is left.')}</span>${icon('next')}</button>`}${tips}</main>`;
    const due = unpaid().filter((e) => e.data.date && !(e.item && ['vendor', 'booking'].includes(e.item.kind) && waiting(e.item, paidFor(e.item).paid))), months = new Map();
    for (const e of due) { const k = isLate(e.data.date) ? t('Late') : monthOf(e.data.date); months.set(k, (months.get(k) || 0) + num(e.data.amount)); }
    const dated = [...months.values()].reduce((a, b) => a + b, 0), undated = Math.max(0, used - paid - dated), rows = [...months, ...(undated > 0 ? [[t('No date yet'), undated]] : [])], top = Math.max(...rows.map((r) => r[1]), 1);
    const payers = Object.keys(PAYER).map((p) => ({ p, ls: ls.filter((l) => l.payer === p) })).filter((x) => x.ls.length), guests = list('guest').length ? headcount().cookFor : 0;
    return html`${head}<main>${!canEdit() && html`<p class="notice">${t('You see vendors, {officiant} and other costs here. Only the planners see dresses, jewellery and shopping, so the full total can be higher.', { officiant: t(officiant()).toLowerCase() })}</p>`}<div class="cols"><div>${picture(plan, used, paid)}
      ${plan > 0 && used > plan && html`<p class="notice bad" role="status">${t('Your costs are {more} more than the {plan} you planned. Look at the biggest ones below first.', { more: fmt.inr(used - plan), plan: fmt.inr(plan) })}</p>`}
      <section><div class="h2row"><h2>${t('Where the money goes')}</h2><span class="flex small" style="gap:6px"><i style="width:12px;height:12px;border-radius:50%;background:var(--accent)"></i>${t('Paid')}<i style="width:12px;height:12px;border-radius:50%;background:var(--field);margin-left:6px"></i>${t('Left')}</span></div><ul class="list">${groups.map((c) => { const t_ = sum(c.ls), done = sum(c.ls, 'paid'), art = { Clothes: 'Clothes', 'Venue and decor': 'Venue' }[c.name] || c.name; return html`<li><button class="row" type="button" data-act="cat" data-id="${c.k}">${jobArt(art)}<span class="row-main"><span class="between" style="flex-wrap:wrap;gap:0 12px"><span class="row-title">${t(c.name)}</span><b class="num">${fmt.inr(t_)}</b></span><span class="split" aria-hidden="true" style="height:10px;margin:6px 0 4px;background:none">${done > 0 && html`<span style="flex:none;background:var(--accent);width:${done / most * 100}%;border-radius:var(--pill)"></span>`}<span style="flex:none;background:var(--field);width:calc(${(t_ - done) / most * 100}% - 2px);border-radius:var(--pill)"></span></span><span class="row-sub">${!done ? t('Nothing paid yet') : t_ - done ? t('{paid} paid, {left} left', { paid: fmt.inr(done), left: fmt.inr(t_ - done) }) : t('All paid')}</span></span></button></li>`; })}</ul></section></div>
      <div>${rows.length > 0 && html`<section><div class="h2row"><h2>${t('When you will need it')}</h2><a href="/payments">${t('Payments')}</a></div><div class="panel stack">${rows.map(([k, n]) => html`<div><p class="between"><span style="${k === t('Late') ? 'color:var(--bad)' : ''}">${k}</span><b class="num">${fmt.inr(n)}</b></p><div aria-hidden="true" style="margin-top:4px"><div class="bar"><i style="width:${n / top * 100}%;background:var(--field)"></i></div></div></div>`)}</div></section>`}
      ${due.length > 0 && html`<section><h2>${t('Next to pay')}</h2><ul class="list">${due.slice(0, 3).map((e) => html`<li>${ui.row({ title: e.item?.data.name || e.data.label, sub: dueText(e.data.date), right: html`<b>${fmt.inr(e.data.amount)}</b>`, ...(e.old ? { act: 'payDone', id: e.id } : { href: `/payment/${e.id}` }) })}</li>`)}</ul></section>`}
      <section><h2>${t('Who is paying')}</h2>${payers.length > 1 && html`<div class="split" aria-hidden="true">${payers.map(({ p, ls: x }) => html`<span style="flex:${sum(x) / used} 1 0;background:var(--${TINT[p]})"></span>`)}</div>`}<ul class="list">${payers.map(({ p, ls: x }) => html`<li>${ui.row({ title: PAYER[p], sub: sum(x, 'paid') ? t('{paid} paid, {left} left', { paid: fmt.inr(sum(x, 'paid')), left: fmt.inr(sum(x, 'left')) }) : t('Nothing paid, {left} left', { left: fmt.inr(sum(x, 'left')) }), right: html`<b>${fmt.inr(sum(x))}</b>`, lead: html`<i aria-hidden="true" style="width:14px;height:14px;flex:none;border-radius:50%;background:var(--${TINT[p]})"></i>`, act: 'payer', id: p })}</li>`)}</ul></section>
      ${guests > 0 && html`<div class="flex">${spot('guests')}<p class="grow">${parts(guests === 1 ? word('About {amount} for each of {n} guest') : word('About {amount} for each of {n} guests'), { amount: html`<b>${fmt.inr(used / guests)}</b>`, n: guests })}</p></div>`}
      ${tips.length > 0 && html`<section><h2>${t('Please check')}</h2>${tips}</section>`}</div></div></main>`;
  },
  actions: {
    ...payActions,
    figure: (el) => el.dataset.id === 'paid' ? open(t('Paid so far'), lines(), { k: 'paid' }) : open(t('Still to pay'), lines(), { k: 'left' }),
    cat: (el) => { const c = cats(lines()).find((x) => x.k === el.dataset.id); if (c) open(t(c.name), c.ls); },
    payer: (el) => open(PAYER[el.dataset.id], lines().filter((l) => l.payer === el.dataset.id)),
    quotes: () => open(t('Not booked yet'), loose(every()), { note: t('These count in your budget when you mark them as booked.') }),
    same: () => open(t('Added twice?'), twice(lines()), { note: t('If one is a repeat, open it and delete it.') }),
    bare: () => sheet({ title: t('Without a price'), body: html`<p class="muted">${t('Tap one to add what it costs.')}</p><ul class="list">${noPrice().map((i) => html`<li>${ui.row({ title: i.data.name, sub: `${FROM[i.kind]}, ${fmt.label(i.data.status).toLowerCase()}`, right: mayPay() && t('Add price'), act: mayPay() && 'payCost', id: i.id })}</li>`)}</ul>` }),
    // Shopping, jewellery and other costs open here, with their payments.
    thing(el) {
      const item = get(el.dataset.id); if (!item) return;
      closeSheet();
      sheet({ title: item.data.name, body: moneyPanel(item), foot: canEdit() && html`<button class="btn ghost" type="button" data-act="edit" data-id="${item.id}">${icon('edit', 20)}${t('Change details')}</button>` });
    },
    edit(el) { const item = get(el.dataset.id); closeSheet(); if (item) form(item.kind, { item }); },
    add() {
      const kinds = [['vendor', 'vendors', t('A vendor'), t('Venue, food, photos, makeup')], ['outfit', 'dress', t('A dress'), t('Saree, lehenga, sherwani, suit')], ['item', 'shopping', t('Something to buy'), t('Puja items, gifts, decor')], ['jewel', 'jewellery', t('Jewellery'), t('Bought or rented')], ['expense', 'budget', t('Something else'), t('Travel, fees, tips')]];
      sheet({ title: t('What is the cost for?'), body: html`<p class="muted">${t('Add each cost in one place only. It shows here by itself.')}</p><div class="stack">${kinds.map(([k, pic, t_, s]) => html`<button class="pick" type="button" data-act="addKind" data-id="${k}">${spot(pic)}<span><b>${t_}</b>${s}</span></button>`)}</div>` });
    },
    addKind(el) { const k = el.dataset.id; closeSheet(); if (['vendor', 'outfit', 'item'].includes(k)) openAdd(k); else form(k, k === 'expense' ? { fields: ['name', 'category', 'side', 'cost', 'notes'] } : {}); },
    plan() {
      const now = num(S.wedding?.budget);
      if (!mayPay()) return;
      sheet({ title: t('Your budget'), body: html`<form novalidate id="plan-money">${ui.field({ type: 'money', name: 'budget', label: t('How much do you plan to spend?'), value: now || '' })}<div class="quick">${[1000000, 2500000, 5000000].map((n) => html`<button type="button" data-set="${n}">${fmt.lakh(n)}</button>`)}</div></form>`, foot: html`<button class="btn" type="submit" form="plan-money">${t('Save')}</button>`,
        onReady(root, close) {
          const f = root.querySelector('form'), input = f.elements.budget, btn = root.querySelector('.sheet-foot .btn'), read = () => Number(input.value.replace(/[₹,\s]/g, ''));
          fields.wire(f);
          root.addEventListener('click', (e) => { const b = e.target.closest('[data-set]'); if (b) { input.value = b.dataset.set; input.dispatchEvent(new Event('input', { bubbles: true })); } });
          f.addEventListener('submit', async (e) => {
            e.preventDefault(); e.stopPropagation();
            const budget = read();
            if (!input.value.trim() || !(budget >= 0 && budget <= 1e10)) return showErrors(f, { budget: t('Please write numbers only, like 2500000.') });
            btn.disabled = true;
            try { await api('PATCH', `/weddings/${S.wid}`, { budget }); close(); toast(t('Budget saved'), { undo: () => api('PATCH', `/weddings/${S.wid}`, { budget: now }).catch(() => toast(t('That was not changed back. Please try again.'))) }); } catch (err) { btn.disabled = false; showErrors(f, { budget: err.fields?.budget || err.message }); }
          });
          input.focus();
        } });
    },
  },
};
