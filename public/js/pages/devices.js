import { S, ApiError, api, confirmSheet, html, icon, refresh, toast, ui, t } from '../core.js';
import { confirmEmail, recovery, signOut, when } from './auth.js';

let all = null, asked = [], failed = null, busy = false, seen = 0;
async function load() {
  if (busy) return; busy = true;
  try { const [d, m] = await Promise.all([api('GET', '/devices'), api('GET', '/moves')]); all = d.devices; asked = m.moves.filter((x) => x.state === 'asked'); failed = null; seen = Date.now(); } catch (e) { if (!(e instanceof ApiError)) console.error(e); failed = e.message; }
  busy = false; refresh();
}
const glyph = (d) => html`<span class="icon-btn ghost" aria-hidden="true">${icon(d.platform === 'web' && !/phone|ipad/i.test(d.name) ? 'home' : 'device')}</span>`;

export default {
  title: t('My phones'),
  render() {
    const mine = all?.find((d) => d.current), others = (all || []).filter((d) => !d.current);
    const line = (d) => html`<li class="flex">${ui.row({ lead: glyph(d), title: d.name, sub: d.current ? html`<span class="t-leaf">${t('This phone')}</span>` : t('Last used {when}', { when: when(d.seen) }) })}<button class="btn link small" type="button" data-act="${d.current ? 'leave' : 'drop'}" data-id="${d.id}" aria-label="${t('Sign out {name}', { name: d.name })}" style="margin-right:8px">${t('Sign out')}</button></li>`;
    return html`${ui.head({ title: t('My phones'), sub: t('Where your plan is open'), back: '/settings' })}<main>${!all ? (failed ? ui.error({ title: t('This did not open'), text: failed, act: 'again' }) : ui.loading(t('Looking for your phones'), 3)) : html`<div class="cols"><div>
      ${asked.length > 0 && html`<a class="pick" href="/move">${ui.picture('move')}<span class="grow"><b>${t('A new phone wants to come in')}</b><span class="muted">${t('{name}. Tap to say yes or no.', { name: asked[0].device.name })}</span></span>${icon('next', 20)}</a>`}
      <ul class="list">${mine && line(mine)}${others.map(line)}</ul>
      ${others.length > 1 && html`<button class="btn ghost" type="button" data-act="dropAll">${t('Sign out all other phones')}</button>`}
      <p class="muted">${t('Do you see a phone you do not know? Sign it out here, then make a new recovery code.')}</p>
      <a class="btn" href="/move">${icon('move', 22)}${t('Move to a new phone')}</a></div>
      <div><section><h2>${t('Your way back in')}</h2><p class="muted">${t('There is no password. These help if you lose every phone.')}</p><div class="list">
        ${S.features.mail && ui.row({ lead: ui.picture('send'), title: S.user.emailOk ? t('Email confirmed') : S.user.email ? t('Confirm your email') : t('Add your email'), sub: S.user.email || t('Get a code on any phone'), act: 'email', right: icon(S.user.emailOk ? 'check' : 'next', 20) })}
        ${ui.row({ lead: ui.picture('paper'), title: S.user.recovery ? t('Recovery code is ready') : t('Make a recovery code'), sub: S.user.recovery ? t('Tap to make a new one') : t('Write it on paper and keep it at home'), act: 'recovery', right: icon(S.user.recovery ? 'check' : 'next', 20) })}</div></section></div></div>`}</main>`;
  },
  after() { if (!busy && !failed && Date.now() - seen > 10000) load(); },
  actions: {
    again() { failed = null; return load(); },
    leave: () => signOut(),
    async drop(el) {
      const d = all.find((x) => x.id === el.dataset.id);
      if (!d || !(await confirmSheet({ title: t('Sign out {name}?', { name: d.name }), body: t('It will not open your plan any more. To use it again, you move your plan to it once more.'), yes: t('Sign out') }))) return;
      await api('DELETE', `/devices/${d.id}`); all = all.filter((x) => x !== d); toast(t('{name} is signed out', { name: d.name }));
    },
    async dropAll() {
      if (!(await confirmSheet({ title: t('Sign out all other phones?'), body: t('Only this one will still open your plan.'), yes: t('Sign them out') }))) return;
      for (const d of all.filter((x) => !x.current)) { await api('DELETE', `/devices/${d.id}`); all = all.filter((x) => x !== d); }
      toast(t('All other phones are signed out'));
    },
    email: confirmEmail,
    recovery: () => recovery(),
  },
};
