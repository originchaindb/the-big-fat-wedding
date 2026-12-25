// The shagun and gift register: gifts from guests to the couple, written down fast at the venue.
// Every entry is first kept on this phone and then sent, so a lost signal loses nothing. Each entry has its own id, so sending twice never saves it twice.
// The admin may let a helper write gifts down (S.can.gifts). They get the entry page and their own entries only: no register, no totals.
import { t, tn } from '../i18n.js';
import { ApiError, S, api, avatar, bus, canEdit, canMoney, canOpen, confirmSheet, fields, fmt, get, html, icon, list, refresh, sheet, showErrors, store, sync, toast, ui } from '../core.js';
import { clean } from '../schema.js';
import { csv, saveFile } from './payments.js';
import { plain } from './shop.js';

const num = (n) => Number(n) || 0, uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const HOW = [['cash', t('Cash')], ['UPI', 'UPI'], ['cheque', t('Cheque')], ['gold or silver', t('Gold or silver')], ['gift', t('Gift')]], MONEY = ['cash', 'UPI', 'cheque'], SIDES = { bride: t('Bride\'s side'), groom: t('Groom\'s side'), both: t('Both families') };
export const howName = (how) => HOW.find((h) => h[0] === how)?.[1] || '';
const may = () => canOpen('gifts');
const full = () => canEdit() && canMoney();

// ---------- what a helper at the gift table may know: names of guests, ceremonies, and their own entries ----------
let table = null;   // {guests, ceremonies, mine}. Kept on the phone for a lost signal, and cleared with the drafts on sign out
const tableKey = () => `draft:gift-table:${S.wid}:${S.user?.id}`;
const keepTable = () => store.set(tableKey(), JSON.stringify(table));
async function openTable() {
  if (full() || !may()) return;
  if (!table) try { table = JSON.parse(store.get(tableKey())); } catch { /* nothing kept */ }
  const who = mine();
  try { const r = await api('GET', `/weddings/${S.wid}/gift-desk`); if (who !== mine()) return; table = { guests: r.guests, ceremonies: r.ceremonies, mine: r.mine }; keepTable(); refresh(); } catch (e) { if (e.status !== 0) throw e; }
}
const guests = () => full() ? list('guest') : (table?.guests || []).map((g) => ({ id: g.id, data: g }));
const ceremonies = () => full() ? list('ceremony') : (table?.ceremonies || []).map((c) => ({ id: c.id, data: c }));
const ceremonyName = (id) => { const c = id && ceremonies().find((x) => x.id === id); return c ? c.data.localName || c.data.name : ''; };

