import { KINDS } from '../schema.js';
import { S, api, avatar, canEdit, canMoney, closeSheet, confirmSheet, fields, fmt, get, go, html, icon, list, me, refresh, saveMany, sheet, showErrors, silk, toast, ui, useWedding, parts, t, tn, word, label, language } from '../core.js';
import { attempt, confirmEmail, recovery, saveAccount, signOut } from './auth.js';
import { inState, statesOf } from '../theme.js';

const SIDES_SHORT = { both: t('Both'), bride: t('Bride’s side'), groom: t('Groom’s side') };
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry', 'Outside India'];
const LISTS = { ceremony: t('Ceremonies'), task: t('Wedding list'), todo: t('My list'), slot: t('Timings'), dish: t('Food'), guest: t('Guests'), vendor: t('Vendors'), booking: t('Purohit and officiants'), outfit: t('Clothes'), item: t('Shopping'), jewel: t('Jewellery'), payment: t('Payments'), expense: t('Other costs'), gift: t('Gifts'), note: t('Notes') };
const RELATIONS = [word('Bride'), word('Groom'), word('Mother'), word('Father'), word('Brother'), word('Sister'), word('Friend'), word('Relative'), word('Planner'), word('Other')];

let traditions = null;
async function loadTraditions() {
  if (traditions) return traditions;
  const r = await fetch('/data/index.json');
  if (!r.ok) throw new Error('index.json');
  return traditions = (await r.json()).traditions;
}
const traditionName = (id) => id ? traditions?.find((x) => x.id === id)?.name || (id === S.wedding.traditionId && S.theme?.name) || t('Chosen') : null;
const plan = () => `/weddings/${S.wid}`;

// ---------- wedding details ----------
function details() {
  const w = S.wedding, states = [...new Set([...STATES, w.state].filter(Boolean))];
  const s = sheet({
    title: t('Wedding details'), page: true,
    foot: html`<button class="btn" type="submit" form="w-form">${t('Save')}</button>`,
    body: html`<form data-submit="saveDetails" id="w-form" class="form-body" novalidate><section class="form-group"><h3>${t('The couple')}</h3>${ui.field({ name: 'bride', label: t("Bride's name"), value: w.bride, max: 80 })}${ui.field({ name: 'groom', label: t("Groom's name"), value: w.groom, max: 80 })}</section>
      <section class="form-group"><h3>${t('Day and place')}</h3>${ui.field({ type: 'date', name: 'date', label: t('Wedding date'), value: w.date, optional: true, hint: t('Leave it empty if you do not know yet.') })}
      ${ui.field({ type: 'pick', name: 'state', label: t('State'), value: w.state, optional: true, blank: t('Not set'), options: states.map((x) => [x, t(x)]) })}${ui.field({ name: 'city', label: t('City or town'), value: w.city, max: 100, optional: true })}</section>
      <section class="form-group"><h3>${t('Planning')}</h3>${ui.field({ type: 'choice', name: 'side', label: t('Who is planning'), value: w.side || 'both', options: Object.entries(SIDES_SHORT) })}
      ${canMoney() && ui.field({ type: 'money', name: 'budget', label: t('Total budget'), value: w.budget, optional: true })}</section></form>`,
  });
  fields.wire(s.root);
}
async function moveDates(date, was) {
  await moveOthers(date);
  (await import('./ceremonies.js')).checkOldDays(was, date);
}
async function moveOthers(date) {
  const { rescheduleAll } = await import('../plan.js');
  // The main ceremony is the wedding day, so it always follows.
  const main = list('ceremony').find((c) => c.key === 'wedding');
  if (main && main.date !== date && !(await saveMany([{ id: main.id, data: { date } }]))) return;
  const edits = rescheduleAll(Object.keys(KINDS).flatMap(list), date, fmt.today()).filter((e) => get(e.id));
  if (!edits.length) return;
  if (await confirmSheet({ title: t('Move the other dates too?'), body: tn('The wedding is now on {date}. We can move {n} ceremony or task date to match. Dates you chose yourself may move too.', 'The wedding is now on {date}. We can move {n} ceremony and task dates to match. Dates you chose yourself may move too.', edits.length, { date: fmt.date(date) }), yes: t('Move dates'), no: t('Keep dates') }) && await saveMany(edits)) toast(t('The dates were moved'));
}

