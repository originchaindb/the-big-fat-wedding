// Payments, and the money parts that the vendor, purohit and budget pages share.
// The app only writes payments down. It never moves money.
import { dateText, t, tn, word } from '../i18n.js';
import { jobArt } from './vendors.js';
import { COSTS, S, add, addPhoto, avatar, canEdit, canMoney, celebrate, closeSheet, confirmSheet, fields, fmt, get, go, html, icon, list, money, paidFor, photoStrip, photosOf, pickPhotos, remove, removeSoon, save, saveMany, shareImage, sheet, showErrors, spot, spotFor, toast, ui, whatsappHref } from '../core.js';

const num = (n) => Number(n) || 0, sum = (rows) => rows.reduce((t_, r) => t_ + num(r.data.amount), 0), amountOf = (v) => Number(String(v ?? '').replace(/[₹,\s]/g, ''));
export const mayPay = () => canEdit() && canMoney();
export const shiftDate = (date, days) => { const [y, m, d] = date.split('-').map(Number), x = new Date(y, m - 1, d + days); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const nameOf = (item) => item?.data.name || '';
export const pageOf = (item) => !canEdit() || !item ? null : { vendor: `/vendor/${item.id}`, outfit: `/outfit/${item.id}`, booking: '/purohit' }[item.kind] || null;
export const isLate = (date) => !!date && fmt.daysTo(date) < 0;
export const whenDue = (date) => { const n = fmt.daysTo(date); return !date ? t('No date yet') : n < 0 ? tn('Late by {n} day', 'Late by {n} days', -n) : n === 0 ? t('Pay today') : n === 1 ? t('Pay tomorrow') : t('Pay by {date}', { date: fmt.date(date) }); };
const late = (text) => html`<span style="color:var(--bad)">${text}</span>`;
export const dueText = (date) => isLate(date) ? late(whenDue(date)) : whenDue(date);

// Every payment. A cost that still has one old "due" date and no payment of its own shows here too (old: true, id = the cost's id).
export function entries() {
  const rows = list('payment').map((p) => ({ id: p.id, data: p.data, item: get(p.data.for) }));
  for (const item of COSTS.flatMap(list)) {
    const { list: own, next } = item.data.due ? paidFor(item) : { list: [] };
    if (next && !own.some((p) => p.data.state !== 'paid')) rows.push({ id: item.id, old: true, item, data: { label: t('What is left'), amount: next.amount, date: next.date, state: 'due' } });
  }
  return rows.sort((a, b) => (a.data.date || '9') < (b.data.date || '9') ? -1 : (a.data.date || '9') > (b.data.date || '9') ? 1 : 0);
}
export const unpaid = () => entries().filter((e) => e.data.state !== 'paid');

export const howText = (how) => (how === 'UPI' || !how ? how : fmt.label(how).toLowerCase());
const artOf = (item) => item?.kind === 'vendor' ? jobArt(item.data.category) : spot(item ? spotFor(item) : 'payments');
// One payment in a list: a tick to say it is paid, and the row, which opens it.
export function payRow(e, { alone } = {}) {
  const d = e.data, done = d.state === 'paid', who = nameOf(e.item);
  const sub = html`${!alone && who && html`${d.label}<br>`}${done ? [d.date ? t('Paid {date}', { date: fmt.date(d.date) }) : t('Paid'), howText(d.how)].filter(Boolean).join(', ') : dueText(d.date)}`;
  // The amount drops to its own line when the letters are very large.
  const inner = html`${!alone && innerWidth >= 600 && artOf(e.item)}<span class="grow" style="display:flex;flex-wrap:wrap;align-items:center;gap:2px 12px"><span style="flex:1 1 5em;min-width:0"><span class="row-title">${alone || !who ? d.label : who}</span><span class="row-sub">${sub}</span></span><b class="num" style="white-space:nowrap">${fmt.inr(d.amount)}</b></span>`;
  return html`<li class="flex" >${mayPay() && html`<button class="tick-btn" type="button" data-act="${done ? 'payUndo' : 'payDone'}" data-id="${e.id}" aria-pressed="${done}" aria-label="${done ? t('{label} is paid. Mark as not paid', { label: d.label }) : who ? t('Mark {label} to {name} as paid', { label: d.label, name: who }) : t('Mark {label} as paid', { label: d.label })}"><span class="tick ${done ? 'on' : ''}">${icon('check', 16)}</span></button>`}${e.old ? mayPay() ? html`<button class="row" type="button" data-act="payDone" data-id="${e.id}">${inner}</button>` : html`<div class="row">${inner}</div>` : html`<a class="row" href="/payment/${e.id}">${inner}</a>`}</li>`;
}

// Price, what is paid, what is left, and every payment for one thing.
// fee: it is an amount they are given, not a price.
export function moneyPanel(item, { title = t('Money'), fee } = {}) {
  if (!canMoney()) return '';
  const { cost, paid, due } = paidFor(item), rows = entries().filter((e) => e.item?.id === item.id), may = mayPay(), old = num(item.data.paid);
  const planned = sum(rows.filter((e) => e.data.state !== 'paid'));
  return html`<section class="stack" style="gap:12px"><div class="h2row"><h2>${title}</h2>${may && html`<button type="button" data-act="payCost" data-id="${item.id}">${num(item.data.cost) ? fee ? t('Change amount') : t('Change price') : fee ? t('Add amount') : t('Add price')}</button>`}</div>
    <div class="panel">${cost ? html`<div class="between" style="align-items:flex-end;flex-wrap:wrap"><p><b class="num" style="font-size:var(--f28);line-height:1.1">${due ? fmt.inr(due) : t('All paid')}</b>${due > 0 && html`<span class="sub">${t('left to pay')}</span>`}</p><p class="right small muted">${paid ? t('{amount} paid', { amount: fmt.inr(paid) }) : t('Nothing paid')}<br>${t('of {amount}', { amount: fmt.inr(cost) })}</p></div>${ui.bar(paid / cost * 100, 'thin')}
      ${num(item.data.cost) > 0 && cost > num(item.data.cost) && html`<p class="small strong" style="color:var(--bad)">${t(fee ? word('These payments come to {more} more than the amount of {cost}.') : word('These payments come to {more} more than the price of {cost}.'), { more: fmt.inr(cost - num(item.data.cost)), cost: fmt.inr(item.data.cost) })}</p>`}
      ${due - planned > 0 && planned > 0 && html`<p class="small muted">${t('{amount} of this has no payment date yet.', { amount: fmt.inr(due - planned) })}</p>`}` : html`<p class="muted">${fee ? t('No amount yet. Add it to see what is left to pay.') : t('No price yet. Add it to see what is left to pay.')}</p>`}</div>
    ${(rows.length > 0 || old > 0) && html`<ul class="list">${rows.map((e) => payRow(e, { alone: true }))}${old > 0 && html`<li>${ui.row({ title: t('Paid earlier'), sub: t('Before payments were listed one by one'), right: html`<b class="num" style="font-size:min(var(--f20),7vw)">${fmt.inr(old)}</b>` })}</li>`}</ul>`}
    ${may && html`<div class="actions"><button class="btn ghost" style="padding-inline:10px" type="button" data-act="payAdd" data-id="${item.id}">${icon('plus', 20)}${t('Add payment')}</button>${(due > 0 || !cost) && html`<button class="btn ghost" style="padding-inline:10px" type="button" data-act="payPlan" data-id="${item.id}">${icon('calendar', 20)}${planned ? t('Change dates') : t('Plan payments')}</button>`}</div>`}</section>`;
}

// ---------- small sheets ----------
// Changes a few fields of one thing.
export function editSheet(item, keys, title, { onSaved, note } = {}) {
  const now = get(item.id) || item;
  sheet({ title, body: html`${note && html`<p class="muted">${note}</p>`}<form novalidate id="edit-part">${fields.html(now.kind, keys, now.data)}</form>`, foot: html`<button class="btn" type="submit" form="edit-part">${t('Save')}</button>`,
    onReady(root, close) {
      const f = root.querySelector('form'), btn = root.querySelector('.sheet-foot .btn'); fields.wire(f);
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (btn.disabled) return;
        const data = fields.read(f, now.kind, keys), errors = Object.fromEntries(Object.entries(fields.check(now.kind, { ...now.data, ...data })).filter(([k]) => keys.includes(k)));
        if (Object.keys(errors).length) return showErrors(f, errors);
        btn.disabled = true;
        const ok = await save(now.id, data); btn.disabled = false;
        if (ok) { close(); toast(t('Saved')); onSaved?.(); }
      });
    } });
}

