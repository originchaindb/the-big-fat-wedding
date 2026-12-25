// Shared by the shopping pages: dress, outfit, jewellery, shopping, food, gifts and notes. Not a page itself.
import { t } from '../i18n.js';
import { S, add, addPhoto, canEdit, canMoney, celebrate, copy, fields, fmt, form, get, go, html, icon, list, openAdd, pagesNow, paidFor, photoImg, photosOf, photoUrl, remove, save, saveMany, sheet, showErrors, swatch, toast, ui, whatsapp } from '../core.js';
import { colourHex } from '../art.js';

export const plain = (v) => String(v || '').trim().replace(/\s+/g, ' ');
export const sideName = { bride: t('Bride'), groom: t('Groom'), both: t('Both families') };
export const ceremonyOf = (it) => { const c = get(it?.data?.ceremony); return c?.kind === 'ceremony' ? c : null; };
// "Asha and Ravi", in the reader's language.
export const andText = (names) => names.filter(Boolean).reduce((a, b) => (a ? t('{a} and {b}', { a, b }) : b), '');
export const line = (...bits) => bits.filter(Boolean).join(', ');
export const costText = (it) => { if (!canMoney()) return ''; const c = paidFor(it).cost; return c > 0 ? fmt.inr(c) : ''; };
export const byName = (a, b) => a.name.localeCompare(b.name);
export function group(items, keyOf) {   // names that differ only in capitals or spaces are one group
  const m = new Map();
  for (const i of items) { const name = keyOf(i), k = name.toLowerCase(); m.has(k) ? m.get(k).items.push(i) : m.set(k, { name, items: [i] }); }
  return [...m.values()];
}
// The tabs that lead from one shopping page to the next.
export function strip(key) {
  const pages = pagesNow().filter((p) => ['Shopping', t('Shopping')].includes(p.group));
  return pages.length > 1 && html`<nav class="hub" aria-label="${t('Shopping')}">${pages.map((p) => html`<a href="${p.path}" ${p.key === key && html`aria-current="page"`}>${t(p.name)}</a>`)}</nav>`;
}

// ---------- one thing that is not there ----------
let seen = null;
export const saw = (id) => { seen = id; };
// When the open thing is deleted, the page goes back to its list. An old link gets a kind message.
export function gone(id, title, back) {
  if (seen === id) { seen = null; queueMicrotask(() => { if (location.pathname.endsWith(`/${id}`)) go(back, { replace: true }); }); return html`${ui.head({ title, back })}<main>${ui.loading()}</main>`; }
  return html`${ui.head({ title, back })}<main>${ui.empty({ title: t('This is not here any more'), text: t('Someone in the family may have deleted it.'), action: { label: t('Go to {page}', { page: title.toLowerCase() }), href: back } })}</main>`;
}

// ---------- clothes: outfits, and clothes that older plans kept in the shopping list ----------
export const isClothes = (i) => i.kind === 'outfit' || (i.kind === 'item' && / clothes$/i.test(i.data.category || ''));
export const clothes = () => [...list('outfit'), ...list('item').filter(isClothes)];
export const WEAR = [['to buy', t('To buy')], ['ordered', t('Ordered')], ['fitting', t('Fitting')], ['ready', t('Ready')]];
export const wearStatus = (i) => { const s = i.data.status === 'collected' ? 'ready' : i.data.status; return WEAR.some(([k]) => k === s) ? s : 'to buy'; };
export const saveWear = (i, st) => save(i.id, { status: i.kind === 'item' && st === 'ready' ? 'collected' : st });
export const wearChip = (i) => ui.chip(WEAR.find(([k]) => k === wearStatus(i))[1], { 'to buy': '', ordered: 'sand', fitting: 'sand', ready: 'leaf' }[wearStatus(i)]);
// Whose it is: 'bride', 'groom' or 'family'. Clothes for the couple belong to both.
export function wearers(i) {
  const d = i.data, who = plain(d.forWhom).toLowerCase(), is = (k) => who === k || who === plain(S.wedding?.[k]).toLowerCase();
  if (/\bcouple\b|\bbride (and|&) groom\b/.test(who)) return ['bride', 'groom'];
  if (who) return is('bride') ? ['bride'] : is('groom') ? ['groom'] : ['family'];
  const c = /^(bride|groom) clothes$/i.exec(d.category || '');
  return c ? [c[1].toLowerCase()] : /^family clothes$/i.test(d.category || '') ? ['family'] : d.side === 'bride' || d.side === 'groom' ? [d.side] : ['family'];
}
export const wearerName = (i) => plain(i.data.forWhom) || andText(wearers(i).map((w) => S.wedding?.[w] || { bride: t('Bride'), groom: t('Groom'), family: t('Family') }[w]));

