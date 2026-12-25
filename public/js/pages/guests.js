// The guest list: who is invited, how they were invited, who is coming, and every fast way to add names.
// guest.js (one guest) and seating.js (tables, rooms, food counts) use the helpers exported here.
import { S, API_BASE, add, bus, bySide, confirmSheet, copy, fmt, form, get, go, headcount, html, icon, list, openAdd, remove, save, saveMany, sheet, sync, toast, ui, whatsapp, ceremonyName } from '../core.js';
import { listText, numberText, problem, t, tn, word } from '../i18n.js';
import { KINDS, LIMITS, clean } from '../schema.js';

const and = (names) => listText(names.filter(Boolean));
const G = KINDS.guest.f;
export const SAY = { coming: [t('Coming'), 'leaf'], waiting: [t('Waiting'), 'sand'], 'not coming': [t('Can\'t come'), 'grey'] };
export const SIDE = { bride: t('Bride\'s side'), groom: t('Groom\'s side'), both: t('Both families') };
export const HOW = { WhatsApp: ['WhatsApp', 'chat'], 'card by hand': [t('By hand'), 'cards'], phone: [t('Phone'), 'phone'], email: [t('Email'), 'mail'], 'not yet': [t('Not yet'), 'clock'] };
const PAGE = 40, LATE = 10;   // LATE: days without a reply before we suggest asking again
const CLEAR = { q: '', reply: '', how: '', cer: '', group: '', need: '', sort: 'name' };
const F = { ...CLEAR, max: PAGE };
let asked = '';   // the address whose filters were last used

// ---------- numbers ----------
export const size = (g) => g.count || 1;
export const here = (g) => g.status === 'coming' ? g.coming ?? size(g) : size(g);
export const replyAt = (g, cid) => g.status === 'coming' && cid && g.attending?.length && !g.attending.includes(cid) ? 'not coming' : SAY[g.status] ? g.status : 'waiting';
export function totals(guests, cid) {
  const it = { invited: 0, coming: 0, waiting: 0, no: 0 };
  for (const g of guests) {
    const all = size(g), r = replyAt(g, cid), n = here(g);
    if (r === 'coming') { it.coming += n; it.no += Math.max(0, all - n); it.invited += Math.max(all, n); } else { it[r === 'waiting' ? 'waiting' : 'no'] += all; it.invited += all; }
  }
  return it;
}
export const sum = (guests) => guests.reduce((n, g) => n + here(g), 0);
export const plainText = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
export const people = (n) => tn('{n} person', '{n} people', n);
export const names = (ids) => (ids || []).map((id) => get(id)?.name).filter(Boolean);
const shortDate = (d) => fmt.date(d).replace(/^\w+ /, '');

// ---------- how they were invited ----------
// Older lists only kept "sent: true", which meant WhatsApp.
export const howOf = (g) => g.how && g.how !== 'not yet' ? g.how : g.sent ? 'WhatsApp' : 'not yet';
export function howLine(g) {
  const h = howOf(g), by = g.invitedBy, on = shortDate(g.invitedOn);
  return h === 'not yet' ? t('Not invited yet') : [h === 'card by hand' ? (by ? t('Card given by {name}', { name: by }) : t('Card given by hand')) : h === 'phone' ? (by ? t('Called by {name}', { name: by }) : t('Called on the phone')) : HOW[h][0], on].filter(Boolean).join(', ');
}
const inviteData = (how) => how === 'not yet' ? { how, sent: false, invitedBy: null, invitedOn: null } : { how, sent: how === 'WhatsApp', invitedBy: S.user?.name || null, invitedOn: fmt.today() };
// Changes many guests at once, with Undo. data: the new values, or a function that gives them for one guest.
export async function change(ids, data, said) {
  const edits = ids.map(get).filter(Boolean).map((g) => ({ id: g.id, data: typeof data === 'function' ? data(g) : data, was: g.data })).filter((e) => e.data);
  const back = edits.map((e) => ({ id: e.id, data: Object.fromEntries(Object.keys(e.data).map((k) => [k, e.was[k] ?? null])) }));
  if (!edits.length) return true;
  const ok = await saveMany(edits.map(({ id, data: d }) => ({ id, data: d })));
  if (ok && said) toast(said, { undo: () => saveMany(back) });
  return ok;
}
export const markHow = (ids, how) => change(ids, inviteData(how), how === 'not yet' ? t('Marked as not invited yet') : t('{names} marked: {how}', { names: ids.length === 1 ? get(ids[0])?.name : tn('{n} invitation', '{n} invitations', ids.length), how: { WhatsApp: t('invited on WhatsApp'), 'card by hand': t('card given'), phone: t('called'), email: t('invited by email') }[how] }));
export const setReply = (id, v) => { const g = get(id); return v === (g.status || 'waiting') ? null : change([id], v === 'coming' ? { status: v, coming: g.coming || size(g), attending: g.attending?.length ? g.attending : g.invited || [] } : { status: v, coming: null, attending: [], ...(v === 'not coming' ? { jain: null, nonveg: null } : {}) }, `${g.name}: ${SAY[v][0].toLowerCase()}`); };

// ---------- the table a guest sits at ----------
// Kept as one plain line in the guest's notes ("Table: Table 4, 10 chairs"), so everyone planning sees the same seats.
const TABLE = /^Table: (.+?)(?:, (\d{1,3}) chairs)?$/m;
export const tableOf = (g) => { const m = TABLE.exec(g.notes || ''); return m ? { name: m[1], chairs: +m[2] || 10 } : null; };
export const notesOf = (g) => (g.notes || '').replace(TABLE, '').replace(/\n{2,}/g, '\n').trim();
export const seatAt = (g, name, chairs = 10) => ({ notes: [notesOf(g), name && `Table: ${name}, ${chairs} chairs`].filter(Boolean).join('\n') || null });

// ---------- WhatsApp ----------
// Digits with the country code, or null. Ten-digit Indian numbers get 91.
export function waNumber(phone) {
  const raw = String(phone ?? '').trim();
  let d = raw.replace(/\D/g, '');
  if (!raw.startsWith('+')) {
    if (d.startsWith('00')) d = d.slice(2);
    else if (/^0[6-9]\d{9}$/.test(d)) d = d.slice(1);
    if (/^[6-9]\d{9}$/.test(d)) d = '91' + d;
    else if (d.length < 11) return null;
  }
  d = d.replace(/^910(?=[6-9]\d{9}$)/, '91');
  return /^[1-9]\d{7,14}$/.test(d) && (!d.startsWith('91') || /^91[6-9]\d{9}$/.test(d)) ? d : null;
}
export const niceNumber = (p) => { const n = waNumber(p); return !n ? p : n.startsWith('91') ? n.replace(/^91(\d{5})/, '$1 ') : `+${n}`; };
export const linkFor = (g) => g.rsvp ? `${API_BASE || location.origin}/rsvp/${g.rsvp}` : '';
const couple = () => and([S.wedding?.bride, S.wedding?.groom]) || t('our family');
function eventLines(g) {
  const on = list('ceremony').filter((c) => g.invited?.includes(c.id)), show = on.slice(0, 6);
  return show.map((c) => `*${ceremonyName(c).replace(/\*/g, '')}*${c.date ? `: ${[fmt.date(c.date), fmt.time(c.time)].filter(Boolean).join(', ')}` : ''}${c.venue ? `\n${c.venue}` : ''}`)
    .concat(on.length > show.length ? [t('And {n} more, in the link below.', { n: on.length - show.length })] : []).join('\n');
}
const FIRST_WORDS = () => t('Dear {name},\n\nWith great joy, we invite you to the wedding of {couple}.\n\n{events}\n\nPlease tell us if you can come. Tap here:\n{link}\n\nWith love,\nBoth our families', { couple: couple() });
const ASK_WORDS = () => t('Dear {name},\n\nWe hope you got our invitation to the wedding of {couple}. It will help us to know if you can come. It takes one minute here:\n{link}\n\nWith love,\nBoth our families', { couple: couple() });
export const fill = (words, parts) => words.replace(/\{(name|events|link)\}/g, (_, k) => parts[k]).replace(/\n{3,}/g, '\n\n').trim();
export const unfill = (text, parts) => ['events', 'link', 'name'].reduce((it, k) => parts[k] ? it.replaceAll(parts[k], `{${k}}`) : it, text);

