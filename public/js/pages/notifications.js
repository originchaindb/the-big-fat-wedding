// The inbox behind the bell, and what we may tell this person about.
import { dateText, t } from '../i18n.js';
import { S, api, bus, canEdit, canMoney, ensure, fmt, go, html, icon, officiant, refresh, spot, store, toast, ui, useWedding } from '../core.js';
import { pushState, setPushOn, turnOff, turnOn } from '../push.js';

const PICTURE = { assigned: 'my', done: 'checklist', due: 'calendar', ceremony: 'ceremonies', payment: 'payments', visit: 'dress', rsvp: 'guests', comment: 'notes', joined: 'family', move: 'move', moved: 'devices', remind: 'notifications', guest_photo: 'photos', guest_photo_asked: 'photos', trip: 'travel' };
const KINDS = [
  ['assigned', t('A task is given to me'), '', () => true], ['due', t('Things to do'), t('Each morning at 9: today, tomorrow and late'), () => true],
  ['ceremony', t('Ceremonies'), t('The day before, and 2 hours before'), () => true], ['comment', t('Someone writes about my task'), '', () => true],
  ['done', t('A task is finished'), '', () => S.role === 'owner'], ['rsvp', t('Guests reply'), t('Once a day, at 7 in the evening'), canEdit],
  ['payment', t('Payments'), t('3 days before and 1 day before'), canMoney], ['visit', () => ({ Purohit: t('Fittings and Purohit'), Qazi: t('Fittings and Qazi'), Granthi: t('Fittings and Granthi'), Priest: t('Fittings and Priest'), Monk: t('Fittings and Monk') })[officiant()] || t('Fittings and Officiant'), t('The day before'), canEdit], ['guest_photo', t('Guests add photos'), '', canEdit], ['trip', t('Guests send their travel plans'), '', canEdit], ['joined', t('Someone joins the plan'), '', () => S.role === 'owner'],
];
let all = null, more = false, failed = null, fresh = new Set(), at = null, loading = null, unread = 0, dropped = new Map();
const KEPT = () => `notices:${S.user?.id}`;
bus.addEventListener('signedout', () => { all = null; at = null; for (const k of Object.keys(localStorage)) if (k.startsWith('notices:')) store.set(k, null); });

async function load(older) {
  try {
    const r = await api('GET', `/notices${older ? `?before=${all.at(-1).created}` : ''}`), got = r.notices.filter((n) => !dropped.has(n.id));
    all = older ? [...all, ...got] : got; more = r.more; failed = null; unread = S.unread; setPushOn(r.push.on);
    for (const n of got) if (!n.seen) fresh.add(n.id);
    if (!older) store.set(KEPT(), JSON.stringify(all.slice(0, 40)));
    if (got.some((n) => !n.seen) && document.visibilityState === 'visible') api('POST', '/notices/seen', { ids: got.filter((n) => !n.seen).map((n) => n.id) }).then((x) => { S.unread = unread = x.unread; refresh(); }).catch(() => {});
  } catch (e) {
    if (!all) try { all = JSON.parse(store.get(KEPT())); } catch { /* nothing kept */ }
    if (!all) failed = e;
  }
}
// What was dropped goes for good once the Undo has passed.
const forget = (id) => { clearTimeout(dropped.get(id)); return api('DELETE', '/notices', { ids: [id] }).then(() => dropped.delete(id)).catch(() => {}); };
addEventListener('pagehide', () => { for (const id of dropped.keys()) forget(id); });

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && location.pathname === '/notifications') { at = null; refresh(); } });

