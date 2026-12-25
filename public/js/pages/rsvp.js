// The page a guest opens from their invitation. No account, no app: read, answer, done.
// ?look=1 is the family looking at it: everything shows, nothing is sent.
// The invitation is kept on this phone, so it and the code for the door open with no signal. A reply or a journey made
// with no signal is kept too, and goes by itself when this page is open and the signal is back.
import { api, fields, fmt, ceremonyName, html, icon, nameSize, refresh, sceneFor, shareImage, sheet, showErrors, silk, store, telHref, toast, ui } from '../core.js';
import { dateText, listText, parts, t, tn, word } from '../i18n.js';
import { qr, qrGrid } from './move.js';
import { isLook } from '../look.js';
import { applyTheme, readColours } from '../theme.js';

const and = (names) => listText(names.filter(Boolean));
let token = null, d = null, r = null, step = 'ask', bad = '', looking = false, sending = false, away = false, timer;   // d: what the server sent, r: the answer being given

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------- kept on this phone: {token, d, out: {reply, trips: {id: journey, or null when deleted}}} ----------
const kept = () => { try { const k = JSON.parse(store.get('rsvp')); return k?.token === token ? k : null; } catch { return null; } };
const out = () => (!looking && kept()?.out) || {};
const keep = (more) => { if (!looking && d) store.set('rsvp', JSON.stringify({ token, d, out: out(), ...more })); };
const waits = () => { const o = out(); return !!o.reply || Object.keys(o.trips || {}).length > 0; };
const trips = () => { const o = out().trips || {}, all = d.trips || []; return [...all.filter((it) => !(it.id in o)), ...Object.entries(o).filter(([, it]) => it).map(([id, it]) => ({ ...all.find((x) => x.id === id), ...it, id, mine: true, late: true }))].sort((a, b) => `${a.date || '9'} ${a.time || '99'}`.localeCompare(`${b.date || '9'} ${b.time || '99'}`)); };
const url = (more = '') => `/rsvp/${encodeURIComponent(token)}${more}`;
// Sends what waits. Answers true when everything has gone. A mistake the server finds is thrown, and no longer waits.
async function flush() {
  if (sending || looking || !d || !waits()) return true;
  sending = true;
  const at = token;
  const gone = (change) => { const o = out(); change(o); keep({ out: o }); };
  try {
    const { reply, trips: ts = {} } = out();
    if (reply) {
      let got; try { got = await api('POST', url(), reply); } catch (e) { if (e.status !== 0 && at === token) gone((o) => { delete o.reply; }); throw e; }
      if (at !== token) return false;
      if (got.reply?.status === 'coming' && !got.pass) got = { ...got, ...await api('GET', url()).catch(() => ({})) };   // the code for the door comes once they have said yes
      if (at !== token) return false;
      d = { ...d, ...got }; gone((o) => { if (JSON.stringify(o.reply) === JSON.stringify(reply)) delete o.reply; });
    }
    for (const [id, it] of Object.entries(ts)) {
      let got = null; try { got = it ? (await api('POST', url('/trips'), { id, ...it })).trip : (await api('DELETE', url(`/trips/${id}`)), null); } catch (e) { if (e.status === 0) throw e; if (at === token && !(e.status === 404 && !it)) { gone((o) => { delete o.trips[id]; }); throw e; } }
      if (at !== token) return false;
      d.trips = [...(d.trips || []).filter((x) => x.id !== id), ...(got ? [got] : [])]; gone((o) => { delete o.trips[id]; });
    }
    away = false; return true;
  } catch (e) { if (e.status === 0) { away = true; return false; } throw e; } finally { sending = false; }
}
const sendLater = async () => { if (!d || !location.pathname.startsWith('/rsvp/') || !waits()) return; try { if (await flush()) { start(d); toast(t('Your reply has reached the family.')); } } catch (e) { bad = e.message; step = 'ask'; } refresh(); };
addEventListener('online', () => setTimeout(sendLater, 700));

function start(data) {
  d = data; keep();
  const w = out().reply || d.reply || {}, yes = w.status === 'coming';
  r = { status: w.status === 'waiting' ? '' : w.status || '', coming: clamp((yes && w.coming) || d.count, 1, d.count), attending: new Set(yes && w.attending?.length ? w.attending : d.ceremonies.map((c) => c.id)), jain: (yes && w.jain) || 0, nonveg: (yes && w.nonveg) || 0 };
  fit(); step = r.status && !looking ? 'done' : 'ask'; bad = '';
}
function fit() { r.jain = clamp(r.jain, 0, r.coming); r.nonveg = clamp(r.nonveg, 0, r.coming - r.jain); }
const going = () => d.ceremonies.filter((c) => r.attending.has(c.id));

