// A pretend OriginChainDB sign-up service for the tests. It answers like the real one for the calls server/originchaindb.js makes.
// Every code is 123456, and the authenticator app always shows 654321.
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';

// The id that belongs to the address of the pretend database in stand-in.js
export const DATABASE_ID = (() => {
  const letters = '0123456789abcdefghjkmnpqrstvwxyz';
  const hex = [...'01hzx0nv7k8yq4m2c5r9t3w6ab'].reduce((n, c) => (n << 5n) | BigInt(letters.indexOf(c)), 0n).toString(16).padStart(32, '0');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
})();

// people: { 'a@b.in': { second?: true, database?: true, work?: true, own?: false, later?: true } } have an account already. work: they are in their employer's workspace
// too, which OriginChainDB takes when no workspace is named. own: false when they have none of their own. later: their database is in their second one.
// google: { email, name?, error? } is who presses Continue with Google. Without it one click is not offered.
export async function startAccounts({ endpoint, token, people = {}, google = null }) {
  const [own, second, work] = [randomUUID(), randomUUID(), randomUUID()], seen = [], sessions = new Map(), asked = new Map(), codes = new Map();
  const no = (status, message, code = 'error') => { throw Object.assign(new Error(message), { status, code }); };
  const routes = {
    'GET /v1/terms/current': () => ({ msa: { version: '2026-07-28' } }),
    'POST /v1/auth/signup/request': ({ email, password, org_name, accepted_terms_version }) => {
      if (accepted_terms_version !== '2026-07-28') no(400, 'please accept the current terms');
      if (password.length < 12 || !/\d/.test(password) || !/[a-z]/i.test(password) || org_name.length < 2) no(400, 'check the form');
      if (people[email]) no(409, 'email already registered');
      asked.set(email, 'signup'); return {};
    },
    'POST /v1/auth/login/otp/request': ({ email }) => { asked.set(email, 'login'); return {}; },
    'POST /v1/auth/signup/verify': ({ email, code }) => { if (asked.get(email) !== 'signup' || code !== '123456') no(401, 'invalid or expired code'); people[email] = {}; return session(email); },
    'POST /v1/auth/login/otp/verify': ({ email, code }) => { if (asked.get(email) !== 'login' || code !== '123456') no(401, 'invalid or expired code'); return session(email, people[email].second); },
    'POST /v1/auth/two-factor/verify': ({ code }, s) => { if (code !== '654321') no(401, 'That code is not right.'); s.waiting = false; return {}; },
    'GET /v1/orgs': (_, s) => { const p = mine(s); return [...(p.own === false ? [] : [{ id: own, is_owner: true }, ...(p.later ? [{ id: second, is_owner: true }] : [])]), ...(p.work ? [{ id: work, is_owner: false }] : [])]; },
    'POST /v1/free/provision': (_, s, org) => { const p = mine(s); at(p, org); if (p.database) no(409, 'This account already has its free database.'); p.database = true; return { id: DATABASE_ID, endpoint, bearer_token: token }; },
    'GET /v1/instances': (_, s, org) => (mine(s).database && (at(mine(s), org), org === second || !mine(s).later) ? [{ id: randomUUID(), name: 'big one', compute_plan_id: 'other', status: 'running', endpoint }, { id: DATABASE_ID, name: 'my-free-db', compute_plan_id: 'free', status: 'running', endpoint }] : []),
    [`POST /v1/instances/${DATABASE_ID}/rotate-bearer`]: (_, s, org) => { at(mine(s), org); if (mine(s).later && org !== second) no(404, 'not found'); return { instance: { id: DATABASE_ID, endpoint }, bearer_token: token }; },
    'GET /v1/auth/google': () => ({ enabled: true, apps: Boolean(google) }),
    'POST /v1/auth/google/app/connect': ({ code, code_verifier, new_key }) => {
      const trip = codes.get(code);
      if (!trip || createHash('sha256').update(code_verifier).digest('base64url') !== trip.challenge) no(409, 'This connection has expired.');
      codes.delete(code);
      const p = people[google.email] ||= {};
      if (p.database && !new_key) { const next = randomUUID(); codes.set(next, trip); return { result: 'held', id: DATABASE_ID, name: 'my-free-db', code: next }; }
      p.database = true;
      return { result: 'connected', id: DATABASE_ID, endpoint, bearer_token: token, account: { email: google.email, name: google.name } };
    },
    'POST /v1/auth/signout': (_, s) => { sessions.delete(s?.id); return {}; },
  };
  const session = (email, second = false) => { const s = { id: randomUUID(), email, waiting: second }; sessions.set(s.id, s); return Object.assign(second ? { second_step_required: true } : { user: {} }, { [cookie]: s.id }); };
  const mine = (s) => { if (!s || s.waiting) no(401, 'please sign in'); return people[s.email]; };
  const at = (p, org) => { if (org !== own && !(p.later && org === second)) no(400, 'this is not a workspace of their own'); };
  const cookie = Symbol('cookie');
  const server = http.createServer(async (req, res) => {
    const parts = []; for await (const c of req) parts.push(c);
    const name = `${req.method} ${req.url.split('?')[0]}`, body = parts.length ? JSON.parse(Buffer.concat(parts)) : {};
    seen.push({ name, body });
    const send = (status, value, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
    try {
      if (google && name === 'GET /v1/auth/google/app/start') {   // Google's page, and the way back
        const q = new URL(req.url, 'http://x').searchParams, back = new URL(q.get('redirect_uri')), code = randomUUID();
        if (q.get('app') !== 'big-fat-wedding' || !['localhost', '127.0.0.1'].includes(back.hostname) || !/^[\w-]{43}$/.test(q.get('code_challenge')) || q.get('terms') !== '2026-07-28') no(400, 'not valid');
        codes.set(code, { challenge: q.get('code_challenge') });
        back.search = new URLSearchParams({ ...(google.error ? { error: google.error } : { code }), state: q.get('state') });
        res.writeHead(303, { location: back.href }); return res.end();
      }
      if (!routes[name]) no(404, 'not found');
      const out = routes[name](body, sessions.get(/oc_session=([^;]+)/.exec(req.headers.cookie || '')?.[1]), req.headers['x-oc-org']);
      send(200, out, out[cookie] ? { 'set-cookie': `oc_session=${out[cookie]}; Path=/; HttpOnly; Secure; SameSite=Lax` } : {});
    } catch (e) { send(e.status || 500, { error: { code: e.code, message: e.message } }); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { api: `http://127.0.0.1:${server.address().port}`, seen, sessions, codes, close: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}
