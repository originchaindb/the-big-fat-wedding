// Inviting people and what each may do. Shared by family.js, person.js and join.js; it is not a page.
import { S, ApiError, api, avatar, confirmSheet, copy, fields, html, icon, list, refresh, sheet, showErrors, sync, toast, ui, whatsappHref } from '../core.js';
import { listText, t, word } from '../i18n.js';

const and = (names) => listText(names.filter(Boolean));
// Saved in English, shown with t().
export const RELATIONS = [word('Bride'), word('Groom'), word('Mother'), word('Father'), word('Brother'), word('Sister'), word('Friend'), word('Relative'), word('Planner'), word('Other')];
export const ROLES = {
  owner: { name: t('Admin'), text: t('Runs the plan and chooses who can do what.') },
  editor: { name: t('Plans with you'), text: t('Sees and changes everything, also guests and money.'), icon: 'edit' },
  helper: { name: t('Helps with tasks'), text: t('Sees the ceremonies and their own tasks, and can finish them.'), icon: 'check' },
  viewer: { name: t('Only looks'), text: t('Sees ceremonies, tasks and food. Not guests, jewellery, gifts or money.'), icon: 'eye' },
};
export const isAdmin = () => S.role === 'owner';
export const first = (name) => String(name || '').trim().split(/\s+/)[0];
export const familyOf = (side) => side === 'bride' ? t('{name}\'s family', { name: first(S.wedding?.bride) }) : side === 'groom' ? t('{name}\'s family', { name: first(S.wedding?.groom) }) : t('Both families');
export const about = (p) => [p.relation && p.relation !== 'Other' && t(p.relation), ['bride', 'groom'].includes(p.side) && !['Bride', 'Groom'].includes(p.relation) && familyOf(p.side)].filter(Boolean).join(', ');
const couple = () => and([S.wedding.bride, S.wedding.groom]);

// The wedding tasks of one person: given to them, or finished by them when nobody had it.
export function workOf(id) {
  const all = list('task').filter((it) => it.data.assignee === id || (!it.data.assignee && it.data.done && it.data.doneBy === id)), done = all.filter((it) => it.data.done);
  return { all, done, open: all.filter((it) => !it.data.done), pct: all.length ? Math.round((done.length / all.length) * 100) : 0 };
}

// Runs something that may fail. Gives its answer, or null after telling the person (beside the fields of form, where it can).
export async function attempt(fn, form) {
  try { return (await fn()) ?? true; } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    if (!(form && showErrors(form, e.fields))) toast(e instanceof ApiError ? e.message : t('Something went wrong. Please try again.'));
    return null;
  }
}

// ---------- open invitations: only the admin gets them ----------
let kept = { key: null, at: 0, list: null, failed: false }, asking = null;
const links = new Map();   // the address of each link made since the app was opened; the server keeps only a fingerprint of it
const keyNow = () => `${S.user?.id}:${S.wid}:${S.members.map((m) => m.id).join()}`;
export const invites = () => (kept.list && kept.key?.startsWith(`${S.user?.id}:${S.wid}:`) ? kept.list : null);
export const invitesFailed = () => kept.failed;
export function loadInvites(force) {
  const key = keyNow();
  if (!isAdmin() || (asking === key && !force) || (!force && kept.key === key && Date.now() - kept.at < 30000)) return;
  asking = key;
  return api('GET', `/weddings/${S.wid}/invites`).then((r) => { if (key === keyNow()) kept = { key, at: Date.now(), list: r.invites, failed: false }; }, () => { kept = { ...kept, key, at: Date.now(), list: invites(), failed: true }; })
    .finally(() => { asking = null; refresh(); });
}
const endsIn = (i) => { const d = Math.ceil((i.expires - Date.now()) / 864e5); return d <= 0 ? t('This link has ended') : d === 1 ? t('Works for one more day') : t('Works for {n} more days', { n: d }); };
export const inviteNote = (i) => i.ended || i.expires <= Date.now() ? t('Link ended, send a new one') : endsIn(i);

