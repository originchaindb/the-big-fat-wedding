// Every language on a small phone (360 wide): nothing sticks out, no word is cut or broken in the middle, and long labels stay inside their buttons.
//   WIDER=0.2 draws every letter that many pixels wider, as some computers do
//   LANGS=ta,ml looks at some languages only    WIDTH=390 another width    WORDS=/folder also writes the Latin words left on each page
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES } from '../public/js/i18n.js';
import { fullPlan, is, newPerson, person } from './e2e-kit.mjs';

const { LANGS, WIDTH = 360, WORDS, SHOTS, WIDER } = process.env, only = LANGS?.split(',');
const PAGES = ['/', '/my', '/checklist', '/ceremonies', '/calendar', '/today', '/guests', '/family', '/vendors', '/purohit', '/seating', '/rooms', '/cards', '/dress', '/jewellery', '/shopping', '/food', '/gifts', '/budget', '/payments', '/photos', '/notes', '/explore', '/themes', '/ask', '/notifications', '/devices', '/move', '/settings', '/help', '/more', '/search', '/quotes', '/shagun', '/guest-photos', '/checkin', '/travel', '/sangeet', '/tree', '/help-now', '/after'];
const VISITOR = ['/', '/start', '/explore', '/move', '/help', '/privacy', '/delete-account'];

// Runs in the page. Gives what does not fit, and the text still in Latin letters.
function look() {
  const top = [...document.querySelectorAll('dialog[open]')].at(-1), roots = top ? [top] : [...document.querySelectorAll('#page, #nav:not([hidden])')], out = [], latin = [], range = document.createRange(), say = (what, s) => out.push(`${what}: ${s.trim().slice(0, 50)}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push(`page ${document.documentElement.scrollWidth - innerWidth}px too wide`);
  for (const root of roots) for (const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); w.nextNode();) {
    const n = w.currentNode, e = n.parentElement, s = n.data;
    if (!s.trim() || e.closest('script, style, select, option, textarea, svg, .sr, .sr-only') || !e.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    if (/[A-Za-z]{3}/.test(s)) latin.push(s.trim());
    let scrolls = false, cut = null;
    for (let p = e; p && p !== root; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll/.test(c.overflowX)) { scrolls = true; break; } if (c.overflowX === 'hidden' && !cut) cut = p; }
    range.selectNodeContents(n); const all = range.getBoundingClientRect();
    if (all.width < 2 || all.height < 2) continue;
    if (!scrolls && (all.right > innerWidth + 1 || all.left < -1)) say('sticks out', s);
    if (cut && all.right > cut.getBoundingClientRect().right + 1.5) say('cut', s);
    const button = e.closest('button, .btn, .chip, .seg span, #nav a');
    if (button) { const b = button.getBoundingClientRect(); if (all.right > b.right + 1.5 || all.left < b.left - 1.5 || all.bottom > b.bottom + 3) say(`outside its button by ${Math.round(Math.max(all.right - b.right, b.left - all.left, all.bottom - b.bottom))}`, s); }
    for (const m of s.matchAll(/[^\s\u200b]+/g)) {
      if (m[0].length < 3 || /[-/@.:…–—_=?&]./.test(m[0])) continue;
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
      const at = [...range.getClientRects()].filter((r) => r.width > 1), tops = at.map((r) => r.top);
      if (at.length > 1 && Math.max(...tops) - Math.min(...tops) > at[0].height * .7) say('broken word', `${m[0]} in ${s.trim().slice(0, 40)}`);
    }
  }
  return { out: [...new Set(out)], latin: [...new Set(latin)] };
}

export async function languages(t) {
  const owner = await newPerson('Meera Rao'), w = await fullPlan(owner), k = w.ids, bad = new Map();
  const ones = [`/ceremony/${k.ceremony}`, `/ceremony/${k.first}`, `/task/${k.task}`, `/guest/${k.guest}`, `/person/${w.appa.id}`, `/vendor/${k.vendor}`, `/outfit/${k.outfit}`, `/jewellery/${k.jewel}`, `/shopping/${k.item}`, `/note/${k.note}`, `/card/${k.card}`, `/send/${k.card}`, `/payment/${k.payment}`, `/food/${k.ceremony}`, '/explore/tn-iyer', '/search?q=lakshmi', '/quotes/Catering', `/travel?trip=${k.trip}`, `/sangeet?show=${k.song}`, `/tree?who=${k.relative}`];
  t.expect.push('404 /api/moves');
  const codes = LANGUAGES.map((l) => l.code).filter((c) => (only ? only.includes(c) : c !== 'en'));
  for (const [i, code] of codes.entries()) {
    const note = (where, r) => { for (const x of r.out) { const key = `${code} ${x}`; bad.set(key, [...(bad.get(key) || []), where]); } if (WORDS && r.latin.length) appendFileSync(join(WORDS, `${code}.txt`), `${where}\n${r.latin.map((x) => `  ${x}`).join('\n')}\n`); };
    const visit = async (p, path, who = '') => {
      try { await p.open(path); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(60); note(who + path, await p.evaluate(look)); if (SHOTS) await p.screenshot({ path: join(SHOTS, `${code}-${WIDTH}-${(who + path).replace(/[0-9a-f-]{36}/g, 'one').replace(/\W+/g, '_') || 'home'}.png`), fullPage: true }); } catch (e) { bad.set(`${code} ${who}${path} ${String(e.message).split('\n')[0]}`, [path]); }
    };
    const open = async (more) => { const p = await person(t, code, { viewport: { width: Number(WIDTH), height: 780 }, ...more }); await p.addInitScript((c) => localStorage.setItem('language', c), code); if (WIDER) await p.addInitScript((w) => { const s = new CSSStyleSheet(); s.replaceSync(`*{letter-spacing:${w}px!important}`); document.adoptedStyleSheets = [s]; }, WIDER); return p; };
    const p = await open({ token: owner.token });
    for (const path of [...PAGES, ...ones]) await visit(p, path);
    // Every form.
    await p.open('/more');
    for (const kind of await p.evaluate(async () => Object.keys((await import('/js/forms.js')).FORMS || (await import('/js/schema.js')).KINDS))) {
      try {
        await p.evaluate(async (x) => { (await import('/js/core.js')).form(x); }, kind);
        await p.sheet().waitFor({ timeout: 5000 }); await p.waitForTimeout(80);
        await p.sheet().evaluate((d) => { for (const x of d.querySelectorAll('details')) x.open = true; });
        note(`form ${kind}`, await p.evaluate(look));
        if (SHOTS) await p.screenshot({ path: join(SHOTS, `${code}-${WIDTH}-form-${kind}.png`) });
      } catch (e) { bad.set(`${code} form ${kind}: ${String(e.message).split('\n')[0]}`, ['form']); }
      await p.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
    }
    // The account keeps the language too, and it wins over the phone.
    if (codes[i + 1]) await p.evaluate(async (language) => { await (await import('/js/core.js')).api('PATCH', '/account', { prefs: { language } }); }, codes[i + 1]);
    await p.done();
    const q = await open({});
    for (const path of [...VISITOR, `/rsvp/${w.rsvp}`, w.album]) await visit(q, path, 'visitor ');
    await q.done();
  }
  is(!bad.size, `${bad.size} things do not fit at ${WIDTH}\n${[...bad].map(([x, at]) => `${x}  [${[...new Set(at)].slice(0, 3).join(', ').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID')}${at.length > 3 ? ` and ${at.length - 3} more` : ''}]`).join('\n')}`);
}
