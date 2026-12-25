// Sending a card: choose the guests, then WhatsApp one family at a time, or email to everyone at once.
import { t, tn } from '../i18n.js';
import { ApiError, S, api, bySide, celebrate, fmt, form, get, html, icon, list, refresh, save, shareImage, sheet, store, sync, toast, ui, whatsapp, ceremonyName } from '../core.js';
import { box, couple, fileName, mount, options, origin, rowsFor, styles } from '../cards/studio.js';
import { cardJpeg, cardPng } from '../cards/render.js';
import { joinNames, message, splitNames } from '../cards/words.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, PAGE = 60;
const mobile = (p) => String(p || '').replace(/\D/g, '').length >= 10;
const asked = (g) => !!g.sent || (!!g.how && g.how !== 'not yet');
const howWords = (g) => { const how = { WhatsApp: t('Invited on WhatsApp'), 'card by hand': t('Card given by hand'), phone: t('Invited by phone'), email: t('Invited by email') }[g.how && g.how !== 'not yet' ? g.how : g.sent ? 'WhatsApp' : '']; return how ? [how, g.invitedOn && fmt.date(g.invitedOn)].filter(Boolean).join(', ') : t('Not invited yet'); };
const at = (g, cid) => (g.status === 'coming' && g.attending?.length ? g.attending : g.invited || []).includes(cid);
const WHO = { invitation: [['new', t('New')], ['waiting', t('No reply')], ['coming', t('Coming')], ['all', t('Everyone')]], update: [['coming', t('Coming')], ['waiting', t('No reply')], ['all', t('Everyone')]], 'thank you': [['coming', t('Coming')], ['all', t('Everyone')]] };
const TEST = { new: (g) => !asked(g) && g.status !== 'not coming', waiting: (g) => (g.status || 'waiting') === 'waiting', coming: (g) => g.status === 'coming', all: () => true };

let id = null, F = {}, off = new Set(), turn = null, max = PAGE, personal = store.get('card-names') !== 'no';
// Which guests already got this card from this phone. Invitations are also written on the guest, where the whole family sees them.
const mem = () => { try { return new Set(JSON.parse(store.get(`sent:${id}`)) || []); } catch { return new Set(); } };
const remember = (ids) => store.set(`sent:${id}`, JSON.stringify([...new Set([...mem(), ...ids])].slice(-3000)));

const card = () => { const c = get(id); return c?.kind === 'card' ? { ...c.data, id } : null; };
const pool = (type) => {
  const skip = type === 'invitation' ? null : mem();
  return bySide(list('guest')).filter(({ data: g, id: x }) => TEST[F.who](g) && (!F.cer || at(g, F.cer)) && (!F.group || g.group === F.group) && (F.again || !skip?.has(x))).sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { numeric: true, sensitivity: 'base' }));
};
const heads = (all) => all.reduce((n, g) => n + (g.data.status === 'coming' ? g.data.coming ?? g.data.count ?? 1 : g.data.count ?? 1), 0);
const words = (c, g) => message({ type: c.type || 'invitation', language: c.language || 'English', guest: g?.name || '', couple: joinNames(splitNames(c.names || couple().join(' and '), c.language)), link: g?.rsvp ? `${origin()}/rsvp/${g.rsvp}` : '', heading: c.heading || '', words: c.words || '' });

