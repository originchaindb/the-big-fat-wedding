// The setup page: the only thing this server shows until the app is linked to a database.
//
// Whoever can open it chooses the database, so every call needs the setup key. The key is made at each start and is
// printed only in the terminal, inside the link. After the # it never reaches a server log.
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LinkError, checkAddress, checkToken, createAccount } from './originchaindb.js';

const sha = (s) => createHash('sha256').update(String(s)).digest();
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

// link({ url, token }, isNew) makes the tables and saves the link. isNew: the key was made just now and is never shown again, so it is saved first, before anything waits.
// check() throws a LinkError when there is no place to save a key. It runs before a key is made.
// patience: how long, in ms, a database may refuse a key that was made just now. It can need some minutes to hear of it.
// onDone runs when the tables are there and the page has been told, or a few seconds later if nobody is looking.
export function createSetup({ link, serve, headers = () => {}, account = createAccount(), key = randomBytes(18).toString('base64url'), onDone = () => {}, linger = 5000, check = () => {}, patience = 180_000, pause = 5000 }) {
  let state = { step: 'details' }, linked = null, held = null, busy = false;
  const wanted = sha(key);

  async function tables() {
    state = { step: 'working' };
    for (const until = Date.now() + patience; ;) try { await link(linked, linked.isNew); state = { step: 'done' }; setTimeout(onDone, linger); return; } catch (e) {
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
    const got = await get();
    if (got.held) { held = got.held; state = { step: 'held', name: held.name }; return; }
    go({ ...got, isNew: true });   // saves the key first
    account.signOut();
  };

  const steps = {
    async start({ email = '', name = '', terms }) {
      email = String(email).trim(); name = String(name).replace(/\s+/g, ' ').trim();
      if ([...name].length < 2 || name.length > 80) throw new LinkError('Please type your name.');
      if (!EMAIL.test(email) || email.length > 200) throw new LinkError('Please check the email address.');
      if (terms !== true) throw new LinkError('Please read and accept the OriginChainDB terms first.');
      const { isNew } = await account.sendCode({ email, name });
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
      await finish(() => account.renewKey(held.id));
    },
    async paste({ url = '', token = '' }) { go({ url: checkAddress(url), token: checkToken(token) }); account.signOut(); },
    async restart() { if (state.step === 'done') throw new LinkError('This app is already linked.'); account.signOut(); held = linked = null; state = { step: 'details' }; },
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
          json(200, state);
          if (state.step === 'done') res.once('finish', onDone);
          return;
        }
        if (req.method !== 'POST' || !Object.hasOwn(steps, name)) return json(404, { error: 'Not found' });
        if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(415, { error: 'Please send JSON.' });
        const body = await read(req);
        if (busy || state.step === 'working') return json(409, { error: 'One moment, we are still working on the last step.' });
        busy = true;
        try { await steps[name](body); return json(200, state); } catch (e) {
          if (!(e instanceof LinkError)) throw e;
          return json(400, { ...state, error: e.message });
        } finally { busy = false; }
      }
      if (path === '/api' || path.startsWith('/api/')) return json(503, { error: 'This app is not set up yet.' });
      // Only what the setup page needs, and the worker of a browser that has used the app before. Every other address goes to the page.
      if (/^\/(sw\.js|setup\/setup\.(js|css)|css\/[\w.-]+|fonts\/[\w.-]+|icons\/[\w.-]+|manifest\.webmanifest)$/.test(path)) return await serve(req, res, path);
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