// Write down one payment. pay: the payment to change. paying: it was due and is paid now.
export function paySheet({ item, pay, paying, state = 'paid' } = {}) {
  const old = pay?.data, money_ = item && paidFor(item), was = old?.state || state, first = item && !money_.list.length && !num(item.data.paid);
  const start = { how: 'UPI', paidBy: S.user?.name, date: was === 'paid' && !old ? fmt.today() : '', ...(item ? { for: item.id, label: money_.cost && !first ? t('Payment') : t('Advance') } : {}), ...Object.fromEntries(Object.entries(old || {}).filter(([, v]) => v !== null && v !== '')) };
  if (paying) { start.state = 'paid'; start.date = fmt.today(); }
  const now = paying ? 'paid' : was, left = item && !old ? money_.due : 0;
  if (paying && !old && item) Object.assign(start, { amount: money_.due, label: t('Payment') });
  const keys = ['for', 'label', 'amount', 'state', 'date', 'how', 'paidBy', 'reference', 'notes'].filter((k) => k !== 'for' || !item);
  const chip = (attr, v, text = v) => html`<button type="button" data-${attr}="${v}">${text}</button>`;
  let files = [], urls = [], busy = false, before = '';
  const s = sheet({ title: paying ? t('Mark as paid') : old ? t('Change payment') : t('Add a payment'),
    guard: async () => !busy && ((snap() === before && !files.length) || confirmSheet({ title: t('Leave without saving?'), body: t('What you typed will be lost.'), yes: t('Leave'), no: t('Keep typing') })),
    body: html`<form novalidate id="pay-form">${item && html`<div class="flex" style="margin-bottom:16px">${artOf(item)}<p><b>${nameOf(item)}</b>${money_.cost > 0 && html`<span class="sub">${t('{paid} paid, {left} left', { paid: fmt.inr(money_.paid), left: fmt.inr(money_.due) })}</span>`}</p></div>`}
      ${paying ? html`<input type="hidden" name="state" value="paid">` : html`<fieldset class="field"><legend>${t('Is it paid?')}</legend><div class="seg">${[['paid', t('Already paid')], ['due', t('To pay later')]].map(([v, l]) => html`<label><input type="radio" name="state" value="${v}" ${v === now && 'checked'}><span>${l}</span></label>`)}</div></fieldset>`}
      ${!item && fields.html('payment', ['for'], start)}${fields.html('payment', ['amount', 'label', 'date'], start)}
      <div data-how style="margin-top:20px">${fields.html('payment', ['how'], start)}<details class="more"><summary><span>${t('Who paid, and notes')}</span></summary><div>${fields.html('payment', ['paidBy', 'reference', 'notes'], start)}</div></details></div>
      ${S.photos && html`<div class="field" data-files style="margin-top:20px"></div>`}</form>`,
    foot: html`${old && !paying && html`<button class="icon-btn" type="button" data-del aria-label="${t('Delete this payment')}">${icon('trash')}</button>`}<button class="btn" type="submit" form="pay-form">${icon('check', 20)}${paying ? t('Paid') : t('Save')}</button>` });
  const root = s.root, f = root.querySelector('form'), snap = () => JSON.stringify([...new FormData(f)].map(([k, v]) => [k, String(v)])), box = root.querySelector('[data-files]');
  const inField = (k, inner) => { const el = f.elements[k]?.closest?.('.field'); el?.querySelector('.err').insertAdjacentHTML('beforebegin', html`<div class="quick">${inner}</div>`); };
  if (!paying) inField('label', [t('Advance'), t('Second payment'), t('Final payment')].map((x) => chip('fill', x)));
  if (left > 0 && !paying) inField('amount', chip('all', left, t('All that is left, {amount}', { amount: fmt.inr(left) })));
  const isPaid = () => paying || f.querySelector('[name=state]:checked')?.value === 'paid';
  const show = () => { root.querySelector('[data-how]').hidden = !isPaid(); f.querySelector('label[for="f-date"]').textContent = isPaid() ? t('Date you paid') : t('Pay by'); };
  const drawFiles = () => { if (box) box.innerHTML = html`<p class="label">${t('Receipt or bill')}</p><div class="photos">${urls.map((u, i) => html`<button class="photo" type="button" data-drop="${i}" aria-label="${t('Take photo {n} away', { n: i + 1 })}"><img src="${u}" alt=""></button>`)}<button class="photo add" type="button" data-pick>${icon('camera', 26)}<span>${t('Add photo')}</span></button></div>`; };
  fields.wire(f); show(); drawFiles(); before = snap();
  root.addEventListener('close', () => urls.forEach((u) => URL.revokeObjectURL(u)));
  f.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); const err = e.target.closest('.field')?.querySelector('.err'); if (err) err.textContent = ''; });
  f.addEventListener('change', (e) => {
    if (e.target.name !== 'state') return;
    const d = f.elements.date; if (isPaid() && (!d.value || d.value > fmt.today())) d.value = fmt.today(); else if (!isPaid() && old?.state === 'paid' && old.dueDate) d.value = old.dueDate; else if (!isPaid() && d.value === fmt.today() && !old) d.value = '';
    show();
  });
  root.addEventListener('click', async (e) => {
    const all = e.target.closest('[data-all]'), drop = e.target.closest('[data-drop]');
    if (all) { f.elements.amount.value = all.dataset.all; f.elements.amount.dispatchEvent(new Event('input', { bubbles: true })); }
    if (drop) { const i = +drop.dataset.drop; URL.revokeObjectURL(urls[i]); urls.splice(i, 1); files.splice(i, 1); drawFiles(); }
    if (e.target.closest('[data-pick]')) { const more = (await pickPhotos()).slice(0, 12 - files.length); files.push(...more); urls.push(...more.map((x) => URL.createObjectURL(x))); drawFiles(); }
    if (e.target.closest('[data-del]')) { s.close(); if (location.pathname.endsWith(pay.id)) go('/payments', { replace: true }); removeSoon(pay.id, t('Payment deleted')); }
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const data = { ...fields.read(f, 'payment', keys.filter((k) => k !== 'state')), state: isPaid() ? 'paid' : 'due', ...(item ? { for: item.id } : {}) };
    if (data.state === 'due') data.paidBy = '';
    if (old && old.state !== data.state) data.dueDate = data.state === 'paid' ? old.date || null : null;   // so that "not paid" can bring the day back
    const errors = fields.check('payment', data);
    if (!(amountOf(data.amount) > 0)) errors.amount = t('Please write the amount in numbers');
    if (data.state === 'paid' && data.date > fmt.today()) errors.date = t('This day has not come yet. Choose "To pay later", or pick today.');
    if (Object.keys(errors).length) { showErrors(f, errors); return; }
    busy = true; const btn = root.querySelector('.sheet-foot [type=submit]'); btn.disabled = true;
    const made = pay ? await save(pay.id, data) && get(pay.id) : await add('payment', data);
    busy = false; btn.disabled = false;
    if (!made) return;
    const target = item || get(data.for), undo = [], edits = [];
    // The first money paid to someone means they are booked. An old single due date is now this payment.
    if (target && data.state === 'paid' && target.data.status === 'looking' && ['vendor', 'booking'].includes(target.kind)) { edits.push({ id: target.id, data: { status: 'booked' } }); undo.push({ id: target.id, data: { status: 'looking' } }); }
    if (target?.data.due) { const rest = paidFor(target).due > 0 && data.state === 'paid' && !(paying && !old); if (!rest) { edits.push({ id: target.id, data: { due: null } }); undo.push({ id: target.id, data: { due: target.data.due } }); } }
    if (edits.length) await saveMany(edits);
    if (files.length) { const send = files; files = []; addPhoto(made.id, send); }
    s.close();
    if (data.state === 'paid' && old?.state !== 'paid') celebrate();
    const rest = target ? paidFor(target).due : 0, named = nameOf(target);
    toast(data.state !== 'paid' ? t('Saved. We keep it in your payments list.') : [named ? t('{amount} paid to {name}.', { amount: fmt.inr(data.amount), name: named }) : t('{amount} paid.', { amount: fmt.inr(data.amount) }), edits[0]?.data.status && t('Now marked as booked.'), target && num(target.data.cost) > 0 && (rest ? t('{amount} left.', { amount: fmt.inr(rest) }) : t('All paid.'))].filter(Boolean).join(' '),
      { undo: async () => { if (pay) await save(pay.id, { ...Object.fromEntries(keys.map((k) => [k, old[k] ?? null])), label: old.label, amount: old.amount, state: old.state, dueDate: old.dueDate || null }); else await remove(made.id); if (undo.length) saveMany(undo.reduce((m, u) => { const x = m.find((y) => y.id === u.id); if (x) Object.assign(x.data, u.data); else m.push(u); return m; }, [])); } });
  });
}