// A sheet that draws itself again. Buttons use data-do, inputs use data-on.
export function living(title, view, does, onChange) {
  const { root, close } = sheet({ title, body: '' }), body = root.querySelector('.sheet-body');
  const paint = () => {
    if (!root.isConnected) return;
    const at = body.contains(document.activeElement) && document.activeElement, key = at && ['do', 'on', 'v'].filter((k) => at.dataset[k]).map((k) => `[data-${k}="${CSS.escape(at.dataset[k])}"]`).join('');
    body.innerHTML = view();
    if (at) ((key && body.querySelector(key)) || root.querySelector('h2')).focus({ preventScroll: true });
  };
  const run = (attr) => (e) => { const el = e.target.closest?.(`[data-${attr}]`); if (el && !el.disabled) does[el.dataset[attr]]?.(el, e); };
  body.addEventListener('click', run('do'));
  body.addEventListener('change', run('on'));
  body.addEventListener('input', (e) => { if (e.target.dataset.type) does[e.target.dataset.type]?.(e.target, e); });
  const changed = () => onChange?.(paint);
  bus.addEventListener('change', changed);
  root.addEventListener('close', (e) => { if (e.target === root) bus.removeEventListener('change', changed); });
  paint();
  return { root, close, paint, title: (it) => { root.querySelector('h2').textContent = it; } };
}

// Tick guests from a list. Answers with their ids, or null when closed. none: true lets them save with nothing ticked.
export const chooseGuests = ({ title, guests, on = [], yes = t('Next'), none = false, sub = (g) => [SIDE[g.side], g.group].filter(Boolean).join(', ') }) => new Promise((done) => {
  const picked = new Set(on); let out = null;
  const s = sheet({ title, body: html`<div class="field"><label for="g-find">${t('Search guests')}</label><div class="search">${icon('search')}<input type="search" id="g-find" data-find autocomplete="off" enterkeyhint="search"></div></div>
    ${guests.length > 2 && html`<button class="btn ghost small" type="button" data-every>${t('Tick all')}</button>`}
    <div class="checks">${guests.map((g) => html`<label class="check" data-n="${plainText(`${g.name} ${g.group || ''} ${g.phone || ''}`)}"><input type="checkbox" value="${g.id}" ${picked.has(g.id) ? 'checked' : ''}><span>${g.name}<span class="sub">${sub(g)}</span></span><b>${here(g)}</b></label>`)}</div><p class="muted center" data-nobody hidden>${t('No one with that name.')}</p>`,
    foot: html`<button class="btn" type="button" data-ok></button>` });
  const q = (x) => s.root.querySelector(x), boxes = [...s.root.querySelectorAll('.checks input')], ok = q('[data-ok]'), every = q('[data-every]');
  const count = () => {
    const n = guests.filter((g) => picked.has(g.id)).reduce((it, g) => it + here(g), 0); ok.disabled = !picked.size && !none; ok.textContent = picked.size ? `${yes}, ${people(n)}` : yes;
    if (every) every.textContent = boxes.filter((b) => !b.parentElement.hidden).every((b) => b.checked) ? t('Clear all') : t('Tick all');
  };
  q('.checks').addEventListener('change', (e) => { picked[e.target.checked ? 'add' : 'delete'](e.target.value); count(); });
  q('[data-find]').addEventListener('input', (e) => { const w = plainText(e.target.value).trim(); let any = false; for (const b of boxes) { const row = b.parentElement; row.hidden = !row.dataset.n.includes(w); any ||= !row.hidden; } q('[data-nobody]').hidden = any; count(); });
  every?.addEventListener('click', () => { const show = boxes.filter((b) => !b.parentElement.hidden), all = show.every((b) => b.checked); for (const b of show) { b.checked = !all; picked[all ? 'delete' : 'add'](b.value); } count(); });
  ok.onclick = () => { out = [...picked]; s.close(); };
  s.root.addEventListener('close', (e) => { if (e.target === s.root) done(out); });
  count();
});

