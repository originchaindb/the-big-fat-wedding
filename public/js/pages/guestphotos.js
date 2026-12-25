// Photos from guests. The admin turns a QR code on and prints it; the family looks at what comes in and shows or hides it.
import { chosenIn, API_BASE, ApiError, S, api, avatar, canEdit, ceremonyName, confirmSheet, copy, fields, fmt, get, html, icon, refresh, report, shareImage, sheet, store, toast, ui, whatsapp } from '../core.js';
import { dateText, listText, t, tn } from '../i18n.js';
import { qr } from './move.js';
import { codePicture } from './rsvp.js';
import { ordered } from './tasks.js';

const and = (names) => listText(names.filter(Boolean));
const view = { tab: '', chosen: false, at: 'all', max: 48 };
let wid = null, d = null, away = false, asking = null, timer, sign = null;   // d: {links, photos, senders, left}; sign: the picture being printed
const admin = () => S.role === 'owner', key = () => `draft:guest-photos:${S.wid}:${S.user?.id}`;
const path = (more = '') => `/weddings/${S.wid}/guest-photos${more}`;
const couple = () => and([S.wedding?.bride, S.wedding?.groom]);
const placeOf = (id) => (id && get(id) ? ceremonyName(get(id)) : t('The whole wedding'));
const longDay = (ms) => dateText(new Date(ms), { day: 'numeric', month: 'long' });

function load() {
  return asking ||= (async () => {
    const mine = S.wid;
    try {
      const r = await api('GET', path());
      if (mine === S.wid) { d = r; away = false; store.set(key(), JSON.stringify(d)); refresh(); }
    } catch (e) { if (e.status !== 0 || !d) throw e; away = true; refresh(); } finally { asking = null; }
  })();
}
// ---------- pictures: the phone apps send their key with each one ----------
const pics = new Map();
function pic(p, thumb = true) {
  const at = `${API_BASE}/api/guest-photos/${p.id}${thumb ? '?thumb=1' : ''}`;
  if (!API_BASE) return at;
  if (!pics.has(at)) { pics.set(at, ''); bytes(p, thumb).then((b) => { pics.set(at, URL.createObjectURL(b)); refresh(); }).catch(() => pics.delete(at)); }
  return pics.get(at) || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
}
async function bytes(p, thumb) {
  let r; try { r = await fetch(`${API_BASE}/api/guest-photos/${p.id}${thumb ? '?thumb=1' : ''}`, API_BASE ? { headers: { authorization: `Bearer ${store.get('token')}` } } : {}); } catch { throw new ApiError(t('There is no signal. Please try again in a moment.'), 0); }
  if (!r.ok) throw new ApiError(t('We could not get that photo.'), r.status);
  return r.blob();
}

// ---------- showing, hiding, deleting ----------
async function decide(ids, state, said, quiet) {
  const was = d.photos.filter((p) => ids.includes(p.id)).map((p) => ({ ...p })), put = (rows) => { d = { ...d, photos: d.photos.map((p) => rows.find((x) => x.id === p.id) || p) }; refresh(); };
  put(was.map((p) => ({ ...p, state, asked: false })));
  try { for (let i = 0; i < ids.length; i += 200) await api('PATCH', path(), { ids: ids.slice(i, i + 200), state }); } catch (e) { put(was); throw e.status === 0 ? new ApiError(t('There is no signal, so this was not saved. Please try again in a moment.'), 0) : e; }
  const from = [...new Set(was.map((p) => p.state))];
  if (!quiet) toast(said, from.length === 1 && from[0] !== 'waiting' && from[0] !== state ? { undo: () => decide(ids, from[0], '', true).catch((e) => toast(e.message)) } : {});
}
async function wipe(ids) {
  if (!await confirmSheet({ title: ids.length > 1 ? t('Delete {n} photos?', { n: ids.length }) : t('Delete this photo?'), body: t('It is deleted for everyone, also for the guest who sent it. You cannot undo this.'), yes: t('Delete') })) return false;
  await api('DELETE', path(), { ids }); d = { ...d, photos: d.photos.filter((p) => !ids.includes(p.id)) }; toast(ids.length > 1 ? t('Photos deleted') : t('Photo deleted')); refresh(); return true;
}
async function block(s) {
  if (!s.blocked && !await confirmSheet({ title: t('Block {name}?', { name: s.name }), body: t('They cannot add photos any more, and the photos they sent are hidden. You can let them in again later.'), yes: t('Block') })) return false;
  await api('PATCH', path(`/senders/${s.id}`), { blocked: !s.blocked }); await load(); toast(s.blocked ? t('{name} can add photos again', { name: s.name }) : t('{name} is blocked', { name: s.name })); return true;
}