// ---------- kept on this phone until it is sent ----------
// One storage key for each entry, so two open pages never write over each other.
// {id, data, at, tried: it may have reached the server, fix: it corrects a sent one, gone: take it back, bad: why it was refused}
const mine = () => `gift:${S.wid}:${S.user?.id}:`, keyOf = (id) => mine() + id;
function box() {
  if (!S.wid || !S.user) return [];
  const out = [];
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(mine())) { const e = JSON.parse(store.get(k)); if (e?.id) out.push(e); } } catch { /* private mode */ }
  return out.sort((a, b) => a.at - b.at);
}
export const waiting = () => box().filter((e) => !e.gone);
const landed = new Map();    // sent, but not yet back from the server
let sending = null, more = false;
function keep(e) { const text = JSON.stringify(e); store.set(keyOf(e.id), text); return store.get(keyOf(e.id)) === text; }
const ready = () => box().some((e) => !e.bad);
export function send() {
  if (sending) { more = true; return sending; }
  if (!may() || !ready()) return Promise.resolve();
  const wid = S.wid, base = mine(), user = S.user.id, here = () => S.wid === wid && S.user?.id === user;
  return sending = (async () => {
    const all = box().filter((e) => !e.bad), sent = new Map(), set = (e, text = null) => { if (store.get(base + e.id) === sent.get(e.id)) store.set(base + e.id, text); };   // changed meanwhile: leave it for the next round
    for (const e of all) { e.tried = true; const text = JSON.stringify(e); sent.set(e.id, text); store.set(base + e.id, text); }
    for (const fix of [false, true]) for (let rows = all.filter((e) => !e.gone && !!e.fix === fix); rows.length && here(); rows = rows.slice(100)) {
      const part = rows.slice(0, 100);
      try {
        const r = await api('POST', `/weddings/${wid}/gift-desk`, { gifts: part.map((e) => ({ id: e.id, data: e.data })), ...(fix ? { fix: true } : {}) });
        for (const e of part) {
          const no = r.skipped.find((x) => x.id === e.id);
          if (no?.why === 'check') { set(e, JSON.stringify({ ...e, bad: Object.values(no.fields || {})[0] || t('Please check this entry.') })); continue; }
          if (!no) { landed.set(e.id, { id: e.id, kind: 'gift', data: e.data, at: Date.now() }); if (table) { table.mine = [...table.mine.filter((g) => g.id !== e.id), { id: e.id, data: e.data }]; keepTable(); } }
          set(e);
        }
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (err.status !== 400 && err.status !== 403) return;   // no signal, or the server is busy: later
        for (const e of part) set(e, JSON.stringify({ ...e, bad: err.message }));
      }
    }
    for (const e of all.filter((x) => x.gone)) {
      if (!here()) return;
      try { await api('DELETE', `/weddings/${wid}/gift-desk/${e.id}`); } catch (err) { if (err.status !== 404 && err.status !== 403) return; }
      set(e);
    }
  })().catch((e) => console.error(e)).finally(() => { sending = null; refresh(); if (more) { more = false; send(); } });
}
// A good moment to try again: the internet is back, or any other request just worked.
bus.addEventListener('net', (e) => { if (e.detail && !sending && S.role && ready()) setTimeout(send, 300); });
addEventListener('online', () => setTimeout(send, 300));

// The register: what the server has, and what is still on this phone. Newest first. A helper gets only their own entries.
function register() {
  const gone = new Set(box().filter((e) => e.gone).map((e) => e.id)), rows = new Map((full() ? list('gift') : (table?.mine || [])).map((g) => [g.id, g]));
  for (const [id, g] of landed) if (Date.now() - g.at > 120000 || (rows.has(id) && full())) landed.delete(id); else rows.set(id, g);
  for (const e of waiting()) { rows.delete(e.id); rows.set(e.id, { id: e.id, kind: 'gift', data: e.data, wait: true, bad: e.bad }); }
  return [...rows.values()].filter((g) => !gone.has(g.id)).reverse();
}

// ---------- writing one down ----------
const settings = () => { let s = {}; try { s = JSON.parse(store.get(`gift-desk:${S.wid}`)) || {}; } catch { /* first time */ } return s; };
const setDesk = (more) => store.set(`gift-desk:${S.wid}`, JSON.stringify({ ...settings(), ...more }));
function desk() {
  const s = settings(), today = ceremonies().find((c) => c.data.date === fmt.today());
  return { side: ['bride', 'groom', 'both'].includes(s.side) ? s.side : S.side === 'all' ? 'bride' : S.side, how: s.how || 'cash', ceremony: s.day === fmt.today() || !today ? (ceremonyName(s.ceremony) ? s.ceremony : '') : today.id, by: s.by ?? S.user?.name ?? '' };
}
let tab = 'write', d = null, fix = null;   // d: the entry being typed. fix: the entry on this phone that is being corrected
const fresh = () => ({ from: '', guest: '', amount: '', what: '' });
const digits = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 9), commas = (v) => v ? Number(v).toLocaleString('en-IN') : '';
const QUICK = [101, 501, 1001, 1100, 2100, 5001, 11000];
const same = (a, b) => plain(a).toLowerCase() === plain(b).toLowerCase();
const matches = (text) => { const q = plain(text).toLowerCase(); return q.length < 1 ? [] : guests().map((g) => [g, g.data.name.toLowerCase()]).filter(([, n]) => n.includes(q)).sort((a, b) => b[1].startsWith(q) - a[1].startsWith(q) || a[1].localeCompare(b[1])).slice(0, 4).map(([g]) => g); };
const giftText = (g) => [howName(g.data.how) || t('Gift'), plain(g.data.what)].filter(Boolean).join(', ');
const already = () => plain(d.from) && register().filter((g) => g.id !== fix && (d.guest ? g.data.guest === d.guest : same(g.data.from, d.from)));