// Advance, second and final payment in one step.
const eventDay = (item) => [item.data.date, ...[item.data.ceremonies, item.data.ceremony].flat().map((id) => id && get(id)?.data.date)].filter(Boolean).sort()[0] || S.wedding?.date || '';
const commas = (v) => (amountOf(v) > 0 ? amountOf(v).toLocaleString('en-IN') : '');
const SPLITS = { 2: [0.5], 3: [0.3, 0.4], 1: [] };
export function planSheet(item) {
  const now = paidFor(item), open = now.list.filter((p) => p.data.state !== 'paid'), started = now.paid > 0;
  let rows = open.map((p) => ({ id: p.id, label: p.data.label, amount: p.data.amount, date: p.data.date || '' })), total = now.cost, busy = false;
  const make = (k) => {
    const rest = Math.max(0, total - now.paid), day = eventDay(item), gap = day ? fmt.daysTo(day) : 0, step = rest >= 50000 ? 1000 : 100, parts = SPLITS[k].map((p) => Math.round(rest * p / step) * step);
    const names = started ? { 1: [t('Final payment')], 2: [t('Next payment'), t('Final payment')], 3: [t('Next payment'), t('Third payment'), t('Final payment')] }[k] : { 1: [t('Full payment')], 2: [t('Advance'), t('Final payment')], 3: [t('Advance'), t('Second payment'), t('Final payment')] }[k];
    const last = gap >= 0 ? day : '', dates = { 1: [last], 2: [fmt.today(), last], 3: [fmt.today(), gap > 1 ? shiftDate(day, -(gap > 60 ? 30 : Math.round(gap / 2))) : last, last] }[k];
    const keep = rows.filter((r) => r.id);
    rows = names.map((label, i) => ({ ...(keep[i] ? { id: keep[i].id } : {}), label, date: dates[i], amount: (i < parts.length ? parts[i] : rest - parts.reduce((a, b) => a + b, 0)) || '' }));
  };
  if (!rows.length) make(3);
  const box = (k, i, label, value, more) => html`<div class="field"><label for="p-${k}${i}">${label}</label>${k === 'amount' ? html`<div class="box in"><span class="pre" aria-hidden="true">₹</span><input id="p-${k}${i}" name="${k}${i}" autocomplete="off" value="${commas(value)}" ${more} data-money></div>` : html`<input id="p-${k}${i}" name="${k}${i}" autocomplete="off" value="${value}" ${more}>`}<span class="err"></span></div>`;
  const body = () => html`<div class="field"><label for="p-total">${t('Full price')}</label><div class="box in"><span class="pre" aria-hidden="true">₹</span><input id="p-total" name="total" inputmode="numeric" autocomplete="off" value="${commas(total)}" data-money></div><span class="err"></span></div>${now.paid > 0 && html`<p class="hint">${t('{amount} is already paid.', { amount: fmt.inr(now.paid) })}</p>`}
    <div class="field"><p class="label">${t('Pay the rest in')}</p><div class="chips">${[[1, t('One payment')], [2, t('Two')], [3, t('Three')]].map(([k, l]) => html`<button class="btn small ${rows.length === k ? '' : 'ghost'}" type="button" data-split="${k}" aria-pressed="${rows.length === k}">${l}</button>`)}</div></div>
    ${rows.map((r, i) => html`<div class="panel"><div class="flex"><b class="grow">${i + 1}. ${r.label || t('Payment')}</b>${rows.length > 1 && html`<button class="icon-btn" type="button" data-out="${i}" aria-label="${t('Take payment {n} away', { n: i + 1 })}">${icon('close', 20)}</button>`}</div>${box('label', i, t('What for'), r.label, html`${t('maxlength="160"')}`)}<div class="two" style="margin-top:12px">${box('amount', i, t('Amount'), r.amount, html`${t('inputmode="numeric"')}`)}${box('date', i, t('Pay by'), r.date, html`${t('type="date"')}`)}</div>${!started && i === 0 && html`<label class="check"><input type="checkbox" name="paid0" ${r.paid && 'checked'}><span>${t('This one is already paid')}</span></label>`}</div>`)}
    ${rows.length < 8 && html`<button class="btn link small" type="button" data-more>${icon('plus', 20)}${t('One more payment')}</button>`}<p class="notice" data-say role="status"></p>`;
  const s = sheet({ title: t('Plan the payments'), body: html`<p class="muted">${nameOf(item)}</p><form novalidate id="plan-form" class="stack"></form>`, foot: html`<button class="btn" type="submit" form="plan-form">${icon('check', 20)}${t('Save')}</button>` }), root = s.root, f = root.querySelector('form');
  const read = () => { total = amountOf(f.elements.total.value); rows = rows.map((r, i) => ({ ...r, label: f.elements[`label${i}`].value.trim(), amount: f.elements[`amount${i}`].value, date: f.elements[`date${i}`].value, paid: i === 0 && !!f.elements.paid0?.checked })); };
  const say = () => { const t_ = rows.reduce((a, r) => a + (amountOf(r.amount) || 0), now.paid), gap = (total || 0) - t_, el = f.querySelector('[data-say]'); el.classList.toggle('bad', gap < 0); el.textContent = !total ? t('Write the full price first.') : gap === 0 ? t('This adds up to the full price.') : gap > 0 ? t('{amount} is not in the plan yet.', { amount: fmt.inr(gap) }) : t('This is {amount} more than the price.', { amount: fmt.inr(-gap) }); };
  const draw = () => { f.innerHTML = body(); say(); };
  draw(); fields.wire(f);
  f.addEventListener('input', (e) => { const typedTotal = e.target.name === 'total'; read(); if (typedTotal && !open.length) { make(rows.length <= 3 ? rows.length : 3); rows.forEach((r, i) => { const a = f.elements[`amount${i}`]; if (a) a.value = commas(r.amount); }); } say(); });
  root.addEventListener('click', (e) => {
    const k = e.target.closest('[data-split]'), out = e.target.closest('[data-out]'), more = e.target.closest('[data-more]');
    if (!k && !out && !more) return;
    read(); if (k) make(+k.dataset.split); if (out) rows.splice(+out.dataset.out, 1);
    if (more) rows.push({ label: t('Payment'), amount: Math.max(0, (total || 0) - now.paid - rows.reduce((a, r) => a + (amountOf(r.amount) || 0), 0)) || '', date: '' });
    draw(); (k ? f.querySelector(`[data-split="${k.dataset.split}"]`) : f.elements[`label${rows.length - 1}`])?.focus();
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    read(); const errors = {};
    if (!(total > 0)) errors.total = t('Please write the full price in numbers');
    rows.forEach((r, i) => { if (!r.label) errors[`label${i}`] = t('Please fill this in'); if (!(amountOf(r.amount) > 0)) errors[`amount${i}`] = t('Please write the amount in numbers'); });
    if (Object.keys(errors).length) return showErrors(f, errors);
    busy = true;
    const data = (r) => ({ for: item.id, label: r.label, amount: amountOf(r.amount), date: r.paid && (!r.date || r.date > fmt.today()) ? fmt.today() : r.date || null, state: r.paid ? 'paid' : 'due' }), gone = open.filter((p) => !rows.some((r) => r.id === p.id)), fresh = rows.filter((r) => !r.id);
    const old = { cost: item.data.cost ?? null, due: item.data.due ?? null, ...('status' in item.data ? { status: item.data.status } : {}) }, booked = rows.some((r) => r.paid) && item.data.status === 'looking' && ['vendor', 'booking'].includes(item.kind);
    const kept = rows.filter((r) => r.id);
    let ok = await saveMany([{ id: item.id, data: { cost: total, due: null, ...(booked ? { status: 'booked' } : {}) } }, ...kept.map((r) => ({ id: r.id, data: data(r) }))]);
    const made = ok && fresh.length ? await add('payment', fresh.map(data)) : [];
    if (ok && made && gone.length) ok = await remove(gone.map((p) => p.id));
    busy = false;
    if (!ok || !made) return;
    s.close();
    toast(t('Payment plan saved'), { undo: async () => { await remove(made.map((m) => m.id)); await saveMany([{ id: item.id, data: old }, ...open.filter((p) => kept.some((r) => r.id === p.id)).map((p) => ({ id: p.id, data: { label: p.data.label, amount: p.data.amount, date: p.data.date ?? null, state: p.data.state } }))]); if (gone.length) add('payment', gone.map((p) => ({ ...p.data }))); } });
  });
}

