// The day itself: what is on now, what comes next, who to call. Follows the clock.
import { S, canEdit, canOpen, ceremonyMeaning, ceremonyName, fmt, form, get, go, hrefOf, html, icon, list, officiant, refresh, silk, spot, ui, t, tn } from '../core.js';
import { isOver, ordered, plusDays, taskActions, taskRow } from './tasks.js';
import { placeLink, worksAt } from './ceremonies.js';

const mins = (time) => { const m = /^(\d\d):(\d\d)/.exec(time || ''); return m ? +m[1] * 60 + +m[2] : null; };
const inWords = (n) => n < 60 ? fmt.plural(n, 'minute') : n % 60 ? tn('{n} hour {min} min', '{n} hours {min} min', Math.floor(n / 60), { min: n % 60 }) : fmt.plural(Math.floor(n / 60), 'hour');

// Which day to show: today when something is on, before 4 in the morning still last night, otherwise the next day with a ceremony.
function pickDay() {
  const all = ordered().filter((c) => c.date), at = (d) => all.filter((c) => c.date === d && !c.done), h = new Date().getHours(), last = plusDays(-1);
  if (h < 4 && at(last).length) return { day: last, live: true, night: true };
  if (at(fmt.today()).length) return { day: fmt.today(), live: true };
  const next = all.find((c) => !isOver(c));
  return next ? { day: next.date, live: false } : null;
}
// Every moment of the day in order. A time after midnight belongs to the end of the night, not to the morning.
function momentsOf(cs) {
  const out = [];
  for (const c of cs) {
    const start = mins(c.time), late = (m) => (m !== null && m < 300 && start !== null && start >= 720 ? m + 1440 : m);
    const slots = list('slot').filter((s) => s.ceremony === c.id);
    if (!slots.some((s) => s.time === c.time) || !c.time) out.push({ id: c.id, c, at: start, time: c.time, title: ceremonyName(c), sub: [ceremonyMeaning(c), c.venue].filter(Boolean).join(', '), main: true });
    for (const s of slots) out.push({ id: s.id, c, slot: s, at: late(mins(s.time)), time: s.time, title: s.title, sub: [s.who, cs.length > 1 && ceremonyName(c)].filter(Boolean).join(', ') });
    for (const v of list('vendor')) if (v.arrive && v.status !== 'looking' && worksAt(v, [c.id])) out.push({ id: v.id, c, at: mins(v.arrive), time: v.arrive, title: t('{name} arrives', { name: v.name }), sub: t(v.category), href: `/vendor/${v.id}` });
  }
  return out.filter((m, i) => out.findIndex((x) => x.id === m.id) === i).sort((a, b) => (a.at ?? 9999) - (b.at ?? 9999));
}

