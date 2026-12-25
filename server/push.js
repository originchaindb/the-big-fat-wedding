// Sends a message to one phone or browser.
//   Browsers: standard Web Push (VAPID, RFC 8292; aes128gcm encryption, RFC 8291).
//   Android and iPhone apps: Firebase Cloud Messaging HTTP v1. Firebase only delivers; nothing is kept there.
//
// createPush({ env, fetch, now }) → { features: { push, vapid, apps }, send(device, message) }
//   device: a row of `devices` (push_kind 'web' with the browser's subscription as JSON, or 'fcm' with the Firebase installation id).
//   message: { id, title, body, url, tag, urgent? }. send never throws; it answers 'sent', 'gone' (forget this address), 'failed' or 'off'.
//
// Make the two VAPID keys once, on your own computer:  node server/push.js
import { createCipheriv, createHmac, createPrivateKey, createECDH, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { roleKeys, signAws } from './aws.js';

const b64 = (b) => Buffer.from(b).toString('base64url'), un64 = (s) => Buffer.from(String(s || ''), 'base64url');
const TIMEOUT = 10_000, HOUR = 3600_000;
// Only the push services of real browsers. Anything else could make our server call an address of the sender's choice.
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

// Checks what a browser sent. Gives { endpoint, p256dh, auth } or null.
export function readSubscription(v) {
  try {
    const u = new URL(v.endpoint), p = un64(v.keys.p256dh), a = un64(v.keys.auth);
    if (v.endpoint.length > 1500 || u.protocol !== 'https:' || u.port || u.username || !HOSTS.some((h) => h.test(u.hostname)) || p.length !== 65 || p[0] !== 4 || a.length !== 16) return null;
    ecdh().computeSecret(p);   // a point that is not on the curve is refused
    return { endpoint: u.href, p256dh: b64(p), auth: b64(a) };
  } catch { return null; }
}
const ecdh = (secret) => { const e = createECDH('prime256v1'); if (secret) e.setPrivateKey(secret); else e.generateKeys(); return e; };

// RFC 8291. secret and salt are given only by the test, which checks the example in the RFC.
export function encrypt(text, { p256dh, auth }, { secret, salt = randomBytes(16) } = {}) {
  const mine = ecdh(secret), pub = mine.getPublicKey(), theirs = un64(p256dh), shared = mine.computeSecret(theirs);
  const hkdf = (key, s, info, n) => Buffer.from(hkdfSync('sha256', key, s, info, n));
  const ikm = hkdf(shared, un64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, pub]), 32);
  const cipher = createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(5); size.writeUInt32BE(4096); size[4] = pub.length;
  return Buffer.concat([salt, size, pub, cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
}
const jwt = (head, claims, key) => { const text = `${b64(JSON.stringify(head))}.${b64(JSON.stringify(claims))}`; return `${text}.${b64(sign('sha256', Buffer.from(text), head.alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key))}`; };

export function newVapidKeys() {
  const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
  return { publicKey: b64(Buffer.concat([Buffer.from([4]), un64(x), un64(y)])), privateKey: d };
}
function vapidKey(pub, d) {
  const p = un64(pub);
  if (p.length !== 65 || p[0] !== 4 || un64(d).length !== 32 || !ecdh(un64(d)).getPublicKey().equals(p)) throw new Error('the VAPID keys are not a pair');
  return createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)), d } });
}