// ---------- one photo, large ----------
const saying = { waiting: t('Waiting for you'), shown: t('Guests can see it'), hidden: t('Hidden from guests') };
function big(id, ids) {
  let at = Math.max(0, ids.indexOf(id));
  const s = sheet({ title: t('Photo'), body: html`<div data-stage></div>` }), box = s.root.querySelector('[data-stage]'), now = () => d.photos.find((p) => p.id === ids[at]);
  const draw = () => {
    const p = now(); if (!p) return s.close();
    box.innerHTML = html`<img class="photo-full" src="${pic(p, false)}" alt="${t('Photo by {name}', { name: p.name })}"><div class="flex" style="margin-top:12px">${ids.length > 1 && html`<button class="icon-btn soft" type="button" data-step="-1" aria-label="${t('Photo before')}">${icon('back')}</button>`}<p class="grow center"><b>${p.name}</b><span class="sub">${[placeOf(p.ceremony), ids.length > 1 && t('{n} of {total}', { n: at + 1, total: ids.length })].filter(Boolean).join(', ')}</span></p>${ids.length > 1 && html`<button class="icon-btn soft" type="button" data-step="1" aria-label="${t('Next photo')}">${icon('next')}</button>`}</div>
      ${canEdit() && html`<p class="center muted small">${p.asked ? t('Someone asked to remove this photo.') : saying[p.state]}</p><div class="actions" style="margin-top:8px">${p.state !== 'hidden' && html`<button class="btn ghost" type="button" data-do="hidden">${t('Hide')}</button>`}${p.state !== 'shown' && html`<button class="btn" type="button" data-do="shown">${icon('check', 20)}${t('Show')}</button>`}</div>`}
      <div class="actions" style="margin-top:12px"><button class="btn ghost small" type="button" data-do="save">${icon('download', 20)}${t('Save')}</button>${canEdit() && html`<button class="btn ghost small" type="button" data-do="wipe">${icon('trash', 20)}${t('Delete')}</button>`}${admin() && p.sender && !d.senders.find((x) => x.id === p.sender)?.blocked && html`<button class="btn ghost small" type="button" data-do="block">${t('Block {name}', { name: p.name.split(' ')[0] })}</button>`}<button class="btn link small" type="button" data-do="report">${t('Report')}</button></div>`;
  };
  draw();
  s.root.addEventListener('click', async (e) => {
    const step = e.target.closest('[data-step]'), b = e.target.closest('[data-do]'), p = now();
    if (step) { at = (at + +step.dataset.step + ids.length) % ids.length; draw(); box.querySelector(`[data-step="${step.dataset.step}"]`)?.focus(); }
    if (!b || !p) return;
    try {
      const does = b.dataset.do;
      if (does === 'report') await report('guestphoto', p.id);
      else if (does === 'save') await shareImage(await bytes(p), '', 'wedding-photo.jpg');
      else if (does === 'wipe') { if (await wipe([p.id])) s.close(); } else if (does === 'block') { if (await block(d.senders.find((x) => x.id === p.sender))) s.close(); } else {
        await decide([p.id], does, does === 'shown' ? t('Guests can see it now') : t('Hidden from guests'), true);
        const next = ids.findIndex((x, i) => i > at && d.photos.find((q) => q.id === x)?.state === 'waiting');   // straight on to the next one that waits
        if (view.tab === 'waiting' && next > 0) { at = next; draw(); } else s.close();
      }
    } catch (x) { if (!(x instanceof ApiError)) console.error(x); toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); draw(); }
  });
}

