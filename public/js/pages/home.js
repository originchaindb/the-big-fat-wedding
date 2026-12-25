import { S, add, canEdit, canMoney, canOpen, ceremonyName, fmt, get, go, headcount, html, icon, list, bySide, money, pagesNow, photoImg, photosOf, refresh, save, silk, spot, store, ui, language, parts, t, tn, dateText, numberText } from '../core.js';
import { titleSize } from '../art.js';
import { doer, doneDay, isOver, newest, ordered, plusDays, taskActions, taskRow, tickBtn, todoSheet, when } from './tasks.js';
import { addCeremony, editCeremony, mainCeremony, stories } from './ceremonies.js';

const weddingDate = () => S.wedding?.date || mainCeremony()?.date;
const dayNo = () => Math.floor(Date.parse(`${fmt.today()}T00:00:00Z`) / 864e5);

// ---------- the top: the silk, or the couple's own photo ----------
// The first photo of the wedding ceremony is the one on the front page.
export const frontPhoto = () => photosOf(mainCeremony()?.id)[0] || null;
const longDate = (d) => { if (language() !== 'en') return dateText(new Date(`${d}T00:00:00Z`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); try { return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)).replace(/^(\w+) /, '$1, '); } catch { return ''; } };
function hero() {
  const date = weddingDate(), pid = frontPhoto(), [a, b] = [S.wedding?.bride, S.wedding?.groom].filter(Boolean);
  const top = (href, name, pic, dot) => html`<a class="icon-btn" href="${href}" aria-label="${name}">${icon(pic)}${dot > 0 && html`<span class="dot" style="background:#fff;color:var(--silk-b);box-shadow:none" aria-hidden="true">${dot > 99 ? '99+' : dot}</span>`}</a>`;
  return html`<header class="hero ${pid ? 'photo' : ''}">${pid ? html`${photoImg(pid, { thumb: false })}${silk(null, { only: 'zari' })}` : silk()}
    <div class="flex" style="position:absolute;z-index:1;gap:4px;inset:calc(8px + var(--st)) calc(var(--pad) - 8px) auto var(--pad)"><b class="grow num" style="font-size:min(var(--f20),24px,5vw);font-weight:400;white-space:nowrap" aria-hidden="true">The Big Fat Wedding</b>${top('/search', t('Search'), 'search')}${canOpen('ai') && top('/ask', t('Ask AI'), 'ask')}${top('/notifications', S.unread ? tn('Reminders, {n} new', 'Reminders, {n} new', S.unread) : t('Reminders'), 'bell', S.unread)}</div>
    <div class="hero-text"><h1 tabindex="-1" style="${titleSize(`${a || t('Our wedding')} ${b || ''}`)}">${a ? b ? parts('{bride}{line}and {groom}', { bride: a, line: html`<br>`, groom: b }) : a : t('Our wedding')}</h1>${(date || S.wedding?.city) && html`<p>${[date && longDate(date), S.wedding?.city].filter(Boolean).join(', ')}</p>`}</div></header>`;
}
// Three numbers under the silk: the days, the work, the guests.
function countLine() {
  const n = fmt.daysTo(weddingDate()), all = list('task'), done = all.filter((x) => x.done).length, g = canEdit() ? headcount() : null, left = list('ceremony').filter((c) => !isOver(c)).length;
  let first = true; const at = (big, words, href) => { const pad = first ? '0 8px' : '20px 8px'; first = false; return html`<a style="padding-inline:${pad}" href="${href}"><b ${typeof big === 'number' && html`data-count="${big}"`}>${typeof big === 'number' ? numberText(big) : big}</b>${words}</a>`; };
  return html`<div class="count" style="padding-inline:0">${n > 0 && at(n, tn('day to go', 'days to go', n), '/calendar')}${n === 0 && at(t('Today'), t('is the day'), '/today')}${n !== null && n < 0 && at(t('Married'), t('since {date}', { date: fmt.date(weddingDate()) }), '/photos')}
    ${all.length > 0 && at(done, t('of {all} done', { all: all.length }), canEdit() ? '/checklist' : '/my')}${g?.invited ? at(g.coming, t('coming'), '/guests') : at(left, tn('ceremony left', 'ceremonies left', left), '/ceremonies')}</div>`;
}
function now() {
  const today = ordered().filter((c) => c.date === fmt.today() && !c.done);
  if (today.length) return html`<a class="pick" href="/today">${spot('today')}<span class="grow"><b>${today.length > 1 ? tn('{n} ceremony today', '{n} ceremonies today', today.length) : t('Today: {name}', { name: ceremonyName(today[0]) })}</b>${[fmt.time(today[0].time), today[0].venue].filter(Boolean).join(', ') || t('See what is on now, and who to call')}</span>${icon('next', 20)}</a>`;
  if (!weddingDate() && canEdit()) return html`<button class="btn" type="button" data-act="setDate">${icon('calendar', 20)}${t('Choose the wedding date')}</button>`;
  if (fmt.daysTo(weddingDate()) < 0 && fmt.daysTo(weddingDate()) > -200) return html`<a class="pick" href="/after">${spot('after')}<span class="grow"><b>${t('After the wedding')}</b>${t('The marriage certificate, things to give back, thank-yous')}</span>${icon('next', 20)}</a>`;
  return '';
}

