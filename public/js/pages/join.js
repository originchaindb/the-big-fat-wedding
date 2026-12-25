// Opening an invitation: see who asked you, tap Join. A new person gets an account in the same tap.
import { S, ApiError, api, avatar, brief, celebrate, go, html, nameSize, refresh, showErrors, silk, toast, ui, useWedding } from '../core.js';
import { listText, t } from '../i18n.js';
import { RELATIONS, ROLES, first } from './team.js';

let token = null, state = null;   // state: null while loading, then the invitation, or { error, retry }
async function look(it) {
  let next;
  try { next = await api('GET', `/invites/${encodeURIComponent(it)}`); } catch (e) { next = { error: e.message, retry: e.status !== 404 }; }
  if (it === token) { state = next; refresh(); }
}
const names = () => state.title.split(' & ');
function thisPhone() {
  const ua = navigator.userAgent, platform = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.getPlatform() : 'web';
  return { platform, name: /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? t('Android phone') : /Mac/.test(ua) ? t('Mac computer') : /Windows/.test(ua) ? t('Windows computer') : t('Web browser') };
}
const does = { editor: t('You can see and change everything in the plan.'), helper: t('You will see the ceremonies and the tasks given to you, and tick them off.'), viewer: t('You can see the ceremonies, tasks and food.'), owner: t('You run this plan.') };

function newcomer() {
  const group = state.kind === 'group', moving = state.kind === 'phone', [bride, groom] = names();
  if (moving) return html`<button class="btn wide" type="submit">${t('Use this phone')}</button>`;
  return html`<div class="field"><label for="j-name">${t('Your name')}</label><input id="j-name" name="name" type="text" maxlength="80" autocomplete="name" autocapitalize="words" value="${state.name}" required></div>
    ${group && html`<fieldset class="field"><legend>${t('You are the')}</legend><div class="seg loose">${RELATIONS.map((r) => html`<label><input type="radio" name="relation" value="${r}"><span>${t(r)}</span></label>`)}</div></fieldset>
      <fieldset class="field"><legend>${t('Whose side?')}</legend><div class="seg">${[['bride', first(bride)], ['groom', first(groom)], ['both', t('Both')]].map(([k, l]) => html`<label><input type="radio" name="side" value="${k}" ${k === 'both' && html`checked`}><span>${l}</span></label>`)}</div></fieldset>`}
    <button class="btn wide" type="submit">${t('Join the plan')}</button>
    ${state.email ? html`<p class="small muted center">${t('We keep {email} so you can get back in on a new phone.', { email: state.email })}</p>` : html`<details class="more" style="margin:0"><summary><span>${t('Add your phone or email')}</span></summary><div class="field"><label for="j-contact">${t('Phone number or email')}</label><input id="j-contact" name="contact" type="text" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false"><span class="hint">${t('You can skip this. It helps you get back in if you change your phone.')}</span></div></details>`}
    <a class="btn link wide" href="/move" data-act="have">${t('I already use The Big Fat Wedding on another phone')}</a>`;
}

export default {
  title: t('Join a wedding plan'),
  render({ token: it }) {
    if (it !== token) { token = it; state = null; look(it); }
    if (!state) return html`<main class="narrow">${ui.loading(t('Opening your invitation'), 3)}</main>`;
    if (state.error) return html`<main class="narrow">${ui.empty(state.retry ? { picture: 'offline', title: t('It did not open'), text: state.error, action: { label: t('Try again'), act: 'again' } }
      : { picture: 'cards', title: t('This link has ended'), text: t('It was used already, or it is too old. Please ask the family to send you a new one.'), action: { label: S.user ? t('Go to my plan') : t('See The Big Fat Wedding'), href: '/' } })}</main>`;
    const moving = state.kind === 'phone', who = state.name && first(state.name);
    return html`<header class="hero">${silk('peacock')}<div class="hero-text"><p>${moving ? t('Welcome back') : who ? t('{name}, you are invited to help with the wedding of', { name: who }) : t('You are invited to help with the wedding of')}</p>
      <h1 tabindex="-1" style="${nameSize(...names())}">${names()[0]}${names()[1] && html`<br>${t('and {name}', { name: names()[1] })}`}</h1></div></header>
      <main><div class="narrow stack" style="margin-inline:auto">
      ${state.joined && !moving ? html`<p class="notice">${t('You are already in this plan.')}</p><button class="btn wide" type="button" data-act="open">${t('Open the plan')}</button>`
      : html`<div class="flex">${avatar(moving ? state.name : state.from || names()[0], 52)}<div class="grow"><b>${moving ? t('Move {name} to this phone', { name: who }) : state.from ? t('{from} invited you', { from: state.from }) : t('The family invited you')}</b><span class="sub">${moving ? t('Your place and your tasks come here. The old phone leaves this plan. Your private list does not move.') : does[state.role] || ROLES.viewer.text}</span></div></div>
        <form class="stack" data-submit="join" novalidate>${S.user ? html`<button class="btn wide" type="submit">${moving ? t('Use this phone') : t('Join as {name}', { name: first(S.user.name) })}</button><p class="small muted center">${t('You are using The Big Fat Wedding as {name}.', { name: S.user.name })}</p>` : newcomer()}</form>`}
      <p class="small center"><a href="/privacy" style="display:inline-flex;align-items:center;min-height:48px">${t('How we keep your details private')}</a></p></div></main>`;
  },
  actions: {
    again() { state = null; refresh(); return look(token); },
    have() { brief.set('next', `/join/${token}`); go('/move'); },
    // Does not use the invitation up: the admin may only be looking at a link meant for someone else.
    open() { const w = S.weddings.find((x) => x.title === state.title); token = null; if (w) useWedding(w.id); go('/', { replace: true }); },
    async join(form) {
      const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])), { title, kind } = state;
      if (!S.user && kind !== 'phone' && !d.name) throw new ApiError(t('Please enter your name.'), 400, { name: t('Please enter your name') });
      try { await api('POST', `/invites/${encodeURIComponent(token)}`, S.user ? {} : { ...d, device: thisPhone() }); } catch (e) {
        if (e.status === 404) { state = { error: e.message }; return; }
        if (e.fields?.contact) { form.querySelector('details.more')?.setAttribute('open', ''); if (showErrors(form, e.fields)) return; }
        throw e;
      }
      token = null; brief.set('next', null); celebrate();
      go('/', { replace: true });
      toast(kind === 'phone' ? t('Welcome back. Your tasks are here.') : t('You joined. Welcome to the plan for {couple}!', { couple: listText(title.split(' & ')) }));
    },
  },
};
