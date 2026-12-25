import { S, ApiError, api, celebrate, confirmSheet, copy, ensure, go, html, icon, refresh, showErrors, store, toast, ui, whatsapp, parts, t, tn } from '../core.js';
import { codeField, contactError, recovery, thisDevice, when, whenFull } from './auth.js';

// ---------- QR codes, drawn here: byte mode, error level M, up to 213 letters ----------
// Data per version (1 to 10), error bytes per block, blocks, and where the small squares go.
const SIZE = [16, 28, 44, 64, 86, 108, 124, 154, 182, 216], EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const SPOTS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function errorBytes(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = Array(g.length + 1).fill(0); g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); }); g = next; }
  const rest = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const k = rest[i]; if (k) g.forEach((c, j) => { rest[i + j] ^= mul(c, k); }); }
  return rest.slice(data.length);
}
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
const remainder = (v, poly, bits) => { let r = v << bits; const top = Math.floor(Math.log2(poly)); while (r >= 1 << top) r ^= poly << (Math.floor(Math.log2(r)) - top); return r; };
export function qrGrid(text) {
  const bytes = [...new TextEncoder().encode(text)], v = SIZE.findIndex((s, i) => bytes.length + (i > 8 ? 3 : 2) <= s) + 1;
  if (!v) throw new Error('Too long for a QR code');
  const total = SIZE[v - 1], bits = [], push = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >> i) & 1); };
  push(4, 4); push(bytes.length, v > 9 ? 16 : 8); bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 17 : 236);
  // Blocks: the later ones are one byte longer when it does not divide evenly.
  const n = BLOCKS[v - 1], short = Math.floor(total / n), extra = total % n, parts = [];
  for (let i = 0, at = 0; i < n; i++) { const len = short + (i >= n - extra ? 1 : 0); parts.push(data.slice(at, at += len)); }
  const errors = parts.map((p) => errorBytes(p, EC[v - 1])), stream = [];
  for (let i = 0; i <= short; i++) for (const p of parts) if (i < p.length) stream.push(p[i]);
  for (let i = 0; i < EC[v - 1]; i++) for (const e of errors) stream.push(e[i]);
  const out = stream.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));

  const w = 17 + 4 * v, base = Array.from({ length: w }, () => Array(w).fill(null)), set = (x, y, on) => { if (x >= 0 && y >= 0 && x < w && y < w) base[y][x] = on ? 1 : 0; };
  for (const [cx, cy] of [[3, 3], [w - 4, 3], [3, w - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  for (const cy of SPOTS[v - 1]) for (const cx of SPOTS[v - 1]) if (!(base[cy][cx] !== null)) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < w - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  if (v > 6) { const info = (v << 12) | remainder(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const a = w - 11 + (i % 3), b = Math.floor(i / 3), on = (info >> i) & 1; set(a, b, on); set(b, a, on); } }
  const format = (g, mask) => {
    const f = ((mask << 10) | remainder(mask, 0x537, 10)) ^ 0x5412, bit = (i) => (f >> i) & 1;
    for (let i = 0; i < 15; i++) {
      g[i < 6 ? i : i < 8 ? i + 1 : w - 15 + i][8] = bit(i);
      g[8][i < 8 ? w - 1 - i : i < 9 ? 7 : 14 - i] = bit(i);
    }
    g[w - 8][8] = 1;
  };
  format(base, 0);   // keeps the places free; written again below
  let at = 0; const free = [];
  for (let right = w - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < w; i++) for (const x of [right, right - 1]) { const y = up ? w - 1 - i : i; if (base[y][x] === null) free.push([x, y, out[at++] || 0]); }
  }
  let best = null;
  for (let m = 0; m < 8; m++) {
    const g = base.map((r) => [...r]);
    for (const [x, y, b] of free) g[y][x] = b ^ (MASKS[m](x, y) === 0 ? 1 : 0);
    format(g, m);
    const score = penalty(g, w);
    if (!best || score < best.score) best = { g, score };
  }
  return best.g;
}
function penalty(g, w) {
  let p = 0, dark = 0;
  const line = (at) => {
    let s = ''; for (let i = 0; i < w; i++) s += at(i);
    for (const m of s.match(/0{5,}|1{5,}/g) || []) p += m.length - 2;
    for (let i = 0; i + 11 <= w; i++) if (/^(10111010000|00001011101)$/.test(s.slice(i, i + 11))) p += 40;
  };
  for (let i = 0; i < w; i++) { line((x) => g[i][x]); line((y) => g[y][i]); }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { dark += g[y][x]; if (x && y && g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) p += 3; }
  return p + Math.floor(Math.abs((dark * 100) / (w * w) - 50) / 5) * 10;
}
// Always dark on white with a white edge, also in dark mode, so every camera can read it.
export function qr(text, { size = 240, label = t('QR code') } = {}) {
  const g = qrGrid(text), w = g.length + 8;
  let d = '';
  g.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { const from = x; while (r[x + 1]) x++; d += `M${from + 4} ${y + 4}h${x - from + 1}v1h-${x - from + 1}z`; } });
  return html.raw(`<svg role="img" aria-label="${String(label).replace(/[<>"&]/g, '')}" viewBox="0 0 ${w} ${w}" width="${size}" height="${size}" shape-rendering="crispEdges" style="max-width:100%;height:auto;border-radius:var(--r2)"><path d="M0 0h${w}v${w}H0z" fill="#fff"/><path d="${d}" fill="#111"/></svg>`);
}

