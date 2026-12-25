// Guests add their photos of the day, from a QR code. No account. Photos are made small on the phone first, which also
// removes where they were taken. With no signal they wait on this phone and go by themselves.
import { ceremonyName, nameSize, API_BASE, ApiError, confirmSheet, html, icon, pickPhotos, refresh, shareImage, sheet, silk, store, toast, ui } from '../core.js';
import { listText, t, tn } from '../i18n.js';
import { isLook } from '../look.js';
import { applyTheme, readColours } from '../theme.js';

let token = null, d = null, away = false, wait = [], sending = false, timer, paused = 0;   // wait: photos not sent yet
const mine = new Map();   // pictures only this phone may see, as local addresses
const kept = () => { try { return JSON.parse(store.get(`p:${token}`)) || {}; } catch { return {}; } };   // {key, name, data}
const keep = (more) => store.set(`p:${token}`, JSON.stringify({ ...kept(), ...more }));

async function ask(method, path, body, raw) {
  const { key } = kept(), stop = new AbortController(), it = setTimeout(() => stop.abort(), 60000);
  let r;
  try { r = await fetch(`${API_BASE}/api/p/${encodeURIComponent(token)}${path}`, { method, cache: 'no-store', credentials: 'omit', signal: stop.signal, headers: { ...(body && { 'content-type': 'application/json' }), ...(key && { 'x-guest-key': key }) }, body: body && JSON.stringify(body) }); } catch { throw new ApiError(t('There is no signal right now. Please try again in a moment.'), 0); } finally { clearTimeout(it); }
  if (raw && r.ok) return r.blob();
  const out = await r.json().catch(() => null);
  if (!r.ok || !out) throw new ApiError(out?.error || t('Something went wrong. Please try again.'), r.ok ? 500 : r.status, out?.fields);
  return out;
}

// ---------- the photos that wait on this phone ----------
const db = () => new Promise((ok, no) => { const q = indexedDB.open('big-fat-wedding-guest', 1); q.onupgradeneeded = () => q.result.createObjectStore('wait', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function shelf(mode, fn) {
  try { const x = await db(), it = x.transaction('wait', mode), q = fn(it.objectStore('wait')); return await new Promise((ok) => { it.oncomplete = () => { x.close(); ok(q?.result ?? true); }; it.onerror = it.onabort = () => { x.close(); ok(null); }; }); } catch { return null; }   // a private window keeps nothing
}
async function shrink(file, side, most) {
  let img; try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new ApiError(t('We could not open one of the pictures. Please choose photos only.'), 0); }
  const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d'); g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
  for (let q = 0.84; q > 0.2; q -= 0.12) {
    const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
    if (b && b.size <= most) return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = () => no(f.error); f.readAsDataURL(b); });
  }
  throw new ApiError(t('One photo is too large. Please try another one.'), 0);
}
const id = () => crypto.randomUUID?.() || ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const drop = async (w) => { wait = wait.filter((x) => x.id !== w.id); await shelf('readwrite', (s) => s.delete(w.id)); };
async function flush() {
  if (sending || !d || !wait.length || !kept().key || Date.now() < paused) return;
  sending = true; refresh();
  const at = token; let sent = 0;
  try {
    while (wait.length && at === token) {
      const w = wait[0];
      try {
        const r = await ask('POST', '/photos', { id: w.id, image: w.image, thumb: w.thumb });
        if (at !== token) return;
        mine.set(r.photo.id, `data:image/jpeg;base64,${w.thumb}`); await drop(w); away = false; sent++;
        d.photos = [r.photo, ...d.photos.filter((p) => p.id !== r.photo.id)]; if (d.me) d.me.left = r.left; keep({ data: d }); refresh();
      } catch (e) {
        if (e.status === 0) { away = true; return; }
        if (e.status === 429 || e.status >= 500) { paused = Date.now() + 60000; return toast(t('This is taking a little longer. We will go on by ourselves in a minute.')); }
        if (e.status === 401) { keep({ key: null }); d.me = null; return toast(t('Please write your name again. Your photos are still on this phone.')); }
        await drop(w); toast(e.message);
        if (e.status === 403 || e.status === 404) { for (const x of [...wait]) await drop(x); return void load().catch(() => {}); }
      }
    }
  } finally { sending = false; refresh(); }
  if (sent) toast(d.approve ? tn('Thank you. {n} photo sent to the family.', 'Thank you. {n} photos sent to the family.', sent) : tn('Thank you. {n} photo added for everyone.', 'Thank you. {n} photos added for everyone.', sent));
}
async function load() {
  const at = token;
  try { const r = await ask('GET', ''); if (at === token) { d = r; away = false; keep({ data: d }); } } catch (e) {
    if (e.status !== 0 || !(d || kept().data)) throw e;
    d ||= kept().data; away = true;
  }
}
addEventListener('online', () => { if (token && location.pathname.startsWith('/p/')) { paused = 0; setTimeout(() => { load().then(refresh, () => {}); flush(); }, 600); } });