// Put these in a page's actions: ...payActions. data-id is the cost (payAdd, payPlan, payCost) or the payment (payDone, payUndo).
export const payActions = {
  payAdd: (el) => { const item = get(el.dataset.id); if (item) { closeSheet(); paySheet({ item }); } },
  payPlan: (el) => { const item = get(el.dataset.id); if (item) { closeSheet(); planSheet(item); } },
  payCost: (el) => { const item = get(el.dataset.id); if (item) { closeSheet(); editSheet(item, ['cost'], t('Full price')); } },
  payDone(el) {
    const it = get(el.dataset.id); if (!it || !mayPay()) return;
    closeSheet();
    paySheet(it.kind === 'payment' ? { item: get(it.data.for), pay: it, paying: true } : { item: it, paying: true });
  },
  async payUndo(el) { const p = get(el.dataset.id); if (p && await save(p.id, { state: 'due', date: p.data.dueDate || p.data.date || null, dueDate: null })) toast(t('Marked as not paid'), { undo: () => save(p.id, { state: 'paid', date: p.data.date || null, dueDate: p.data.dueDate || null }) }); },
};

// ---------- a file for a spreadsheet ----------
export function csv(rows) {   // words that a spreadsheet could run as a formula are kept as plain words
  const cell = (v) => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
export async function saveFile(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  if (window.Capacitor?.isNativePlatform?.()) return shareImage(blob, '', name);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t('Saved in your downloads. It opens in Excel or Google Sheets.'));
}
function exportAll() {
  const rows = entries().map((e) => [e.data.date || '', nameOf(e.item), e.data.label, num(e.data.amount), e.data.state === 'paid' ? t('Paid') : t('To pay'), e.data.state === 'paid' ? howText(e.data.how) || '' : '', e.data.paidBy || '', e.data.reference || '', e.data.notes || '']);
  for (const it of COSTS.flatMap(list)) if (num(it.data.paid)) rows.push(['', nameOf(it), t('Paid earlier'), num(it.data.paid), t('Paid'), '', '', '', '']);
  return saveFile('wedding-payments.csv', csv([[t('Date'), t('Paid to'), t('What for'), t('Amount in rupees'), t('Status'), t('How'), t('Paid by'), t('Reference'), t('Notes')], ...rows]));
}

