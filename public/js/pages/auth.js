import { S, ApiError, api, confirmSheet, copy, fmt, go, html, icon, refresh, sheet, showErrors, sync, toast, ui, parts, t } from '../core.js';

// Everything about "who is on this phone", shared by start, move, devices, settings, home and join.
//   thisDevice()                what to send as `device` when an account is opened on this phone
//   contactError(text)          a sentence, or '' when it is a good email or phone number
//   confirmEmail(), recovery(), signOut()   open their own sheet and finish the job
export function thisDevice() {
  const cap = window.Capacitor, ua = navigator.userAgent, pad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const os = /iPhone/.test(ua) ? 'iPhone' : pad ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows computer' : /Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux computer' : '';
  if (cap?.isNativePlatform?.()) return { name: `${os || 'Phone'}, app`, platform: cap.getPlatform() === 'ios' ? 'ios' : 'android' };
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Edg/.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Web browser';
  return { name: os ? `${os}, ${browser}` : browser, platform: 'web' };
}

const isEmail = (v) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(v);
export function contactError(v) {
  v = String(v || '').trim();
  if (!v) return t('Please enter your email or phone number');
  if (v.includes('@') || /[a-z]/i.test(v)) return isEmail(v) ? '' : t('Please check the email. It should look like name@gmail.com');
  const n = v.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (n.startsWith('+') && !n.startsWith('+91')) return /^\+[1-9]\d{7,14}$/.test(n) ? '' : t('Please check the number and the country code');
  return /^[6-9]\d{9}$/.test(n.replace(/^(\+?91(?=\d{10}$)|0)/, '')) ? '' : t('Please check the number. It should have 10 digits');
}

// Runs what a form in a sheet does: busy button, errors beside the fields, everything else as a message.
export async function attempt(form, fn) {
  const b = form.querySelector('[type=submit]');
  if (b?.getAttribute('aria-busy') === 'true') return;
  showErrors(form, {}); b?.setAttribute('aria-busy', 'true');
  try { await fn(); } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    if (!showErrors(form, e.fields)) toast(e instanceof ApiError ? e.message : t('Something went wrong. Please try again.'));
  } finally { b?.removeAttribute('aria-busy'); }
}
// Six boxes would be harder to paste into and to read aloud, so a code is one large field.
export const codeField = (id, label, { length = 6, value = '', hint = '' } = {}) => html`<div class="field"><label for="${id}">${label}</label><input id="${id}" name="code" type="text" value="${value}" ${length === 6 ? html`inputmode="numeric" autocomplete="one-time-code"` : html`autocapitalize="characters" autocomplete="off"`} spellcheck="false" maxlength="${length + 8}" aria-describedby="${id}-e" style="font-size:var(--f20);letter-spacing:.12em;text-align:center">${hint && html`<span class="hint">${hint}</span>`}<span class="err" id="${id}-e"></span></div>`;
// Finishes a form by itself when all digits are in.
export const whenFull = (input, n) => input?.addEventListener('input', () => { if (input.value.replace(/\D/g, '').length === n) input.form.requestSubmit(); });

export function confirmEmail() {
  let email = S.user.email || '', ticket = null, timer;
  const s = sheet({ title: t('Your email'), body: html`<div data-at></div>`, onReady(root, close) {
    const at = root.querySelector('[data-at]');
    const ask = () => {
      at.innerHTML = html`<p class="muted">${t('If you lose this phone, your email lets you open the plan on a new one. We send a code to check that it is yours.')}</p>
        <form class="stack" style="margin-top:16px" novalidate><div class="field"><label for="ce-email">${t('Email')}</label><input id="ce-email" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" value="${email}" aria-describedby="ce-email-e"><span class="err" id="ce-email-e"></span></div><button class="btn" type="submit">${t('Send me a code')}</button></form>`;
      const form = at.querySelector('form');
      form.addEventListener('submit', (e) => { e.preventDefault(); attempt(form, async () => {
        email = form.elements.email.value.trim();
        if (!isEmail(email)) return showErrors(form, { email: t('Please check the email. It should look like name@gmail.com') });
        await send(); code();
      }); });
    };
    const send = async () => {
      const r = await api('POST', '/email', { email });
      ticket = r.ticket;
      if (!S.user.emailOk) S.user = { ...S.user, email: email.toLowerCase() };
      if (!ticket) { if (r.emailOk) S.user = { ...S.user, email: email.toLowerCase(), emailOk: true }; close(); toast(r.emailOk ? t('This email is already confirmed') : t('Your email is saved')); refresh(); }
    };
    const code = () => {
      if (!ticket) return;
      at.innerHTML = html`<div class="flex">${ui.picture('send')}<p>${parts('We sent 6 digits to {email}. They work for 10 minutes. Please look in your spam folder too.', { email: html`<b>${email}</b>` })}</p></div>
        <form class="stack" style="margin-top:16px" novalidate>${codeField('ce-code', t('Code from the email'))}<button class="btn" type="submit">${t('Confirm')}</button></form>
        <div class="actions" style="margin-top:12px"><button class="btn link small" type="button" data-again disabled>${t('Send it again')}</button><button class="btn link small" type="button" data-other>${t('Use another email')}</button></div>`;
      const form = at.querySelector('form'), again = at.querySelector('[data-again]');
      clearTimeout(timer); timer = setTimeout(() => { again.disabled = false; }, 30000);
      form.elements.code.focus(); whenFull(form.elements.code, 6);
      form.addEventListener('submit', (e) => { e.preventDefault(); attempt(form, async () => {
        if (form.elements.code.value.replace(/\D/g, '').length !== 6) return showErrors(form, { code: t('The code has 6 digits') });
        const r = await api('POST', '/email/confirm', { ticket, code: form.elements.code.value });
        S.user = { ...S.user, email: r.email, emailOk: true };
        close(); toast(t('Your email is confirmed. Your plan is safe.')); refresh();
      }); });
      again.addEventListener('click', async () => { again.disabled = true; try { await send(); code(); toast(t('A new code is on its way')); } catch (e) { toast(e.message); } });
      at.querySelector('[data-other]').addEventListener('click', ask);
    };
    ask();
  } });
  s.root.addEventListener('close', () => clearTimeout(timer));
}

