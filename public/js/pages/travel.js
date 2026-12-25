// Who arrives and leaves, when, and who picks them up. "Reached" can be tapped with no signal and is sent later.
import { S, api, avatar, canEdit, fields, fmt, form, get, go, html, icon, list, photoStrip, refresh, saveMany, sheet, showErrors, store, sync, toast, ui, whatsapp } from '../core.js';
import { label, listText, t, tn } from '../i18n.js';
import { cell, linkFor, niceNumber, people, plainText, saveFile } from './guests.js';

const and = (names) => listText(names.filter(Boolean));
const view = { tab: 'arriving' };
let seen = null;   // the journey that is open
const MODE = { train: [t('Train'), 'train'], flight: [t('Flight'), 'plane'], bus: [t('Bus'), 'car'], car: [t('Car'), 'car'], other: [t('Other'), 'pin'] };
const STATES = [['planned', t('Planned')], ['on the way', t('On the way')], ['reached', t('Reached')]];

// ---------- changes made with no signal ----------
let sending = false;
const key = () => `door:trip:${S.wid}:${S.user?.id}`;
const box = () => { try { return JSON.parse(store.get(key())) || {}; } catch { return {}; } };
const setBox = (b) => store.set(key(), Object.keys(b).length ? JSON.stringify(b) : null);
async function flush() {
  const b = box(), wid = S.wid, rows = Object.entries(b).map(([id, data]) => ({ id, data }));
  if (sending || !wid || !S.user || !rows.length) return null;
  sending = true;
  let ok = false;
  try { await api('PATCH', `/weddings/${wid}/items`, { items: rows }); ok = true; await sync(); } catch (e) {
    if (e.status === 0) return false;
    if (e.status === 404 && rows.length > 1) { for (const r of rows) if (!get(r.id)) delete b[r.id]; setBox(b); return false; }   // someone deleted one of them
    ok = true; toast(e.message);
  } finally {
    sending = false;
    if (ok && wid === S.wid) { const now = box(); for (const r of rows) if (JSON.stringify(now[r.id]) === JSON.stringify(r.data)) delete now[r.id]; setBox(now); refresh(); }
  }
  return ok;
}
addEventListener('online', () => setTimeout(flush, 900));
setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 25000);
async function mark(id, data) {
  const b = box(); b[id] = { ...b[id], ...data }; setBox(b); refresh();
  if ((await flush()) === false) toast(t('Saved on this phone. It is sent when there is a signal.'));
}

// ---------- words ----------
const trips = () => { const b = box(); return list('trip').map((it) => ({ ...it, ...b[it.id] })).sort((a, c) => (a.date || '9').localeCompare(c.date || '9') || (a.time || '99').localeCompare(c.time || '99')); };
const old = (it) => !!it.date && it.date < fmt.today(), sum = (all) => all.reduce((n, it) => n + (it.people || 1), 0);
const guestOf = (it) => { const g = it.guest && get(it.guest); return g?.kind === 'guest' ? g : null; };
const phoneOf = (it) => guestOf(it)?.phone || '';
const by = (it) => [MODE[it.mode]?.[0] || t('Journey'), it.number].filter(Boolean).join(' ');
const hasGone = (it) => (it.way === 'leaving' ? t('{name} left', { name: it.name }) : t('{name} reached', { name: it.name }));
const open = (it) => it.pickup && !it.driver && it.status !== 'reached';
const couple = () => and([S.wedding?.bride, S.wedding?.groom]);
const dayName = (d) => { const n = fmt.daysTo(d); return n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : fmt.date(d); };
const drivers = (all) => { const m = new Map(); for (const it of all) if (it.driver) { const k = plainText(it.driver).trim(); if (!m.has(k)) m.set(k, { name: it.driver, phone: '', vehicle: '', trips: [] }); const x = m.get(k); x.phone ||= it.driverPhone || ''; x.vehicle ||= it.vehicle || ''; x.trips.push(it); } return [...m.values()].sort((a, b) => a.name.localeCompare(b.name)); };
// "Bus KA 01" and the place, for a line in a message
const journeyOf = (it) => [by(it), it.place].filter(Boolean).join(', ');
const forDriver = (d) => `*${d.trips.some((it) => it.way !== 'leaving') ? t('Pickups for the wedding of {couple}', { couple: couple() }) : t('Drops for the wedding of {couple}', { couple: couple() })}*\n\n${d.trips.map((it) => [`*${[it.date ? fmt.date(it.date) : t('Day to be told'), fmt.time(it.time)].filter(Boolean).join(', ')}*`, `${it.name}, ${people(it.people || 1)}`,
  it.way === 'leaving' ? t('Drop for {journey}', { journey: journeyOf(it) }) : t('Coming by {journey}', { journey: journeyOf(it) }), phoneOf(it) && t('Phone: {phone}', { phone: niceNumber(phoneOf(it)) }),
  guestOf(it)?.room && (it.way === 'leaving' ? t('Pick them up from: {room}', { room: guestOf(it).room }) : t('Take them to: {room}', { room: guestOf(it).room }))].filter(Boolean).join('\n')).join('\n\n')}`;
