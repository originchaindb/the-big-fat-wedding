import { S, api, brief, fmt, go, html, icon, list, silk, store, ui, ceremonyName, parts, t, tn, word, language } from '../core.js';
import { titleSize } from '../art.js';
import { LOOKS, choose, chosen } from '../look.js';
import { ceremonyChoices } from '../plan.js';
import { applyTheme, inState, statesOf } from '../theme.js';
import { contactError, signOut, thisDevice } from './auth.js';

const STATES = [word('Andaman and Nicobar Islands'), word('Andhra Pradesh'), word('Arunachal Pradesh'), word('Assam'), word('Bihar'), word('Chandigarh'), word('Chhattisgarh'), word('Dadra and Nagar Haveli and Daman and Diu'), word('Delhi'), word('Goa'), word('Gujarat'), word('Haryana'), word('Himachal Pradesh'), word('Jammu and Kashmir'), word('Jharkhand'), word('Karnataka'), word('Kerala'), word('Ladakh'), word('Lakshadweep'), word('Madhya Pradesh'), word('Maharashtra'), word('Manipur'), word('Meghalaya'), word('Mizoram'), word('Nagaland'), word('Odisha'), word('Puducherry'), word('Punjab'), word('Rajasthan'), word('Sikkim'), word('Tamil Nadu'), word('Telangana'), word('Tripura'), word('Uttar Pradesh'), word('Uttarakhand'), word('West Bengal'), word('Outside India')];
const STEPS = ['you', 'contact', 'relation', 'side', 'names', 'date', 'place', 'tradition', 'look', 'second', 'budget', 'ceremonies', 'ready'];
const COUNTED = STEPS.filter((s) => !['second', 'ready'].includes(s));
const FIELD_STEP = { name: 'you', contact: 'contact', relation: 'relation', side: 'side', bride: 'names', groom: 'names', date: 'date', state: 'place', city: 'place', traditionId: 'tradition', secondTraditionId: 'second', budget: 'budget', ceremonies: 'ceremonies' };
const RELATIONS = [['Bride', t('The bride')], ['Groom', t('The groom')], ['Mother', t('A mother')], ['Father', t('A father')], ['Brother', t('A brother')], ['Sister', t('A sister')], ['Friend', t('A friend')], ['Relative', t('A relative')], ['Planner', t('The planner')], ['Other', t('Someone else')]];
const AMOUNTS = [5e5, 1e6, 25e5, 5e6, 1e7];
const STAGES = { match: t('Fixing the match'), engagement: t('Engagement'), 'pre-wedding': t('Before the wedding'), wedding: t('Wedding day'), 'send-off': t('Send-off'), 'post-wedding': t('After the wedding') };

// ---------- answers, kept on this phone until the plan is made ----------
let d = null, owner, errs = {}, tab = null, q = '', drawnFor = null;
const slot = () => `start:${S.user?.id || 'new'}`;
const keep = () => store.set(slot(), JSON.stringify(d));
const fresh = { me: '', contact: '', relation: null, side: null, bride: '', groom: '', date: '', state: '', city: '', t1: null, t2: null, budget: '', picks: {}, seen: {}, theme: '' };
// Someone who tapped "Use for our wedding" while browsing has already picked a tradition.
function chosenEarlier() {
  const id = new URLSearchParams(location.search).get('tradition') || brief.get('traditionId');
  brief.set('traditionId', null);
  if (id && /^[\w-]+$/.test(id) && id !== d.t1) set({ t1: id, t2: d.t2 === id ? null : d.t2, picks: {} });
}
function answers() {
  if (d && owner === S.user?.id) return;
  owner = S.user?.id; errs = {}; tab = null; q = '';
  try { d = JSON.parse(store.get(slot())); } catch { d = null; }
  d = { ...fresh, picks: {}, seen: {}, ...(d || {}) };
}
const set = (more) => { Object.assign(d, more); keep(); };