function words(i, url) {
  if (i.kind === 'phone') return t('Hello {name}, open this link on your new phone to get back to the wedding plan of {couple}. It is only for you: {link}', { name: first(i.name), couple: couple(), link: url });
  if (i.kind === 'group') return t('Please join the wedding plan of {couple} on The Big Fat Wedding. Tap this link: {link}', { couple: couple(), link: url });
  return t('Hello {name}, please join the wedding plan of {couple} on The Big Fat Wedding. Tap this link, it is only for you: {link}', { name: first(i.name), couple: couple(), link: url });
}
const nativeShare = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Share : null;
const canShare = () => !!(nativeShare() || navigator.share);
async function share(text) {
  try { await (nativeShare() ? nativeShare().share({ text }) : navigator.share({ text })); } catch (e) { if (e.name !== 'AbortError' && !/cancel/i.test(e.message)) toast(t('That did not open. Please copy the link instead.')); }
}

// A fresh link for someone already invited. The old one ends.
async function renew(i, byMail) {
  const r = await api('POST', `/weddings/${S.wid}/invites/${i.id}/resend`, byMail ? { send: 'email' } : {});
  links.delete(i.id); links.set(r.id, r.url); loadInvites(true);
  return r;
}
async function make(body) {
  const r = await api('POST', `/weddings/${S.wid}/invites`, body);
  links.set(r.id, r.url); loadInvites(true);
  return r;
}

// Every way to send one link.
export function sendSheet(i, url, { mailed = false } = {}) {
  const who = i.kind === 'group' ? '' : first(i.name), text = words(i, url), days = i.kind === 'person' ? 14 : 7;
  sheet({
    title: i.kind === 'group' ? t('Link for many people') : i.kind === 'phone' ? t('{name}\'s new phone', { name: who }) : t('Invite {name}', { name: who }),
    body: html`${mailed && html`<p class="notice">${t('We are sending the email to {email} now.', { email: i.email })}</p>`}
      <p class="muted">${i.kind === 'group' ? t('Everyone who opens it joins as “{name}”.', { name: ROLES[i.role].name }) : i.kind === 'phone' ? t('Open it on the new phone. {name}\'s place and tasks move there, and the old phone leaves this plan.', { name: who }) : t('They tap the link and join. There is no password.')}</p>
      <a class="btn wide" href="${whatsappHref(i.phone || '', text)}" target="_blank" rel="noopener">${icon('whatsapp')}${i.phone ? t('WhatsApp {name}', { name: who }) : t('Send on WhatsApp')}</a>
      <div class="actions">${canShare() && html`<button class="btn ghost" type="button" data-share>${icon('share')}${t('Share')}</button>`}<button class="btn ghost" type="button" data-copy>${icon('copy')}${t('Copy link')}</button>
      ${S.features.mail && i.email && !mailed && html`<button class="btn ghost" type="button" data-mail>${icon('mail')}${t('Email')}</button>`}</div>
      <section class="panel center"><div style="max-width:220px;margin:0 auto">${qr(url)}</div><p class="small muted">${t('Sitting together? Point the other phone\'s camera at this.')}</p></section>
      <p class="small muted">${i.kind === 'group' ? t('Works for {days} days. You can end it any time on the Family page.', { days }) : t('Works once, for {days} days.', { days })} ${t('Send it only to people you trust.')}</p>`,
    onReady(root, close) {
      root.addEventListener('click', async (e) => {
        if (e.target.closest('[data-copy]')) copy(url);
        if (e.target.closest('[data-share]')) share(text);
        const b = e.target.closest('[data-mail]');
        if (b) { b.disabled = true; const r = await attempt(() => renew(i, true)); if (r) { close(); sendSheet(r, r.url, { mailed: true }); } else b.disabled = false; }
      });
    },
  });
}

