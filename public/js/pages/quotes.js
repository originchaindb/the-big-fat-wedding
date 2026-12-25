// Prices from vendors for one job, side by side. /quotes shows every job, /quotes/<job> compares its prices.
// A quote is never a cost by itself. Choosing one books the vendor and writes the price on the vendor, and the budget counts only that, once.
import { parts, t, tn, word } from '../i18n.js';
import { S, add, canMoney, canWrite, closeSheet, confirmSheet, fields, fmt, form, get, go, headcount, html, icon, list, paidFor, photoStrip, photosOf, remove, saveMany, sheet, showErrors, telHref, toast, ui } from '../core.js';
import { KINDS } from '../schema.js';
import { planSheet, shiftDate } from './payments.js';
import { andText } from './shop.js';
import { JOBS, jobArt } from './vendors.js';

const num = (n) => Number(n) || 0, sum = (rows, f) => rows.reduce((t_, r) => t_ + f(r), 0), may = () => canWrite('quote') && canMoney();
const UNIT = {
  'one plate': { rate: word('{amount} a plate'), many: t('How many plates'), first: t('First write how many plates.'), times: (n) => tn('for {n} plate', 'for {n} plates', n) },
  'one day': { rate: word('{amount} a day'), many: t('How many days'), first: t('First write how many days.'), times: (n) => tn('for {n} day', 'for {n} days', n) },
  'one event': { rate: word('{amount} an event'), many: t('How many events'), first: t('First write how many events.'), times: (n) => tn('for {n} event', 'for {n} events', n) },
};
export const perText = (per, amount) => (UNIT[per] ? t(UNIT[per].rate, { amount: fmt.inr(amount) }) : fmt.inr(amount));   // "₹900 a plate"
const booked = (v) => !!v && (v.data.status || 'looking') !== 'looking';
const vendorOf = (q) => { const v = get(q.data.vendor); return v?.kind === 'vendor' ? v : null; };
export const quoteName = (q) => vendorOf(q)?.data.name || t('Vendor not written');

// ---------- what a price comes to ----------
// Plates without a number use the head count of the guest list. 0 means that we cannot say yet.
const countOf = (q) => { const { per, count } = q.data; return !UNIT[per] ? 1 : num(count) || (per === 'one plate' ? headcount().cookFor : 1); };
export const totalOf = (q) => Math.round(num(q.data.amount) * countOf(q));
export const isChosen = (q) => q.plain ? booked(vendorOf(q)) : !!q.data.chosen && (booked(vendorOf(q)) || paidFor(vendorOf(q) || { data: {} }).paid > 0);
const chosenOf = (v) => list('quote').filter((q) => q.data.vendor === v.id && isChosen(q));

// Every price for a job. A price written only on the vendor joins in (plain: true), so nothing is typed twice.
export function pricesFor(job) {
  const own = list('quote').filter((q) => (q.data.job || 'Other') === job);
  const plain = list('vendor').filter((v) => (v.data.category || 'Other') === job && !own.some((q) => q.data.vendor === v.id)).map((v) => ({ id: `v-${v.id}`, plain: true, data: { vendor: v.id, job, amount: num(v.data.cost) - sum(chosenOf(v), totalOf), per: 'everything', includes: v.data.includes, notes: v.data.notes } })).filter((q) => q.data.amount > 0);
  return [...own, ...plain].sort((a, b) => (totalOf(a) || 1e12) - (totalOf(b) || 1e12));
}
// Jobs with something to compare or to decide.
export const quoteJobs = () => canMoney() ? JOBS.map((job) => ({ job, all: pricesFor(job) })).filter(({ all }) => all.some((q) => !q.plain) || (all.length > 1 && !all.some(isChosen))).map((x) => ({ ...x, chosen: x.all.filter(isChosen) })) : [];
export const quotesHref = (job) => `/quotes/${encodeURIComponent(job)}`;
// "Compare 3 prices", for other pages.
export function comparePick({ job, all, chosen }) {
  const totals = all.map(totalOf).filter(Boolean);
  return html`<a class="pick" href="${quotesHref(job)}">${jobArt(job)}<span class="grow"><b>${t(job)}</b>${chosen.length ? t('{names} chosen, {amount}', { names: andText(chosen.map(quoteName)), amount: fmt.inr(sum(chosen, totalOf)) }) : totals.length ? tn('{n} price, from {amount}', '{n} prices, from {amount}', all.length, { amount: fmt.inr(Math.min(...totals)) }) : tn('{n} price', '{n} prices', all.length)}</span>${chosen.length ? ui.chip(t('Chosen'), 'leaf') : ''}${icon('next', 20)}</a>`;
}

