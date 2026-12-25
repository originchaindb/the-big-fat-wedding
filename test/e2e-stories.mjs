// The product, told as people use it. Each story makes its own people and its own wedding, and works through the screens;
// the database is read only to check what the screens saved.
import { asked, base, call, day, db, fullPlan, is, joinAs, mailTo, mails, newPerson, person, pickFile, plan, put, same, until } from './e2e-kit.mjs';

const link = (url) => new URL(url).pathname;

// A new couple: no code, no password, one question at a time, and a full plan at the end.
export async function start(t) {
  const p = await person(t, 'new bride', { reducedMotion: 'no-preference', serviceWorkers: 'allow' });
  await p.goto(`${base}/`); await p.ready();
  await p.locator('#page a[href="/start"]').first().click();
  const next = () => p.locator('#page form [type=submit]').click(), title = (x) => p.locator('#page h1', { hasText: x }).waitFor();
  await title('What is your name'); await next(); await p.sees('name'); await p.fill('#s-me', 'Asha Rao'); await next();
  await title('How can we know it is you'); await p.fill('#s-contact', '12'); await next(); await p.locator('#s-contact[aria-invalid]').waitFor();
  t.expect.push('400 /api/start'); await p.fill('#s-contact', 'asha.start@example.com'); await next();
  await title('Who are you in this wedding'); await p.act('relation', 'Bride').click(); await title('Which side'); await p.act('side', 'both').click();
  await title('Who is getting married'); same(await p.inputValue('#s-bride'), 'Asha', 'her own name is filled in'); await p.fill('#s-groom', 'Ravi'); await next();
  await title('When is the wedding'); await p.fill('#s-date', day(100)); await next();
  await title('Where is the wedding'); await p.fill('#s-city', 'Mysuru'); await p.waitForFunction(() => document.querySelector('#s-state').value === 'Karnataka'); await next();
  await title('Which tradition'); await p.goBack(); await title('Where is the wedding'); same(await p.inputValue('#s-city'), 'Mysuru', 'going back keeps the answer'); await next();
  await title('Which tradition'); await p.fill('#s-find', 'Kannada Brahmin'); await p.act('pick', 'karnataka-kannada-brahmin').click();
  await title('Your plan in its own colours'); await next(); await title('How much do you plan to spend'); await p.act('amount').click(); await next();
  await title('Which ceremonies'); await next(); await title('Your plan is ready');
  await p.locator('#page main a[href="/"]').click(); await p.sees('days to go');
  const c = await p.items('ceremony'), tasks = await p.items('task'), mine = await p.items('todo');
  is(c.length > 5 && tasks.length > 40 && mine.length >= 6, `a full plan: ${c.length} ceremonies, ${tasks.length} tasks, ${mine.length} of her own`);
  is(c.every((x) => x.data.date), 'every ceremony has a date'); is(tasks.every((x) => !x.data.due || x.data.due >= day(0)), 'no task starts late');
  // The website keeps working without internet, for reading.
  await p.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active && (await (await caches.open((await caches.keys())[0])).keys()).length > 60, null, { timeout: 40000 });
  await p.waitForTimeout(2000); await p.context().setOffline(true); t.expect.push('Failed', 'fetch', 'Push', 'net::');
  await p.goto(`${base}/checklist`); await p.sees('Wedding list'); await p.sees(tasks.sort((a, b) => (a.data.due || '9').localeCompare(b.data.due || '9'))[0].data.title); await p.locator('#offline:not([hidden])').waitFor();
  await p.context().setOffline(false); await p.done();
}