const key = (k, inner, label) => html`<button type="button" data-key="${k}" ${label && html`aria-label="${label}"`} >${inner}</button>`;
const recentRow = (g) => html`<li>${ui.row({ title: g.data.from, sub: [giftText(g), g.data.receivedBy && t('received by {name}', { name: g.data.receivedBy })].filter(Boolean).join(', '), right: html`${num(g.data.amount) > 0 && html`<b class="num">${fmt.inr(g.data.amount)}</b>`}${g.wait && html`<span style="display:block">${ui.chip(g.bad ? t('Not saved') : t('On this phone'), 'sand')}</span>`}`, ...(full() && !g.wait && get(g.id) ? { href: `/gifts/${g.id}` } : { act: 'held', id: g.id }) })}</li>`;
function write() {
  const pad = !(innerWidth >= 900 && matchMedia('(pointer:fine)').matches), small = innerWidth < 480, short = { bride: t('Bride'), groom: t('Groom'), both: t('Both'), 'gold or silver': t('Gold') }, named = innerHeight >= 880 || !small;
  const s = desk(), cash = MONEY.includes(s.how), own = register(), last = own.slice(0, full() ? 5 : 30), where = [ceremonyName(s.ceremony) || t('No ceremony chosen'), s.by && t('received by {name}', { name: s.by })].filter(Boolean).join(', ');
  return html`<div class="cols"><form novalidate id="desk" autocomplete="off">
      ${fix && html`<p class="notice">${t('You are correcting an entry.')} <button class="btn link small" type="button" data-act="stopFix">${t('Leave it as it was')}</button></p>`}
      ${said ? html`<div class="flex" role="status" style="min-height:48px;gap:8px;color:var(--ok-text)">${icon('check', 20)}<span class="grow" style="font-weight:600">${said.text}</span><button class="btn link small" type="button" data-act="unsay">${t('Undo')}</button></div>`
        : html`<button class="row" type="button" data-act="setup" style="min-height:48px;padding-block:0"><span class="row-main"><span class="row-sub">${where}</span></span><span class="row-right" style="color:var(--link)">${t('Change')}</span></button>`}
      <fieldset class="field" style="margin:0"><legend class="${named ? '' : 'sr'}">${t('Whose guest')}</legend><div class="seg">${Object.entries(SIDES).map(([k, l]) => html`<label><input type="radio" name="side" value="${k}" ${k === s.side && 'checked'}><span>${(small && short[k]) || l}</span></label>`)}</div></fieldset>
      <div class="field" style="margin:0"><label for="g-from">${t('Name or family')}</label><input id="g-from" name="from" maxlength="160" autocapitalize="words" enterkeyhint="next" value="${d.from}" role="combobox" aria-expanded="false" aria-controls="g-names" aria-autocomplete="list"><span class="err"></span><div class="quick" id="g-names" data-names></div><p class="hint" data-known role="status"></p></div>
      <fieldset class="field" style="margin:0"><legend class="${named ? '' : 'sr'}">${t('Given as')}</legend><div class="seg">${HOW.map(([k, l]) => html`<label><input type="radio" name="how" value="${k}" ${k === s.how && 'checked'}><span>${(small && short[k]) || l}</span></label>`)}</div></fieldset>
      <div data-cash ${!cash && 'hidden'}><div class="field"><div class="box in" style="min-height:56px"><label for="g-amount" style="font-weight:500">${t('Amount')}</label><span class="pre" aria-hidden="true" style="margin-left:8px;font-size:var(--f20)">₹</span><input id="g-amount" name="amount" inputmode="${innerWidth >= 900 ? 'numeric' : 'none'}" enterkeyhint="done" value="${commas(d.amount)}" style="font-family:var(--disp);font-size:var(--f28);font-weight:400;min-height:54px;padding-block:0"></div><span class="err"></span></div>
        <div class="tabs scroll" data-noswipe role="group" aria-label="${t('Usual amounts')}" style="margin-block:4px">${QUICK.map((n) => html`<button type="button" data-sum="${n}">${fmt.inr(n)}</button>`)}</div>
        ${pad && html`<div class="keys">${[1, 2, 3].map((n) => key(n, n))}${[4, 5, 6, 7, 8, 9].map((n) => key(n, n))}${key('00', '00')}${key('0', '0')}${key('back', icon('back', 28), t('Take the last number away'))}</div>`}</div>
      <div class="field" data-thing ${cash && 'hidden'} style="margin:0"><label for="g-what">${t('What they gave')}</label><input id="g-what" name="what" maxlength="160" autocapitalize="sentences" enterkeyhint="done" value="${d.what}"><span class="err"></span><div class="quick" data-ideas></div></div>
      <div style="position:sticky;bottom:calc(var(--below,0px));z-index:5;background:var(--ground);padding-block:6px" data-savebar ${pad && cash && 'hidden'}><button class="btn wide" type="submit">${fix ? t('Save the correction') : t('Save and next')}</button></div></form>
    <div><section><div class="h2row"><h2>${full() ? t('Last entries') : t('What you wrote down')}</h2>${full() ? last.length > 0 && html`<button type="button" data-act="tab" data-id="list">${t('See all')}</button>` : own.length > 0 && html`<span>${own.length}</span>`}</div>${last.length ? html`<ul class="list">${last.map(recentRow)}</ul>` : html`<p class="muted">${t('Each gift shows here after you save it.')}</p>`}</section></div></div>`;
}