// ---------- adding a price ----------
export function addQuote({ vendor, job, amount, includes, done } = {}) {
  if (!may()) return;
  const all = list('vendor').sort((a, b) => a.data.name.localeCompare(b.data.name)), does = (v) => job && (v.data.category === job || v.data.also?.includes(job)), row = (v) => [v.id, v.data.name, t(v.data.category || '')];
  const who = vendor || (all.some(does) ? '' : 'new'), first = all.filter(does), start = { job, amount, includes, per: job === 'Catering' ? 'one plate' : 'everything' };
  if (amount) start.per = 'everything';
  let busy = false, saved = false, before = '';
  const s = sheet({ title: t('New quote'), page: true,
    body: html`<form novalidate id="quote-new" class="form-body"><section class="form-group"><h3>${t('Who gave this price')}</h3>
        ${ui.field({ type: 'pick', name: 'vendor', label: t('Vendor'), value: who, blank: t('Choose'), groups: [['', [['new', t('Someone new'), t('Write their name')]]], ...(first.length ? [[t(job), first.map(row)]] : []), [t('Your vendors'), all.filter((v) => !first.includes(v)).map(row)]].filter((g) => g[1].length) })}
        <div data-new hidden style="margin-top:18px">${ui.field({ name: 'newName', label: t('Business name'), max: 160 })}${ui.field({ type: 'phone', name: 'newPhone', label: t('Phone'), optional: true })}</div>
        ${fields.html('quote', ['job'], start)}</section>
      <section class="form-group"><h3>${t('Price')}</h3>${ui.field({ type: 'choice', name: 'per', label: t('The price is for'), value: start.per, options: [['everything', t('Everything')], ['one plate', t('Plate')], ['one day', t('Day')], ['one event', t('Event')]] })}${fields.html('quote', ['amount', 'count'], start)}<p class="notice" data-total role="status" hidden style="margin-top:12px"></p>${fields.html('quote', ['advance'], start)}</section>
      <section class="form-group"><h3>${t('What you get')}</h3>${fields.html('quote', ['includes', 'extras'], start)}</section>
      <section class="form-group"><h3>${t('Our view')}</h3>${fields.html('quote', ['rating', 'notes'], start)}</section></form>`,
    foot: html`<button class="btn" type="submit" form="quote-new">${t('Save quote')}</button>`,
    guard: async () => saved || (!busy && (snap() === before || confirmSheet({ title: t('Leave without saving?'), body: t('What you typed will be lost.'), yes: t('Leave'), no: t('Keep typing') }))) });
  const f = s.root.querySelector('form'), snap = () => JSON.stringify([...new FormData(f)]), val = (k) => fields.value(f, k), btn = s.root.querySelector('.sheet-foot .btn');
  const hint = (k, text) => { const h = f.querySelector(`#f-${k}-h`); if (h) h.textContent = text; };
  const show = () => {
    const per = val('per'), unit = UNIT[per], box = f.elements.count.closest('.field'), guests = headcount().cookFor, total = totalOf({ data: { per, amount: val('amount'), count: val('count') } }), say = f.querySelector('[data-total]');
    f.querySelector('[data-new]').hidden = val('vendor') !== 'new';
    box.hidden = !unit; if (unit) { box.querySelector('label').firstChild.textContent = `${unit.many} `; hint('count', per === 'one plate' && guests ? t('Leave it empty to use your guest list, {n} now.', { n: guests }) : ''); }
    say.hidden = !unit || !(total > 0); say.textContent = t('This comes to {amount} in all.', { amount: fmt.inr(total) });
  };
  fields.wire(f); hint('includes', t('One thing on each line. We then show who gives what.')); hint('rating', t('From 1 to 5. Leave it empty if you are not sure yet.')); show(); before = snap();
  f.addEventListener('input', show); f.addEventListener('change', show); f.addEventListener('click', () => setTimeout(show));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const keys = ['job', 'per', 'amount', 'count', 'advance', 'includes', 'extras', 'rating', 'notes'], data = fields.read(f, 'quote', keys), isNew = val('vendor') === 'new', name = String(val('newName') || '').trim(), phone = val('newPhone');
    if (!UNIT[data.per]) data.count = null;
    const errors = fields.check('quote', data);
    if (!errors.amount && !(num(data.amount) > 0)) errors.amount = t('Please write the price in numbers');
    if (!val('vendor')) errors.vendor = t('Please choose who gave this price');
    if (isNew && !name) errors.newName = t('Please write their name');
    if (isNew && phone && fields.check('vendor', { name: 'x', phone }).phone) errors.newPhone = fields.check('vendor', { name: 'x', phone }).phone;
    if (Object.keys(errors).length) return showErrors(f, errors);
    busy = true; btn.disabled = true; btn.textContent = t('Saving');
    // The new vendor is chosen in the form as soon as it is saved, so trying again cannot make it twice.
    let v = isNew ? await add('vendor', { name, phone, category: data.job, status: 'looking' }) : get(val('vendor'));
    if (isNew && v) { const sel = f.elements.vendor, o = new Option(v.data.name, v.id, true, true); sel.append(o); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    const made = v && await add('quote', { ...data, vendor: v.id });
    busy = false; btn.disabled = false; btn.textContent = t('Save quote');
    if (!made) return;
    saved = true; s.close(); done?.(made);
    toast(t('Quote from {name} saved', { name: v.data.name }));
    if (!done) go(quotesHref(made.data.job));
  });
}
const COMPARED = ['per', 'amount', 'count', 'advance', 'includes', 'extras', 'rating', 'notes'];
export function editQuote(id) {
  const q = get(id); if (q?.kind !== 'quote') return;
  const was = totalOf(q), v = vendorOf(q), on = isChosen(q), match = on && num(v.data.cost) === sum(chosenOf(v), totalOf);
  form('quote', { item: q, page: true, ...(on ? { fields: COMPARED, title: t('Edit quote, {name}', { name: quoteName(q) }) } : {}), onSaved: async (now) => {
    const total = totalOf(now);
    if (!on || total === was || !total) return toast(t('Quote saved'));
    if (match) { if (await saveMany([{ id: v.id, data: { cost: num(v.data.cost) - was + total } }])) toast(t('Saved. Your budget now counts {amount}.', { amount: fmt.inr(total) })); } else toast(t('Saved. Your budget still counts {amount}, the price on their page.', { amount: fmt.inr(v.data.cost) }));
  } });
}