// Cloth in the outfit's own colour, for when there is no photo. With no colour written down, the ceremony gives one.
const USUAL = [[/haldi|turmeric|pithi|mangala/, 'yellow'], [/mehe?ndi|henna/, 'green'], [/sangeet|music|dance|garba|cocktail/, 'purple'], [/recep|walima|dinner/, 'navy'], [/engage|ring|roka|sagai|nischay/, 'peach'], [/church|mass|nuptial/, 'ivory'], [/nikah/, 'maroon']];
const clothColour = (i) => plain(i.data.colour) || (colourHex(i.data.name, '') ? i.data.name : USUAL.find(([re]) => re.test(`${i.data.name} ${ceremonyOf(i)?.data.name || ''}`.toLowerCase()))?.[1] || (wearers(i).includes('groom') ? 'cream' : 'maroon'));
export const drawOutfit = (i) => swatch(clothColour(i));
// Older clothes from the shopping list become a full outfit the first time they need a colour, a size or a fitting.
export async function asOutfit(i) {
  if (i.kind === 'outfit') return i;
  const { category, ...d } = i.data, was = i.id, pids = photosOf(was);
  const w = wearers(i), made = await add('outfit', { ...d, status: wearStatus(i), forWhom: d.forWhom || (w.length === 1 && w[0] !== 'family' ? S.wedding?.[w[0]] : null) });
  if (!made) return null;
  if (pids.length) {
    const files = await Promise.all(pids.map((p) => fetch(photoUrl(p)).then((r) => r.ok ? r.blob() : null).catch(() => null)));
    if (files.some((f) => !f) || await addPhoto(made.id, files) !== pids.length) { await remove(made.id); toast(t('Please try again when the internet is better.')); return null; }
  }
  // The payments move last, all in one save, so they never point to something that is not there.
  const money = list('payment').filter((x) => x.data.for === was).map((p) => p.id);
  if (money.length && !await saveMany(money.map((id) => ({ id, data: { for: made.id } })))) { await remove(made.id); return null; }
  saw(made.id);
  if (location.pathname.endsWith(`/${was}`)) go(`/outfit/${made.id}`, { replace: true });
  if (!await remove(was)) { saw(null); if (!money.length || await saveMany(money.map((id) => ({ id, data: { for: was } })))) await remove(made.id); return null; }
  return get(made.id);
}