const radio = (name, value, on, inner) => html`<label class="pick"><input type="radio" name="${name}" value="${value}" ${on && html`checked`}>${inner}</label>`;
export const rolePicks = (now, name = 'role') => html`<div class="stack" style="gap:8px">${['editor', 'helper', 'viewer'].map((r) => radio(name, r, r === now, html`<span class="grow"><b>${ROLES[r].name}</b>${ROLES[r].text}</span>`))}</div>`;
export const relationField = (now, legend = t('Who are they?')) => html`<fieldset class="field"><legend>${legend}</legend><div class="seg loose">${RELATIONS.map((r) => html`<label><input type="radio" name="relation" value="${r}" ${r === now && html`checked`}><span>${t(r)}</span></label>`)}</div></fieldset>`;
export const sideField = (now, legend = t('Whose side?')) => html`<fieldset class="field"><legend>${legend}</legend><div class="seg">${[['bride', first(S.wedding?.bride) || t('Bride')], ['groom', first(S.wedding?.groom) || t('Groom')], ['both', t('Both')]].map(([k, l]) => html`<label><input type="radio" name="side" value="${k}" ${k === (now || 'both') && html`checked`}><span>${l}</span></label>`)}</div></fieldset>`;

// A form in a sheet. onSave(data, form) answers true when all is well, and the sheet closes.
export function formSheet({ title, body, save: label = t('Save'), onSave, guard }) {
  const s = sheet({
    title, body: html`<form id="team-form" novalidate>${body}</form>`, foot: html`<button class="btn" type="submit" form="team-form">${label}</button>`,
    guard: guard && (async () => busy ? false : snap() === before || confirmSheet({ title: t('Leave without saving?'), body: t('What you typed will be lost.'), yes: t('Leave'), no: t('Keep typing') })),
  });
  fields.wire(s.root.querySelector('form'));
  const form = s.root.querySelector('form'), btn = s.root.querySelector('[type=submit]'), snap = () => JSON.stringify([...new FormData(form)]), before = snap();
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    busy = true; btn.disabled = true; showErrors(form, {});
    const ok = await attempt(() => onSave(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])), form), form);
    busy = false; btn.disabled = false;
    if (ok) { s.close(); if (typeof ok === 'function') ok(); }
  });
  return s;
}

// Add a person: who they are, what they may do, then how to send it.
export function inviteSheet(given = {}) {
  formSheet({
    title: t('Add a person'), save: t('Next'), guard: true,
    body: html`<div class="field"><label for="i-name">${t('Their name')}</label><input id="i-name" name="name" type="text" maxlength="80" autocomplete="off" autocapitalize="words" value="${given.name}" required></div>
      ${relationField(given.relation)}${sideField(given.side || (S.side === 'all' ? 'both' : S.side))}
      <fieldset class="field"><legend>${t('What can they do?')}</legend>${rolePicks(given.role || 'editor')}</fieldset>
      ${ui.field({ type: 'phone', name: 'phone', label: t('WhatsApp number'), value: given.phone, optional: true })}
      ${S.features.mail && ui.field({ type: 'email', name: 'email', label: t('Email'), value: given.email, max: 254, optional: true })}`,
    async onSave(d) {
      if (!d.name) throw new ApiError(t('Please enter their name.'), 400, { name: t('Please enter their name') });
      const r = await make(d);
      return () => sendSheet(r, r.url);
    },
  });
}

// One link that many people can use, for each kind of helper.
export function groupSheet() {
  formSheet({
    title: t('One link for many'), save: t('Make the link'),
    body: html`<p style="margin-bottom:20px">${t('Good for a family WhatsApp group. Each person types their own name when they join.')}</p><fieldset class="field"><legend>${t('What can they do?')}</legend>${rolePicks('helper')}</fieldset>`,
    async onSave({ role }) {
      const old = invites()?.find((i) => i.kind === 'group' && i.role === role && i.expires > Date.now());
      if (old && links.has(old.id)) return () => sendSheet(old, links.get(old.id));
      if (old && !(await confirmSheet({ title: t('Make a new link?'), body: t('You already have a link like this. The old one will stop working. People who joined stay.'), yes: t('Make new link') }))) return null;
      const r = await make({ group: true, role });
      return () => sendSheet(r, r.url);
    },
  });
}