const cloth = new Map();
const ofTradition = async (tid) => { if (tid && !cloth.has(tid)) cloth.set(tid, await fetch(`/data/t/${encodeURIComponent(tid)}.json`).then((r) => r.json()).then((it) => it.decor?.colours, () => null)); return cloth.get(tid); };

// ---------- pieces ----------
const src = (p, thumb) => { if (thumb && mine.has(p.id)) return mine.get(p.id); return p.state === 'shown' ? `${API_BASE}/api/p/${encodeURIComponent(token)}/photos/${p.id}${thumb ? '?thumb=1' : ''}` : ''; };
// Only this phone may see a photo that is still waiting, so it is fetched with the key.
function fetchMine() {
  for (const p of d.photos) if (p.mine && p.state !== 'shown' && !mine.has(p.id)) { mine.set(p.id, ''); ask('GET', `/photos/${p.id}?thumb=1`, undefined, true).then((b) => { mine.set(p.id, URL.createObjectURL(b)); refresh(); }).catch(() => mine.delete(p.id)); }
}
const couple = () => listText(d.title.split(' & ')), event = () => d.ceremony && ceremonyName(d.ceremony);
const COLUMN = 'width:100%;max-width:760px;margin-inline:auto';
const hero = (big) => html`<header class="hero" style="text-align:center;${big ? '' : 'min-height:210px'}">${silk()}<div class="hero-text"><p>${event() ? t('{ceremony}, the wedding of', { ceremony: event() }) : t('The wedding of')}</p><h1 tabindex="-1" style="margin-top:8px;overflow-wrap:anywhere;${nameSize(couple()) || (big ? '' : 'font-size:var(--f36)')}">${couple()}</h1></div></header>`;
const tile = (p, i) => html`<button class="photo" type="button" data-act="see" data-id="${p.id}" aria-label="${p.mine ? t('Photo {n} by you', { n: i + 1 }) : t('Photo {n} by {name}', { n: i + 1, name: p.name })}">${src(p, true) ? html`<img src="${src(p, true)}" alt="" loading="lazy" decoding="async">` : icon('photos', 26)}${p.mine && p.state !== 'shown' && html`<span class="chip sand" style="position:absolute;left:6px;bottom:6px">${p.state === 'waiting' ? t('Waiting') : t('Not shown')}</span>`}</button>`;
function album() {
  const all = d.photos.filter((p) => p.state === 'shown' && !p.mine);
  return all.length > 0 && html`<section><div class="h2row"><h2>${t('From other guests')}</h2><span>${tn('{n} photo', '{n} photos', all.length)}</span></div><div class="photos">${all.map(tile)}</div></section>`;
}
const joinForm = () => html`<form class="stack" data-submit="join" novalidate>
    ${ui.field({ type: 'text', name: 'name', label: t('Your name'), value: kept().name || '', max: 80, autocomplete: 'name' })}
    <div class="field"><label class="check" style="align-items:flex-start"><input type="checkbox" name="agree" style="margin-top:2px"><span>${d.approve ? t('I agree that the family sees my name and my photos, and shows the ones they choose to other guests.') : t('I agree that the family sees my name and my photos, and other guests see them at once.')}</span></label><span class="err"></span></div>
    <button class="btn wide" type="submit">${t('Go on')}</button>
    <p class="muted small">${t('Where a photo was taken is removed before it leaves your phone. You can delete your photos here at any time. The page closes 30 days after the wedding.')} <a href="/privacy">${t('Privacy')}</a></p></form>`;
const wrong = (text) => html`<main style="${COLUMN};padding-top:24px"><h1 class="sr" tabindex="-1">${t('Wedding photos')}</h1>${ui.empty({ picture: 'photos', title: t('This photo page is closed'), text })}</main>`;

