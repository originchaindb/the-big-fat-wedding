// Ways back in without a password: moving to a new phone, the recovery code, and proving an email address.
// The new phone gets its key (`ticket`) at the start. The key opens nothing until the move is finished,
// so asking again after a lost answer is always safe. Only hashes of keys and codes are stored.
import { fail, netOf, newCode, newDigits, newToken, deviceRow, readCode, readDevice, readEmail, sha, spaced } from './auth.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, TRIES = 5;
const ENDED = 'This has ended. Please start again.', WRONG = 'That code is not right. Please check it and try again.';
const isTicket = (t) => typeof t === 'string' && /^[\w-]{43}$/.test(t);

export function createMoves({ db, lock, limiter, notify, mailer, now, signedIn, titlesOf, appUrl }) {
  const blank = { kind: '', user_id: '', state: '', device: '{}', code: '', email: '', tries: 0, ready: 0 };
  const live = (m) => m && Number(m.expires) > now();
  const device = (b) => ({ ...readDevice(b.device), keep: b.keepBoth === true });
  const show = (m) => { const d = JSON.parse(m.device); return { id: m.id, kind: m.kind, state: m.state, device: { name: d.name, platform: d.platform }, ready: Number(m.ready) || null, expires: Number(m.expires) }; };
  async function byTicket(ticket) {
    const m = isTicket(ticket) ? await db.get('moves', sha(ticket)) : null;
    return live(m) ? m : fail(404, ENDED);
  }

  // Lets the new phone in. out: which older phones are signed out ('all', one device id, or none).
  async function finish(m, out) {
    const d = JSON.parse(m.device), old = out === 'all' ? (await db.find('devices', { user_id: m.user_id })).map((x) => x.id).filter((id) => id !== m.id) : out ? [out] : [];
    const user = await db.tx(async (t) => {
      const u = await t.get('users', m.user_id);
      // The owner corrected their email while this was waiting: it no longer opens anything.
      if (!u || (m.kind === 'email' && u.email !== m.email)) return null;
      // A recovery code made before may be in the hands of whoever has the lost phone, or planted the account: it ends here.
      if (m.kind === 'email') await t.put('users', { ...u, email: m.email, email_ok: 1, recovery: '' });
      await t.put('devices', deviceRow(m.id, u.id, d, now()));
      for (const id of old) await t.del('devices', id);
      await t.put('moves', { ...m, state: 'done', code: '', expires: now() + HOUR });
      return u;
    });
    if (!user) fail(404, ENDED);
    notify.emit({ type: 'moved', uid: user.id, device: d.name, kept: !old.length });
    if (user.email && Number(user.email_ok)) mailer.later('receipt', user.email, { name: user.name, device: d.name, when: now() });
  }
  // The email is proved. If the account had proved it too, open it now; if not, its owner gets a day to refuse.
  async function enter(m, user, keep) {
    const d = JSON.parse(m.device);
    d.keep = keep ?? d.keep;
    const next = { ...m, user_id: user.id, code: '', device: JSON.stringify(d) };
    if (Number(user.email_ok)) return finish(next, d.keep ? '' : 'all');
    await db.put('moves', { ...next, state: 'asked', ready: now() + DAY, expires: now() + 8 * DAY });
    notify.emit({ type: 'move', uid: user.id, move: m.id, device: d.name });
  }
  async function answer(c, ticket) {
    const id = isTicket(ticket) && sha(ticket);
    if (!id) fail(404, ENDED);
    let m = await db.get('moves', id);
    if (m?.state === 'asked' && live(m) && Number(m.ready) && Number(m.ready) <= now()) {
      await lock(`move:${id}`, async () => { m = await db.get('moves', id); if (m?.state === 'asked') await finish(m, 'all'); });   // only for an address that was typed, never proved: nobody else stays inside
      m = await db.get('moves', id);
    }
    if (!live(m)) fail(404, ENDED);
    if (m.state === 'done') {
      const d = await db.get('devices', id), user = d && await db.get('users', d.user_id);
      return user ? signedIn(c, user, ticket, { state: 'done' }) : fail(404, ENDED);
    }
    if (m.state === 'choose') {
      const users = await db.find('users', { email: m.email });
      return { body: { state: 'choose', accounts: await Promise.all(users.map(async (u) => ({ id: u.id, name: u.name, weddings: await titlesOf(u.id) }))) } };
    }
    return { body: { state: { asked: 'waiting', refused: 'refused' }[m.state] || fail(404, ENDED), ready: Number(m.ready) || null } };
  }
  // Checks a 6-digit code: 5 tries, then it is over.
  async function checkCode(m, ticket, given) {
    const code = typeof given === 'string' ? given.replace(/\D/g, '') : '';
    if (m.state !== 'code' || m.tries >= TRIES) fail(404, ENDED);
    if (code.length !== 6 || sha(`${ticket}:${code}`) !== m.code) {
      const left = TRIES - m.tries - 1;
      await db.put('moves', { ...m, tries: Number(m.tries) + 1 });
      fail(400, left ? WRONG : 'That code is not right, and it has now ended. Please ask for a new one.', { code: 'Please check the code' });
    }
  }
  // By address, and for IPv6 also by the wider network, where one person can have thousands of addresses.
  const byNet = (rule, ip) => { limiter.take(rule, ip); if (netOf(ip) !== ip) limiter.take(rule, `net:${netOf(ip)}`, limiter.max(rule) * 3); };
  // Counts one mail that really goes out. Confirming and moving have their own, so one cannot use up the other.
  function countMail(kind) {
    const max = limiter.max('mailAll'), n = limiter.take('mailAll', kind);
    if (n === Math.ceil(max * 0.8)) console.error(`ALERT: 80% of today's ${kind} codes are used (${n} of ${max})`);
  }
  // Same work and same answer for every address, known or not.
  async function sendCode(kind, email, more, ip) {
    // Three an hour from one connection, and a wider limit for all, so that a stranger cannot use up someone's codes.
    limiter.take('email', `${kind}:${netOf(ip)}:${sha(email)}`);
    limiter.take('emailAll', `${kind}:${sha(email)}`); limiter.take('emailDay', `${kind}:${sha(email)}`);
    if (kind === 'confirm') countMail(kind);
    const ticket = newToken(), code = newDigits();
    await db.put('moves', { ...blank, ...more, id: sha(ticket), kind, state: 'code', email, code: sha(`${ticket}:${code}`), created: now(), expires: now() + 10 * MIN });
    mailer.later('code', email, async () => {
      // here, so that made-up addresses use up nothing. Proved accounts have their own count, which strangers cannot use up.
      if (kind === 'email') { const users = await db.find('users', { email }); if (!users.length) return null; countMail(users.some((u) => Number(u.email_ok)) ? 'proved' : kind); }
      // No name: anyone can type any name next to someone else's address.
      return { name: '', code, minutes: 10, purpose: kind === 'email' ? 'move' : 'confirm' };
    });
    return ticket;
  }
  // The email of this account changed or was proved: moves that wait on an email end.
  async function endEmailMoves(uid) {
    for (const m of await db.find('moves', { user_id: uid })) if (m.kind === 'email' && m.state !== 'done') await db.del('moves', m.id);
  }
  const needMail = () => { if (!mailer.ready) fail(503, 'We cannot send emails yet. Please use another way.'); };
  const emailIn = (b) => readEmail(b.email) || fail(400, 'Please check the email address.', { email: 'Please check the email address' });
  async function mine(id, c) { const m = /^[0-9a-f]{64}$/.test(id) ? await db.get('moves', id) : null; return live(m) && m.user_id === c.user.id ? m : fail(404, ENDED); }

  const routes = [
    // 1. Old phone in hand.
    ['POST', '/api/moves', { user: true }, async (c) => lock(`user:${c.user.id}`, async () => {
      limiter.take('token', `moves:${c.user.id}`);
      const code = newCode(8), old = (await db.find('moves', { user_id: c.user.id })).filter((m) => m.kind === 'link' && m.state !== 'done');
      const row = { ...blank, id: sha(newToken()), kind: 'link', user_id: c.user.id, state: 'open', code: sha(`move:${code}`), created: now(), expires: now() + 10 * MIN };
      await db.tx(async (t) => { for (const o of old) await t.del('moves', o.id); await t.put('moves', row); });
      return { status: 201, body: { code: spaced(code), url: `${appUrl || c.origin}/move?code=${code}`, expires: Number(row.expires) } };
    })],
    ['POST', '/api/move/code', { limit: 'move' }, async (c) => {
      const code = readCode(c.body.code, 8) || fail(400, WRONG, { code: 'The code has 8 letters and numbers' }), hash = sha(`move:${code}`), ticket = newToken();
      const m = await lock(`code:${hash}`, async () => {
        const [m] = await db.find('moves', { code: hash }, { limit: 1 });
        if (!live(m) || m.state !== 'open') fail(400, WRONG, { code: 'Please check the code' });
        const next = { ...m, id: sha(ticket), state: 'asked', code: '', device: JSON.stringify(device(c.body)) };
        await db.tx(async (t) => { await t.del('moves', m.id); await t.put('moves', next); });
        return next;
      });
      notify.emit({ type: 'move', uid: m.user_id, move: m.id, device: JSON.parse(m.device).name });
      return { status: 201, body: { ticket, state: 'waiting', expires: Number(m.expires) } };
    }],
    ['GET', '/api/moves', { user: true }, async (c) => ({ body: { moves: (await db.find('moves', { user_id: c.user.id })).filter((m) => live(m) && ['open', 'asked', 'done'].includes(m.state) && m.kind !== 'confirm').map(show) } })],
    ['POST', '/api/moves/:id', { user: true }, async (c, id) => lock(`move:${id}`, async () => {
      const m = await mine(id, c);
      if (typeof c.body.approve !== 'boolean') fail(400, 'Please choose yes or no.');
      if (m.state !== 'asked') fail(404, ENDED);
      // They proved an address this account only typed. If a stranger typed it, the stranger must not stay inside.
      const only = m.kind === 'email' && !Number(c.user.email_ok), keep = c.body.keepBoth === true && !only;
      if (c.body.approve) await finish(m, only ? 'all' : keep ? '' : c.device.id);
      else await db.put('moves', { ...m, state: 'refused', expires: now() + HOUR });
      return { body: { state: c.body.approve ? 'done' : 'refused', signedOut: c.body.approve && !keep } };
    })],
    // 2. A code by email.
    ['POST', '/api/move/email', { limit: 'move' }, async (c) => { needMail(); const email = emailIn(c.body); byNet('code', c.ip); return { status: 201, body: { ticket: await sendCode('email', email, { device: JSON.stringify(device(c.body)) }, c.ip) } }; }],
    ['POST', '/api/move/email/check', { limit: 'move' }, async (c) => {
      const { ticket, code } = c.body;
      await byTicket(ticket);
      await lock(`move:${sha(ticket)}`, async () => {
        const m = await byTicket(ticket);
        if (m.kind !== 'email') fail(404, ENDED);
        await checkCode(m, ticket, code);
        const users = await db.find('users', { email: m.email });
        if (!users.length) fail(400, WRONG, { code: 'Please check the code' });
        if (users.length === 1) await enter(m, users[0]);
        else await db.put('moves', { ...m, state: 'choose', code: '', expires: now() + 30 * MIN });
      });
      return answer(c, ticket);
    }],
    ['POST', '/api/move/choose', { limit: 'move' }, async (c) => {
      const { ticket } = c.body;
      await byTicket(ticket);
      await lock(`move:${sha(ticket)}`, async () => {
        const m = await byTicket(ticket), user = m.state === 'choose' && (await db.find('users', { email: m.email })).find((u) => u.id === c.body.user);
        if (!user) fail(400, 'Please choose one from the list.');
        await enter(m, user, typeof c.body.keepBoth === 'boolean' ? c.body.keepBoth : undefined);
      });
      return answer(c, ticket);
    }],
    // The new phone asks this every few seconds while it waits.
    ['POST', '/api/move/check', { limit: 'move' }, async (c) => answer(c, c.body.ticket)],
    // 3. The recovery code.
    ['POST', '/api/recovery', { user: true }, async (c) => {
      const code = newCode(16);
      await db.tx(async (t) => { const u = await t.get('users', c.user.id); if (u) await t.put('users', { ...u, recovery: sha(`recovery:${code}`) }); });
      return { status: 201, body: { code: spaced(code) } };
    }],
    ['POST', '/api/move/recovery', { limit: 'move' }, async (c) => {
      const code = readCode(c.body.code, 16) || fail(400, WRONG, { code: 'The code has 16 letters and numbers' }), hash = sha(`recovery:${code}`), ticket = newToken();
      await lock(`code:${hash}`, async () => {
        const [u] = await db.find('users', { recovery: hash }, { limit: 1 });
        if (!u) fail(400, WRONG, { code: 'Please check the code' });
        const d = device(c.body);
        await finish({ ...blank, id: sha(ticket), kind: 'recovery', user_id: u.id, device: JSON.stringify(d), created: now(), expires: now() + HOUR }, d.keep ? '' : 'all');
        // Used once; the app then offers a new one.
        await db.tx(async (t) => { const x = await t.get('users', u.id); if (x?.recovery === hash) await t.put('users', { ...x, recovery: '' }); });
      });
      return answer(c, ticket);
    }],

    // Proving an email address from a phone that is signed in.
    ['POST', '/api/email', { user: true }, async (c) => {
      const email = emailIn(c.body), known = Number(c.user.email_ok) && c.user.email === email;
      // A proved address stays until the new one is proved.
      if (!Number(c.user.email_ok)) {
        await db.tx(async (t) => { const u = await t.get('users', c.user.id); if (u && !Number(u.email_ok)) await t.put('users', { ...u, email }); });
        if (c.user.email !== email) await endEmailMoves(c.user.id);
      }
      if (known || !mailer.ready) return { body: { ticket: null, emailOk: Boolean(known) } };
      limiter.take('prove', c.user.id); byNet('codeProve', c.ip);
      return { status: 201, body: { ticket: await sendCode('confirm', email, { user_id: c.user.id }, c.ip), emailOk: false } };
    }],
    ['POST', '/api/email/confirm', { user: true }, async (c) => {
      const { ticket, code } = c.body;
      await byTicket(ticket);
      return lock(`move:${sha(ticket)}`, async () => {
        const m = await byTicket(ticket);
        if (m.kind !== 'confirm' || m.user_id !== c.user.id) fail(404, ENDED);
        await checkCode(m, ticket, code);
        const before = await db.tx(async (t) => { const u = await t.get('users', c.user.id); if (u) await t.put('users', { ...u, email: m.email, email_ok: 1 }); await t.del('moves', m.id); return u; });
        // The old address hears of it, in case someone else holds the phone.
        if (before && Number(before.email_ok) && before.email && before.email !== m.email) mailer.later('changed', before.email, { when: now() });
        await endEmailMoves(c.user.id);
        return { body: { email: m.email, emailOk: true } };
      });
    }],

    // Phones and browsers that are signed in.
    ['GET', '/api/devices', { user: true }, async (c) => ({ body: { devices: (await db.find('devices', { user_id: c.user.id })).sort((a, b) => b.seen - a.seen).map((d) => ({ id: d.id, name: d.name, platform: d.platform, created: Number(d.created), seen: Number(d.seen), current: d.id === c.device.id })) } })],
    ['DELETE', '/api/devices/:id', { user: true }, async (c, id) => {
      const d = /^[0-9a-f]{64}$/.test(id) ? await db.get('devices', id) : null;
      if (d?.user_id !== c.user.id) fail(404, 'We could not find that phone.');
      await db.del('devices', id);
      // Whoever has that phone may have made the recovery code on it.
      if (id !== c.device.id) await db.tx(async (t) => { const u = await t.get('users', c.user.id); if (u?.recovery) await t.put('users', { ...u, recovery: '' }); });
      if (id === c.device.id) c.signOut();
      return { body: { ok: true } };
    }],
  ];

  async function sweep() {
    for (const kind of ['link', 'email', 'confirm', 'recovery']) for (const m of await db.find('moves', { kind })) if (!live(m)) await db.del('moves', m.id);
  }
  return { routes, sweep };
}
