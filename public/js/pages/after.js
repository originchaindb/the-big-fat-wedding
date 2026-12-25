// After the wedding: registering the marriage, giving things back, last payments, thank-yous, photos. Changing a name is a choice, shown last.
import { COSTS, S, add, canEdit, canMoney, celebrate, fmt, get, hrefOf, html, icon, list, paidFor, photosOf, photoImg, save, spot, swatch, toast, ui } from '../core.js';
import { label, parts, t, tn, word } from '../i18n.js';
import { plusDays, taskActions, taskRow } from './tasks.js';
import { mainCeremony } from './ceremonies.js';

// From official pages, read in December 2026. days: only where a rule was found that is already in force.
const STATES = {
  Kerala: { days: 45, text: [t('Register at the local body where the wedding took place. This is for every religion.'), t('Two witnesses.'), t('After one year you need permission from the district registrar general.')] },
  Maharashtra: { days: 90, text: [t('For Hindu, Muslim, Sikh, Jain and Buddhist weddings, under the 1998 Act.'), t('The couple go in person with three witnesses.'), t('In Mumbai, a nikahnama in Urdu needs a translation.')] },
  'Tamil Nadu': { days: 90, text: [t('For every religion. You get 60 more days with an extra fee.'), t('Both of you, the person who conducted the wedding and the witnesses sign. Ask if it is two or three witnesses.'), t('Sub-registrars were told in June 2026 that they cannot demand your parents’ presence or consent letters.')] },
  Rajasthan: { days: 30, text: [t('Give the marriage form (memorandum) to the registrar, under the 2009 Act.'), t('Late papers have a penalty.')] },
  Uttarakhand: { days: 60, text: [t('Apply online at ucc.uk.gov.in, for every religion. Scheduled Tribes are exempt.'), t('Keep ready photos, age proof, home proof and a paper from the person who conducted the wedding.'), t('If you are late, the sub-registrar can still give you time with an explanation. The rules were changed in 2026, so check the website.')] },
  Delhi: { days: 60, text: [t('For every religion, at the SDM office where one of you lives or where the wedding took place.'), t('The officer can allow up to 60 more days for an extra fee.')] },
  Meghalaya: { days: 60, text: [t('Give the marriage form (memorandum) to the Registrar of Marriage, under the 2015 rules.'), t('Later than that there is a fine.')] },
  Gujarat: { text: [t('A new code asks for registration within 60 days of the wedding. We could not confirm that it has started.'), t('Ask which rule applies on your wedding date. Scheduled Tribes are exempt.')] },
  Assam: { text: [t('A new code passed in 2026 asks for registration within 60 days. We could not confirm that it has started.'), t('A qazi’s record alone is not a government registration. Scheduled Tribes are exempt from the new code.')] },
  'Madhya Pradesh': { text: [t('A new code makes registration compulsory once the state gives a start date. We could not confirm the date or the time limit.')] },
  Karnataka: { text: [t('Hindu marriages can be registered online on Kaveri 2.0 with Aadhaar.'), t('A marriage under the Special Marriage Act needs a visit.'), t('We could not confirm a time limit, so ask the sub-registrar.')] },
  Goa: { text: [t('In Goa the civil registration date is the legal date of the marriage, not the day of the ceremony.'), t('It takes two visits with a wait of 15 days between them, and papers showing six months’ residence.'), t('If you live elsewhere, it may be simpler to register in your home state.')] },
  'Uttar Pradesh': { text: [t('Expect identity checks, and a statement from the person who conducted the wedding.'), t('Register where one of you or your parents live. The rules were made stricter in 2025, so ask first.')] },
  'West Bengal': { text: [t('Hindu marriages: the form in three copies with seven photos of you together, then a wait of 7 days before signing.'), t('Three witnesses sign with you. We found no time limit.')] },
  'Andhra Pradesh': { text: [t('A 2002 Act makes registration compulsory. We could not confirm the time limit, fee or witnesses.')] },
  Telangana: { text: [t('Three witnesses. We found no time limit for Hindu marriages, so ask the sub-registrar.')] },
  Haryana: { text: [t('A 2008 Act makes registration compulsory. We could not confirm the time limit.')] },
  'Jammu and Kashmir': { text: [t('A 1981 Act asks for a nikah to be registered within 30 days. Ask if this is still how it is done.')] },
};
const SIKH = { Punjab: t('Anand Karaj in Punjab: register within 3 months under the 2016 rules.'), Haryana: t('Anand Karaj in Haryana: register within 30 days under the 2014 rules.'), 'Tamil Nadu': t('Anand Karaj in Tamil Nadu: the January 2026 rules give 30 days.'), Puducherry: t('Anand Karaj in Puducherry: the December 2025 rules give 30 days.') };
const ALL = [word('Andaman and Nicobar Islands'), word('Andhra Pradesh'), word('Arunachal Pradesh'), word('Assam'), word('Bihar'), word('Chandigarh'), word('Chhattisgarh'), word('Dadra and Nagar Haveli and Daman and Diu'), word('Delhi'), word('Goa'), word('Gujarat'), word('Haryana'), word('Himachal Pradesh'), word('Jammu and Kashmir'), word('Jharkhand'), word('Karnataka'), word('Kerala'), word('Ladakh'), word('Lakshadweep'), word('Madhya Pradesh'), word('Maharashtra'), word('Manipur'), word('Meghalaya'), word('Mizoram'), word('Nagaland'), word('Odisha'), word('Puducherry'), word('Punjab'), word('Rajasthan'), word('Sikkim'), word('Tamil Nadu'), word('Telangana'), word('Tripura'), word('Uttar Pradesh'), word('Uttarakhand'), word('West Bengal')];
const PAPERS = [t('The signed application form'), t('Age proof for both: birth certificate, school certificate or passport'), t('Address proof for both'), t('Passport photos of both, and a wedding photo'), t('The wedding card'), t('A paper from the priest or the hall, if they ask'), t('The witnesses, with their identity cards')];
const NAMES = [word('Get the marriage certificate first'), word('Change the name on Aadhaar'), word('Then change it on PAN'), word('Then the passport. Travel on the old one first if tickets are booked'), word('Then the bank, the driving licence and the voter card')];
const REGISTER = word('Register our marriage'), isRegister = (it) => [REGISTER, 'Register the marriage and collect the certificate', "Registered? Check that the priest's certificate reached the Registrar, and get a certified copy", 'Get certified copies of the certificate'].some((x) => it.title === x || it.title === t(x));   // the one from the starting plan, or the one made here, maybe in another language