// ---------- this phone is new: four ways in ----------
// What is going on is kept on the phone, because one way can take a day.
let going = null, keepBoth = false, landed = null, typed = '', timer = null, asks = 0;
const loadGoing = () => { if (going) return; try { going = JSON.parse(store.get('move')) || null; } catch { going = null; } };
const keep = (g) => { going = g; store.set('move', g ? JSON.stringify(g) : null); };
const way = () => new URLSearchParams(location.search).get('way') || (new URLSearchParams(location.search).get('code') ? 'code' : '');
const picks = () => [
  ['code', 'devices', t('I have my old phone'), t('Scan its code, or type 8 letters. The quickest way.')],
  S.features.mail && ['email', 'send', t('Send a code to my email'), t('If you added your email to your plan.')],
  ['recovery', 'paper', t('I have my recovery code'), t('The 16 letters you wrote down.')],
  ['family', 'family', t('Ask my family'), t('The admin of your wedding can send you a link.')],
].filter(Boolean);
const wrap = (title, sub, body, back = '/move') => html`${ui.head({ title, sub, back })}<main class="narrow">${body}</main>`;
const keepBox = () => html`<label class="check"><input type="checkbox" name="keepBoth" ${keepBoth && 'checked'}><span>${t('Also keep my old phone signed in')}</span></label>`;

function arrive(r) {   // the server let this phone in
  landed = { recovery: going?.way === 'recovery' };
  keep(null); clearTimeout(timer);
  return ensure().catch(() => {});
}
async function took(r) {
  if (r.state === 'done') { await arrive(r); celebrate(); return; }
  keep({ ...going, stage: r.state, ready: r.ready || null, accounts: r.accounts || null });
}
// Asks again every few seconds while this page is open; less often when the wait is long.
function watch(fn, ms) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (location.pathname !== '/move') return;
    if (document.visibilityState === 'visible') { asks++; try { await fn(); } catch (e) { if (!(e instanceof ApiError)) console.error(e); } }
    if (location.pathname === '/move') watch(fn, ms);
  }, ms());
}
async function check() {
  if (!going?.ticket || going.stage !== 'waiting') return clearTimeout(timer);
  let r;
  try { r = await api('POST', '/move/check', { ticket: going.ticket }); } catch (e) { if (e.status !== 404) return; keep({ ...going, stage: 'ended' }); refresh(); return; }
  if (r.state !== 'waiting') { await took(r); refresh(); }
}