// ---------- choosing ----------
// Collects changes together with the old values, so that everything is saved at once and can be undone at once.
function changes() {
  const now = new Map(), old = new Map(), dues = [];
  return { set(item, data) { const cur = item.data; now.set(item.id, { ...now.get(item.id), ...data }); old.set(item.id, { ...Object.fromEntries(Object.keys(data).map((k) => [k, cur[k] ?? null])), ...old.get(item.id) }); }, 
    drop: (v) => dues.push(...paidFor(v).list.filter((p) => p.data.state !== 'paid')),   // payments planned for someone who is not booked any more
    save: async () => await saveMany([...now].map(([id, data]) => ({ id, data }))) && (!dues.length || await remove(dues.map((p) => p.id))),
    undo: async () => { if (await saveMany([...old].map(([id, data]) => ({ id, data }))) && dues.length) await add('payment', dues.map((p) => ({ ...p.data }))); } };
}
// Takes one chosen price back. Answers with the name of a vendor who stays booked because money was already paid.
function release(q, c) {
  const v = vendorOf(q); if (!q.plain) c.set(q, { chosen: false });
  if (!v) return null;
  const others = chosenOf(v).filter((x) => x.id !== q.id), rest = num(v.data.cost) - totalOf(q);
  if (others.length || (rest > 0 && !q.plain && (v.data.category || 'Other') !== q.data.job)) { c.set(v, { cost: rest > 0 ? rest : sum(others, totalOf) }); return null; }   // they still do other work
  if (paidFor(v).paid > 0) return v.data.name;
  c.set(v, { status: 'looking' }); c.drop(v); return null;
}
const ask = (title, text, field, yes) => new Promise((done) => {
  let out = null;
  const s = sheet({ title, body: html`<form novalidate id="ask">${text.map((t_) => html`<p style="margin-bottom:12px">${t_}</p>`)}<div class="stack" style="gap:10px">${field.map(([v, b, small], i) => html`<label class="pick"><input type="radio" name="a" value="${v}" ${i === 0 && 'checked'}><span class="grow"><b>${b}</b>${small}</span></label>`)}</div></form>`, foot: html`<button class="btn ghost" type="button" data-close>${t('Go back')}</button><button class="btn" type="submit" form="ask">${yes}</button>` });
  s.root.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); out = new FormData(e.target).get('a'); s.close(); });
  s.root.addEventListener('close', () => done(out));
});
async function choose(q) {
  const v = vendorOf(q), job = q.data.job || 'Other', total = totalOf(q), name = quoteName(q);
  if (!v) { toast(t('First choose who gave this price.')); return editQuote(q.id); }
  if (!total) { toast((UNIT[q.data.per] || UNIT['one plate']).first); return editQuote(q.id); }
  const rivals = pricesFor(job).filter((x) => x.id !== q.id && isChosen(x)), mine = rivals.filter((x) => x.data.vendor === v.id), theirs = rivals.filter((x) => x.data.vendor !== v.id), c = changes();
  let both = false;
  if (theirs.length) {
    const who = { names: andText(theirs.map(quoteName)), job: t(job).toLowerCase(), amount: fmt.inr(sum(theirs, totalOf)) }, a = await ask(t('Book {name}?', { name }), [theirs.length > 1 ? t('{names} are booked for {job} now, at {amount}.', who) : t('{names} is booked for {job} now, at {amount}.', who)], [['one', t('{name} instead', { name }), t('Only this price counts in your budget.')], ['both', t('Keep both'), t('Both will do this work, and both count in your budget.')]], t('Book them'));
    if (!a) return; both = a === 'both';
  }
  // Does this price replace what is on their page, or come on top of it?
  let cost = total;
  if (booked(v) && num(v.data.cost)) {
    const base = num(v.data.cost) - sum(mine, totalOf), known = sum(chosenOf(v), totalOf) === num(v.data.cost);
    if (known) cost = base + total;
    else if (base > 0) { const a = await ask(t('Is this their full price?'), [t('{name} is already in your budget at {amount}.', { name, amount: fmt.inr(v.data.cost) })], [['full', t('Yes, {amount} in all', { amount: fmt.inr(total) }), t('It takes the place of {amount}.', { amount: fmt.inr(v.data.cost) })], ['more', t('No, add it: {amount}', { amount: fmt.inr(base + total) }), t('This is for other work.')]], t('Book them')); if (!a) return; if (a === 'more') cost = base + total; }
  }
  const stay = both ? [] : theirs.map((x) => release(x, c)).filter(Boolean);
  for (const m of mine) c.set(m, { chosen: false });
  if (!q.plain) c.set(q, { chosen: true, ...(UNIT[q.data.per] && !num(q.data.count) ? { count: countOf(q) } : {}) });
  c.set(v, { cost, status: v.data.status === 'finished' ? 'finished' : 'booked', ...(!v.data.includes && q.data.includes ? { includes: q.data.includes } : {}), ...((v.data.category || 'Other') !== job && !v.data.also?.includes(job) ? { also: [...(v.data.also || []), job] } : {}) });
  if (!await c.save()) return;
  after(v.id, q);
  toast(stay.length ? t('{name} is booked. {others} still counts too, because you have paid them.', { name, others: andText(stay) }) : t('{name} is booked', { name }), { undo: () => { closeSheet(); c.undo(); } });
}
// Offers to write the payment dates down at once.
function after(id, q) {
  const v = get(id), advance = num(q.data.advance), { cost, list: pays, paid } = paidFor(v), days = [v.data.ceremonies, v.data.ceremony].flat().map((c) => c && get(c)?.data.date).filter(Boolean).sort(), end = days[0] || S.wedding?.date || '';
  const head = html`<div class="flex" style="margin-bottom:16px">${jobArt(q.data.job)}<p class="grow"><b>${v.data.name}</b><span class="sub">${t('{amount} now counts in your budget.', { amount: fmt.inr(cost) })}</span></p></div>`;
  if (pays.length || paid || !(advance > 0) || advance >= cost) return void sheet({ title: t('Booked'), body: html`${head}<p>${pays.length ? t('You already have payments for them. Do the dates still fit this price?') : t('When will you pay? We can split the price and remind you before each date.')}</p>`, foot: html`<button class="btn ghost" type="button" data-close>${t('Not now')}</button><button class="btn" type="button" data-plan>${pays.length ? t('Look at payments') : t('Plan payments')}</button>`,
    onReady(root, close) { root.querySelector('[data-plan]').onclick = () => { close(); setTimeout(() => { const now = get(id); if (now) planSheet(now); }, 200); }; } });
  sheet({ title: t('Booked. When will you pay?'), body: html`${head}<form novalidate id="adv"><section class="form-group"><h3>${t('Advance')}</h3>${ui.field({ type: 'money', name: 'amount', label: t('Amount'), value: advance })}${ui.field({ type: 'date', name: 'date1', label: t('Pay by'), value: shiftDate(fmt.today(), 7), min: fmt.today() })}</section><section class="form-group"><h3>${parts('The rest, {amount}', { amount: html`<span data-rest>${fmt.inr(cost - advance)}</span>` })}</h3>${ui.field({ type: 'date', name: 'date2', label: t('Pay by'), value: end >= fmt.today() ? end : '', optional: true })}</section></form>`, foot: html`<button class="btn ghost" type="button" data-close>${t('Not now')}</button><button class="btn" type="submit" form="adv">${t('Save payments')}</button>`,
    onReady(root, close) {
      const f = root.querySelector('form'), btn = root.querySelector('[type=submit]'), val = (k) => fields.value(f, k); fields.wire(f);
      f.addEventListener('input', () => { root.querySelector('[data-rest]').textContent = fmt.inr(Math.max(0, cost - num(val('amount')))); });
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const n = num(val('amount')), errors = {};
        if (!(n > 0 && n <= cost)) errors.amount = t('Write an amount up to {amount}', { amount: fmt.inr(cost) });
        if (!val('date1')) errors.date1 = t('Please choose a day');
        if (Object.keys(errors).length) return showErrors(f, errors);
        btn.disabled = true;
        const made = await add('payment', [{ for: id, label: t('Advance'), amount: n, date: val('date1'), state: 'due' }, ...(cost > n ? [{ for: id, label: t('Final payment'), amount: cost - n, date: val('date2') || null, state: 'due' }] : [])]);
        btn.disabled = false;
        if (made) { close(); toast(t('Payments saved. We will remind you.')); }
      });
    } });
}
async function unchoose(q) {
  const c = changes(), stays = release(q, c), name = quoteName(q);
  if (await c.save()) toast(stays ? t('Not chosen any more. {name} still counts in your budget, because you have paid them.', { name }) : t('{name} is not booked any more', { name }), { undo: c.undo });
}