// The admin invites three people by personal link. Each joins, gets a list of their own, and sees only what they may.
export async function family(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), admin = await person(t, 'admin', { token: me.token });
  const invite = async (name, relation, side, role) => {
    await admin.open('/family'); await admin.act('invite').click();
    await admin.fill1({ name, relation, side, role }); await admin.sheet().locator('.sheet-foot [type=submit]').click();
    await admin.sheet().locator('[data-copy]').click(); await admin.toast('Copied');
    const url = await admin.evaluate(() => navigator.clipboard.readText()); is(url.startsWith(`${base}/join/`), 'the copied link');
    const wa = await admin.sheet().locator('a[href^="https://wa.me/"]').getAttribute('href'); is(decodeURIComponent(wa).includes(url), 'the WhatsApp message has the link');
    return link(url);
  };
  const people = {};
  for (const [key, name, relation, side, role] of [['appa', 'Ramesh Rao', 'Father', 'bride', 'editor'], ['kiran', 'Kiran', 'Brother', 'groom', 'helper'], ['ajji', 'Ajji', 'Relative', 'bride', 'viewer']]) {
    const path = await invite(name, relation, side, role), p = people[key] = await person(t, name);
    await p.open(path); same(await p.inputValue('#j-name'), name, 'the name is filled in');
    await p.locator('#page form [type=submit]').click(); await p.toast('You joined'); await p.ready();
    const again = await person(t, 'someone else'); t.expect.push('404 /api/invites'); await again.goto(base + path); await again.sees('This link has ended'); await again.done();
  }
  const { appa, kiran, ajji } = people;
  // My list: made for each person, seen by nobody else.
  for (const p of [appa, kiran]) { const own = await p.items('todo'); is(own.length >= 6, `a starter list, got ${own.length}`); await p.open('/my'); await p.sees(own[0].data.title); }
  await appa.fill('#quick-todo', 'Surprise for Meera'); await appa.locator('form[data-submit=quick] [type=submit]').click(); await appa.saved('todo', (d) => d.title === 'Surprise for Meera');
  for (const p of [admin, kiran, ajji]) { is(!(await p.items('todo', (d) => d.title === 'Surprise for Meera')).length, 'a private thing stays private'); is(!JSON.stringify((await p.api('GET', '/export')).json).includes('Surprise for Meera'), 'also in the export'); }
  await admin.open('/search?q=Surprise'); await admin.sees('Nothing found');
  // Who sees what
  const seen = async (p) => new Set((await p.api('GET', `/weddings/${w.id}/sync?since=0`)).json.items.map((i) => i.kind));
  await put(me, w.id, [['guest', { name: 'Secret guest' }], ['payment', { label: 'Secret', amount: 5, state: 'due' }], ['note', { title: 'Secret note' }]]);
  const k = await seen(kiran), a = await seen(ajji);
  is(![...k].some((x) => !['ceremony', 'task', 'todo'].includes(x)), `a helper sees ${[...k]}`); is(!['guest', 'note', 'jewel', 'gift', 'payment', 'expense'].some((x) => a.has(x)), `a viewer sees ${[...a]}`);
  t.expect.push('403 /api/weddings'); same((await ajji.api('POST', `/weddings/${w.id}/items`, { items: [{ id: crypto.randomUUID(), kind: 'task', data: { title: 'x' } }] })).status, 403, 'a viewer cannot write');
  await ajji.open('/checklist'); same(await ajji.locator('#page [data-act=tick]').count(), 0, 'a viewer has no ticks');
  // Resend and cancel an open invitation
  await invite('Divya', 'Friend', 'bride', 'helper'); await admin.open('/family'); await admin.act('invited').click(); await admin.sheet().locator('[data-cancel]').click(); await admin.toast('cancelled');
  same((await admin.api('GET', `/weddings/${w.id}/invites`)).json.invites.length, 0, 'open invitations');
  // Remove a person: they are out at once and their work goes back.
  const kid = (await admin.api('GET', `/weddings/${w.id}/sync?since=0`)).json.members.find((m) => m.name === 'Kiran').id, task = w.items.find((i) => i.kind === 'task');
  await admin.api('PATCH', `/weddings/${w.id}/items`, { items: [{ id: task.id, data: { assignee: kid } }] });
  t.expect.push(`404 /api/weddings/${w.id}/sync`); await admin.open(`/person/${kid}`); await admin.act('remove').click(); await admin.sheet().locator('[data-yes]').click(); await admin.toast('Kiran was removed');
  same((await admin.items('task')).find((x) => x.id === task.id).data.assignee ?? null, null, 'the task goes back'); same(await kiran.api('GET', `/weddings/${w.id}/sync?since=0`).then((r) => r.status), 404, 'he is out');
  await kiran.goto(`${base}/`); await kiran.locator('#page h1').waitFor(); is(!(await kiran.locator('#page').innerText()).includes('Meera and Arjun'), 'the plan is gone from his phone');
  for (const p of [admin, appa, kiran, ajji]) await p.done();
}

