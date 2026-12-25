// One guest or family: their reply, what they are invited to, how they were invited, room, table and link.
import { S, avatar, call, ceremonyName, copy, fmt, form, get, html, icon, list, save, sheet, toast, ui, whatsapp } from '../core.js';
import { listText, t } from '../i18n.js';
import { HOW, SAY, SIDE, change, edit, here, howLine, howOf, inviteSheet, linkFor, markHow, niceNumber, notesOf, people, seatAt, setReply, size, tableOf, waNumber } from './guests.js';
import { pickTable } from './seating.js';

const and = (names) => listText(names.filter(Boolean));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const now = () => get(location.pathname.split('/')[2]);
const step = (g, key, label, value, lo, hi, hint) => html`<div class="flex" style="min-height:64px;flex-wrap:wrap;padding-block:6px;gap:4px 12px"><span class="grow" style="flex:1 1 min-content" id="n-${key}">${label}${hint && html`<span class="sub">${hint}</span>`}</span>
  <span class="flex" style="margin-left:auto"><button class="icon-btn ghost" type="button" data-act="less" data-id="${key}" aria-label="${t('Fewer: {label}', { label })}" ${value <= lo && 'disabled'}>${icon('minus')}</button><output class="center num" aria-labelledby="n-${key}" style="min-width:36px;font-size:var(--f20)">${value}</output>
  <button class="icon-btn ghost" type="button" data-act="more" data-id="${key}" aria-label="${t('More: {label}', { label })}" ${value >= hi && 'disabled'}>${icon('plus')}</button></span></div>`;
const limits = (g) => ({ count: [1, 200, size(g)], coming: [1, 200, here(g)], jain: [0, here(g) - (g.nonveg || 0), g.jain || 0], nonveg: [0, here(g) - (g.jain || 0), g.nonveg || 0] });
const bump = (el, by) => {
  const g = now(), k = el.dataset.id, [lo, hi, v] = limits(g)[k], n = clamp(v + by, Math.min(lo, v), Math.max(hi, v)), out = { [k]: n };
  if (n === v) return;
  if (k === 'coming') { out.jain = Math.min(g.jain || 0, n); out.nonveg = Math.min(g.nonveg || 0, n - out.jain); }
  return save(g.id, out);
};
const seg = (name, value, all) => html`<div class="seg loose">${all.map(([v, l, pic]) => html`<label><input type="radio" name="${name}" value="${v}" data-change="${name}" ${v === value ? 'checked' : ''}><span>${pic && icon(pic, 20)}${l}</span></label>`)}</div>`;

