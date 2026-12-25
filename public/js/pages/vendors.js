// Vendors: everyone you hire. Also the contact card, work list and icons that the vendor and purohit pages share.
import { t, tn } from '../i18n.js';
import { S, add, avatar, bySide, canEdit, canMoney, celebrate, fmt, get, hrefOf, html, icon, isQuote, list, memberName, openAdd, paidFor, remove, save, sheet, spot, telHref, toast, ui, whatsappHref, ceremonyName } from '../core.js';
import { KINDS } from '../schema.js';
import { dateBox } from './ceremonies.js';
import { dueText, isLate, shiftDate, unpaid } from './payments.js';
import { comparePick, quoteJobs } from './quotes.js';
import { andText } from './shop.js';

export const JOBS = KINDS.vendor.f.category.o;
const MAIN = ['Venue', 'Catering', 'Decor', 'Photography', 'Makeup and hair', 'Music and DJ'];

// ---------- a line icon for each kind of work ----------
const SPOT = { Catering: 'food', Food: 'food', Flowers: 'flowers', Photography: 'photos', Video: 'photos', 'Photos and video': 'photos', 'Priest or officiant': 'purohit', Transport: 'travel', Travel: 'travel', 'Hotel and rooms': 'rooms', Invitations: 'cards', Clothes: 'dress', Jewellery: 'jewellery', Gifts: 'gifts', 'Return gifts': 'gifts', 'Wedding planner': 'checklist', 'Puja items': 'lamp', Home: 'home', Venue: 'home', 'Venue and decor': 'home', 'Makeup and hair': 'person', Beauty: 'person', Mehendi: 'person', 'Music and DJ': 'sangeet', 'Band and dhol': 'sangeet', 'Dance and choreography': 'sangeet', 'Lighting and sound': 'lamp', 'Sweets and cake': 'food', Security: 'lock', 'Tent and furniture': 'home' };
export const jobArt = (job) => spot(SPOT[job] || 'vendors');

