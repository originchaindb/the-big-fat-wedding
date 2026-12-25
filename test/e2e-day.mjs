// The later features, told the same way as in e2e-stories.mjs: the wedding day, the evening before it, and the weeks after.
import { base, call, day, file, is, joinAs, newPerson, person, pickFile, plan, put, same, until } from './e2e-kit.mjs';

const link = (url) => new URL(url).pathname;
const saveForm = async (p) => { const s = p.sheet(), one = s.locator('button[value=save]'); await ((await one.count()) ? one : s.locator('.sheet-foot [type=submit]')).last().click(); await p.shut(); };
const kept = (p, ...names) => p.waitForFunction(async (want) => { if (!navigator.serviceWorker?.controller) return false; const c = await caches.open((await caches.keys())[0]); for (const n of want) if (!(await c.match(n))) return false; return true; }, names, { timeout: 40000 });
const coming = (name, n, invited, more = {}) => ['guest', { name, count: n, status: 'coming', coming: n, how: 'WhatsApp', side: 'bride', invited, ...more }];

// A guest adds a photo without an account, the family looks at it first, and anyone may ask for it to go.
export async function guestphotos(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), admin = await person(t, 'admin', { token: me.token }), guest = await person(t, 'guest'), other = await person(t, 'other guest');
  await admin.open('/guest-photos'); await admin.act('turnOn').click(); await admin.sheet().locator('[type=submit]').click(); await admin.sheet().locator('[data-do=copy]').click(); await admin.toast('Copied');
  const path = link(await admin.evaluate(() => navigator.clipboard.readText())); is(path.startsWith('/p/'), 'the link in the code');
  const [sign] = await Promise.all([admin.waitForEvent('download'), admin.sheet().locator('[data-do=picture]').click()]); is(/\.png$/.test(sign.suggestedFilename()), 'the sign as a picture');
  const join = async (p, name) => { await p.open(path); await p.fill1({ name }, p.locator('#page')); await p.locator('#page [name=agree]').check(); await p.locator('#page form [type=submit]').click(); await p.sees(`Hello ${name}`); };
  await guest.open(path); await guest.locator('#page form [type=submit]').click(); await guest.locator('#page [aria-invalid]').first().waitFor();   // name and yes are asked for
  await join(guest, 'Lakshmi'); await pickFile(guest, () => guest.act('add').click()); await guest.toast('sent to the family'); await guest.sees('Waiting');
  await join(other, 'Farah'); await other.sees('Photos from other guests show here once'); same(await other.locator('#page .photo').count(), 0, 'nobody else sees a photo that waits');
  await until(async () => (await admin.api('GET', '/notices')).json.notices?.some((n) => n.type === 'guest_photo'), 'the message to the family');
  await admin.open('/guest-photos'); await admin.sees('1 waiting'); await admin.act('show').click(); await admin.toast('Guests can see it now');
  await other.open(path); await other.sees('From other guests'); await other.act('see').click(); const img = other.sheet().locator('img.photo-full'); await img.waitFor(); await other.waitForFunction(() => document.querySelector('dialog[open] img.photo-full')?.naturalWidth > 300);
  await other.sheet().locator('[data-gone]').click(); await other.sheet().locator('[data-yes]').click(); await other.toast('The family will look at it'); same(await other.locator('#page .photo').count(), 0, 'it is taken down at once');
  await admin.open('/notifications'); await admin.sees('Someone asked to remove a guest photo');
  await admin.open('/guest-photos'); await admin.sees('Someone asked to remove it'); await admin.act('hide').click(); await admin.toast('Hidden from guests');
  await admin.act('tab', 'codes').click(); await admin.act('block').click(); await admin.sheet().locator('[data-yes]').click(); await admin.toast('is blocked');
  await admin.act('link').click(); await admin.sheet().locator('[data-do=end]').click(); await admin.sheet().locator('[data-yes]').click(); await admin.toast('The code has ended');
  t.expect.push('404 /api/p/'); await other.goto(base + path); await other.sees('This photo page is closed');
  for (const p of [admin, guest, other]) await p.done();
}