// ---------- data ----------
const cache = new Map();
const read = (path) => {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(path); return r.json(); }).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
};
const index = () => read('/data/index.json');
const tradition = (id) => (id ? read(`/data/t/${id}.json`) : null);
const both = () => Promise.all([tradition(d.t1), tradition(d.t2)]);

// "25 lakh", "1.2 cr" and "25,00,000" all work.
function rupees(v) {
  const m = /^([\d.]+)(l|lakhs?|lacs?|cr|crores?)?$/.exec(String(v || '').toLowerCase().replace(/[₹,\s]|rs\.?/g, ''));
  const n = m ? Number(m[1]) * (!m[2] ? 1 : m[2][0] === 'l' ? 1e5 : 1e7) : NaN;
  return n >= 0 && n <= 1e10 ? Math.round(n) : NaN;
}
const words = (v) => { const n = rupees(v); return n >= 1e7 ? t('{amount}, that is {n} crore', { amount: fmt.inr(n), n: +(n / 1e7).toFixed(2) }) : n >= 1e5 ? t('{amount}, that is {n} lakh', { amount: fmt.inr(n), n: +(n / 1e5).toFixed(2) }) : n > 0 ? fmt.inr(n) : ''; };
const when = (v) => { const n = v ? fmt.daysTo(v) : null; return n === null || n < 0 ? '' : n ? tn('{date}, {n} day to go', '{date}, {n} days to go', n, { date: fmt.date(v) }) : t('That is today'); };

function problems(step) {
  const e = {}, days = fmt.daysTo(d.date);
  if (step === 'you' && !d.me.trim()) e.me = t('Please type your name');
  if (step === 'contact') { const bad = contactError(d.contact); if (bad) e.contact = bad; }
  if (step === 'relation' && !d.relation) e.relation = t('Please pick one');
  if (step === 'side' && !d.side) e.side = t('Please pick one');
  if (step === 'names') { if (!d.bride.trim()) e.bride = t('Please enter the bride\'s name'); if (!d.groom.trim()) e.groom = t('Please enter the groom\'s name'); }
  if (step === 'date') { if (!d.date) e.date = t('Pick a date, or tap Not fixed yet'); else if (days < 0) e.date = t('This date has passed. Please check the year.'); else if (days > 3660) e.date = t('Please check the year'); }
  if (step === 'place' && !d.state) e.state = t('Pick a state, or tap Not decided yet');
  if (step === 'budget' && !(rupees(d.budget) > 0)) e.budget = t('Enter an amount, or tap Not decided yet');
  return Object.keys(e).length ? e : null;
}

// ---------- moving between questions. Each one is a real page, so the phone's back button works ----------
const now = () => { const s = new URLSearchParams(location.search).get('step'); return STEPS.includes(s) ? s : S.user ? 'relation' : 'you'; };
function to(step, opts) { errs = {}; go(`/start?step=${step}`, opts); if (!opts?.replace) history.replaceState({ ...history.state, fromStart: true }, ''); }
const following = { you: 'contact', relation: 'side', side: 'names', names: 'date', date: 'place', place: 'tradition', tradition: 'look', look: 'budget', second: 'look', budget: 'ceremonies' };
const before = { contact: 'you', side: 'relation', names: 'side', date: 'names', place: 'date', tradition: 'place', look: 'tradition', second: 'look', budget: 'look', ceremonies: 'budget' };
// A link to a later question goes to the first one that still needs an answer. Skipped questions count as answered.
function allowed(step) {
  if (step === 'ready') return S.wid && brief.get('madePlan') === S.wid ? step : 'relation';
  if (!S.user) return step === 'contact' && d.me.trim() ? step : 'you';
  if (step === 'you' || step === 'contact') return 'relation';
  const upto = STEPS.slice(2, STEPS.indexOf(step)).filter((s) => following[s]);
  const gap = upto.find((s) => ['relation', 'side', 'names'].includes(s) ? problems(s) : ['date', 'place', 'budget'].includes(s) && !d.seen[s]);
  if (gap) return gap;
  return step === 'second' && !d.t1 ? 'tradition' : step;
}