const VIEWS = {
  '': () => wrap(t('Open your plan on this phone'), t('Choose what is easiest for you.'), html`${ui.hint('move-new', t('Nothing is lost. Your plan is safe with us, not on the old phone.'))}<p class="muted">${t('If you used the old phone for check-in or the gift register, let it go online first, so that every entry is sent.')}</p>
    <nav class="stack" aria-label="${t('Ways to open your plan')}" style="gap:12px">${picks().map(([k, pic, name, s]) => html`<a class="pick" href="/move?way=${k}">${ui.picture(pic)}<span class="grow"><b>${name}</b><span class="muted">${s}</span></span>${icon('next', 20)}</a>`)}</nav>
    <p class="muted">${t('New here?')} <a href="/start" style="display:inline-block;padding:12px 0">${t('Start our wedding plan')}</a></p>`, '/'),
  code: () => wrap(t('Use your old phone'), '', html`<ol class="list">${[t('On the old phone, open The Big Fat Wedding.'), t('Tap All, then Move to a new phone.'), t('Point this phone’s camera at the square, or type the 8 letters here.')].map((step, i) => html`<li class="row"><span class="chip" aria-hidden="true">${i + 1}</span><span class="row-main">${step}</span></li>`)}</ol>
    <form class="stack" data-submit="sendCode" novalidate>${codeField('mv-code', t('Code on the old phone'), { length: 8, value: typed || new URLSearchParams(location.search).get('code') || '', hint: t('For example ABCD-EFGH') })}<button class="btn" type="submit">${t('Continue')}</button></form>`),
  email: () => !S.features.mail ? VIEWS['']() : wrap(t('Get a code by email'), '', html`<form class="stack" data-submit="sendEmail" novalidate><div class="field"><label for="mv-email">${t('The email you use with your plan')}</label><input id="mv-email" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" value="${going?.email || ''}" aria-describedby="mv-email-e"><span class="err" id="mv-email-e"></span></div>${keepBox()}<button class="btn" type="submit">${t('Send me a code')}</button></form>`),
  recovery: () => wrap(t('Use your recovery code'), '', html`<form class="stack" data-submit="sendRecovery" novalidate>${codeField('mv-rec', t('Recovery code'), { length: 16, hint: t('16 letters and numbers, in four groups. Capital or small letters both work.') })}${keepBox()}<button class="btn" type="submit">${t('Open my plan')}</button></form>`),
  family: () => wrap(t('Ask your family'), '', html`<p>${t('The admin of your wedding, often the bride or groom, can send you a link for your new phone.')}</p>
    <ol class="list">${[t('They open People, then Family.'), t('They tap your name, then “has a new phone”.'), t('You open the link they send, on this phone.')].map((step, i) => html`<li class="row"><span class="chip" aria-hidden="true">${i + 1}</span><span class="row-main">${step}</span></li>`)}</ol>
    <p class="notice">${t('Your tasks come with you. Your private My list stays on the old phone.')}</p><button class="btn" type="button" data-act="askFamily">${icon('chat', 20)}${t('Ask on WhatsApp')}</button>`),
};
const STAGES = {
  code: () => wrap(t('Check your email'), '', html`<div class="flex">${ui.picture('send')}<p>${parts('If {email} belongs to a plan, a code with 6 digits is on its way. It works for 10 minutes. Please look in your spam folder too.', { email: html`<b>${going.email}</b>` })}</p></div>
    <form class="stack" data-submit="checkEmail" novalidate>${codeField('mv-digits', t('Code from the email'))}<button class="btn" type="submit">${t('Continue')}</button></form><button class="btn link" type="button" data-act="restart" data-id="email">${t('Send it again, or use another email')}</button>`, '/'),
  choose: () => wrap(t('Which one is you?'), t('This email is used in more than one place.'), html`<ul class="stack" style="list-style:none;padding:0">${(going.accounts || []).map((a) => html`<li><button class="pick" type="button" data-act="choose" data-id="${a.id}">${ui.picture('person')}<span class="grow"><b>${a.name}</b><span class="muted">${a.weddings.length ? a.weddings.join(', ') : t('No wedding plan yet')}</span></span>${icon('next', 20)}</button></li>`)}</ul>${restart()}`, '/'),
  waiting: () => going.ready ? wrap(t('Your plan opens soon'), '', html`<div class="empty" role="status">${ui.picture('lamp')}<h2>${t('It opens {when}', { when: when(going.ready) })}</h2><p>${t('This email was never confirmed, so we wait one day to keep your plan safe from others.')}</p></div>
      <div class="panel"><h2>${t('Do you have the old phone?')}</h2><p>${t('Open The Big Fat Wedding on it and tap Yes. Then you do not have to wait.')}</p></div><p class="muted">${t('You can close this page. Come back to it on this phone after that time.')}</p>${restart()}`, '/')
    : wrap(t('Now look at your old phone'), '', html`<div class="empty" role="status">${ui.picture('move')}<h2>${t('Tap Yes on the old phone')}</h2><p>${t('It is asking if this phone may open your plan. This page moves on by itself.')}</p></div>${restart()}`, '/'),
  refused: () => wrap(t('The old phone said no'), '', html`${ui.empty({ picture: 'lock', title: t('This phone was not let in'), text: t('If that was a mistake, please try again.'), action: { label: t('Try again'), act: 'restart' } })}`, '/'),
  ended: () => wrap(t('Please start again'), '', html`${ui.empty({ picture: 'lamp', title: t('That code has ended'), text: t('Codes work for a short time, and only once. Nothing is lost.'), action: { label: t('Start again'), act: 'restart' } })}`, '/'),
};
const restart = () => html`<button class="btn link" type="button" data-act="restart">${t('Try another way')}</button>`;

