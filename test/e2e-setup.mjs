// The setup page in a browser: the first thing a person sees when they start their own copy.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from './e2e-kit.mjs';
import { startAccounts } from './account.js';
import { startLocal } from './stand-in.js';
import { createDb } from '../server/db.js';
import { createApp, statics } from '../server/index.js';
import { createAccount, createGoogle } from '../server/originchaindb.js';
import { createSetup } from '../server/setup.js';

const TOKEN = 'a-pretend-database-key-1234', dir = join(fileURLToPath(new URL('..', import.meta.url)), 'public');
const listen = (s, port = 0) => new Promise((r) => s.listen(port, '127.0.0.1', () => r(s.address().port)));

// Opens the setup page with a pretend OriginChainDB behind it. When it is done, the app starts on the same port, as it does in real life.
async function open(t, { people, google, width = 390, height = 844, dark } = {}) {
  const local = await startLocal({ token: TOKEN }), a = await startAccounts({ endpoint: local.url, token: TOKEN, people, google });
  let db, port, app;
  const swap = async () => { if (app) return; app = createApp({ db, buildPlan: () => [], personalList: () => [], env: {}, mail: { ready: false } }); await new Promise((r) => { setup.close(r); setup.closeAllConnections(); }); await listen(app, port); };
  const setup = createSetup({ account: createAccount({ api: a.api }), google: createGoogle({ api: a.api, home: a.api }), serve: statics(dir), onDone: swap, link: async (c) => { db = createDb(c); await db.init(); } });
  port = await listen(setup);
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' }), page = await context.newPage();
  await context.route(/originchaindb\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<title>OriginChainDB</title>' }));
  page.on('pageerror', (e) => t.problems.push(`page error: ${e.message}`));
  const base = `http://127.0.0.1:${port}`;
  await page.goto(`${base}/setup#${setup.key}`);
  const wide = async (name) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: wider than the screen`);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `setup-${name}-${width}${dark ? '-dark' : ''}.png`), fullPage: true });
  };
  const relink = async () => {   // npm run link
    await new Promise((r) => { app.close(r); app.closeAllConnections(); });
    app = createSetup({ account: createAccount({ api: a.api }), google: createGoogle({ api: a.api, home: a.api }), serve: statics(dir), link: async () => {} }); await listen(app, port); return app;
  };
  return { page, context, a, base, wide, relink, async close() { await context.close(); for (const s of [app, setup]) { s?.closeAllConnections(); s?.close(); } await a.close(); await local.close(); } };
}
const heading = (page, name) => page.getByRole('heading', { level: 2, name }).waitFor();
async function fill(page, email = 'asha@example.com') { await page.getByLabel('Your name').fill('Asha'); await page.getByLabel('Email').fill(email); await page.getByRole('checkbox').check(); }

export async function setupDetails(t) {
  for (const size of [{}, { width: 1280, height: 800, dark: true }]) {
    const s = await open(t, size), { page } = s;
    await heading(page, 'Get your free database'); await s.wide('start');
    await page.getByRole('button', { name: 'Email me a code' }).click(); await page.getByRole('alert').getByText('type your name').waitFor();
    await fill(page); await page.getByRole('button', { name: 'Email me a code' }).click();
    await heading(page, 'Type the code from your email'); assert.equal(await page.evaluate(() => document.activeElement.id), 'code'); await s.wide('code');
    await page.getByLabel('Code').fill('111111'); await page.keyboard.press('Enter'); await page.getByRole('alert').getByText('not right').waitFor();
    await page.getByLabel('Code').fill('123456'); await page.keyboard.press('Enter');
    await page.waitForURL(`${s.base}/`, { timeout: 15_000 }); await page.getByRole('heading', { level: 1 }).first().waitFor();
    await s.close();
  }
}

// One click: Google, the database, the account in the planner, and the first question about the wedding.
export async function setupOneClick(t) {
  for (const size of [{}, { width: 1280, height: 800, dark: true }]) {
    const s = await open(t, { ...size, google: { email: 'asha.rao@example.com', name: 'Asha Rao' } }), { page } = s;
    await heading(page, 'Start with Google'); await s.wide('one-click');
    await page.getByText('Use my email instead').click(); await page.getByLabel('Your name').waitFor();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.waitForURL(`${s.base}/start**`, { timeout: 20_000 }); await page.getByRole('heading', { level: 1 }).first().waitFor();
    assert.ok(!page.url().includes('#')); await page.getByText('The bride', { exact: true }).waitFor();   // who are you in this wedding: name and contact are not asked
    const me = await page.evaluate(() => fetch('/api/me').then((r) => r.json())); assert.deepEqual([me.user.name, me.user.email], ['Asha Rao', 'asha.rao@example.com']);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `after-one-click-${size.width || 390}.png`) });
    await s.close();
  }
  const s = await open(t, { people: { 'asha.rao@example.com': { database: true } }, google: { email: 'asha.rao@example.com', name: 'Asha' } }), { page } = s;
  await page.getByRole('button', { name: 'Continue with Google' }).click(); await heading(page, 'You already have a free database');
  await page.getByRole('button', { name: 'Use another email' }).click(); await heading(page, 'Start with Google');   // still one click
  await page.getByRole('button', { name: 'Continue with Google' }).click(); await heading(page, 'You already have a free database'); await s.wide('held-google');
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Link this database' }).click(); await page.waitForURL(`${s.base}/`, { timeout: 15_000 });
  await s.context.clearCookies(); assert.equal((await fetch(`${s.base}/setup/google?state=x`, { redirect: 'manual' })).headers.get('location'), '/'); await s.close();
  const no = await open(t, { google: { email: 'asha.rao@example.com', error: 'link_needed' } });
  await no.page.getByRole('button', { name: 'Continue with Google' }).click(); await no.page.getByRole('alert').getByText('Use your email below').waitFor(); await no.page.getByLabel('Your name').waitFor(); await no.wide('one-click-email'); await no.close();
}

export async function setupGoogle(t) {
  const s = await open(t, { people: { 'asha@example.com': { database: true } } }), { page } = s;
  const [tab] = await Promise.all([s.context.waitForEvent('page'), page.getByRole('link', { name: 'Continue with Google' }).click()]);
  assert.match(tab.url(), /^https:\/\/app\.originchaindb\.com\/signup/); assert.ok(!tab.url().includes('#'), 'the setup key stays here'); await tab.close();
  await heading(page, 'Finish with Google, then come back'); await s.wide('google');
  await fill(page); await page.getByRole('button', { name: 'I have signed in' }).click();
  await page.getByLabel('Code').fill('123456'); await page.keyboard.press('Enter');
  await heading(page, 'You already have a free database'); await s.wide('held');
  await page.getByRole('button', { name: 'Link this database' }).click(); await page.getByRole('alert').getByText('tick the box').waitFor();
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Link this database' }).click();
  await page.waitForURL(`${s.base}/`, { timeout: 15_000 }); await s.close();
}

// A browser that has used the app keeps a copy of it. The setup page must still open there.
export async function setupAgain(t) {
  const s = await open(t), { page } = s;
  await fill(page); await page.getByRole('button', { name: 'Email me a code' }).click(); await page.getByLabel('Code').fill('123456'); await page.keyboard.press('Enter');
  await page.waitForURL(`${s.base}/`); await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 20_000 });
  const again = await s.relink(); await page.goto(`${s.base}/setup#${again.key}`); await heading(page, 'Get your free database');
  await page.goto(`${s.base}/setup`); await heading(page, 'Open the setup link'); await s.close();
}

export async function setupPaste(t) {
  const s = await open(t), { page } = s, other = await s.context.newPage();
  await other.goto(`${s.base}/setup`); await heading(other, 'Open the setup link'); await other.close();
  await page.getByText('I already have a database address and key').click(); await page.getByLabel('Address (OC_URL)').fill('nothing'); await page.getByLabel('Key (OC_TOKEN)').fill(TOKEN);
  await page.getByRole('button', { name: 'Link it' }).click(); await page.getByRole('alert').getByText('not a database address').waitFor(); await s.wide('paste');
  assert.equal(await page.getByLabel('Address (OC_URL)').inputValue(), 'nothing', 'what was typed stays');
  await s.close();
}

// Whoever runs the copy is named on its privacy, terms and help pages, also when such a page is the first one opened.
export async function operatorPages(t) {
  const local = await startLocal(), db = createDb({ url: local.env.OC_URL, token: local.env.OC_TOKEN }); await db.init();
  for (const [env, words] of [[{ OPERATOR_NAME: 'The Rao family', OPERATOR_EMAIL: 'rao@example.com' }, ['The Rao family', 'rao@example.com']], [{}, ['the person who gave you this address']]]) {
    const app = createApp({ db, buildPlan: () => [], personalList: () => [], env, mail: { ready: false } }), base = `http://127.0.0.1:${await listen(app)}`, context = await browser.newContext();
    for (const path of ['privacy', 'terms', 'delete-account']) {
      const page = await context.newPage(); page.on('pageerror', (e) => t.problems.push(`${path}: ${e.message}`));
      await page.goto(`${base}/${path}`); for (const w of path === 'delete-account' ? words.slice(-1) : words) await page.locator('#page', { hasText: w }).waitFor({ timeout: 10_000 });
      await page.close();
    }
    const page = await context.newPage(); await page.goto(`${base}/help`); await page.locator('#page h1').first().waitFor(); await page.waitForLoadState('networkidle');
    assert.equal(await page.getByRole('link', { name: 'Email us' }).count(), env.OPERATOR_EMAIL ? 1 : 0);
    await context.close(); app.closeAllConnections(); app.close();
  }
  await local.close();
}
