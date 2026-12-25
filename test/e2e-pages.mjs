// Every page, as every kind of person: it opens, nothing sticks out, every link leads somewhere and every button is wired.
// SHOTS=/folder also saves a phone and a desktop picture of each page.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { call, fullPlan, is, newPerson, person } from './e2e-kit.mjs';

const { SHOTS } = process.env;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PLAIN = ['/', '/my', '/checklist', '/ceremonies', '/calendar', '/today', '/guests', '/family', '/vendors', '/purohit', '/seating', '/cards', '/dress', '/jewellery', '/shopping', '/food', '/gifts', '/budget', '/payments', '/photos', '/notes', '/explore', '/themes', '/ask', '/notifications', '/devices', '/move', '/settings', '/help', '/more', '/search', '/quotes', '/shagun', '/guest-photos', '/checkin', '/travel', '/sangeet', '/tree', '/help-now', '/after'];
const PUBLIC = ['/', '/start', '/explore', '/explore/tn-iyer', '/move', '/help', '/privacy', '/terms', '/delete-account'];
const dead = /page is not here|still setting this up|Only the planners can see|did not open|is not here/i;

// Looks at the page that is open. Gives its links.
async function look(p, name, bad) {
  const r = await p.evaluate(async () => {
    const { appActions } = await import('/js/core.js'), one = location.pathname.split('/')[1], home = document.querySelector('#nav:not([hidden])') ? 'home' : 'landing';
    const family = { ceremony: 'ceremonies', payment: 'payments', rooms: 'seating', 'help-now': 'helpnow', 'guest-photos': 'guestphotos', privacy: 'legal', terms: 'legal', 'delete-account': 'legal' };
    const mod = (await import(`/js/pages/${family[one] || one || home}.js`)).default, own = ['back', 'app-back', 'app-retry'];
    const names = [...document.querySelectorAll('#page [data-act], #page [data-change], #page [data-submit], #nav [data-act]')].flatMap((e) => [e.dataset.act, e.dataset.change, e.dataset.submit]).filter(Boolean);
    const box = (e) => e.getBoundingClientRect(), shown = (e) => box(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
    return {
      loose: [...new Set(names)].filter((n) => !mod.actions?.[n] && !appActions[n] && !own.includes(n)),
      links: [...document.querySelectorAll('#page a[href], #nav a[href]')].map((a) => a.getAttribute('href')), wide: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('#page button, #page a, #page input, #page select')].filter((e) => shown(e) && !e.closest('p, li, label, .sr') && box(e).height < 43).map((e) => `${e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label')} ${Math.round(box(e).height)}`),
      nameless: [...document.querySelectorAll('#page button, #page a[href], #page input:not([type=hidden]), #page select, #page textarea')].filter((e) => shown(e) && !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length || e.getAttribute('aria-labelledby') || e.title)).map((e) => e.outerHTML.slice(0, 90)),
      text: document.getElementById('page').innerText, broken: [...document.querySelectorAll('#page img')].filter((i) => i.complete && !i.naturalWidth && i.loading !== 'lazy').length,
    };
  });
  if (r.loose.length) bad.push(`${name}: buttons with no action: ${r.loose}`);
  if (r.wide > 0) bad.push(`${name}: ${r.wide}px too wide`);
  if (r.small.length) bad.push(`${name}: too small to tap: ${r.small.slice(0, 5).join('; ')}`);
  if (r.nameless.length) bad.push(`${name}: no name for screen readers: ${r.nameless[0]}`);
  if (r.broken) bad.push(`${name}: ${r.broken} pictures did not load`);
  if (/\bundefined\b|\bNaN\b|\[object|Invalid Date|\[To be added|lorem ipsum|\bTODO\b/i.test(r.text)) bad.push(`${name}: odd words: ${/.{0,30}(undefined|NaN|\[object|Invalid Date|To be added|lorem|TODO).{0,20}/i.exec(r.text)?.[0]}`);
  return r;
}
const shot = async (p, size, name) => { if (SHOTS) { await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });   /* pictures further down are drawn when they come into view */ await p.waitForTimeout(250); await p.screenshot({ path: join(SHOTS, `${size}-${name}.png`), fullPage: true }); } };
const nameOf = (path) => path === '/' ? 'home' : path.slice(1).split(/[/?]/)[0] + (/^\/search\?/.test(path) ? '-found' : path.split('/').length > 2 || path.includes('?') ? '-one' : '');