function nowCard(all, clock) {
  const timed = all.filter((m) => m.at !== null), i = timed.findLastIndex((m) => m.at <= clock), now = timed[i], next = timed[i + 1];
  const pct = now && next ? ((clock - now.at) / Math.max(1, next.at - now.at)) * 100 : null;
  return html`<section class="hero card-hero">${silk()}<div class="hero-text"><span class="chip">${now ? t('Now') : t('Not started yet')}</span>
      <h2 style="font-size:var(--f36);margin-top:12px;overflow-wrap:anywhere">${now ? now.title : next ? t('Starts at {time}', { time: fmt.time(next.time) }) : all[0].title}</h2><p style="margin-top:6px">${now ? [t('Since {time}', { time: fmt.time(now.time) }), now.sub].filter(Boolean).join(', ') : next ? next.title : t('No times are written yet')}</p>
      ${pct !== null && html`<div style="margin-top:16px;--line:rgb(255 255 255/.24);--accent:var(--silk-z)">${ui.bar(pct)}</div>`}</div></section>
    ${next && html`<div class="panel flex"><span class="grow"><span class="sub">${next.at - clock > 0 ? t('Next, in {time}', { time: inWords(next.at - clock) }) : t('Next, now')}</span><b style="display:block;font-size:var(--f20);line-height:1.2">${next.title}</b>${next.sub && html`<span>${next.sub}</span>`}</span><b class="num" style="font-size:var(--f20)">${fmt.time(next.time)}</b></div>`}
    ${now && !next && html`<p class="notice" style="background:var(--ok);color:var(--ok-text)">${t('That was the last thing on the list. Enjoy the evening.')}</p>`}`;
}
function timeline(all, clock) {
  const timed = all.filter((m) => m.at !== null), now = clock === null ? null : timed.findLast((m) => m.at <= clock);
  return html`<ol class="list" style="padding:0">${all.map((m) => {
    const past = clock !== null && m.at !== null && m.at < clock && m !== now, on = m === now;
    return html`<li class="flex" style="${on ? 'background:var(--soft);box-shadow:-12px 0 0 var(--soft),12px 0 0 var(--soft)' : ''}"><div class="row" style="${past ? 'color:var(--grey)' : ''}" ${on && html`aria-current="time"`}><b class="num" style="min-width:76px;width:min-content;max-width:45%;flex:none">${fmt.time(m.time) || html`<small>${t('Any time')}</small>`}</b><span class="row-main"><span class="row-title">${m.title}</span>${m.sub && html`<span class="row-sub">${m.sub}</span>`}</span>${past && html`<span class="t-leaf">${icon('check', 20)}<span class="sr">${t('Over')}</span></span>`}</div>${m.slot && canEdit() && html`<button class="icon-btn" type="button" data-act="editSlot" data-id="${m.id}" aria-label="${t('Change: {name}', { name: m.title })}">${icon('edit', 20)}</button>`}</li>`;
  })}</ol>`;
}
function people(ids) {
  const all = [...list('booking').filter((b) => b.status !== 'looking' && worksAt(b, ids)).map((b) => ({ ...b, what: t(b.role || officiant()), pic: 'purohit' })), ...list('vendor').filter((v) => v.status !== 'looking' && worksAt(v, ids)).sort((a, b) => (a.arrive || '99').localeCompare(b.arrive || '99')).map((v) => ({ ...v, what: [v.contact, v.category && t(v.category)].filter(Boolean).join(', '), pic: 'vendors' }))];
  return html`<section><h2>${t('Who to call')}</h2>${all.length > 0 && html`<ul class="list">${all.map((p) => { const wa = p.whatsapp || p.phone; return html`<li class="flex">${ui.row({ title: p.name, sub: [p.what, p.arrive && t('comes at {time}', { time: fmt.time(p.arrive) })].filter(Boolean).join(', '), lead: spot(p.pic), href: hrefOf(p) })}
      ${wa && html`<button class="icon-btn" type="button" data-act="app-whatsapp" data-id="${wa}" aria-label="${t('WhatsApp {name}', { name: p.name })}">${icon('chat', 22)}</button>`}${p.phone && html`<button class="icon-btn" type="button" data-act="app-call" data-id="${p.phone}" aria-label="${t('Call {name}', { name: p.name })}">${icon('phone', 22)}</button>`}</li>`; })}</ul>`}
    ${!all.length && canEdit() && html`<p class="muted">${t('Vendors and the {officiant} show here once you mark them as booked for this ceremony.', { officiant: t(officiant()).toLowerCase() })}</p>`}
</section>`;
}
// One tap to the emergency numbers, before anything else on the page.
const help = () => { const n = list('contact').length; return html`<a class="pick" href="/help-now" style="background:var(--bad-soft);border-color:transparent">${spot('help-now')}<span class="grow"><b>${t('Emergency numbers')}</b>${n ? tn('112, and {n} number of our people', '112, and {n} numbers of our people', n) : t('Police, ambulance and fire: 112')}</span>${icon('next', 20)}</a>`; };
// The pages people need at the venue.
function tools(ids, live) {
  const trips = canOpen('edit') ? list('trip').filter((x) => x.date && x.pickup && x.date === (ids.day) && x.status !== 'reached').length : 0, shows = list('performance').filter((p) => ids.includes(p.ceremony)).length, came = Object.values(S.arrivals || {}).reduce((n, by) => n + ids.reduce((x, id) => x + (by[id] || 0), 0), 0), wait = S.guestPhotos?.waiting || 0;
  const rows = [canOpen('door') && ['/checkin', t('Guest check-in'), came ? tn('{n} came so far', '{n} came so far', came) : t('Scan the code of each family'), 'checkin'], canOpen('gifts') && ['/shagun', t('Gift register'), t('Write down each envelope and gift'), 'gifts'], canOpen('edit') && list('trip').length > 0 && ['/travel', t('Travel and pickups'), trips ? live ? tn('{n} pickup today', '{n} pickups today', trips) : tn('{n} pickup that day', '{n} pickups that day', trips) : t('No pickups that day'), 'travel'], shows > 0 && ['/sangeet', t('Sangeet'), fmt.plural(shows, 'performance'), 'sangeet'], ['/guest-photos', t('Guest photos'), wait ? tn('{n} photo waiting for you', '{n} photos waiting for you', wait) : t('What guests have shared'), 'guest-photos']].filter(Boolean);
  return html`<section><h2>${t('At the venue')}</h2><ul class="list">${rows.map(([href, title, sub, pic]) => html`<li>${ui.row({ href, title, sub, lead: spot(pic), right: icon('next', 20) })}</li>`)}</ul></section>`;
}