// ---------- the silk that carries the answers ----------
const couple = () => { const a = d.bride.trim(), b = d.groom.trim(); return a && b ? t('{bride} and {groom}', { bride: a, groom: b }) : a || b; };
const facts = () => {
  const n = d.date ? fmt.daysTo(d.date) : null, first = d.me.trim().split(' ')[0];
  return { name: couple() || (first && !S.user ? t('Hello, {name}', { name: first }) : t('Your wedding')), line: [d.date && n >= 0 && fmt.date(d.date), d.city.trim() || t(d.state)].filter(Boolean).join(', ') || (S.user || !first ? t('Your plan grows with every answer') : t('Good to have you here')), days: n > 0 ? n : '' };
};
// The silk the plan will wear: a named one, or the tradition's own colours.
const theme = () => d.theme || chosen();
const wears = (cloth) => (theme() === 'tradition' ? cloth : theme());
// On a phone the long lists come first: there the silk would push them off the screen.
const LONG = ['tradition', 'second', 'look', 'ceremonies'];
const daysLine = (n) => tn('{n} day to go', '{n} days to go', n);
function preview(step, silkOf) {
  if (LONG.includes(step) && innerWidth < 900) return '';
  const f = facts();
  // On a phone it sits above the question; on a wide screen beside it, and it stays while the question scrolls.
  return html`<div class="hero card-hero no-print" data-preview style="${innerWidth >= 900 ? 'position:sticky;top:20px;' : ''}align-self:start;min-height:clamp(148px,42vw,540px)">${silk(wears(silkOf))}<div class="hero-text" style="padding:20px 20px 60px"><p class="num" data-p="name" style="font-size:var(--f28);line-height:1.15">${f.name}</p><p data-p="line">${f.line}</p><p data-p="box" style="margin-top:0;${f.days ? '' : 'display:none'}">${daysLine(f.days)}</p></div></div>`;
}
function repaint(root) {
  const f = facts(), at = (k) => root.querySelector(`[data-p=${k}]`);
  if (!at('name')) return;
  at('name').textContent = f.name; at('line').textContent = f.line; at('box').innerHTML = html`${daysLine(f.days)}`; at('box').style.display = f.days ? '' : 'none';
}

// ---------- pieces ----------
const err = (k) => html`<span class="err" id="s-${k}-e">${errs[k]}</span>`;
const told = (k) => html`id="s-${k}" name="${k}" aria-describedby="s-${k}-e" ${errs[k] && html`aria-invalid="true"`}`;
const foot = (next, skip) => html`<div class="foot-bar" style="margin:auto 0 0;padding-inline:0"><div class="actions" style="flex:1">${skip && html`<button class="btn ghost" style="padding-inline:12px" type="button" data-act="skip">${skip}</button>`}${next && html`<button class="btn" type="submit" style="flex:1 1 9rem;max-width:420px">${next}</button>`}</div></div>`;
function progress(step) {
  const steps = drawnFor === 'more' ? COUNTED.slice(2) : COUNTED, at = Math.max(0, steps.indexOf(step === 'second' ? 'look' : step)) + 1;
  return html`<div class="grow" role="img" aria-label="${t('Question {at} of {all}', { at, all: steps.length })}"><p class="small muted center" style="margin-bottom:6px">${t('Question {at} of {all}', { at, all: steps.length })}</p>${ui.bar((at / steps.length) * 100, 'thin')}</div>`;
}
const page = ({ title, sub, body, step, t: tradition }) => html`<div style="padding:calc(8px + var(--st)) 0 0;display:flex;align-items:center;gap:8px"><a class="icon-btn" href="/" data-act="back" aria-label="${t('Back')}">${icon('back')}</a>${progress(step)}<span style="width:48px" aria-hidden="true"></span></div>
  <main style="flex:1"><div style="flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));align-content:start;gap:24px clamp(24px,4vw,56px)">${preview(step, tradition)}
    <form class="stack" data-submit="next" novalidate style="min-width:0;gap:20px;min-height:min(100dvh - 300px,540px)"><div><h1 tabindex="-1">${title}</h1>${sub && html`<p class="muted" style="margin-top:6px">${sub}</p>`}</div>${body}</form></div></main>`;