// The recovery code is shown once. Only a scrambled form of it is kept.
export async function recovery() {
  if (S.user.recovery && !(await confirmSheet({ title: t('Make a new code?'), body: t('Your old recovery code will stop working.'), yes: t('Make a new code') }))) return false;
  const { code } = await api('POST', '/recovery');
  S.user = { ...S.user, recovery: true };
  refresh();
  return new Promise((done) => {
    const s = sheet({ title: t('Your recovery code'), body: html`<p>${t('Write this down on paper and keep it at home. It opens your plan on a new phone, even without this one.')}</p>
        <p class="panel center" data-code style="font-size:var(--f20);letter-spacing:.06em;line-height:1.5;user-select:all;-webkit-user-select:all">${code.split('-').slice(0, 2).join('-')}<br>${code.split('-').slice(2).join('-')}</p>
        <p class="muted">${t('We show it only once. Please do not send it to anyone. We will never ask you for it.')}</p><button class="btn ghost wide" type="button" data-copy>${icon('copy', 20)}${t('Copy the code')}</button>`,
      foot: html`<button class="btn" type="button" data-close>${t('I have kept it safe')}</button>`,
      onReady(root) { root.querySelector('[data-copy]').addEventListener('click', () => copy(code)); } });
    s.root.addEventListener('close', () => done(true));
  });
}

// There is no password, so nobody may leave their only phone without knowing it.
export async function signOut() {
  let others = null;
  try { others = (await api('GET', '/devices')).devices.length - 1; } catch { /* offline: treat as the only one */ }
  const safe = S.user.emailOk && S.features.mail ? t('The plan stays safe. You can come back with a code sent to your email.') : S.user.recovery ? t('The plan stays safe. You can come back with your recovery code.') : others > 0 ? t('The plan stays safe. You can come back with your other phone.') : '';
  if (safe) { if (!(await confirmSheet({ title: t('Sign out of this phone?'), body: safe, yes: t('Sign out') }))) return; }
  else {
    const go_ = await new Promise((done) => {
      let out = false;
      const s = sheet({ title: t('Wait, one thing first'), body: html`<p class="notice bad"><b>${t('This is the only phone that can open your plan.')}</b> ${t('If you sign out now, you will not be able to come back.')}</p><p>${t('Make a recovery code first. It takes a few seconds.')}</p>
        <div class="stack"><button class="btn" type="button" data-make>${t('Make a recovery code')}</button><button class="btn danger" type="button" data-out>${t('Sign out anyway')}</button></div>`, onReady(root, close) {
        root.querySelector('[data-make]').onclick = () => { close(); recovery().catch((e) => toast(e.message)); };
        root.querySelector('[data-out]').onclick = () => { out = true; close(); };
      } });
      s.root.addEventListener('close', () => done(out));
    });
    if (!go_) return;
  }
  await api('POST', '/logout', {});
  go('/', { replace: true }); toast(t('You are signed out of this phone'));
}

export async function saveAccount(data) {
  const r = await api('PATCH', '/account', data);
  S.user = r.user; S.prefs = r.prefs || S.prefs;
  refresh(); sync();
  return r;
}

// "Today, 4:10 pm" from a time in milliseconds.
export function when(ms) {
  const at = new Date(ms), two = (n) => String(n).padStart(2, '0'), day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, n = fmt.daysTo(day), time = fmt.time(`${two(at.getHours())}:${two(at.getMinutes())}`);
  return n === 0 ? t('today, {time}', { time }) : n === -1 ? t('yesterday, {time}', { time }) : n === 1 ? t('tomorrow, {time}', { time }) : fmt.date(day);
}

// Old links to "choose a new password" still arrive here.
export default {
  title: t('No password needed'),
  render: () => html`${ui.head({ title: t('No password needed'), back: '/' })}<main>${ui.empty({ picture: 'devices', title: t('The Big Fat Wedding has no passwords'), text: t('Your phone opens your plan by itself. On a new phone, choose one of the easy ways to bring your plan over.'), action: { label: t('Open my plan on this phone'), href: '/move' } })}</main>`,
};