// Give a task, get the message, finish it with a real photo, see it from the other account.
export async function tasks(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), k = await joinAs(me, w.id, 'Kiran', 'helper', { relation: 'Brother' });
  const admin = await person(t, 'admin', { token: me.token }), kiran = await person(t, 'Kiran', { token: k.token });
  await admin.open('/checklist'); await admin.locator('#nav .plus:visible').click(); await admin.fill1({ title: 'Collect the garlands', due: day(5) });
  await admin.sheet().locator(`[data-who="${k.id}"]`).click(); await admin.sheet().locator('button[value=save]').click(); await admin.shut();
  const made = await admin.saved('task', (d) => d.title === 'Collect the garlands'); same(made.data.assignee, k.id, 'given to');
  // A new task he already sees can be given by the face, too.
  const other = w.items.filter((i) => i.kind === 'task').at(-1); await admin.open(`/task/${other.id}`); await admin.act('assign').click(); await admin.sheet().locator(`[data-pick="${k.id}"]`).click(); await admin.toast('Given to Kiran');
  await kiran.open('/my'); await kiran.sees('Collect the garlands'); await kiran.open(`/task/${made.id}`);
  await kiran.fill('#say-it', 'I will go at ten'); await kiran.locator('form[data-submit=say] [type=submit]').click(); await kiran.sees('I will go at ten');
  await kiran.act('done').click(); await pickFile(kiran, () => kiran.sheet().locator('[data-photo]').click()); await kiran.toast('Photo added');
  const photo = await until(async () => (await admin.api('GET', `/weddings/${w.id}/photos?item=${made.id}`)).json.photos?.[0], 'the photo');
  await admin.open('/photos'); await admin.sees('Collect the garlands'); await admin.sees('Kiran');
  is(await admin.evaluate(async (id) => { const r = await fetch(`/api/photos/${id}`); return r.ok && (await createImageBitmap(await r.blob())).width > 300; }, photo.id), 'the admin can open the picture');
  const stranger = await person(t, 'stranger'); t.expect.push('401 /api/photos', '404 /api/photos'); await stranger.goto(`${base}/`); is((await stranger.api('GET', `/photos/${photo.id}`)).status >= 400, 'nobody else can'); await stranger.done();
  await admin.open(`/task/${made.id}`); await admin.sees('Kiran finished this'); await admin.sees('I will go at ten');
  await admin.act('undo').click(); await admin.act('done').waitFor(); same((await admin.items('task')).find((x) => x.id === made.id).data.done, false, 'back on the list');
  // The bell
  await until(async () => (await kiran.api('GET', '/notices')).json.notices?.length, 'a message for Kiran'); await kiran.open('/notifications'); await kiran.sees('Reminders');
  is(/task|garland/i.test(await kiran.locator('#page').innerText()), 'the message about his tasks'); const row = kiran.locator('#page main .list a, #page main .list button.row').first(); await row.click(); await kiran.waitForFunction(() => location.pathname !== '/notifications');
  await admin.done(); await kiran.done();
}