// At the door: a guest shows the code of their own reply page, others are found by name, and a second phone without a signal joins in later.
export async function checkin(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), kid = await joinAs(me, w.id, 'Kiran', 'helper', { relation: 'Brother' }), m = w.main.id;
  const [shah, aunty, iyer] = await put(me, w.id, [coming('Shah family', 4, [m]), coming('Lakshmi aunty', 2, [m]), coming('Dr Iyer', 3, [m])]);
  const guest = await person(t, 'guest', { deviceScaleFactor: 2 }); await guest.open(`/rsvp/${shah.rsvp}`); await guest.sees('Your code for the door');
  const code = await guest.locator('section', { hasText: 'Your code for the door' }).screenshot(); await guest.done();
  const admin = await person(t, 'admin', { token: me.token }); await admin.open(`/person/${kid.id}`); await admin.locator('#may-door').click(); await admin.toast('Kiran can check guests in now');
  await admin.open('/checkin'); const tab = admin.act('cer', m); if (await tab.count()) await tab.click(); await admin.sees('0 of 3 families came'); await admin.act('scan').click();
  const [chooser] = await Promise.all([admin.waitForEvent('filechooser'), admin.sheet().locator('[data-photo]').click()]); await chooser.setFiles({ name: 'code.png', mimeType: 'image/png', buffer: code });
  await admin.sheet().getByText('How many people are here?').waitFor(); await admin.fill1({ n: 3 }); await admin.sheet().locator('[type=submit]').click(); await admin.sheet().getByText('3 people checked in').waitFor(); await admin.sheet().locator('.sheet-foot [data-close]').click(); await admin.shut();
  await admin.fill('#door-q', 'lakshmi'); await admin.act('all', aunty.id).click(); await admin.toast('2 people are here');
  // The helper has only the door, and loses the signal.
  const kiran = await person(t, 'Kiran', { token: kid.token }); await kiran.open('/checkin'); await kiran.sees('Dr Iyer'); const t2 = kiran.act('cer', m); if (await t2.count()) await t2.click(); is(!(await kiran.items('guest')).length, 'a helper at the door gets no guest list');
  await kiran.context().setOffline(true); t.expect.push('net::', 'Failed'); await kiran.act('all', iyer.id).click(); await kiran.sees('safe on this phone'); await kiran.context().setOffline(false);
  const counts = await until(async () => { const r = (await admin.api('GET', `/weddings/${w.id}/checkin`)).json.counts[m]; return r.arrived === 8 && r; }, 'all three phones and names to add up'); same([counts.families, counts.expected], [3, 9], 'families and people');
  await admin.open('/checkin'); const t3 = admin.act('cer', m); if (await t3.count()) await t3.click(); await admin.sees('3 of 3 families came'); await admin.done(); await kiran.done();
}

// A guest tells their train on the reply page, the family gives a driver, and the guest sees who meets them.
export async function journey(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), [g] = await put(me, w.id, [coming('Shah family', 4, [w.main.id], { phone: '9845055502' })]);
  const guest = await person(t, 'guest'), admin = await person(t, 'admin', { token: me.token }); await guest.open(`/rsvp/${g.rsvp}`); await guest.act('newTrip', 'arriving').click();
  await guest.fill1({ mode: 'train', date: day(52), time: '07:40', number: '12627', place: 'Mysuru Junction', people: 4 }); await guest.sheet().locator('[type=submit]').click(); await guest.toast('The family can see your journey now'); await guest.sees('12627');
  await admin.open('/travel'); await admin.sees('Shah family'); await admin.saved('trip', (d) => d.number === '12627');
  await until(async () => (await admin.api('GET', '/notices')).json.notices?.some((n) => n.type === 'trip' && n.href === '/travel'), 'a message about the journey');
  await admin.act('tab', 'pickup').click(); await admin.act('give').click(); await admin.fill1({ driver: 'Manju', driverPhone: '9845066601', vehicle: 'White Innova' }); await admin.sheet().locator('[type=submit]').click(); await admin.toast('Manju will drive Shah family');
  await admin.act('share').click(); await until(() => (admin.outside || []).some((u) => u.includes('9845066601') && u.includes('12627')), 'the list on WhatsApp to the driver');
  await guest.open(`/rsvp/${g.rsvp}`); await guest.sees('Manju will meet you'); const saved = await admin.saved('trip'); await admin.open(`/travel?trip=${saved.id}`); await admin.act('state', 'reached').click(); await admin.saved('trip', (d) => d.status === 'reached'); await admin.done(); await guest.done();
}