// ---------- shared with vendor.js and purohit.js ----------
export const STATUS = [['looking', t('Looking')], ['booked', t('Booked')], ['finished', t('Finished')]];
const good = (phone) => String(phone || '').replace(/\D/g, '').length >= 8;
const web = (v) => { try { const u = new URL(/^[\w.-]+\.\w+\//.test(v) ? `https://${v}` : v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
export const mapHref = (d) => web(d.map) || (d.address || d.place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address || d.place)}` : '');
const hello = (d) => { const who = { contact: d.contact, me: S.user?.name || '', couple: andText([S.wedding?.bride, S.wedding?.groom]), date: S.wedding?.date && fmt.date(S.wedding.date) }; return `${d.contact ? who.date ? t('Hello {contact}, this is {me} from the wedding of {couple} on {date}.', who) : t('Hello {contact}, this is {me} from the wedding of {couple}.', who) : who.date ? t('Hello, this is {me} from the wedding of {couple} on {date}.', who) : t('Hello, this is {me} from the wedding of {couple}.', who)} `; };
// 98450 55503 is easier to read and to say than 9845055503.
export const phoneText = (p) => { const d = String(p).replace(/\D/g, ''), t_ = d.length === 12 && d.startsWith('91') ? d.slice(2) : d; return t_.length === 10 ? `${t_.slice(0, 5)} ${t_.slice(5)}` : p; };
export function contactCard(item, { picture, lines }) {
  const d = item.data, phone = d.phone || d.whatsapp, map = mapHref(d);
  return html`<section><div class="flex" style="gap:16px">${picture}<div class="grow"><h2>${d.name}</h2>${lines.filter(Boolean).map((x) => html`<p class="muted">${x}</p>`)}</div></div>
    ${good(phone) ? html`<p>${phoneText(phone)}</p><div class="actions"><a class="btn" href="${telHref(phone)}">${icon('phone', 20)}${t('Call')}</a><a class="btn ghost" href="${whatsappHref(d.whatsapp || phone, hello(d))}" target="_blank" rel="noopener">${icon('whatsapp', 20)}WhatsApp</a></div>`
      : canEdit() && html`<button class="btn ghost wide" type="button" data-act="phone" data-id="${item.id}">${icon('phone', 20)}${t('Add their phone number')}</button>`}
    ${(map || d.email) && html`<div class="actions">${map && html`<a class="btn ghost small" href="${map}" target="_blank" rel="noopener">${icon('pin', 20)}${t('Map')}</a>`}${d.email && html`<a class="btn ghost small" href="mailto:${encodeURIComponent(d.email).replace('%40', '@')}">${icon('mail', 20)}${t('Email')}</a>`}</div>`}</section>`;
}
export const statusTabs = (item) => html`<div>${ui.tabs(STATUS, item.data.status || 'looking', 'status', { label: t('Status') })}</div>`;
export async function setStatus(id, status, el) {
  const old = get(id)?.data.status || 'looking'; if (old === status) return;
  if (status === 'booked') celebrate(el);
  if (await save(id, { status })) toast({ looking: t('Still looking'), booked: t('Booked'), finished: t('Their work is finished') }[status], { undo: () => save(id, { status: old }) });
}
export const ceremoniesOf = (item) => [item.data.ceremonies, item.data.ceremony].flat().map((id) => id && get(id)).filter((c, i, a) => c && a.indexOf(c) === i).sort((a, b) => (a.data.date || '9') < (b.data.date || '9') ? -1 : 1);
export const ceremonyTiles = (item, title) => { const all = ceremoniesOf(item); return html`<section><div class="h2row"><h2>${title}</h2>${canEdit() && html`<button type="button" data-act="where" data-id="${item.id}">${all.length ? t('Change') : t('Choose')}</button>`}</div>
  ${all.length ? html`<ul class="list">${all.map((c) => html`<li>${ui.row({ title: ceremonyName(c), sub: c.data.date ? [fmt.date(c.data.date), fmt.time(c.data.time)].filter(Boolean).join(', ') : t('No date yet'), lead: dateBox(c.data.date), href: `/ceremony/${c.id}`, right: icon('next', 20) })}</li>`)}</ul>` : html`<p class="muted">${t('Not set yet.')}</p>`}</section>`; };

// Tasks that belong to one vendor or purohit (task.booking = its id).
export const workOf = (id) => list('task').filter((t_) => t_.data.booking === id);
export function workList(item, { title, none, eg, ideas = [], paste }) {
  const all = workOf(item.id), open = all.filter((t_) => !t_.data.done), done = all.filter((t_) => t_.data.done), have = all.map((t_) => t_.data.title.toLowerCase()), more = ideas.filter((x) => !have.includes(x.toLowerCase()));
  const line = (t_) => html`<li class="flex">${ui.row({ title: t_.data.title, sub: [ceremonyName(get(t_.data.ceremony)), t_.data.done ? t_.data.doneBy && t('Done by {name}', { name: memberName(t_.data.doneBy) }) : t_.data.due && (isLate(t_.data.due) ? html`<span class="strong" style="color:var(--bad)">${t('Was due {date}', { date: fmt.date(t_.data.due) })}</span>` : t('By {date}', { date: fmt.date(t_.data.due) }))].filter(Boolean).map((x, i) => html`${i > 0 && ', '}${x}`), tick: !!t_.data.done, act: 'work', id: t_.id, right: t_.data.assignee && avatar(t_.data.assignee, 32) })}<a class="icon-btn" href="${hrefOf(t_)}" aria-label="${t('Open {name}', { name: t_.data.title })}">${icon('next', 20)}</a></li>`;
  return html`<section><div class="h2row"><h2>${title}</h2>${all.length > 0 && html`<span>${t('{done} of {total}', { done: done.length, total: all.length })}</span>`}</div>
    ${all.length ? html`<ul class="list">${[...open, ...done].map(line)}</ul>` : html`<p class="muted">${none}</p>`}
    ${more.length > 0 && html`<div class="chips">${more.map((x) => html`<button class="btn ghost small" type="button" data-act="idea" data-id="${item.id}" data-text="${x}">${icon('plus', 18)}${x}</button>`)}</div>`}
    <form data-submit="newWork" data-id="${item.id}" class="field"><label for="new-work">${eg}</label><div class="flex"><input id="new-work" name="title" maxlength="160" autocomplete="off"><button class="btn ghost small" type="submit">${t('Add')}</button></div><span class="err"></span></form>
    ${paste && html`<button class="btn link small" type="button" data-act="manyWork" data-id="${item.id}">${icon('paste', 20)}${t('Paste a whole list')}</button>`}</section>`;
}
const newWork = (item, titles) => {
  const c = ceremoniesOf(item)[0], day = item.data.date || c?.data.date, due = day && shiftDate(day, -2);
  return add('task', titles.map((title) => ({ title: title.slice(0, 160), booking: item.id, area: item.kind === 'booking' ? 'need' : 'plan', side: item.data.side || 'both', ...(c ? { ceremony: c.id } : {}), ...(due && fmt.daysTo(due) >= 0 ? { due } : {}) })));
};
export const workActions = {
  async work(el) {
    const t_ = get(el.dataset.id); if (!t_) return;
    const done = !t_.data.done; if (done) celebrate(el.querySelector('.tick'));
    if (await save(t_.id, { done })) toast(done ? t('Done') : t('Back on the list'), { undo: () => save(t_.id, { done: !done }) });
  },
  async newWork(el) {
    const item = get(el.dataset.id), input = el.elements.title, title = input.value.trim();
    if (!title || !item) return input.focus();
    input.value = '';
    if (!await newWork(item, [title])) { const again = document.getElementById('new-work'); if (again) again.value = title; }
  },
  idea: (el) => { const item = get(el.dataset.id); return item && newWork(item, [el.dataset.text]); },
  manyWork(el) {
    const item = get(el.dataset.id); if (!item) return;
    sheet({ title: t('Paste a whole list'), body: html`<form id="many" novalidate><div class="field"><label for="many-t">${t('One thing on each line')}</label><textarea id="many-t" name="lines" rows="9"></textarea><span class="hint">${t('For example: Coconuts, 11. On the next line: Ghee, 2 kg.')}</span><span class="err"></span></div></form>`, foot: html`<button class="btn" type="submit" form="many">${t('Add to the list')}</button>`,
      onReady(root, close) {
        const f = root.querySelector('form'), btn = root.querySelector('.sheet-foot .btn');
        f.addEventListener('submit', async (e) => {
          e.preventDefault(); e.stopPropagation();
          const lines = f.elements.lines.value.split('\n').map((x) => x.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/, '').trim()).filter(Boolean).slice(0, 200);
          if (!lines.length) return f.elements.lines.focus();
          btn.disabled = true; const made = await newWork(item, lines); btn.disabled = false;
          if (made) { close(); toast(tn('{n} thing added', '{n} things added', made.length), { undo: () => remove(made.map((m) => m.id)) }); }
        });
        f.elements.lines.focus();
      } });
  },
};

// ---------- the page ----------
let show = 'all', job = 'all', find = '';
const jobOf = (v) => JOBS.includes(v.data.category) ? v.data.category : t('Other'), does = (v, j) => jobOf(v) === j || v.data.also?.includes(j);
const nextOf = (v, open) => open.find((e) => e.item?.id === v.id);
function row(v, open) {
  const d = v.data, next = canMoney() && nextOf(v, open), n = ceremoniesOf(v), { cost, due } = paidFor(v), phone = d.phone || d.whatsapp;
  const price = !canMoney() || !cost ? '' : isQuote('vendor', d) ? t('Price {amount}', { amount: fmt.inr(cost) }) : due ? t('{amount} left', { amount: fmt.inr(due) }) : t('All paid');
  const sub = html`${[t(jobOf(v)), n.length === 1 ? ceremonyName(n[0]) : n.length > 1 && tn('{n} ceremony', '{n} ceremonies', n.length)].filter(Boolean).join(', ')}${next ? html`<br>${fmt.inr(next.data.amount)}. ${dueText(next.data.date)}` : price && html`<br>${price}`}`;
  return html`<li class="flex">${ui.row({ title: d.name, sub, lead: jobArt(jobOf(v)), href: `/vendor/${v.id}` })}${good(phone) && html`<a class="icon-btn" href="${telHref(phone)}" aria-label="${t('Call {name}', { name: d.name })}">${icon('phone', 22)}</a>`}</li>`;
}

export default {
  title: t('Vendors'),
  render() {
    const every = list('vendor'), all = bySide(every), hidden = every.length - all.length, edit = canEdit(), booked = all.filter((v) => ['booked', 'finished'].includes(v.data.status)), missing = MAIN.filter((j) => !every.some((v) => does(v, j)));
    const head = ui.head({ title: t('Vendors'), sub: all.length ? t('{done} of {total} booked', { done: booked.length, total: all.length }) : t('Everyone you hire for the wedding'), action: all.length > 0 && { label: t('Add a vendor'), act: 'add' } });
    const note = hidden > 0 && html`<p class="notice">${tn('{n} vendor of the other family is hidden.', '{n} vendors of the other family are hidden.', hidden)} <button class="btn link small" type="button" data-act="allSides">${t('Show all')}</button></p>`;
    const toFind = edit && missing.length > 0 && html`<section><h2>${all.length ? t('Still to find') : t('Who do you need?')}</h2><div class="places">${missing.map((j) => html`<button class="place" type="button" data-act="addJob" data-id="${j}">${jobArt(j)}<span>${{ Photography: t('Photos'), 'Makeup and hair': t('Makeup'), 'Music and DJ': t('Music') }[j] || t(j)}</span></button>`)}</div></section>`;
    if (!all.length) return html`${head}<main>${note}${ui.empty({ picture: 'vendors', title: t('No vendors yet'), text: t('Keep their numbers, prices and payments in one place.'), action: edit && { label: t('Add a vendor'), act: 'add' } })}${toFind}</main>`;
    const open = canMoney() ? unpaid() : [], jobs = JOBS.filter((j) => all.some((v) => does(v, j))), words = find.trim().toLowerCase();
    if (job !== 'all' && !jobs.includes(job)) job = 'all';
    if (show === 'due' && !canMoney()) show = 'all';
    const shown = all.filter((v) => (show === 'all' || (show === 'due' ? nextOf(v, open) : (v.data.status || 'looking') === show)) && (job === 'all' || does(v, job)) && (!words || [v.data.name, v.data.contact, v.data.category, v.data.phone, ...(v.data.also || [])].join(' ').toLowerCase().includes(words)));
    const quotes = quoteJobs().filter((j) => !j.chosen.length);
    const dues = open.filter((e) => e.item?.kind === 'vendor' && e.data.date).slice(0, 3), sums = booked.map(paidFor), cost = sums.reduce((t_, x) => t_ + x.cost, 0), paid = sums.reduce((t_, x) => t_ + x.paid, 0);
    return html`${head}<main>${note}
      ${ui.tabs([['all', t('All')], ['looking', t('Looking')], ['booked', t('Booked')], ...(canMoney() ? [['due', t('To pay')]] : [])], show, 'show')}
      ${(all.length > 6 || find) && html`<div class="field"><label for="v-find">${t('Find a vendor')}</label><div class="search">${icon('search')}<input type="search" id="v-find" data-change="find" value="${find}" autocomplete="off"></div></div>`}
      ${jobs.length > 2 && html`<div class="tabs scroll" role="group" aria-label="${t('What they do')}"><button type="button" data-act="job" data-id="all" aria-pressed="${job === 'all'}">${t('All work')}</button>${jobs.map((j) => html`<button type="button" data-act="job" data-id="${j}" aria-pressed="${job === j}">${t(j)}</button>`)}</div>`}
      <div class="cols"><div>${shown.length ? [['booked', t('Booked')], ['looking', t('Still looking')], ['finished', t('Finished')]].map(([k, t_]) => { const vs = shown.filter((v) => (v.data.status || 'looking') === k).sort((a, b) => JOBS.indexOf(jobOf(a)) - JOBS.indexOf(jobOf(b)) || a.data.name.localeCompare(b.data.name)); return vs.length > 0 && html`<section><div class="h2row"><h2>${t_}</h2><span>${vs.length}</span></div><ul class="list">${vs.map((v) => row(v, open))}</ul></section>`; })
        : html`<p class="muted center" style="padding:24px 0">${words ? t('Nobody matches that.') : show === 'due' ? t('No payments are due.') : t('No vendors here yet.')}</p>`}</div>
      <div>${canMoney() && cost > 0 && html`<a class="panel" href="/payments" style="display:block;text-decoration:none;color:inherit"><span class="between"><span><b class="num" style="font-size:var(--f28);line-height:1.15;font-weight:400">${fmt.lakh(cost - paid)}</b><span style="display:block">${t('left to pay your vendors')}</span></span>${icon('next')}</span>${ui.bar(paid / cost * 100, 'thin')}<span class="small" style="display:block">${t('{paid} paid of {cost}', { paid: fmt.lakh(paid), cost: fmt.lakh(cost) })}</span></a>`}
        ${dues.length > 0 && html`<section><div class="h2row"><h2>${t('Next payments')}</h2><a href="/payments">${t('See all')}</a></div><ul class="list">${dues.map((e) => html`<li>${ui.row({ title: nameOf(e), sub: dueText(e.data.date), right: html`<b>${fmt.inr(e.data.amount)}</b>`, href: e.old ? `/vendor/${e.id}` : `/payment/${e.id}` })}</li>`)}</ul></section>`}
        ${canMoney() && html`<section><div class="h2row"><h2>${t('Compare quotes')}</h2><a href="/quotes">${quotes.length > 3 ? t('See all') : t('Open')}</a></div>${quotes.length ? html`<div class="stack" style="gap:10px">${quotes.slice(0, 3).map(comparePick)}</div>` : html`<p class="muted">${t('See two to four prices for the same work side by side, then choose one.')}</p>`}</section>`}
        ${toFind}</div></div></main>`;
  },
  actions: {
    add: () => openAdd('vendor'), addJob: (el) => openAdd('vendor', { category: el.dataset.id }),
    show: (el) => { show = el.dataset.id; }, job: (el) => { job = el.dataset.id; }, find: (el) => { find = el.value; }, allSides: () => { S.side = 'all'; },
  },
};
const nameOf = (e) => e.item?.data.name || e.data.label;
