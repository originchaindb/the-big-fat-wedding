// Welcoming guests at the door: scan their code or find their name, say how many came, and see the count for the caterer.
// Works with no signal: the list stays on this phone, every check-in is kept here first, and goes out when the signal is back.
import { ApiError, S, api, brief, chosenIn, canEdit, ceremonyName, fields, fmt, get, html, icon, list, openAdd, refresh, sheet, store, toast, ui, whatsapp } from '../core.js';
import { numberText, parts, t, tn } from '../i18n.js';
import { byName, countBox, people, plainText, SIDE, tableOf } from './guests.js';
import { ordered } from './tasks.js';

const PAGE = 60, view = { cer: '', show: 'left', q: '', max: PAGE };
let wid = null, d = null, away = false, sending = false, asking = null;   // d: {guests, arrivals, counts}, as the server last said

// ---------- what is kept on this phone (sign out removes every key that starts with "draft:", but never a check-in that was not sent) ----------
const key = (what) => `${what === 'box' ? 'door:box' : `draft:door-${what}`}:${S.wid}:${S.user?.id}`;
const read = (what, none) => { try { return JSON.parse(store.get(key(what))) ?? none; } catch { return none; } };
const box = () => read('box', []);   // check-ins that have not been sent: [{guest, ceremony, n, at}]
const setBox = (all) => store.set(key('box'), all.length ? JSON.stringify(all) : null);
const same = (a, b) => a.guest === b.guest && a.ceremony === b.ceremony;
// The newest one counts for each guest and ceremony, the same rule the server has.
function join(...lists) {
  const out = new Map();
  for (const a of lists.flat()) { const k = `${a.guest} ${a.ceremony}`, was = out.get(k); if (!was || Number(a.at) >= Number(was.at)) out.set(k, a); }
  return [...out.values()];
}
const hold = (next) => { d = next; store.set(key('list'), JSON.stringify(d)); };
// With no signal and nothing kept yet, planners still have the guest list itself.
const fromPlan = () => ({ guests: list('guest').map((g) => ({ id: g.id, ...g.data })), arrivals: Object.entries(S.arrivals || {}).flatMap(([guest, by]) => Object.entries(by).map(([ceremony, n]) => ({ guest, ceremony, n, at: 0 }))) });

function load() {
  return asking ||= (async () => {
    const mine = S.wid;
    try {
      const r = await api('GET', `/weddings/${mine}/checkin`);
      if (mine === S.wid) { hold({ guests: r.guests, arrivals: r.arrivals }); away = false; refresh(); }
    } catch (e) { if (e.status !== 0) throw e; away = true; if (!d) d = fromPlan(); refresh(); } finally { asking = null; }
  })();
}
async function flush() {
  if (sending || !S.wid || !S.user || !box().length) return;
  sending = true;
  const mine = S.wid, send = box().slice(0, 200);
  try {
    const r = await api('POST', `/weddings/${mine}/checkin`, { entries: send });
    if (mine !== S.wid) return;
    setBox(box().filter((e) => !send.some((s) => same(s, e) && s.at === e.at))); away = false;
    if (d) hold({ ...d, arrivals: join(d.arrivals, r.arrivals || [], send.filter((_, i) => !(r.skipped || []).some((x) => x.index === i))) });
    if (r.skipped?.length) toast(tn('{n} check-in could not be saved. Someone may have deleted the guest or the ceremony.', '{n} check-ins could not be saved. Someone may have deleted the guest or the ceremony.', r.skipped.length));
  } catch (e) {
    if (e.status === 0) away = true;
    else if (e.status === 403 || e.status === 404) { setBox([]); toast(e.message); }   // no longer allowed at the door
    else if (e.status !== 401) console.warn('Check-in:', e.message);
  } finally { sending = false; refresh(); }
  if (!away && box().length && S.wid === mine) setTimeout(flush, 1500);
}
addEventListener('online', () => setTimeout(flush, 800));
setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 20000);   // also from other pages, so nothing stays behind