function choose(c) {
  const all = pool(c.type), on = all.filter((g) => !off.has(g.id)), wa = on.filter((g) => mobile(g.data.phone)), mail = on.filter((g) => EMAIL.test(g.data.email || '')), cers = list('ceremony'), groups = [...new Set(bySide(list('guest')).map((g) => g.data.group).filter(Boolean))].sort(), again = c.type !== 'invitation' && !F.again && mem().size > 0;
  if (!list('guest').length) return html`<main>${ui.empty({ picture: 'guests', title: t('Add your guests first'), text: t('Then each family gets the card with their own name on it.'), action: { label: t('Add guests'), act: 'app-add', id: 'guest' } })}<button class="btn ghost" type="button" data-act="share">${icon('share')}${t('Share the card without names')}</button></main>`;
  if (!joinNames(c.names || '') && !couple().length) return html`<main>${ui.empty({ picture: 'cards', title: t('Write your names on the card first'), text: t('A card without the names of the couple would puzzle your guests.'), action: { label: t('Write the names'), href: `/card/${c.id}` } })}</main>`;
  return html`<main><div class="cd-send choosing"><div>${box('send', c, { guest: personal && on[0] ? on[0].data.name : '', scale: 0.4 })}<label class="check"><input type="checkbox" class="switch" data-change="names" ${personal && 'checked'}><span>${t('Write each guest’s name on the card')}</span></label></div>
    <div><section><h2>${t('Who gets this card?')}</h2>${ui.tabs(WHO[c.type] || WHO.invitation, F.who, 'who')}${F.who === 'new' && html`<p class="small muted" style="margin-top:8px">${t('Families you have not invited yet.')}</p>`}
      <div class="two cd-who" style="margin-top:12px">${cers.length > 0 && html`<div class="field" style="grid-column:1/-1"><label for="s-cer">${t('Ceremony')}</label><select id="s-cer" data-change="cer"><option value="">${t('Any ceremony')}</option>${cers.map((x) => html`<option value="${x.id}" ${F.cer === x.id && 'selected'}>${ceremonyName(x)}</option>`)}</select></div>`}
        <div class="field"><label for="s-side">${t('Side')}</label><select id="s-side" data-change="side">${[['all', t('Both families')], ['bride', t('Bride’s side')], ['groom', t('Groom’s side')]].map(([k, n]) => html`<option value="${k}" ${S.side === k && 'selected'}>${n}</option>`)}</select></div>
        ${groups.length > 0 && html`<div class="field"><label for="s-group">${t('Group')}</label><select id="s-group" data-change="group"><option value="">${t('Every group')}</option>${groups.map((x) => html`<option value="${x}" ${F.group === x && 'selected'}>${x}</option>`)}</select></div>`}</div></section>
      <section><div class="h2row"><h2>${on.length ? `${tn('{n} family', '{n} families', on.length)}, ${tn('{n} person', '{n} people', heads(on))}` : t('No one chosen')}</h2>${all.length > 1 && html`<button type="button" data-act="all">${on.length === all.length ? t('Clear all') : t('Tick all')}</button>`}</div>
        ${again && html`<p class="muted">${t('Guests who already got this card from this phone are hidden.')} <button class="btn link small" type="button" data-act="again">${t('Show them')}</button></p>`}
        ${all.length ? html`<ul class="list">${all.slice(0, max).map((g) => html`<li>${ui.row({ title: g.data.name, sub: [howWords(g.data), !mobile(g.data.phone) && !EMAIL.test(g.data.email || '') && t('no number or email')].filter(Boolean).join(', '), right: g.data.status === 'coming' ? ui.chip(t('Coming'), 'leaf') : tn('{n} person', '{n} people', g.data.count || 1), act: 'tick', id: g.id, tick: !off.has(g.id) })}</li>`)}</ul>${all.length > max && html`<button class="btn ghost wide" type="button" data-act="rest">${tn('Show {n} more family', 'Show {n} more families', Math.min(PAGE, all.length - max))}</button>`}`
        : ui.empty({ picture: F.who === 'new' ? 'flowers' : 'guests', title: F.who === 'new' && !F.cer && !F.group ? t('Everyone is invited') : t('No guests here'), text: F.who === 'coming' ? t('When guests say they are coming, they show here.') : t('Try another choice above.') })}</section>
      ${on.length > 0 && html`<div class="cd-bar"><button class="btn" type="button" data-act="start">${icon('chat')}WhatsApp</button>${S.features.mail && html`<button class="btn ghost" type="button" data-act="email" ${!mail.length && 'disabled'}>${icon('mail')}${mail.length ? t('Email {n}', { n: mail.length }) : t('No emails')}</button>`}</div>
        <p class="small muted">${t('WhatsApp does not let an app send to many people by itself, so we open one family at a time.')} ${on.length - wa.length > 0 && tn('{n} family has no phone number, so WhatsApp will ask you whom to send to.', '{n} families have no phone number, so WhatsApp will ask you whom to send to.', on.length - wa.length)}</p>`}
      <button class="btn ghost" type="button" data-act="share">${icon('share')}${t('Share in a family group')}</button></div></div></main>`;
}