function driverLine(it) {
  const slots = { driver: it.driver, place: it.place || t('the station'), date: fmt.date(it.date), time: fmt.time(it.time) }, off = it.way === 'leaving';
  if (it.date && it.time) return off ? t('{driver} will take you to {place} on {date}, {time}.', slots) : t('{driver} will meet you at {place} on {date}, {time}.', slots);
  if (it.date) return off ? t('{driver} will take you to {place} on {date}.', slots) : t('{driver} will meet you at {place} on {date}.', slots);
  if (it.time) return off ? t('{driver} will take you to {place}, {time}.', slots) : t('{driver} will meet you at {place}, {time}.', slots);
  return off ? t('{driver} will take you to {place}.', slots) : t('{driver} will meet you at {place}.', slots);
}
const forGuest = (it) => [t('Dear {name},', { name: it.name }), it.driver ? [driverLine(it), it.driverPhone && t('Phone: {phone}', { phone: niceNumber(it.driverPhone) }), it.vehicle && t('Vehicle: {vehicle}', { vehicle: it.vehicle })].filter(Boolean).join('\n') : t('We have noted your journey: {journey}.', { journey: [journeyOf(it), fmt.date(it.date), fmt.time(it.time)].filter(Boolean).join(', ') }),
  guestOf(it)?.room && it.way !== 'leaving' && t('Your room: {room}', { room: guestOf(it).room }), t('Have a safe journey.')].filter(Boolean).join('\n\n');

function state(it) {
  if (it.status === 'reached') return ui.chip(it.way === 'leaving' ? t('Left') : t('Reached'), 'leaf');
  if (it.status === 'on the way') return ui.chip(t('On the way'), 'sand');
  return it.pickup && !it.driver ? ui.chip(t('Needs a driver'), 'sand') : it.driver ? html`<span class="muted">${it.driver.split(' ')[0]}</span>` : null;
}
const row = (it, tick) => { const clock = fmt.time(it.time), h = /\d[\d:.]*/.exec(clock)?.[0] || '', ap = clock.replace(h, '').trim(), ask = tick && it.status !== 'reached' && canEdit(); return html`<li class="flex">${ui.row({ lead: html`<span style="width:56px;flex:none"><b class="num" style="display:block;font-size:var(--f20);line-height:1.1;font-weight:400">${h || icon(MODE[it.mode]?.[1] || 'pin', 24)}</b>${ap && html`<span class="sub" style="margin:0">${ap}</span>`}</span>`, title: it.name, sub: [people(it.people || 1), by(it), it.place, ask && (it.driver ? t('{driver} drives', { driver: it.driver }) : it.pickup && t('needs a driver'))].filter(Boolean).join(', '), right: ask ? null : state(it), href: `/travel?trip=${it.id}` })}
  ${ask && html`<button class="btn soft small" type="button" data-act="reached" data-id="${it.id}" aria-label="${hasGone(it)}">${it.way === 'leaving' ? t('Left') : t('Reached')}</button>`}</li>`; };
function days(all) {
  const by = new Map(); for (const it of all) { const k = it.date || ''; by.set(k, [...(by.get(k) || []), it]); }
  return [...by].map(([d, ts]) => html`<section><div class="h2row"><h2>${d ? dayName(d) : t('No date yet')}</h2><span>${people(sum(ts))}</span></div><ul class="list">${ts.map((it) => row(it, d && fmt.daysTo(d) <= 0))}</ul></section>`);
}