export async function pages(t) {
  const owner = await newPerson('Meera Rao'), w = await fullPlan(owner), bad = [], links = new Set(), k = w.ids;
  const ones = [`/ceremony/${k.ceremony}`, `/ceremony/${k.first}`, `/task/${k.task}`, `/task/${k.done}`, `/guest/${k.guest}`, `/person/${w.appa.id}`, `/vendor/${k.vendor}`, `/outfit/${k.outfit}`, `/jewellery/${k.jewel}`, `/shopping/${k.item}`, `/note/${k.note}`, `/card/${k.card}`, `/send/${k.card}`, `/payment/${k.payment}`, `/food/${k.ceremony}`, '/explore/tn-iyer', '/search?q=lakshmi', '/quotes/Catering', `/travel?trip=${k.trip}`, `/sangeet?show=${k.song}`, `/tree?who=${k.relative}`, '/rooms'];
  t.expect.push('404 /api/moves');
  for (const [size, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const p = await person(t, size, { token: owner.token, viewport });
    for (const path of [...PLAIN, ...ones]) {
      try {
        await p.open(path); await p.waitForTimeout(120);
        const r = await look(p, `${size} ${path}`, bad);
        if (dead.test(r.text)) bad.push(`${size} ${path}: a dead page`);
        for (const l of r.links) if (l.startsWith('/')) links.add(l);
        await shot(p, size, nameOf(path));
      } catch (e) { bad.push(`${size} ${path}: ${String(e.message).split('\n')[0]}`); }
    }
    await p.done();
    const q = await person(t, `${size} visitor`, { viewport });
    for (const path of [...PUBLIC, `/rsvp/${w.rsvp}`, w.album]) {
      try { await q.open(path); await q.waitForTimeout(120); const r = await look(q, `${size} visitor ${path}`, bad); for (const l of r.links) if (l.startsWith('/') && !['/my'].includes(l)) links.add(l); await shot(q, size, `visitor-${nameOf(path)}`); } catch (e) { bad.push(`${size} visitor ${path}: ${String(e.message).split('\n')[0]}`); }
    }
    await q.done();
  }
  // Every link found above, once for each kind of address.
  const p = await person(t, 'links', { token: owner.token }), seen = new Map();
  for (const l of links) { const key = l.replace(/[0-9a-f-]{36}/g, 'ID').replace(/^\/explore\/.+/, '/explore/x').replace(/\?.*/, (q) => q.replace(/=[^&]*/g, '')); if (!seen.has(key)) seen.set(key, l); }
  for (const l of seen.values()) {
    if (/^\/(join|rsvp|p|api)\//.test(l) || PLAIN.includes(l)) continue;
    try { await p.open(l); if (dead.test(await p.locator('#page').innerText())) bad.push(`link ${l} leads nowhere`); } catch (e) { bad.push(`link ${l}: ${String(e.message).split('\n')[0]}`); }
  }
  await p.done();
  is(!bad.length, `${bad.length} problems\n${bad.join('\n')}`);
}

// The others see their own pages and a kind word on the rest. An empty plan has friendly empty pages.
export async function roles(t) {
  const owner = await newPerson('Meera Rao'), w = await fullPlan(owner), bad = [];
  for (const [who, name] of [[w.kiran, 'helper'], [w.ajji, 'viewer'], [w.appa, 'editor']]) {
    const p = await person(t, name, { token: who.token });
    await p.open('/more');
    const links = [...new Set(await p.locator('#page a[href^="/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href'))))];
    for (const path of ['/', ...links]) { await p.open(path); await p.waitForTimeout(80); const r = await look(p, `${name} ${path}`, bad); if (dead.test(r.text)) bad.push(`${name} ${path}: a dead page`); for (const l of r.links) if (/^\/(guests|budget|payments|vendors|notes|cards|dress|jewellery|gifts|seating|purohit|quotes|travel|tree)(\/|$)/.test(l) && name !== 'editor') bad.push(`${name} ${path}: links to ${l}`); }
    if (name !== 'editor') { await p.open('/guests'); is(/Only the planners/.test(await p.locator('#page').innerText()), `${name} must not see guests`); }
    await p.open('/'); await shot(p, 'phone', `${name}-home`);
    await p.done();
  }
  const other = await newPerson('Farah Khan');
  await call(other.token, 'POST', '/weddings', { bride: 'Farah', groom: 'Imran', side: 'both', date: null, city: null, state: null, traditionId: null, budget: null, ceremonies: [], relation: 'Bride' });
  const p = await person(t, 'empty', { token: other.token });
  for (const path of PLAIN) { await p.open(path); await p.waitForTimeout(80); await look(p, `empty ${path}`, bad); }
  await p.done();
  // 360 wide, text at 200 percent, dark
  const big = await person(t, 'big text', { token: owner.token, viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  await big.addInitScript(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }));
  for (const path of [...PLAIN, `/vendor/${w.ids.vendor}`, `/ceremony/${w.ids.ceremony}`, `/task/${w.ids.task}`, `/guest/${w.ids.guest}`]) { await big.open(path); const wide = await big.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) bad.push(`200% text ${path}: ${wide}px too wide`); }
  await big.done();
  is(!bad.length, `${bad.length} problems\n${bad.join('\n')}`);
}

