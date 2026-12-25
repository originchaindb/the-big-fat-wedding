import { PAGES, S, ApiError, appActions, brief, bus, calm, canOpen, closeSheet, ensure, go, html, hub, hubOf, hubPages, icon, openAdd, pagesNow, sheetOpen, showErrors, store, sync, t, toast, ui, word } from './core.js';

// The words of index.html, which the browser shows before this file is there.
document.querySelector('.skip').textContent = t('Skip to the page');
const page = document.getElementById('page'), nav = document.getElementById('nav'), offline = document.getElementById('offline');
nav.setAttribute('aria-label', t('Main'));
document.querySelector('meta[name="description"]').content = t('Plan an Indian wedding together. Ceremonies, tasks, guests, cards, clothes, food, vendors and money in one simple place for both families.');
// Every address of the app: its page file, and who may open it (all, edit, money, gifts, door, ai; see canOpen in core.js).
// Most pages have a file of their own name. FAMILY names the file of the others; it gets params.page and params.id.
const PLAN = { home: 'all', more: 'all', search: 'all', task: 'all', ceremony: 'all', person: 'all', guest: 'edit', vendor: 'edit', outfit: 'edit', note: 'edit', card: 'edit', send: 'edit', rooms: 'edit', payment: 'money', ...Object.fromEntries(PAGES.map((p) => [p.key, p.need])) };
const FAMILY = { 'help-now': 'helpnow', 'guest-photos': 'guestphotos', ceremony: 'ceremonies', payment: 'payments', rooms: 'seating', privacy: 'legal', terms: 'legal', 'delete-account': 'legal' };
const OPEN = ['landing', 'start', 'explore', 'rsvp', 'join', 'move', 'help', 'privacy', 'terms', 'delete-account', 'dev', 'p'];   // no plan needed
const LONE = ['rsvp', 'p'];   // these never ask who you are
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !window.Capacitor?.isNativePlatform?.();
const inPlan = (file) => Object.hasOwn(PLAN, file) && !(OPEN.includes(file) && !(S.user && S.wid));
const TAB = { home: 'home', '': 'home' };
const tabOf = (file) => TAB[file] || ({ task: 'plan', ceremony: 'plan', today: 'plan', sangeet: 'plan', 'help-now': 'plan', after: 'plan', travel: 'people', checkin: 'people', tree: 'people', guest: 'people', person: 'people', vendor: 'people' })[file] || hubOf(file) || 'all';

let now = { file: '', path: null, params: {}, mod: null, drawn: null }, turn = 0, busyDraw = false, again = false;
const places = new Map();   // scroll position of each history entry
const here = () => history.state?.k || 'first';

function where() {
  const [one = '', two, ...more] = location.pathname.replace(/^\/app(?=\/|$)/, '').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const file = one || (S.user ? 'home' : 'landing'), ok = !more.length && (Object.hasOwn(PLAN, file) || OPEN.includes(file)) && !['home', 'landing'].includes(one) && (one !== 'dev' || (local && two === 'ui'));
  return { file: ok || !one ? file : 'none', params: { page: one, id: two, token: two, traditionId: two, cardId: two, q: Object.fromEntries(new URLSearchParams(location.search)) } };
}
// The tab of Plan or People this person used last.
const lastTab = (h) => { const all = hubPages(h), kept = store.get(`hub:${h}`); return (all.find((p) => p.key === kept) || all.find((p) => p.key === { plan: 'checklist', people: 'guests' }[h]) || all[0])?.path || '/more'; };