// ---------- giving a driver ----------
function driverSheet(all, on, was = {}) {
  const known = drivers(trips()), s = sheet({ title: t('Who will drive?'), page: true, body: html`<form id="drv-f" class="form-body narrow" novalidate>
      ${known.length > 0 && html`<div class="field"><span class="label">${t('Someone you already have')}</span><div class="quick">${known.map((k, i) => html`<button type="button" data-known="${i}">${avatar(k.name, 28)}${k.name}</button>`)}</div></div>`}
      ${ui.field({ type: 'text', name: 'driver', label: t('Driver’s name'), value: was.driver, max: 160 })}
      <div class="two">${ui.field({ type: 'phone', name: 'driverPhone', label: t('Driver’s phone'), value: was.driverPhone, optional: true })}${ui.field({ type: 'text', name: 'vehicle', label: t('Vehicle'), value: was.vehicle, optional: true, max: 60, hint: t('Such as white Innova, KA 09 1234') })}</div>
      ${all.length > 1 && html`<fieldset class="field"><legend>${t('Which journeys?')}</legend><div class="checks">${all.map((it) => html`<label class="check"><input type="checkbox" name="t" value="${it.id}" ${on.includes(it.id) ? 'checked' : ''}><span>${it.name}, ${people(it.people || 1)}<small>${[it.date && dayName(it.date), fmt.time(it.time), by(it), it.place].filter(Boolean).join(', ')}</small></span></label>`)}</div><span class="err" data-none></span></fieldset>`}</form>`,
    foot: html`<button class="btn" type="submit" form="drv-f">${t('Save driver')}</button>` }), f = s.root.querySelector('form');
  fields.wire(f);
  f.addEventListener('click', (e) => { const k = known[e.target.closest('[data-known]')?.dataset.known]; if (k) { f.elements.driver.value = k.name; f.elements.driverPhone.value = k.phone ? niceNumber(k.phone) : ''; f.elements.vehicle.value = k.vehicle; f.elements.driverPhone.dispatchEvent(new Event('input', { bubbles: true })); } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const data = Object.fromEntries(['driver', 'driverPhone', 'vehicle'].map((k) => [k, fields.value(f, k) || null])), ids = all.length > 1 ? [...f.querySelectorAll('[name=t]:checked')].map((x) => x.value) : on, none = f.querySelector('[data-none]');
    if (none) none.textContent = '';
    if (!data.driver) return showErrors(f, { driver: t('Write the driver’s name') });
    if (!ids.length) { none.textContent = t('Choose at least one journey'); return; }
    const b = s.root.querySelector('.sheet-foot .btn'); b.disabled = true;
    if (await saveMany(ids.map((id) => ({ id, data: { ...data, pickup: true } })))) { s.close(); toast(t('{driver} will drive {name}', { driver: data.driver, name: ids.length === 1 ? all.find((it) => it.id === ids[0]).name : tn('{n} family', '{n} families', ids.length) })); } else b.disabled = false;
  });
}