// ---------- one family at a time ----------
function one(c) {
  const g = get(turn.ids[turn.i]), d = g?.data, left = turn.ids.length - turn.i;
  if (!g) return html`<main class="narrow">${ui.empty({ picture: turn.sent ? 'flowers' : 'guests', title: turn.sent ? tn('{n} card sent', '{n} cards sent', turn.sent) : t('That was the last one'), text: turn.sent && c.type === 'invitation' ? t('Replies will show in your guest list by themselves.') : t('You can come back and send more any time.'), action: { label: t('Choose more guests'), act: 'stop' } })}<a class="btn ghost" href="/guests">${t('See the guest list')}</a></main>`;
  const text = turn.text ?? words(c, { ...d, rsvp: g.rsvp });
  return html`<main><div class="cd-send"><div>${box('one', c, { guest: personal ? d.name : '', scale: 0.6, cls: 'now' })}</div>
    <div><section><div class="flex"><div class="grow"><h2>${d.name}</h2><p class="muted">${[d.phone || t('No phone number'), tn('{n} person', '{n} people', d.count || 1)].join(', ')}</p></div><button class="btn link small" type="button" data-act="edit">${t('Change')}</button></div>
      <div style="margin-top:12px" role="img" aria-label="${t('{done} of {total} finished', { done: turn.i, total: turn.ids.length })}">${ui.bar((turn.i / turn.ids.length) * 100, 'leaf')}</div><p class="small muted" style="margin-top:6px">${t('{done} of {total}', { done: turn.i + 1, total: turn.ids.length })}</p></section>
      ${turn.asking ? html`<section class="panel" style="padding:20px"><h2 tabindex="-1" id="cd-ask">${t('Did you send it to {name}?', { name: d.name })}</h2><div class="actions"><button class="btn" type="button" data-act="sent">${icon('check')}${t('Yes, next')}</button><button class="btn ghost" type="button" data-act="notyet">${t('Not yet')}</button></div></section>`
      : html`<section class="stack"><button class="btn wide" type="button" data-act="picture">${icon('share')}${t('Send the card and message')}</button>
        <button class="btn ghost wide" type="button" data-act="chat">${icon('chat')}${mobile(d.phone) ? t('Only the message, to their number') : t('Only the message')}</button>
        <p class="small muted">${t('Choose WhatsApp, then {name}. The message is copied too: if it is missing, press and hold to paste it.', { name: d.name })}</p></section>`}
      <div class="field"><label for="s-msg">${t('Message')}</label><textarea id="s-msg" name="msg" class="cd-msg" rows="7" ${c.language === 'Urdu' && html`${t('dir="rtl"')}`}>${text}</textarea></div>
      ${!turn.asking && html`<div class="actions">${c.type === 'invitation' && html`<button class="btn ghost small" type="button" data-act="mark" data-id="card by hand">${t('Gave it by hand')}</button><button class="btn ghost small" type="button" data-act="mark" data-id="phone">${t('Invited by phone')}</button>`}<button class="btn ghost small" type="button" data-act="skip">${left > 1 ? t('Skip') : t('Skip and finish')}</button></div>`}</div></div></main>`;
}
let ready = { key: '', blob: null };   // the picture is made before the tap, because phones open the share sheet only right after one
const keyOf = (c, g) => JSON.stringify([c, g?.data.name, personal, rowsFor(c), S.theme?.id]);
async function prepare(c, g) {
  const key = keyOf(c, g); if (ready.key === key) return ready.blob;
  ready = { key, blob: null };
  const blob = await cardPng(c, await options(c, { guest: personal && g ? g.data.name : '' })).catch((e) => { console.error(e); return null; });
  if (ready.key === key) ready.blob = blob; if (!blob) ready = { key: '', blob: null };
  return blob;
}
const next = () => { turn = { ...turn, i: turn.i + 1, asking: false, text: null }; scrollTo(0, 0); };
async function mark(g, how) {
  const before = { how: g.data.how || 'not yet', invitedBy: g.data.invitedBy || null, invitedOn: g.data.invitedOn || null };
  if (get(id)?.data.type === 'invitation' && !(await save(g.id, { how, invitedBy: S.user?.name || null, invitedOn: fmt.today() }))) return false;
  remember([g.id]);
  return before;
}
const typed = () => document.getElementById('s-msg')?.value ?? '';

