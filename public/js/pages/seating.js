// Tables, rooms and food counts. /seating, /rooms and /seating?view=food
import { S, API_BASE, bySide, fmt, get, headcount, html, icon, list, ring, saveMany, sheet, toast, ui, whatsapp, ceremonyName } from '../core.js';
import { listText, numberText, t, tn } from '../i18n.js';
import { SAY, SIDE, byName, cell, change, chooseGuests, countBox, edit, here, living, people, plainText, saveFile, seatAt, sum, tableOf } from './guests.js';

const and = (names) => listText(names.filter(Boolean));
const VIEWS = [['tables', t('Tables')], ['rooms', t('Rooms')], ['food', t('Food')]];
let showAll = false;
const able = () => list('guest').filter((g) => g.status !== 'not coming').sort(byName);
const byTable = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

// ---------- tables ----------
// → [{ name, chairs, guests, used }]
export function tables(guests = able()) {
  const all = new Map();
  for (const g of guests) { const it = tableOf(g); if (!it) continue; const x = all.get(it.name) || { name: it.name, chairs: 0, guests: [], used: 0 }; x.chairs = Math.max(x.chairs, it.chairs); x.guests.push(g); x.used += here(g); all.set(it.name, x); }
  return [...all.values()].sort(byTable);
}
const nextName = (taken) => { let i = 1; while (taken.has(t('Table {n}', { n: i }).toLowerCase())) i++; return t('Table {n}', { n: i }); };
const taken = () => new Set(tables().map((it) => it.name.toLowerCase()));
// Puts families that belong together at the same tables. → [{ id, name, chairs }]
export function seatPlan(guests, chairs, used = new Set()) {
  const full = [], groups = new Map(), names = new Set(used);
  for (const g of guests) { const k = `${g.side}|${plainText(g.group)}`; groups.set(k, [...(groups.get(k) || []), g]); }
  for (const [key, some] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const mine = [];
    for (const g of [...some].sort((a, b) => here(b) - here(a))) { const n = here(g), it = mine.find((x) => x.used + n <= x.chairs); if (it) { it.used += n; it.ids.push(g.id); } else mine.push({ side: key.split('|')[0], used: n, chairs: Math.max(chairs, n), ids: [g.id] }); }
    for (const it of mine) { const into = full.find((x) => x.side === it.side && x.used + it.used <= x.chairs); if (into) { into.used += it.used; into.ids.push(...it.ids); } else full.push(it); }
  }
  return full.flatMap((it) => { const name = nextName(names); names.add(name.toLowerCase()); return it.ids.map((id) => ({ id, name, chairs: it.chairs })); });
}
const drawTable = (it) => ring((it.used / Math.max(1, it.chairs)) * 100, 84, String(it.used));
const free = (it) => it.used > it.chairs ? t('{n} too many', { n: it.used - it.chairs }) : it.used === it.chairs ? t('Full') : tn('{n} chair free', '{n} chairs free', it.chairs - it.used);
const seat = (ids, name, chairs, said) => change(ids, (g) => seatAt(g, name, chairs), said);
const noSeat = () => able().filter((g) => !tableOf(g));