// ---------- the register and the totals ----------
let side = 'all', how = 'all', at = 'all', find = '';
const total = (gs) => gs.reduce((t_, g) => t_ + num(g.data.amount), 0), moneyIn = (gs, h) => total(gs.filter((g) => g.data.how === h || (h === 'cash' && !MONEY.includes(g.data.how) && num(g.data.amount) > 0)));
const sideOf = (g) => SIDES[g.data.side] ? g.data.side : 'both';
function filtered(all) { const q = plain(find).toLowerCase(); return all.filter((g) => (side === 'all' || sideOf(g) === side) && (how === 'all' || (g.data.how || 'gift') === how) && (at === 'all' || (g.data.ceremony || '') === at) && (!q || `${g.data.from} ${g.data.what || ''} ${g.data.receivedBy || ''}`.toLowerCase().includes(q))); }
function book() {
  const all = register(), seen = filtered(all), places = [...new Set(all.map((g) => g.data.ceremony || ''))].filter((id) => ceremonyName(id));
  if (at !== 'all' && !places.includes(at)) at = 'all';
  if (!all.length) return ui.empty({ picture: 'gifts', title: t('Nothing is written down yet'), text: t('Gifts you write down show here, with the totals of each side.'), action: { label: t('Write the first one'), act: 'tab', id: 'write' } });
  const filter = (id, label, value, options) => html`<div class="field" style="margin:0;${id === 'at' && innerWidth < 700 ? 'grid-column:1/-1' : ''}"><label for="${id}">${label}</label><select id="${id}" data-change="${id}">${options.map(([k, l]) => html`<option value="${k}" ${k === value && 'selected'}>${l}</option>`)}</select></div>`;
  return html`<div class="field"><label for="g-find">${t('Find a name or a gift')}</label><div class="search">${icon('search', 22)}<input type="search" id="g-find" data-change="find" value="${find}" autocomplete="off"></div></div>
    <div class="grid2 auto">${filter('side', t('Side'), side, [['all', t('Both sides')], ['bride', SIDES.bride], ['groom', SIDES.groom], ['both', t('Shared')]])}${filter('how', t('Given as'), how, [['all', t('Everything')], ...HOW])}${places.length > 0 && filter('at', t('Ceremony'), at, [['all', t('All ceremonies')], ...places.map((id) => [id, ceremonyName(id)])])}</div>
    <section><div class="h2row"><h2>${tn('{n} gift', '{n} gifts', seen.length)}</h2>${total(seen) > 0 && html`<b class="num">${fmt.inr(total(seen))}</b>`}</div>${seen.length ? html`<ul class="list">${seen.map(recentRow)}</ul>` : html`<p class="muted">${t('Nothing matches that.')}</p>`}</section>
    <div class="actions"><button class="btn ghost" type="button" data-act="file">${icon('download', 20)}${t('Download')}</button><a class="btn ghost" href="/gifts">${icon('heart', 20)}${t('Thank-yous')}</a></div>`;
}
function sums() {
  const all = register(), cols = ['bride', 'groom', 'both'].filter((s) => s !== 'both' || all.some((g) => sideOf(g) === 'both')), of = (s) => all.filter((g) => sideOf(g) === s), thanked = all.filter((g) => g.data.thanked).length;
  if (!all.length) return book();
  const lines = [...MONEY.map((h) => [howName(h), (gs) => moneyIn(gs, h), fmt.inr]), [t('Gold or silver'), (gs) => gs.filter((g) => g.data.how === 'gold or silver').length, String], [t('Gifts'), (gs) => gs.filter((g) => (g.data.how || 'gift') === 'gift').length, String]].filter(([, f]) => f(all) > 0);
  const th = 'text-align:right;padding:12px 0 12px 10px;font-weight:500;font-size:var(--f14);color:var(--grey);vertical-align:bottom', td = 'text-align:right;padding:12px 0 12px 10px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums;overflow-wrap:anywhere', left = 'text-align:left;padding:12px 0;border-top:1px solid var(--line);font-weight:500';
  const split = (title, keyOf, none) => { const m = new Map(); for (const g of all.filter((x) => num(x.data.amount) > 0)) { const k = keyOf(g) || none, seen = [...m.keys()].find((x) => same(x, k)) || k; m.set(seen, [...(m.get(seen) || []), g]); } const rows = [...m].sort((a, b) => total(b[1]) - total(a[1])); return rows.length > 0 && html`<section><h2>${title}</h2><ul class="list">${rows.map(([k, gs]) => html`<li>${ui.row({ title: k, sub: MONEY.map((h) => moneyIn(gs, h) > 0 && `${howName(h)} ${fmt.inr(moneyIn(gs, h))}`).filter(Boolean).join(', '), right: html`<b class="num">${fmt.inr(total(gs))}</b>` })}</li>`)}</ul></section>`; };
  return html`<div class="cols"><div><section class="panel"><p><b class="num" style="font-size:var(--f36);line-height:1.1">${fmt.inr(total(all))}</b><span class="sub">${tn('in cash, UPI and cheques, from {n} gift', 'in cash, UPI and cheques, from {n} gifts', all.length)}</span></p></section>
      <section><h2>${t('By side')}</h2><table style="width:100%;border-collapse:collapse;table-layout:fixed"><thead><tr><td></td>${cols.map((s) => html`<th scope="col" style="${th}">${SIDES[s]}</th>`)}</tr></thead><tbody>${lines.map(([l, f, say]) => html`<tr><th scope="row" style="${left}">${l}</th>${cols.map((s) => html`<td style="${td}">${say(f(of(s)))}</td>`)}</tr>`)}<tr><th scope="row" style="${left};font-weight:600">${t('Money')}</th>${cols.map((s) => html`<td style="${td};font-weight:600">${fmt.inr(total(of(s)))}</td>`)}</tr></tbody></table></section></div>
    <div>${split(t('Who has the money'), (g) => plain(g.data.receivedBy), t('Not written'))}${split(t('By ceremony'), (g) => ceremonyName(g.data.ceremony), t('No ceremony'))}
      <section><h2>${t('Thank-yous')}</h2>${ui.bar(thanked / all.length * 100, 'thin')}<p class="muted" style="margin-block:8px">${t('{done} of {total} thanked', { done: thanked, total: all.length })}</p><a class="btn ghost" href="/gifts">${icon('heart', 20)}${t('Open the thank-you list')}</a></section></div></div>`;
}
function exportAll() {
  const rows = register().reverse().map((g) => [g.data.from, SIDES[sideOf(g)], howName(g.data.how) || t('Gift'), num(g.data.amount) || '', g.data.what || '', ceremonyName(g.data.ceremony), g.data.receivedBy || '', get(g.data.guest)?.data.name || '', g.data.thanked ? t('Yes') : t('No'), g.data.notes || '']);
  return saveFile(`gift-register-${fmt.today()}.csv`, csv([[t('From'), t('Side'), t('Given as'), t('Amount in rupees'), t('Gift'), t('Ceremony'), t('Received by'), t('Guest list name'), t('Thanked'), t('Notes')], ...rows]));
}