// What to do with an open invitation.
export function openInvite(id) {
  const i = invites()?.find((x) => x.id === id);
  if (!i) return;
  const known = i.expires > Date.now() && links.get(i.id), group = i.kind === 'group', contact = [i.phone, i.email].filter(Boolean).join(', ');
  sheet({
    title: group ? t('Link for many people') : i.name,
    body: html`<div class="flex">${group ? html`<span class="avatar none" style="width:56px;height:56px">${icon('link')}</span>` : avatar(i.name, 56)}<div class="grow"><b>${i.kind === 'phone' ? t('Moving to a new phone') : ROLES[i.role].name}</b><span class="sub">${[about(i), contact].filter(Boolean).join(', ') || (group ? t('Anyone with the link can join') : t('Has not joined yet'))}</span></div></div>
      <p class="notice">${inviteNote(i)}. ${!known && (group ? t('Making a new link ends the old one.') : t('Sending again makes a new link, and the old one stops working.'))}</p>
      <button class="btn wide" type="button" data-again>${icon('send')}${known ? t('Send the link') : group ? t('Make a new link') : t('Send again')}</button>
      <button class="btn danger wide" type="button" data-cancel>${group ? t('End this link') : t('Cancel the invitation')}</button>`,
    onReady(root, close) {
      root.addEventListener('click', async (e) => {
        const again = e.target.closest('[data-again]'), cancel = e.target.closest('[data-cancel]'), b = again || cancel;
        if (!b || b.disabled) return;
        b.disabled = true;
        if (again) { const r = known ? { ...i, url: known } : await attempt(() => renew(i)); if (r) { close(); sendSheet(r, r.url); } }
        else if (await attempt(() => api('DELETE', `/weddings/${S.wid}/invites/${i.id}`))) {
          links.delete(i.id); if (kept.list) kept.list = kept.list.filter((x) => x.id !== i.id);
          close(); toast(group ? t('The link has ended') : i.kind === 'phone' ? t('The new phone link has ended') : t('{name}\'s invitation is cancelled', { name: first(i.name) })); refresh();
        }
        b.disabled = false;
      });
    },
  });
}

// ---------- changing one person ----------
export async function changeMember(m, edit) {
  const r = await attempt(() => api('PATCH', `/weddings/${S.wid}/members/${m.id}`, edit));
  if (!r) return false;
  S.members = S.members.map((x) => x.id === m.id ? { ...x, ...edit, ...(edit.role ? { money: edit.role === 'editor' || edit.role === 'owner' } : {}) } : x);
  refresh(); sync();
  if (r.linksEnded) { loadInvites(true); if (edit.role !== 'owner') toast(t('Saved. Some open invitation links ended, to keep the plan safe. Please send new ones.')); }
  return true;
}
export async function newPhone(m) {
  if (!(await confirmSheet({ title: t('New phone for {name}?', { name: first(m.name) }), body: t('You get a link to open on the new phone. {name}\'s tasks move there and the old phone leaves this plan. Their private list does not move.', { name: first(m.name) }), yes: t('Make the link') }))) return;
  const r = await attempt(() => api('POST', `/weddings/${S.wid}/members/${m.id}/phone`));
  if (r) { links.set(r.id, r.url); loadInvites(true); sendSheet(r, r.url); }
}