// One guest after another on WhatsApp. kind: 'invite' or 'ask' (they have not replied yet).
export function inviteSheet(ids, kind = 'invite') {
  const ask = kind === 'ask';
  let i = 0, asking = false, sent = 0, busy = false, words = ask ? ASK_WORDS() : FIRST_WORDS();
  const now = () => { while (i < ids.length && !get(ids[i])) i++; return get(ids[i]); };
  const parts = (g) => ({ name: g.name, events: eventLines(g), link: linkFor(g) });
  const wa = (g, text) => `https://wa.me/${waNumber(g.phone) || ''}?text=${encodeURIComponent(text)}`;
  const next = () => { i++; asking = false; s.paint(); s.root.querySelector('.sheet-body').scrollTop = 0; };
  const view = () => {
    const g = now();
    if (!g) return html`<div class="empty">${ui.picture('send')}<h2>${sent ? t('All done') : t('That was the last one')}</h2><p>${sent ? [ask ? tn('{n} message sent.', '{n} messages sent.', sent) : tn('{n} invitation sent.', '{n} invitations sent.', sent), t('Replies will show in your guest list by themselves.')].join(' ') : t('You can come back to these guests any time.')}</p><button class="btn" type="button" data-do="close">${t('Close')}</button></div>`;
    const many = ids.length > 1 && html`<div><p class="muted small">${t('Guest {n} of {total}', { n: i + 1, total: ids.length })}</p>${ui.bar((i / ids.length) * 100, 'thin')}</div>`;
    if (asking) return html`${many}<p class="num">${t('Did you send the message to {name}?', { name: g.name })}</p>
      <button class="btn wide" type="button" data-do="yes" ${busy && 'disabled'}>${icon('check', 20)}${t('Yes, I sent it')}</button><button class="btn ghost wide" type="button" data-do="no" ${busy && 'disabled'}>${t('No, not yet')}</button>${ids.length > 1 && html`<button class="btn link wide" type="button" data-do="skip">${t('Skip this guest')}</button>`}`;
    if (!g.rsvp) return html`${many}<p>${t('Making the link for {name}. One moment.', { name: g.name })}</p>`;
    const text = fill(words, parts(g)), num = waNumber(g.phone);
    return html`${many}<div><p class="num">${g.name}</p><p class="muted">${num ? niceNumber(g.phone) : g.phone || t('No number saved')}</p></div>
      ${!num && html`<p class="notice">${g.phone ? t('This number does not look right.') : t('There is no number for this guest.')} ${t('WhatsApp will ask you who to send it to.')}</p>`}
      ${!ask && !g.invited?.length && html`<p class="notice">${t('No ceremonies are picked for this guest, so the message does not list any. You can pick them with Change guest.')}</p>`}
      <div class="field"><label for="inv-text">${t('Message')}</label><textarea id="inv-text" rows="9" data-type="words" style="max-height:38dvh">${text}</textarea>${ids.length > 1 && html`<span class="hint">${t('If you change the words, the next guests get them too.')}</span>`}</div>
      <a class="btn wide" data-do="open" target="_blank" rel="noopener" href="${wa(g, text)}">${icon('chat', 22)}${t('Open WhatsApp')}</a>
      <div class="actions"><button class="btn ghost small" type="button" data-do="copy">${t('Copy message')}</button><button class="btn ghost small" type="button" data-do="edit">${t('Change guest')}</button>${ids.length > 1 && html`<button class="btn ghost small" type="button" data-do="skip">${t('Skip')}</button>`}</div>`;
  };
  const s = living(ask ? t('Ask for a reply') : t('Invite on WhatsApp'), view, {
    words: (el) => { const g = now(); words = unfill(el.value, parts(g)); s.root.querySelector('[data-do=open]').href = wa(g, el.value); },
    open: () => setTimeout(() => { asking = true; s.paint(); }, 400),
    copy: () => copy(s.root.querySelector('textarea').value),
    edit: () => { form('guest', { item: now(), onSaved: () => { tidyReply(ids[i]); s.paint(); } }); },
    yes: async () => { busy = true; s.paint(); const ok = ask || await save(ids[i], inviteData('WhatsApp')); busy = false; if (ok) { sent++; next(); } else s.paint(); },
    no: () => { asking = false; s.paint(); }, skip: next, close: () => s.close(),
  }, (paint) => { const g = get(ids[i]); if (!g || (!asking && !s.root.querySelector('textarea'))) paint(); });
  if (now() && !now().rsvp) sync();
}
const toInvite = () => bySide(list('guest')).filter((g) => howOf(g) === 'not yet' && replyAt(g) === 'waiting').sort((a, b) => !waNumber(a.phone) - !waNumber(b.phone) || byName(a, b));
function sendSheet() {
  const left = toInvite();
  if (!left.length) return toast(t('Everyone here is already invited. To send again, open a guest.'));
  const pick = (id, picture, title, text) => html`<button class="pick" type="button" data-do="${id}">${ui.picture(picture)}<span class="grow"><b>${title}</b>${text}</span>${icon('next', 20)}</button>`;
  const ask = async (how, title) => { s.close(); const ids = await chooseGuests({ title, guests: left, yes: t('Mark as invited') }); if (ids) markHow(ids, how); };
  const s = living(t('How will you invite them?'), () => html`<p class="muted">${tn('{n} family is not invited yet, {people}.', '{n} families are not invited yet, {people}.', left.length, { people: people(left.reduce((n, g) => n + size(g), 0)) })}</p>
    <div class="stack" style="gap:12px">${pick('cards', 'cards', t('Send a wedding card'), S.features.mail ? t('A picture card with their name, by WhatsApp or email') : t('A picture card with their name, by WhatsApp'))}${pick('wa', 'send', t('Send a WhatsApp message'), t('Words and a reply link, one guest at a time'))}
    ${pick('hand', 'paper', t('We gave the card by hand'), t('Tick the families you visited'))}${pick('phone', 'phone', t('We called them'), t('Tick the families you phoned'))}</div>`, {
    cards: () => { s.close(); go('/cards'); }, wa: () => { s.close(); inviteSheet(left.map((g) => g.id)); }, hand: () => ask('card by hand', t('Who got the card?')), phone: () => ask('phone', t('Whom did you call?')),
  });
}

// ---------- adding ----------
// Someone changed from "can't come" keeps a zero; that would count as nobody.
export function tidyReply(id) { const g = get(id); if (g?.status === 'coming' && g.coming === 0) save(id, { coming: size(g) }); }
export const edit = (item, more = {}) => form('guest', { item, onSaved: (g) => g && tidyReply(g.id), ...more });
// Most guests come to the wedding and the reception. Family rituals are ticked by hand.
const usual = () => { const all = list('ceremony'), big = all.filter((c) => /^(wedding|reception)(-\d)?$/.test(c.key)); return (big.length ? big : all.filter((c) => c.stage !== 'match')).map((c) => c.id); };

// ---------- reading pasted names and CSV files ----------
export function parseCsv(text, sep = ',') {
  const rows = []; let row = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; }, endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}