// ---------- QR codes ----------
const poster = (l) => codePicture({ over: l.ceremony && get(l.ceremony) ? t('{ceremony}, the wedding of', { ceremony: ceremonyName(get(l.ceremony)) }) : t('The wedding of'), names: couple(), code: l.url, title: t('Share your photos with us'), lines: [t('Point your phone’s camera at this code'), t('Then choose your best photos of the day')] });
const words = (l) => `${l.ceremony && get(l.ceremony) ? t('We would love to see your photos from {ceremony}, the wedding of {couple}. Add them here:', { ceremony: ceremonyName(get(l.ceremony)), couple: couple() }) : t('We would love to see your photos from the wedding of {couple}. Add them here:', { couple: couple() })}\n${l.url}`;
function linkSheet(id) {
  const now = () => d.links.find((l) => l.id === id);
  const s = sheet({ title: placeOf(now().ceremony), page: true, body: html`<div class="narrow stack" data-stage></div>` }), box = s.root.querySelector('[data-stage]');
  const draw = () => {
    const l = now(); if (!l) return s.close();
    box.innerHTML = html`${l.open ? html`<div class="panel plain center"><div style="max-width:260px;margin:0 auto">${qr(l.url, { label: t('Code for adding photos') })}</div><p>${t('Guests point their phone’s camera here.')}</p></div>
        <div class="actions">${!API_BASE && html`<button class="btn" type="button" data-do="print">${icon('print', 20)}${t('Print sign')}</button>`}<button class="btn ${API_BASE ? '' : 'ghost'}" type="button" data-do="picture">${icon('download', 20)}${t('Save picture')}</button></div>
        <div class="actions"><button class="btn ghost small" type="button" data-do="chat">${icon('chat', 20)}${t('WhatsApp')}</button><button class="btn ghost small" type="button" data-do="copy">${icon('copy', 20)}${t('Copy link')}</button></div>` : html`<p class="notice">${t('This code is off. Guests who open it see that the page is closed.')}</p>`}
      <div>${ui.field({ type: 'yes', name: 'open', label: t('Guests can add photos'), value: l.open })}${ui.field({ type: 'yes', name: 'approve', label: t('We look at each photo first'), hint: l.approve ? t('Other guests see a photo only after you show it') : t('Other guests see each photo at once'), value: l.approve })}</div>
      <p class="muted small">${l.senders ? `${tn('{n} guest has joined.', '{n} guests have joined.', l.senders)} ` : ''}${t('It closes by itself on {date}, about 30 days after the day.', { date: longDay(l.ends) })}</p>
      <div class="actions"><button class="btn ghost small" type="button" data-do="renew">${t('Make a new code')}</button><button class="btn danger small" type="button" data-do="end">${t('End this code')}</button></div>`;
  };
  draw();
  const change = async (body) => { try { const r = await api('PATCH', path(`/links/${id}`), body); d = { ...d, links: d.links.map((l) => (l.id === id ? { ...l, ...r } : l)) }; refresh(); } finally { draw(); } };
  const safe = (fn) => async (e) => { try { await fn(e); } catch (x) { if (!(x instanceof ApiError)) console.error(x); toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); } };
  s.root.addEventListener('change', safe(async (e) => { if (['open', 'approve'].includes(e.target.name)) await change({ [e.target.name]: e.target.checked }); }));
  s.root.addEventListener('click', safe(async (e) => {
    const does = e.target.closest('[data-do]')?.dataset.do, l = now();
    if (does === 'copy') copy(l.url);
    if (does === 'chat') whatsapp('', words(l));
    if (does === 'picture') await shareImage(await poster(l), words(l), 'photo-sign.png');
    if (does === 'print') {
      if (sign) URL.revokeObjectURL(sign);
      sign = URL.createObjectURL(await poster(l)); s.close(); refresh();
      setTimeout(async () => { const i = document.querySelector('#page [data-sign]'); await i?.decode().catch(() => {}); window.print(); }, 350);
    }
    if (does === 'renew' && await confirmSheet({ title: t('Make a new code?'), body: t('The old code stops at once. Signs you have printed will not work any more.'), yes: t('Make a new one') })) { await change({ renew: true }); toast(t('The new code is ready')); }
    if (does === 'end' && await confirmSheet({ title: t('End this code?'), body: t('Guests can no longer add or see photos with it. The photos you have stay here.'), yes: t('End it') })) { await api('DELETE', path(`/links/${id}`)); s.close(); await load(); toast(t('The code has ended')); }
  }));
}
function newLink() {
  const has = new Set(d.links.map((l) => l.ceremony || '')), cs = ordered().filter((c) => !has.has(c.id)), options = [...(has.has('') ? [] : [['', t('The whole wedding')]]), ...cs.map((c) => [c.id, ceremonyName(c), fmt.date(c.date).replace(/^\w+ /, '')])];
  const s = sheet({ title: t('Let guests add photos'), body: html`<form id="gp-f" class="stack" novalidate>${ui.field({ type: 'pick', name: 'ceremony', label: t('Photos of'), value: options[0][0], options })}
      ${ui.field({ type: 'yes', name: 'approve', label: t('We look at each photo first'), hint: t('Other guests see a photo only after you show it'), value: true })}
      <p class="muted small">${t('Guests scan a code and write their name. No account is needed. Up to 20 photos each, 300 in all.')}</p></form>`, foot: html`<button class="btn" type="submit" form="gp-f">${t('Make the code')}</button>` }), f = s.root.querySelector('form'), btn = s.root.querySelector('.sheet-foot .btn');
  fields.wire(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation(); if (btn.disabled) return; btn.disabled = true;
    try { const at = f.elements.ceremony.value, l = await api('POST', path('/links'), { ...(at && { ceremony: at }), approve: f.elements.approve.checked }); await load(); s.close(); linkSheet(l.id); } catch (x) { btn.disabled = false; toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
  });
}