// Vendor, three payments, and totals that are right everywhere.
export async function money(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token });
  const appa = await joinAs(me, w.id, 'Ramesh', 'editor'), blind = await person(t, 'editor without money', { token: appa.token });
  await p.open('/vendors'); await p.locator('#nav .plus:visible').click(); await p.fill1({ name: 'Lakshmi Caterers', category: 'Catering', phone: '98450 55501', cost: '4,00,000' }); await p.sheet().locator('button[value=save]').click(); await p.shut();
  const v = await p.saved('vendor', (d) => d.name === 'Lakshmi Caterers'); same(v.data.cost, 400000, 'the price with commas');
  await p.open(`/vendor/${v.id}`); await p.locator('#page button', { hasText: /Plan payments|Plan the payments/ }).first().click();
  const s = p.sheet(), amounts = [100000, 150000, 150000], names = ['Advance', 'Second payment', 'Final payment'];
  for (let i = 0; i < 3; i++) { await s.locator(`[name=label${i}]`).fill(names[i]); await s.locator(`[name=amount${i}]`).fill(String(amounts[i])); await s.locator(`[name=date${i}]`).fill(day([0, 20, 50][i])); }
  await s.getByText('This adds up to the full price.').waitFor(); await p.save(); await until(async () => (await p.items('payment')).length === 3, 'three payments');
  const pays = (await p.items('payment')).sort((a, b) => a.data.date.localeCompare(b.data.date)); same(pays.map((x) => x.data.amount), amounts, 'amounts'); same(pays.map((x) => x.data.for), [v.id, v.id, v.id], 'who for');
  await p.open(`/payment/${pays[0].id}`); await p.locator('#page button', { hasText: 'Mark as paid' }).click(); await p.save(); await p.toast('₹1,00,000 paid');
  const paid = await p.saved('payment', (d) => d.state === 'paid'); same([paid.data.date, paid.data.paidBy], [day(0), 'Meera Rao'], 'paid today by her'); same((await p.items('vendor'))[0].data.status, 'booked', 'paying books them');
  await p.open(`/vendor/${v.id}`); await p.sees('₹3,00,000'); await p.sees('₹1,00,000');
  await p.open('/payments'); await p.sees('₹3 L'); await p.open('/budget'); await p.sees('₹4 L'); await p.sees('₹1 L');
  same(await p.evaluate(async () => { const m = (await import('/js/core.js')).money(); return [m.used, m.paid, m.due]; }), [400000, 100000, 300000], 'the totals');
  // Money can be hidden from one person.
  await p.open(`/person/${appa.id}`); await p.locator('#see-money').click(); await p.toast('Money is hidden');
  await until(async () => !(await blind.goto(`${base}/`).then(() => blind.api('GET', `/weddings/${w.id}/sync?since=0`))).json.items.some((i) => i.kind === 'payment' || 'cost' in i.data), 'no amounts for him'); await blind.goto(`${base}/budget`); await blind.sees('Only the planners');
  await p.done(); await blind.done();
}

// Purohit with their list, a dress with a photo and a fitting, a note, food and a gift.
export async function things(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token });
  await p.open('/purohit'); const old = await p.items('booking');
  await p.locator('#page [data-act=edit], #page [data-act=add]').first().click(); await p.fill1({ name: 'Narasimha Bhat', phone: '9845055503' }); await p.save(); const b = await p.saved('booking', (d) => d.name === 'Narasimha Bhat'); is(old.length ? b.id === old[0].id : true, 'the ready-made place is filled in');
  await p.open('/purohit'); await p.sees('Narasimha Bhat'); const ask = p.locator('#page form[data-submit=newWork]').first(); await ask.locator('input').fill('Coconuts, 11'); await ask.locator('[type=submit]').click(); same((await p.saved('task', (d) => /Coconuts/.test(d.title))).data.booking, b.id, 'what he asked for');
  await p.open('/dress'); await p.locator('#nav .plus:visible').click(); await p.fill1({ name: 'Reception gown', side: 'bride', cost: 30000 }); await pickFile(p, () => p.sheet().locator('[data-pickphoto]').click()); await p.sheet().locator('.photo img').waitFor(); await p.sheet().locator('button[value=save]').click(); await p.shut();
  const o = await p.saved('outfit', (d) => d.name === 'Reception gown'); await until(async () => (await p.api('GET', `/weddings/${w.id}/photos?item=${o.id}`)).json.photos?.length === 1, 'the photo of the gown');
  await p.open(`/outfit/${o.id}`); await p.locator('#page img[data-photo-src]').first().waitFor(); await p.locator('#page button', { hasText: 'Ordered' }).click(); await p.saved('outfit', (d) => d.name === 'Reception gown' && d.status === 'ordered');
  await p.open('/notes'); await p.fill('#note-new', 'Ask Kiran for the songs'); await p.locator('form[data-submit=write] [type=submit]').click(); const n = await p.saved('note', (d) => /Kiran/.test(`${d.title} ${d.body}`));
  await p.open(`/note/${n.id}`); await p.locator('#page textarea').first().fill('Ask Kiran and Divya'); await p.saved('note', (d) => /Divya/.test(d.body || '')); await p.act('task').click(); await p.sheet().locator('button[value=save]').click(); await p.shut(); await p.saved('task', (d) => /Kiran/.test(d.title));
  await p.open('/shopping'); await p.locator('#page main form input').first().fill('Turmeric, 2 kg'); await p.locator('#page main form [type=submit]').first().click(); await p.saved('item', (d) => /Turmeric/.test(d.name));
  await p.open('/calendar'); await p.act('save').click(); const [ics] = await Promise.all([p.waitForEvent('download'), p.sheet().locator('[data-save=days]').click()]); is(/\.ics$/.test(ics.suggestedFilename()), 'a calendar file');
  await p.open('/'); for (const [q, want] of [['narasimha', 'Purohit'], ['gown', 'Reception gown'], ['coconuts', 'Coconuts']]) { await p.open('/search'); await p.fill('#search-all', q); await p.sees(want); }
  await p.locator('#page .tick-btn').first().click(); await p.saved('task', (d) => /Coconuts/.test(d.title) && d.done);
  await p.open('/settings'); const [mine] = await Promise.all([p.waitForEvent('download'), p.act('downloadAll').click()]); is(/json$/.test(mine.suggestedFilename()), 'my details'); await p.done();
}