let timer;
export default {
  title: t('On the day'),
  render() {
    const p = pickDay(), head = (sub) => ui.head({ title: t('On the day'), sub, back: '/', action: { label: t('Help now'), act: 'helpNow', any: true } });
    if (!p) return html`${head('')}<main>${ui.empty({ picture: 'today', title: ordered().length ? t('No ceremony is coming up') : t('No ceremonies yet'), text: canEdit() ? t('Give a ceremony a date, and its day shows here.') : t('The day will show here once the family sets a date.'), action: { label: t('See ceremonies'), href: '/ceremonies' } })}${help()}</main>`;
    const cs = ordered().filter((c) => c.date === p.day && !c.done), ids = Object.assign(cs.map((c) => c.id), { day: p.day }), time = new Date(), clock = p.live ? time.getHours() * 60 + time.getMinutes() + (p.night ? 1440 : 0) : null, all = momentsOf(cs);
    const open = list('task').filter((x) => ids.includes(x.ceremony) && !x.done), bring = open.filter((x) => x.area === 'need'), jobs = open.filter((x) => x.area !== 'need' && (x.assignee === S.user?.id || !x.assignee)), n = fmt.daysTo(p.day);
    const venues = [...new Set(cs.map((c) => c.venue).filter(Boolean))], dress = cs.filter((c) => c.dress);
    return html`${head(p.live ? fmt.date(p.day) : n === 1 ? t('Tomorrow: {date}', { date: fmt.date(p.day) }) : tn('In {n} day: {date}', 'In {n} days: {date}', n, { date: fmt.date(p.day) }))}<main><div class="cols"><div>
      ${p.live ? nowCard(all, clock) : html`<section class="hero card-hero">${silk()}<div class="hero-text"><span class="chip">${n === 1 ? t('Tomorrow') : tn('In {n} day', 'In {n} days', n)}</span><h2 style="margin-top:12px;font-size:var(--f28);line-height:1.15">${cs.map(ceremonyName).join(', ')}</h2><p style="margin-top:6px">${t('This page follows the clock on the day. Until then, check the times below.')}</p></div></section>`}
      ${help()}${tools(ids, p.live)}
      <section><div class="h2row"><h2>${t('The whole day')}</h2>${canEdit() && html`<button type="button" data-act="addSlot" data-id="${ids[0]}">${t('Add a time')}</button>`}</div>${timeline(all, clock)}</section></div><div>
      ${people(ids)}
      ${venues.length > 0 && html`<section><h2>${t('Where')}</h2><div class="stack" style="gap:8px">${venues.map((v) => html`<a class="pick" href="${placeLink(v)}" target="_blank" rel="noopener noreferrer">${icon('pin', 26)}<span><b>${v}</b>${t('Open the map')}</span></a>`)}</div></section>`}
      ${dress.length > 0 && html`<section class="panel"><h2>${t('What to wear')}</h2>${dress.map((c) => html`<p>${dress.length > 1 && html`<b>${ceremonyName(c)}: </b>`}${c.dress}</p>`)}</section>`}
      ${bring.length > 0 && html`<section><div class="h2row"><h2>${t('Take with you')}</h2><span>${tn('{n} left', '{n} left', bring.length)}</span></div><ul class="list">${bring.slice(0, 12).map((x) => taskRow(x, cs.length > 1 ? ceremonyName(get(x.ceremony)) : undefined))}</ul></section>`}
      ${jobs.length > 0 && html`<section><h2>${t('Still to do')}</h2><ul class="list">${jobs.slice(0, 8).map((x) => taskRow(x, cs.length > 1 ? ceremonyName(get(x.ceremony)) : undefined))}</ul></section>`}</div></div></main>`;
  },
  after() {   // move with the clock while this page is open
    clearInterval(timer);
    timer = setInterval(() => { if (location.pathname !== '/today') return clearInterval(timer); if (document.visibilityState === 'visible') refresh(); }, 20000);
  },
  actions: {
    ...taskActions,
    helpNow() { go('/help-now'); },
    addSlot(el) { form('slot', { fields: ['title', 'time', 'ceremony', 'who'], preset: { ceremony: el.dataset.id } }); },
    editSlot(el) { const item = get(el.dataset.id); if (item) form('slot', { item }); },
  },
};