async function addTo(name, chairs) {
  const guests = noSeat();
  if (!guests.length) return toast(t('Everyone has a seat already.'));
  const ids = await chooseGuests({ title: t('Who sits at {name}?', { name }), guests, yes: t('Seat here'), sub: (g) => [SIDE[g.side], g.group, g.status !== 'coming' && t('no reply yet')].filter(Boolean).join(', ') });
  if (!ids) return;
  if (await seat(ids, name, chairs)) { const it = tables().find((x) => x.name === name); toast(it && it.used > it.chairs ? t('{name} has {people} and {chairs} chairs', { name, people: people(it.used), chairs: it.chairs }) : t('{people} seated at {name}', { people: people(ids.map(get).reduce((n, g) => n + here(g), 0)), name }), { undo: () => seat(ids, null) }); }
}
function tableSheet(name) {
  let shut = false;
  const now = () => tables().find((it) => it.name === name);
  const s = living(name, () => { const it = now(); if (!it) return html`<p>${t('This table is empty now.')}</p>`; return html`<div class="flex" style="gap:16px"><div style="width:104px;flex:none">${drawTable(it)}</div><div><p class="num" style="font-size:var(--f20)">${free(it)}</p><p class="muted">${t('{people} at {chairs} chairs', { people: people(it.used), chairs: it.chairs })}</p></div></div>
    <ul class="list">${it.guests.map((g) => html`<li class="flex">${ui.row({ lead: countBox(here(g)), title: g.name, sub: [g.group || SIDE[g.side], g.status !== 'coming' && t('no reply yet'), g.jain && t('{jain} Jain', { jain: g.jain })].filter(Boolean).join(', ') })}<button class="icon-btn" type="button" data-do="out" data-v="${g.id}" aria-label="${t('Take {name} off this table', { name: g.name })}">${icon('close', 20)}</button></li>`)}</ul>
    <button class="btn wide" type="button" data-do="more">${icon('plus', 20)}${t('Seat more people here')}</button>
    <details class="more"><summary>${t('Name and chairs')}</summary><div class="two"><div class="field"><label for="t-name">${t('Name')}</label><input id="t-name" maxlength="60" autocomplete="off" value="${it.name}"></div><div class="field"><label for="t-ch">${t('Chairs')}</label><input id="t-ch" inputmode="numeric" maxlength="3" autocomplete="off" value="${it.chairs}"></div></div><div class="actions" style="margin-top:16px"><button class="btn ghost small" type="button" data-do="empty">${t('Empty this table')}</button><button class="btn ghost small" type="button" data-do="save">${t('Save')}</button></div></details>`; }, {
    out: (el) => { const g = get(el.dataset.v), it = tableOf(g); change([g.id], seatAt(g, null)).then((ok) => ok && toast(t('{name} has no table now', { name: g.name }), { undo: () => seat([g.id], it.name, it.chairs) })); },
    more: () => { const it = now(); s.close(); addTo(name, it.chairs); },
    empty: () => { const it = now(); s.close(); seat(it.guests.map((g) => g.id), null, 0, t('{name} is empty now', { name })); },
    save: async () => {
      const it = now(), title = s.root.querySelector('#t-name').value.replace(/\s+/g, ' ').trim(), n = parseInt(s.root.querySelector('#t-ch').value, 10);
      if (!title) return toast(t('Please give the table a name.'));
      if (!(n > 0 && n < 1000)) return toast(t('Please write how many chairs there are.'));
      if (title !== name && taken().has(title.toLowerCase()) && title.toLowerCase() !== name.toLowerCase()) return toast(t('Another table has that name.'));
      s.close(); seat(it.guests.map((g) => g.id), title, n, t('{title} saved', { title }));
    },
  }, (paint) => { if (!now()) { if (!shut) { shut = true; s.close(); } } else if (!s.root.querySelector('details')?.open) paint(); });
}
// Choose a table for one guest. guest.js uses it too.
export function pickTable(id) {
  const g = get(id), mine = tableOf(g), all = tables(), n = here(g);
  const s = sheet({ title: t('A seat for {name}', { name: g.name }), body: html`<p class="muted">${people(n)}${g.group ? `, ${g.group}` : ''}</p><ul class="list">${all.map((it) => html`<li><button class="row" type="button" data-t="${it.name}" aria-pressed="${mine?.name === it.name}">${countBox(it.used, it.used + (mine?.name === it.name ? 0 : n) > it.chairs ? 'due' : 'ok')}<span class="row-main"><span class="row-title">${it.name}</span><span class="row-sub">${free(it)}. ${it.guests.slice(0, 3).map((x) => x.name).join(', ')}</span></span><span class="tick">${icon('check', 16)}</span></button></li>`)}
    <li><button class="row" type="button" data-new>${countBox('+', 'soft')}<span class="row-main"><span class="row-title">${t('A new table')}</span><span class="row-sub">${nextName(taken())}</span></span></button></li></ul>${mine && html`<button class="btn link" type="button" data-none>${t('Take them off {name}', { name: mine.name })}</button>`}` });
  s.root.addEventListener('click', (e) => {
    const it = e.target.closest('[data-t]'), to = it ? all.find((x) => x.name === it.dataset.t) : e.target.closest('[data-new]') ? { name: nextName(taken()), chairs: Math.max(10, n) } : null;
    if (to) { s.close(); if (to.name !== mine?.name) seat([id], to.name, to.chairs, t('{name} sits at {name2}', { name: g.name, name2: to.name })); }
    if (e.target.closest('[data-none]')) { s.close(); seat([id], null, 0, t('{name} has no table now', { name: g.name })); }
  });
}
function autoSheet() {
  const coming = noSeat().filter((g) => g.status === 'coming'), all = noSeat(); let chairs = 10, who = coming.length ? 'coming' : 'all';
  if (!all.length) return toast(t('Everyone has a seat already.'));
  const plan = () => seatPlan(who === 'coming' ? coming : all, chairs, taken());
  const s = living(t('Seat everyone'), () => { const p = plan(), n = new Set(p.map((x) => x.name)).size; return html`<p>${t('Families of the same side and group will sit together. You can move anyone after that.')}</p>
    ${coming.length > 0 && coming.length < all.length && html`<fieldset class="field"><legend>${t('Who needs a seat?')}</legend><div class="seg">${[['coming', t('Only those coming')], ['all', t('Also no reply yet')]].map(([v, l]) => html`<label><input type="radio" name="who" data-on="who" data-v="${v}" value="${v}" ${v === who ? 'checked' : ''}><span>${l}</span></label>`)}</div></fieldset>`}
    <div class="flex"><span class="grow strong">${t('Chairs at each table')}</span><button class="icon-btn ghost" type="button" data-do="less" aria-label="${t('Fewer chairs')}">${icon('minus')}</button><output class="big strong center" style="min-width:36px">${chairs}</output><button class="icon-btn ghost" type="button" data-do="more" aria-label="${t('More chairs')}">${icon('plus')}</button></div>
    <button class="btn wide" type="button" data-do="go">${tn('Make {n} table', 'Make {n} tables', n)}</button>`; }, {
    who: (el) => { who = el.value; s.paint(); }, less: () => { chairs = Math.max(2, chairs - 1); s.paint(); }, more: () => { chairs = Math.min(30, chairs + 1); s.paint(); },
    go: () => { const p = new Map(plan().map((x) => [x.id, x])); s.close(); change([...p.keys()], (g) => seatAt(g, p.get(g.id).name, p.get(g.id).chairs), tn('{n} table ready', '{n} tables ready', new Set([...p.values()].map((x) => x.name)).size)); },
  });
}
function tablesView() {
  const guests = able(), all = tables(guests), left = guests.filter((g) => !tableOf(g)), total = sum(guests), done = total - sum(left);
  if (!guests.length) return ui.empty({ picture: 'seating', title: t('No guests to seat yet'), text: t('Add your guests first. Then give them tables here.'), action: { label: t('Go to guests'), href: '/guests' } });
  return html`<div class="cols"><div>
    <section class="panel flex" style="gap:20px">${ring(total ? (done / total) * 100 : 0, 72)}<div class="grow" style="margin:0"><p class="num" style="font-size:var(--f20)">${t('{done} of {people} seated', { done, people: people(total) })}</p><p class="small">${all.length ? tn('{n} table for the main meal', '{n} tables for the main meal', all.length) : t('Tables are for the main meal')}</p></div></section>
    ${left.length > 0 && html`<div class="actions"><button class="btn" type="button" data-act="auto">${t('Seat everyone')}</button><button class="btn ghost" type="button" data-act="new">${icon('plus', 20)}${t('New table')}</button></div>`}
    ${!all.length && html`<p class="muted">${t('"Seat everyone" puts families of the same side and group together. You can move anyone after that, or make each table yourself.')}</p>`}
    ${all.length > 0 && html`<section><h2>${t('Tables')}</h2><div class="grid2 auto">${all.map((it) => html`<button class="stat" type="button" data-act="table" data-id="${it.name}" style="border:0;text-align:center;display:flex;flex-direction:column;align-items:center;gap:4px" aria-label="${it.name}, ${free(it)}">${drawTable(it)}<span class="strong" style="font-size:var(--f16);margin-top:6px">${it.name}</span><span class="${it.used > it.chairs ? 'strong' : 'muted'}" ${it.used > it.chairs && html`style="color:var(--bad)"`}>${free(it)}</span><span class="muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${it.guests.map((g) => g.name).join(', ')}</span></button>`)}</div></section>`}
  </div><div>
    ${left.length > 0 ? html`<section><div class="h2row"><h2>${t('Without a seat')}</h2><span>${people(sum(left))}</span></div><ul class="list">${(showAll ? left : left.slice(0, 20)).map((g) => html`<li>${ui.row({ lead: countBox(here(g), g.status === 'coming' ? 'ok' : 'due'), title: g.name, sub: [SIDE[g.side], g.group].filter(Boolean).join(', '), right: ui.chip(g.status === 'coming' ? t('Coming') : t('Waiting'), SAY[g.status]?.[1] || 'sand'), act: 'seat', id: g.id })}</li>`)}</ul>${left.length > 20 && !showAll && html`<button class="btn ghost" type="button" data-act="allrows">${t('Show all {n}', { n: left.length })}</button>`}</section>` : html`<p class="notice">${t('Everyone has a seat. Well done.')}</p>`}
    ${all.length > 0 && html`<section class="no-print"><h2>${t('Share the table list')}</h2><div class="actions"><button class="btn ghost small" type="button" data-act="share">${icon('chat', 20)}${t('WhatsApp')}</button><button class="btn ghost small" type="button" data-act="csv">${icon('download', 20)}${t('Spreadsheet')}</button>${!API_BASE && html`<button class="btn ghost small" type="button" data-act="print">${icon('print', 20)}${t('Print')}</button>`}</div></section>`}
  </div></div>`;
}