// Guests, how they were invited, a reply by link, and a card for those who are coming only.
export async function guests(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token });
  await p.open('/guests'); await p.act('bulk').click(); await p.sheet().locator('textarea').fill('Shah family, 4, 98450 55502\nLakshmi aunty, 2, 9845055503\nDr Iyer, 3'); await p.sheet().locator('[data-do=next]').click(); await p.sheet().locator('[data-do=add]').click();
  await until(async () => (await p.items('guest')).length === 3, 'three families'); await p.keyboard.press('Escape').catch(() => {}); const g = Object.fromEntries((await p.items('guest')).map((x) => [x.data.name, x])); same([g['Shah family'].data.count, g['Dr Iyer'].data.count], [4, 3], 'how many');
  await call(me.token, 'PATCH', `/weddings/${w.id}/items`, { items: Object.values(g).map((x) => ({ id: x.id, data: { invited: [w.main.id], email: `${x.data.name.split(' ')[0].toLowerCase()}.guests@example.com` } })) });
  await p.open(`/guest/${g['Dr Iyer'].id}`); await p.locator('#page [value="card by hand"]').evaluate((e) => e.click()); const iyer = await p.saved('guest', (d) => d.how === 'card by hand'); same([iyer.data.invitedBy, iyer.data.invitedOn], ['Meera Rao', day(0)], 'who and when');
  // Two families answer with their link.
  for (const [name, yes] of [['Shah family', true], ['Lakshmi aunty', false]]) {
    const q = await person(t, name); await q.open(`/rsvp/${g[name].rsvp}`); is(!(await q.locator('#page').innerText()).includes('Dr Iyer'), 'no other guest is shown');
    if (yes) { await q.act('answer', 'coming').click(); await q.act('less', 'coming').click(); await q.act('more', 'jain').click(); } else await q.locator('#page [data-act=answer]').last().click();
    await q.act('send').click(); await q.act('change').waitFor(); await q.done();
  }
  const s = await p.saved('guest', (d) => d.name === 'Shah family' && d.status === 'coming'); same([s.data.coming, s.data.jain], [3, 1], 'the reply'); await p.open('/guests'); await p.sees('Coming'); same((await p.items('guest')).find((x) => x.data.name === 'Lakshmi aunty').data.status, 'not coming', 'the other reply');
  same(await p.evaluate(async (id) => { const h = (await import('/js/core.js')).headcount(id); return [h.coming, h.waiting, h.jain]; }, w.main.id), [3, 3, 1], 'food for');
  // An email card needs her own proved email first.
  await p.open('/settings?open=email'); await p.fill1({ email: 'meera.guests@example.com' }); await p.sheet().locator('form [type=submit]').click(); await p.sheet().locator('[name=code]').fill((await mailTo('meera.guests@example.com', 'code')).data.code); await p.toast('Your email is confirmed');
  await p.open('/cards'); await p.locator('#page .cd-pick[data-act=make]').nth(1).click(); await p.waitForURL('**/card/*'); const card = (await p.items('card'))[0]; await p.locator('#page canvas, #page img').first().waitFor();
  const [png] = await Promise.all([p.waitForEvent('download'), (async () => { await p.locator('#page button', { hasText: 'Save or print' }).click(); await p.sheet().locator('button').filter({ hasText: /picture|phone|WhatsApp|PNG/i }).first().click(); })()]); is(/\.png$/.test(png.suggestedFilename()), 'the card as a picture');
  await p.open(`/send/${card.id}`); await p.act('who', 'coming').click(); await p.sees('1 family, 3 people'); is(!(await p.locator('#page main ul.list').innerText()).match(/Iyer|Lakshmi/), 'only those who are coming');
  await p.act('email').click(); await p.sheet().locator('[data-go]').click(); await p.sheet().getByText('1 email sent').waitFor(); const mail = await mailTo('shah.guests@example.com', 'card'); is(JSON.stringify(mail.data).includes(g['Shah family'].rsvp), 'the email has their own link');
  is(!mails.some((m) => /^(dr|lakshmi)\.guests/.test(m.to)), 'nobody else got it'); same((await p.items('guest')).find((x) => x.data.name === 'Shah family').data.how, 'email', 'it is written down');
  await p.sheet().locator('[data-close]').last().click(); await p.shut(); await p.act('who', 'coming').click(); await p.act('start').click(); await p.act('chat').click(); await until(() => (p.outside || []).some((u) => u.includes('9845055502')), 'WhatsApp to the right number'); await p.act('sent').click(); await p.sees('1 card sent'); await p.saved('guest', (d) => d.name === 'Shah family' && d.how === 'WhatsApp');
  await p.done();
}