// Sends people to the right place first. Returns a path, or null to stay.
function guard({ file, params }) {
  if (['plan', 'people'].includes(params.page) && S.user && S.wid) return lastTab(params.page);
  if (S.user && S.wid && brief.get('next') && ['', 'start', 'move'].includes(params.page)) { const n = brief.get('next'); brief.set('next', null); if (/^\/(?![/\\])/.test(n) && n !== location.pathname) return n; }
  if (params.page === 'login') return S.user ? '/' : '/move';
  if (params.page === 'signup') return S.user ? '/' : '/start';
  if (OPEN.includes(file) || !Object.hasOwn(PLAN, file)) return null;
  if (!S.user) { if (file !== 'home') brief.set('next', location.pathname); return '/'; }
  return S.wid ? null : '/start';
}

const files = new Map();
async function load(file) {
  if (files.has(file)) return files.get(file);
  const at = `./pages/${FAMILY[file] || file}.js`;
  try { const mod = (await import(at)).default; files.set(file, mod); brief.set('again', null); return mod; } catch (e) {
    // The file is there but does not fit the others: a new version came while this page was open. Opening the page again brings all of them.
    const there = await fetch(new URL(at, import.meta.url), { method: 'HEAD' }).then((r) => r.ok).catch(() => null);
    if (there && !brief.get('again')) { brief.set('again', '1'); location.reload(); return new Promise(() => {}); }
    throw there === null ? new ApiError(t('We could not reach the internet. Please check it and try again.'), 0) : e;
  }
}

async function route({ back } = {}) {
  const mine = ++turn, slow = setTimeout(() => { if (mine === turn) { page.innerHTML = html`<main>${ui.loading()}</main>`; now.drawn = null; } }, 300);
  const late = () => mine !== turn;
  try {
    const first = location.pathname.split('/')[1];
    let failed = null;
    if (!LONE.includes(first)) await ensure().catch((e) => { failed = e; });
    if (late()) return;
    let at = where();
    if (failed && (at.file === 'landing' ? location.pathname !== '/' || failed.status !== 0 : !OPEN.includes(at.file))) throw failed;
    const to = guard(at);
    if (to) { history.replaceState(history.state, '', to); return route({ back }); }
    const mod = at.file === 'none' ? missing : inPlan(at.file) && !canOpen(PLAN[at.file]) ? closed : await load(at.file);
    if (late()) return;
    const from = now.file, leaving = page.firstElementChild && route.ran;
    now = { ...at, path: location.pathname, mod, drawn: null };
    if (hubOf(at.file)) store.set(`hub:${hubOf(at.file)}`, at.file);
    recent(at.file);
    await paintTheme(at.file);
    if (late()) return;
    await draw(true, false, { glide: leaving, way: way(from, at.file, back), then: () => { drawNav(); nav.classList.remove('away'); window.scrollTo(0, back ? places.get(here()) || 0 : 0); } });
    if (late()) return;
    if (route.ran && !document.activeElement?.closest('#page input')) (page.querySelector('h1') || page).focus({ preventScroll: true });
    route.ran = true;
    if (S.wid) warm();
  } catch (e) { if (!late()) broken(e); } finally { clearTimeout(slow); }
}

// Tabs of one group slide sideways, going back slides back, everything else rises.
function way(from, to, back) {
  const h = hubOf(to);
  if (h && h === hubOf(from) && from !== to) { const keys = hubPages(h).map((p) => p.key); return keys.indexOf(to) > keys.indexOf(from) ? 'vt-fwd' : 'vt-back'; }
  return back ? 'vt-back' : 'vt-up';
}
function recent(file) {
  if (!S.wid || file === 'home' || !PAGES.some((p) => p.key === file)) return;
  let all = []; try { all = JSON.parse(store.get('recent')) || []; } catch { /* first time */ }
  store.set('recent', JSON.stringify([file, ...all.filter((f) => f !== file)].slice(0, 8)));
}
const note = (title, picture, text) => ({ title: () => t(title), render: () => html`${ui.head({ title: t(title), back: '/' })}<main>${ui.empty({ picture, title: t(text[0]), text: t(text[1]), action: { label: t('Go home'), href: '/' } })}</main>` });
const missing = note(word('Page not found'), 'explore', [word('This page is not here'), word('The link may be old or typed wrongly.')]);
const closed = note(word('Private'), 'lock', [word('Only the planners can see this'), word('Ask the admin of this wedding if you are helping with this part.')]);
function broken(e) {
  if (!(e instanceof ApiError)) console.error(e);
  now = { ...now, mod: null, path: location.pathname, drawn: null };
  const away = (e.status === 0 && e instanceof ApiError) || !navigator.onLine;
  page.innerHTML = html`${ui.head({ title: 'The Big Fat Wedding' })}<main>${ui.error({ picture: away ? 'offline' : 'lamp', title: away ? t('You are offline') : t('This page did not open'), text: away ? t('Please check your internet and try again.') : e instanceof ApiError ? e.message : t('Please try again in a moment.') })}</main>`;
}