const wed = () => S.wedding?.date || mainCeremony()?.date || null;
let state = null, open = { papers: false, names: false };   // the state chosen on this visit

function registration(date) {
  const st = state ?? S.wedding?.state ?? '', r = STATES[st], by = r?.days && date ? plusDays(r.days, date) : null, left = by ? fmt.daysTo(by) : null, task = list('task').find(isRegister);
  const sikh = /sikh/i.test(S.theme?.faith || '') && SIKH[st];
  return html`<section><h2>${t('1. Register the marriage')}</h2><p>${t('The marriage certificate is what banks, passport offices and visas ask for. The ceremony alone does not give you one.')}</p>
    <div class="field" style="margin-top:16px"><label for="after-state">${t('State where you will register')}</label><select id="after-state" data-change="state"><option value="">${t('Choose a state')}</option>${ALL.map((s) => html`<option value="${s}" ${s === st && 'selected'}>${t(s)}</option>`)}</select><span class="hint">${t('Usually where the wedding took place, or where one of you lives.')}</span></div>
    ${st && html`<div class="panel" style="margin-top:16px">${r?.days ? html`<div><b class="num" style="font-size:var(--f28)">${by ? fmt.date(by) : t('{days} days', { days: r.days })}</b><p class="muted">${by ? [t('{days} days from the wedding.', { days: r.days }), left > 0 ? tn('{n} day left.', '{n} days left.', left) : left === 0 ? t('That is today.') : t('That day has passed. You can usually still register, with a fee or an explanation.')].join(' ') : t('from the day of the wedding')}</p></div>` : html`<b>${t('Ask about the time limit in {state}', { state: t(st) })}</b>`}
      ${r ? html`<ul style="padding-left:20px;display:grid;gap:8px">${r.text.map((x) => html`<li>${x}</li>`)}${sikh && html`<li>${sikh}</li>`}</ul>` : html`<p>${t('We could not confirm the rules here. Ask the marriage registrar or sub-registrar for your area: how many days you have, how many witnesses, and the fee.')}</p>${sikh && html`<p>${sikh}</p>`}`}
      <p class="small"><b>${t('Check with your registrar.')}</b> ${t('This is general information from December 2026, not legal advice. Rules and fees change.')}</p></div>`}
    <details ${open.papers && 'open'} data-fold="papers" class="more" style="margin-top:16px"><summary><span>${t('Papers to keep ready')}<small>${t('Your office may ask for more, or less')}</small></span></summary><ul style="padding-left:20px;display:grid;gap:8px;margin:8px 0 16px">${PAPERS.map((x) => html`<li>${x}</li>`)}</ul></details>
    ${task ? html`<ul class="list">${taskRow(task, t('Wedding list'))}</ul>` : canEdit() && html`<button class="btn wide" type="button" data-act="register" data-by="${by || ''}">${t('Put it on the wedding list')}</button>`}<p class="center"><a class="head-act" href="/explore/papers">${t('Read more about marriage papers')}</a></p></section>`;
}
// Rented pieces still with us, and clothes whose name or notes say they were rented.
const rented = (o) => /\b(rent(ed|al)?|hired?|on hire|borrow(ed)?)\b/i.test(`${o.name} ${o.notes || ''}`);
const GIVEN = /\bgiven back\b/i;
function returns() {
  const jewels = list('jewel').filter((j) => j.rented && j.status !== 'to buy' && j.status !== 'ordered'), clothes = [...list('outfit'), ...list('item')].filter((o) => rented(o) && o.status !== 'to buy');
  const all = [...jewels.map((j) => ({ i: j, done: j.status === 'returned', sub: [j.jeweller && t('to {jeweller}', { jeweller: j.jeweller }), j.keeper && t('with {keeper} now', { keeper: j.keeper })] })), ...clothes.map((o) => ({ i: o, done: GIVEN.test(o.notes || ''), sub: [o.shop && t('to {shop}', { shop: o.shop }), o.forWhom] }))], left = all.filter((x) => !x.done).length;
  return html`<section><div class="h2row"><h2>${t('2. Give back what was rented')}</h2>${all.length > 0 && html`<span>${left ? t('{left} left', { left }) : t('All given back')}</span>`}</div>
    ${all.length ? html`<ul class="list">${all.map(({ i, done, sub }) => html`<li class="flex"><button class="tick-btn" style="margin-left:-11px" type="button" data-act="back" data-id="${i.id}" aria-pressed="${done}" aria-label="${t('Given back')}: ${i.name}"><span class="tick ${done ? 'on' : ''}">${icon('check', 16)}</span></button>${ui.row({ title: i.name, sub: sub.filter(Boolean).join(', '), lead: i.kind === 'jewel' ? spot('jewellery') : photosOf(i.id).length ? photoImg(photosOf(i.id)[0], { cls: "swatch" }) : swatch(i), href: hrefOf(i), done })}</li>`)}</ul>`
      : html`<p class="muted">${t('Nothing here is marked as rented. When you mark a piece as rented on its page, or write “rented” in the notes of an outfit, it shows here.')}</p>`}</section>`;
}
function payments() {
  const due = COSTS.flatMap((k) => list(k)).filter((i) => !((i.kind === 'vendor' || i.kind === 'booking') && (i.status || 'looking') === 'looking')).map((i) => ({ i, ...paidFor(i) })).filter((x) => x.due > 0).sort((a, b) => (a.next?.date || '9').localeCompare(b.next?.date || '9')), total = due.reduce((n, x) => n + x.due, 0);
  return html`<section><div class="h2row"><h2>${t('3. Finish the payments')}</h2>${due.length > 0 && html`<a href="/payments">${t('See all')}</a>`}</div>
    ${due.length ? html`<p>${tn('{amount} left, to {n} place.', '{amount} left, to {n} places.', due.length, { amount: fmt.inr(total) })}</p><ul class="list">${due.slice(0, 6).map((x) => html`<li>${ui.row({ title: x.i.name, sub: x.next?.date ? t('Pay by {date}', { date: fmt.date(x.next.date) }) : t('No date yet'), right: html`<b>${fmt.inr(x.due)}</b>`, lead: spot('payments'), href: hrefOf(x.i) })}</li>`)}</ul>` : html`<p class="flex t-leaf" style="gap:8px">${icon('check', 20)}${t('Nothing is left to pay in your plan.')}</p>`}</section>`;
}
function thanks(no) {
  const all = list('gift'), left = all.filter((g) => !g.thanked);
  return html`<section><div class="h2row"><h2>${t('{no}. Say thank you', { no })}</h2>${all.length > 0 && html`<a href="/gifts">${t('See all')}</a>`}</div>
    ${left.length ? html`<p>${tn('{n} person or family is waiting for a thank-you.', '{n} people and families are waiting for a thank-you.', left.length)}</p><ul class="list">${left.slice(0, 5).map((g) => html`<li>${ui.row({ title: g.from, sub: g.what || label(g.how || 'gift'), lead: spot('gifts'), href: `/gifts/${g.id}`, right: icon('next', 20) })}</li>`)}</ul>`
      : all.length ? html`<p class="flex t-leaf" style="gap:8px">${icon('check', 20)}${t('Everyone has been thanked.')}</p>` : html`<p class="muted">${t('Write down the gifts you received, and tick each one when you have thanked them.')}</p>`}
    <div class="actions">${!all.length && html`<a class="btn small ghost" href="/gifts">${t('Write down the gifts')}</a>`}<a class="btn small ghost" href="/cards">${t('Make a thank-you card')}</a></div></section>`;
}
function photos(no) {
  const g = S.guestPhotos;
  return html`<section><h2>${t('{no}. Bring the photos together', { no })}</h2><ul class="list"><li>${ui.row({ title: t('Photos from guests'), sub: g?.waiting ? tn('{n} photo waiting for you to look at', '{n} photos waiting for you to look at', g.waiting) : g?.total ? tn('{n} photo', '{n} photos', g.total) : canEdit() ? t('Send guests a link. They add their photos without an account.') : t('What the guests have shared'), lead: spot('guest-photos'), href: '/guest-photos', right: icon('next', 20) })}</li>
    <li>${ui.row({ title: t('Our album'), sub: t('Every photo in your plan'), lead: spot('photos'), href: '/photos', right: icon('next', 20) })}</li></ul></section>`;
}
function names(no) {
  const have = list('todo').some((it) => it.title === NAMES[1] || it.title === t(NAMES[1]));
  return html`<section><h2>${t('{no}. Names, only if you want', { no })}</h2><p>${t('You can both keep your names. A marriage does not change them, and no one has to. If one of you chooses to change, this order saves trips.')}</p>
    <details ${open.names && 'open'} data-fold="names" class="more"><summary><span>${t('See the steps')}<small>${t('For either of you')}</small></span></summary><ol style="padding-left:22px;display:grid;gap:8px;margin:8px 0">${NAMES.map((x) => html`<li>${t(x)}</li>`)}</ol><p class="small muted">${t('Some offices also ask for an affidavit, a newspaper notice or a gazette notice. Ask each office before you go.')}</p>
      ${have ? html`<p class="flex t-leaf" style="gap:8px">${icon('check', 20)}<span>${parts('These are in {link}', { link: html`<a href="/my">${t('your own list')}</a>` })}</span></p>` : html`<button class="btn small ghost" type="button" data-act="names">${t('Put these on my own list')}</button><p class="small muted">${t('Only you will see them.')}</p>`}</details></section>`;
}
const late = () => { const d = wed(); return list('task').filter((it) => !it.done && (it.area === 'after' || (get(it.ceremony)?.stage === 'post-wedding')) && !isRegister(it) && d).slice(0, 8); };