// ---------- tradition ----------
async function pickTradition(key) {
  const second = key === 'secondTraditionId', now = S.wedding[key];
  try { await loadTraditions(); } catch { return toast(t('We could not open the list. Please check your internet and try again.')); }
  const home = traditions.find((x) => x.id === now)?.states[0] || S.wedding.state, states = statesOf(traditions);
  const cards = (state) => html`<button class="look" type="button" data-pick="" aria-pressed="${!now}"><span class="look-silk">${silk('peacock')}</span><span class="look-name"><b>${second ? t('No second tradition') : t('No tradition')}</b><small>${second ? t('Use one tradition only') : t('You name every ceremony yourself')}</small></span></button>${traditions.filter((x) => (!state || inState(x, state)) && (x.id === now || x.id !== S.wedding[second ? 'traditionId' : 'secondTraditionId']))
    .map((x) => html`<button class="look" type="button" data-pick="${x.id}" aria-pressed="${x.id === now}"><span class="look-silk">${silk(x.colours || x)}</span><span class="look-name"><b>${x.name}</b><small>${x.states.slice(0, 3).map((v) => t(v)).join(', ')}</small></span></button>`)}`;
  const start = states.includes(home) ? home : '';
  sheet({
    title: second ? t('Second tradition') : t('Our tradition'),
    body: html`<p>${second ? t('For families who join two traditions.') : t('It brings its ceremonies, guide and questions for the elders.')} ${t('Your ceremonies and tasks stay as they are.')}</p>
      <div class="field"><label for="t-state">${t('State')}</label><select id="t-state"><option value="">${t('All states')}</option>${states.map((s) => html`<option value="${s}" ${s === start && 'selected'}>${t(s)}</option>`)}</select></div><div class="looks" data-cards>${cards(start)}</div>`,
    onReady(root, close) {
      const box = root.querySelector('[data-cards]');
      root.querySelector('#t-state').addEventListener('change', (e) => { box.innerHTML = cards(e.target.value); });
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-pick]');
        if (!b || box.busy) return;
        if (b.dataset.pick === (now || '')) return close();
        box.busy = true; b.setAttribute('aria-busy', 'true');
        try { await api('PATCH', plan(), { [key]: b.dataset.pick || null }); close(); toast(t('Saved')); } catch (err) { box.busy = false; b.removeAttribute('aria-busy'); toast(err.message); }
      });
    },
  });
}

// ---------- a copy of everything ----------
const nameOf = (i) => i?.data.name || i?.data.title;
const plainName = () => `${S.wedding.bride} ${S.wedding.groom}`.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'wedding';
const fieldsOf = (kind) => Object.entries(KINDS[kind].f).filter(([, f]) => f.form !== false && !(f.money && !canMoney()));
function csv(kind) {
  const said = (v, f) => v === null || v === undefined ? '' : f.t === 'bool' ? (v ? t('yes') : t('no')) : f.t === 'enum' ? (language() === 'en' ? v : label(v)) : f.t === 'many' ? [v].flat().map((x) => t(x)).join(', ') : f.t === 'ref' || f.t === 'refs' ? [v].flat().map((id) => nameOf(get(id))).filter(Boolean).join(', ') : String(v);
  // A leading = + - or @ would run as a formula in a spreadsheet. Phone numbers are safe.
  const cell = (s) => { if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s()-]+$/.test(s))) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const fs = fieldsOf(kind);
  return '\ufeff' + [fs.map(([, f]) => cell(t(f.l))), ...list(kind).map((i) => fs.map(([k, f]) => cell(said(i.data[k], f))))].map((r) => r.join(',')).join('\r\n') + '\r\n';
}
// Everything the app keeps about this person, as the server sees it.
export async function downloadAll() { await saveFile('big-fat-wedding-my-details.json', JSON.stringify(await api('GET', '/export'), null, 2), 'application/json'); }
async function saveFile(name, text, type) {
  const native = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins;
  if (native) {
    try {
      const { uri } = await native.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await native.Share.share({ title: name, files: [uri] });
    } catch (e) { if (!/cancel/i.test(e.message)) toast(t('We could not save the file. Please try again.')); }
    return;
  }
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; (document.querySelector('dialog.sheet[open]') || document.body).append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(t('Saved to your downloads'));
}