// ---------- pages ----------
const gone = () => html`${ui.head({ title: t('Journey'), back: '/travel' })}<main>${ui.empty({ picture: 'travel', title: t('This journey is not here'), text: t('Someone in the family may have deleted it.'), action: { label: t('See all journeys'), href: '/travel' } })}</main>`;
function one(id) {
  const it = trips().find((x) => x.id === id);
  if (!it) { if (seen === id) { seen = null; queueMicrotask(() => go('/travel', { replace: true })); } return gone(); }   // deleted just now: back to the list
  seen = id;
  const g = guestOf(it), may = canEdit(), left = it.way === 'leaving';
  return html`${ui.head({ title: it.name, sub: `${left ? t('Leaving') : t('Arriving')}, ${people(it.people || 1)}`, back: '/travel', action: { icon: 'edit', label: t('Change this journey'), act: 'edit', id } })}<main><div class="cols"><div>
      <section class="panel"><div class="flex" style="gap:16px;align-items:flex-start">${ui.picture(it.mode === 'flight' ? 'plane' : it.mode === 'train' ? 'train' : 'travel')}<div class="grow"><p class="num" style="font-size:var(--f28);line-height:1.15">${it.date ? dayName(it.date) : t('No date yet')}${it.time && html`<br>${fmt.time(it.time)}`}</p><p style="margin-top:6px">${[by(it), it.place].filter(Boolean).join(', ')}</p></div></div>
        ${it.place && html`<a class="btn ghost small" href="https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: it.place })}" target="_blank" rel="noopener noreferrer">${icon('pin', 20)}${t('Open the map')}</a>`}</section>
      ${may && html`<section><h2>${t('Where are they now?')}</h2>${ui.tabs(left ? [['planned', t('Planned')], ['on the way', t('On the way')], ['reached', t('Left')]] : STATES, it.status || 'planned', 'state')}</section>`}
      <section><h2>${left ? t('Drop') : t('Pickup')}</h2>${it.driver ? html`<ul class="list"><li class="flex">${ui.row({ lead: avatar(it.driver, 44), title: it.driver, sub: [it.vehicle, it.driverPhone && niceNumber(it.driverPhone)].filter(Boolean).join(', ') || t('Driver') })}${it.driverPhone && html`<button class="icon-btn" type="button" data-act="app-call" data-id="${it.driverPhone}" aria-label="${t('Call {driver}', { driver: it.driver })}">${icon('phone', 22)}</button>`}</li></ul>
          <div class="actions"><button class="btn small" type="button" data-act="toDriver" data-id="${id}">${icon('chat', 20)}${t('Tell the driver')}</button>${may && html`<button class="btn ghost small" type="button" data-act="driver" data-id="${id}">${t('Change driver')}</button>`}</div>`
        : html`<p>${it.pickup ? (left ? t('They need a drop. No driver yet.') : t('They need a pickup. No driver yet.')) : left ? t('They did not ask for a drop.') : t('They did not ask for a pickup.')}</p>${may && html`<button class="btn ${it.pickup ? '' : 'ghost'} wide" type="button" data-act="driver" data-id="${id}">${icon('car', 22)}${t('Give a driver')}</button>`}`}</section>
    </div><div>
      ${g ? html`<section><h2>${t('Guest')}</h2><ul class="list"><li class="flex">${ui.row({ lead: avatar(g.name, 44), title: g.name, sub: g.phone ? niceNumber(g.phone) : t('No phone number yet'), href: `/guest/${g.id}` })}${g.phone && html`<button class="icon-btn" type="button" data-act="app-call" data-id="${g.phone}" aria-label="${t('Call {name}', { name: g.name })}">${icon('phone', 22)}</button>`}</li>
          <li>${ui.row({ lead: ui.picture('rooms'), title: g.room || (g.stay ? t('Needs a room') : t('No room needed')), sub: t('Hotel and room'), right: may && icon('next', 20), ...(may && { act: 'room', id: g.id }) })}</li></ul></section>` : html`<p class="muted">${t('This journey is not linked to a guest.')} ${may ? t('Tap the pencil to choose one, and their phone and room show here.') : ''}</p>`}
      <button class="btn ghost wide" type="button" data-act="toGuest" data-id="${id}">${icon('chat', 20)}${g ? t('Send these details to the guest') : t('Send these details to them')}</button>
      ${it.notes && html`<section><h2>${t('Notes')}</h2><p style="white-space:pre-line">${it.notes}</p></section>`}
      ${S.photos && html`<section><h2>${t('Tickets and photos')}</h2>${photoStrip(id, { add: true }) || html`<p class="muted">${t('No photos yet.')}</p>`}</section>`}</div></div></main>`;
}
function pickups(all) {
  const live = all.filter((it) => !old(it)), need = live.filter(open), known = drivers(live);
  if (!need.length && !known.length) return ui.empty({ picture: 'travel', title: t('No pickups yet'), text: t('When a journey says "Needs a pickup", it shows here until it has a driver.'), action: canEdit() && { label: t('Add a journey'), act: 'add' } });
  return html`${need.length > 0 && html`<section><div class="h2row"><h2>${t('No driver yet')}</h2><span>${people(sum(need))}</span></div><ul class="list">${need.map((it) => html`<li>${ui.row({ lead: ui.picture(it.mode === 'flight' ? 'plane' : it.mode === 'train' ? 'train' : 'travel'), title: it.name, sub: [it.date ? dayName(it.date) : t('No date'), fmt.time(it.time), it.place, people(it.people || 1), it.way === 'leaving' && t('leaving')].filter(Boolean).join(', '), right: icon('next', 20), href: `/travel?trip=${it.id}` })}</li>`)}</ul>${canEdit() && html`<button class="btn wide" type="button" data-act="give">${icon('car', 22)}${t('Give a driver')}</button>`}</section>`}
    ${known.map((d) => html`<section><div class="flex">${avatar(d.name, 48)}<div class="grow"><h2>${d.name}</h2><p class="muted small">${d.vehicle || (d.phone ? niceNumber(d.phone) : t('No phone number'))}</p></div>${d.phone && html`<button class="icon-btn" type="button" data-act="app-call" data-id="${d.phone}" aria-label="${t('Call {name}', { name: d.name })}">${icon('phone', 22)}</button>`}</div>
      <ul class="list">${d.trips.map((it) => html`<li>${ui.row({ title: it.name, sub: [it.date ? dayName(it.date) : t('No date'), fmt.time(it.time), it.place, people(it.people || 1), it.way === 'leaving' && t('leaving')].filter(Boolean).join(', '), right: it.status === 'reached' ? ui.chip(t('Reached'), 'leaf') : icon('next', 20), href: `/travel?trip=${it.id}` })}</li>`)}</ul>
      <button class="btn ghost wide" type="button" data-act="share" data-id="${plainText(d.name).trim()}">${icon('chat', 20)}${t('Send {name} this list', { name: d.name.split(' ')[0] })}</button></section>`)}`;
}
const unknown = (all) => list('guest').filter((g) => g.status === 'coming' && (g.stay || g.room || g.travel) && !all.some((it) => it.guest === g.id && it.way !== 'leaving'));