// Presses each kind of button once on every page. Something must happen: a sheet, a new page, a message, a file, another app, or a change on the page.
export async function buttons(t) {
  const owner = await newPerson('Meera Rao'), w = await fullPlan(owner), k = w.ids, bad = [];
  t.expect.push('400 /api/', '404 /api/', '409 /api/');
  const p = await person(t, 'buttons', { token: owner.token }), LEAVE = ['app-back', 'signOut', 'app-hint', 'call', 'ring', 'app-call'];
  const ones = [`/ceremony/${k.ceremony}`, `/task/${k.task}`, `/guest/${k.guest}`, `/person/${w.appa.id}`, `/vendor/${k.vendor}`, `/outfit/${k.outfit}`, `/jewellery/${k.jewel}`, `/shopping/${k.item}`, `/note/${k.note}`, `/card/${k.card}`, `/send/${k.card}`, `/payment/${k.payment}`, `/food/${k.ceremony}`, '/explore/tn-iyer', '/rooms', '/seating?view=food', '/quotes/Catering', `/travel?trip=${k.trip}`, `/sangeet?show=${k.song}`, `/tree?who=${k.relative}`];
  // LEAVE: these end the visit, or start a phone call, which this browser cannot do.
  let happened = 0; p.on('download', () => happened++); p.on('filechooser', () => happened++); p.context().on('page', (x) => { if (x !== p) { happened++; x.close().catch(() => {}); } });
  for (const path of [...PLAIN, ...ones].filter((x) => !process.env.ONLY || process.env.ONLY.split(',').includes(x))) {   // ONLY=/checkin,/guests looks at those pages alone
    const list = async () => p.evaluate(() => [...new Set([...document.querySelectorAll('#page button[data-act]:not([disabled]):not([aria-pressed=true]), #page a[data-act]')].filter((e) => e.getBoundingClientRect().width).map((e) => e.dataset.act))]);
    await p.open(path); await p.waitForTimeout(150);
    for (const act of await list()) {
      if (LEAVE.includes(act)) continue;
      try {
        const b = p.locator(`#page [data-act="${act}"]:not([disabled]):not([aria-pressed=true]):visible`).first();
        if (!(await b.count())) { await p.open(path); await p.waitForTimeout(100); if (!(await b.count())) continue; }
        const snap = () => p.evaluate(() => location.href + document.querySelector('#page').innerHTML + document.querySelectorAll('dialog[open], .toast').length + document.querySelector('.toast')?.textContent + scrollY + document.activeElement?.id), was = await snap(), n = happened;
        await p.evaluate(() => navigator.clipboard.writeText('-')); await b.click({ timeout: 6000 * (Number(process.env.SLOW) || 1) });
        let moved = false; for (let i = 0; i < 12 && !moved; i++) { await p.waitForTimeout(100); moved = happened > n || await snap() !== was || await p.evaluate(async () => await navigator.clipboard.readText() !== '-'); }
        if (!moved) bad.push(`${path} ${act}: nothing happened`);
        if (await p.locator('dialog[open]').count()) { const text = await p.locator('dialog[open]').last().innerText(); if (/undefined|NaN|\[object/.test(text)) bad.push(`${path} ${act}: odd words in the sheet`); const wide = await p.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1), b = d.querySelector('.sheet-body') || d; return b.scrollWidth - b.clientWidth; }); if (wide > 1) bad.push(`${path} ${act}: the sheet is ${wide}px too wide`); }
        if (await p.locator('dialog[open]').count() || !p.url().endsWith(path)) await p.open(path);
      } catch (e) { bad.push(`${path} ${act}: ${String(e.message).split('\n').filter((l, i) => !i || /intercepts|not (visible|stable|enabled)|detached|navigat/.test(l)).slice(0, 4).join(' ')}`); await p.open(path); }
    }
  }
  await p.done();
  is(!bad.length, `${bad.length} problems\n${bad.join('\n')}`);
}