// ---------- counting ----------
const size = (g) => g.count || 1, expects = (g) => (g.status === 'coming' ? g.coming ?? size(g) : size(g));
const going = (g, c) => g.status === 'coming' && (g.attending?.length ? g.attending : g.invited || []).includes(c);
const came = () => { const m = new Map(); for (const a of join(d.arrivals, box())) if (a.n > 0) m.set(`${a.guest} ${a.ceremony}`, a); return m; };
function numbers(c, here) {
  const out = { expected: 0, families: 0, here: 0, hereFamilies: 0, left: 0 };
  for (const g of d.guests) { const a = here.get(`${g.id} ${c}`), yes = going(g, c); if (yes) { out.expected += expects(g); out.families++; if (!a) out.left += expects(g); } if (a) { out.here += a.n; out.hereFamilies++; } }
  return out;
}
function choices(here) {
  const all = ordered().map((c) => ({ c, n: numbers(c.id, here) })), some = all.filter((x) => x.n.expected || x.n.here || x.c.date === fmt.today());
  return some.length ? some : all;
}
function pick(all) {
  if (all.some((x) => x.c.id === view.cer)) return view.cer;
  const today = all.filter((x) => x.c.date === fmt.today() && !x.c.done), next = all.filter((x) => x.c.date && x.c.date >= fmt.today() && !x.c.done);
  return (today.sort((a, b) => b.n.expected - a.n.expected)[0] || next[0] || all[0])?.c.id || '';
}
const clock = (at) => { const it = new Date(Number(at)); return Number(at) > 0 && !Number.isNaN(+it) ? fmt.time(`${String(it.getHours()).padStart(2, '0')}:${String(it.getMinutes()).padStart(2, '0')}`) : ''; };

// ---------- checking in ----------
function put(g, n) {
  const c = view.cer, was = join(d.arrivals, box()).find((a) => a.guest === g.id && a.ceremony === c), e = { guest: g.id, ceremony: c, n, at: Math.max(Date.now(), Number(was?.at || 0) + 1) };
  setBox([...box().filter((x) => !same(x, e)), e]); navigator.vibrate?.(15); refresh(); flush();
  return () => put(g, was?.n || 0);
}
const said = (g, n) => tn('{name}: {n} person is here', '{name}: {n} people are here', n, { name: g.name });
// Asks how many came. Answers with the number, or null when closed.
const count = (g, over) => new Promise((done) => {
  const c = view.cer, a = came().get(`${g.id} ${c}`), n = expects(g), full = canEdit() ? get(g.id) : null, it = full && tableOf(full); let out = null;
  const facts = [[SIDE[g.side], g.group].filter(Boolean).join(', '), it && t('Seat them at {name}', { name: it.name }), full?.room && t('Room: {room}', { room: full.room })].filter(Boolean);
  const s = sheet({ title: g.name, body: html`<form id="door-f" class="stack" novalidate><div><p>${a ? clock(a.at) ? t('{people} already here, since {time}.', { people: people(a.n), time: clock(a.at) }) : t('{people} already here.', { people: people(a.n) }) : going(g, c) ? t('{people} expected.', { people: people(n) }) : g.status === 'not coming' ? t('They said they cannot come. You can still welcome them.') : g.status === 'coming' ? t('They are not on the list for {ceremony}. You can still welcome them.', { ceremony: ceremonyName(get(c)) }) : t('They have not replied yet. You can still welcome them.')}</p>${facts.map((f) => html`<p class="muted">${f}</p>`)}</div>
      ${ui.field({ type: 'count', name: 'n', label: t('How many people are here?'), value: a?.n ?? n, min: 1, max: 200 })}</form>`,
    foot: html`${a && html`<button class="btn ghost" type="button" data-none>${t('Not here')}</button>`}<button class="btn" type="submit" form="door-f">${icon('check', 20)}${a ? t('Save') : t('Check in')}</button>` });
  fields.wire(s.root);
  s.root.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const v = Math.round(Number(fields.value(s.root, 'n'))); if (v >= 1 && v <= 200) { out = v; s.close(); } });
  s.root.querySelector('[data-none]')?.addEventListener('click', () => { out = 0; s.close(); });
  s.root.addEventListener('close', (e) => { if (e.target !== s.root) return; if (out !== null) { const undo = put(g, out); if (!over) toast(out ? said(g, out) : t('{name} is not checked in now', { name: g.name }), { undo }); } done(out); });
});
const strip = (s) => String(s || '').trim().replace(/^AR1\./, '');
async function scanned(text) {
  if (!/^AR1\./.test(String(text).trim())) return { ok: false, title: t('This is not a guest’s code'), text: t('Ask them to open their invitation link and show the code there.') };
  const find = () => d.guests.find((g) => g.pass && strip(g.pass) === strip(text));
  let g = find();
  if (!g && !away) { await load().catch(() => {}); g = find(); }
  if (!g) return { ok: false, title: t('We do not know this code'), text: away ? t('There is no signal, so this phone may not have it yet. Find them by name.') : t('It may be from another wedding. Find them by name.') };
  if (expects(g) === 1 && going(g, view.cer) && !came().get(`${g.id} ${view.cer}`)) { put(g, 1); return { ok: true, title: g.name, text: t('Checked in.') }; }
  const n = await count(g, true);
  return n === null ? { ok: false, title: g.name, text: t('Nothing was changed.') } : { ok: true, title: g.name, text: n ? t('{people} checked in.', { people: people(n) }) : t('Not checked in now.') };
}