// ---------- calendar ----------
// Times have no zone on purpose: they mean the clock at the wedding.
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
function fold(line) {
  const out = []; let now = '', bytes = 0;
  for (const c of line) { const n = new TextEncoder().encode(c).length; if (bytes + n > 73) { out.push(now); now = ''; bytes = 0; } now += c; bytes += n; }
  return [...out, now].join('\r\n ');
}
const nextDay = (s) => { const [y, m, x] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, x + 1)).toISOString().slice(0, 10).replaceAll('-', ''); };
const day = (c) => c.date.replaceAll('-', ''), clock = (c) => `${day(c)}T${c.time.replace(':', '')}00`;
const later = (c, hours) => { const [h, m] = c.time.split(':').map(Number), it = h + hours; return `${it > 23 ? nextDay(c.date) : day(c)}T${String(it % 24).padStart(2, '0')}${String(m).padStart(2, '0')}00`; };
export function ics(ceremonies, title, stamp = new Date()) {
  const at = stamp.toISOString().replace(/[-:]|\.\d+/g, '');
  const events = ceremonies.filter((c) => c.date).flatMap((c) => ['BEGIN:VEVENT', `UID:${c.id}@big-fat-wedding`, `DTSTAMP:${at}`, ...(c.time ? [`DTSTART:${clock(c)}`, `DTEND:${later(c, 3)}`] : [`DTSTART;VALUE=DATE:${day(c)}`, `DTEND;VALUE=DATE:${nextDay(c.date)}`]),
    `SUMMARY:${esc(`${c.localName || c.name}, ${title}`)}`, ...(c.venue ? [`LOCATION:${esc(c.venue)}`] : []), ...(c.dress ? [`DESCRIPTION:${esc(t('Dress: {dress}', { dress: c.dress }))}`] : []), 'END:VEVENT']);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Big Fat Wedding//Wedding//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
const nameOf = (c) => ceremonyName(c);
const google = (c) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: `${nameOf(c)}, ${d.title}`, dates: c.time ? `${clock(c)}/${later(c, 3)}` : `${day(c)}/${nextDay(c.date)}`, location: c.venue || '', details: c.dress ? t('Dress: {dress}', { dress: c.dress }) : '' })}`;
const map = (c) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: c.venue })}`;