// Ask, with a pretend model: consent first, an answer with its source, a draft, and nothing private sent out.
export async function ask(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token }); const [v] = await put(me, w.id, [['vendor', { name: 'Pixel Stories', category: 'Photography', phone: '9845099887' }]]);
  await p.open('/ask'); await p.act('agree').click(); await p.locator('form[data-submit=send] textarea, form[data-submit=send] input').first().fill('Who is our photographer?'); await p.locator('form[data-submit=send] [type=submit]').click();
  await p.sees('Your vendor is Pixel Stories.'); await p.locator(`#page a[href="/vendor/${v.id}"]`).first().waitFor(); is(asked.length && !JSON.stringify(asked).includes('9845099887'), 'the phone number is not sent out');
  await p.locator('#page .tabs button, #page .hub button').filter({ hasText: 'Write' }).first().click(); await p.locator('form[data-submit=write] [type=submit]').click(); await p.sees('AI draft'); is(/Meera/.test(await p.locator('#ask-last textarea').inputValue()), 'the names are filled in');
  await p.open('/settings'); await p.locator('[data-change=ai]').click(); await p.toast('off for everyone'); t.expect.push('403 /api/weddings'); is((await p.api('POST', `/weddings/${w.id}/ask`, { question: 'x' })).status >= 400, 'off means off'); await p.done();
}

// A new phone: the old one says yes, or a code comes by email.
export async function move(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), old = await person(t, 'old phone', { token: me.token }), fresh = await person(t, 'new phone'); await put(me, w.id, [['todo', { title: 'My very own thing' }]]);
  await old.open('/move'); await old.act('show').click(); await old.act('copyCode').click(); await old.toast('Copied'); const url = await old.evaluate(() => navigator.clipboard.readText());
  await fresh.goto(url); await fresh.locator('#mv-code').waitFor(); await fresh.locator('form[data-submit=sendCode] [type=submit]').click(); await fresh.sees('Tap Yes on the old phone');
  await old.act('allow').click({ timeout: 30000 }); await old.sees('Your plan is on your new phone'); await fresh.sees('Your plan is on this phone'); await fresh.act('open').click(); await fresh.sees('days to go'); same((await fresh.items('todo', (d) => d.title === 'My very own thing')).length, 1, 'My list came too');
  await old.act('finish').click(); await old.waitForFunction(() => location.pathname === '/'); same((await old.api('GET', '/me')).json.user, null, 'the old phone is signed out');
  // By email: proved first, so it opens at once.
  const mail = 'meera.move@example.com'; await fresh.open('/settings?open=email'); await fresh.fill1({ email: mail }); await fresh.sheet().locator('form [type=submit]').click(); await fresh.sheet().locator('[name=code]').fill((await mailTo(mail, 'code')).data.code); await fresh.toast('Your email is confirmed');
  const third = await person(t, 'third phone'); await third.open('/move?way=email'); await third.fill('#mv-email', mail); await third.locator('[name=keepBoth]').check(); const before = (await mailTo(mail, 'code')).data.code; await third.locator('form [type=submit]').click(); await third.locator('#mv-digits').waitFor();
  const code = await until(() => { const all = mails.filter((m) => m.to === mail && m.data.code); return all.length > 1 && all.at(-1).data.code; }, 'the second code'); is(before, 'first code');
  t.expect.push('400 /api/move/email/check'); await third.fill('#mv-digits', code === '000000' ? '111111' : '000000'); await third.locator('#mv-digits[aria-invalid], .toast').first().waitFor(); await third.fill('#mv-digits', code); await third.sees('Your plan is on this phone'); await third.act('open').click(); await third.sees('days to go'); is((await fresh.api('GET', '/me')).json.user, 'both phones stay signed in');
  // My phones: sign the other one out.
  await third.open('/devices'); await third.locator('#page [data-act]', { hasText: 'Sign out' }).last().click(); await third.sheet().locator('[data-yes]').click(); await until(async () => !(await fresh.api('GET', '/me')).json.user, 'the other phone is out');
  for (const p of [old, fresh, third]) await p.done();
}