// ---------- the page ----------
function shown(here) {
  const c = view.cer, words = plainText(view.q).split(/\s+/).filter(Boolean), at = (g) => here.get(`${g.id} ${c}`);
  if (words.length) return d.guests.filter((g) => { const it = plainText(`${g.name} ${g.group || ''}`); return words.every((w) => it.includes(w)); }).sort((a, b) => going(b, c) - going(a, c) || byName(a, b));
  if (view.show === 'here') return d.guests.filter(at).sort((a, b) => Number(at(b).at) - Number(at(a).at));
  return d.guests.filter((g) => (view.show === 'left' ? going(g, c) && !at(g) : at(g) || g.invited?.includes(c))).sort(byName);
}
function line(g, here) {
  const c = view.cer, a = here.get(`${g.id} ${c}`), yes = going(g, c), n = expects(g);
  const sub = a ? [clock(a.at) ? t('Here since {time}', { time: clock(a.at) }) : t('Here'), yes && a.n !== n && t('{n} expected', { n })] : [yes ? t('{n} expected', { n }) : g.status === 'not coming' ? t('Said they cannot come') : g.status === 'coming' ? t('Not on the list for this one') : t('No reply yet'), g.group || SIDE[g.side]];
  return html`<li class="flex">${ui.row({ lead: countBox(a ? a.n : n, a ? 'ok' : yes ? 'due' : 'soft'), title: g.name, sub: sub.filter(Boolean).join(', '), right: a ? ui.chip(t('Here'), 'leaf') : null, act: 'open', id: g.id })}${!a && html`<button class="btn soft small" type="button" data-act="all" data-id="${g.id}" aria-label="${g.name}: ${n === 1 ? t('is here') : t('all {n} are here', { n })}">${n === 1 ? t('Here') : t('All here')}</button>`}</li>`;
}
const caterer = () => list('vendor').filter((v) => v.category === 'Catering' && v.status !== 'looking' && (v.whatsapp || v.phone)).sort((a, b) => !!b.ceremonies?.includes(view.cer) - !!a.ceremonies?.includes(view.cer))[0];
let timer;
export default {
  title: t('Guest check-in'),
  async render() {
    if (wid !== S.wid) { wid = S.wid; d = read('list', null); Object.assign(view, { cer: brief.get('door') || '', show: 'left', q: '', max: PAGE }); if (d) load().catch((e) => { if (e.status === 403) { store.set(key('list'), null); d = null; wid = null; } toast(e.message); }); }
    if (!d) await load();
    const here = came(), all = choices(here), head = (sub) => ui.head({ title: t('Check-in'), sub });
    if (!all.length || !d.guests.length) return html`${head('')}<main>${ui.empty({ picture: 'checkin', title: all.length ? t('No guests yet') : t('No ceremonies yet'), text: all.length ? t('When families say they are coming, you can welcome them here on the day.') : t('Add a ceremony first. Then you can welcome guests to it here.'), action: canEdit() && (all.length ? { label: t('Add a guest'), act: 'add' } : { label: t('See ceremonies'), href: '/ceremonies' }) })}</main>`;
    view.cer = pick(all);
    const { c, n } = all.find((x) => x.c.id === view.cer), waiting = box().length, rows = shown(here), q = view.q.trim(), codes = d.guests.some((g) => g.pass);
    const tell = { left: [t('Everyone is here'), t('Every family that said yes has come.')], here: [t('No one is here yet'), t('Scan a code, or tap a name when they come.')], all: [t('No one is invited to this yet'), t('Invite guests to this ceremony first.')] }[view.show];
    return html`${head([ceremonyName(c), fmt.date(c.date), fmt.time(c.time)].filter(Boolean).join(', '))}<main>
      ${all.length > 1 && ui.which(t('Which ceremony?'), all.map((x) => [x.c.id, ceremonyName(x.c)]), view.cer, 'cer')}
      ${(away || waiting > 0) && html`<p class="notice flex" role="status" style="background:var(--due);color:var(--due-text)">${icon('offline', 22)}<span class="grow">${waiting ? tn('{n} check-in is safe on this phone and will be sent by itself when there is a signal.', '{n} check-ins are safe on this phone and will be sent by themselves when there is a signal.', waiting) : t('There is no signal. You can go on: everything is kept on this phone and sent later.')}</span></p>`}
      <div class="cols"><div>
        <section class="panel" aria-label="${t('Count')}"><p>${parts('{count} of {expected} expected are here', { count: html`<b class="num" style="font-size:var(--f44);line-height:1;font-weight:400">${numberText(n.here)}</b>`, expected: n.expected })}</p>${ui.bar(n.expected ? (n.here / n.expected) * 100 : 0)}
          <p class="muted small">${tn('{came} of {n} family came', '{came} of {n} families came', Math.max(n.families, n.hereFamilies), { came: n.hereFamilies })}${n.left ? `, ${t('{people} still to come', { people: people(n.left) })}` : ''}</p>
          <button class="btn ghost small wide no-print" type="button" data-act="tell">${icon('chat', 20)}${caterer() ? t('Send the count to the caterer') : t('Send the count')}</button></section>
        <div class="field"><label for="door-q">${t('Find a guest by name')}</label><div class="search">${icon('search')}<input type="search" id="door-q" data-change="find" value="${view.q}" autocomplete="off" enterkeyhint="search"></div></div>
        ${!q && ui.tabs([['left', t('To come')], ['here', t('Here')], ['all', t('All')]], view.show, 'show')}
        ${rows.length ? html`<ul class="list" aria-label="${t('Guests')}">${rows.slice(0, view.max).map((g) => line(g, here))}</ul>${rows.length > view.max && html`<button class="btn ghost" type="button" data-act="more">${t('Show {min} more', { min: Math.min(PAGE, rows.length - view.max) })}</button>`}` : ui.empty({ picture: q ? 'guests' : 'checkin', title: q ? t('No one with that name') : tell[0], text: q ? t('Try a shorter part of the name.') : tell[1] })}
        ${canEdit() && (q || view.show === 'all') && html`<button class="btn link" type="button" data-act="add">${icon('plus', 20)}${t('Add a guest who is not on the list')}</button>`}
      </div>${all.length > 1 && html`<div><section><h2>${t('Every ceremony')}</h2><ul class="list">${all.map((x) => html`<li>${ui.row({ title: ceremonyName(x.c), sub: [fmt.date(x.c.date), fmt.time(x.c.time)].filter(Boolean).join(', '), right: t('{here} of {expected}', { here: x.n.here, expected: x.n.expected }), act: 'cer', id: x.c.id })}</li>`)}</ul></section></div>`}</div>
      ${codes && html`<div class="foot-bar"><button class="btn" type="button" data-act="scan">${icon('qr', 22)}${t('Scan a guest’s code')}</button></div>`}</main>`;
  },
  after() {   // other phones at the other doors count too
    clearInterval(timer);
    timer = setInterval(() => { if (location.pathname !== '/checkin') return clearInterval(timer); if (document.visibilityState === 'visible' && !sending) load().catch(() => {}); }, 15000);
  },
  actions: {
    cer: (el) => { view.cer = chosenIn(el); brief.set('door', view.cer); view.max = PAGE; scrollTo(0, 0); },
    show: (el) => { view.show = el.dataset.id; view.max = PAGE; }, more: () => { view.max += PAGE; },
    find: (el) => { view.q = el.value; view.max = PAGE; },
    open: (el) => { count(d.guests.find((g) => g.id === el.dataset.id)); },
    all: (el) => { const g = d.guests.find((x) => x.id === el.dataset.id), n = expects(g), undo = put(g, n); toast(said(g, n), { undo }); },
    add: () => openAdd('guest', view.cer ? { status: 'coming', invited: [view.cer] } : {}),
    tell: () => { const c = get(view.cer), n = numbers(view.cer, came()), v = caterer(); whatsapp(v?.whatsapp || v?.phone || '', `*${ceremonyName(c)}*, ${fmt.time(new Date().toTimeString().slice(0, 5))}\n${t('{people} here now.', { people: people(n.here) })}\n${n.left ? t('{expected} expected, about {left} still to come.', { expected: n.expected, left: n.left }) : t('{expected} expected.', { expected: n.expected })}`); },
    scan: async () => {
      let m; try { m = await import('../scan.js'); } catch { throw new ApiError(t('The scanner did not open. Please find the guest by name.'), 0); }
      await m.scan({ title: t('Scan a guest’s code'), hint: t('Welcome to {ceremony}. Hold the phone over the code.', { ceremony: ceremonyName(get(view.cer)) }), many: true, onCode: scanned });
    },
  },
};