export default {
  title: () => d ? t('Photos from {couple}', { couple: couple() }) : t('Wedding photos'),
  async render(params) {
    if (!params.token) return wrong(t('Please open the full link, or scan the code again.'));
    if (token !== params.token) {
      token = params.token; d = null; wait = []; mine.clear();
    }
    if (!d) { try { await load(); } catch (e) { if (e.status !== 404) throw e; return wrong(e.message); } wait = ((await shelf('readonly', (s) => s.getAll())) || []).filter((w) => w.token === token).sort((a, b) => a.at - b.at); setTimeout(flush, 300); }
    const key = kept().key, me = key && d.me, own = d.photos.filter((p) => p.mine);
    if (!me) return html`${hero(true)}<main style="${COLUMN}"><section><h2>${t('Share your photos of the day')}</h2><p>${t('Add up to {n} photos.', { n: d.max })} ${d.approve ? t('The family looks at each one first.') : t('Everyone with this link can see them.')}</p>${wait.length > 0 && html`<p class="notice">${tn('{n} photo is safe on this phone. Write your name to send it.', '{n} photos are safe on this phone. Write your name to send them.', wait.length)}</p>`}</section>${joinForm()}${album()}</main>`;
    const left = Math.max(0, me.left - wait.length), stop = me.blocked ? t('You cannot add photos here any more. Please speak to the family.') : d.full ? t('The album is full. Thank you for wanting to share.') : left < 1 && !wait.length ? t('You have added {max} photos, which is the most for one person. Thank you.', { max: d.max }) : '';
    fetchMine();
    return html`${hero()}<main style="${COLUMN}">
      <section><h2>${t('Hello {name}', { name: me.name })}</h2><p>${stop ? t('Thank you for being with us.') : own.length || wait.length ? tn('You can add {n} more photo.', 'You can add {n} more photos.', left) : t('Choose your best photos of the day.')} ${d.approve && !stop ? t('The family looks at each one before other guests see it.') : ''}</p></section>
      ${stop ? html`<p class="notice">${stop}</p>` : html`<button class="btn wide" type="button" data-act="add" ${left < 1 && 'disabled'}>${icon('camera', 22)}${t('Add photos')}</button>`}
      ${wait.length > 0 && html`<section role="status"><p class="notice flex" style="background:var(--due);color:var(--due-text)">${icon(away ? 'offline' : 'send', 22)}<span class="grow">${away ? tn('No signal. {n} photo is safe on this phone. Open this page again when you have a signal, and it goes by itself.', 'No signal. {n} photos are safe on this phone. Open this page again when you have a signal, and they go by themselves.', wait.length) : tn('Sending {n} photo. Please keep this page open.', 'Sending {n} photos. Please keep this page open.', wait.length)}</span></p>
        <div class="photos">${wait.map((w, i) => html`<button class="photo" type="button" data-act="unwait" data-id="${w.id}" aria-label="${t('Do not send photo {n}', { n: i + 1 })}"><img src="data:image/jpeg;base64,${w.thumb}" alt="" style="opacity:.6">${html`<span class="chip" style="position:absolute;right:6px;top:6px">${icon('close', 16)}</span>`}</button>`)}</div></section>`}
      ${away && !wait.length && html`<p class="notice">${t('There is no signal. You can still choose photos, and they are sent later.')}</p>`}
      ${own.length > 0 && html`<section><div class="h2row"><h2>${t('From you')}</h2><span>${tn('{n} photo', '{n} photos', own.length)}</span></div><div class="photos">${own.map(tile)}</div></section>`}
      ${album() || (own.length === 0 && html`<p class="muted center">${d.approve ? t('Photos from other guests show here once the family has looked at them.') : t('Photos from other guests show here.')}</p>`)}</main>`;
  },
  async after() {
    if (d) applyTheme(isLook(d.theme) ? d.theme : readColours(d.theme || '')?.colours || (d.theme === 'tradition' && await ofTradition(d.traditionId)) || 'peacock');
    clearInterval(timer);
    timer = setInterval(() => { if (!location.pathname.startsWith('/p/')) return clearInterval(timer); if (document.visibilityState !== 'visible' || !d) return; if (wait.length) flush(); else if (!document.querySelector('dialog[open]')) load().then(refresh, () => {}); }, 30000);
  },
  actions: {
    async join(form) {
      const name = String(form.elements.name.value).trim(), agree = form.elements.agree.checked;
      if (!name || !agree) throw new ApiError(t('Please check the form.'), 400, { ...(!name && { name: t('Please write your name') }), ...(!agree && { agree: t('Please tick this to go on') }) });
      const r = await ask('POST', '/join', { name, agree });
      keep({ key: r.key, name: r.name }); await load(); if (!d.me) d.me = { name: r.name, left: d.max, blocked: false };
      scrollTo(0, 0); setTimeout(flush, 100);
    },
    async add() {
      const left = d.me.left - wait.length, all = await pickPhotos(), some = all.slice(0, Math.max(0, left));
      if (!some.length) return;
      if (all.length > some.length) toast(t('You can add {left} more, so we took the first {n}.', { left, n: some.length })); else toast(t('Getting your photos ready'));
      let bad = '';
      for (const f of some) try {
        const w = { id: id(), token, at: Date.now(), image: await shrink(f, 1280, 690e3), thumb: await shrink(f, 320, 58e3) };
        await shelf('readwrite', (s) => s.put(w)); wait.push(w); refresh();
      } catch (e) { if (!(e instanceof ApiError)) console.error(e); bad = e instanceof ApiError ? e.message : t('One photo could not be used.'); }
      if (bad) toast(bad);
      flush();
    },
    async unwait(el) { const w = wait.find((x) => x.id === el.dataset.id); if (!w || (sending && w === wait[0] && !away)) return toast(t('This one is on its way.')); await drop(w); toast(t('That photo will not be sent')); },
    see(el) {
      const all = d.photos.filter((p) => (d.photos.find((x) => x.id === el.dataset.id).mine ? p.mine : p.state === 'shown' && !p.mine));
      let at = all.findIndex((p) => p.id === el.dataset.id), url = '';
      const s = sheet({ title: t('Photo'), body: html`<div data-stage></div>` }), box = s.root.querySelector('[data-stage]');
      const draw = async () => {
        const p = all[at], small = src(p, true);
        box.innerHTML = html`${small ? html`<img class="photo-full" src="${src(p) || small}" alt="${t('Photo by {name}', { name: p.name })}">` : html`<div class="empty">${ui.picture('photos')}</div>`}<p class="center" style="margin-top:12px">${p.mine ? { waiting: t('The family has not looked at this one yet'), shown: t('Everyone with the link can see this one'), hidden: t('The family is keeping this one to themselves') }[p.state] : t('By {name}', { name: p.name })}</p>
          ${all.length > 1 && html`<div class="flex" style="margin-top:8px"><button class="icon-btn soft" type="button" data-step="-1" aria-label="${t('Photo before')}">${icon('back')}</button><span class="grow center muted">${t('{n} of {total}', { n: at + 1, total: all.length })}</span><button class="icon-btn soft" type="button" data-step="1" aria-label="${t('Next photo')}">${icon('next')}</button></div>`}
          <div class="actions" style="margin-top:12px">${p.state === 'shown' && html`<button class="btn ghost small" type="button" data-save>${icon('download', 20)}${t('Save')}</button>`}<button class="btn ghost small" type="button" data-gone>${icon(p.mine ? 'trash' : 'eye', 20)}${p.mine ? t('Delete my photo') : t('Ask to remove')}</button></div>`;
        if (p.mine && p.state !== 'shown') ask('GET', `/photos/${p.id}`, undefined, true).then((b) => { URL.revokeObjectURL(url); url = URL.createObjectURL(b); if (all[at] === p) { const i = box.querySelector('img'); if (i) i.src = url; } }).catch(() => {});
      };
      draw();
      s.root.addEventListener('close', () => URL.revokeObjectURL(url));
      s.root.addEventListener('click', async (e) => {
        const step = e.target.closest('[data-step]'), p = all[at];
        if (step) { at = (at + +step.dataset.step + all.length) % all.length; draw(); box.querySelector(`[data-step="${step.dataset.step}"]`)?.focus(); }
        try {
          if (e.target.closest('[data-save]')) await shareImage(await ask('GET', `/photos/${p.id}`, undefined, true), '', 'wedding-photo.jpg');
          if (e.target.closest('[data-gone]') && await confirmSheet(p.mine ? { title: t('Delete your photo?'), body: t('It is deleted for everyone. You cannot undo this.'), yes: t('Delete') } : { title: t('Ask to remove this photo?'), body: t('Other guests stop seeing it at once. The family then decides if it stays away.'), yes: t('Ask') })) {
            const r = await ask('POST', `/photos/${p.id}/remove`, {});
            s.close(); await load(); refresh(); toast(r.gone ? t('Your photo is deleted') : t('Thank you. The family will look at it.'));
          }
        } catch (x) { if (!(x instanceof ApiError)) console.error(x); toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
      });
    },
  },
};