const arrived = () => html`${ui.head({ title: t('Welcome back, {name}', { name: S.user.name.split(' ')[0] }), back: '/' })}<main class="narrow">${ui.empty({ picture: 'home', title: t('Your plan is on this phone'), text: S.weddings.length ? S.weddings.map((w) => w.title).join(', ') : t('You can start a wedding plan now.') })}
  <button class="btn" type="button" data-act="open">${t('Open my plan')}</button>${landed.recovery && html`<div class="panel"><h2>${t('You need a new recovery code')}</h2><p>${t('The one you typed worked once and has now ended.')}</p><button class="btn ghost" type="button" data-act="recovery">${t('Make a new code')}</button></div>`}</main>`;

// ---------- this phone already has the plan: let the new one in ----------
let open = null, asked = [], loadedMoves = null, left = false, clock = null, both = false, stale = false;
async function look() {
  const { moves } = await api('GET', '/moves'), news = JSON.stringify(moves);
  asked = moves.filter((m) => m.state === 'asked');
  if (open && (Date.now() > open.expires || !moves.some((m) => m.state === 'open'))) { stale = !asked.length; open = null; }
  if (news !== loadedMoves) { loadedMoves = news; refresh(); }
}
const minutes = () => { const s = Math.max(0, Math.round((open.expires - Date.now()) / 1000)); return s > 60 ? tn('Works for {n} more minute', 'Works for {n} more minutes', Math.ceil(s / 60)) : s > 0 ? tn('Works for {n} more second', 'Works for {n} more seconds', s) : t('This code has ended'); };

const askCard = (m) => html`<section class="panel" aria-live="polite"><div class="flex">${ui.picture('devices')}<div class="grow"><h2>${t('Is this your new phone?')}</h2><p>${m.kind === 'email' ? parts('{phone} asks to open your plan with your email.', { phone: html`<b>${m.device.name}</b>` }) : parts('{phone} asks to open your plan.', { phone: html`<b>${m.device.name}</b>` })}</p></div></div>
  ${m.ready && html`<p>${t('If you do nothing, it opens {when}.', { when: when(m.ready) })}</p>`}<label class="check"><input type="checkbox" data-change="both" ${both && 'checked'}><span>${t('Also keep this phone signed in')}</span></label>
  <div class="actions"><button class="btn ghost" type="button" data-act="refuse" data-id="${m.id}">${t('No, not me')}</button><button class="btn" type="button" data-act="allow" data-id="${m.id}">${t('Yes, let it in')}</button></div></section>`;