// ---------- rooms ----------
const hotelOf = (g) => g.room.split(/,|\broom\b|#/i)[0].trim() || g.room;
async function pickRooms() {
  const all = bySide(able()), was = new Set(all.filter((g) => g.stay).map((g) => g.id)), ids = await chooseGuests({ title: t('Who needs a room?'), guests: all, on: [...was], yes: t('Save'), none: true });
  if (!ids) return;
  const now = new Set(ids), edits = all.filter((g) => now.has(g.id) !== was.has(g.id)).map((g) => ({ id: g.id, data: { stay: now.has(g.id) } }));
  if (edits.length && await saveMany(edits)) toast(t('Saved'));
}
async function hotelFor() {
  const ids = await chooseGuests({ title: t('Who stays together?'), guests: bySide(able()).filter((g) => g.stay && !g.room), yes: t('Next') });
  if (!ids) return;
  const known = [...new Set(able().filter((g) => g.room).map(hotelOf))];
  const s = sheet({ title: t('Which hotel?'), body: html`<form id="hotel-f" class="field"><label for="hotel">${t('Hotel or house')}</label><input id="hotel" maxlength="160" autocomplete="off" required><span class="hint">${t('Such as Hotel Mayura. You can add room numbers later.')}</span>${known.length > 0 && html`<div class="quick">${known.slice(0, 6).map((h) => html`<button type="button" data-h="${h}">${h}</button>`)}</div>`}</form>`, foot: html`<button class="btn" type="submit" form="hotel-f">${t('Save')}</button>` });
  const i = s.root.querySelector('input'); i.focus();
  s.root.addEventListener('click', (e) => { const h = e.target.closest('[data-h]'); if (h) i.value = h.dataset.h; });
  s.root.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const room = i.value.trim(); if (!room) return i.focus(); s.close(); change(ids, { room, stay: true }, tn('{n} family at {room}', '{n} families at {room}', ids.length, { room })); });
}
function roomsView() {
  const all = bySide(able()), stay = all.filter((g) => g.stay || g.room), none = stay.filter((g) => !g.room), ready = stay.filter((g) => g.room), only = all.filter((g) => !g.stay && !g.room && g.travel), hotels = new Map();
  for (const g of ready) hotels.set(hotelOf(g), [...(hotels.get(hotelOf(g)) || []), g]);
  if (!stay.length && !only.length) return ui.empty({ picture: 'rooms', title: t('No rooms needed yet'), text: all.length ? t('Choose the guests who will stay. Then write their hotel, room and arrival time.') : t('Add your guests first. Then choose who needs a room.'), action: all.length ? { label: t('Choose guests'), act: 'pick' } : { label: t('Go to guests'), href: '/guests' } });
  const row = (g) => html`<li>${ui.row({ lead: countBox(here(g), g.room ? 'ok' : 'due'), title: g.name, sub: [g.room && g.room !== hotelOf(g) && g.room, g.travel || t('No arrival details')].filter(Boolean).join('. '), right: g.room ? icon('next', 20) : ui.chip(t('Give a room')), act: 'room', id: g.id })}</li>`;
  const part = (title, a) => a.length > 0 && html`<section><div class="h2row"><h2>${title}</h2><span>${people(sum(a))}</span></div><ul class="list">${a.map(row)}</ul></section>`;
  return html`${ui.tabs([['all', t('Both sides')], ['bride', t('Bride')], ['groom', t('Groom')]], S.side, 'side', { chips: true, label: t('Whose side') })}<div class="cols"><div>
    <section class="panel flex" style="gap:20px">${ring(stay.length ? (sum(ready) / (sum(stay) || 1)) * 100 : 100, 72)}<div class="grow" style="margin:0"><p class="num" style="font-size:var(--f20)">${sum(none) ? t('{ready} of {people} with a room', { ready: sum(ready), people: people(sum(stay)) }) : t('Everyone who stays has a room')}</p><p class="small">${hotels.size ? tn('In {n} place', 'In {n} places', hotels.size) : t('Give the first families a hotel')}</p></div></section>
    <div class="actions">${none.length > 0 && html`<button class="btn" type="button" data-act="hotel">${icon('room', 20)}${t('Give a hotel')}</button>`}<button class="btn ghost" type="button" data-act="pick">${t('Choose who needs a room')}</button></div>
    ${part(t('Needs a room'), none)}
  </div><div>${[...hotels].sort(([a], [b]) => a.localeCompare(b)).map(([h, a]) => part(h, a))}${part(t('Only travelling'), only)}
    ${stay.length > 0 && html`<section class="no-print"><h2>${t('Share the room list')}</h2><div class="actions"><button class="btn ghost small" type="button" data-act="shareRooms">${icon('chat', 20)}${t('WhatsApp')}</button><button class="btn ghost small" type="button" data-act="csvRooms">${icon('download', 20)}${t('Spreadsheet')}</button></div></section>`}</div></div>`;
}