// ---------- the pages ----------
let show = 'open', find = '';
const month = (d) => dateText(new Date(+d.slice(0, 4), d.slice(5, 7) - 1, 1), { month: 'long', year: 'numeric' });
const block = (title, rows, bad) => rows.length > 0 && html`<section><div class="h2row"><h2 style="${bad ? 'color:var(--bad)' : ''}">${title}</h2><span>${fmt.inr(sum(rows))}</span></div><ul class="list">${rows.map((e) => payRow(e))}</ul></section>`;
function byMonth(rows) { const m = new Map(); for (const r of rows) { const k = r.data.date ? month(r.data.date) : t('No date'); m.set(k, [...(m.get(k) || []), r]); } return [...m]; }

function whole() {
  const all = entries(), open = all.filter((e) => e.data.state !== 'paid'), over = open.filter((e) => isLate(e.data.date)), soon = open.filter((e) => e.data.date && fmt.daysTo(e.data.date) >= 0 && fmt.daysTo(e.data.date) <= 7), m = money(), may = mayPay();
  const head = ui.head({ title: t('Payments'), sub: over.length ? tn('{n} payment late', '{n} payments late', over.length) : soon.length ? t('{amount} to pay this week', { amount: fmt.inr(sum(soon)) }) : all.length ? t('Nothing to pay this week') : t('What you paid, and what comes next'), ...(may && all.length ? { action: { label: t('Add a payment'), act: 'payNew' } } : {}) });
  if (!all.length) return html`${head}<main>${ui.empty({ picture: 'payments', title: t('No payments yet'), text: t('Write down each advance and bill. We show you what to pay next. No money moves through this app.'), action: may && { label: t('Add a payment'), act: 'payNew' } })}</main>`;
  const words = find.trim().toLowerCase(), hit = (e) => !words || `${nameOf(e.item)} ${e.data.label} ${e.data.reference || ''} ${e.data.paidBy || ''} ${e.data.amount}`.toLowerCase().includes(words);
  const paid = all.filter((e) => e.data.state === 'paid').reverse(), later = open.filter((e) => !over.includes(e) && !soon.includes(e));
  const blocks = { open: [block(t('Late'), over.filter(hit), true), block(t('This week'), soon.filter(hit)), ...byMonth(later.filter(hit)).map(([t_, r]) => block(t_, r))], late: [block(t('Late'), over.filter(hit), true)], week: [block(t('This week'), soon.filter(hit))], paid: byMonth(paid.filter(hit)).map(([t_, r]) => block(t_, r)), all: byMonth(all.filter(hit)).map(([t_, r]) => block(t_, r)) }[show].filter(Boolean);
  const none = { open: t('Everything is paid.'), late: t('Nothing is late.'), week: t('Nothing to pay this week.'), paid: t('Nothing is paid yet.'), all: t('No payments here.') }[show];
  const sums = html`<div class="panel"><div class="between" style="flex-wrap:wrap"><p><b class="num" style="font-size:var(--f36);line-height:1.1">${fmt.lakh(m.due)}</b><span style="display:block">${t('still to pay')}</span></p><p class="right"><b class="num" style="font-size:var(--f20)">${fmt.lakh(m.paid)}</b><span style="display:block">${t('paid so far')}</span></p></div>${ui.bar(m.used ? m.paid / m.used * 100 : 0, 'thin')}</div>`, wide = innerWidth >= 1120;
  const after = html`<div class="actions"><button class="btn ghost" type="button" data-act="csv">${icon('download', 20)}${t('Download')}</button><a class="btn ghost" href="/budget">${icon('budget', 20)}${t('Budget')}</a></div>`;
  return html`${head}<main>${ui.hint('payments', t('This list is only for remembering. The app never takes or sends money.'))}<div class="cols"><div>${!wide && sums}
    ${ui.tabs([['open', t('To pay')], ['late', over.length ? t('Late, {n}', { n: over.length }) : t('Late')], ['week', t('This week')], ['paid', t('Paid')], ['all', t('All')]], show, 'show')}
    ${(all.length > 8 || find) && html`<div class="field"><label for="pay-find">${t('Find a name or a bill')}</label><div class="search">${icon('search')}<input type="search" id="pay-find" data-change="find" value="${find}" autocomplete="off"></div></div>`}
    ${blocks.length ? blocks : html`<p class="muted center" style="padding:24px 0">${words ? t('Nothing matches that.') : none}</p>`}
    ${!wide && after}</div>${wide && html`<div>${sums}${over.length > 0 && html`<p class="notice bad">${tn('{n} payment is late, {amount} in all.', '{n} payments are late, {amount} in all.', over.length, { amount: fmt.inr(sum(over)) })}</p>`}${after}</div>`}</div></main>`;
}