// ---------- pieces ----------
const couple = () => d.title.split(' & ');
// The day on the front: the ceremony that names the kind of wedding, or else the wedding itself.
const mainOf = () => { const kinds = d.ceremonies.map((c) => [c, sceneFor(c)]), of = (k) => kinds.find(([, s]) => s === k); return ['nikah', 'anand', 'church', 'lotus', 'register'].map(of).find(Boolean) || kinds.find(([c]) => /wedding|vivah|muhurt|kalyan|shaadi|biye|lagna/i.test(`${c.name} ${c.localName || ''}`)) || kinds.at(-1) || [null, 'mandap']; };
const LONG = { day: 'numeric', month: 'long', year: 'numeric' }, asDay = (s) => { const [y, m, x] = s.split('-').map(Number); return new Date(y, m - 1, x); };
const longDate = (s, more = { weekday: 'long' }) => dateText(asDay(s), { ...LONG, ...more }).replace(',', '');
const COLUMN = 'width:100%;max-width:640px;margin-inline:auto;padding:16px 20px 24px';
function hero(small) {
  const [c] = mainOf(), date = c?.date, left = date ? fmt.daysTo(date) : null, [one, ...two] = couple();
  return html`<header class="hero" style="text-align:center">${silk()}<div class="hero-text">
    ${small ? html`<h1 tabindex="-1">${small}</h1><p>${t('The wedding of {couple}', { couple: and(couple()) })}</p>`
    : html`<p>${t('Together with our families,')}<br>${t('we invite you to the wedding of')}</p><h1 tabindex="-1" style="margin-block:8px;overflow-wrap:anywhere;${nameSize(...couple())}">${one}${two.length > 0 && html`<br>${t('and {name}', { name: two.join(' & ') })}`}</h1>
      ${date && html`<p>${longDate(date)}</p>`}${left !== null && left >= 0 && html`<p>${left === 0 ? t('Today') : left === 1 ? t('Tomorrow') : t('{left} days to go', { left })}</p>`}`}</div></header>`;
}
// One celebration: the day large, then what, when and where. mode: 'show', 'ask' (with a yes or no button) or 'done' (with a calendar link)
function event(c, mode) {
  const on = r.attending.has(c.id), link = 'min-height:48px;display:inline-flex;align-items:center;gap:8px';
  return html`<article class="panel"><div class="flex" style="align-items:flex-start;gap:16px">${c.date && html`<span aria-hidden="true" style="flex:none;width:min-content;min-width:52px;text-align:center"><b class="num" style="display:block;font-size:var(--f36);line-height:1.05;font-weight:400">${asDay(c.date).getDate()}</b><span class="small muted">${dateText(asDay(c.date), { month: 'short' })}</span></span>`}
    <div class="grow"><h3>${nameOf(c)}</h3>${c.localName && c.localName !== c.name && html`<p class="muted">${c.name}</p>`}
      <p>${c.date ? [longDate(c.date, { weekday: 'long', year: undefined }), fmt.time(c.time)].filter(Boolean).join(', ') : t('The date is coming soon')}</p>${c.venue && html`<p>${c.venue}</p>`}${c.dress && html`<p class="muted">${t('What to wear: {dress}', { dress: c.dress })}</p>`}
      ${(c.venue || (c.date && mode === 'done')) && html`<div style="display:flex;flex-wrap:wrap;gap:0 20px;margin:2px 0 -8px">${c.venue && html`<a href="${map(c)}" target="_blank" rel="noopener noreferrer" style="${link}">${icon('pin', 20)}${t('Map')}</a>`}${c.date && mode === 'done' && html`<a href="${google(c)}" target="_blank" rel="noopener noreferrer" style="${link}">${icon('calendar', 20)}${t('Google Calendar')}</a>`}</div>`}</div></div>
      ${mode === 'ask' && html`<button class="btn wide ${on ? 'soft' : 'ghost'}" type="button" data-act="join" data-id="${c.id}" aria-pressed="${on}" style="margin-top:8px">${on && icon('check', 20)}${on ? t('We will come to this') : t('We will not come to this')}</button>`}</article>`;
}
const stepper = (key, label, hint, hi) => html`<div class="flex" style="min-height:80px"><span class="grow" id="n-${key}">${label}${hint && html`<span class="sub">${hint}</span>`}</span>
  <button class="icon-btn ghost" type="button" data-act="less" data-id="${key}" aria-label="${t('Fewer: {label}', { label })}" style="width:56px;height:56px" ${r[key] <= (key === 'coming' ? 1 : 0) && 'disabled'}>${icon('minus')}</button><output class="center num" aria-labelledby="n-${key}" style="min-width:40px;font-size:var(--f28)">${r[key]}</output>
  <button class="icon-btn ghost" type="button" data-act="more" data-id="${key}" aria-label="${t('More: {label}', { label })}" style="width:56px;height:56px" ${r[key] >= hi && 'disabled'}>${icon('plus')}</button></div>`;

