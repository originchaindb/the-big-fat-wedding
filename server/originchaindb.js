// Links this app to a free OriginChainDB database, and remembers the link.
//
// With Google it is one click, on the person's own computer: see createGoogle below. Everywhere else, and for everyone
// without Google, the person proves who they are with a code that OriginChainDB emails to them. We never ask for a
// password and never keep the sign-in: it is used once, to get the address and the key of their own free database.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const CONSOLE = 'https://app.originchaindb.com';
const API = 'https://api.originchain.ai', TIMEOUT = 30_000, KEY_TIMEOUT = 90_000;   // making a key can take a while, and it is made even if we stop waiting

export class LinkError extends Error {
  constructor(message, { status = 0, code = '' } = {}) { super(message); this.name = 'LinkError'; this.status = status; this.code = code; }
}

// ---------- the address ----------

// OriginChainDB writes the id of a database in two ways: with hyphens in the host name, and as 26 letters in the path.
export function shortId(uuid) {
  const hex = String(uuid).replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new LinkError('OriginChainDB sent a database id we do not understand.');
  const letters = '0123456789abcdefghjkmnpqrstvwxyz';
  let n = BigInt(`0x${hex}`), out = '';
  for (let i = 0; i < 26; i++) { out = letters[Number(n & 31n)] + out; n >>= 5n; }
  return out;
}

// The key is sent to this address, so it must be a secure one that names one database.
export function checkAddress(value) {
  let u = null;
  try { u = new URL(String(value).trim()); } catch { /* said below */ }
  const home = u && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (!u || (u.protocol !== 'https:' && !(home && u.protocol === 'http:')) || u.username || u.password || u.search || u.hash || !/^\/v1\/tenants\/[\w-]+\/?$/.test(u.pathname)) {
    throw new LinkError('That is not a database address. It looks like https://….originchain.ai/v1/tenants/…');
  }
  return `${u.origin}${u.pathname.replace(/\/$/, '')}`;
}
export function checkToken(value) {
  const token = String(value).trim();
  if (!/^[\x21-\x7e]{16,1000}$/.test(token)) throw new LinkError('That is not a database key. Please copy it again, on one line.');
  return token;
}

// ---------- what we remember ----------

// OC_URL and OC_TOKEN win, so a hosting service can keep them as secrets. Otherwise they are in data/connection.json,
// which only this user of the computer can read and which git ignores.
export function connectionStore(env = process.env) {
  const file = join(resolve(env.DATA_DIR || 'data'), 'connection.json');
  const write = (text) => {
    const next = `${file}.${randomBytes(4).toString('hex')}`;
    try {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      writeFileSync(next, text, { mode: 0o600 });
      chmodSync(next, 0o600);
      return next;
    } catch (e) {
      try { rmSync(next, { force: true }); } catch { /* there is nothing to remove */ }
      throw new LinkError(`The app cannot write in the folder ${dirname(file)} (${e.code}). Make it writable for the user that runs the app, or set DATA_DIR to another folder.`, { code: 'no_write' });
    }
  };
  return {
    file,
    // Before a new key is made: it is shown only once, so there must be a place for it.
    check() { rmSync(write('')); },
    load() {
      if (env.OC_URL || env.OC_TOKEN) {
        if (!env.OC_URL || !env.OC_TOKEN) throw new LinkError('Set both OC_URL and OC_TOKEN, or neither.');
        return { url: checkAddress(env.OC_URL), token: checkToken(env.OC_TOKEN) };
      }
      if (!existsSync(file)) return null;
      try { const c = JSON.parse(readFileSync(file, 'utf8')); return { url: checkAddress(c.url), token: checkToken(c.token) }; } catch { throw new LinkError(`${file} cannot be read. Run "npm run link" to link the app again.`); }
    },
    save({ url, token }) {
      renameSync(write(`${JSON.stringify({ url: checkAddress(url), token: checkToken(token) }, null, 2)}\n`), file);   // whole or not at all
    },
  };
}

// ---------- asking OriginChainDB ----------