const dayKey = (t_) => new Date(t_).toLocaleDateString('en-CA');
const dayName = (key) => { const d = -fmt.daysTo(key); return d === 0 ? t('Today') : d === 1 ? t('Yesterday') : fmt.date(key); };
const time = (t_) => dateText(new Date(t_), { hour: 'numeric', minute: '2-digit' });
function line(n) {
  const w = S.weddings.length > 1 && S.weddings.find((x) => x.id === n.wid);
  return html`<li class="flex">${ui.row({ title: n.title, sub: html`${n.text}<span class="chips" style="margin-top:2px;align-items:center">${n.move ? ui.chip(t('Answer now'), 'accent') : fresh.has(n.id) && html`<b class="t-accent">${t('New')}</b>`}<span>${time(n.created)}${w && `, ${w.title}`}</span></span>`, lead: spot(PICTURE[n.type] || 'notifications'), ...(n.href ? { act: 'open', id: n.id } : {}) })}<button class="icon-btn" type="button" data-act="drop" data-id="${n.id}" aria-label="${t('Remove: {name}', { name: n.title })}">${icon('close', 20)}</button></li>`;
}
function phone() {
  const s = pushState(), box = (title, text, foot) => html`<section class="panel"><h2>${title}</h2><p>${text}</p>${foot}</section>`;
  if (s === 'ask') return box(t('Get reminders here'), t('You get a message even when The Big Fat Wedding is closed.'), html`<button class="btn wide" type="button" data-act="on">${icon('bell', 20)}${t('Turn on')}</button>`);
  if (s === 'blocked') return box(t('Messages are blocked'), t('Your phone does not let us send messages. Open the settings of your phone or browser, find The Big Fat Wedding, and allow notifications.'), '');
  if (s === 'install') return box(t('Reminders on this iPhone'), t('In Safari, tap Share, then Add to Home Screen. Open The Big Fat Wedding from there and turn reminders on.'), '');
  if (s === 'on') return box(t('Reminders are on'), t('This phone gets a message even when The Big Fat Wedding is closed.'), html`<div class="chips"><button class="btn small ghost" type="button" data-act="test">${t('Send a test')}</button><button class="btn small ghost" type="button" data-act="off">${t('Turn off')}</button></div>`);
  return '';
}
const choices = () => html`<section><h2>${t('What we tell you')}</h2><div class="panel plain">${KINDS.filter((k) => k[3]()).map(([key, name, sub]) => html`<label class="check"><span>${typeof name === 'function' ? name() : name}${sub && html`<span class="sub">${sub}</span>`}</span><input class="switch" type="checkbox" data-change="kind" data-id="${key}" ${S.prefs[`n_${key}`] !== false && html`checked`}></label>`)}</div>
  <p class="muted">${t('Your phone stays quiet from 9:30 at night to 8 in the morning, and gets at most 5 messages a day. A new phone that wants to open your plan is always told at once.')}</p></section>`;

export default {
  title: t('Reminders'),
  async render(params) {
    // Read again when the page opens, and when the bell counts something new.
    if (at !== params || (S.unread > unread && !loading)) { if (at !== params) fresh = new Set(); at = params; loading = load().finally(() => { loading = null; refresh(); }); }
    if (!all && loading) await loading;
    const top = ui.head({ title: t('Reminders'), sub: t('News from your plan'), back: '/' });
    if (failed && !all) return html`${top}<main>${ui.error({ text: failed.message, act: 'again' })}</main>`;
    const days = Map.groupBy(all, (n) => dayKey(n.created));
    return html`${top}<main><div class="cols"><div>${pushState() === 'ask' && phone()}${all.length ? [...days].map(([key, ns]) => html`<section><h2>${dayName(key)}</h2><ul class="list">${ns.map(line)}</ul></section>`) : ui.empty({ picture: 'notifications', title: t('Nothing new'), text: t('When someone gives you a task, or a day comes near, it shows here.') })}
      ${more && html`<button class="btn ghost" type="button" data-act="older">${t('Show older ones')}</button>`}</div><div>${pushState() !== 'ask' && phone()}${choices()}</div></div></main>`;
  },
  async after(root, params) {
    const id = params.q?.open;
    if (!id || params.opened) return;
    params.opened = true;   // came from a message on the lock screen
    if (loading) await loading;
    const n = all?.find((x) => x.id === id);
    if (n?.href && at === params) await open(n, true); else refresh();
  },
  actions: {
    open: (el) => open(all.find((n) => n.id === el.dataset.id)),
    async again() { failed = null; await load(); },
    async older() { await load(true); if (failed) toast(failed.message); },
    drop(el) {
      const id = el.dataset.id, i = all.findIndex((n) => n.id === id), n = all[i];
      all = all.filter((x) => x !== n);
      dropped.set(id, setTimeout(() => forget(id), 9500));
      toast(t('Removed'), { undo() { clearTimeout(dropped.get(id)); if (!dropped.delete(id)) return; all = [...all, n].sort((a, b) => b.created - a.created); refresh(); } });
    },
    on: () => turnOn(), off: () => turnOff(),
    async test() { await api('POST', '/push/test'); toast(t('Sent. It should appear in a few seconds.')); },
    async kind(el) {
      const key = `n_${el.dataset.id}`, was = S.prefs[key];
      S.prefs = { ...S.prefs, [key]: el.checked ? undefined : false };
      try { S.prefs = (await api('PATCH', '/account', { prefs: { [key]: el.checked ? null : false } })).prefs; } catch (e) { S.prefs = { ...S.prefs, [key]: was }; throw e; }
    },
  },
};
async function open(n, replace) {
  if (!n?.href) return;
  if (n.wid && n.wid !== S.wid) {
    if (!S.weddings.some((w) => w.id === n.wid)) return toast(t('This plan is no longer shared with you.'));
    useWedding(n.wid); await ensure();
  }
  go(n.href, { replace });
}