// ---------- food counts ----------
const caterer = () => list('vendor').find((v) => (v.category === 'Catering' || v.also?.includes('Catering')) && v.status !== 'looking' && (v.whatsapp || v.phone));
const counts = () => list('ceremony').map((c) => ({ c, n: headcount(c.id) })).filter((x) => x.n.invited > 0);
const plateText = (rows) => `${t('Food count for the wedding of {couple}', { couple: and([S.wedding?.bride, S.wedding?.groom]) })}\n\n${rows.map(({ c, n }) => `*${ceremonyName(c)}*${c.date ? `, ${[fmt.date(c.date), fmt.time(c.time)].filter(Boolean).join(', ')}` : ''}\n${t('Cook for {total}: {veg} veg, {jain} Jain, {nonveg} non-veg', { total: n.cookFor, veg: n.veg, jain: n.jain, nonveg: n.nonveg })}\n(${t('{coming} said yes, {waiting} not replied', { coming: n.coming, waiting: n.waiting })})`).join('\n\n')}`;
function foodView() {
  const rows = counts();
  if (!rows.length) return ui.empty({ picture: 'food', title: t('No food counts yet'), text: t('Add guests and tick what they are invited to. The plates are counted here by themselves.'), action: { label: t('Go to guests'), href: '/guests' } });
  const vendor = caterer(), n = (k) => numberText(k), bit = (k, tone) => k > 0 && html`<span style="flex:${k};background:var(--${tone})"></span>`, key = (tone, l, k) => html`<span><b data-count="${k}">${n(k)}</b><span style="display:inline-flex;align-items:center;gap:6px"><i style="width:10px;height:10px;border-radius:50%;background:var(--${tone})"></i>${l}</span></span>`;
  return html`${ui.hint('plates', t('We count everyone who said yes and everyone who has not replied, so no one goes hungry.'))}<div class="grid2 auto" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px">${rows.map(({ c, n: x }) => html`<section class="panel" style="display:flex;flex-direction:column;gap:14px"><div class="flex"><div class="grow"><h2>${ceremonyName(c)}</h2><p class="muted small">${[fmt.date(c.date), fmt.time(c.time)].filter(Boolean).join(', ') || t('No date yet')}</p></div><div class="right"><b class="num" style="font-size:var(--f36);line-height:1" data-count="${x.cookFor}">${n(x.cookFor)}</b><p class="small muted">${t('plates')}</p></div></div>
      <div class="split" style="margin:0" aria-hidden="true">${bit(x.veg, 'ok-text')}${bit(x.jain, 'silk-z')}${bit(x.nonveg, 'accent')}</div><div class="nums" style="margin:0">${key('ok-text', t('Veg'), x.veg)}${key('silk-z', t('Jain'), x.jain)}${key('accent', t('Non-veg'), x.nonveg)}</div><p class="small muted center" style="margin:0">${t('{coming} coming, {waiting} not replied yet', { coming: x.coming, waiting: x.waiting })}</p></section>`)}</div>
    <div class="actions"><button class="btn" type="button" data-act="caterer">${icon('chat', 22)}${vendor ? t('Send to {name}', { name: vendor.name }) : t('Send to the caterer')}</button><a class="btn ghost" href="/food">${icon('food', 22)}${t('See the menu')}</a></div>`;
}