// jar: the cookies of a sign-in. cookies() gives them for a call that does not bring its own. org: the workspace that is meant.
const caller = (api, fetch, cookies = () => new Map()) =>
  async function call(method, path, body, { timeout = TIMEOUT, jar = cookies(), org } = {}) {
    let res, raw;
    try {
      res = await fetch(api + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(org ? { 'x-oc-org': org } : {}), ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) },
        body: body && JSON.stringify(body),
      });
      raw = await res.text();
    } catch { throw new LinkError('OriginChainDB did not answer. Check the internet connection of this computer and try again.', { code: 'no_answer' }); }
    for (const line of res.headers.getSetCookie()) {
      const [, k, v] = /^([^=;\s]+)=([^;]*)/.exec(line) || [];
      if (k) if (v && !/;\s*max-age=0\b/i.test(line)) jar.set(k, v); else jar.delete(k);
    }
    let json = null;
    try { json = raw ? JSON.parse(raw) : null; } catch { /* a proxy's error page */ }
    if (!res.ok) {
      const said = json?.error?.message;
      throw new LinkError(typeof said === 'string' && said ? said.slice(0, 400) : `OriginChainDB answered with an error (${res.status}). Please try again in a minute.`, { status: res.status, code: json?.error?.code || '' });
    }
    return json;
  };

// ---------- one click: Continue with Google ----------

// The browser goes to Google and comes back to this app on the same computer, with a code that is good once. This server
// gives the code to OriginChainDB, together with a secret that never left this process, and gets the address and the key.
const OWN = 'Your OriginChainDB account only works in someone else’s workspace. Make a workspace of your own there first, or use another email address.';
const WHY = {
  cancelled: 'You closed the Google page before it was done. Please try again.',
  expired: 'That took too long. Please try again.',
  link_needed: 'You have an OriginChainDB account with this address already. Use your email below to link it.',
  signup_with_email: 'With this kind of Google account we need to send you a code. Use your email below.',
  unverified_email: 'Google has not checked the address of this account. Use your email below.',
  sign_in_first: 'Your OriginChainDB account asks for one more step. Use your email below.',
  terms_needed: 'The OriginChainDB terms have just changed. Please try again.',
  own_workspace_needed: OWN,
  try_later: 'There were too many tries from here. Please wait some minutes, or use your email below.',
};
export function createGoogle({ api = API, home = CONSOLE, fetch = globalThis.fetch, now = Date.now } = {}) {
  const call = caller(api, fetch), secret = () => randomBytes(32).toString('base64url'), trips = new Map(), TRIP = 20 * 60_000;
  let known = null, held = null;   // held: { code, verifier } while the person is asked about the database they have

  async function connect(code, verifier, newKey = false) {
    const got = await call('POST', '/v1/auth/google/app/connect', { code, code_verifier: verifier, new_key: newKey }, { timeout: KEY_TIMEOUT });
    if (got.result === 'held') { held = { code: got.code, verifier }; return { held: { id: got.id, name: String(got.name || 'free database').slice(0, 80) } }; }
    const who = got.account || {};
    return { url: checkAddress(`${got.endpoint}/v1/tenants/${shortId(got.id)}`), token: checkToken(got.bearer_token), me: { name: String(who.name || '').slice(0, 80), email: String(who.email || '').slice(0, 200) } };
  }
  return {
    // Whether OriginChainDB offers it now. Without an answer the page shows the other ways.
    async offered() {
      if (!known || now() > known.until) {
        const one = known = { until: now() + 60_000 };
        one.yes = call('GET', '/v1/auth/google', null, { timeout: 4000 }).then((x) => x?.apps === true, () => { one.until = now() + 10_000; return false; });
      }
      return known.yes;
    },
    // The address to send the browser to. back: where in this app it comes back.
    async begin(back) {
      const { msa } = await call('GET', '/v1/terms/current'), state = secret(), verifier = secret(), to = new URL('/v1/auth/google/app/start', home);
      if (trips.size > 4) trips.delete(trips.keys().next().value);
      trips.set(state, { verifier, until: now() + TRIP });
      to.search = new URLSearchParams({ app: 'big-fat-wedding', redirect_uri: back, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), terms: msa.version });
      return to.href;
    },
    // The browser is back. Gives nothing for a trip that did not start here, was used already, or is too old.
    returned(query) {
      const state = query.get('state') || '', { verifier, until } = trips.get(state) || {}, code = query.get('code') || '';
      trips.delete(state);
      if (!verifier || now() > until) return null;
      return async () => {
        const why = query.get('error');
        if (!code) throw new LinkError(Object.hasOwn(WHY, why) ? WHY[why] : 'Google did not let us in just now. Please try again, or use your email below.');
        return connect(code, verifier);
      };
    },
    // After a yes. The old key stops working everywhere.
    async renewKey() {
      const { code, verifier } = held || {};
      held = null;
      if (!code) throw new LinkError(WHY.expired);
      return connect(code, verifier, true);
    },
    signOut() { held = null; },   // there is no sign-in to end
  };
}