// Two prices for one job. Only the chosen one counts, once, and it can be taken back.
export async function quotes(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token }), totals = () => p.evaluate(async () => { const m = (await import('/js/core.js')).money(); return [m.used, m.paid]; });
  const quote = async (v) => { await p.act('add').click(); await p.fill1({ vendor: 'new' }); await p.fill1(v); await p.sheet().locator('.sheet-foot [type=submit]').click(); await p.toast(`Quote from ${v.newName} saved`); await p.shut(); };
  await p.open('/quotes'); await quote({ newName: 'Annapurna Caterers', job: 'Catering', per: 'one plate', amount: '800', count: '300', advance: '50000', includes: 'Breakfast\nLunch' });
  await p.open('/quotes/Catering'); await quote({ newName: 'Udupi Kitchen', job: 'Catering', per: 'everything', amount: '260000', includes: 'Lunch' });
  await p.sees('₹2,40,000'); await p.sees('₹2,60,000'); await p.sees('₹20,000 more'); await p.sees('Lowest'); same(await totals(), [0, 0], 'a quote is not a cost');
  await p.act('only', 'diff').click(); await p.sees('Not mentioned'); const q = await p.saved('quote', (d) => d.per === 'one plate');
  await p.act('choose', q.id).click(); await p.sheet().getByText('Booked. When will you pay?').waitFor(); await p.sheet().locator('.sheet-foot [type=submit]').click(); await p.toast('Payments saved'); await p.shut(); await p.sees('Annapurna Caterers is booked');
  same(await totals(), [240000, 0], 'the chosen price counts once'); same((await p.items('payment')).map((x) => x.data.amount).sort((a, b) => a - b), [50000, 190000], 'advance and the rest'); same((await p.items('vendor')).map((x) => [x.data.name, x.data.status]).sort(), [['Annapurna Caterers', 'booked'], ['Udupi Kitchen', 'looking']], 'who is booked');
  await p.open('/budget'); await p.sees('₹2.4 L'); await p.open('/quotes/Catering'); await p.act('unchoose', q.id).click(); await p.toast('is not booked any more'); same(await totals(), [0, 0], 'taken back'); await p.done();
}