const HEADS = {
  email: /e-?mail/, how: /^how (they were )?invited$|^invited (how|on whatsapp)$/, invitedBy: /^invited by$/, invitedOn: /^invited on$/, table: /^table( (no|number|name))?\.?$/,
  name: /^(guest |full |family |first |middle |last |sur ?)?names?$/, count: /^(people|persons?|pax|count|total|head ?count|members|qty|quantity|(no|number|num)\.? of .*|guest count)$/, phone: /phone|mobile|whats ?app|contact|cell/,
  side: /^(side|bride or groom|bride\/groom)$/, group: /^(group|relation(ship)?|city|town|place|category)$/, invited: /^(ceremon(y|ies)|functions?|events?)$/, status: /^(reply|status|rsvp|response)$/, coming: /^(coming|confirmed|attending)$/,
  attending: /^attending events$/, nonveg: /non.?veg/, jain: /jain/, stay: /needs? (a )?room|^stay|accommodation/, room: /hotel|^room/, travel: /arrival|travel|flight|train/, sent: /^invit(e|ation) sent$|^sent$/, notes: /^(notes?|remarks?|comments?)$/,
};
export const COLS = ['name', 'side', 'group', 'phone', 'count', 'status', 'coming', 'invited', 'attending', 'jain', 'nonveg', 'stay', 'room', 'travel', 'email', 'how', 'invitedBy', 'invitedOn', 'table', 'notes'];
const PLAIN = (k) => k === 'table' ? word('Table') : k === 'sent' ? word('Invite sent') : G[k].l, LABEL = (k) => t(PLAIN(k));
const headFor = (h) => { const x = h.toLowerCase().trim(); return COLS.find((k) => PLAIN(k).toLowerCase() === x || LABEL(k).toLowerCase() === x) || Object.keys(HEADS).find((k) => HEADS[k].test(x)) || ''; };
const digits = (s) => s.replace(/\D/g, '').length;
const phoneish = (s) => digits(s) >= 8 && /^[+\d\s().,/;'e-]+$/i.test(s);
const INDIAN = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/, ANY = /\+\d[\d\s-]{7,}\d|(?<!\d)\d{10,14}(?!\d)/;
// "1. Suresh uncle - 6  98450 12345" → name, people, phone
export function splitLine(line) {
  let s = line.replace(/^\s*(?:[-*•–]|\d{1,3}[.)])\s+/, '').trim(), phone = '', count = '';
  const p = INDIAN.exec(s) || ANY.exec(s);
  if (p) { phone = p[0]; s = `${s.slice(0, p.index)} ${s.slice(p.index + p[0].length)}`; }
  s = s.replace(/[\s,;:-]+$/, '');
  const n = /[\s(x×:,;-]+(\d{1,3})\s*(?:people|persons?|pax|members|nos?\.?)?\s*\)?$/i.exec(s);
  if (n && n.index) { count = n[1]; s = s.slice(0, n.index); }
  return [s.replace(/[\s,;:(-]+$/, '').replace(/^[\s,;:-]+/, '').replace(/\s+/g, ' '), count, phone];
}
// → { heads: [text], map: [field or ''], rows: [[cell]] }
export function readTable(text) {
  text = String(text).replace(/^\ufeff/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim()), some = lines.slice(0, 20).join('\n'), many = (c) => some.split(c).length - 1;
  const sep = many('\t') ? '\t' : many(';') > many(',') ? ';' : many(',') ? ',' : null;
  let rows = parseCsv(text, sep || '\0');
  if (!rows.length) return { heads: [], map: [], rows: [] };
  if (rows.length === 1 && rows[0].length > 1 && !/\d/.test(text) && rows[0].filter(headFor).length < 2) rows = rows[0].filter(Boolean).map((n) => [n]);
  const found = rows[0].map(headFor), headed = rows.length > 1 && found.some(Boolean) && !rows[0].some((c) => phoneish(c) || /^\d+$/.test(c));
  let heads = headed ? rows.shift() : [];
  // Loose lines such as "Shah family, 4, 98450 55502" are read one by one, so a line may leave parts out.
  const loose = !headed && sep === ',' && rows.every((r) => r.length <= 3 && /\p{L}/u.test(r[0])) && !rows.some((r) => r.slice(1).some((c) => /^(bride|groom|both)\b/i.test(c)));
  if (loose) return { heads: ['', '', ''], map: ['name', 'count', 'phone'], rows: rows.map((r) => splitLine(r.filter(Boolean).join(', '))) };
  const wide = rows.reduce((m, r) => Math.max(m, r.length), heads.length);
  if (wide === 1) { rows = rows.map((r) => splitLine(r[0])).filter((r) => r[0] || r[2]); return { heads: ['', '', ''], map: ['name', 'count', 'phone'], rows }; }
  rows = rows.map((r) => Array.from({ length: wide }, (_, i) => (r[i] || '').replace(/^'(?=[=+\-@])/, '')));
  heads = Array.from({ length: wide }, (_, i) => heads[i] || '');
  const col = (i) => rows.map((r) => r[i]).filter(Boolean), used = new Set(), most = (i, ok) => { const c = col(i); return c.length > 0 && c.filter(ok).length >= c.length / 2; };
  const take = (k, i) => { if (!k || (used.has(k) && !(headed && k === 'name')) || (k === 'phone' && !col(i).some((c) => digits(c) >= 8))) return ''; used.add(k); return k; };
  const map = heads.map((h, i) => headed ? take(headFor(h), i) : take(most(i, phoneish) ? 'phone' : most(i, (c) => /^\d{1,3}$/.test(c)) ? 'count' : most(i, (c) => /^(bride|groom|both)\b/i.test(c)) ? 'side' : col(i).length ? used.has('name') ? 'group' : 'name' : '', i));
  if (!map.includes('name')) { const i = map.findIndex((k, j) => !k && most(j, (c) => /\p{L}/u.test(c))); if (i >= 0) map[i] = 'name'; }
  return { heads, map, rows };
}
export function tidyPhone(v) {
  let s = String(v || '').split(/[,;/]|\bor\b/i)[0].trim().replace(/\.0+$/, '');
  if (s.length > 20) s = (s.startsWith('+') ? '+' : '') + s.replace(/\D/g, '');
  return s.slice(0, 20);
}
const YES = { test: (v) => /^(y|yes|true|1|ok|done|sent|needed|haan)$/i.test(v) || v === t('Yes') };
// A list saved from here in the reader's own language comes back right.
const ours = (words, v) => Object.keys(words).find((k) => [words[k]].flat()[0] === v.trim());
const sideOf = (v) => ours(SIDE, v) || Object.keys(SIDE).find((k) => fmt.label(k) === v.trim()) || (/both/i.test(v) ? 'both' : /groom|boy/i.test(v) ? 'groom' : /bride|girl/i.test(v) ? 'bride' : null);
const howFrom = (v) => ours(HOW, v) || (/whats/i.test(v) ? 'WhatsApp' : /hand|card/i.test(v) ? 'card by hand' : /phone|call/i.test(v) ? 'phone' : /mail/i.test(v) ? 'email' : 'not yet');
const dayFrom = (v) => { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v), d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v; return /^\d{4}-\d\d-\d\d$/.test(d) ? d : null; };
const statusOf = (v) => ours(SAY, v) || (/not|can.?t|^no?$|declin|regret/i.test(v) ? 'not coming' : /com|^y(es)?$|accept|confirm/i.test(v) ? 'coming' : 'waiting');
const same = (n) => plainText(n).replace(/\s+/g, ' ').trim(), last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
export function toGuests({ map, rows }, { side = 'bride', invited = [], ceremonies = [], existing = [], keepSame = false } = {}) {
  const good = [], bad = [], seen = new Map(); let same_ = 0, odd = 0;
  const note = (g) => { const k = same(g.name); seen.set(k, [...(seen.get(k) || []), last10(g.phone)]); };
  const refs = (v) => /^(all|every)/i.test(v) ? invited : v.split(/[;|]/.test(v) ? /[;|]/ : ',').map((n) => ceremonies.find((c) => same(c.name) === same(n))?.id).filter(Boolean);
  existing.forEach(note);
  rows.forEach((r, at) => {
    const g = { side, invited, count: 1 }; let table = '';
    map.forEach((k, i) => {
      const v = (r[i] || '').trim(); if (!k || !v) return;
      if (k === 'name') g.name = g.name ? `${g.name} ${v}` : v;
      else if (k === 'phone') g.phone = tidyPhone(v);
      else if (k === 'side') g.side = sideOf(v) || side;
      else if (k === 'status') g.status = statusOf(v);
      else if (k === 'how') g.how = howFrom(v);
      else if (k === 'invitedOn') { const d = dayFrom(v); if (d) g.invitedOn = d; }
      else if (k === 'table') table = v.slice(0, 60);
      else if (k === 'sent') { if (YES.test(v)) g.how = 'WhatsApp'; }
      else if (k === 'invited' || k === 'attending') { const ids = refs(v); if (ids.length) g[k] = ids; }
      else if (G[k].t === 'num') g[k] = /^\D*(\d+)(\.0+)?\D*$/.exec(v)?.[1] ?? v;
      else if (G[k].t === 'bool') g[k] = YES.test(v);
      else g[k] = v;
    });
    if (table) g.notes = seatAt(g, table).notes;
    const { data, errors } = clean('guest', g), why = Object.entries(errors)[0];
    if (why) return bad.push({ row: at + 1, name: g.name || '', why: why[0] === 'name' ? problem(why[1]) : `${LABEL(why[0])}: ${problem(why[1]).toLowerCase()}` });
    const old = seen.get(same(data.name)), p = last10(data.phone);
    if (old?.some((o) => !o || !p || o === p)) { same_++; if (!keepSame) return; }
    if (data.phone && !waNumber(data.phone)) odd++;
    note(data); good.push(data);
  });
  return { good, bad, same: same_, odd };
}
// Contacts shared from a phone (.vcf) → the same shape as readTable
export function readCards(text) {
  const words = (v, how) => (/quoted-printable/i.test(how) ? new TextDecoder().decode(Uint8Array.from(v.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).split(''), (c) => c.charCodeAt(0) & 255)) : v).replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim();
  const rows = text.replace(/=\r?\n(?=[=\w])/g, '').replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).map((card) => {
    const find = (k) => { const m = new RegExp(`^(?:item\\d+\\.)?${k}((?:;[^:\\n]*)?):(.*)$`, 'im').exec(card); return m ? words(m[2], m[1]) : ''; };
    return [find('FN') || find('N').split(';').filter(Boolean).reverse().join(' ') || find('ORG'), find('TEL').replace(/^tel:/i, ''), find('EMAIL')];
  }).filter((r) => r[0]);
  return { heads: ['', '', ''], map: ['name', 'phone', 'email'], rows };
}
async function fileText(file) {
  if (file.size > 3e6) throw new Error(t('This file is too big. Please use a file with only your guest list.'));
  const b = new Uint8Array(await file.arrayBuffer());
  if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf)) throw new Error(t('This is an Excel file. In Excel, choose Save as, pick CSV, and then choose that new file here.'));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.subarray(0, 2000).includes(0)) throw new Error(t('We could not read this file. Please choose a CSV file or a contacts file.'));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