const goRow = (title, sub, act, id, pic) => ui.row({ lead: pic && ui.picture(pic), title, sub, act, id, right: icon('next', 20) });
const linkRow = (title, sub, href, pic) => ui.row({ lead: pic && ui.picture(pic), title, sub, href, right: icon('next', 20) });
const ROLE = { owner: t('Admin of this plan'), editor: t('Planner'), helper: t('Helper'), viewer: t('Can look') };
const switchRow = (title, sub, change, on) => html`<label class="row" style="cursor:pointer"><span class="row-main"><span class="row-title">${title}</span><span class="row-sub">${sub}</span></span><input class="switch" type="checkbox" role="switch" data-change="${change}" ${on && 'checked'}></label>`;

// ---------- about me ----------
function aboutMe() {
  const m = me();
  sheet({
    title: t('About you'),
    body: html`<form novalidate><div class="field"><label for="a-name">${t('Your name')}</label><input id="a-name" name="name" type="text" autocomplete="name" maxlength="80" value="${S.user.name}" aria-describedby="a-name-e"><span class="hint">${t('Your family sees this name.')}</span><span class="err" id="a-name-e"></span></div>
      <div class="field"><label for="a-phone">${t('Phone number')}</label><input id="a-phone" name="phone" type="tel" autocomplete="tel" maxlength="30" value="${S.user.phone}" aria-describedby="a-phone-e"><span class="hint">${t('Only you see it. You can leave it empty.')}</span><span class="err" id="a-phone-e"></span></div>
      ${m && html`<div class="field"><label for="a-rel">${t('In this wedding you are')}</label><select id="a-rel" name="relation">${!m.relation && html`<option value="">${t('Choose')}</option>`}${RELATIONS.map((r) => html`<option value="${r}" ${r === m.relation && 'selected'}>${t(r)}</option>`)}</select></div>
      <fieldset class="field"><legend>${t('Your side')}</legend><div class="seg">${Object.entries(SIDES_SHORT).map(([v, l]) => html`<label><input type="radio" name="side" value="${v}" ${v === (m.side || 'both') && 'checked'}><span>${l}</span></label>`)}</div></fieldset>`}
      <div class="field"><button class="btn wide" type="submit">${t('Save')}</button></div></form>`,
    onReady(root, close) {
      const form = root.querySelector('form');
      form.addEventListener('submit', (e) => { e.preventDefault(); attempt(form, async () => {
        const d = Object.fromEntries(new FormData(form)), mine = {};
        if (!d.name.trim()) return showErrors(form, { name: t('Please enter your name') });
        await saveAccount({ name: d.name, phone: d.phone.trim() });
        if (m && d.relation && d.relation !== m.relation) mine.relation = d.relation;
        if (m && d.side !== m.side) mine.side = d.side;
        if (Object.keys(mine).length) await api('PATCH', `${plan()}/members/${S.user.id}`, mine);
        close(); toast(t('Saved'));
      }); });
    },
  });
}

function safety() {
  const mail = S.features.mail, ready = [mail && S.user.emailOk, S.user.recovery].filter(Boolean).length;
  return html`<section><div class="h2row"><h2>${t('Keep your plan safe')}</h2>${ui.chip(ready ? t('Safe') : t('To do'), ready ? 'leaf' : 'sand')}</div>${!ready && html`<p class="muted">${t('If you lose this phone, you need one of these to come back.')}</p>`}<div class="list">
    ${mail && ui.row({ lead: ui.picture('send'), title: S.user.emailOk ? t('Email confirmed') : S.user.email ? t('Confirm your email') : t('Add your email'), sub: S.user.email || t('Get a code on any phone'), act: 'email', right: icon(S.user.emailOk ? 'check' : 'next', 20) })}
    ${ui.row({ lead: ui.picture('paper'), title: S.user.recovery ? t('Recovery code is ready') : t('Make a recovery code'), sub: S.user.recovery ? t('Tap to make a new one') : t('Write it on paper and keep it at home'), act: 'recovery', right: icon(S.user.recovery ? 'check' : 'next', 20) })}
    ${linkRow(t('My phones'), t('See where your plan is open'), '/devices', 'devices')}${linkRow(t('Move to a new phone'), t('Take everything with you'), '/move', 'move')}</div></section>`;
}