// ---------- what matters today, for this person ----------
const free = (x) => !x.assignee && !x.who?.trim();
function todayRows() {
  const today = fmt.today(), soon = plusDays(2), week = plusDays(7), id = S.user?.id, date = (x) => x.due || '9999';
  const mine = [...list('todo'), ...list('task').filter((t) => t.assignee === id)].filter((t) => !t.done).sort((a, b) => date(a).localeCompare(date(b)));
  const open = canEdit() || S.role === 'helper' ? bySide(list('task')).filter((t) => !t.done && free(t) && t.due) : [];
  const row = (x) => x.kind === 'todo' ? html`<li class="flex">${tickBtn(x, true)}<button class="row" style="padding-left:6px" type="button" data-act="todo" data-id="${x.id}"><span class="row-main"><span class="row-title">${x.title}</span><span class="row-sub">${[t('My list'), when(x.due)].filter(Boolean).join(', ')}</span></span></button></li>`
    : taskRow(x, (get(x.ceremony) && ceremonyName(get(x.ceremony))) || t('Whole wedding'));
  const out = [];
  if (canEdit()) for (const o of list('outfit')) if (o.fittingDate >= today && o.fittingDate <= soon) out.push(html`<li>${ui.row({ title: t('Fitting: {name}', { name: o.name }), sub: [fmt.time(o.fittingTime), o.shop].filter(Boolean).join(', '), lead: spot('dress'), right: ui.chip(when(o.fittingDate), 'sand'), href: `/outfit/${o.id}` })}</li>`);
  if (canMoney()) for (const p of list('payment').filter((x) => x.state !== 'paid' && x.date && x.date <= week).slice(0, 2)) out.push(html`<li>${ui.row({ title: t('Pay {name}', { name: get(p.for)?.name || p.label }), sub: fmt.inr(p.amount), lead: spot('payments'), right: p.date < today ? ui.chip(t('Late'), 'sand') : p.date === today ? ui.chip(t('Today'), 'sand') : when(p.date), href: '/payments' })}</li>`);
  const urgent = [...mine.filter((t) => t.due && t.due <= soon), ...open.filter((t) => t.due <= soon)], later = [...mine.filter((t) => !t.due || t.due > soon), ...open.filter((t) => t.due > soon)];
  const now = urgent.length + out.length, tasks = [...urgent, ...(now < 3 ? later.slice(0, 3 - now) : [])];
  return { rows: [...out, ...tasks.map(row)].slice(0, 5), more: Math.max(0, now - 5) };
}
function todayPart() {
  const { rows, more } = todayRows();
  return html`<section><div class="h2row"><h2>${t('For you to do')}</h2>${rows.length > 0 && html`<a href="${more && canEdit() ? '/checklist' : '/my'}">${more ? t('{n} more', { n: more }) : t('See all')}</a>`}</div>${rows.length ? html`<ul class="list">${rows}</ul>`
    : html`<p class="muted">${t('Nothing is waiting for you. New work will show here.')}</p>`}</section>`;
}