function oldPhone() {
  const code = new URLSearchParams(location.search).get('code');
  if (left) return html`${ui.head({ title: t('All moved') })}<main class="narrow">${ui.empty({ picture: 'move', title: t('Your plan is on your new phone'), text: t('This phone is signed out. Your plan is not on it any more.'), action: { label: t('Finish'), act: 'finish' } })}</main>`;
  const other = code && html`<div class="notice"><b>${t('This phone is already in use by {name}.', { name: S.user.name })}</b><p>${t('To open the plan from your other phone here, sign out on this phone first.')}</p><p style="margin-top:12px"><a class="btn ghost small" href="/settings">${t('Open Settings')}</a></p></div>`;
  return html`${ui.head({ title: t('Move to a new phone'), sub: t('Your whole plan comes with you.'), back: '/more' })}<main>${other}<div class="cols"><div>${asked.map(askCard)}
    ${!asked.length && (open ? html`<section class="panel center"><h2>${t('Point the new phone’s camera here')}</h2><p class="muted">${t('Then open the link that appears.')}</p><div style="display:flex;justify-content:center;margin:16px 0">${qr(open.url, { size: 260, label: t('QR code to open your plan on the new phone') })}</div>
        <p class="muted">${parts('Or open {address} on the new phone, tap {button} and type', { address: location.host, button: html`<b>${t('Open my plan on this phone')}</b>` })}</p><p style="font-size:var(--f28);letter-spacing:.08em;user-select:all;-webkit-user-select:all">${open.code}</p><p class="muted" data-left role="timer">${minutes()}</p>
        <div class="actions" style="margin-top:12px"><button class="btn ghost small" type="button" data-act="copyCode">${icon('copy', 20)}${t('Copy the link')}</button></div></section>`
      : html`<section class="panel">${html`<div class="empty" style="padding-block:12px">${ui.picture('move')}<h2>${stale ? t('That code has ended') : t('Have both phones with you')}</h2><p>${stale ? t('Make a new one. It takes a second.') : t('We show a code here. The new phone reads it, and you tap Yes.')}</p></div>`}<button class="btn wide" type="button" data-act="show">${stale ? t('Show a new code') : t('Show the code')}</button></section>`)}</div>
    <div><section><h2>${t('In case you lose this phone')}</h2><p class="muted">${t('Set up one of these today, so you can always come back.')}</p><div class="list">
      ${S.features.mail && ui.row({ lead: ui.picture('send'), title: S.user.emailOk ? t('Email confirmed') : S.user.email ? t('Confirm your email') : t('Add your email'), sub: S.user.emailOk ? S.user.email : t('Get a code on any phone'), act: 'email', right: S.user.emailOk ? icon('check', 20) : icon('next', 20) })}
      ${ui.row({ lead: ui.picture('paper'), title: S.user.recovery ? t('Recovery code is ready') : t('Make a recovery code'), sub: S.user.recovery ? t('Tap to make a new one') : t('Write it on paper and keep it at home'), act: 'recovery', right: S.user.recovery ? icon('check', 20) : icon('next', 20) })}
      ${ui.row({ lead: ui.picture('devices'), title: t('My phones'), sub: t('See where your plan is open'), href: '/devices', right: icon('next', 20) })}</div></section></div></div></main>`;
}