const stuck = (text) => ui.error({ title: t('This did not load'), text, act: 'retry' });
const input = (k, label, attrs, hint) => html`<div class="field"><label for="s-${k}">${label}</label><input ${told(k)} value="${d[k]}" ${attrs}>${hint && html`<span class="hint">${hint}</span>`}${err(k)}</div>`;

// Folded cloth in a tradition's own colours, and its name.
const card = (x, on) => html`<button class="look" type="button" data-act="pick" data-id="${x.id}" aria-pressed="${on}"><span class="look-silk">${silk(x.colours || x)}</span><span class="look-name"><b>${x.name}</b><small>${x.communities.slice(0, 2).join(', ')}</small></span></button>`;
async function chooser(step) {
  const second = step === 'second', title = second ? t('And the other family?') : t('Which tradition is closest?'), sub = second ? t('We bring the two together in one plan.') : t('You can change every name and custom later.');
  let ix;
  try { ix = await index(); } catch { return page({ step, title, sub, body: html`${stuck(t('Please check your internet. You can also go on without a tradition.'))}${foot(null, t('Go on without one'))}` }); }
  const all = ix.traditions.filter((x) => !second || x.id !== d.t1), states = statesOf(all);
  const has = states.includes(d.state), first = has ? [d.state, ...states.filter((s) => s !== d.state)] : states, current = tab && (tab === 'All' || states.includes(tab)) ? tab : has ? d.state : 'All';
  const near = ix.cities.find((c) => c.state === d.state && c.city.toLowerCase() === d.city.trim().toLowerCase())?.traditionIds || [];
  const find = q.trim().toLowerCase().split(/\s+/).filter(Boolean), hay = (x) => [x.name, x.faith, ...x.states, ...x.states.map((v) => t(v)), ...x.communities].join(' ').toLowerCase();
  const shown = all.filter((x) => (find.length ? find.every((w) => hay(x).includes(w)) : current === 'All' || inState(x, current))).sort((a, b) => near.includes(b.id) - near.includes(a.id) || (b.states[0] === current) - (a.states[0] === current));
  const picked = second ? d.t2 : d.t1;
  return page({
    step, title, sub, t: all.find((x) => x.id === d.t1),
    body: html`<div class="field"><label for="s-find">${t('Search by community, faith or place')}</label><div class="search">${icon('search', 22)}<input type="search" id="s-find" data-change="find" value="${q}" autocomplete="off" aria-describedby="s-find-h"></div><span class="hint" id="s-find-h">${t('For example Iyer, Nikah or Punjabi')}</span></div>
      <div class="field" style="margin:0"><label for="s-tab">${t('State')}</label><select id="s-tab" data-change="tab"><option value="All" ${(find.length || current === 'All') && 'selected'}>${t('All of India')}</option>${first.map((s) => html`<option value="${s}" ${!find.length && s === current && 'selected'}>${t(s)}</option>`)}</select></div>
      ${shown.length ? html`<div class="looks" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))">${shown.map((x) => card(x, x.id === picked))}</div>` : ui.empty({ picture: 'explore', title: t('Nothing found'), text: t('Try another word, or go on without a tradition. You can add your own ceremonies.') })}
      ${foot(null, second ? t('Keep one tradition') : t('Mine is not here'))}`,
  });
}
const known = () => tradition(d.t1)?.catch(() => null);

const VIEWS = {
  you: () => page({
    step: 'you', title: t('What is your name?'), sub: t('Your family will see it in the plan.'), body: html`${input('me', t('Your name'), html`type="text" maxlength="80" autocomplete="name" autocapitalize="words"`)}
      <p class="muted">${t('Did your family send you a link? Open that link to join their plan.')}<br><a href="/move" style="display:inline-block;padding:12px 0">${t('I already have a plan on another phone')}</a></p>${foot(t('Next'))}`,
  }),
  contact: () => page({
    step: 'contact', title: t('How can we know it is you?'), sub: t('Your email or phone number. No password and no code.'), body: html`${input('contact', t('Email or phone number'), html`type="text" maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false"`, t('For a number outside India, start with + and the country code.'))}
      <p class="muted small">${parts('We do not share it with anyone in the plan, and we never send advertising. By going on you say that you are 18 or older and agree to the {terms} and the {privacy}.', { terms: html`<a href="/terms">${t('terms')}</a>`, privacy: html`<a href="/privacy">${t('privacy page')}</a>` })}</p>${foot(t('Start our plan'))}`,
  }),
  relation: () => page({
    step: 'relation', title: t('Who are you in this wedding?'), sub: t('We make a small list just for you.'), body: html`<div class="grid2" role="group" aria-label="${t('Who you are')}">${RELATIONS.map(([k, l]) => html`<button class="pick" type="button" data-act="relation" data-id="${k}" aria-pressed="${d.relation === k}" style="min-height:56px"><b>${l}</b></button>`)}</div><div role="alert">${err('relation')}</div>
      ${!S.wid && html`<p class="muted small">${t('You are signed in as {name}.', { name: S.user.name })} <button class="btn link small" type="button" data-act="logout">${t('Sign out')}</button><a href="/delete-account" style="display:inline-block;padding:12px 8px">${t('Delete my account')}</a></p>`}`,
  }),
  side: () => page({
    step: 'side', title: t('Which side are you planning?'), sub: t('You see this side first. Both families can share one plan.'), body: html`${[['bride', t("The bride's side"), t('Her ceremonies, clothes and jewellery'), 'person'], ['groom', t("The groom's side"), t('His ceremonies, baraat and clothes'), 'user'], ['both', t('Both sides'), t('The whole wedding together'), 'family']].map(([k, name, s, f]) => html`<button class="pick" type="button" data-act="side" data-id="${k}" aria-pressed="${d.side === k}">${ui.picture(f)}<span class="grow"><b>${name}</b><span class="muted">${s}</span></span></button>`)}<div role="alert">${err('side')}</div>`,
  }),
  names: () => page({
    step: 'names', title: t('Who is getting married?'), sub: t('First names are enough. Guests see them on the invitation.'), body: html`${[['bride', t("Bride's name")], ['groom', t("Groom's name")]].map(([k, l]) => input(k, l, html`type="text" maxlength="80" autocomplete="off" autocapitalize="words"`))}${foot(t('Next'))}`,
  }),
  date: () => page({
    step: 'date', title: t('When is the wedding?'), sub: t('From this we work out when each job should be done.'), body: html`<div class="field"><label for="s-date">${t('Wedding date')}</label><input type="date" ${told('date')} value="${d.date}" min="${fmt.today()}"><span class="hint" data-hint aria-live="polite">${when(d.date)}</span>${err('date')}</div>${foot(t('Next'), t('Not fixed yet'))}`,
  }),
  place: async () => {
    const cities = (await index().catch(() => null))?.cities || [];
    return page({
      step: 'place', title: t('Where is the wedding?'), sub: t('We show the traditions of that place first.'), body: html`<div class="field"><label for="s-city">${t('City or town')}</label><input ${told('city')} value="${d.city}" maxlength="100" list="s-cities" autocomplete="off" autocapitalize="words"><datalist id="s-cities">${[...new Set(cities.map((c) => c.city))].map((c) => html`<option value="${c}"></option>`)}</datalist>${err('city')}</div>
        <div class="field"><label for="s-state">${t('State')}</label><select ${told('state')}><option value="">${t('Choose a state')}</option>${STATES.map((s) => html`<option value="${s}" ${s === d.state ? 'selected' : ''}>${t(s)}</option>`)}</select>${err('state')}</div>${foot(t('Next'), t('Not decided yet'))}`,
    });
  },
  tradition: () => chooser('tradition'),
  second: () => chooser('second'),
  async look() {
    let first, u;
    try { [first, u] = await both(); } catch { return page({ step: 'look', title: t('Your colours'), body: stuck(t('Please check your internet and try again.')) }); }
    const own = first && (first.decor?.colours || first.colours || []).length > 1, one = (x) => html`<section class="panel"><h2>${x.name}</h2>${x.decor?.theme && html`<p class="muted">${x.decor.theme}</p>`}<p>${x.summary}</p>${x.decor?.flowers?.length > 0 && html`<p class="muted small">${t('Flowers: {names}', { names: x.decor.flowers.slice(0, 5).join(', ') })}</p>`}</section>`;
    const look = (id, name, sub, colour) => html`<button class="look" type="button" data-act="wear" data-id="${id}" aria-pressed="${theme() === id}"><span class="look-silk">${silk(colour)}</span><span class="look-name"><b>${name}</b><small>${sub}</small></span></button>`;
    return page({
      step: 'look', t: first, title: u ? t('Two traditions, one plan') : first ? t('Your plan in its own colours') : t('Choose the colours for your plan'), sub: t('Every page and guest link wears it. You can change it later in Settings.'),
      body: html`<fieldset class="field"><legend>${t('Colours of the app')}</legend><div class="looks">${LOOKS.map(([id, name, sub]) => look(id, t(name), t(sub), id))}${own && look('tradition', t('Our tradition'), first.name, first)}</div></fieldset>
        ${first && one(first)}${u && one(u)}
        ${first && (u ? html`<button class="btn ghost" type="button" data-act="single">${t('Keep only {name}', { name: first.name })}</button>` : html`<button class="pick" type="button" data-act="add-second">${ui.picture('plus')}<span class="grow"><b>${t('Add the other family\'s tradition')}</b><span class="muted">${t('Only if the two families are different')}</span></span></button>`)}${first && html`<p class="muted small">${t('Customs differ from family to family. Please check with your elders.')}</p>`}${foot(t('Next'))}`,
    });
  },
  budget: async () => page({
    step: 'budget', t: await known(), title: t('How much do you plan to spend?'), sub: t('A rough number is fine. You choose who can see it.'), body: html`<div class="field"><label for="s-budget">${t('Budget in rupees')}</label><input ${told('budget')} value="${d.budget}" inputmode="decimal" maxlength="20" autocomplete="off"><span class="hint" data-hint aria-live="polite">${words(d.budget) || t('You can write 25 lakh or 25,00,000')}</span>${err('budget')}</div>
      <div class="chips" role="group" aria-label="${t('Quick amounts')}">${AMOUNTS.map((n) => html`<button class="btn small ghost" style="flex:1 1 auto;padding-inline:8px;max-width:120px" type="button" data-act="amount" data-id="${n}">${fmt.lakh(n)}</button>`)}</div>${foot(t('Next'), t('Not decided yet'))}`,
  }),
  async ceremonies() {
    let all, first;
    try { const two = await both(); first = two[0]; all = ceremonyChoices(...two); } catch { return page({ step: 'ceremonies', title: t('Which ceremonies?'), body: stuck(t('Please check your internet and try again.')) }); }
    const box = (c) => html`<label class="check"><input type="checkbox" name="ceremonies" value="${c.key}" ${isMain(c) ? 'checked disabled' : picked(c) ? 'checked' : ''}><span><b>${t(ceremonyName(c))}</b><span class="sub">${[ceremonyName(c) !== c.name && t(c.name), c.side !== 'both' && (c.side === 'bride' ? t("Bride's side") : t("Groom's side")), isMain(c) && t('Always in the plan')].filter(Boolean).join(', ')}</span></span></label>`;
    return page({
      step: 'ceremonies', t: first, title: t('Which ceremonies will you have?'), sub: t('Untick what you do not need. You can change this any time.'), body: html`${Object.entries(STAGES).map(([stage, name]) => {
        const here = all.filter((c) => c.stage === stage);
        return here.length > 0 && html`<fieldset class="field"><legend><h2>${name}</h2></legend><div class="checks">${here.map(box)}</div></fieldset>`;
      })}${foot(t('Make our plan'))}`,
    });
  },
  ready() {
    const w = S.wedding || {}, n = (k) => list(k).length, days = w.date ? fmt.daysTo(w.date) : null;
    const next = [['/my', 'my', t('See my list'), tn('{n} thing just for you', '{n} things just for you', n('todo') + list('task').filter((x) => x.data.assignee === S.user.id).length)], ['/family', 'family', t('Invite the family'), t('Send each person a link')], ['/settings?open=recovery', 'lock', t('Make a recovery code'), t('So you can never lose this plan')]].filter(([p]) => p !== '/my' || n('todo'));
    return html`<header class="hero">${silk()}<div class="hero-text"><p>${t('{bride} and {groom}', w)}</p><h1 tabindex="-1" style="${titleSize(t('Your plan is ready'))}">${t('Your plan is ready')}</h1>${w.date && html`<p>${fmt.date(w.date)}</p>`}</div></header>
      <main class="narrow" style="width:100%;margin-inline:auto"><div class="count" style="padding-inline:0;margin-top:0">${days > 0 && html`<div><b data-count="${days}">${days}</b>${tn('day to go', 'days to go', days)}</div>`}<div><b data-count="${n('ceremony')}">${n('ceremony')}</b>${t('ceremonies')}</div><div><b data-count="${n('task')}">${n('task')}</b>${t('tasks')}</div></div>
        <a class="btn" href="/" style="align-self:stretch">${t('Open our plan')}</a>
        <section><h2>${t('Good to do next')}</h2><div class="list">${next.map(([href, pic, title, sub]) => ui.row({ lead: ui.picture(pic), title, sub, href, right: icon('next', 20) }))}</div></section></main>`;
  },
};
const isMain = (c) => /^wedding(-2)?$/.test(c.key);
const picked = (c) => isMain(c) || (d.picks[c.key] ?? c.on);

// Sends the person to the question the server did not like. Returns false when it was something else.
function sendBack(e) {
  const [k, msg] = Object.entries(e.fields || {})[0] || [], step = FIELD_STEP[k];
  if (!step) return false;
  if (step !== now()) to(step);
  errs = { [k === 'name' ? 'me' : k]: msg };
  return true;
}
async function begin() {
  try { await api('POST', '/start', { name: d.me.trim(), contact: d.contact.trim(), device: thisDevice(), language: language() }); } catch (e) {
    if (e.status === 409) { go('/', { replace: true }); return; }   // already started, for example in another tab
    if (!sendBack(e)) throw e;
    return;
  }
  // The answers now belong to the new account.
  store.set('start:new', null); owner = S.user.id; set({});
  to('relation', { replace: true });
}
async function create() {
  const all = ceremonyChoices(...await both());
  try {
    const { id } = await api('POST', '/weddings', {
      bride: d.bride.trim(), groom: d.groom.trim(), side: d.side, relation: d.relation, date: d.date || null, city: d.city.trim() || null, state: d.state || null,
      traditionId: d.t1, secondTraditionId: d.t2, budget: rupees(d.budget) > 0 ? rupees(d.budget) : null, ceremonies: all.filter(picked).map((c) => c.key),
    });
    brief.set('madePlan', id);
    if (theme() !== 'peacock') await api('PATCH', `/weddings/${id}`, { theme: theme() }).catch(() => {});   // it can be chosen again in Settings
  } catch (e) { if (!sendBack(e)) throw e; return; }
  store.set(slot(), null); d = null;
  go('/start?step=ready', { replace: true });
}

export default {
  title: t('Start your plan'),
  async render() {
    answers(); chosenEarlier();
    drawnFor = S.wid ? 'more' : drawnFor;
    const want = now(), step = allowed(want);
    if (step !== want || !location.search.includes('step=')) history.replaceState(history.state, '', `/start?step=${step}`);
    return VIEWS[step]();
  },
  async after(root) {
    if (!d) return;
    const step = now();
    if (step === 'ready') return;
    const cloth = theme() === 'tradition' && await known();
    if (step === now() && location.pathname.startsWith('/start')) applyTheme(wears(cloth) || 'peacock');
    const form = root.querySelector('form'), hint = root.querySelector('[data-hint]');
    if (!form || form.dataset.ready) return;
    form.dataset.ready = '1';
    const first = form.querySelector('[aria-invalid]') || (matchMedia('(pointer:fine)').matches && ['you', 'contact', 'names'].includes(step) && form.querySelector('input'));
    if (first) first.focus({ preventScroll: false });
    // Save each answer as it is typed, so going back or closing the app loses nothing.
    form.addEventListener('input', ({ target: el }) => {
      if (!d) return;
      if (el.name === 'ceremonies') return set({ picks: { ...d.picks, [el.value]: el.checked } });
      if (!['me', 'contact', 'bride', 'groom', 'date', 'state', 'city', 'budget'].includes(el.name)) return;
      if (el.name === 'state' && el.value !== d.state) tab = null;
      set({ [el.name]: el.value });
      if (hint) hint.textContent = el.name === 'date' ? when(d.date) : words(d.budget) || t('You can write 25 lakh or 25,00,000');
      if (el.name === 'city') index().then((ix) => {   // a city we know fills in its state
        const hit = ix.cities.filter((c) => c.city.toLowerCase() === el.value.trim().toLowerCase());
        if (hit.length && !hit.some((c) => c.state === d?.state)) { form.elements.state.value = hit[0].state; set({ state: hit[0].state }); tab = null; repaint(root); }
      }).catch(() => {});
      repaint(root);
    });
  },
  actions: {
    back() { errs = {}; const s = now(); if (history.state?.fromStart) history.back(); else if (before[s] && (S.user ? s !== 'relation' : true)) to(before[s], { replace: true }); else go('/', { replace: !S.user }); },
    retry() {},
    logout: () => signOut(),
    relation(el) {
      const relation = el.dataset.id, first = (S.user?.name || '').split(' ')[0], more = {};
      if (relation === 'Bride' && !d.bride) more.bride = first;
      if (relation === 'Groom' && !d.groom) more.groom = first;
      if (!d.side && ['Bride', 'Groom'].includes(relation)) more.side = relation.toLowerCase();
      set({ relation, ...more }); to('side');
    },
    side(el) { set({ side: el.dataset.id }); to('names'); },
    tab(el) { tab = el.value; q = ''; },
    find(el) { q = el.value; },
    pick(el) {
      const id = el.dataset.id, second = now() === 'second';
      if (second ? id !== d.t2 : id !== d.t1) set(second ? { t2: id, picks: {} } : { t1: id, t2: d.t2 === id ? null : d.t2, picks: {} });
      q = ''; tab = null; to('look');
    },
    wear(el) { set({ theme: el.dataset.id }); if (!S.wid && el.dataset.id !== 'tradition') choose(el.dataset.id); },
    'add-second': () => to('second'),
    single() { set({ t2: null, picks: {} }); },
    amount(el) { const box = document.getElementById('s-budget'); errs = {}; box.value = Number(el.dataset.id).toLocaleString('en-IN'); set({ budget: box.value }); },
    skip() {
      const s = now(); q = '';
      if (s === 'second') return this.single(), to('look');
      if (s === 'date') set({ date: '' });
      if (s === 'place') set({ state: '', city: '' });
      if (s === 'budget') set({ budget: '' });
      if (s === 'tradition') set({ t1: null, t2: null, picks: {}, theme: d.theme === 'tradition' ? '' : d.theme });
      set({ seen: { ...d.seen, [s]: true } });
      to(following[s]);
    },
    async next() {
      const s = now(), bad = problems(s);
      errs = bad || {};
      if (bad) return;
      if (['tradition', 'second', 'relation', 'side'].includes(s)) return;   // Enter in the search box
      if (s === 'contact') return begin();
      if (s === 'ceremonies') return create();
      set({ seen: { ...d.seen, [s]: true } });
      to(following[s]);
    },
  },
};