let opened = null;
export default {
  title: t('Settings'),
  render() {
    const w = S.wedding, owner = S.role === 'owner', edit = canEdit(), others = S.weddings.filter((x) => x.id !== S.wid), m = me();
    const couple = t('{bride} and {groom}', w), place = [w.city, t(w.state)].filter(Boolean).join(', ');
    return html`${ui.head({ title: t('Settings'), back: '/more' })}<main>
      <button class="pick" type="button" data-act="aboutMe">${avatar(m || S.user.name, 48)}<span class="grow"><b>${S.user.name}</b><span class="muted">${[t(m?.relation), ROLE[S.role]].filter(Boolean).join(', ')}</span></span><span class="t-accent">${t('Change')}</span></button>
      <div class="cols"><div>
      ${safety()}
      <section><h2>${t('The wedding')}</h2><div class="list">${edit ? html`${goRow(t('Wedding details'), [couple, w.date ? fmt.date(w.date) : t('Date not fixed'), place].filter(Boolean).join(', '), 'details', null, 'ceremonies')}
        ${goRow(t('Tradition'), traditionName(w.traditionId) || t('None chosen'), 'tradition', 'traditionId', 'explore')}${goRow(t('Second tradition'), traditionName(w.secondTraditionId) || t('None. For two different families'), 'tradition', 'secondTraditionId', 'explore')}`
      : ui.row({ lead: ui.picture('ceremonies'), title: couple, sub: [w.date ? fmt.date(w.date) : t('Date not fixed'), place].filter(Boolean).join(', ') })}
        ${linkRow(t('Family'), t('Who is in the plan and what they can do'), '/family', 'family')}${linkRow(t('Reminders'), t('Choose what we tell you, and when'), '/notifications', 'notifications')}</div></section></div>
      <div>
      <section><div class="h2row"><h2>${t('Themes')}</h2><a href="/themes">${t('More colours')}</a></div>${ui.looks()}</section>
      ${ui.languages() && html`<section><h2>${t('Language')}</h2><p class="muted">${t('For you only. Everyone in the plan can use their own language.')}</p>${ui.languages()}</section>`}
      <section><h2>${t('Light or dark, on this phone')}</h2>${ui.modes()}</section>
      <section><h2>${t('Your privacy')}</h2><div class="list">${S.features.ai && owner && switchRow(t('Ask AI for this wedding'), w.ai === false ? t('Off for everyone') : t('Everyone in the plan can ask. Parts of the plan go to Anthropic to answer'), 'ai', w.ai !== false)}
        ${goRow(t('Download my details'), t('Everything we keep about you, in one file'), 'downloadAll', null, 'paper')}${list('ceremony').length > 0 && goRow(t('Lists for Excel'), t('Save guests, tasks and more, to print or share'), 'copies', null, 'checklist')}${linkRow(t('Privacy'), t('What we keep and who sees it'), '/privacy', 'lock')}</div></section>
      <section><h2>${t('Your plans')}</h2><div class="list">${others.map((x) => goRow(x.title, t('Open this plan'), 'openPlan', x.id, 'home'))}${linkRow(t('Start another plan'), t('For another wedding in the family'), '/start', 'cards')}</div></section>
      <section><h2>${t('Help')}</h2><div class="list">${linkRow(t('Help'), t('Short answers, and how to reach us'), '/help', 'help')}${linkRow(t('Terms of use'), null, '/terms', 'paper')}</div></section>
      <section><h2>${t('Leave')}</h2><div class="list">${ui.row({ title: t('Sign out of this phone'), sub: t('Your plan stays safe'), act: 'signOut', right: icon('logout', 20) })}${owner ? goRow(t('Delete this wedding plan'), t('It goes away for everyone'), 'deletePlan') : goRow(t('Leave this plan'), t('You will not see it any more'), 'leave')}${linkRow(t('Delete my account'), t('Removes you and the plans you are admin of'), '/delete-account')}</div></section></div></div></main>`;
  },
  after(root, params) {
    if (!traditions && (S.wedding.traditionId || S.wedding.secondTraditionId)) loadTraditions().then(refresh).catch(() => {});
    // /settings?open=email or ?open=recovery goes straight to it, for links from Home and Reminders.
    const open = params.q?.open;
    if (open && opened !== params) { opened = params; history.replaceState(history.state, '', '/settings'); if (open === 'email' && S.features.mail) confirmEmail(); if (open === 'recovery') recovery().catch((e) => toast(e.message)); }
  },
  actions: {
    details, aboutMe, downloadAll, signOut: () => signOut(), email: confirmEmail, recovery: () => recovery(),
    async ai(el) { const on = el.checked; try { await api('PATCH', plan(), { ai: on }); toast(on ? t('Ask AI is on') : t('Ask AI is off for everyone')); } catch (e) { el.checked = !on; throw e; } },
    tradition: (el) => pickTradition(el.dataset.id),
    async saveDetails(form) {
      const d = Object.fromEntries(new FormData(form)), was = S.wedding.date || '';
      if ('budget' in d) d.budget = d.budget.replace(/[₹,\s]/g, '');
      const errors = {};
      if (!d.bride.trim()) errors.bride = t('Please enter the bride\'s name');
      if (!d.groom.trim()) errors.groom = t('Please enter the groom\'s name');
      if (d.budget && !/^\d{1,10}$/.test(d.budget)) errors.budget = t('Please enter numbers only');
      if (form.elements.date.validity.badInput) errors.date = t('Please enter the full date');
      if (Object.keys(errors).length) return showErrors(form, errors);
      // Only what changed, so two people can edit different parts at once.
      const edit = Object.entries(d).map(([k, v]) => [k, v.trim() === '' ? null : k === 'budget' ? Number(v) : v.trim()]).filter(([k, v]) => v !== (S.wedding[k] ?? null));
      if (edit.length) await api('PATCH', plan(), Object.fromEntries(edit));
      const mine = S.weddings.find((x) => x.id === S.wid);
      if (mine) mine.title = `${d.bride.trim()} & ${d.groom.trim()}`;
      closeSheet(); toast(t('Saved'));
      if (d.date && d.date !== was) await moveDates(d.date, was);
    },
    copies() {
      sheet({
        title: t('Lists for Excel'),
        body: html`<p class="muted">${t('Each list opens in Excel or Google Sheets. Keep the file safe, as it can hold names and phone numbers.')}</p><div class="list">${Object.keys(LISTS).filter((k) => list(k).length && !(KINDS[k].money && !canMoney())).map((k) => ui.row({ title: LISTS[k], sub: fmt.plural(list(k).length, 'line'), act: 'saveList', id: k, right: icon('download', 20) }))}</div>`,
      });
    },
    saveList: (el) => saveFile(`${plainName()}-${LISTS[el.dataset.id].toLowerCase().replace(/\s/g, '-')}.csv`, csv(el.dataset.id), 'text/csv;charset=utf-8'),
    openPlan(el) { useWedding(el.dataset.id); go('/'); },
    async leave() {
      if (!(await confirmSheet({ title: t('Leave this plan?'), body: t('You will not see it any more. What you added will stay for the family. To come back, you need a new invitation link.'), yes: t('Leave') }))) return;
      await api('DELETE', `${plan()}/members/${S.user.id}`);
      go('/', { replace: true }); toast(t('You left the plan'));
    },
    deletePlan() {
      const n = S.members.length - 1;
      sheet({
        title: t('Delete this wedding plan?'),
        body: html`<p class="notice bad">${n > 0 ? tn('Ceremonies, guests, replies, photos and money records will be deleted for you and {n} other person. Links you sent to guests will stop working. You cannot undo this.', 'Ceremonies, guests, replies, photos and money records will be deleted for you and {n} other people. Links you sent to guests will stop working. You cannot undo this.', n) : t('Ceremonies, guests, replies, photos and money records will be deleted. Links you sent to guests will stop working. You cannot undo this.')}</p>
          <button class="btn ghost wide" type="button" data-act="downloadAll">${icon('download', 20)}${t('Save a copy first')}</button>
          <form data-submit="deleteForGood"><label class="check"><input type="checkbox" name="sure" required><span>${t('Yes, delete the plan for {bride} & {groom}', S.wedding)}</span></label><button class="btn danger wide" type="submit">${t('Delete for ever')}</button></form>`,
      });
    },
    async deleteForGood(form) {
      if (!form.elements.sure.checked) return;
      await api('DELETE', plan());
      closeSheet(); go('/', { replace: true }); toast(t('The wedding plan was deleted'));
    },
  },
};