// ---------- the desk works by itself, so a fast typist never waits for the page to be drawn ----------
function wire(root) {
  const f = root.querySelector('#desk'); if (!f) return;
  const from = f.elements.from, amount = f.elements.amount, what = f.elements.what, names = f.querySelector('[data-names]'), known = f.querySelector('[data-known]'), ideas = f.querySelector('[data-ideas]'), howNow = () => f.querySelector('[name=how]:checked').value;
  const bar = f.querySelector('[data-savebar]'), nav = document.getElementById('nav'); bar.style.setProperty('--below', nav && !nav.hidden && innerWidth < 900 ? `${nav.offsetHeight}px` : '0px');
  const err = (el) => { el.removeAttribute('aria-invalid'); const e = el.closest('.field').querySelector('.err'); if (e) e.textContent = ''; };
  const look = () => {
    const found = d.guest ? [] : matches(d.from).filter((g) => !same(g.data.name, d.from) || matches(d.from).length > 1 || !d.guest), before = already();
    names.innerHTML = html`${found.map((g) => html`<button type="button" data-guest="${g.id}">${avatar(g.data.name, 28)}${g.data.name}</button>`)}`; names.hidden = !found.length; from.setAttribute('aria-expanded', String(!!found.length));
    known.textContent = [d.guest && t('On your guest list.'), before && before.length && t('Already written down: {list}.', { list: before.slice(0, 3).map((g) => num(g.data.amount) ? `${fmt.inr(g.data.amount)} ${howName(g.data.how)}` : giftText(g)).join('; ') })].filter(Boolean).join(' '); known.hidden = !known.textContent;
  };
  const kind = () => { const h = howNow(), cash = MONEY.includes(h); f.querySelector('[data-cash]').hidden = !cash; f.querySelector('[data-thing]').hidden = cash; const keys = f.querySelector('.keys'), to = cash && keys ? keys : bar, save = f.querySelector('[type=submit]'); if (save.parentElement !== to) to.append(save); bar.hidden = to !== bar; ideas.innerHTML = html`${(h === 'gift' ? [t('Saree'), t('Silver item'), t('Home item'), t('Gift card'), t('Closed box')] : [t('Gold coin'), t('Silver coin'), t('Ring'), t('Chain'), t('Bangles')]).map((x) => html`<button type="button" data-idea="${x}">${x}</button>`)}`; };
  const setAmount = (v) => { d.amount = digits(v); amount.value = commas(d.amount); err(amount); };
  look(); kind();
  f.addEventListener('input', (e) => {
    if (e.target === from) { d.from = from.value; d.guest = ''; err(from); look(); }
    if (e.target === amount) setAmount(amount.value);
    if (e.target === what) { d.what = what.value; err(what); }
  });
  f.addEventListener('change', (e) => { if (e.target.name === 'side') setDesk({ side: e.target.value }); if (e.target.name === 'how') { setDesk({ how: e.target.value }); kind(); } });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === from) { e.preventDefault(); from.blur(); (MONEY.includes(howNow()) ? amount : what).focus(); } });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button'), t_ = b?.dataset; if (!t_) return;
    if (t_.key) { const next = t_.key === 'back' ? d.amount.slice(0, -1) : d.amount + t_.key; setAmount(next); navigator.vibrate?.(5); }
    if (t_.sum) setAmount(t_.sum);
    if (t_.idea) { what.value = d.what = t_.idea; err(what); }
    if (t_.guest) { const g = guests().find((x) => x.id === t_.guest); if (!g) return; d.from = from.value = g.data.name; d.guest = g.id; if (g.data.side && g.data.side !== 'both') { f.querySelector(`[name=side][value=${g.data.side}]`).checked = true; setDesk({ side: g.data.side }); } err(from); look(); from.blur(); if (matchMedia('(pointer:fine)').matches) (MONEY.includes(howNow()) ? amount : what).focus(); }
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); e.stopPropagation();
    const h = howNow(), cash = MONEY.includes(h), errors = {}, s = desk();
    if (!plain(d.from)) errors.from = t('Please write who gave it');
    if (cash && !(num(d.amount) > 0)) errors.amount = t('Please write the amount');
    if (!cash && !plain(d.what)) errors.what = t('Please write what they gave');
    if (Object.keys(errors).length) return showErrors(f, errors);
    const exact = d.guest ? [] : guests().filter((g) => same(g.data.name, d.from)), was = fix && waiting().find((x) => x.id === fix), old = fix && register().find((x) => x.id === fix), id = fix || uuid();
    const { data, errors: wrong } = clean('gift', { ...old?.data, from: plain(d.from), guest: d.guest || (exact.length === 1 ? exact[0].id : ''), how: h, amount: cash ? num(d.amount) : '', what: cash ? '' : plain(d.what), side: f.querySelector('[name=side]:checked').value, ceremony: s.ceremony, receivedBy: plain(s.by) });
    if (Object.keys(wrong).length) return showErrors(f, wrong);
    // A correction may reach a gift that was already sent, so it is marked as one.
    if (!keep({ id, data, at: was?.at || Date.now(), ...(fix && (!was || was.tried || was.fix) ? { fix: true } : {}) })) return toast(t('This phone has no room to keep the entry. Please write it on paper for now.'));
    const corrected = !!fix; fix = null;
    say(id, corrected ? t('{name} is corrected', { name: data.from }) : cash ? t('{name}, {amount} saved', { name: data.from, amount: fmt.inr(data.amount) }) : t('{name} saved', { name: data.from })); done(); send();
  });
  function done() {
    d = fresh(); for (const el of [from, amount, what]) { el.value = ''; el.defaultValue = ''; }
    refresh(); setTimeout(() => { const next = document.getElementById('g-from'); next?.focus({ preventScroll: true }); next?.closest('form').scrollIntoView({ block: 'nearest' }); if (scrollY > 200) scrollTo(0, 0); }, 60);
  }
}
// The last entry is said at the top of the desk, not in a message at the bottom that would lie over the Save button.
let said = null, saidTimer;
function say(id, text) { said = { id, text }; clearTimeout(saidTimer); saidTimer = setTimeout(() => { said = null; refresh(); }, 9000); }
function undo(id) {
  const e = box().find((x) => x.id === id);
  if (e && !e.tried) store.set(keyOf(id), null); else keep({ id, gone: true, tried: true, at: Date.now() });   // it may already be on the server, so take it back there too
  landed.delete(id); if (table) { table.mine = table.mine.filter((g) => g.id !== id); keepTable(); }
  refresh(); send();
}
function held(id) {   // an entry that is still on this phone, or one of a helper's own
  const e = register().find((x) => x.id === id); if (!e) return;
  const g = e.data;
  sheet({ title: g.from, body: html`<p>${[howName(g.how), num(g.amount) > 0 && fmt.inr(g.amount), g.what, ceremonyName(g.ceremony)].filter(Boolean).join(', ')}</p>${(e.bad || e.wait) && html`<p class="notice ${e.bad && 'bad'}" style="margin-top:12px">${e.bad ? `${e.bad} ${t('It is still kept on this phone.')}` : t('This is kept on this phone. It goes to the shared register by itself when there is internet.')}</p>`}`, foot: html`<button class="btn ghost" type="button" data-drop>${t('Delete')}</button><button class="btn" type="button" data-fix>${t('Correct it')}</button>`,
    onReady(root, close) {
      root.querySelector('[data-drop]').onclick = async () => { if (await confirmSheet({ title: t('Delete this entry?'), body: t('{name} will not be in the register.', { name: g.from }), yes: t('Delete') })) { close(); undo(id); } };
      root.querySelector('[data-fix]').onclick = () => { said = null; fix = id; d = { from: g.from, guest: g.guest || '', amount: digits(g.amount), what: g.what || '' }; setDesk({ side: g.side || 'both', how: g.how || 'gift', ceremony: g.ceremony || '', by: g.receivedBy || '', day: fmt.today() }); tab = 'write'; close(); refresh(); scrollTo(0, 0); };
    } });
}
function setup() {
  const s = desk(), all = ceremonies();
  sheet({ title: t('At this table'), body: html`<form novalidate id="desk-set">${all.length > 0 && ui.field({ type: 'pick', name: 'ceremony', label: t('Ceremony'), value: s.ceremony, optional: true, blank: t('Not for one ceremony'), options: all.map((c) => [c.id, c.data.localName || c.data.name, c.data.date ? fmt.date(c.data.date) : '']) })}${ui.field({ name: 'by', label: t('Received by'), value: s.by, people: true, max: 160, hint: t('Who keeps the envelopes. The totals show how much each person has.') })}</form>`, foot: html`<button class="btn" type="submit" form="desk-set">${t('Save')}</button>`,
    onReady(root, close) { const f = root.querySelector('form'); fields.wire(f); f.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); setDesk({ ceremony: fields.value(f, 'ceremony') || '', by: plain(fields.value(f, 'by')), day: fmt.today() }); close(); refresh(); }); } });
}

