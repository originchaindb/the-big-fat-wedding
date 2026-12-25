import http from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { createApi, languageOf, visible } from './api.js';
import { HttpError, clientIp, deviceCookie, rateLimiter, readToken } from './auth.js';
import { createAI } from './ai.js';
import { speakerOf } from './i18n.js';
import { createMail } from './mail.js';
import { createNotify } from './notify.js';

const zip = promisify(gzip);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = existsSync(join(ROOT, 'VERSION')) ? readFileSync(join(ROOT, 'VERSION'), 'utf8').trim() : '';
const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "style-src-elem 'self'", "img-src 'self' data: blob:", "media-src 'self' data: blob:", "font-src 'self'",
  "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
// What to say when the database client reports one of its own errors.
const DB_ERRORS = {
  unavailable: [503, 'We could not reach your plan just now. Please try again in a minute.'],
  unknown_outcome: [503, 'We are not sure that was saved. Please check, then try again.'],
  conflict: [409, 'Someone else is saving right now. Please try again.'],
  unique: [409, 'This was already saved.'],
};
const NOT_FOUND = 'We could not find that page.';

async function readBody(req, max) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {  // past the limit we keep reading a little, so the sender gets a proper answer
    size += c.length;
    if (size <= max) chunks.push(c); else chunks.length = 0;
    if (size > max * 4) { req.destroy(); break; }
  }
  if (size > max) throw new HttpError(413, 'That is too much to save at once.');
  if (!size) return {};
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Please send JSON.');
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'We could not read that. Please try again.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'We could not read that. Please try again.');
  return body;
}