// ---------- the page ----------
const tile = (p, i) => html`<button class="photo" type="button" data-act="big" data-id="${p.id}" aria-label="${t('Photo {n} by {name}', { n: i + 1, name: p.name })}"><img src="${pic(p)}" alt="" loading="lazy" decoding="async"></button>`;
const look = (p) => html`<article class="card up"><button class="photo" type="button" data-act="big" data-id="${p.id}" aria-label="${t('See the photo by {name}', { name: p.name })}" style="flex:none;aspect-ratio:1;border-radius:0;padding:0"><img src="${pic(p)}" alt="" loading="lazy" decoding="async"></button><div><b>${p.name}</b><span class="sub">${p.asked ? t('Someone asked to remove it') : placeOf(p.ceremony)}</span>
  <div class="flex" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn ghost small grow" type="button" data-act="hide" data-id="${p.id}" aria-label="${t('Hide the photo by {name}', { name: p.name })}" style="padding-inline:8px;min-width:min-content">${t('Hide')}</button><button class="btn small grow" type="button" data-act="show" data-id="${p.id}" aria-label="${t('Show the photo by {name}', { name: p.name })}" style="padding-inline:8px;min-width:min-content">${t('Show')}</button></div></div></article>`;
function links() {
  return html`<section><div class="h2row"><h2>${t('Codes for guests')}</h2>${admin() && d.links.length <= ordered().length && html`<button type="button" data-act="turnOn">${t('Add a code')}</button>`}</div>${d.links.length ? html`<ul class="list">${d.links.map((l) => html`<li>${ui.row({ lead: ui.picture('checkin'), title: placeOf(l.ceremony), sub: [l.senders ? tn('{n} guest joined', '{n} guests joined', l.senders) : t('No one has joined yet'), l.approve ? t('you look first') : t('shown at once')].join(', '), right: ui.chip(l.open ? t('On') : t('Off'), l.open ? 'leaf' : 'grey'), ...(admin() && { act: 'link', id: l.id }) })}</li>`)}</ul>` : html`<p class="muted">${admin() ? t('No code is on now.') : t('The admin of this wedding can turn a code on.')}</p>`}</section>
    ${d.senders.length > 0 && html`<section><div class="h2row"><h2>${t('Who sent photos')}</h2><span>${d.senders.length}</span></div><ul class="list">${d.senders.map((s) => html`<li class="flex">${ui.row({ lead: avatar(s.name, 44), title: s.name, sub: s.blocked ? t('Blocked') : s.photos ? tn('{n} photo', '{n} photos', s.photos) : t('No photos yet') })}${admin() && html`<button class="btn ghost small" type="button" data-act="block" data-id="${s.id}" aria-label="${s.blocked ? t('Let in') : t('Block')} ${s.name}">${s.blocked ? t('Let in') : t('Block')}</button>`}</li>`)}</ul></section>`}`;
}
export default {
  title: t('Guest photos'),
  async render() {
    if (wid !== S.wid) { wid = S.wid; Object.assign(view, { tab: '', chosen: false, at: 'all', max: 48 }); try { d = JSON.parse(store.get(key())); } catch { d = null; } if (d) load().catch((e) => toast(e.message)); }
    if (!d) await load();
    const of = (st) => d.photos.filter((p) => p.state === st), n = { waiting: of('waiting').length, shown: of('shown').length, hidden: of('hidden').length }, full = canEdit(), off = away && html`<p class="notice">${t('There is no signal. You see what this phone had last, and some pictures may be missing.')}</p>`;
    const head = (sub) => ui.head({ title: t('Guest photos'), sub });
    if (!d.photos.length && !d.links.length) return html`${head('')}<main>${off}${ui.empty({ picture: 'camera', title: admin() ? t('See the day through your guests’ eyes') : t('No photos from guests yet'), text: admin() ? t('Put a code on the tables. Guests scan it, add their photos, and you choose which ones everyone sees. Nothing is public.') : full ? t('The admin of this wedding can turn on a code for guests.') : t('Photos that guests send show here once the family has looked at them.'), action: admin() && { label: t('Turn it on'), act: 'turnOn' } })}</main>`;
    const tab = !full ? 'shown' : view.chosen ? view.tab : n.waiting ? 'waiting' : n.shown ? 'shown' : 'codes'; view.tab = tab;
    const places = [...new Set(d.photos.map((p) => p.ceremony || ''))], mine = of(tab).filter((p) => view.at === 'all' || (p.ceremony || '') === view.at), rows = mine.slice(0, view.max);
    const none = { waiting: [t('Nothing is waiting'), t('New photos from guests come here first.')], shown: [t('No photos shown yet'), full ? t('Look at the waiting photos and tap Show.') : t('Photos show here once the family has looked at them.')], hidden: [t('Nothing is hidden'), t('Photos you hide stay here, and only the planners see them.')] }[tab];
    return html`<div class="full no-print">${head([n.waiting && full && t('{waiting} waiting', { waiting: n.waiting }), tn('{n} photo shown', '{n} photos shown', n.shown), full && d.left < 60 && t('room for {left} more', { left: d.left })].filter(Boolean).join(', '))}</div>${sign && html`<img class="print-only" data-sign src="${sign}" alt="" style="width:100%;max-height:250mm;object-fit:contain">`}<main class="no-print">${off}
      ${full && ui.tabs([['waiting', n.waiting ? t('Waiting {waiting}', { waiting: n.waiting }) : t('Waiting')], ['shown', t('Shown')], ['hidden', t('Hidden')], ['codes', t('Codes')]], tab, 'tab')}
      ${tab === 'codes' ? html`<div class="narrow stack" style="gap:24px">${links()}</div>` : html`${places.length > 1 && ui.which(t('Which ceremony?'), [['all', t('All')], ...places.map((p) => [p, placeOf(p)])], view.at, 'at')}
        ${!mine.length ? ui.empty({ picture: 'photos', title: none[0], text: none[1] }) : tab === 'waiting' ? html`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px">${rows.map(look)}</div>${mine.length > 1 && html`<div class="foot-bar"><button class="btn" type="button" data-act="showAll">${icon('check', 20)}${t('Show all {n}', { n: mine.length })}</button></div>`}` : html`<div class="photos">${rows.map(tile)}</div>`}
        ${mine.length > rows.length && html`<button class="btn ghost" type="button" data-act="more">${t('Show more photos')}</button>`}`}</main>`;
  },
  after() {
    clearInterval(timer);
    timer = setInterval(() => { if (location.pathname !== '/guest-photos') return clearInterval(timer); if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) load().catch(() => {}); }, 20000);
  },
  actions: {
    tab: (el) => { view.tab = el.dataset.id; view.chosen = true; view.max = 48; view.at = 'all'; }, at: (el) => { view.at = chosenIn(el); view.max = 48; }, more: () => { view.max += 48; },
    big: (el) => { view.chosen = true; big(el.dataset.id, d.photos.filter((p) => p.state === view.tab && (view.at === 'all' || (p.ceremony || '') === view.at)).map((p) => p.id)); },
    show: (el) => decide([el.dataset.id], 'shown', t('Guests can see it now')), hide: (el) => decide([el.dataset.id], 'hidden', t('Hidden from guests')),
    showAll: async () => { const ids = d.photos.filter((p) => p.state === 'waiting' && !p.asked && (view.at === 'all' || (p.ceremony || '') === view.at)).map((p) => p.id); if (!ids.length) return toast(t('Someone asked to remove these. Please look at each one.')); await decide(ids, 'shown', tn('Guests can see {n} photo now', 'Guests can see {n} photos now', ids.length)); },
    turnOn: newLink, link: (el) => linkSheet(el.dataset.id), block: (el) => block(d.senders.find((s) => s.id === el.dataset.id)),
  },
};