// ---------- QR code: text up to 213 letters, medium safety ----------
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5], TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];
export function qrGrid(text) {
  const bytes = [...new TextEncoder().encode(text)], room = (v) => TOTAL[v] - EC[v] * BLOCKS[v];
  let v = 1; while (v <= 10 && bytes.length + (v > 9 ? 3 : 2) > room(v)) v++;
  if (v > 10) throw new Error('too long for a QR code');
  let bits = '0100' + bytes.length.toString(2).padStart(v > 9 ? 16 : 8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, room(v) * 8 - bits.length)); bits += '0'.repeat(-bits.length & 7);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2)); for (let p = 0xec; data.length < room(v); p ^= 0xfd) data.push(p);
  // error correction, block by block
  const gen = Array(EC[v]).fill(0); gen[EC[v] - 1] = 1;
  for (let i = 0, root = 1; i < EC[v]; i++, root = mul(root, 2)) for (let j = 0; j < EC[v]; j++) { gen[j] = mul(gen[j], root); if (j + 1 < EC[v]) gen[j] ^= gen[j + 1]; }
  const n = BLOCKS[v], short = n - (TOTAL[v] % n), len = Math.floor(TOTAL[v] / n) - EC[v], blocks = [];
  for (let i = 0, at = 0; i < n; i++) {
    const part = data.slice(at, at += len + (i < short ? 0 : 1)), rem = Array(EC[v]).fill(0);
    for (const b of part) { const f = b ^ rem.shift(); rem.push(0); gen.forEach((g, j) => { rem[j] ^= mul(g, f); }); }
    blocks.push([part, rem]);
  }
  const all = []; for (const k of [0, 1]) for (let i = 0; i <= Math.max(len, EC[v]); i++) for (const b of blocks) if (i < b[k].length) all.push(b[k][i]);
  // the fixed patterns
  const size = v * 4 + 17, grid = Array.from({ length: size }, () => Array(size).fill(0)), fixed = grid.map((r) => [...r]);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { grid[y][x] = on ? 1 : 0; fixed[y][x] = 1; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  for (const cx of ALIGN[v]) for (const cy of ALIGN[v]) if (!((cx === 6 && (cy === 6 || cy === size - 7)) || (cx === size - 7 && cy === 6))) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  const format = (mask) => {
    let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const f = ((mask << 10) | r) ^ 0x5412, bit = (i) => (f >>> i) & 1;   // medium safety is 00
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const f = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, (f >>> i) & 1); set(b, a, (f >>> i) & 1); } }
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1) & 2 ? k : size - 1 - k; if (!fixed[y][x]) { grid[y][x] = at < all.length * 8 ? (all[at >> 3] >>> (7 - (at & 7))) & 1 : 0; at++; } } }
  // the mask that is easiest to read
  const flip = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[m](x, y) === 0) grid[y][x] ^= 1; };
  const score = () => {
    let s = 0, dark = 0;
    for (const get of [(a, b) => grid[a][b], (a, b) => grid[b][a]]) for (let a = 0; a < size; a++) { const line = Array.from({ length: size }, (_, b) => get(a, b)).join(''); for (const run of line.match(/0{5,}|1{5,}/g) || []) s += run.length - 2; s += 40 * ((line.match(/(?=10111010000)/g) || []).length + (line.match(/(?=00001011101)/g) || []).length); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { dark += grid[y][x]; if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) s += 3; }
    return s + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
  };
  let best = 0, low = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const s = score(); if (s < low) { low = s; best = m; } flip(m); }
  flip(best); format(best);
  return grid;
}
// Always dark on white, also in dark mode: cameras need that.
export function qr(text) {
  const g = qrGrid(text), n = g.length + 8;
  return html.raw(`<svg viewBox="0 0 ${n} ${n}" width="100%" shape-rendering="crispEdges" role="img" aria-label="${t('QR code of the link').replace(/["&<]/g, '')}" style="border-radius:var(--r1)"><path fill="white" d="M0 0h${n}v${n}H0z"/><path fill="black" d="${g.flatMap((r, y) => r.map((on, x) => on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')}"/></svg>`);
}