// ---------- small cards ----------
function protect() {
  const u = S.user, key = 'protect';
  if (!u || store.get(`hint:${key}`) || (u.emailOk && u.recovery)) return '';
  const mail = !!S.features.mail && !u.emailOk;
  if (!mail && u.recovery) return '';
  const [title, text] = mail ? [t('Protect your plan'), u.email ? t('Confirm your email, so you can open it on a new phone.') : t('Add your email, so you can open it on a new phone.')] : [t('Protect your plan'), t('Keep a recovery code, in case you lose this phone.')];
  return html`<ul class="list"><li class="flex">${ui.row({ title, sub: text, lead: spot('devices'), href: '/settings' })}<button class="icon-btn" type="button" data-act="app-hint" data-id="${key}" aria-label="${t('Not now')}">${icon('close', 20)}</button></li></ul>`;
}
function invite() {
  return S.role === 'owner' && S.members.length < 2 && html`<a class="pick" href="/family">${spot('family')}<span class="grow"><b>${t('Plan it together')}</b>${t('Invite your family. Each person gets their own list.')}</span>${icon('next', 22)}</a>`;
}
// Money in one line, for those who may see it.
function moneyLine() {
  const m = canEdit() && canMoney() && money();
  if (!m || !(m.used || m.planned)) return '';
  return html`<section><div class="h2row"><h2>${t('Money')}</h2><a href="/budget">${t('See all')}</a></div><div class="nums"><div><b>${fmt.lakh(m.used)}</b>${m.planned ? t('of {amount}', { amount: fmt.lakh(m.planned) }) : t('used so far')}</div><div><b>${fmt.lakh(m.paid)}</b>${t('paid')}</div><div><b>${fmt.lakh(m.due)}</b>${t('still to pay')}</div></div></section>`;
}
const NEAR = ['/today', '/checkin', '/help-now', '/shagun', '/travel'], LATER = ['/guest-photos', '/gifts', '/photos', '/payments'];   // the last days before, and after
const SHORT = ['/purohit', '/cards', '/dress', '/food', '/notes', '/photos', '/jewellery', '/payments', '/calendar', '/checklist', '/themes', '/explore'];
function shortcuts() {
  const open = pagesNow(), n = fmt.daysTo(weddingDate()), first = n === null || n > 10 ? [] : n >= 0 ? NEAR : LATER, pages = [...new Set([...first, ...SHORT])].map((p) => open.find((x) => x.path === p)).filter(Boolean).slice(0, 8);
  return html`<section><div class="h2row"><h2>${t('Open quickly')}</h2><a href="/more">${t('See all')}</a></div><div class="places">${pages.map((p) => ui.place({ href: p.path, name: p.name, picture: p.picture }))}</div></section>`;
}
function finished() {
  const done = list('task').filter((t) => t.done && t.doneAt).sort(newest), withPhoto = done.filter((t) => photosOf(t.id).length).slice(0, 4), rows = done.slice(0, 3);
  if (!rows.length) return '';
  return html`<section><div class="h2row"><h2>${t('Just finished')}</h2><a href="/photos">${t('Album')}</a></div>${withPhoto.length > 1 ? html`<div class="photos">${withPhoto.map((t) => html`<a class="photo" href="/task/${t.id}" aria-label="${t.title}">${photoImg(photosOf(t.id)[0])}</a>`)}</div>`
    : html`<ul class="list">${rows.map((t) => html`<li>${ui.row({ title: t.title, sub: [S.members.find((m) => m.id === t.doneBy)?.name || doer(t), when(doneDay(t))].filter(Boolean).join(', '), lead: spot('check'), href: `/task/${t.id}` })}</li>`)}</ul>`}</section>`;
}
// One question a day for the elders, from the wedding's own tradition.
const isElders = (n) => ['Ask our elders', t('Ask our elders')].includes(n.title);
function elders() {
  const all = S.theme?.askElders || [];
  if (!all.length || isOver(mainCeremony() || {})) return '';
  const q = all[dayNo() % all.length].replace(/[.?]*$/, ''), kept = list('note').some((n) => isElders(n) && n.body?.includes(q));
  return html`<section><h2>${t('Ask your elders today')}</h2><p>${q}${/^(is|are|do|does|did|who|what|which|when|where|how|should|can|will)\b/i.test(q) ? '?' : '.'}</p>${canEdit() && (kept ? html`<p class="flex t-leaf" style="gap:6px">${icon('check', 20)}${t('In your notes')}</p>` : html`<button class="btn ghost small" type="button" data-act="keep" data-q="${q}">${t('Keep in notes')}</button>`)}</section>`;
}

let shown = { wid: null, next: null, left: 0 };   // where the row of ceremonies was
export default {
  title: t('Home'),
  render() {
    if (!S.wedding) return html`${ui.head({ title: t('Welcome') })}<main>${ui.empty({ picture: 'home', title: t('Start your wedding plan'), text: t('It takes about two minutes.'), action: { label: t('Start'), href: '/start' } })}</main>`;
    const has = list('ceremony').length > 0;
    return html`${hero()}<main>${countLine()}${now()}
      <div class="cols"><div>${todayPart()}${has ? stories() : html`<section><h2>${t('Ceremonies')}</h2><p class="muted">${t('Add your ceremonies, and each one gets its own list.')}</p>${canEdit() && html`<button class="btn small" type="button" data-act="addCeremony">${t('Add a ceremony')}</button>`}</section>`}
        ${invite()}${moneyLine()}${shortcuts()}</div><div>${protect()}${elders()}${finished()}</div></div></main>`;
  },
  after(root) {
    const g = root.querySelector('[data-stories]');
    if (!g) return;
    const at = g.querySelector('[data-next]'), next = at?.getAttribute('href') || '';
    if (shown.wid !== S.wid || shown.next !== next) shown = { wid: S.wid, next, left: at ? Math.max(0, at.offsetLeft - g.offsetLeft - 24) : 0 };
    g.scrollLeft = shown.left;
    g.onscroll = () => { shown.left = g.scrollLeft; };
  },
  actions: {
    ...taskActions,
    addCeremony,
    todo(el) { todoSheet(el.dataset.id); },
    setDate() { const c = mainCeremony(); if (c) editCeremony(c, ['date', 'time'], t('Choose the wedding date')); else go('/settings'); },
    async keep(el) {
      const old = list('note').find(isElders), q = el.dataset.q;
      if (old && (old.body || '').length < 4500) await save(old.id, { body: `${old.body || ''}\n${q}`.trim() }); else await add('note', { title: t('Ask our elders'), body: q, colour: 'sand' });
      refresh();
    },
  },
};