// ---------- pieces of a page ----------
// Tabs that move to a second line when the letters are large, so no word is cut.
export const tabs = (items, current, act, label = t('Show')) => html`<div class="tabs" role="group" aria-label="${label}">${items.map(([k, name]) => html`<button type="button" data-act="${act}" data-id="${k}" aria-pressed="${k === current}">${name}</button>`)}</div>`;
export const lead = (it, art) => { const p = photosOf(it.id)[0]; return p ? html`<span class="photo" style="width:48px;height:48px;flex:none;border-radius:var(--r1)">${photoImg(p)}</span>` : art; };
// The large picture on a page for one thing: its first photo, or its cloth.
export function bigPicture(it, art, low) {   // low: a shorter picture when it is only cloth
  const p = photosOf(it.id)[0], box = `position:relative;display:block;width:100%;height:${p || !low ? 'clamp(240px,42dvh,400px)' : '200px'};aspect-ratio:auto;border-radius:var(--r2);overflow:hidden;background:var(--soft);flex:none`;
  return p ? html`<button class="photo" type="button" style="${box}" data-act="app-photo" data-id="${p}" data-item="${it.id}" aria-label="${t('See the photo large')}">${photoImg(p, { thumb: false, alt: it.data.name || it.data.what || t('Photo') })}</button>` : html`<div style="${box}">${art}</div>`;
}
export const facts = (rows) => { rows = rows.filter(([, v]) => v); return rows.length > 0 && html`<ul class="kv">${rows.map(([l, v]) => html`<li><span>${l}</span><span class="grow">${v}</span></li>`)}</ul>`; };
// Every filled field, in the groups of its form.
export const detailsOf = (it, skip = []) => { const all = ui.details(it, { skip: ['name', 'status', 'cost', 'paid', 'due', 'notes', ...skip] }); return html`<section><div class="h2row"><h2>${t('Details')}</h2>${canEdit() && html`<button type="button" data-act="edit" data-id="${it.id}">${t('Edit')}</button>`}</div>${all.length ? all : html`<p class="muted">${t('Nothing written down yet.')}</p>`}</section>`; };
export const notesPanel = (it) => plain(it.data.notes) && html`<section><h2>${t('Notes')}</h2><p style="white-space:pre-line">${it.data.notes}</p></section>`;
export const contact = (phone, text) => plain(phone) && html`<div class="actions"><button class="btn small" type="button" data-act="app-call" data-id="${phone}">${icon('phone', 20)}${t('Call')}</button><button class="btn small" type="button" data-act="app-whatsapp" data-id="${phone}" data-text="${text}">${icon('chat', 20)}WhatsApp</button></div>`;
// The Indian packet mark: a green dot for veg, a red one for the rest.
export const vegMark = (diet) => { const meat = diet === 'non-veg' || diet === 'halal'; return html.raw(`<svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label="${html`${meat ? t('Non-veg') : t('Veg')}`}" style="color:var(--${meat ? 'bad' : 'leaf-text'})"><rect x="1" y="1" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="8" r="3.500" fill="currentColor"/></svg>`); };

// A small sheet for a few fields of one thing. Unlike form(), it has no delete button.
export function quick({ title, kind, keys, values, text, yes = t('Save'), onSave }) {
  const s = sheet({ title, body: html`<form id="quick-form" novalidate>${text && html`<p class="muted" style="margin-bottom:16px">${text}</p>`}${fields.html(kind, keys, values)}</form>`, foot: html`<button class="btn" type="submit" form="quick-form">${yes}</button>` });
  const f = s.root.querySelector('form'), btn = s.root.querySelector('.sheet-foot .btn');
  fields.wire(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (btn.disabled) return;
    const data = fields.read(f, kind, keys), all = fields.check(kind, { ...values, ...data }), errors = Object.fromEntries(Object.entries(all).filter(([k]) => keys.includes(k)));
    if (Object.keys(errors).length) return showErrors(f, errors);
    btn.disabled = true;
    const ok = await onSave(data); btn.disabled = false;
    if (ok !== false && ok !== null && ok !== undefined) s.close();
  });
  return s;
}
export function shareSheet(title, text, { phone, before } = {}) {   // text: words, or a function that makes them from the sheet
  sheet({ title, body: html`${before}<div class="field"><label for="share-text">${t('You can change the words first')}</label><textarea id="share-text" rows="8"></textarea></div>`,
    foot: html`<button class="btn ghost" type="button" data-copy>${icon('copy', 20)}${t('Copy')}</button><button class="btn" type="button" data-wa>${icon('chat', 20)}WhatsApp</button>`,
    onReady(root) {
      const t_ = root.querySelector('textarea'), fill = () => { t_.value = typeof text === 'function' ? text(root) : text; };
      fill(); root.addEventListener('change', (e) => { if (e.target !== t_) fill(); });
      root.querySelector('[data-copy]').onclick = () => copy(t_.value);
      root.querySelector('[data-wa]').onclick = () => whatsapp(phone || '', t_.value);
    } });
}