// ---------- email ----------
const WHY = { 'no email': (n, names) => tn('{n} family has no email address: {names}.', '{n} families have no email address: {names}.', n, { names }), 'asked us to stop': (n, names) => tn('{n} family asked for no more emails: {names}.', '{n} families asked for no more emails: {names}.', n, { names }), 'today is full': (n, names) => tn('{n} family waits for tomorrow, as 200 emails a day is the most we can send: {names}.', '{n} families wait for tomorrow, as 200 emails a day is the most we can send: {names}.', n, { names }), 'could not send': (n, names) => tn('{n} email could not be sent: {names}.', '{n} emails could not be sent: {names}.', n, { names }) };
function email(c, all) {
  if (!S.user?.emailOk) return sheet({ title: t('First, your own email'), body: html`<p>${t('Guests see that the card comes from you, so please confirm your email address once.')}</p><a class="btn wide" href="/settings">${t('Open settings')}</a>` });
  // Families who already got this card are left out, unless the person asks for them too. So a send that stopped half way goes on with the rest.
  const had = mem(), before = all.filter((g) => had.has(g.id)).length, sent = [], skipped = [], handled = new Set();
  let too = before === all.length;
  const todo = () => all.map((g) => g.id).filter((x) => !handled.has(x) && (too || !had.has(x))), says = () => html`${icon('mail')}${tn('Send {n} email', 'Send {n} emails', todo().length)}`;
  const s = sheet({ title: tn('Email {n} family', 'Email {n} families', all.length), body: html`<div data-in><p>${c.type === 'invitation' ? t('Each family gets the card, their own name in the letter and a button to reply. They cannot see who else got it.') : t('Each family gets the card, their own name in the letter and a button to see the details. They cannot see who else got it.')}</p><div class="cd-full" style="max-width:180px">${box('mail', c, { size: 'short', scale: 0.4 })}</div>${before > 0 && html`<label class="check"><span>${tn('Send again to {n} family that already got this card', 'Send again to {n} families that already got this card', before)}</span><input class="switch" type="checkbox" role="switch" data-too ${too && 'checked'}></label>`}</div>`, foot: html`<button class="btn" type="button" data-go>${says()}</button>` });
  s.root.querySelector('[data-too]')?.addEventListener('change', (e) => { too = e.target.checked; const b = s.root.querySelector('[data-go]'); b.innerHTML = says(); b.disabled = !todo().length; });
  mount(s.root);
  s.root.querySelector('[data-go]').onclick = async (e) => {
    const b = e.currentTarget, ids = todo(), whole = ids.length + handled.size, note = (r) => { sent.push(...r.sent); skipped.push(...r.skipped); for (const x of [...r.sent, ...r.skipped.map((y) => y.id)]) handled.add(x); remember(r.sent); }; b.disabled = true; s.root.querySelector('[data-too]')?.setAttribute('disabled', ''); b.textContent = t('Sending');
    try {
      const jpg = await cardJpeg(c, await options(c, { size: 'short' })), image = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = () => no(f.error); f.readAsDataURL(jpg); });
      // Small groups, so each answer comes back before the phone stops waiting.
      for (let i = 0; i < ids.length; i += 25) {
        const part = ids.slice(i, i + 25), was = new Map(part.map((x) => [x, get(x)?.rev]));
        b.textContent = t('Sending {done} of {total}', { done: Math.min(handled.size + 25, whole), total: whole });
        try { note(await api('POST', `/weddings/${S.wid}/send`, { card: id, guests: part, image })); } catch (x) {
          // The answer may be lost although the emails went out. The guest list then says so.
          if (x.status === 0) { await sync(); note({ sent: part.filter((y) => get(y)?.data.how === 'email' && get(y).data.invitedOn === fmt.today() && get(y).rev !== was.get(y)), skipped: [] }); }
          throw x;
        }
      }
      const by = Object.entries(WHY).map(([k, says]) => [skipped.filter((x) => x.why === k), says]).filter(([x]) => x.length);
      s.root.querySelector('[data-in]').innerHTML = html`${ui.empty({ picture: sent.length ? 'cards' : 'offline', title: sent.length ? tn('{n} email sent', '{n} emails sent', sent.length) : t('No emails were sent'), text: sent.length ? t('They should arrive in a few minutes.') : '' })}${by.map(([x, says]) => { const names = x.slice(0, 6).map((y) => get(y.id)?.data.name).filter(Boolean).join(', '); return html`<p class="notice">${says(x.length, x.length > 6 ? t('{names} and others', { names }) : names)}</p>`; })}`;
      const foot = s.root.querySelector('.sheet-foot'); foot.innerHTML = html`<button class="btn" type="button" data-close>${t('Close')}</button>`;
      if (sent.length) celebrate(foot); sync(); refresh();
    } catch (x) { console.error(x); toast(x instanceof ApiError ? x.message : t('The emails were not sent. Please try again.')); b.disabled = false; b.textContent = handled.size ? tn('Send the other {n}', 'Send the other {n}', todo().length) : t('Try again'); if (handled.size && !todo().length) s.close(); }
  };
}