function single(id) {
  const p = get(id);
  if (!p || p.kind !== 'payment') return html`${ui.head({ title: t('Payment'), back: '/payments' })}<main>${ui.empty({ picture: 'payments', title: t('This payment is not here'), text: t('Someone may have deleted it.'), action: { label: t('See all payments'), href: '/payments' } })}</main>`;
  const d = p.data, item = get(d.for), done = d.state === 'paid', may = mayPay(), to = pageOf(item), phone = item?.data.whatsapp || item?.data.phone || item?.data.shopPhone;
  const line = (k, v) => v && html`<li style="margin:0"><span>${k}</span><span class="grow">${v}</span></li>`, who = S.members.find((m) => m.name === d.paidBy);
  const slots = { amount: fmt.inr(d.amount), date: d.date && fmt.date(d.date), label: d.label };
  const text = [...(done ? [d.date ? t('Hello, I have paid {amount} on {date} for {label}.', slots) : t('Hello, I have paid {amount} for {label}.', slots), d.reference && t('Reference: {reference}.', { reference: d.reference }), t('Please tell me when you get it. Thank you.')] : [d.date ? t('Hello, about the {amount} for {label}, due {date}.', slots) : t('Hello, about the {amount} for {label}.', slots)]), S.user?.name || ''].filter((x) => x || x === '').join(' ');
  return html`${ui.head({ title: d.label, sub: item ? done ? t('Paid to {name}', { name: nameOf(item) }) : t('For {name}', { name: nameOf(item) }) : '', back: '/payments', ...(may ? { action: { icon: 'edit', label: t('Change this payment'), act: 'edit', id } } : {}) })}<main><div class="cols"><div>
    <div class="panel"><p>${ui.chip(done ? t('Paid') : isLate(d.date) ? t('Late') : t('To pay'), done ? 'leaf' : 'sand')}</p><p><b class="num" style="font-size:var(--f36);line-height:1.1">${fmt.inr(d.amount)}</b></p><p>${done ? d.date ? t('Paid on {date}', { date: fmt.date(d.date) }) : t('Paid') : whenDue(d.date)}</p></div>
    ${may && !done && html`<button class="btn wide" type="button" data-act="payDone" data-id="${id}">${icon('check', 20)}${t('Mark as paid')}</button>`}
    <ul class="kv panel" style="padding-block:4px">${line(done ? t('Paid to') : t('For'), item && (to ? html`<a href="${to}">${nameOf(item)}</a>` : nameOf(item)))}${done && line(t('How'), d.how && (d.how === 'UPI' ? d.how : fmt.label(d.how)))}${done && line(t('Paid by'), d.paidBy && html`<span class="flex">${avatar(who || d.paidBy, 32)}${d.paidBy}</span>`)}${line(t('Reference'), d.reference && html`<span style="word-break:break-all">${d.reference}</span>`)}${line(t('Notes'), d.notes && html`<span style="white-space:pre-wrap">${d.notes}</span>`)}</ul>
    ${phone && may && html`<a class="btn ghost" href="${whatsappHref(phone, text)}" target="_blank" rel="noopener">${icon('whatsapp', 20)}${done ? t('Tell them on WhatsApp') : t('Ask them on WhatsApp')}</a>`}</div>
    <div><section><h2>${t('Receipt')}</h2>${photoStrip(id, { add: may }) || html`<p class="muted">${t('No receipt photo yet.')}</p>`}</section>
    ${item && html`<section><h2>${t('All payments to them')}</h2><ul class="list">${entries().filter((e) => e.item?.id === item.id).map((e) => payRow(e, { alone: true }))}</ul></section>`}</div></div></main>`;
}

export default {
  title: (p) => p.page === 'payment' ? t('Payment') : t('Payments'),
  render: (p) => p.page === 'payment' ? single(p.id) : whole(),
  actions: {
    ...payActions,
    payNew: () => paySheet({}),
    edit: (el) => { const pay = get(el.dataset.id); if (pay) paySheet({ item: get(pay.data.for), pay }); },
    show: (el) => { show = el.dataset.id; }, find: (el) => { find = el.value; }, csv: exportAll,
  },
};