// ---------- money for one thing ----------
export function moneyPanel(it) {
  if (!canMoney()) return false;
  const { cost, paid, due, list: all } = paidFor(it), today = fmt.today();
  if (!cost && !all.length) return html`<section class="panel"><h2>${t('Money')}</h2><p class="muted">${t('No price written down yet.')}</p><div class="actions"><button class="btn small ghost" type="button" data-act="price" data-id="${it.id}">${t('Add the price')}</button></div></section>`;
  return html`<section class="panel"><div class="h2row"><h2>${t('Money')}</h2><button type="button" data-act="price" data-id="${it.id}">${t('Change price')}</button></div>
    <div class="between"><span><span class="sub">${t('Paid')}</span><b class="big">${fmt.inr(paid)}</b></span><span class="right"><span class="sub">${due > 0 ? t('Still to pay') : t('Price')}</span><b class="big">${fmt.inr(due > 0 ? due : cost)}</b></span></div>
    ${ui.bar(cost ? (paid / cost) * 100 : 0, 'thin')}
    ${due > 0 ? html`<p class="small muted">${t('{amount} in all', { amount: fmt.inr(cost) })}</p>` : html`<p class="small t-leaf">${t('Fully paid')}</p>`}
    ${all.map((p) => { const d = p.data, done = d.state === 'paid', late = !done && d.date && d.date < today; return html`<div class="flex" style="gap:0"><button class="tick-btn" type="button" data-act="payDone" data-id="${p.id}" aria-pressed="${done}" aria-label="${t('{label}, paid', { label: d.label })}"><span class="tick ${done ? 'on' : ''}">${icon('check', 16)}</span></button><button class="row grow" style="padding:8px 0" type="button" data-act="pay" data-id="${p.id}"><span class="row-main"><span class="row-title">${d.label}</span><span class="row-sub ${late ? 't-accent' : ''}">${done ? line(t('Paid'), d.date && fmt.date(d.date), d.how && d.how !== 'UPI' ? fmt.label(d.how).toLowerCase() : d.how) : line(late ? t('Late') : t('To pay'), d.date && fmt.date(d.date))}</span></span><span class="row-right">${fmt.inr(d.amount)}</span></button></div>`; })}
    <div class="actions"><button class="btn small ghost" type="button" data-act="addPay" data-id="${it.id}">${icon('plus', 20)}${t('Add a payment')}</button></div></section>`;
}
// Paid by mistake: the day it was due comes back.
const asDue = (p) => ({ state: 'due', date: p.data.dueDate || p.data.date || null, dueDate: null });
export const moneyActions = {
  price(el) { const it = get(el.dataset.id); quick({ title: t('Price'), kind: it.kind, keys: ['cost'], values: it.data, onSave: (d) => save(it.id, d) }); },
  addPay(el) { const { due, list: all } = paidFor(get(el.dataset.id)); openAdd('payment', { for: el.dataset.id, label: all.length ? t('Balance') : t('Advance'), state: 'paid', date: fmt.today(), ...(all.length && due > 0 && { amount: due }) }); },
  pay(el) { const item = get(el.dataset.id); if (item) form('payment', { item }); },
  async payDone(el) {
    const p = get(el.dataset.id), was = { state: p.data.state, date: p.data.date || null, dueDate: p.data.dueDate || null }, done = was.state === 'paid';
    if (await save(p.id, done ? asDue(p) : { state: 'paid', date: fmt.today(), dueDate: was.date })) toast(done ? t('{label} is still to pay', { label: p.data.label }) : t('{label} is paid', { label: p.data.label }), { undo: () => save(p.id, was) });
  },
};
// Changes a status with a small celebration at the end, and Undo.
export async function step(it, to, { last, words, set = (st) => save(it.id, { status: st }), from = it.data.status } = {}, el) {
  if (to === from) return false;
  if (to === last) celebrate(el);
  if (!await set(to)) return false;
  toast(words, { undo: () => set(from) });
  return true;
}