export default {
  title: t('Send the card'),
  async render({ cardId }) {
    await styles();
    if (id !== cardId) { id = cardId; off = new Set(); turn = null; max = PAGE; F = { who: null, cer: '', group: '' }; }
    const c = card();
    if (!c) return html`${ui.head({ title: t('Send a card'), back: '/cards' })}<main>${ui.empty({ picture: 'cards', title: t('This card is not here'), text: t('It may have been deleted.'), action: { label: t('See all cards'), href: '/cards' } })}</main>`;
    F.who ||= (WHO[c.type] || WHO.invitation)[0][0];
    return html`${ui.head({ title: turn ? t('Send one by one') : c.type === 'invitation' ? t('Send invitations') : c.type === 'update' ? t('Send the update') : t('Send thank-yous'), sub: c.title, back: `/card/${id}`, action: turn && { label: t('Stop sending'), act: 'stop', icon: 'close' } })}${turn ? one(c) : choose(c)}`;
  },
  after(page) {
    mount(page);
    const c = card(); if (!c) return;
    if (turn && get(turn.ids[turn.i])) prepare(c, get(turn.ids[turn.i])); else if (!turn) prepare(c, null);
    if (turn?.asking) document.getElementById('cd-ask')?.focus({ preventScroll: true });
    const m = page.querySelector('#s-msg'); if (m) m.oninput = () => { turn.text = m.value; m.defaultValue = m.value; };
  },
  actions: {
    who: (el) => { F.who = el.dataset.id; off = new Set(); max = PAGE; },
    cer: (el) => { F.cer = el.value; off = new Set(); }, group: (el) => { F.group = el.value; off = new Set(); }, side: (el) => { S.side = el.value; off = new Set(); },
    names: (el) => { personal = el.checked; store.set('card-names', personal ? null : 'no'); },
    tick: (el) => { const x = el.dataset.id; off.has(x) ? off.delete(x) : off.add(x); },
    all: () => { const all = pool(card().type); off = all.some((g) => off.has(g.id)) ? new Set() : new Set(all.map((g) => g.id)); },
    rest: () => { max += PAGE; }, again: () => { F.again = true; },
    start: () => { const ids = pool(card().type).filter((g) => !off.has(g.id)).sort((a, b) => mobile(b.data.phone) - mobile(a.data.phone)).map((g) => g.id); turn = { ids, i: 0, sent: 0, asking: false, text: null }; scrollTo(0, 0); },
    stop: () => { turn = null; F.who = null; },
    email: () => { email(card(), pool(card().type).filter((g) => !off.has(g.id) && EMAIL.test(g.data.email || ''))); },
    async picture() {
      const c = card(), g = get(turn.ids[turn.i]), text = typed(), blob = ready.key === keyOf(c, g) && ready.blob;
      if (!blob) { toast(t('Making the card. Please tap again in a moment.')); prepare(c, g); return; }
      navigator.clipboard?.writeText(text).catch(() => {});   // some phones drop the words when a picture is shared
      const did = await shareImage(blob, text, fileName(c, 'png'));
      if (did === 'saved') whatsapp(g.data.phone, text);   // a computer: the picture is in downloads, the chat opens with the message
      if (did !== 'stopped') turn = { ...turn, asking: true };
    },
    chat: () => { const g = get(turn.ids[turn.i]); whatsapp(g.data.phone, typed()); turn = { ...turn, asking: true }; },
    async sent(el) { const g = get(turn.ids[turn.i]); if (await mark(g, 'WhatsApp')) { turn.sent++; if (turn.i === turn.ids.length - 1) celebrate(el); next(); } },
    notyet: () => { turn = { ...turn, asking: false }; },
    skip: () => next(),
    async mark(el) { const g = get(turn.ids[turn.i]), was = await mark(g, el.dataset.id); if (was) { turn.sent++; next(); toast(t('Saved for {name}', { name: g.data.name }), { undo: () => { save(g.id, was); if (turn) { turn = { ...turn, i: Math.max(0, turn.i - 1), sent: turn.sent - 1 }; refresh(); } } }); } },
    edit: () => { form('guest', { item: get(turn.ids[turn.i]), fields: ['name', 'phone', 'email', 'count'] }); },
    async share() {
      const c = card(), blob = ready.key === keyOf(c, null) && ready.blob; if (!blob) { toast(t('Making the card. Please tap again in a moment.')); prepare(c, null); return; }
      const text = words(c, null).replace(/^[^\n]*\n\n/, ''); await shareImage(blob, text, fileName(c, 'png'));
    },
  },
};