// Take everything out, then delete everything and prove it is gone.
export async function erase(t) {
  const me = await newPerson('Meera Rao'), w = await fullPlan(me), p = await person(t, 'admin', { token: me.token }), appa = await person(t, 'editor', { token: w.appa.token });
  await call(w.appa.token, 'POST', `/weddings/${w.id}/comments`, { item: w.ids.task, text: 'Done soon' }); await p.goto(`${base}/`); await p.ready();
  const out = (await p.api('GET', '/export')).json; same(out.weddings.length, 1, 'plans in the export'); is(out.weddings[0].items.length > 150 && out.photos.length === 4 && ['quote', 'trip', 'performance', 'relative', 'contact'].every((k) => out.weddings[0].items.some((i) => i.kind === k)) && out.phones.length === 1, 'the export is complete'); is(!JSON.stringify(out).includes(me.token), 'no key in the export');
  const left = async () => { const n = {}; for (const table of ['weddings', 'members', 'items', 'invites', 'comments', 'photos', 'photo_bytes', 'notices', 'sends', 'counters', 'users', 'devices', 'sounds', 'arrivals', 'guest_links', 'guest_photos', 'guest_senders']) { const where = { weddings: { id: w.id }, users: { id: me.id }, devices: { user_id: me.id }, photo_bytes: { id: photo } }[table] || { wedding_id: w.id }; const rows = await db.find(table, where); if (rows.length) n[table] = rows.length; } return n; };
  const [{ id: photo }] = await db.find('photos', { wedding_id: w.id }); const had = await left(); for (const k of ['weddings', 'members', 'items', 'invites', 'comments', 'photos', 'photo_bytes', 'users', 'devices', 'sounds', 'arrivals', 'guest_links', 'guest_photos', 'guest_senders']) is(had[k], `${k} had something to delete`);
  await p.open('/delete-account'); await p.fill('#del-word', 'no'); await p.locator('form[data-submit=erase] [type=submit]').click(); await p.locator('#del-word[aria-invalid]').waitFor(); await p.fill('#del-word', 'DELETE'); await p.locator('form[data-submit=erase] [type=submit]').click(); await p.toast('Your account is deleted');
  same(await left(), {}, 'rows left behind'); same((await db.get('photo_bytes', `g:${w.snaps[0]}`)) || null, null, 'the picture of a guest'); same((await p.api('GET', '/me')).json.user, null, 'signed out');
  t.expect.push('404 /api/', '401 /api/'); for (const path of [`/weddings/${w.id}/sync?since=0`, `/photos/${photo}`]) is((await (await fetch(`${base}/api${path}`, { headers: { authorization: `Bearer ${w.appa.token}` } })).status) === 404, `${path} is gone for the family too`);
  const guest = await person(t, 'guest'); await guest.goto(`${base}/rsvp/${w.rsvp}`); await guest.sees('We could not find this invitation'); await guest.done(); await appa.goto(`${base}/`); await appa.locator('#page h1').waitFor(); is(!(await appa.locator('#page').innerText()).includes('Meera and Arjun'), 'gone from his phone'); await p.done(); await appa.done();
}
