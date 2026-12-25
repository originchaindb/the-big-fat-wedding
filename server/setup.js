// The setup page: the only thing this server shows until the app is linked to a database.
//
// Whoever can open it chooses the database, so every call needs the setup key. The key is made at each start and is
// printed only in the terminal, inside the link. After the # it never reaches a server log.
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LinkError, checkAddress, checkToken, createAccount, createGoogle } from './originchaindb.js';

const sha = (s) => createHash('sha256').update(String(s)).digest();
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const HERE = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;   // one click works only when the browser and this server are on one computer

// link({ url, token }, isNew) makes the tables and saves the link. isNew: the key was made just now and is never shown again, so it is saved first, before anything waits.
// check() throws a LinkError when there is no place to save a key. It runs before a key is made.
// patience: how long, in ms, a database may refuse a key that was made just now. It can need some minutes to hear of it.
// onDone runs when the tables are there and the page has been told, or a few seconds later if nobody is looking.
export function createSetup({ link, serve, headers = () => {}, account = createAccount(), google = createGoogle(), key = randomBytes(18).toString('base64url'), onDone = () => {}, linger = 5000, check = () => {}, patience = 180_000, pause = 5000 }) {
  let state = { step: 'details' }, linked = null, held = null, busy = null, me = null, source = account;   // busy: ends with the step that runs now. source: how the person came in
  const wanted = sha(key);

  async function tables() {
    state = { step: 'working' };
    for (const until = Date.now() + patience; ;) try { await link(linked, linked.isNew); state = { step: 'done', ...(me && { me }) }; setTimeout(onDone, linger); return; } catch (e) {
      const refused = e?.status === 401 || e?.status === 403;
      if (refused && linked.isNew && Date.now() + pause < until) { await new Promise((r) => setTimeout(r, pause)); continue; }
      console.error('Setup: the tables could not be made:', e?.message);
      // A typed key that is refused will never work. Anything else is worth another try with the same link.
      state = refused && !linked.isNew ? { step: 'details', error: 'The database did not accept this key. Please check it and link again.' }
        : { step: 'retry', error: e instanceof LinkError ? e.message : linked.isNew ? 'Your database is made, but it is not ready yet. This can take some minutes. Please try again.' : 'This database did not answer. If it was asleep, it can take a minute, so please try again. If the address is not right, start again.' };
      if (state.step === 'details') linked = null;
      return;
    }
  }
  // Works on after the answer: the first start of a database can take longer than a browser waits.
  const go = (connection) => { linked = connection; state = { step: 'working' }; tables(); };
  const finish = async (get) => {
    check();
    const { me: who, ...got } = await get();
    if (got.held) { held = got.held; state = { step: 'held', name: held.name }; return; }
    me = !held && who?.name && who.email ? who : null;   // a new database has no people yet, so the planner need not ask who this is
    go({ ...got, isNew: true });   // saves the key first
    source.signOut();
  };
  // The browser is back from Google. It sees the page at once, and the page waits.
  async function arrive(get) {
    while (busy) await busy;   // another tab may be making a database just now
    if (['working', 'done'].includes(state.step) || (state.step === 'retry' && linked.isNew)) return;   // there is one already
    const was = { state, source, held };
    source = google; held = null; state = { step: 'working' };
    try { await finish(get); } catch (e) {
      if (!(e instanceof LinkError)) console.error('Setup failed:', e?.message);
      ({ source, held } = was);
      state = was.state.step === 'details' ? { step: 'details', error: e instanceof LinkError ? e.message : 'Something went wrong. Please try again.' } : was.state;   // whoever went on with the email meanwhile is not disturbed
    }
  }
  // What the page is told. The question comes first, because the state can change while it waits.
  const tell = async (more) => { const oneClick = state.step === 'details' && await google.offered(); return { ...state, ...(state.step === 'details' && { oneClick }), ...more }; };

  const steps = {
    // Where to send the browser. from: the address it sees this page at.
    async google({ from = '' }) {
      if (state.step !== 'details') throw new LinkError('Please start again.');
      if (!HERE.test(from)) throw new LinkError('This works only on the computer that runs the app. Please use your email.');
      check();
      const go = await google.begin(`${from}/setup/google`);
      state = { step: 'details' };   // an old message is not shown again
      return { go };
    },
    async start({ email = '', name = '', terms }) {
      email = String(email).trim(); name = String(name).replace(/\s+/g, ' ').trim();
      if ([...name].length < 2 || name.length > 80) throw new LinkError('Please type your name.');
      if (!EMAIL.test(email) || email.length > 200) throw new LinkError('Please check the email address.');
      if (terms !== true) throw new LinkError('Please read and accept the OriginChainDB terms first.');
      const { isNew } = await account.sendCode({ email, name });
      source = account;
      state = { step: 'code', email, isNew };
    },
    async code({ code = '' }) {
      if (!['code', 'second'].includes(state.step)) throw new LinkError('Please start again.');
      code = String(code).replace(/[\s-]/g, '');
      if (state.step === 'second') await account.enterSecondCode(code);
      else {
        if (!/^\d{6}$/.test(code)) throw new LinkError('The code has 6 numbers.');
        if ((await account.enterCode(code)).second) { state = { step: 'second' }; return; }
      }
      state = { step: 'signedIn' };
      await finish(() => account.freeDatabase());
    },
    // Signed in, but the database could not be made just then.
    async again() {
      if (state.step === 'signedIn') return finish(() => account.freeDatabase());
      if (state.step !== 'retry' || !linked) throw new LinkError('Please start again.');
      go(linked);
    },
    async renew({ sure }) {
      if (state.step !== 'held' || sure !== true) throw new LinkError('Please tick the box first.');
      try { await finish(() => source.renewKey(held.id)); } catch (e) { if (source === google) state = { step: 'details' }; throw e; }   // its code is used up
    },
    async paste({ url = '', token = '' }) { const typed = { url: checkAddress(url), token: checkToken(token) }; me = null; go(typed); account.signOut(); },   // that database can have people
    async restart() { if (state.step === 'done') throw new LinkError('This app is already linked.'); source.signOut(); held = linked = me = null; state = { step: 'details' }; },
  };

  const read = async (req) => {
    let size = 0; const parts = [];
    for await (const c of req) { size += c.length; if (size > 10_000) { req.destroy(); throw new LinkError('That is too long.'); } parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* said below */ }
    throw new LinkError('We could not read that. Please try again.');
  };

  const server = http.createServer(async (req, res) => {
    headers(res);
    res.setHeader('cache-control', 'no-store');
    const json = (status, value) => { const body = JSON.stringify(value); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) }); res.end(body); };
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/healthz') return json(200, { ok: true, setup: true });
      if (path.startsWith('/setup/api/')) {
        if (!timingSafeEqual(sha(req.headers['x-setup-key'] || ''), wanted)) return json(403, { error: 'Please open the setup link that is shown in the terminal.', key: false });   // 144 random bits: nobody guesses it
        const name = path.slice(11);
        if (req.method === 'GET' && name === 'state') {
          const now = busy && state.step === 'signedIn' ? { step: 'working' } : await tell();   // its database is being made
          if (now.step === 'done') res.once('finish', onDone);
          return json(200, now);
        }
        if (req.method !== 'POST' || !Object.hasOwn(steps, name)) return json(404, { error: 'Not found' });
        if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(415, { error: 'Please send JSON.' });
        const body = await read(req);
        if (busy || state.step === 'working') return json(409, { error: 'One moment, we are still working on the last step.' });
        let free; busy = new Promise((r) => { free = r; });
        let more, bad;
        try { more = await steps[name](body); } catch (e) { if (!(e instanceof LinkError)) throw e; bad = { error: e.message }; } finally { busy = null; free(); }
        return json(bad ? 400 : 200, await tell(bad || more));
      }
      if (path === '/api' || path.startsWith('/api/')) return json(503, { error: 'This app is not set up yet.' });
      // Only what the setup page needs, and the worker of a browser that has used the app before. Every other address goes to the page.
      if (/^\/(sw\.js|setup\/setup\.(js|css)|css\/[\w.-]+|fonts\/[\w.-]+|icons\/[\w.-]+|manifest\.webmanifest)$/.test(path)) return await serve(req, res, path);
      if (path === '/setup/google' && req.method === 'GET') {
        // The state is a secret of ours that only the browser of the person with the setup key was given. So it gets the key back.
        const get = google.returned(new URL(req.url, 'http://x').searchParams);
        if (get) arrive(get);
        res.writeHead(302, { location: get ? `/setup#${key}` : '/setup' }); return res.end();
      }
      if (path === '/setup' || path === '/setup/') return await serve(req, res, '/setup/index.html');
      res.writeHead(302, { location: '/setup' }); res.end();
    } catch (e) {
      console.error('Setup failed:', e?.message);
      if (res.headersSent) return res.destroy();
      json(500, { error: 'Something went wrong. Please try again.' });
    }
  });
  server.key = key;
  return server;
}
