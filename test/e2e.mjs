// Drives the whole app in a real browser. Independent parts, each with its own people and wedding, run side by side.
//   npm install --no-save playwright && npx playwright install chromium     once
//   node test/e2e.mjs [part …]        all parts, or only these; -part leaves one out
//   JOBS=3 how many at a time    SHOTS=/folder saves phone and desktop pictures of every page
import { browser, stop } from './e2e-kit.mjs';
import * as stories from './e2e-stories.mjs';
import * as later from './e2e-day.mjs';
import * as tours from './e2e-pages.mjs';
import * as words from './e2e-lang.mjs';
import * as setup from './e2e-setup.mjs';

const all = { ...stories, ...later, ...tours, ...words, ...setup }, wanted = process.argv.slice(2).filter((a) => a[0] !== '-'), names = Object.keys(all).filter((n) => (!wanted.length || wanted.includes(n)) && !process.argv.includes(`-${n}`)), left = [...names], failed = [];
if (!names.length) { console.error(`There is no such part. Parts: ${Object.keys(all).join(', ')}`); process.exit(2); }
async function worker() {
  for (let name; (name = left.shift());) {
    const t = { name, problems: [], expect: [] }, from = Date.now();   // expect: replies such as "400 /api/items" that a part causes on purpose
    let error = null;
    try { await all[name](t); } catch (e) { error = e; }
    const ok = !error && !t.problems.length;
    if (!ok) failed.push(name);
    console.log(`${ok ? 'ok   ' : 'FAIL '} ${name} (${Math.round((Date.now() - from) / 1000)} s)${error ? `\n      ${String(error.stack || error).split('\n').slice(0, 60).join('\n      ')}` : ''}${t.problems.length ? `\n      In the browser:\n      ${[...new Set(t.problems)].slice(0, 20).join('\n      ')}` : ''}`);
  }
}
await Promise.all(Array.from({ length: Math.min(Number(process.env.JOBS) || 3, names.length) }, worker));
console.log(`${names.length - failed.length} of ${names.length} parts passed${failed.length ? `. Failed: ${failed.join(', ')}` : ''}. Browser ${browser.version()}`);
await stop();
process.exit(failed.length ? 1 : 0);