export default {
  title: () => S.user ? t('Move to a new phone') : t('Open your plan on this phone'),
  render() {
    if (left) return oldPhone();
    if (S.user) return landed ? arrived() : oldPhone();
    loadGoing();
    return going?.ticket ? (STAGES[going.stage] || STAGES.waiting)() : (VIEWS[way()] || VIEWS[''])();
  },
  after(root) {
    if (left) return;
    if (S.user) {
      if (landed) return;
      if (loadedMoves === null) { loadedMoves = ''; look().catch(() => { loadedMoves = null; }); }
      watch(look, () => (open || asked.length ? 3000 : 15000));
      clearInterval(clock);
      if (open) clock = setInterval(() => { const el = document.querySelector('[data-left]'); if (!el || !open) return clearInterval(clock); el.textContent = minutes(); }, 1000);
      return;
    }
    const digits = root.querySelector('#mv-digits');
    if (digits && !digits.ready) { digits.ready = true; whenFull(digits, 6); }
    root.querySelector('[name=keepBoth]')?.addEventListener('change', (e) => { keepBoth = e.target.checked; });
    root.querySelector('#mv-code')?.addEventListener('input', (e) => { typed = e.target.value; });
    if (matchMedia('(pointer:fine)').matches && document.activeElement === document.body) root.querySelector('form input[type=text], form input[type=email]')?.focus();
    if (going?.stage === 'waiting') { if (!asks) { asks = 1; check(); } watch(check, () => (going?.ready || asks > 60 ? 20000 : 3000)); } else clearTimeout(timer);
  },
  actions: {
    // new phone
    async sendCode(form) {
      typed = form.elements.code.value;
      if (typed.replace(/[^a-z\d]/gi, '').length !== 8) return showErrors(form, { code: t('The code has 8 letters and numbers') });
      const r = await api('POST', '/move/code', { code: typed, device: thisDevice() });
      typed = ''; asks = 0; keep({ way: 'code', ticket: r.ticket, stage: 'waiting' }); history.replaceState(history.state, '', '/move');
    },
    async sendEmail(form) {
      const email = form.elements.email.value.trim();
      const bad = !email.includes('@') ? t('Please check the email. It should look like name@gmail.com') : contactError(email);
      if (bad) return showErrors(form, { email: bad });
      const r = await api('POST', '/move/email', { email, device: thisDevice(), keepBoth: form.elements.keepBoth.checked });
      asks = 0; keep({ way: 'email', email, ticket: r.ticket, stage: 'code' }); history.replaceState(history.state, '', '/move');
    },
    async checkEmail(form) {
      if (form.elements.code.value.replace(/\D/g, '').length !== 6) return showErrors(form, { code: t('The code has 6 digits') });
      try { await took(await api('POST', '/move/email/check', { ticket: going.ticket, code: form.elements.code.value })); } catch (e) { if (e.status !== 404) throw e; keep({ ...going, stage: 'ended' }); }
    },
    async choose(el) {
      try { await took(await api('POST', '/move/choose', { ticket: going.ticket, user: el.dataset.id })); } catch (e) { if (e.status !== 404) throw e; keep({ ...going, stage: 'ended' }); }
    },
    async sendRecovery(form) {
      const code = form.elements.code.value;
      if (code.replace(/[^a-z\d]/gi, '').length !== 16) return showErrors(form, { code: t('The code has 16 letters and numbers') });
      const r = await api('POST', '/move/recovery', { code, device: thisDevice(), keepBoth: form.elements.keepBoth.checked });
      going = { way: 'recovery' }; await took(r);
    },
    askFamily: () => whatsapp('', t('I have a new phone. Please open The Big Fat Wedding, go to People, then Family, tap my name, then “has a new phone”, and send me the link.')),
    restart(el) { const to = el.dataset.id; asks = 0; clearTimeout(timer); keep(null); go(to ? `/move?way=${to}` : '/move', { replace: true }); },
    open() { landed = null; go('/', { replace: true }); },
    // old phone
    async show() { stale = false; open = await api('POST', '/moves'); look().catch(() => {}); },
    copyCode: () => copy(open.url),
    both(el) { both = el.checked; },
    async allow(el) {
      const r = await api('POST', `/moves/${el.dataset.id}`, { approve: true, keepBoth: both });
      open = null; asked = []; clearTimeout(timer);
      if (r.signedOut) { left = true; await api('POST', '/logout', {}).catch(() => {}); celebrate(); } else { loadedMoves = null; toast(t('Done. Both phones can open your plan.')); }
    },
    async refuse(el) {
      if (!(await confirmSheet({ title: t('Do not let it in?'), body: t('That phone will not be able to open your plan. If you did not ask for this, your plan is still safe.'), yes: t('Do not let it in') }))) return;
      await api('POST', `/moves/${el.dataset.id}`, { approve: false });
      asked = asked.filter((m) => m.id !== el.dataset.id); loadedMoves = null; toast(t('That phone was not let in'));
    },
    finish() { left = false; go('/', { replace: true }); },
    email: () => import('./auth.js').then((m) => m.confirmEmail()),
    recovery: () => recovery().then((made) => { if (made && landed) landed.recovery = false; }),
  },
};