// ---------- drawing, keeping what the person was doing ----------
const keyOf = (el) => {
  if (!el || !page.contains(el) || el === page) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const q = (a) => el.hasAttribute(a) ? `[${a}="${CSS.escape(el.getAttribute(a))}"]` : '';
  const s = ['data-act', 'data-change', 'data-id', 'name', 'href'].map(q).join('');
  return s ? el.localName + s + (el.type === 'radio' || el.type === 'checkbox' ? q('value') : '') : null;
};
const typing = (el) => el?.matches?.('textarea, input:not([type=checkbox],[type=radio],[type=button],[type=submit])');
function remember() {
  const el = document.activeElement, kept = [];
  for (const f of page.querySelectorAll('input, select, textarea')) {
    if (f.type === 'file' || (f.dataset.change !== undefined && !(f === el && typing(f)))) continue;
    const key = keyOf(f); if (!key) continue;
    if (f.type === 'checkbox' || f.type === 'radio') { if (f.checked !== f.defaultChecked) kept.push([key, 'checked', f.checked]); }
    else if (f.localName === 'select' ? ![...f.options].some((o) => o.defaultSelected && o.selected) && f.selectedIndex > 0 : f.value !== f.defaultValue) kept.push([key, 'value', f.value]);
  }
  let caret = null; try { caret = typing(el) ? [el.selectionStart, el.selectionEnd] : null; } catch { /* some types have none */ }
  // If the focused thing goes away, the same button of the next row takes over, then the one before.
  let near = [];
  if (el?.dataset?.act && page.contains(el)) { const all = [...page.querySelectorAll(`[data-act="${CSS.escape(el.dataset.act)}"]`)], i = all.indexOf(el); near = [...all.slice(i + 1, i + 9), ...all.slice(Math.max(0, i - 8), i).reverse()].map(keyOf).filter(Boolean); }
  return { key: keyOf(el), near, caret, kept, open: [...page.querySelectorAll('details')].map((d) => d.open), side: [...page.querySelectorAll('.tabs.scroll, .faces, .hub')].map((t) => t.scrollLeft), y: window.scrollY };
}
function restore(m) {
  const find = (k) => { try { return page.querySelector(k); } catch { return null; } };
  for (const [k, prop, v] of m.kept) { const f = find(k); if (f) f[prop] = v; }
  const ds = page.querySelectorAll('details'); if (ds.length === m.open.length) ds.forEach((d, i) => { d.open = m.open[i]; });
  page.querySelectorAll('.tabs.scroll, .faces, .hub').forEach((t, i) => { t.scrollLeft = m.side[i] || 0; });
  let el = m.key && !sheetOpen() && find(m.key);
  if (m.key && !el && !sheetOpen()) for (const k of m.near) if ((el = find(k))) break;
  if (m.key && !el && !sheetOpen()) (page.querySelector('h1') || page).focus({ preventScroll: true });
  if (el) { el.focus({ preventScroll: true }); if (m.caret?.[0] !== null && m.caret) try { el.setSelectionRange(...m.caret); } catch { /* not a text field */ } }
  window.scrollTo(0, m.y);
}
let ticked = null, entering;
async function draw(first, force, { glide, way: dir, then } = {}) {
  const { mod, params } = now;
  if (!mod) return;
  if (busyDraw && !first) { again = true; return; }
  busyDraw = true;
  try {
    const out = String(await mod.render(params) ?? '');
    if (mod !== now.mod || params !== now.params) return;
    if (out === now.drawn && !force) return;
    // A finished row draws its tick, then folds away before the page is drawn again.
    if (!first && ticked && !calm() && !out.includes(`data-id="${ticked}"`)) { await fold(ticked); if (mod !== now.mod || params !== now.params) return; }
    const kept = first ? null : remember();
    const swap = () => {
      if (mod !== now.mod) return;
      page.innerHTML = out; now.drawn = out;
      const h = hubOf(now.file), head = page.querySelector('.head');
      if (h && S.wid && head && !page.querySelector('.hub')) head.insertAdjacentHTML('afterend', String(hub(h, now.file)));
      if (first) { page.classList.add('enter'); clearTimeout(entering); entering = setTimeout(() => page.classList.remove('enter'), 1100); countUp(); }
      then?.();
    };
    if (glide && document.startViewTransition && !calm() && !sheetOpen() && document.visibilityState === 'visible') {
      const root = document.documentElement; root.classList.remove('vt-fwd', 'vt-back', 'vt-up'); root.classList.add(dir);
      const vt = document.startViewTransition(swap); vt.finished.catch(() => {}); vt.ready.catch(() => {}); await vt.updateCallbackDone;
    } else swap();
    if (ticked) { for (const el of page.querySelectorAll(`[data-id="${CSS.escape(ticked)}"] .tick.on, .tick.on[data-id="${CSS.escape(ticked)}"]`)) el.classList.add('just'); if (!kept?.wait) ticked = null; }
    paintBar();
    page.querySelector('main') ? page.removeAttribute('role') : page.setAttribute('role', 'main');
    if (kept) restore(kept); else for (const el of page.querySelectorAll('.tabs.scroll [aria-pressed=true], .hub [aria-current]')) { const box = el.parentElement; box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2; }
    const title = typeof mod.title === 'function' ? mod.title(params) : t(mod.title);
    document.title = title ? `${title} | The Big Fat Wedding` : 'The Big Fat Wedding';
    Promise.resolve(mod.after?.(page, params)).catch((e) => console.error(e));   // not awaited: a slow one must not hold up redraws
  } catch (e) { if (mod === now.mod) broken(e); } finally {
    busyDraw = false;
    if (again) { again = false; draw(); }
  }
}
async function fold(id) {
  const row = page.querySelector(`main [data-id="${CSS.escape(id)}"]`)?.closest('li, .row'), t = row?.querySelector('.tick');
  ticked = null;
  if (!row) return;
  if (t && !t.classList.contains('just')) t.classList.add('on', 'just');
  await new Promise((r) => setTimeout(r, 420));
  row.style.overflow = 'hidden';
  await row.animate([{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: 0, opacity: 0, minHeight: 0, paddingBlock: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}
// Numbers marked data-count rise from nothing when a page opens. The final number is already in the page, so nothing waits for it.
function countUp() {
  if (calm()) return;
  for (const el of page.querySelectorAll('[data-count]')) {
    const to = Number(el.dataset.count), end = el.textContent, t0 = performance.now();
    if (!(to > 3)) continue;
    const step = (at) => { const k = Math.min(1, (at - t0) / 800); if (!el.isConnected) return; el.textContent = k === 1 ? end : Math.round(to * (1 - (1 - k) ** 3)).toLocaleString('en-IN'); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}
// The phone's status bar takes the colour at the top of the page.
function paintBar() {
  const silk = page.querySelector(':scope>.hero:first-child'), style = getComputedStyle(document.documentElement);
  document.querySelector('meta[name="theme-color"]').content = (silk ? style.getPropertyValue('--silk-b') : style.getPropertyValue('--ground')).trim();
}
let soon = false;
function redraw(force) {
  if (force) return draw(false, true);
  if (soon) return; soon = true;
  queueMicrotask(() => { soon = false; if (now.path !== location.pathname || !now.mod) return; if (guard({ file: now.file, params: now.params }) || !!(inPlan(now.file) && !canOpen(PLAN[now.file])) !== (now.mod === closed)) return route(); drawNav(); paintTheme(now.file).then((news) => news && draw()); draw(); });
}

const TABS = [['/', 'home', word('Home'), 'home'], ['/plan', 'plan', word('Plan'), 'plan'], null, ['/people', 'people', word('People'), 'people'], ['/more', 'all', word('All'), 'all']];
function drawNav() {
  offlineWords();
  const show = !!(S.user && S.wid) && !LONE.includes(now.file) && now.file !== 'join' && now.file !== 'start' && now.file !== 'landing';
  nav.hidden = !show; document.body.classList.toggle('has-nav', show);
  if (!show) return;
  const on = tabOf(now.file), pages = pagesNow().filter((p) => p.group), groups = [...new Set(pages.map((p) => p.group))], key = { ceremony: 'ceremonies', task: 'checklist', guest: 'guests', vendor: 'vendors', outfit: 'dress', note: 'notes', card: 'cards', send: 'cards', person: 'family' }[now.file] || now.file;
  const link = (p) => html`<a href="${p.path}" ${p.key === key && html`aria-current="page"`}>${icon(p.icon, 22)}<span>${p.name}</span></a>`;
  const out = String(html`<div class="rail top"><a class="brand" href="/">The Big Fat Wedding</a><p class="names">${[S.wedding?.bride, S.wedding?.groom].filter(Boolean).length === 2 ? t('{bride} and {groom}', S.wedding) : S.wedding?.bride || S.wedding?.groom}</p></div>
    ${TABS.map((x) => x ? html`<a class="tab" href="${x[0]}" ${x[3] === on && html`aria-current="page"`}>${icon(x[1])}<span>${t(x[2])}</span></a>` : html`<button class="plus" type="button" data-act="app-add" aria-label="${t('Add something')}">${icon('plus', 24)}<span>${t('Add')}</span></button>`)}
    <div class="rail">${link({ path: '/', key: 'home', icon: 'home', name: t('Home') })}${link({ path: '/search', key: 'search', icon: 'search', name: t('Search') })}${groups.map((g) => html`<h2>${t(g)}</h2>${pages.filter((p) => p.group === g).map(link)}`)}</div>`);
  if (nav.out !== out) { const y = nav.scrollTop; nav.innerHTML = out; nav.out = out; nav.scrollTop = y; }
}

// ---------- the tradition's colours ----------
const themes = new Map();
let themeFile = null, painted = null;
// Returns true when a new theme arrived.
async function paintTheme(file) {
  const id = S.wedding?.traditionId || null;
  let news = false;
  try {
    themeFile ||= await import('./theme.js');
    if (id && !themes.has(id)) {
      themes.set(id, null); news = true;
      const r = await fetch(`/data/t/${encodeURIComponent(id)}.json`).catch((e) => { themes.delete(id); throw e; });
      if (r.ok) themes.set(id, await r.json());
    }
    if (id === (S.wedding?.traditionId || null)) S.theme = themes.get(id) || null;
    const look = themeFile.weddingLook(), key = `${file} ${look}`;
    if (painted !== key && file === now.file) { themeFile.applyTheme(null); painted = key; paintBar(); }
  } catch (e) { console.warn('Theme not ready:', e.message); }
  return news;
}
// The service worker first keeps only the start of the app. For someone with a plan it keeps every page: emergency numbers, check-in and the gift register must open without a signal.
async function keepFiles() {
  if (!navigator.serviceWorker || window.Capacitor?.isNativePlatform?.()) return;
  (await navigator.serviceWorker.ready).active?.postMessage({ type: 'all' });
}
let warmed = false;
function warm() {   // fetch the other pages early, so they open on a weak signal
  if (warmed) return; warmed = true;
  keeper(); keepFiles().catch(() => {});   // at once: the signal may go any minute
  import('./push.js').catch(() => {});   // it asks about reminders after the first task is given
  setTimeout(() => { for (const p of [...pagesNow().map((x) => x.key), 'task', 'search']) load(p).catch(() => {}); import('./add.js').catch(() => {}); }, 2500);
}

// ---------- what people do ----------
const running = new Set();
async function run(name, el, event, form) {
  const fn = now.mod?.actions?.[name] || appActions[name], key = `${name}:${el.dataset.id || ''}`;
  if (!fn) return console.warn('No action', name);
  if (running.has(key)) return;
  running.add(key);
  if (el.dataset.id && (el.getAttribute('aria-pressed') === 'false' || el.querySelector('.tick:not(.on)'))) ticked = el.dataset.id;
  const btn = form && (event.submitter || el.querySelector('[type=submit]'));
  if (form) showErrors(el, {});
  if (btn) btn.setAttribute('aria-busy', 'true');
  try { await fn.call(now.mod.actions, el, event); } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    if (!(form && showErrors(el, e.fields))) toast(e instanceof ApiError ? e.message : t('Something went wrong. Please try again.'));
  } finally { running.delete(key); btn?.removeAttribute('aria-busy'); }
  if (now.path === location.pathname) await redraw(event.type === 'change');
}
const back = (el) => { if (here() !== 'first' && history.length > 1) history.back(); else go(el?.getAttribute?.('href') || '/', { replace: true }); };
const own = { back, 'app-back': back, 'app-retry': async () => { await route(); if (!now.mod && navigator.onLine) location.reload(); } };
document.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-act]'), a = e.target.closest?.('a[href]');
  if (el && !el.disabled) {
    if (el.localName === 'a') e.preventDefault();
    const name = el.dataset.act;
    return now.mod?.actions?.[name] || !own[name] ? run(name, el, e) : own[name](el);
  }
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
  if (a.classList.contains('skip')) { e.preventDefault(); return page.focus(); }
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || /^\/api\/|\.\w{2,5}$/.test(url.pathname) || (url.hash && url.pathname === location.pathname)) return;
  e.preventDefault();
  if (sheetOpen()) closeSheet();
  go(url.pathname + url.search);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = e.target.dataset.submit;
  if (name) run(name, e.target, e, true);
});
const changed = (e) => { const el = e.target.closest?.('[data-change]'); if (el) run(el.dataset.change, el, e); };
document.addEventListener('change', (e) => { if (e.target.type !== 'search') changed(e); });
document.addEventListener('input', (e) => { if (e.target.type === 'search' && !e.isComposing) changed(e); });
document.addEventListener('compositionend', (e) => { if (e.target.type === 'search') changed(e); });