export default {
  title: () => now()?.name || t('Guest'),
  render() {
    const g = now();
    if (!g) return html`${ui.head({ title: t('Guest'), back: '/guests' })}<main>${ui.empty({ picture: 'guests', title: t('This guest is not here'), text: t('They may have been deleted by someone in the family.'), action: { label: t('See all guests'), href: '/guests' } })}</main>`;
    const st = SAY[g.status] ? g.status : 'waiting', how = howOf(g), cers = list('ceremony'), on = cers.filter((c) => g.invited?.includes(c.id)), going = g.attending?.length ? g.attending : g.invited || [], num = waNumber(g.phone), it = tableOf(g), link = linkFor(g), notes = notesOf(g), L = limits(g);
    const trips = list('trip').filter((x) => x.guest === g.id).sort((a, b) => `${a.date || '9'} ${a.time || '99'}`.localeCompare(`${b.date || '9'} ${b.time || '99'}`)), came = Object.entries(S.arrivals?.[g.id] || {}).filter(([cid, n]) => n > 0 && get(cid)).map(([cid, n]) => [get(cid), n]);
    const line = (picture, title, sub, act) => html`<li>${ui.row({ lead: ui.picture(picture), title, sub, right: icon('next', 20), act })}</li>`;
    return html`${ui.head({ title: g.name, sub: [people(size(g)), SIDE[g.side], g.group].filter(Boolean).join(', '), back: '/guests', action: { icon: 'edit', label: t('Change this guest'), act: 'edit' } })}<main><div class="cols"><div>
      <section><div class="flex" style="gap:16px">${avatar(g.name, 64)}<div class="grow"><p class="num" style="font-size:var(--f20)">${st === 'coming' ? t('{people} coming', { people: people(here(g)) }) : st === 'waiting' ? how === 'not yet' ? t('Not invited yet') : t('No reply yet') : t('They cannot come')}</p><p class="small">${g.phone ? niceNumber(g.phone) : g.email || t('No phone number yet')}</p></div></div>
        <div class="actions">${g.phone ? html`<button class="btn ghost" type="button" data-act="call">${icon('phone', 20)}${t('Call')}</button><button class="btn ghost" type="button" data-act="chat">${icon('chat', 20)}${t('WhatsApp')}</button>` : html`<button class="btn ghost" type="button" data-act="phone">${icon('phone', 20)}${t('Add a phone number')}</button>`}</div></section>
      ${g.phone && !num && html`<p class="notice">${t('This phone number does not look right. Please check it before you send an invitation.')}</p>`}
      <section><h2>${t('Will they come?')}</h2>${ui.tabs(Object.entries(SAY).map(([k, [l]]) => [k, l]), st, 'reply', { label: t('Will they come?') })}
        ${st === 'coming' ? html`<div class="panel" style="padding-block:8px">${step(g, 'coming', t('People coming'), L.coming[2], 1, 200, t('{people} invited', { people: people(size(g)) }))}<hr>${step(g, 'jain', t('Jain meals'), L.jain[2], 0, L.jain[1])}<hr>${step(g, 'nonveg', t('Non-veg meals'), L.nonveg[2], 0, L.nonveg[1], t('Everyone else gets veg food'))}</div>`
        : st === 'waiting' ? html`<div class="panel" style="padding-block:8px">${step(g, 'count', t('People invited'), L.count[2], 1, 200)}</div>` : false}</section>
      ${st === 'coming' && on.length > 1 && html`<section><h2>${t('What will they come to?')}</h2><div class="seg many">${on.map((c) => html`<label><input type="checkbox" value="${c.id}" data-change="going" data-id="${c.id}" ${going.includes(c.id) ? 'checked' : ''}><span>${ceremonyName(c)}</span></label>`)}</div></section>`}
      ${cers.length > 0 && html`<section><div class="h2row"><h2>${t('Invited to')}</h2><button type="button" data-act="all">${on.length === cers.length ? t('Clear all') : t('Invite to all')}</button></div>${cers.length > 6 && html`<div class="chips">${on.length ? on.map((c) => ui.chip(ceremonyName(c))) : html`<p class="muted">${t('Nothing chosen yet.')}</p>`}</div>`}
        <details class="more" ${cers.length <= 6 && 'open'}><summary><span>${t('Choose ceremonies')}</span><small>${t('{n} of {total}', { n: on.length, total: cers.length })}</small></summary><div class="checks" style="background:none;padding:0">${cers.map((c) => html`<label class="check"><input type="checkbox" value="${c.id}" data-change="invited" data-id="${c.id}" ${g.invited?.includes(c.id) ? 'checked' : ''}><span>${ceremonyName(c)}${(c.date || c.venue) && html`<span class="sub">${[fmt.date(c.date), c.venue].filter(Boolean).join(', ')}</span>`}</span></label>`)}</div></details></section>`}
    </div><div>
      <section><h2>${t('Invitation')}</h2><div><p>${howLine(g)}</p><p class="small muted">${how === 'not yet' ? t('Send it now, or tell us how you invited them.') : st === 'waiting' ? t('We are waiting for their reply.') : t('They have replied.')}</p></div>
        <button class="btn ${how === 'not yet' ? '' : 'ghost'} wide" type="button" data-act="invite">${icon('send', 22)}${how === 'not yet' ? t('Invite on WhatsApp') : t('Send again on WhatsApp')}</button>
        <fieldset class="field"><legend>${t('How were they invited?')}</legend>${seg('how', how, Object.entries(HOW).map(([k, [l, pic]]) => [k, l, pic]))}</fieldset></section>
      <section><h2>${t('Their reply link')}</h2><p class="muted small">${t('Only for {name}. They can reply and change it without an account.', { name: g.name })}</p>${link ? html`<div class="actions"><button class="btn ghost small" type="button" data-act="link">${icon('copy', 20)}${t('Copy link')}</button><a class="btn ghost small" href="${link}?look=1" target="_blank" rel="noopener">${icon('eye', 20)}${t('Their page')}</a></div>` : html`<p class="small">${t('The link will be ready in a moment.')}</p>`}</section>
      ${came.length > 0 && html`<section><h2>${t('Welcomed at')}</h2><ul class="list">${came.map(([c, n]) => html`<li>${ui.row({ lead: ui.picture('checkin'), title: ceremonyName(c), sub: t('{people} came', { people: people(n) }), right: icon('next', 20), href: '/checkin' })}</li>`)}</ul></section>`}
      <section><h2>${t('Seat, room and travel')}</h2><ul class="list">${line('seating', it ? it.name : t('No table yet'), t('Table for the main meal'), 'table')}${line('rooms', g.room || (g.stay ? t('Needs a room') : t('No room needed')), g.room ? t('Hotel and room') : t('Tap to change'), 'room')}${trips.map((it) => html`<li>${ui.row({ lead: ui.picture(it.mode === 'flight' ? 'plane' : it.mode === 'train' ? 'train' : 'travel'), title: [it.way === 'leaving' ? t('Leaves') : t('Arrives'), fmt.date(it.date)].filter(Boolean).join(' ') + (it.time ? `, ${fmt.time(it.time)}` : ''), sub: [[{ train: t('Train'), flight: t('Flight'), bus: t('Bus'), car: t('Car') }[it.mode], it.number].filter(Boolean).join(' '), it.place, it.driver ? t('{driver} drives', { driver: it.driver }) : it.pickup && t('needs a driver')].filter(Boolean).join(', '), right: icon('next', 20), href: `/travel?trip=${it.id}` })}</li>`)}${g.travel && line('travel', g.travel, t('Written about their arrival'), 'room')}</ul>
        <button class="btn ghost wide" type="button" data-act="trip">${icon('plus', 20)}${trips.length ? t('Add another journey') : t('Add their train or flight')}</button>
        ${g.room && g.phone && html`<button class="btn ghost wide" type="button" data-act="tellroom">${icon('chat', 20)}${t('Send them the room details')}</button>`}</section>
      <section><h2>${t('Notes')}</h2>${notes ? html`<button class="panel" type="button" data-act="notes" style="border:0;width:100%;text-align:left;white-space:pre-line">${notes}</button>` : html`<button class="btn ghost" type="button" data-act="notes">${icon('note', 20)}${t('Write a note')}</button>`}</section>
    </div></div></main>`;
  },
  actions: {
    edit: () => edit(now()), phone: () => edit(now(), { title: t('Phone number'), fields: ['phone', 'email'] }), room: () => edit(now(), { title: t('Hotel and room'), fields: ['stay', 'room', ...(now().travel ? ['travel'] : [])] }),
    trip: () => { const g = now(), has = list('trip').some((it) => it.guest === g.id && it.way !== 'leaving'); form('trip', { preset: { guest: g.id, name: g.name, people: here(g), way: has ? 'leaving' : 'arriving', pickup: true }, onSaved: () => toast(t('Journey saved')) }); },
    call: () => call(now().phone), chat: () => whatsapp(now().phone), invite: () => inviteSheet([now().id]),
    reply: (el) => setReply(now().id, el.dataset.id), less: (el) => bump(el, -1), more: (el) => bump(el, 1),
    how: (el) => el.value !== howOf(now()) && markHow([now().id], el.value),
    invited: (el) => { const g = now(), id = el.value, on = el.checked; return save(g.id, { invited: on ? [...(g.invited || []), id] : (g.invited || []).filter((x) => x !== id), ...(g.status === 'coming' && g.attending?.length ? { attending: on ? [...g.attending, id] : g.attending.filter((x) => x !== id) } : {}) }); },
    all: () => { const g = now(), all = list('ceremony').map((c) => c.id), on = all.every((id) => g.invited?.includes(id)); return change([g.id], { invited: on ? [] : all, ...(g.status === 'coming' ? { attending: on ? [] : all } : {}) }, on ? t('Not invited to any ceremony') : t('Invited to all ceremonies')); },
    going: (el) => {
      const g = now(), was = g.attending?.length ? g.attending : g.invited || [], next = el.checked ? [...new Set([...was, el.value])] : was.filter((x) => x !== el.value);
      if (!next.length) { el.checked = true; return toast(t('Keep at least one, or choose "Can\'t come" above.')); }
      return save(g.id, { attending: next });
    },
    link: () => copy(linkFor(now())), table: () => pickTable(now().id),
    tellroom: () => { const g = now(); whatsapp(g.phone, [t('Dear {name},', { name: g.name }), `${t('Your room for the wedding of {couple} is ready:', { couple: and([S.wedding?.bride, S.wedding?.groom]) })}\n${g.room}`, g.travel && t('Your arrival: {travel}', { travel: g.travel }), t('Please call us if you need anything.')].filter(Boolean).join('\n\n')); },
    notes: () => {
      const g = now(), it = tableOf(g);
      const s = sheet({ title: t('Notes'), body: html`<form id="note-f"><div class="field"><label for="gn">${t('Notes about {name}', { name: g.name })}</label><textarea id="gn" rows="6" maxlength="1800">${notesOf(g)}</textarea><span class="hint">${t('Such as: uncle uses a wheelchair')}</span></div></form>`, foot: html`<button class="btn" type="submit" form="note-f">${t('Save')}</button>` });
      s.root.querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); e.stopPropagation(); const notes = e.target.querySelector('textarea').value.replace(/^Table: /gm, 'Table '); if (await save(g.id, it ? seatAt({ notes }, it.name, it.chairs) : { notes: notes.trim() || null })) s.close(); });
    },
  },
};