// Android phones let a website ask for chosen contacts. Elsewhere the choice is not shown.
const canPick = () => !API_BASE && typeof navigator.contacts?.select === 'function';
async function pickContacts() {
  try {
    const got = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
    return got.length ? { heads: ['', '', ''], map: ['name', 'phone', 'email'], rows: got.map((c) => [c.name?.[0] || c.tel?.[0] || '', c.tel?.[0] || '', c.email?.[0] || '']) } : null;
  } catch { toast(t('Your phone did not open the contacts. You can paste the names instead.')); return null; }
}
let lastSide = 'bride';
async function quickAdd(line) {
  const [name, count, phone] = splitLine(line);
  if (!name) { toast(t('Please write a name first.')); return null; }
  const twin = list('guest').find((g) => same(g.name) === same(name)), g = await add('guest', { name: name.slice(0, 160), count: Math.min(200, +count || 1), phone: tidyPhone(phone) || null, side: S.side === 'all' ? lastSide : S.side, invited: usual() });
  if (g) toast(twin ? t('{name}, {people}, added. That name was already there, so please check', { name: g.name, people: people(size(g)) }) : t('{name}, {people}, added', { name: g.name, people: people(size(g)) }), { undo: () => remove(g.id) });
  return g;
}

function bulkSheet(given = null) {
  let text = '', wrong = '', table = given, busy = false, keepSame = false, side = S.side === 'all' ? lastSide : S.side, invited = usual();
  const read = () => toGuests(table, { side, invited, ceremonies: list('ceremony'), existing: list('guest'), keepSame });
  const start = () => html`${wrong && html`<p class="notice bad" role="alert">${wrong}</p>`}
    <div class="field"><label for="b-text">${t('Type or paste names, one on each line')}</label><textarea id="b-text" rows="8" data-type="text">${text}</textarea><span class="hint">${t('After each name you can write how many people and a phone number. For example: Lakshmi aunty and family 5')}</span></div>
    <button class="btn wide" type="button" data-do="next">${t('Next')}</button>
    ${canPick() && html`<button class="btn ghost wide" type="button" data-do="contacts">${icon('user', 20)}${t('Choose from my contacts')}</button>`}
    <div class="field"><button class="btn ghost wide" type="button" data-do="pickfile">${icon('upload', 20)}${t('Choose a file')}</button><input id="b-file" hidden aria-label="${t('File with your guest list')}" type="file" accept=".csv,.tsv,.txt,.vcf,text/csv,text/plain,text/vcard,text/x-vcard" data-on="file"><span class="hint">${t('A CSV from Excel or Google Sheets, or contacts shared from your phone.')}</span></div>`;
  const check = () => {
    const { good, bad, same: twice, odd } = read(), named = table.map.includes('name'), all = list('ceremony'), wide = table.heads.some(Boolean) || table.map.length > 3;
    return html`${wide && html`<details class="more" ${!named && 'open'}><summary>${t('Check the columns')}</summary>${table.map.map((k, i) => { const eg = table.rows.find((r) => r[i])?.[i]; return (eg || table.heads[i]) && html`<div class="field"><label for="b-c${i}">${table.heads[i] || t('Column {n}', { n: i + 1 })}</label><select id="b-c${i}" data-on="col" data-v="${i}"><option value="">${t('Leave this out')}</option>${COLS.map((c) => html`<option value="${c}" ${c === k ? 'selected' : ''}>${LABEL(c)}</option>`)}</select>${eg && html`<span class="hint">${t('For example: {text}', { text: eg.slice(0, 60) })}</span>`}</div>`; })}</details>`}
      ${!named && html`<p class="notice bad">${t('Please tell us which column has the names.')}</p>`}
      ${table.map.includes('side') ? '' : html`<fieldset class="field"><legend>${t('Whose guests are these?')}</legend><div class="seg">${G.side.o.map((o) => html`<label><input type="radio" name="b-side" value="${o}" data-on="side" data-v="${o}" ${o === side ? 'checked' : ''}><span>${SIDE[o]}</span></label>`)}</div></fieldset>`}
      ${all.length > 0 && html`<details class="more"><summary>${invited.length === all.length ? t('Invite them to all ceremonies') : tn('Invite them to {some} of {n} ceremony', 'Invite them to {some} of {n} ceremonies', all.length, { some: invited.length })}</summary><div class="checks">${all.map((c) => html`<label class="check"><input type="checkbox" value="${c.id}" data-on="invited" data-v="${c.id}" ${invited.includes(c.id) ? 'checked' : ''}><span>${ceremonyName(c)}</span></label>`)}</div></details>`}
      ${named && html`<div><h3 style="margin-bottom:8px">${tn('{n} name to add, {people}', '{n} names to add, {people}', good.length, { people: people(good.reduce((n, g) => n + size(g), 0)) })}</h3><div class="list">${good.slice(0, 5).map((g) => ui.row({ title: g.name, sub: [SIDE[g.side], g.group, g.phone, g.email].filter(Boolean).join(', '), right: size(g) }))}</div>${good.length > 5 && html`<p class="muted small" style="margin-top:8px">${t('And {n} more.', { n: good.length - 5 })}</p>`}</div>`}
      ${twice > 0 && html`<label class="check"><input type="checkbox" data-on="same" data-v="same" ${keepSame ? 'checked' : ''}><span>${tn('{n} name is already there. Add anyway', '{n} names are already there. Add anyway', twice)}</span></label>`}
      ${odd > 0 && html`<p class="notice">${tn('{n} phone number does not look right. You can fix this later.', '{n} phone numbers do not look right. You can fix this later.', odd)}</p>`}
      ${named && bad.length > 0 && html`<div class="notice bad"><p>${tn('{n} line cannot be added:', '{n} lines cannot be added:', bad.length)}</p>${bad.slice(0, 5).map((b) => html`<p>${b.name || t('Line {row}', { row: b.row })}. ${b.why}</p>`)}${bad.length > 5 && html`<p>${t('And {n} more.', { n: bad.length - 5 })}</p>`}</div>`}
      <div class="actions"><button class="btn ghost" type="button" data-do="back" ${busy && 'disabled'}>${t('Back')}</button><button class="btn" type="button" data-do="add" ${(busy || !named || !good.length) && 'disabled'}>${busy ? t('Adding') : t('Add {n}', { n: good.length })}</button></div>`;
  };
  const load = (it) => {
    table = /^\s*BEGIN:VCARD/i.test(it) ? readCards(it) : readTable(it); wrong = '';
    if (!table.rows.length) { table = null; wrong = t('We did not find any names. Please add at least one.'); }
    else if (table.rows.length > LIMITS.itemsPerWedding) { table = null; wrong = t('This list is too long. Please add up to {n} guests.', { n: LIMITS.itemsPerWedding }); }
  };
  const top = () => { s.paint(); s.root.querySelector('.sheet-body').scrollTop = 0; };
  // Keep the opened parts open when the sheet draws again.
  const again = () => { const open = [...s.root.querySelectorAll('details')].map((d) => d.open); s.paint(); s.root.querySelectorAll('details').forEach((d, i) => { if (open[i]) d.open = true; }); };
  const s = living(t('Add many guests'), () => table ? check() : start(), {
    text: (el) => { text = el.value; },
    next: () => { load(text); top(); }, pickfile: () => s.root.querySelector('#b-file').click(),
    contacts: async () => { const it = await pickContacts(); if (it) { table = it; top(); } },
    file: async (el) => { try { load(await fileText(el.files[0])); } catch (e) { wrong = e.message; } top(); },
    col: (el) => { const k = el.value, i = +el.dataset.v; if (k && k !== 'name') table.map = table.map.map((x) => x === k ? '' : x); table.map[i] = k; again(); },
    side: (el) => { side = el.value; again(); },
    invited: (el) => { invited = el.checked ? [...invited, el.value] : invited.filter((x) => x !== el.value); again(); },
    same: (el) => { keepSame = el.checked; again(); },
    back: () => { table = null; top(); },
    add: async () => {
      const { good } = read(); busy = true; again();
      const made = await add('guest', good); busy = false;
      if (!made) return again();
      s.close(); lastSide = side; toast(tn('{n} name added to your guest list', '{n} names added to your guest list', good.length), { undo: () => remove(made.map((g) => g.id)) });
    },
  });
}