export function statics(dir) {
  const cache = new Map();
  async function load(file) {
    let s;
    try { s = await stat(file); } catch { return null; }
    if (!s.isFile()) return null;
    const stamp = `${s.mtimeMs}:${s.size}`, hit = cache.get(file);
    if (hit?.stamp === stamp) return hit;
    const raw = await readFile(file), ext = extname(file), type = TYPES[ext] || (file.endsWith('apple-app-site-association') ? 'application/json' : 'application/octet-stream');
    const packed = /^text|json|svg|xml/.test(type) && raw.length > 1000 ? await zip(raw) : null;
    const f = { stamp, raw, packed, type, etag: `W/"${createHash('sha256').update(raw).digest('base64url').slice(0, 22)}"`, cache: /^(image|font)/.test(type) ? 'public, max-age=86400' : 'no-cache' };
    cache.set(file, f);
    return f;
  }
  return async (req, res, path) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'That is not possible here.');
    const file = resolve(dir, `.${path}`), hidden = path.split('/').some((p) => p.startsWith('.') && p !== '.well-known');
    let f = null;
    if (!hidden && !/[\0\\]/.test(path) && (file === dir || file.startsWith(dir + sep))) f = await load(path === '/' ? join(dir, 'index.html') : file);
    if (!f && !hidden && !extname(path) && !path.startsWith('/.well-known')) f = await load(join(dir, 'index.html'));
    if (!f) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(NOT_FOUND); }
    const head = { 'content-type': f.type, etag: f.etag, 'cache-control': f.cache, vary: 'Accept-Encoding' };
    if ((req.headers['if-none-match'] || '').split(/,\s*/).includes(f.etag)) { res.writeHead(304, head); return res.end(); }
    const small = f.packed && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), body = small ? f.packed : f.raw;
    if (small) head['content-encoding'] = 'gzip';
    res.writeHead(200, { ...head, 'content-length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

function safeHeaders(res) {
  res.setHeader('content-security-policy', CSP);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('cross-origin-opener-policy', 'same-origin');
  res.setHeader('permissions-policy', 'camera=(self), microphone=(self), geolocation=()');
}

export function createApp({ db, buildPlan, personalList, publicDir = join(ROOT, 'public'), env = process.env, mail = createMail(env, { db }), limits, now = Date.now,
  notify = createNotify({ db, env, now }), ai = createAI({ db, env, now, visible }) }) {
  const appUrl = env.APP_URL ? new URL(env.APP_URL).origin : '', secure = appUrl.startsWith('https:');
  const hops = env.TRUST_PROXY === 'true' ? 1 : Number(env.TRUST_PROXY) || 0;
  const limiter = rateLimiter(limits, now), dir = resolve(publicDir), serve = statics(dir);
  const api = createApi({ db, buildPlan, personalList, publicDir: dir, mail, notify, ai, limiter, now, appUrl, secure, mailsADay: Number(env.MAIL_DAILY_LIMIT) || 2000, support: env.OPERATOR_EMAIL || env.MAIL_REPLY_TO || '',
    site: { name: (env.OPERATOR_NAME || '').slice(0, 120), email: (env.OPERATOR_EMAIL || '').slice(0, 200) } });

  const ownOrigin = (req, origin) => {
    if (appUrl && origin === appUrl) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  };
  async function sendJson(req, res, status, value) {
    let body = Buffer.from(JSON.stringify(value));
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (body.length > 1000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = await zip(body); res.setHeader('content-encoding', 'gzip'); }
    res.writeHead(status, { 'content-length': body.length });
    res.end(body);
  }
  async function handleApi(req, res, url, path) {
    const languages = (req.headers['accept-language'] || '').slice(0, 200).split(',').map((x) => x.trim().slice(0, 2).toLowerCase());
    req.reader = { languages };
    const { origin } = req.headers, fromApp = APP_ORIGINS.has(origin);
    res.setHeader('cache-control', 'no-store');
    res.setHeader('vary', 'Origin, Accept-Encoding');
    if (fromApp) res.setHeader('access-control-allow-origin', origin);
    if (req.method === 'OPTIONS') {
      if (fromApp) { res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, DELETE'); res.setHeader('access-control-allow-headers', 'Authorization, Content-Type, X-Guest-Key'); res.setHeader('access-control-max-age', '86400'); }
      res.writeHead(204);
      return res.end();
    }
    const route = api.match(req.method, path);
    if (!route) throw new HttpError(404, NOT_FOUND);
    req.route = `${route.method} ${route.path}`;
    const auth = readToken(req);
    if (req.method !== 'GET') {
      const own = origin && ownOrigin(req, origin);
      if ((origin && !own && !fromApp) || (auth?.via === 'cookie' && !own)) throw new HttpError(403, 'Please open the app again and try once more.');
    }
    const ip = clientIp(req, hops);
    if (route.opts.limit) limiter.take(route.opts.limit, ip);
    const who = auth ? await api.session(auth.token) : null, { user = null, device = null } = who || {};
    req.reader.user = user;
    if (route.opts.user && !user) throw new HttpError(401, 'This phone is signed out. Please move your account to it, or start again.');
    if (user && req.method !== 'GET') limiter.take('write', user.id);
    const c = {
      languages, guestKey: /^[\w-]{20,100}$/.exec(req.headers['x-guest-key'] || '')?.[0] || '',
      user, device, ip, token: auth?.token, via: auth?.via, query: url.searchParams, origin: `http://${req.headers.host}`,
      setCookie: (v) => { if (!fromApp) res.setHeader('set-cookie', v); },
      signOut: () => c.setCookie(deviceCookie('', secure)),
      take: (rule, key, max, span) => limiter.take(rule, key, max, span),
      body: req.method === 'GET' || route.opts.form ? {} : await readBody(req, route.opts.max || 65536),
    };
    if (who?.renewed && auth.via === 'cookie') c.setCookie(deviceCookie(auth.token, secure));
    const { status = 200, body, raw, type, headers, ranges } = await api.run(route, c);
    if (raw && ranges) {  // iPhones play a sound only when they can ask for a part of it
      res.setHeader('accept-ranges', 'bytes');
      const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '') || [];
      if (a || b) {
        const from = a ? Number(a) : Math.max(0, raw.length - Number(b)), to = a && b ? Math.min(Number(b), raw.length - 1) : raw.length - 1;
        if (from > to) { res.writeHead(416, { 'content-range': `bytes */${raw.length}` }); return res.end(); }
        res.writeHead(206, { 'content-type': type, 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${raw.length}`, ...headers });
        return res.end(raw.subarray(from, to + 1));
      }
    }
    if (raw) { res.writeHead(status, { 'content-type': type, 'content-length': raw.length, ...headers }); return res.end(raw); }
    await sendJson(req, res, status, body);
  }

  const server = http.createServer(async (req, res) => {
    safeHeaders(res);
    if (secure) res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    try {
      let url, path;
      try { url = new URL(req.url, 'http://x'); path = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, NOT_FOUND); }
      if (path === '/healthz') return await sendJson(req, res, 200, VERSION ? { ok: true, version: VERSION } : { ok: true });
      if (path === '/api' || path.startsWith('/api/')) return await handleApi(req, res, url, path);
      if (path === '/setup' || path === '/setup/google') { res.writeHead(302, { location: '/' }); return res.end(); }   // set up already
      await serve(req, res, path);
    } catch (e) {
      const known = e instanceof HttpError, say = speakerOf(req.reader && languageOf(req.reader)), [status, text] = known ? [e.status, e.text] : DB_ERRORS[e?.code] || [500, 'Something went wrong. Please try again.'], error = say.t(text, e?.slots);
      if (!known) console.error('request failed:', req.route || req.method, e?.message);  // never the path: it can hold a token
      if (res.headersSent || res.destroyed) return res.destroy();
      if (e.retryAfter) res.setHeader('retry-after', e.retryAfter);
      await sendJson(req, res, status, { error, ...(known && e.fields ? { fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, typeof v === 'string' ? say.problem(v) : v])) } : {}) });
    }
  });
  let timer;
  const sweep = () => api.sweep().catch((e) => console.error('clean-up failed:', e?.message));
  server.on('listening', () => { notify.start(); timer = setInterval(sweep, 3600_000); timer.unref(); });
  server.on('close', () => { notify.stop(); clearInterval(timer); });
  server.sweep = sweep;
  server.requestTimeout = 60_000;  // a photo on a slow phone connection
  server.headersTimeout = 15_000;
  return server;
}

// What must be right before the server may start, in words. Never the values.
export function startProblem(env) {
  if (!env.APP_URL) return '';
  let url = null;
  try { url = new URL(env.APP_URL); } catch { /* said below */ }
  if (!url || (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))) return 'APP_URL must be the public https:// address of the app.';
  if (!/^(true|\d+)$/.test(env.TRUST_PROXY || '')) return 'TRUST_PROXY must be the number of proxies in front of the app (1 behind Caddy or a hosting service, 0 for none).';
  return '';
}

// GitHub Codespaces gives each port its own https address.
export function codespace(env) {
  const { CODESPACE_NAME: name, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain, PORT = '8080' } = env;
  return name && domain ? `https://${name}-${PORT}.${domain}` : '';
}

const listen = (server, port, host) => new Promise((ok, no) => { server.once('error', no); server.listen(port, host, () => { server.off('error', no); ok(); }); });

// Shows the setup page until the app is linked and its tables are there. Gives the connection.
async function setUp({ env, store, port, host, home, prepare }) {
  const { createSetup } = await import('./setup.js');
  store.check();
  let done;
  const finished = new Promise((ok) => { done = ok; });
  const server = createSetup({
    serve: statics(join(ROOT, 'public')), headers: safeHeaders, onDone: () => done(), check: store.check,
    link: async (connection, isNew) => { if (isNew) store.save(connection); await prepare(connection); if (!isNew) store.save(connection); },
  });
  await listen(server, port, host);
  const link = `${home}/setup#${server.key}`;
  console.log(`\n  Link this app to your free OriginChainDB database. Open:\n\n    ${link}\n\n  Keep this link to yourself until setup is done.\n`);
  if (process.stdout.isTTY && !env.CI && !env.SSH_CONNECTION && !codespace(env) && env.OPEN_BROWSER !== '0' && ['darwin', 'linux'].includes(process.platform)) {
    const { spawn } = await import('node:child_process');
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [link], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
  await finished;
  await new Promise((ok) => { server.close(ok); server.closeIdleConnections(); setTimeout(() => server.closeAllConnections(), 500).unref(); });
}

const quit = () => process.exit(0);
async function main() {
  process.once('SIGTERM', quit); process.once('SIGINT', quit);
  const env = process.env, problem = startProblem(env);
  if (problem) throw new Error(problem);
  if (codespace(env) && !env.APP_URL) Object.assign(env, { APP_URL: codespace(env), TRUST_PROXY: env.TRUST_PROXY || '1' });
  const port = Number(env.PORT) || 8080, host = env.HOST || '127.0.0.1', home = env.APP_URL ? new URL(env.APP_URL).origin : `http://localhost:${port}`;
  const [{ createDb }, { connectionStore }, { buildPlan, personalList }] = await Promise.all([import('./db.js'), import('./originchaindb.js'), import('../public/js/plan.js')]);
  const store = connectionStore(env), again = process.argv.includes('--link');
  if (again && (env.OC_URL || env.OC_TOKEN)) throw new Error('OC_URL and OC_TOKEN are set, and they come first. Change them there, or remove them and run this again.');
  let db = null, connection = again ? null : store.load();
  const prepare = async (c) => { const next = createDb(c); await next.init(); db = next; };
  if (connection) {
    // The key can have been changed on the database's page since the last start. Then the setup page opens again.
    try { await prepare(connection); } catch (e) {
      if (env.OC_URL || ![401, 403].includes(e.status)) throw new Error(`${e.message}\n  A free database that was asleep can need a minute, so please start again. If it does not exist any more, ${env.OC_URL ? 'change OC_URL and OC_TOKEN' : 'link another one: npm run link'}.`);
      console.error('The database does not accept the saved key any more.');
      connection = null;
    }
  }
  if (!connection) await setUp({ env, store, port, host, home, prepare });
  const mail = createMail(env, { db }), notify = createNotify({ db, env }), ai = createAI({ db, env, visible });
  const off = Object.entries({ email: mail.ready, 'reminders on phones': notify.features.vapid, 'Ask AI': ai.ready }).filter(([, on]) => !on).map(([k]) => k);
  const server = createApp({ db, buildPlan, personalList, mail, notify, ai });
  await listen(server, port, host);
  console.log(`\n  The Big Fat Wedding is running: ${home}\n`);
  if (off.length) console.log(`  Not set up yet, and not needed to start: ${off.join(', ')}. See .env.example.\n`);
  process.off('SIGTERM', quit); process.off('SIGINT', quit);
  for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 8000).unref(); });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`\n  Not started. ${e.code === 'EADDRINUSE' ? `Something is using port ${process.env.PORT || 8080} already. If it is this app, stop it first. Or choose another port, for example PORT=8090.` : e.message}\n`); process.exit(1); });
}