// ---------- one job: the prices side by side ----------
let only = 'all'; const picked = new Map();   // job → the ids to compare, when there are more than four
const thingsIn = (text) => String(text || '').split(/\n|;|,(?!\d)/).map((x) => x.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').trim().replace(/\.$/, '')).filter(Boolean), norm = (x) => x.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
function shownOf(job, all) {
  if (all.length <= 4) return all;
  const ids = (picked.get(job) || []).filter((id) => all.some((q) => q.id === id)), on = ids.length ? ids : [...all.filter(isChosen), ...all].map((q) => q.id).filter((id, i, a) => a.indexOf(id) === i).slice(0, 4);
  picked.set(job, on); return all.filter((q) => on.includes(q.id));
}
function table(job, qs) {
  const n = qs.length, may_ = may(), plates = qs.some((q) => q.data.per === 'one plate') ? Math.max(...qs.map((q) => q.data.per === 'one plate' ? num(q.data.count) : 0)) || headcount().cookFor : 0, totals = qs.map(totalOf), real = totals.filter(Boolean), low = real.length > 1 && Math.min(...real) < Math.max(...real) ? Math.min(...real) : 0, rate = qs.map((q) => num(q.data.rating)), top = Math.max(...rate), none = html`<span class="muted">${t('Not written')}</span>`;
  const rows = [], put = (label, cells, same) => { if (cells.some((c) => c) && !(only === 'diff' && n > 1 && same)) rows.push([label, cells.map((c) => c || none)]); }, alike = (f) => new Set(qs.map((q) => String(f(q) ?? ''))).size === 1;
  put(t('Full price'), qs.map((q, i) => totals[i] ? html`<b class="num" style="font-size:var(--f20)">${fmt.inr(totals[i])}</b>${low > 0 && (totals[i] === low ? html`<span style="display:block;margin-top:4px">${ui.chip(t('Lowest'), 'leaf')}</span>` : html`<span class="sub">${t('{amount} more', { amount: fmt.inr(totals[i] - low) })}</span>`)}` : html`<b>${perText(q.data.per, q.data.amount)}</b><span class="sub">${t('Write how many to see the full price')}</span>`));
  put(t('How it is priced'), qs.map((q) => UNIT[q.data.per] ? html`${perText(q.data.per, q.data.amount)}${countOf(q) > 0 && html`<span class="sub">${!num(q.data.count) && q.data.per === 'one plate' ? tn('for {n} plate, from your guest list', 'for {n} plates, from your guest list', countOf(q)) : UNIT[q.data.per].times(countOf(q))}</span>`}` : html`${t('One price for everything')}${plates > 0 && totals[qs.indexOf(q)] > 0 && html`<span class="sub">${t('about {amount} a plate', { amount: fmt.inr(totals[qs.indexOf(q)] / plates) })}</span>`}`), alike((q) => q.data.per !== 'everything' ? `${q.data.per}${countOf(q)}${q.data.amount}` : ''));
  put(t('Advance asked'), qs.map((q, i) => num(q.data.advance) > 0 && html`${fmt.inr(q.data.advance)}${totals[i] > 0 && html`<span class="sub">${t('{n}% of the price', { n: Math.round(q.data.advance / totals[i] * 100) })}</span>`}`), alike((q) => q.data.advance));
  const lists = qs.map((q) => thingsIn(q.data.includes)), sets = lists.map((l) => new Set(l.map(norm))), every = new Map(lists.flat().map((x) => [norm(x), x]));
  if (n > 1 && lists.some((l) => l.length)) for (const [k, text] of [...every].sort((a, b) => sets.filter((s) => s.has(a[0])).length - sets.filter((s) => s.has(b[0])).length)) { const all = sets.every((s) => s.has(k)); if (!(only === 'diff' && all)) rows.push([fmt.label(text), sets.map((s, i) => s.has(k) ? html`<span class="flex" style="gap:6px;color:var(--ok-text)">${icon('check', 20)}${t('Yes')}</span>` : html`<span class="muted">${lists[i].length ? t('Not mentioned') : t('Not written')}</span>`), 'inc']); }
  else put(t('What is included'), lists.map((l) => l.length && l.map((x) => html`<span style="display:block">${x}</span>`)));
  put(t('Extra charges'), qs.map((q) => q.data.extras && html`<span style="white-space:pre-line">${q.data.extras}</span>`), alike((q) => q.data.extras));
  put(t('Our rating'), qs.map((q, i) => rate[i] > 0 && html`${t('{n} of 5', { n: rate[i] })}${top > 0 && rate[i] === top && rate.some((r) => r > 0 && r < top) && html`<span style="display:block;margin-top:4px">${ui.chip(t('Best rated'), 'leaf')}</span>`}`), alike((q) => q.data.rating));
  put(t('Notes'), qs.map((q) => q.data.notes && html`<span style="white-space:pre-line">${q.data.notes}</span>`), alike((q) => q.data.notes));
  if (S.photos && only === 'all' && qs.some((q) => (may_ && !q.plain) || photosOf(q.id).length || photosOf(q.data.vendor).length)) rows.push([t('Photos'), qs.map((q) => { const own = q.plain ? '' : photoStrip(q.id, { add: may_ }), old = photosOf(q.data.vendor).length > 0 && photoStrip(q.data.vendor); return own || old ? html`${own}${old && html`<div style="margin-top:8px">${old}</div>`}` : none; })]);
  const cell = 'vertical-align:top;text-align:left;overflow-wrap:anywhere;', gap = (i) => `padding-inline:${i ? 14 : 0}px ${i < n - 1 ? 14 : 0}px;${i ? 'border-left:1px solid var(--line);' : ''}`;
  let inc = false;
  return html`<div role="region" tabindex="0" aria-label="${t('Prices side by side')}" data-noswipe style="overflow-x:auto;margin-inline:calc(var(--pad)*-1);padding-inline:var(--pad)"><table style="width:100%;min-width:${n > 2 ? n * 10.25 : n > 1 ? 17 : 0}rem;table-layout:fixed;border-collapse:collapse"><thead><tr>${qs.map((q, i) => { const v = vendorOf(q), phone = v?.data.phone || v?.data.whatsapp; return html`<th scope="col" id="q${i}" style="${cell}${gap(i)}vertical-align:bottom;padding-bottom:4px;font-weight:400">${v ? html`<a href="/vendor/${v.id}" style="display:flex;align-items:center;min-height:48px;font-weight:600;line-height:1.25;color:inherit;text-decoration:none">${v.data.name}</a>` : html`<b style="display:flex;align-items:center;min-height:48px">${quoteName(q)}</b>`}${isChosen(q) && ui.chip(t('Chosen'), 'leaf')}${phone && html`<a href="${telHref(phone)}" aria-label="${t('Call {name}', { name: v.data.name })}" style="display:flex;align-items:center;gap:6px;min-height:48px;font-weight:600;color:var(--link);text-decoration:none">${icon('phone', 20)}${t('Call')}</a>`}</th>`; })}</tr></thead>
    <tbody>${rows.map(([label, cells, kind], r) => { const title = kind && !inc; inc = inc || !!kind; return html`${title && html`<tr><td colspan="${n}" style="padding:18px 0 6px;border-top:1px solid var(--line)"><h3 style="position:sticky;left:0;display:inline-block;font-size:var(--f16);font-weight:600;color:var(--link)">${t('What is included')}</h3></td></tr>`}<tr><th scope="colgroup" id="r${r}" colspan="${n}" style="text-align:left;font-weight:500;font-size:var(--f14);color:var(--${kind ? 'ink' : 'grey'});padding:12px 0 2px;${title ? '' : 'border-top:1px solid var(--line)'}"><span style="position:sticky;left:0;display:inline-block;max-width:calc(100vw - 2*var(--pad))">${label}</span></th></tr><tr>${cells.map((c, i) => html`<td headers="q${i} r${r}" style="${cell}${gap(i)}padding-bottom:14px">${c}</td>`)}</tr>`; })}
      ${may_ && html`<tr>${qs.map((q, i) => html`<td headers="q${i}" style="${cell}${gap(i)}padding-block:16px;border-top:1px solid var(--line)">${isChosen(q) ? html`<button class="btn ghost small wide" style="padding-inline:8px" type="button" data-act="unchoose" data-id="${q.id}">${t('Not this one')}</button>` : html`<button class="btn small wide" style="padding-inline:8px" type="button" data-act="choose" data-id="${q.id}" aria-label="${t('Choose {name}', { name: quoteName(q) })}">${t('Choose')}</button>`}<button class="btn link small wide" type="button" data-act="${q.plain ? 'detail' : 'edit'}" data-id="${q.id}" aria-label="${q.plain ? t('Add details, {name}', { name: quoteName(q) }) : t('Edit, {name}', { name: quoteName(q) })}">${q.plain ? t('Add details') : t('Edit')}</button></td>`)}</tr>`}</tbody></table></div>`;
}
function one(job) {
  const all = pricesFor(job), qs = shownOf(job, all), on = all.filter(isChosen), head = ui.head({ title: t(job), sub: tn('{n} price', '{n} prices', all.length), back: '/quotes', action: may() && { label: t('Add a quote'), act: 'add', id: job, any: true } });
  if (!all.length) return html`${head}<main>${ui.empty({ picture: 'quotes', title: t('No prices yet'), text: t('Ask two or three people for {job}, and write each price here.', { job: t(job).toLowerCase() }), action: may() && { label: t('Add the first quote'), act: 'add', id: job } })}</main>`;
  const real = all.map(totalOf).filter(Boolean), gap = real.length > 1 ? Math.max(...real) - Math.min(...real) : 0, cost = sum(on, (q) => num(vendorOf(q)?.data.cost)), says = sum(on, totalOf), split = on.every((q) => q.plain || chosenOf(vendorOf(q)).length === 1);
  return html`${head}<main>
    ${on.length > 1 ? html`<p class="notice">${t('{names} are both booked for this work. Both count in your budget.', { names: andText(on.map(quoteName)) })}</p>` : on.length ? html`<p class="notice">${split && cost !== says && (vendorOf(on[0]).data.category || 'Other') === job ? t('{name} is booked. Your budget counts {amount}, the price on their page now.', { name: quoteName(on[0]), amount: fmt.inr(cost) }) : t('{name} is booked. Only this price counts in your budget.', { name: quoteName(on[0]) })} <a href="/vendor/${on[0].data.vendor}">${t('See payments')}</a></p>`
      : all.length > 1 ? html`<p class="muted">${gap > 0 && `${t('The highest price is {amount} more than the lowest.', { amount: fmt.inr(gap) })} `}${t('Nothing counts in your budget until you choose.')}</p>` : html`<p class="muted">${t('Add one more quote, and you can see them side by side.')}</p>`}
    ${all.length > 4 && html`<section><h2>${t('Compare up to four')}</h2><div class="tabs scroll" role="group" aria-label="${t('Which prices to compare')}">${all.map((q) => html`<button type="button" data-act="pick" data-id="${q.id}" aria-pressed="${qs.includes(q)}">${quoteName(q)}</button>`)}</div></section>`}
    ${qs.length > 1 && ui.tabs([['all', t('Everything')], ['diff', t('Only what differs')]], only, 'only')}
    ${table(job, qs)}
    ${may() && html`<button class="btn ghost" type="button" data-act="add" data-id="${job}">${icon('plus', 20)}${t('Add a quote')}</button>`}</main>`;
}
function every() {
  const jobs = quoteJobs(), open = jobs.filter((j) => !j.chosen.length), done = jobs.filter((j) => j.chosen.length), head = ui.head({ title: t('Compare quotes'), sub: jobs.length ? open.length ? tn('{n} choice to make', '{n} choices to make', open.length) : t('Everything is chosen') : t('Prices side by side'), back: '/vendors', action: may() && { label: t('Add a quote'), act: 'add', any: true } });
  if (!jobs.length) return html`${head}<main>${ui.empty({ picture: 'quotes', title: t('No quotes yet'), text: t('Write down what each vendor asks. Then see price, advance and what is included side by side.'), action: may() && { label: t('Add a quote'), act: 'add' } })}</main>`;
  return html`${head}<main class="narrow">${open.length > 0 && html`<section><h2>${t('Still to choose')}</h2><div class="stack" style="gap:10px">${open.map(comparePick)}</div></section>`}${done.length > 0 && html`<section><h2>${t('Chosen')}</h2><div class="stack" style="gap:10px">${done.map(comparePick)}</div></section>`}
    <p class="muted">${t('A quote counts in your budget only after you choose it.')}</p>${may() && html`<button class="btn" type="button" data-act="add">${icon('plus', 20)}${t('Add a quote')}</button>`}</main>`;
}

const jobNow = () => { const job = decodeURIComponent(location.pathname.split('/')[2] || ''); return KINDS.quote.f.job.o.includes(job) ? job : ''; }, find = (id) => pricesFor(jobNow()).find((q) => q.id === id);
export default {
  title: (p) => (p?.id && JOBS.includes(p.id) && t('{job} quotes', { job: t(p.id) })) || t('Compare quotes'),
  render: ({ id }) => id && JOBS.includes(id) ? one(id) : every(),
  actions: {
    add: (el) => addQuote({ job: el.dataset.id }), edit: (el) => editQuote(el.dataset.id), only: (el) => { only = el.dataset.id; },
    detail(el) { const q = find(el.dataset.id); if (q) addQuote({ vendor: q.data.vendor, job: q.data.job, amount: q.data.amount, includes: q.data.includes }); },
    pick(el) {
      const job = jobNow(), on = picked.get(job) || [], id = el.dataset.id;
      if (on.includes(id)) { if (on.length > 2) picked.set(job, on.filter((x) => x !== id)); else toast(t('Keep at least two to compare.')); } else if (on.length >= 4) toast(t('Four at a time. Take one away first.')); else picked.set(job, [...on, id]);
    },
    choose: (el) => { const q = find(el.dataset.id); closeSheet(); return q && choose(q); },
    unchoose: (el) => { const q = find(el.dataset.id); return q && unchoose(q); },
  },
};