// ---------- signing in, once ----------

export function createAccount({ api = API, fetch = globalThis.fetch } = {}) {
  let cookies = new Map();
  const call = caller(api, fetch, () => cookies);

  let pending = null, home = null;   // { email, name, password?, isNew }, and the workspace the database is in
  // Only the person's own workspaces. Without a choice OriginChainDB takes one they were invited to, such as their employer's, and a wedding does not belong there.
  const workspaces = async () => { const mine = (await call('GET', '/v1/orgs')).filter((x) => x.is_owner).map((x) => x.id); if (!mine.length) throw new LinkError(OWN); return mine; };
  return {
    // Emails a code. A new address gets a new account; one that has an account signs in to it.
    async sendCode({ email, name }) {
      cookies = new Map();
      const password = `${randomBytes(24).toString('base64url')}aA1!`;   // OriginChainDB wants one. Nobody knows it: sign in there with a code, with Google, or choose a password later.
      const { msa } = await call('GET', '/v1/terms/current');
      try {
        await call('POST', '/v1/auth/signup/request', { email, password, org_name: name, accepted_terms_version: msa.version });
        pending = { email, name, password, isNew: true };
      } catch (e) {
        if (!(e.status === 409 && /already registered/i.test(e.message))) throw e;
        await call('POST', '/v1/auth/login/otp/request', { email });
        pending = { email, name, isNew: false };
      }
      return { isNew: pending.isNew };
    },
    // Gives { second: true } when the account also asks for a code from an authenticator app.
    async enterCode(code) {
      if (!pending) throw new LinkError('Please start again.');
      try {
        const got = pending.isNew
          ? await call('POST', '/v1/auth/signup/verify', { email: pending.email, code, password: pending.password, org_name: pending.name, signup_source: 'big-fat-wedding' })
          : await call('POST', '/v1/auth/login/otp/verify', { email: pending.email, code, remember_me: false });
        return { second: got?.second_step_required === true };
      } catch (e) {
        if (e.status === 401) throw new LinkError('That code is not right, or it is too old. Please check the newest email.', { status: 401, code: 'wrong_code' });
        throw e;
      }
    },
    async enterSecondCode(code) {
      await call('POST', '/v1/auth/two-factor/verify', /^\d{6}$/.test(code) ? { code } : { recovery_code: code });
    },
    // { url, token } of a new free database, or { held: { id, name } } when the account has one: its key cannot be read again.
    async freeDatabase() {
      const mine = await workspaces();
      try {
        const got = await call('POST', '/v1/free/provision', {}, { timeout: KEY_TIMEOUT, org: mine[0] });
        if (!got.bearer_token) throw new LinkError(got.credentials || 'Your role in this OriginChainDB workspace may not see database keys. Please use an account of your own.');
        return { url: checkAddress(`${got.endpoint}/v1/tenants/${shortId(got.id)}`), token: checkToken(got.bearer_token) };
      } catch (e) {
        if (e.status !== 409) throw e;
        for (const org of mine) {
          const free = (await call('GET', '/v1/instances?health=false', null, { org })).find((x) => x.compute_plan_id === 'free' && x.status === 'running' && x.endpoint);
          if (free) { home = org; return { held: { id: free.id, name: String(free.name || 'free database').slice(0, 80) } }; }
        }
        throw e;   // for example, it is being deleted: what OriginChainDB said is the best answer
      }
    },
    // Makes a new key for the free database the account already has. The old key stops working everywhere.
    async renewKey(id) {
      const got = await call('POST', `/v1/instances/${encodeURIComponent(id)}/rotate-bearer`, {}, { timeout: KEY_TIMEOUT, org: home });
      if (!got.bearer_token) throw new LinkError(got.credentials || 'Your role in this OriginChainDB workspace may not see database keys.');
      return { url: checkAddress(`${got.instance.endpoint}/v1/tenants/${shortId(got.instance.id)}`), token: checkToken(got.bearer_token) };
    },
    // Ends the sign-in. If this fails the session still ends by itself, and we no longer have it.
    async signOut() {
      const jar = cookies;
      cookies = new Map(); pending = null;   // at once, so that a new sign-in can start meanwhile
      if (jar.size) await call('POST', '/v1/auth/signout', {}, { jar }).catch(() => {});
    },
  };
}