// ---------- moving about ----------
history.scrollRestoration = 'manual';
if (!history.state?.k) history.replaceState({ k: 'first' }, '');
let settle; addEventListener('scroll', () => { clearTimeout(settle); const k = here(); settle = setTimeout(() => { if (k === here()) places.set(k, scrollY); }, 80); }, { passive: true });
let spot = location.pathname + location.search;
bus.addEventListener('route', () => { spot = location.pathname + location.search; route(); });
addEventListener('popstate', () => {
  if (sheetOpen()) { history.pushState({ k: `s${Date.now()}` }, '', spot); return closeSheet(); }   // Back closes a sheet first
  spot = location.pathname + location.search; route({ back: true });
});
bus.addEventListener('change', () => redraw());
bus.addEventListener('look', () => { painted = null; paintTheme(now.file).then(() => draw(false, true)); });
bus.addEventListener('signedout', () => { document.querySelectorAll('dialog.sheet').forEach((d) => d.close()); if (!OPEN.includes(now.file)) go('/', { replace: true }); });

// ---------- internet and sync ----------
// These pages keep what is entered on the phone and send it later by themselves.
const WAITS = { shagun: word('You are offline. Gifts are kept on this phone and sent later.'), checkin: word('You are offline. Guests you check in are kept on this phone and sent later.'), travel: word('You are offline. When you mark someone as reached, it is sent later. Other changes need the internet.'), rsvp: word('You are offline. Your reply is kept on this phone and sent later.'), p: word('You are offline. Your photos are kept on this phone and sent later.') };
function online(ok) {
  offline.hidden = ok; offlineWords();
}
function offlineWords() {
  const out = offline.hidden ? '' : String(html`${icon('wifi', 20)}<span>${S.down ? t('We cannot reach the server. This is your last saved copy.') : WAITS[now.file] ? t(WAITS[now.file]) : t('You are offline. New changes will not be saved.')}</span>`);
  if (offline.out !== out) { offline.innerHTML = out; offline.out = out; }
}
bus.addEventListener('net', (e) => online(e.detail));
addEventListener('offline', () => online(false));
addEventListener('online', () => { online(true); if (now.mod) sync(); else route(); });
const look = () => { if (document.visibilityState === 'visible') sync(); };
setInterval(look, 15000);
addEventListener('focus', look); document.addEventListener('visibilitychange', look);
if (!navigator.onLine) online(false);