// Gifts written down with no signal, even after the page is opened again. One answer of the server is lost on the way. Each is saved once.
export async function shagun(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), [g] = await put(me, w.id, [coming('Shah family', 4, [w.main.id])]), kid = await joinAs(me, w.id, 'Kiran', 'helper', { relation: 'Brother' });
  const p = await person(t, 'gift table', { token: me.token, serviceWorkers: 'allow' }), write = async (from, side, amount) => { await p.fill('#g-from', from); await p.locator(`#desk [name=side][value=${side}]`).evaluate((e) => e.click()); await p.locator('#desk [name=how][value=cash]').evaluate((e) => e.click()); for (const k of String(amount)) await p.locator(`[data-key="${k}"]`).click(); await p.locator('#desk [type=submit]').click(); await p.sees(`${from}, ₹${amount.toLocaleString('en-IN')} saved`); };
  await p.open('/shagun'); await kept(p, '/js/pages/shagun.js', '/js/pages/payments.js', '/js/pages/shop.js'); await p.waitForTimeout(1800);   // the copy of the plan is written after a moment
  await p.context().setOffline(true); t.expect.push('net::', 'Failed', 'fetch', 'Push'); await p.goto(`${base}/shagun`); await p.sees('sent later');
  await write('Shah family', 'bride', 5001); await write('Rao uncle', 'groom', 1100); await p.sees('2 entries are kept on this phone'); same((await call(me.token, 'GET', `/weddings/${w.id}/sync?since=0`)).items.filter((i) => i.kind === 'gift').length, 0, 'nothing has left the phone');
  let lost = 0; await p.context().route('**/gift-desk', async (r) => { if (r.request().method() === 'POST' && !lost++) { await fetch(r.request().url(), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${me.token}` }, body: r.request().postData() }); return r.abort('connectionreset'); } return r.fallback(); });
  await p.context().setOffline(false); await until(async () => { await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(500); return lost > 1 && !(await p.locator('#page').innerText()).includes('kept on this phone'); }, 'the gifts to be sent again');
  const all = await p.items('gift'); same(all.map((x) => [x.data.from, x.data.amount, x.data.guest || null]).sort(), [['Rao uncle', 1100, null], ['Shah family', 5001, g.id]], 'each gift once'); await p.act('tab', 'sums').click(); await p.sees('₹6,101');
  const [csv] = await Promise.all([p.waitForEvent('download'), (async () => { await p.act('tab', 'list').click(); await p.act('file').click(); })()]); is(/\.csv$/.test(csv.suggestedFilename()), 'the register as a file');
  // A helper may be let in to write gifts down, without the totals.
  await p.open(`/person/${kid.id}`); await p.locator('#may-gifts').click(); await p.toast('Kiran can write down gifts now'); const kiran = await person(t, 'Kiran', { token: kid.token }); await kiran.open('/shagun'); await kiran.locator('#g-from').waitFor(); is(!/6,101|Rao uncle|Totals/.test(await kiran.locator('#page').innerText()), 'no totals and no other entries for him'); await kiran.done(); await p.done();
}

// The order of the songs and dances, and both families as a tree.
export async function evening(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token }), c = w.items.find((i) => i.kind === 'ceremony' && /sangeet/i.test(`${i.data.key} ${i.data.name}`)) || w.main;
  await p.open(`/sangeet?at=${c.id}`); for (const [title, minutes] of [['Cousins dance', 5], ['Parents song', 4], ['Bride and groom', 6]]) { await p.act('add').click(); await p.fill1({ title, minutes, performers: 'The family' }); await saveForm(p); await p.saved('performance', (d) => d.title === title); }
  await p.sees('15'); await p.act('order').click(); const last = await p.saved('performance', (d) => d.title === 'Bride and groom'); await p.act('up', last.id).click(); const order = async () => (await p.items('performance')).sort((a, b) => a.data.order - b.data.order).map((x) => x.data.title);
  await until(async () => (await order())[1] === 'Bride and groom', 'the new order'); await p.open('/sangeet'); same(await p.locator('#page ol .row-title').allInnerTexts(), ['Cousins dance', 'Bride and groom', 'Parents song'], 'the order after opening again');
  await p.act('order').click(); const dots = p.locator('#page [data-drag]').last(); await dots.evaluate((e) => e.scrollIntoView({ block: 'center' })); const grip = await dots.boundingBox(); await p.mouse.move(grip.x + 12, grip.y + 12); await p.mouse.down(); await p.mouse.move(grip.x + 12, grip.y - 160, { steps: 12 }); await p.mouse.up(); await until(async () => (await order())[0] === 'Parents song', 'the order after dragging');
  await p.open(`/sangeet?show=${last.id}`); await p.act('ready').click(); await p.saved('performance', (d) => d.title === 'Bride and groom' && d.ready); await p.act('practice').click(); await p.fill1({ practiceDate: day(6), practiceTime: '18:00' }); await saveForm(p); await p.act('remind').click(); await p.saved('todo', (d) => /Bride and groom|practice/i.test(d.title) && d.remind === '17:00');
  // The tree
  await p.open('/family'); await p.locator('#page a[href="/tree"]').click(); await p.sees('Family tree'); await p.act('begin').click(); await p.fill1({ m: 'Savitri Rao', f: 'Ramesh Rao', mm: 'Ajji' }); await p.sheet().locator('[data-save]').click(); await p.toast('4 people added');
  const people = await p.items('relative'), of = (n) => people.find((x) => x.data.name === n); await until(async () => { const r = (await p.items('relative')).find((x) => x.data.relation === 'Bride'); return r.data.parents?.length === 2; }, 'her parents to be linked'); same((await p.items('relative')).find((x) => x.data.name === 'Savitri Rao').data.partner, of('Ramesh Rao').id, 'husband and wife');
  await p.act('how').click(); await p.sees('Not on the guest list'); await p.open(`/tree?who=${of('Ajji').id}`); await p.act('invite').click(); await p.sheet().locator('[data-save]').click(); await p.toast('is on the guest list'); const guest = await p.saved('guest', (d) => /Ajji/.test(d.name)); await p.saved('relative', (d) => d.name === 'Ajji' && d.guest === guest.id);
  await p.open(`/tree?who=${of('Savitri Rao').id}`); await p.locator('#page [data-act=kin][data-id^="sibling"]').click(); await p.fill1({ name: 'Usha' }); await saveForm(p); same((await p.saved('relative', (d) => d.name === 'Usha')).data.parents, [of('Ajji').id], 'her sister has the same mother'); await p.done();
}

// Who to call, also with no signal, and a voice note on a task that the other family member can play.
export async function care(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), kid = await joinAs(me, w.id, 'Kiran', 'helper', { relation: 'Brother' }), p = await person(t, 'admin', { token: me.token });
  await p.open('/today'); await p.locator('#page a[href="/help-now"]').first().click(); await p.locator('#page a[href="tel:112"]').waitFor(); await p.act('add').click(); await p.fill1({ name: 'Dr Kamath', role: 'Doctor', phone: '98450 77701', notes: 'Day and night' }); await saveForm(p); await p.saved('contact', (d) => d.name === 'Dr Kamath');
  const kiran = await person(t, 'Kiran', { token: kid.token, serviceWorkers: 'allow' }); await kiran.open('/help-now'); await kiran.locator('#page a[href^="tel:"][href*="9845077701"]').waitFor(); await kept(kiran, '/js/pages/helpnow.js'); await kiran.waitForTimeout(1800);
  await kiran.context().setOffline(true); t.expect.push('net::', 'Failed', 'fetch', 'Push'); await kiran.goto(`${base}/help-now`); await kiran.sees('Dr Kamath'); await kiran.locator('#page a[href="tel:112"]').waitFor(); await kiran.context().setOffline(false); await kiran.evaluate(() => dispatchEvent(new Event('online')));
  // A microphone that hums stands in for a real one. Recording, sending and playing are real.
  await p.context().addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); await c.resume(); return d.stream; }; });
  const task = w.items.find((i) => i.kind === 'task'); await p.open(`/task/${task.id}`); await p.act('app-voice-add').click(); const hold = p.sheet().locator('[data-hold]'); await until(async () => { await hold.click(); return p.sheet().getByText('We are listening').waitFor({ timeout: 4000 }).then(() => true, () => false); }, 'the recording to start');   // on a slow computer the first press can count as a hold that ended
  await p.waitForTimeout(2200); await hold.click();
  await p.sheet().locator('[name=words]').fill('Ask for the blue one'); await p.sheet().locator('[data-save]').click(); await p.toast('Voice note saved'); await p.saved('task', (d) => /Ask for the blue one/.test(d.notes || ''));
  await kiran.open(`/task/${task.id}`); const play = kiran.act('app-voice'); await play.click(); await kiran.locator('#page [data-act=app-voice][aria-label=Pause]').waitFor(); const id = await play.getAttribute('data-id'); is(await kiran.evaluate(async (x) => (await (await fetch(`/api/sounds/${x}`)).arrayBuffer()).byteLength > 1000, id), 'the sound itself');
  await p.act('app-voice-drop').click(); await p.sheet().locator('[data-yes]').click(); await p.toast('Voice note deleted'); t.expect.push('404 /api/sounds'); same((await p.api('GET', `/sounds/${id}`)).status, 404, 'gone for good'); await p.done(); await kiran.done();
}

// Three days after the wedding: papers, rentals, payments, thank-yous, and the names only if they want.
export async function after(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), p = await person(t, 'admin', { token: me.token }); await call(me.token, 'PATCH', `/weddings/${w.id}`, { date: day(-3) });
  const [cater] = await put(me, w.id, [['vendor', { name: 'Lakshmi Caterers', category: 'Catering', status: 'booked', cost: 90000 }], ['jewel', { name: 'Temple necklace', rented: true, status: 'collected', jeweller: 'Sri Ganesh' }], ['gift', { from: 'Shah family', what: 'Silver lamp', side: 'bride' }]]);
  await p.open('/after'); await p.sees('Married on'); await p.locator('#after-state').selectOption('Karnataka'); await p.sees('Check with your registrar');
  // The starting plan already has this step, so it is shown and not offered twice. Without it, one press puts it on the list.
  const mine = w.items.find((i) => i.kind === 'task' && /^Register the marriage/.test(i.data.title)); await p.locator(`#page a[href="/task/${mine.id}"]`).first().waitFor(); same(await p.act('register').count(), 0, 'no second registration step');
  await call(me.token, 'DELETE', `/weddings/${w.id}/items`, { ids: [mine.id] }); await p.open('/after'); await p.act('register').click(); await p.saved('task', (d) => d.title === 'Register our marriage' && d.due >= day(0));
  await p.sees('Temple necklace'); await p.act('back').click(); await p.saved('jewel', (d) => d.status === 'returned'); await p.sees('₹90,000 left'); await p.sees('Shah family'); await p.sees('A marriage does not change them'); const fold = p.locator('#page details[data-fold=names] summary'); await fold.evaluate((e) => e.scrollIntoView({ block: 'center' })); await fold.click();   // clear of the message with Undo, which stays 20 seconds
  await p.act('names').click(); await until(async () => (await p.items('todo', (d) => /Aadhaar/.test(d.title))).length === 1, 'the steps on her own list');
  is((await p.items('vendor'))[0].id === cater.id && (await p.locator('#page a[href="/guest-photos"]').count()) > 0, 'the photos of guests'); await p.done();
}

// Report: on a comment, a photo, a voice note and a person. Never on one's own things.
export async function reports(t) {
  const me = await newPerson('Meera Rao'), w = await plan(me), kid = await joinAs(me, w.id, 'Kiran', 'editor', { relation: 'Brother' }), task = w.items.find((i) => i.kind === 'task'), W = `/weddings/${w.id}`;
  await call(kid.token, 'POST', `${W}/comments`, { item: task.id, text: 'Something rude' }); await call(me.token, 'POST', `${W}/comments`, { item: task.id, text: 'My own words' });
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(900, 5)]).toString('base64'), jpg = (await file()).buffer.toString('base64');
  await call(kid.token, 'POST', `${W}/sounds`, { item: task.id, audio: webm, seconds: 3 }); await call(kid.token, 'POST', `${W}/photos`, { item: task.id, image: jpg, thumb: jpg });
  const p = await person(t, 'admin', { token: me.token }), button = (kind) => p.locator(`#page [data-act="app-report"][data-kind="${kind}"]`);
  const send = async (reason, name) => { await p.sheet().locator('form').waitFor(); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/report-${name}.png` }); await p.fill1({ reason }); await p.sheet().locator('[type=submit]').click(); await p.toast('We will look at it'); };
  await p.open(`/task/${task.id}`); await p.sees('Something rude'); await button('sound').waitFor(); same(await button('comment').count(), 1, 'only the comment of someone else');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/report-task.png`, fullPage: true });
  await button('comment').click(); await send('rude', 'comment'); await p.shut(); await button('sound').click(); await send('private', 'sound'); await p.shut();
  await p.act('app-photo').click(); await p.sheet().locator('[data-report]').waitFor(); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/report-photo-view.png` }); await p.sheet().locator('[data-report]').click(); await send('unsafe', 'photo');
  await p.open(`/person/${kid.id}`); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/report-person.png`, fullPage: true }); await button('person').click(); await send('other', 'person');
  await p.open(`/person/${me.id}`); same(await button('person').count(), 0, 'nobody reports themselves');
  same((await p.api('GET', '/export')).json.reports.map((r) => [r.about, r.reason]).sort(), [['comment', 'rude'], ['person', 'other'], ['photo', 'unsafe'], ['sound', 'private']], 'the kept reports');
  await p.done();
}