// ---------- saving as a spreadsheet ----------
// A cell that starts like a formula gets a ' in front, so a spreadsheet shows it as words.
export const cell = (v) => { let s = String(v ?? ''); if (/^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/.test(s)) s = `'${s}`; return /[",;\t\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// Spaces stop a spreadsheet turning an Indian number into 9.19E+11; other countries keep their +.
const phoneOut = (p) => { const n = waNumber(p); return !n ? p : n.startsWith('91') ? n.replace(/^(91)(\d{5})/, '$1 $2 ') : `+${n}`; };
export function toCsv(guests, nameOf = names) {
  const show = (g, k) => k === 'phone' ? phoneOut(g.phone) : k === 'table' ? tableOf(g)?.name : k === 'notes' ? notesOf(g) : k === 'how' ? HOW[howOf(g)][0]
    : k === 'side' ? fmt.label(g.side) : k === 'status' ? SAY[replyAt(g)][0] : G[k].t === 'refs' ? nameOf(g[k]).join('; ') : G[k].t === 'bool' ? (g[k] ? t('Yes') : '') : g[k];
  return '\ufeff' + [COLS.map(LABEL), ...guests.map((g) => COLS.map((k) => show(g, k)))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export async function saveFile(name, text, title = t('Guest list')) {
  const file = new File([text], name, { type: 'text/csv' });
  if (API_BASE) {   // inside the phone app a download link does nothing
    if (!navigator.canShare?.({ files: [file] })) return copy(text.replace(/^\ufeff/, ''));
    return navigator.share({ files: [file], title }).catch((e) => { if (e.name !== 'AbortError') toast(t('We could not share the file. Please try again.')); });
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  toast(t('The list is saved in your downloads.'));
}
export const saveGuests = () => saveFile(`guests-${fmt.today()}.csv`, toCsv(list('guest').sort(byName)));

// ---------- changing many at once ----------
async function changeMany(rows) {
  const ids = await chooseGuests({ title: t('Choose guests to change'), guests: rows, on: rows.length < list('guest').length ? rows.map((g) => g.id) : [] });
  if (!ids) return;
  const cers = list('ceremony'), seg = (name, all) => html`<div class="seg loose">${[['', t('Leave as it is')], ...all].map(([v, l]) => html`<label><input type="radio" name="${name}" value="${v}" ${v ? '' : 'checked'}><span>${l}</span></label>`)}</div>`;
  const s = sheet({ title: tn('Change {n} guest', 'Change {n} guests', ids.length), body: html`<form id="many-f">
      <fieldset class="field"><legend>${t('How they were invited')}</legend>${seg('how', Object.entries(HOW).map(([k, [l]]) => [k, l]))}</fieldset>
      <fieldset class="field"><legend>${t('Side')}</legend>${seg('side', Object.entries(SIDE))}</fieldset>
      ${cers.length > 0 && html`<fieldset class="field"><legend>${t('Also invite them to')}</legend><div class="checks">${cers.map((c) => html`<label class="check"><input type="checkbox" name="cer" value="${c.id}"><span>${ceremonyName(c)}</span></label>`)}</div></fieldset>`}
      <div class="field"><label for="many-g">${t('Group')}</label><input id="many-g" name="group" maxlength="160" autocomplete="off"><span class="hint">${t('Such as Hubballi family or College friends')}</span></div></form>`,
    foot: html`<button class="icon-btn" type="button" data-del aria-label="${t('Delete these guests')}">${icon('trash')}</button><button class="btn" type="submit" form="many-f">${t('Save')}</button>` });
  const f = s.root.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const v = new FormData(f), more = v.getAll('cer'), group = String(v.get('group')).trim();
    const data = (g) => ({ ...(v.get('how') && inviteData(v.get('how'))), ...(v.get('side') && { side: v.get('side') }), ...(group && { group }), ...(more.length && withReply('guest', g, { invited: [...new Set([...(g.invited || []), ...more])] })) });
    if (!Object.keys(data({})).length) return s.close();
    const b = s.root.querySelector('[type=submit]'); b.disabled = true;
    if (await change(ids, data, tn('{n} guest changed', '{n} guests changed', ids.length))) s.close(); else b.disabled = false;
  });
  s.root.querySelector('[data-del]').onclick = async () => {
    if (!await confirmSheet({ title: tn('Delete {n} guest?', 'Delete {n} guests?', ids.length), body: t('Their replies will be deleted and their invitation links will stop working. You cannot undo this.'), yes: t('Delete') })) return;
    if (await remove(ids)) { s.close(); toast(tn('{n} guest deleted', '{n} guests deleted', ids.length)); }
  };
}

// ---------- filters ----------
const NEEDS = { phone: t('No phone number'), room: t('Needs a room'), late: t('No reply for a while'), twice: t('Name is there twice'), jain: t('Eats Jain food') };
const isLate = (g) => howOf(g) !== 'not yet' && replyAt(g) === 'waiting' && g.invitedOn && fmt.daysTo(g.invitedOn) <= -LATE;
const twins = (all) => { const n = new Map(); for (const g of all) n.set(same(g.name), (n.get(same(g.name)) || 0) + 1); return (g) => n.get(same(g.name)) > 1; };
const needs = (all) => ({ phone: (g) => !waNumber(g.phone) && !g.email, room: (g) => g.stay && !g.room && g.status !== 'not coming', late: isLate, twice: twins(all), jain: (g) => g.jain > 0 });
const SORTS = { name: t('Name, A to Z'), new: t('Newest first'), big: t('Biggest family first') };
function shown(all) {
  const words = plainText(F.q).split(/\s+/).filter(Boolean), num = F.q.replace(/\D/g, ''), need = F.need && needs(list('guest'))[F.need];
  const out = all.filter((g) => (!F.reply || replyAt(g, F.cer) === F.reply) && (!F.how || howOf(g) === F.how) && (!F.group || g.group === F.group) && (!need || need(g))
    && (!words.length || (num.length > 3 && !/\p{L}/u.test(F.q) && (g.phone || '').replace(/\D/g, '').includes(num)) || (() => { const it = plainText([g.name, g.group, g.phone, g.room, g.notes].join(' ')); return words.every((w) => it.includes(w)); })()));
  return F.sort === 'new' ? out.reverse() : out.sort(F.sort === 'big' ? (a, b) => size(b) - size(a) || byName(a, b) : byName);
}
const mine = () => bySide(list('guest')).filter((g) => !F.cer || g.invited?.includes(F.cer));
const groups = () => [...new Set(list('guest').map((g) => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
function filterSheet() {
  const pick = (name, label, all) => all.length > 1 && html`<div class="field"><label for="fl-${name}">${label}</label><select id="fl-${name}" data-on="set" data-v="${name}">${all.map(([v, l]) => html`<option value="${v}" ${v === F[name] ? 'selected' : ''}>${l}</option>`)}</select></div>`;
  const s = living(t('Choose who to see'), () => { const n = shown(mine()).length; return html`${pick('cer', t('Invited to'), [['', t('Any ceremony')], ...list('ceremony').map((c) => [c.id, ceremonyName(c)])])}${pick('how', t('How they were invited'), [['', t('Any way')], ...Object.entries(HOW).map(([k, [l]]) => [k, l])])}${pick('group', t('Group'), [['', t('Any group')], ...groups().map((g) => [g, g])])}${pick('need', t('Only guests who'), [['', t('Anyone')], ...Object.entries(NEEDS)])}${pick('sort', t('Order'), Object.entries(SORTS))}
    <div class="actions"><button class="btn ghost" type="button" data-do="clear">${t('Clear')}</button><button class="btn" type="button" data-do="ok">${t('Show {n}', { n })}</button></div>`; }, {
    set: (el) => { F[el.dataset.v] = el.value; F.max = PAGE; s.paint(); }, clear: () => { Object.assign(F, CLEAR, { max: PAGE }); s.paint(); }, ok: () => s.close(),
  });
  s.root.addEventListener('close', () => bus.dispatchEvent(new CustomEvent('change')));
}

// ---------- the page ----------
export const countBox = (n, tone = 'due') => html`<span class="num strong" style="min-width:2.75rem;height:2.75rem;flex:none;display:grid;place-items:center;border-radius:var(--r1);background:var(--${tone});font-size:${n > 99 ? 'var(--f16)' : 'var(--f20)'}" aria-hidden="true">${n}</span>`;
function guestRow(g) {
  const r = replyAt(g, F.cer), [say, tone] = SAY[r], h = howOf(g), fresh = h === 'not yet' && r === 'waiting', n = r === 'coming' ? here(g) : size(g);
  const sub = [h === 'not yet' ? SIDE[g.side] : howLine(g), g.group, g.stay && !g.room && r !== 'not coming' && t('needs a room'), g.phone && !waNumber(g.phone) && t('check the number')].filter(Boolean).join(', ');
  return html`<li class="flex">${ui.row({ lead: html`${countBox(n, r === 'coming' ? 'ok' : r === 'waiting' ? 'due' : 'soft')}<span class="sr">${people(n)}</span>`, title: g.name, sub, right: fresh ? ui.chip(t('Not invited')) : ui.chip(say, tone), href: `/guest/${g.id}` })}
    ${fresh ? html`<button class="icon-btn" type="button" data-act="invite" data-id="${g.id}" aria-label="${t('Invite {name}', { name: g.name })}">${icon('send', 22)}</button>` : g.phone ? html`<button class="icon-btn" type="button" data-act="chat" data-id="${g.id}" aria-label="${t('WhatsApp {name}', { name: g.name })}">${icon('chat', 22)}</button>` : html`<span style="width:52px;flex:none"></span>`}</li>`;
}
const quick = () => html`<form class="field" data-submit="quick"><label for="g-quick">${t('Add a family')}</label><div class="flex" style="gap:8px"><input class="grow" id="g-quick" name="line" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="done" maxlength="200" aria-describedby="g-quick-h"><button class="btn" type="submit">${t('Add')}</button></div><span class="hint" id="g-quick-h">${t('Name and how many, for example Shah family 4. You can add a phone number too.')}</span></form>`;
const tool = (name, pic, more) => html`<${html.raw(more.href ? 'a' : 'button')} ${more.href ? html`href="${more.href}"` : html`type="button" data-act="${more.act}"`}>${icon(pic, 20)}${name}</${html.raw(more.href ? 'a' : 'button')}>`;

function attention(all) {
  const test = needs(all), n = (k) => all.filter(test[k]), late = n('late'), room = n('room'), phone = n('phone'), twice = n('twice');
  const line = (count, title, sub, picture, more) => count > 0 && html`<li>${ui.row({ lead: ui.picture(picture), title, sub, right: icon('next', 20), ...more })}</li>`;
  const rows = [line(late.length, tn('{n} family has not replied', '{n} families have not replied', late.length), t('Ask again on WhatsApp'), 'send', { act: 'again' }), line(room.length, t('{people} still need a room', { people: people(sum(room)) }), t('Give them a hotel'), 'rooms', { href: '/rooms' }),
    line(phone.length, tn('{n} family has no number', '{n} families have no number', phone.length), t('Add a phone number to invite them'), 'phone', { act: 'need', id: 'phone' }), line(twice.length, tn('{n} name looks added twice', '{n} names look added twice', twice.length), t('Check and delete one'), 'guests', { act: 'need', id: 'twice' })].filter(Boolean);
  return rows.length > 0 && html`<section><h2>${t('Worth a look')}</h2><ul class="list">${rows}</ul></section>`;
}
function plates() {
  const all = list('ceremony').map((c) => ({ c, n: headcount(c.id) })).filter((x) => x.n.cookFor > 0).sort((a, b) => b.n.cookFor - a.n.cookFor), top = all.find((x) => /^wedding/.test(x.c.key || '')) || all[0];
  return top && html`<section><div class="h2row"><h2>${t('Food for {ceremony}', { ceremony: ceremonyName(top.c) })}</h2><a href="/seating?view=food">${t('See all')}</a></div><div class="panel"><div class="nums"><span><b data-count="${top.n.veg}">${numberText(top.n.veg)}</b>${t('Veg')}</span><span><b data-count="${top.n.jain}">${top.n.jain}</b>${t('Jain')}</span><span><b data-count="${top.n.nonveg}">${top.n.nonveg}</b>${t('Non-veg')}</span></div><p class="small center">${t('{coming} coming and {waiting} who have not replied', { coming: top.n.coming, waiting: top.n.waiting })}</p></div></section>`;
}

export default {
  title: t('Guests'),
  render(params) {
    const q = params?.q || {}, at = location.search;
    if (q.view) { queueMicrotask(() => go(q.view === 'rooms' ? '/rooms' : '/seating', { replace: true })); return html`${ui.head({ title: t('Guests') })}<main>${ui.loading()}</main>`; }
    if (at !== asked) { asked = at; if (at) Object.assign(F, CLEAR, { max: PAGE, q: q.q || '', reply: SAY[q.reply] ? q.reply : '', how: HOW[q.how] ? q.how : '', cer: q.ceremony || '', need: NEEDS[q.need] ? q.need : '' }); }
    const everyone = list('guest');
    if (!everyone.length) return html`${ui.head({ title: t('Guests'), sub: t('No one added yet') })}<main><div class="empty">${ui.picture('guests')}<h2>${t('Start your guest list')}</h2><p>${t('Write one family and tap Add. Or bring in a whole list at once.')}</p></div>
      <div class="narrow stack">${quick()}<button class="btn ghost" type="button" data-act="bulk">${icon('paste', 22)}${t('Paste a list or choose a file')}</button>${canPick() && html`<button class="btn ghost" type="button" data-act="contacts">${icon('user', 22)}${t('Choose from my contacts')}</button>`}</div></main>`;
    if (F.cer && !get(F.cer)) F.cer = '';
    const base = mine(), it = totals(base, F.cer), rows = shown(base), n = (k) => numberText(k), filters = [F.cer && ['cer', ceremonyName(get(F.cer))], F.group && ['group', F.group], F.need && ['need', NEEDS[F.need]], F.how && ['how', HOW[F.how][0]], F.reply && ['reply', SAY[F.reply][0]]].filter(Boolean);
    const few = everyone.length <= 12, fresh = toInvite().reduce((s, g) => s + size(g), 0);
    const seg = (k, tone) => k > 0 && html`<span class="${tone}" style="flex:${k}"></span>`;
    const box = (act, key, k, label, on, dot) => html`<button class="stat" type="button" data-act="${act}" data-id="${key}" aria-pressed="${on}" style="background:var(--soft);border:1px solid ${on ? 'var(--accent)' : 'transparent'};box-shadow:${on ? 'inset 0 0 0 1px var(--accent)' : 'none'};padding:10px 4px;text-align:center;min-height:76px"><b data-count="${k}">${n(k)}</b><span style="display:inline-flex;align-items:center;gap:6px">${dot && html`<i style="width:10px;height:10px;border-radius:50%;background:${dot}"></i>`}${label}</span></button>`;
    const reply = (key, label, k, dot) => box('reply', key, k, label, F.reply === key, dot);
    const hows = Object.entries(HOW).map(([k, [l, pic]]) => ({ k, l, pic, n: base.filter((g) => howOf(g) === k).reduce((s, g) => s + size(g), 0) })).filter((x) => x.k !== 'email' || x.n || S.features.mail);
    return html`${ui.head({ title: t('Guests'), sub: F.cer ? t('{people} for {ceremony}', { people: people(it.invited), ceremony: ceremonyName(get(F.cer)) }) : S.side === 'all' ? t('{people} on the list', { people: people(it.invited) }) : S.side === 'bride' ? t('{people} for the bride\'s side', { people: people(it.invited) }) : t('{people} for the groom\'s side', { people: people(it.invited) }), action: { label: t('Add a guest'), act: 'addOne' } })}<main><div class="cols"><div>
      <section aria-label="${t('Replies')}"><div class="split" aria-hidden="true">${seg(it.coming, 'leaf')}${seg(it.waiting, 'wait')}${seg(it.no, 'grey')}</div><div class="grid3">${reply('coming', t('Coming'), it.coming, 'var(--ok-text)')}${reply('waiting', t('Waiting'), it.waiting, 'var(--silk-z)')}${reply('not coming', t('Can\'t come'), it.no, 'var(--field)')}</div></section>
      ${few && quick()}
      <div class="tabs scroll" role="group" aria-label="${t('Guest tools')}">${fresh > 0 && tool(t('Invite {n}', { n: fresh }), 'send', { act: 'send' })}${tool(t('Paste or file'), 'paste', { act: 'bulk' })}${canPick() && tool(t('Contacts'), 'user', { act: 'contacts' })}${tool(t('Tables'), 'seat', { href: '/seating' })}${tool(t('Rooms'), 'room', { href: '/rooms' })}${tool(t('Food counts'), 'food', { href: '/seating?view=food' })}${tool(t('Change many'), 'edit', { act: 'many' })}${tool(t('Spreadsheet'), 'download', { act: 'csv' })}</div>
      <section style="display:flex;flex-direction:column;gap:12px"><div class="h2row"><h2 id="g-list">${t('Everyone')}</h2><button type="button" data-act="filter">${t('Filter')}</button></div>
      <div class="field"><label for="g-q">${t('Search by name, group or phone')}</label><div class="search">${icon('search')}<input id="g-q" type="search" value="${F.q}" data-change="find" autocomplete="off" enterkeyhint="search"></div></div>
      <div style="margin:0">${ui.tabs([['all', t('All')], ['bride', t('Bride')], ['groom', t('Groom')]], S.side, 'side', { label: t('Whose side') })}</div>
      ${filters.length > 0 && html`<div class="chips" style="margin:0">${filters.map(([k, l]) => html`<button class="btn ghost small" type="button" data-act="unset" data-id="${k}" aria-label="${t('Stop showing only: {what}', { what: l })}">${l}${icon('close', 18)}</button>`)}</div>`}
      <ul class="list" style="margin:0">${rows.slice(0, F.max).map(guestRow)}</ul>
      ${!rows.length ? html`<div class="empty" style="margin:0">${ui.picture('guests')}<h2>${t('No one here')}</h2><p>${t('Try another name, or show everyone.')}</p><button class="btn ghost" type="button" data-act="clear">${t('Show everyone')}</button></div>` : html`<p class="muted small center" style="margin:0" aria-live="polite">${tn('{n} family', '{n} families', rows.length)}, ${people(rows.reduce((s, g) => s + (replyAt(g, F.cer) === 'coming' ? here(g) : size(g)), 0))}</p>`}
      ${rows.length > F.max && html`<button class="btn ghost" type="button" data-act="more" style="margin:0">${t('Show more ({n} left)', { n: rows.length - F.max })}</button>`}</section>
    </div><div>${!few && quick()}
      <section><div class="h2row"><h2>${t('How they were invited')}</h2><button type="button" data-act="send">${t('Invite now')}</button></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(var(--how,5.25rem),1fr));gap:8px">${hows.map((h) => box('how', h.k, h.n, h.l, F.how === h.k))}</div></section>
      ${attention(bySide(everyone))}${plates()}</div></div></main>`;
  },
  actions: {
    addOne: () => openAdd('guest'), bulk: () => bulkSheet(), contacts: async () => { const it = await pickContacts(); if (it) bulkSheet(it); },
    quick: async (el) => { const i = el.elements.line; if (!i.value.trim()) return i.focus(); const was = i.value; i.value = ''; if (!await quickAdd(was)) { const now = document.getElementById('g-quick'); if (now && !now.value) now.value = was; } const i2 = document.getElementById('g-quick'); i2?.focus({ preventScroll: true }); i2?.scrollIntoView({ block: 'center' }); },
    send: () => sendSheet(), invite: (el) => inviteSheet([el.dataset.id]), chat: (el) => whatsapp(get(el.dataset.id).phone),
    again: () => { const late = bySide(list('guest')).filter(isLate).sort((a, b) => cmpDate(a, b)); if (late.length) inviteSheet(late.map((g) => g.id), 'ask'); },
    need: (el) => { Object.assign(F, CLEAR, { need: el.dataset.id, max: PAGE }); setTimeout(() => document.getElementById('g-q')?.scrollIntoView({ block: 'center' }), 80); },
    many: () => { const rows = shown(mine()); if (rows.length) changeMany(rows); else toast(t('There is no one to change here.')); },
    side: (el) => { S.side = el.dataset.id; F.max = PAGE; if (S.side !== 'all') lastSide = S.side; },
    find: (el) => { F.q = el.value; F.max = PAGE; },
    reply: (el) => { F.reply = F.reply === el.dataset.id ? '' : el.dataset.id; F.max = PAGE; },
    how: (el) => { F.how = F.how === el.dataset.id ? '' : el.dataset.id; F.max = PAGE; if (innerWidth < 1120) setTimeout(() => document.getElementById('g-list')?.scrollIntoView({ block: 'center' }), 80); },
    filter: () => filterSheet(), unset: (el) => { F[el.dataset.id] = ''; F.max = PAGE; },
    clear: () => { Object.assign(F, CLEAR, { max: PAGE }); S.side = 'all'; },
    more: () => { F.max += 100; }, csv: () => saveGuests(),
  },
};
const cmpDate = (a, b) => String(a.invitedOn).localeCompare(String(b.invitedOn));