// Lifts sheets above the iPhone keyboard, which covers the page instead of shrinking it.
const vv = window.visualViewport;
vv?.addEventListener('resize', () => { const gap = innerHeight - vv.height - vv.offsetTop; document.documentElement.style.setProperty('--kb', `${gap > 80 && vv.scale < 1.05 ? Math.round(gap) : 0}px`); document.documentElement.classList.toggle('kb', gap > 80 && vv.scale < 1.05); });

// The phone apps carry their own copy of the files.
// Guests who only answer an invitation or add photos do not download the planner.
function keeper() { if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('/sw.js').catch(() => {}); }
addEventListener('load', () => { if (!['rsvp', 'p', 'join'].includes(location.pathname.split('/')[1])) keeper(); });

// Swipe left or right to the next tab of Plan or People. The tabs themselves do the same.
let touch = null;
page.addEventListener('touchstart', (e) => { const t = e.touches[0]; touch = e.touches.length === 1 && hubOf(now.file) && t.clientX > 28 && t.clientX < innerWidth - 28 && !e.target.closest('.tabs, .hub, .faces, input, textarea, select, [data-noswipe]') && ![...function* (el) { for (; el && el !== page; el = el.parentElement) yield el; }(e.target)].some((el) => el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null; }, { passive: true });
page.addEventListener('touchend', (e) => {
  const from = touch, t = e.changedTouches[0]; touch = null;
  if (!from || sheetOpen()) return;
  const dx = t.clientX - from.x, dy = t.clientY - from.y;
  if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.5 || e.timeStamp - from.at > 700) return;
  const tabs = hubPages(hubOf(now.file)), to = tabs[tabs.findIndex((p) => p.key === now.file) + (dx < 0 ? 1 : -1)];
  if (to) go(to.path);
}, { passive: true });
// The bar steps aside while the keyboard is open.
let barBack;
document.addEventListener('focusin', (e) => { clearTimeout(barBack); nav.classList.toggle('away', !!typing(e.target) && page.contains(e.target) && innerWidth < 900 && matchMedia('(pointer:coarse)').matches); });
// A moment later, so the bar does not slide under a finger that is already on its way down.
document.addEventListener('focusout', () => { clearTimeout(barBack); barBack = setTimeout(() => nav.classList.remove('away'), 300); });

route();