export function createPush({ env = {}, fetch = globalThis.fetch, now = Date.now } = {}) {
  let web = null, apps = null;
  const wrong = (what, e) => console.error(`${what} is off: ${e.message}`);
  if (env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY) try {
    web = { pub: env.VAPID_PUBLIC_KEY, key: vapidKey(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY), sub: env.VAPID_SUBJECT || env.APP_URL };
    if (!/^(mailto:|https:)/.test(web.sub || '')) throw new Error('VAPID_SUBJECT must be a mailto: or https: address');
  } catch (e) { web = null; wrong('Web push', e); }
  if (env.FIREBASE_SERVICE_ACCOUNT) try {
    const a = JSON.parse(Buffer.from(env.FIREBASE_SERVICE_ACCOUNT, 'base64').toString('utf8'));
    if (!a.project_id || !a.client_email) throw 0;
    apps = { project: a.project_id, email: a.client_email, id: a.private_key_id, key: createPrivateKey(a.private_key) };
  } catch { apps = null; wrong('App push', new Error('FIREBASE_SERVICE_ACCOUNT is not the base64 text of the key file')); }

  // Without a key file: Google trusts this server's AWS role (workload identity federation), so there is no secret to keep.
  else if (env.FIREBASE_TRUST || env.FIREBASE_SENDER) {
    const project = /@([a-z0-9-]+)\.iam\.gserviceaccount\.com$/.exec(env.FIREBASE_SENDER || '')?.[1];
    if (project && /^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(env.FIREBASE_TRUST || '')) apps = { project, email: env.FIREBASE_SENDER, trust: env.FIREBASE_TRUST };
    else wrong('App push', new Error('FIREBASE_TRUST or FIREBASE_SENDER is not right'));
  }
  const role = roleKeys({ fetch, now });
  const ask = async (url, body, headers) => {
    const r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT), body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
    if (!r.ok) throw new Error(`Google answered ${r.status}`);
    return r.json();
  };
  // The server signs a "who am I" question to AWS. Google asks it, sees our role in the answer, and gives a pass for one hour.
  async function trusted() {
    const region = env.AWS_REGION || 'ap-south-1', url = `https://sts.${region}.amazonaws.com?Action=GetCallerIdentity&Version=2011-06-15`, target = { 'x-goog-cloud-target-resource': apps.trust };
    const signed = { host: new URL(url).host, ...signAws({ method: 'POST', url, headers: target, region, service: 'sts', keys: await role(), time: now() }) };
    const subjectToken = encodeURIComponent(JSON.stringify({ url, method: 'POST', headers: Object.entries(signed).map(([key, value]) => ({ key, value })) }));
    const pass = await ask('https://sts.googleapis.com/v1/token', { audience: apps.trust, grantType: 'urn:ietf:params:oauth:grant-type:token-exchange', requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      scope: 'https://www.googleapis.com/auth/cloud-platform', subjectTokenType: 'urn:ietf:params:aws:token-type:aws4_request', subjectToken });
    return (await ask(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(apps.email)}:generateAccessToken`, { scope: ['https://www.googleapis.com/auth/firebase.messaging'], lifetime: '3600s' }, { authorization: `Bearer ${pass.access_token}` })).accessToken;
  }

  const passes = new Map();
  function vapid(origin) {   // one pass for each push service, renewed before it ends
    const hit = passes.get(origin), t = now();
    if (hit && hit.until > t) return hit.value;
    const value = `vapid t=${jwt({ typ: 'JWT', alg: 'ES256' }, { aud: origin, exp: Math.floor((t + 12 * HOUR) / 1000), sub: web.sub }, web.key)}, k=${web.pub}`;
    passes.set(origin, { value, until: t + 11 * HOUR });
    return value;
  }
  let access = null;
  function token() {
    if (access && access.until > now()) return access.value;
    const t = now(), iat = Math.floor(t / 1000), aud = 'https://oauth2.googleapis.com/token';
    const value = apps.trust ? trusted() : (async () => {
      const assertion = jwt({ typ: 'JWT', alg: 'RS256', kid: apps.id }, { iss: apps.email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat, exp: iat + 3600 }, apps.key);
      const r = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(TIMEOUT) });
      if (!r.ok) throw new Error(`Google answered ${r.status}`);
      return (await r.json()).access_token;
    })();
    access = { value, until: t + 50 * 60_000 };
    value.catch(() => { access = null; });
    return value;
  }

  async function toWeb(device, m) {
    const s = JSON.parse(device.push), u = new URL(s.endpoint);
    const res = await fetch(s.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT), body: encrypt(JSON.stringify({ id: m.id, title: m.title, body: m.body, url: m.url, tag: m.tag }), s), headers: {
      authorization: vapid(u.origin), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(m.urgent ? 600 : 12 * 3600), urgency: m.urgent ? 'high' : 'normal', topic: b64(createHmac('sha256', 'topic').update(m.tag).digest()).slice(0, 32) } });
    return { res, gone: res.status === 404 || res.status === 410 };
  }
  async function toApp(device, m) {
    const body = { message: { fid: device.push, notification: { title: m.title, body: m.body }, data: { url: m.url, id: m.id },
      android: { priority: 'HIGH', ttl: m.urgent ? '600s' : '43200s', notification: { channel_id: 'plan', tag: m.tag.slice(0, 64) } },
      apns: { headers: { 'apns-priority': '10', 'apns-collapse-id': m.tag.slice(0, 64), 'apns-expiration': String(Math.floor(now() / 1000) + (m.urgent ? 600 : 43200)) }, payload: { aps: { sound: 'default' } } } } };
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(apps.project)}/messages:send`, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT), body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${await token()}` } });
    if (res.status === 401) access = null;
    const why = res.ok ? '' : JSON.stringify((await res.json().catch(() => null))?.error?.details || '');
    return { res, gone: res.status === 404 || /UNREGISTERED|SENDER_ID_MISMATCH/.test(why) };
  }

  return {
    features: { push: Boolean(web || apps), vapid: web?.pub || null, apps: Boolean(apps) },
    async send(device, message) {
      const go = device.push && ({ web: web && toWeb, fcm: apps && toApp })[device.push_kind];
      if (!go) return 'off';
      const m = { ...message, tag: message.tag || message.id };
      for (let n = 0; ; n++) {
        try {
          const { res, gone } = await go(device, m);
          if (res.ok) return 'sent';
          if (gone) return 'gone';
          const again = res.status === 429 || res.status >= 500 || res.status === 401;
          if (!again || n) { console.error('push refused:', device.push_kind, res.status); return 'failed'; }
        } catch (e) {   // no answer: it may have arrived, so it is not sent again
          console.error('push failed:', device.push_kind, e?.name);
          return 'failed';
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const k = newVapidKeys();
  console.log(`Put these two lines in .env on the server. Keep the second one secret, and never change them later.\nVAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
}