// ---------- the code for the door ----------
// A picture to keep or print: names on silk, the code, and what to do. Also used for the photo sign on the tables.
export async function codePicture({ names, over, code, title, lines = [] }) {
  const W = 1080, H = 1440, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(), head = v('--disp') || 'serif', body = getComputedStyle(document.body).fontFamily;
  await Promise.all([`72px ${head}`, `600 40px ${body}`].map((f) => document.fonts.load(f).catch(() => {})));
  const write = (text, y, size, font, colour, most = W - 140) => { let px = size; do g.font = `${font.replace('SIZE', `${px}px`)}`; while (g.measureText(text).width > most && (px -= 2) > 20); g.fillStyle = colour; g.fillText(text, W / 2, y); };
  g.fillStyle = 'white'; g.fillRect(0, 0, W, H); g.textAlign = 'center';
  const cloth = g.createLinearGradient(0, 0, W, 330); cloth.addColorStop(0, v('--silk-b')); cloth.addColorStop(0.55, v('--silk-a')); cloth.addColorStop(1, v('--silk-b')); g.fillStyle = cloth; g.fillRect(0, 0, W, 330);
  g.fillStyle = v('--silk-z'); g.fillRect(0, 306, W, 3); g.fillRect(0, 326, W, 4); for (let x = 18; x < W; x += 36) { g.beginPath(); g.moveTo(x, 310); g.lineTo(x + 7, 317.5); g.lineTo(x, 325); g.lineTo(x - 7, 317.5); g.fill(); }
  write(over, 110, 34, `500 SIZE ${body}`, 'white'); write(names, 210, 82, `SIZE ${head}`, 'white');
  const grid = qrGrid(code), n = grid.length, px = Math.floor(640 / n), x0 = Math.round((W - n * px) / 2), y0 = 540;
  write(title, 440, 60, `SIZE ${head}`, 'black');
  g.fillStyle = 'black'; grid.forEach((r, y) => r.forEach((on, x) => { if (on) g.fillRect(x0 + x * px, y0 + y * px, px, px); }));
  lines.forEach((l, i) => write(l, y0 + n * px + 90 + i * 54, i ? 34 : 40, `${i ? 500 : 600} SIZE ${body}`, i ? 'dimgray' : 'black'));
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
const door = () => d.pass && html`<section class="panel plain center"><h2>${t('Your code for the door')}</h2><p class="muted">${r.coming === 1 ? t('Show this when you arrive. One code for you.') : t('Show this when you arrive. One code for all {n} of you.', { n: r.coming })}</p>
  <div style="max-width:240px;margin:16px auto 0">${qr(d.pass, { label: t('Your code for the door') })}</div><p class="small muted">${t('It opens with no signal too, from this same link.')}</p>
  <button class="btn ghost small" type="button" data-act="saveCode">${icon('download', 20)}${t('Save as a picture')}</button></section>`;

// ---------- travel ----------
const MODES = [['train', t('Train')], ['flight', t('Flight')], ['bus', t('Bus')], ['car', t('Car')], ['other', t('Other')]], modeName = (m) => MODES.find(([k]) => k === m)?.[1] || t('Journey');
const journeyLine = (leaving, day) => !day ? (leaving ? t('Leaving') : t('Arriving')) : leaving ? t('Leaving {day}', { day }) : t('Arriving {day}', { day });
function journey(it) {
  const leaving = it.way === 'leaving';
  return html`<article class="panel plain"><div class="flex" style="gap:14px;align-items:flex-start">${ui.picture(it.mode === 'train' ? 'train' : it.mode === 'flight' ? 'plane' : 'travel')}<div class="grow"><h3>${journeyLine(leaving, [it.date && longDate(it.date, { weekday: 'short', month: 'short', year: undefined }), fmt.time(it.time)].filter(Boolean).join(', '))}</h3>
      <p>${[[modeName(it.mode), it.number].filter(Boolean).join(' '), it.place].filter(Boolean).join(', ')}</p><p class="muted">${[tn('{n} person', '{n} people', it.people || 1), !it.driver && it.pickup && (leaving ? t('you asked for a drop') : t('you asked for a pickup'))].filter(Boolean).join(', ')}</p>
      ${it.driver && html`<p>${parts(leaving ? (it.vehicle ? word('{driver} will take you, {vehicle}.') : word('{driver} will take you.')) : it.vehicle ? word('{driver} will meet you, {vehicle}.') : word('{driver} will meet you.'), { driver: html`<b>${it.driver}</b>`, vehicle: it.vehicle })}</p>`}${it.late && html`<p class="muted small">${t('Not sent yet. It waits for a signal.')}</p>`}</div></div>
    ${(it.mine || it.driverPhone) && html`<div class="actions">${it.driverPhone && html`<a class="btn ghost small" href="${telHref(it.driverPhone)}">${icon('phone', 20)}${it.driver ? t('Call {name}', { name: it.driver.split(' ')[0] }) : t('Call the driver')}</a>`}${it.mine && html`<button class="btn ghost small" type="button" data-act="trip" data-id="${it.id}">${icon('edit', 20)}${t('Change')}</button>`}</div>`}</article>`;
}
function travel() {
  if (!d.trips) return false;
  const all = trips(), more = all.filter((it) => it.mine).length < 6, has = (w) => all.some((it) => (it.way === 'leaving') === (w === 'leaving'));
  return section(t('Your travel'), html`${all.length > 0 && html`<div class="stack" style="gap:12px;margin-top:12px">${all.map(journey)}</div>`}${more && html`<div class="actions" style="margin-top:12px"><button class="btn ghost small" type="button" data-act="newTrip" data-id="arriving">${icon('plus', 20)}${has('arriving') ? t('Arrival') : t('My arrival')}</button><button class="btn ghost small" type="button" data-act="newTrip" data-id="leaving">${icon('plus', 20)}${has('leaving') ? t('Return') : t('My return')}</button></div>`}`, all.length ? false : t('Coming from another town? Tell the family your train or flight, so someone can meet you.'));
}
function tripSheet(old, way) {
  const it = old || { way, mode: 'train', people: r.coming, pickup: true }, leaving = it.way === 'leaving';
  const s = sheet({ title: leaving ? t('When do you leave?') : t('When do you arrive?'), page: true, body: html`<form id="trip-f" class="form-body narrow" novalidate>
      ${looking && html`<p class="notice">${t('You are looking at your guest’s page. Nothing is sent from here.')}</p>`}
      ${ui.field({ type: 'pick', name: 'mode', label: t('How do you travel?'), value: it.mode, options: MODES })}
      <div class="two">${ui.field({ type: 'date', name: 'date', label: t('Day'), value: it.date })}${ui.field({ type: 'time', name: 'time', label: t('Time'), value: it.time, optional: true })}</div>
      ${ui.field({ type: 'text', name: 'number', label: t('Train, flight or bus number'), value: it.number, optional: true, max: 40 })}
      ${ui.field({ type: 'text', name: 'place', label: t('Station or airport'), value: it.place, optional: true, max: 160, hint: leaving ? t('Where you leave from') : t('Where you get down') })}
      ${ui.field({ type: 'count', name: 'people', label: t('How many people?'), value: it.people || 1, min: 1, max: 200 })}
      ${ui.field({ type: 'yes', name: 'pickup', label: leaving ? t('Please take us there') : t('Please meet us there'), hint: t('The family will try to send a car'), value: it.pickup })}
      ${ui.field({ type: 'long', name: 'notes', label: t('Anything the family should know'), value: it.notes, optional: true, max: 500, hint: t('Such as: my mother uses a wheelchair') })}
      ${old && html`<button class="btn danger small" type="button" data-del>${icon('trash', 20)}${t('Delete this journey')}</button>`}</form>`,
    foot: !looking && html`<button class="btn" type="submit" form="trip-f">${old ? t('Save') : t('Tell the family')}</button>` }), f = s.root.querySelector('form'), btn = s.root.querySelector('.sheet-foot .btn');
  fields.wire(f);
  const put = async (id, body, said) => {
    const o = out(); keep({ out: { ...o, trips: { ...o.trips, [id]: body } } });
    if (btn) btn.disabled = true;
    try { const ok = await flush(); s.close(); toast(ok ? said : t('Kept on this phone. It goes by itself when there is a signal.')); } catch (e) { if (btn) btn.disabled = false; if (!showErrors(f, e.fields)) toast(e.message); }
    refresh();
  };
  f.addEventListener('submit', (e) => {
    e.preventDefault(); e.stopPropagation(); if (looking || btn.disabled) return;
    const v = Object.fromEntries(['mode', 'date', 'time', 'number', 'place', 'people', 'pickup', 'notes'].map((k) => [k, fields.value(f, k) ?? null]));
    if (!v.date) return showErrors(f, { date: t('Please choose the day') });
    put(old?.id || crypto.randomUUID?.() || uuid(), { ...v, people: Math.max(1, Number(v.people) || 1), way: it.way }, t('Thank you. The family can see your journey now.'));
  });
  f.querySelector('[data-del]')?.addEventListener('click', () => { if (!looking) put(old.id, null, t('Journey deleted')); });
}
const uuid = () => ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const section = (title, inside, sub) => html`<section><h2>${title}</h2>${sub && html`<p class="muted" style="margin-top:4px">${sub}</p>`}${inside}</section>`;
const events = (all, mode) => html`<div class="stack" style="margin-top:12px;gap:12px">${all.map((c) => event(c, mode))}</div>`;

function ask() {
  const one = d.count === 1, yes = r.status === 'coming', many = d.ceremonies.length > 1;
  const pick = (v, title, sub, pic) => html`<button class="pick" type="button" data-act="answer" data-id="${v}" aria-pressed="${r.status === v}" style="min-height:80px">${ui.picture(pic)}<span class="grow"><b>${title}</b>${sub}</span></button>`;
  return html`${hero()}<main style="${COLUMN};gap:32px">
    ${looking && html`<p class="notice">${t('This is the page {guest} will see. You can try it. Nothing is sent from here.', { guest: d.guest })}</p>`}
    <section style="text-align:center"><p>${t('Dear {guest},', { guest: d.guest })}</p><h2 id="q">${one ? t('will you join us?') : t('will you all join us?')}</h2>
      <div class="stack" style="gap:12px;margin-top:20px;text-align:left" role="group" aria-labelledby="q">${pick('coming', one ? t('Yes, I will come') : t('Yes, we will come'), t('So happy to join you'), 'heart')}${pick('not coming', one ? t('Sorry, I cannot come') : t('Sorry, we cannot come'), t('With love and good wishes'), 'close')}</div></section>
    ${yes && html`${!one && section(t('How many people?'), html`<div class="panel" style="padding-block:4px;margin-top:16px">${stepper('coming', t('People coming'), false, d.count)}</div>`, t('This invitation is for up to {count} people. For more, please call the family.', { count: d.count }))}
      ${many && section(one ? t('What will you come to?') : t('What will you all come to?'), events(d.ceremonies, 'ask'), t('Tap the button if you will miss one.'))}
      ${section(t('Food'), one ? html`<div style="margin-top:16px">${ui.tabs([['veg', t('Veg')], ['jain', t('Jain')], ['nonveg', t('Non-veg')]], r.jain ? 'jain' : r.nonveg ? 'nonveg' : 'veg', 'food', { label: t('Food') })}</div>` : html`<div class="panel" style="padding-block:4px;margin-top:16px">${stepper('jain', t('Jain meals'), t('No onion, garlic or roots'), r.coming - r.nonveg)}<hr>${stepper('nonveg', t('Non-veg meals'), t('Where the family is serving it'), r.coming - r.jain)}</div>`, one ? t('Tell us what you eat.') : t('Everyone gets veg food unless you tell us here.'))}`}
    ${bad && html`<p class="notice bad" role="alert">${bad}</p>`}
    ${!(yes && many) && (d.ceremonies.length ? section(many ? t('The celebrations') : t('The celebration'), events(d.ceremonies, 'show')) : html`<p class="notice center">${t('The family will share the dates and places soon. This link will show them.')}</p>`)}
    ${r.status && !looking && html`<div class="foot-bar"><button class="btn wide" type="button" data-act="send" ${sending && 'disabled'}>${sending ? t('Sending') : html`${icon('send', 20)}${one ? t('Send my reply') : t('Send our reply')}`}</button></div>`}</main>`;
}
function done() {
  const yes = r.status === 'coming', to = going(), dated = to.some((c) => c.date && fmt.daysTo(c.date) >= 0), food = [r.jain && t('{n} Jain', { n: r.jain }), r.nonveg && t('{n} non-veg', { n: r.nonveg })].filter(Boolean), one = d.count === 1;
  const late = !!out().reply, near = dated && to.some((c) => c.date && Math.abs(fmt.daysTo(c.date)) <= 1);   // on the day the code comes first
  return html`${hero(late ? t('Your reply is ready to go') : yes ? t('Thank you! See you there') : t('Thank you for telling us'))}<main style="${COLUMN};gap:32px">
    ${late ? html`<p class="notice flex" role="status" style="background:var(--due);color:var(--due-text)">${icon('offline', 22)}<span class="grow">${t('There is no signal. Your reply is safe on this phone, but the family cannot see it yet. Keep this page open, or open it again when you have a signal, and it goes by itself.')}</span></p>` : away && html`<p class="notice flex" role="status">${icon('offline', 22)}<span class="grow">${t('There is no signal. This is what we knew the last time you opened it.')}</span></p>`}
    ${near && door()}
    <section class="center"><p>${t('Dear {guest},', { guest: d.guest })}</p>
      ${yes ? html`<p>${one ? t('we are so happy you are coming.') : late ? html`${tn('{n} person will come.', '{n} people will come.', r.coming)}` : html`${tn('we have saved seats for {n} person.', 'we have saved seats for {n} people.', r.coming)}`}</p>${food.length > 0 && html`<p class="muted">${r.jain + r.nonveg === 1 ? t('{food} meal. Veg food for everyone else.', { food: and(food) }) : t('{food} meals. Veg food for everyone else.', { food: and(food) })}</p>`}` : html`<p>${t('we will miss you. Please keep the couple in your prayers.')}</p>`}</section>
    ${yes && dated && html`<button class="btn wide" type="button" data-act="calendar">${icon('calendar', 22)}${t('Add to my calendar')}</button>`}
    ${yes && to.length > 0 && section(t('Where and when'), events(to, 'done'))}
    ${yes && travel()}
    ${yes && !near && door()}
    <section class="center"><p class="muted">${t('Plans changed? You can change your reply any time with this same link.')}</p><button class="btn ghost wide" type="button" data-act="change">${icon('edit', 20)}${one ? t('Change my reply') : t('Change our reply')}</button></section></main>`;
}
const wrong = (title, text) => html`<main style="${COLUMN};padding-top:24px"><h1 class="sr" tabindex="-1">${t('Your invitation')}</h1>${ui.empty({ picture: 'cards', title, text })}</main>`;
const up = () => setTimeout(() => { window.scrollTo(0, 0); document.querySelector('#page h1')?.focus({ preventScroll: true }); }, 60);

// The silk the couple chose. An older server sends only the colours of their tradition.
const worn = () => (isLook(d.theme) ? d.theme : (d.theme && readColours(d.theme)?.colours) || (!d.theme ? 'peacock' : d.colours || 'peacock'));

export default {
  title: () => d ? t('Wedding of {couple}', { couple: and(couple()) }) : t('Your invitation'),
  async render(params) {
    if (!params.token) return wrong(t('This link is not complete'), t('Please open the full link from your message, or ask the family to send it again.'));
    if (token !== params.token || !d || looking !== !!params.q?.look) {
      d = null; token = params.token; looking = !!params.q?.look;
      away = false;
      try { start(await api('GET', url())); if (waits()) setTimeout(sendLater, 300); } catch (e) {
        const was = e.status === 0 && !looking && kept();
        if (was) { away = true; start(was.d); } else if (e.status !== 404) throw e; else return wrong(t('We could not find this invitation'), t('The link may be old. Please ask the family to send it again.'));
      }
    }
    return step === 'done' ? done() : ask();
  },
  after() {
    if (d) applyTheme(worn());
    clearInterval(timer);
    timer = setInterval(() => { if (!location.pathname.startsWith('/rsvp/')) return clearInterval(timer); if (document.visibilityState === 'visible') sendLater(); }, 20000);
  },
  actions: {
    answer: (el) => { r.status = el.dataset.id; bad = ''; if (r.status === 'coming') setTimeout(() => document.querySelectorAll('#page main>section')[1]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 120); },
    join: (el) => { const id = el.dataset.id; if (!r.attending.delete(id)) r.attending.add(id); bad = ''; },
    less: (el) => { const k = el.dataset.id; r[k] = Math.max(k === 'coming' ? 1 : 0, r[k] - 1); fit(); },
    more: (el) => { const k = el.dataset.id; r[k] = Math.min(k === 'coming' ? d.count : r.coming - (k === 'jain' ? r.nonveg : r.jain), r[k] + 1); },
    food: (el) => { r.jain = +(el.dataset.id === 'jain'); r.nonveg = +(el.dataset.id === 'nonveg'); },
    async send() {
      const yes = r.status === 'coming';
      if (looking || sending) return;
      if (yes && d.ceremonies.length && !r.attending.size) { bad = t('Please choose at least one celebration, or tap "cannot come" at the top.'); return; }
      bad = '';
      keep({ out: { ...out(), reply: yes ? { status: r.status, coming: r.coming, attending: [...r.attending], jain: r.jain, nonveg: r.nonveg } : { status: r.status, coming: 0, attending: [], jain: 0, nonveg: 0 } } });
      refresh();
      try { await flush(); start(d); step = 'done'; up(); } catch (e) { bad = Object.values(e.fields || {})[0] || e.message; }
    },
    newTrip: (el) => tripSheet(null, el.dataset.id), trip: (el) => tripSheet(trips().find((it) => it.id === el.dataset.id)),
    saveCode: async () => { const c = mainOf()[0]; await shareImage(await codePicture({ over: t('The wedding of'), names: and(couple()), code: d.pass, title: d.guest, lines: [t('Show this at the door'), [c?.date && longDate(c.date), c?.venue].filter(Boolean).join(', ')].filter(Boolean) }), '', 'wedding-door-code.png'); },
    change: () => { step = 'ask'; up(); },
    calendar: () => {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([ics(going(), and(couple()))], { type: 'text/calendar;charset=utf-8' })), download: 'wedding.ics' });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    },
  },
};