export default {
  title: t('After the wedding'),
  render() {
    const date = wed(), n = date ? fmt.daysTo(date) : null, over = n !== null && n < 0, more = over ? late() : [];
    let no = 1; const next = () => ++no;
    if (canEdit()) next(); if (canEdit() && canMoney()) next();
    return html`${ui.head({ title: t('After the wedding'), sub: over ? t('Married on {date}', { date: fmt.date(date) }) : date ? t('The wedding is on {date}', { date: fmt.date(date) }) : '', back: '/' })}<main><div class="cols"><div>
      ${!over && html`<p class="notice">${n === 0 ? t('Today is the day. Leave all this for later.') : t('Most of this is for after the wedding. It helps to get the papers ready before.')}</p>`}
      ${registration(date)}${canEdit() && returns()}${canEdit() && canMoney() && payments()}</div><div>
      ${canEdit() && thanks(next())}${photos(next())}${more.length > 0 && html`<section><h2>${t('Still on the wedding list')}</h2><ul class="list">${more.map((it) => taskRow(it))}</ul></section>`}${names(next())}</div></div></main>`;
  },
  after(root) { for (const d of root.querySelectorAll('[data-fold]')) d.addEventListener('toggle', () => { open[d.dataset.fold] = d.open; }); },
  actions: {
    ...taskActions,
    state(el) { state = el.value; },
    async register(el) {
      const today = fmt.today(), start = wed() && wed() > today ? plusDays(7, wed()) : plusDays(7), due = el.dataset.by && el.dataset.by < start && el.dataset.by >= today ? el.dataset.by : start;
      const it = await add('task', { title: t(REGISTER), area: 'paperwork', side: 'both', due, notes: [t('Take with you:'), ...PAPERS, ...(el.dataset.by ? ['', t('Last day: {date}. Check with your registrar.', { date: fmt.date(el.dataset.by) })] : [])].join('\n') });
      if (it) toast(t('It is on the wedding list now'));
    },
    async back(el) {
      const i = get(el.dataset.id); if (!i) return;
      const was = i.kind === 'jewel' ? i.status === 'returned' : GIVEN.test(i.notes || ''), before = i.kind === 'jewel' ? { status: i.status } : { notes: i.notes || null };
      const next = i.kind === 'jewel' ? { status: was ? 'collected' : 'returned' } : { notes: was ? (i.notes || '').replace(/\n?Given back\b[^\n]*/i, '').trim() || null : `${(i.notes || '').slice(0, 1900)}\nGiven back on ${fmt.date(fmt.today())}`.trim() };
      if (!was) celebrate(el);
      if (await save(i.id, next)) toast(was ? t('Not given back yet') : t('{name} is given back', { name: i.name }), { undo: () => save(i.id, before) });
    },
    async names() { const from = wed() && wed() > fmt.today() ? wed() : fmt.today(); if (await add('todo', NAMES.map((title, i) => ({ title: t(title), due: plusDays(14 + i * 14, from) })))) toast(t('They are on your own list')); },
  },
};