let person = '', opened = false;
export default {
  title: t('Gift register'),
  render() {
    if (person !== mine()) { person = mine(); d = fresh(); fix = null; table = null; landed.clear(); side = how = at = 'all'; find = ''; tab = 'write'; opened = false; }
    const head = ui.head({ title: t('Gift register'), back: canEdit() ? '/gifts' : '/' });
    if (!may()) return html`${head}<main>${ui.empty({ picture: 'lock', title: t('You are not at the gift table'), text: t('Ask the admin to let you write gifts down.'), action: { label: t('Go home'), href: '/' } })}</main>`;
    const wait = waiting(), bad = wait.filter((e) => e.bad), offline = document.getElementById('offline')?.hidden === false || !navigator.onLine;
    if (!full()) tab = 'write';
    return html`${head}<main>${full() && ui.tabs([['write', t('Write down')], ['list', t('Register')], ['sums', t('Totals')]], tab, 'tab')}
      ${(wait.length > 0 || offline) && html`<p class="notice ${bad.length && 'bad'}" role="status">${bad.length ? tn('{n} entry could not be saved. Tap it below to see why.', '{n} entries could not be saved. Tap it below to see why.', bad.length) : wait.length ? tn('{n} entry is kept on this phone and will be sent by itself.', '{n} entries are kept on this phone and will be sent by themselves.', wait.length) : t('No internet. Keep writing: gifts are kept on this phone and sent later.')}${wait.length > 0 && !offline && html` <button class="btn link small" type="button" data-act="push">${bad.length ? t('Try again') : t('Send now')}</button>`}</p>`}
      ${tab === 'list' ? book() : tab === 'sums' ? sums() : write()}</main>`;
  },
  after(root) { wire(root); if (!opened && may()) { opened = true; send(); return openTable(); } },
  actions: {
    tab: (el) => { tab = el.dataset.id; }, setup, held: (el) => held(el.dataset.id), file: exportAll,
    side: (el) => { side = el.value; }, how: (el) => { how = el.value; }, at: (el) => { at = el.value; }, find: (el) => { find = el.value; },
    unsay() { const id = said?.id; said = null; if (id) undo(id); },
    stopFix() { fix = null; d = fresh(); for (const el of document.querySelectorAll('#desk input:not([type=radio])')) { el.value = ''; el.defaultValue = ''; } },
    async push() { for (const e of waiting()) if (e.bad) keep({ ...e, bad: undefined }); await send(); if (waiting().some((e) => !e.bad)) toast(t('Not sent yet. Everything is safe on this phone.')); },
  },
};