export default {
  title: (p) => (p?.q?.trip && get(p.q.trip)?.name) || t('Travel and pickups'),
  render({ q = {}, id } = {}) {
    if (q.trip || id) return one(q.trip || id);
    const all = trips(), inn = all.filter((it) => it.way !== 'leaving'), next = inn.filter((it) => !old(it)), need = all.filter((it) => !old(it) && open(it)), ask = unknown(all), waiting = Object.keys(box()).length;
    const head = html`${ui.head({ title: t('Travel'), sub: t('Who comes when'), action: { label: t('Add a journey'), act: 'add' } })}`;
    const asks = ask.length > 0 && html`<section><h2>${t('When do they arrive?')}</h2><p class="muted">${t('These families are coming from away, and we do not have their journey yet.')}</p><ul class="list">${ask.slice(0, 20).map((g) => html`<li class="flex">${ui.row({ lead: avatar(g.name, 44), title: g.name, sub: g.travel || t('Not told yet'), act: 'addFor', id: g.id })}<button class="btn soft small" type="button" data-act="ask" data-id="${g.id}" aria-label="${t('Ask {name} on WhatsApp', { name: g.name })}">${t('Ask')}</button></li>`)}</ul>${ask.length > 20 && html`<p class="muted small">${t('And {n} more.', { n: ask.length - 20 })}</p>`}</section>`;
    if (!all.length) return html`${head}<main>${ui.empty({ picture: 'travel', title: t('No journeys yet'), text: t('Add a train or flight. Guests can also tell you theirs from their invitation link.'), action: canEdit() && !ask.length && { label: t('Add a journey'), act: 'add' } })}${asks}</main>`;
    const mine = view.tab === 'pickup' ? [] : all.filter((it) => (it.way === 'leaving' ? 'leaving' : 'arriving') === view.tab), before = mine.filter(old);
    return html`${head}<main>
      ${waiting > 0 && html`<p class="notice" role="status" style="background:var(--due);color:var(--due-text)">${tn('{n} change is safe on this phone and will be sent when there is a signal.', '{n} changes are safe on this phone and will be sent when there is a signal.', waiting)}</p>`}
      <div class="nums"><div><b>${sum(next)}</b>${t('arriving')}</div><div><b>${sum(inn.filter((it) => it.status === 'reached'))}</b>${t('reached')}</div><div><b>${sum(need)}</b>${t('need a driver')}</div></div>
      ${ui.tabs([['arriving', t('Arriving')], ['leaving', t('Leaving')], ['pickup', t('Pickups')]], view.tab, 'tab')}
      <div class="cols"><div>${view.tab === 'pickup' ? pickups(all) : mine.length ? html`${days(mine.filter((it) => !old(it)))}${before.length > 0 && html`<details class="more"><summary><span>${t('Earlier')}</span><small>${tn('{n} journey', '{n} journeys', before.length)}</small></summary>${days(before)}</details>`}` : ui.empty({ picture: 'travel', title: view.tab === 'leaving' ? t('No one leaving yet') : t('No one arriving yet'), text: view.tab === 'leaving' ? t('Add return trains and flights, so no one has to look for a taxi.') : t('Add a train, flight, bus or car.'), action: canEdit() && { label: t('Add a journey'), act: 'add' } })}</div>
      <div>${asks}<section><h2>${t('Take it with you')}</h2><button class="btn ghost wide no-print" type="button" data-act="csv">${icon('download', 20)}${t('Save as a spreadsheet')}</button></section></div></div></main>`;
  },
  actions: {
    tab: (el) => { view.tab = el.dataset.id; },
    add: () => form('trip', { preset: { way: view.tab === 'leaving' ? 'leaving' : 'arriving' } }),
    addFor: (el) => { const g = get(el.dataset.id); form('trip', { preset: { guest: g.id, name: g.name, people: g.coming || g.count || 1, pickup: true, ...(g.travel && { notes: g.travel }) }, onSaved: () => toast(t('Journey saved')) }); },
    edit: (el) => form('trip', { item: get(el.dataset.id), onSaved: () => {} }),
    reached: (el) => { const it = get(el.dataset.id), was = trips().find((x) => x.id === it.id).status || 'planned'; mark(it.id, { status: 'reached' }); toast(hasGone(it), { undo: () => mark(it.id, { status: was }) }); },
    state: (el) => { mark(new URLSearchParams(location.search).get('trip') || location.pathname.split('/')[2], { status: el.dataset.id }); },
    give: () => { const all = trips().filter((it) => !old(it) && open(it)); driverSheet(all, all.length === 1 ? [all[0].id] : []); },
    driver: (el) => { const it = trips().find((x) => x.id === el.dataset.id); driverSheet([it], [it.id], it); },
    share: (el) => { const d = drivers(trips().filter((it) => !old(it) && it.status !== 'reached')).find((x) => plainText(x.name).trim() === el.dataset.id); if (d) whatsapp(d.phone, forDriver(d)); else toast(t('Everyone on this list has reached.')); },
    toDriver: (el) => { const it = trips().find((x) => x.id === el.dataset.id); whatsapp(it.driverPhone, forDriver({ trips: [it] })); },
    toGuest: (el) => { const it = trips().find((x) => x.id === el.dataset.id); whatsapp(phoneOf(it), forGuest(it)); },
    room: (el) => form('guest', { item: get(el.dataset.id), title: t('Hotel and room'), fields: ['stay', 'room'], onSaved: () => {} }),
    ask: (el) => { const g = get(el.dataset.id), link = linkFor(g); whatsapp(g.phone, `${t('Dear {name},', { name: g.name })}\n\n${t('We are so happy you are coming to the wedding of {couple}. When do you arrive?', { couple: couple() })} ${link ? `${t('Tell us your train or flight here, and we will meet you:')}\n${link}` : t('Tell us your train or flight, and we will meet you.')}`); },
    csv: () => saveFile(`travel-${fmt.today()}.csv`, '\ufeff' + [[t('Name'), t('Arriving or leaving'), t('Date'), t('Time'), t('By'), t('Number'), t('Station or airport'), t('People'), t('Needs a pickup'), t('Driver'), t('Driver phone'), t('Vehicle'), t('Hotel and room'), t('Phone'), t('Status')], ...trips().map((it) => [it.name, label(it.way), it.date, it.time, MODE[it.mode]?.[0], it.number, it.place, it.people, it.pickup ? t('Yes') : '', it.driver, it.driverPhone && niceNumber(it.driverPhone), it.vehicle, guestOf(it)?.room, phoneOf(it) && niceNumber(phoneOf(it)), label(it.status)])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n', t('Travel')),
  },
};