const viewOf = (p) => p?.page === 'rooms' ? 'rooms' : ['rooms', 'food'].includes(p?.q?.view) ? p.q.view : 'tables';
export default {
  title: (p) => ({ tables: t('Tables'), rooms: t('Rooms'), food: t('Food counts') })[viewOf(p)],
  render(p) {
    const v = viewOf(p);
    return html`${ui.head({ title: { tables: t('Tables'), rooms: t('Rooms and travel'), food: t('Food counts') }[v], back: '/guests' })}<main><nav class="tabs no-print" aria-label="${t('Tables, rooms and food')}">${VIEWS.map(([k, l]) => html`<a href="${k === 'tables' ? '/seating' : k === 'rooms' ? '/rooms' : '/seating?view=food'}" ${k === v && html`aria-current="page"`}>${l}</a>`)}</nav>${v === 'rooms' ? roomsView() : v === 'food' ? foodView() : tablesView()}</main>`;
  },
  actions: {
    auto: () => autoSheet(), new: () => addTo(nextName(taken()), 10), table: (el) => tableSheet(el.dataset.id), seat: (el) => pickTable(el.dataset.id), allrows: () => { showAll = true; }, print: () => print(),
    share: () => whatsapp('', tables().map((it) => `*${it.name}* (${people(it.used)})\n${it.guests.map((g) => `${g.name}, ${here(g)}`).join('\n')}`).join('\n\n')),
    csv: () => saveFile(`tables-${fmt.today()}.csv`, sheetOf([t('Table'), t('Guest'), t('People'), t('Jain meals'), t('Non-veg meals'), t('Reply')], tables().flatMap((it) => it.guests.map((g) => [it.name, g.name, here(g), g.jain, g.nonveg, SAY[g.status]?.[0]]))), t('Tables')),
    side: (el) => { S.side = el.dataset.id; }, pick: () => pickRooms(), hotel: () => hotelFor(), room: (el) => edit(get(el.dataset.id), { title: get(el.dataset.id).name, fields: ['stay', 'room', 'travel', 'phone'] }),
    shareRooms: () => whatsapp('', stayers().map((g) => `*${g.name}*, ${people(here(g))}\n${g.room || t('Needs a room')}${g.travel ? `\n${t('Arrives: {travel}', { travel: g.travel })}` : ''}`).join('\n\n')),
    csvRooms: () => saveFile(`rooms-${fmt.today()}.csv`, sheetOf([t('Guest'), t('People'), t('Hotel and room'), t('Arrival details'), t('Phone')], stayers().map((g) => [g.name, here(g), g.room, g.travel, g.phone])), t('Rooms')),
    caterer: () => { const v = caterer(); whatsapp(v ? v.whatsapp || v.phone : '', plateText(counts())); },
  },
};
const stayers = () => bySide(able()).filter((g) => g.stay || g.room);
const sheetOf = (head, rows) => '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
