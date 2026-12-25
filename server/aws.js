// What the server needs from AWS: signing a request, and the short-lived keys of the server's own role.
import { createHash, createHmac } from 'node:crypto';

const IMDS = 'http://169.254.169.254/latest';

// ---------- signing for AWS (Signature Version 4) ----------
const hex = (s) => createHash('sha256').update(s).digest('hex'), mac = (key, s) => createHmac('sha256', key).update(s).digest();
const strict = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export function signAws({ method, url, body = '', headers = {}, region, service, keys, time }) {
  const u = new URL(url), at = new Date(time).toISOString().replace(/[-:]|\.\d+/g, ''), day = at.slice(0, 8), scope = `${day}/${region}/${service}/aws4_request`;
  const all = { ...headers, host: u.host, 'x-amz-date': at, ...(keys.session ? { 'x-amz-security-token': keys.session } : {}) };
  const low = Object.entries(all).map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/ +/g, ' ')]).sort(([a], [b]) => (a < b ? -1 : 1)), names = low.map(([k]) => k).join(';');
  const query = [...u.searchParams].map(([k, v]) => [strict(k), strict(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map((p) => p.join('=')).join('&');
  const request = [method, u.pathname, query, ...low.map(([k, v]) => `${k}:${v}`), '', names, hex(body)].join('\n');
  const text = ['AWS4-HMAC-SHA256', at, scope, hex(request)].join('\n');
  const key = [region, service, 'aws4_request'].reduce(mac, mac(`AWS4${keys.secret}`, day)), { host, ...send } = all;
  return { ...send, authorization: `AWS4-HMAC-SHA256 Credential=${keys.id}/${scope}, SignedHeaders=${names}, Signature=${mac(key, text).toString('hex')}` };
}

// roleKeys({ fetch, now }) → a function that gives { id, secret, session, until } and asks again five minutes before they end.
export function roleKeys({ fetch = globalThis.fetch, now = Date.now } = {}) {
  let role = null;
  const ask = async (path, init) => { const r = await fetch(IMDS + path, { ...init, signal: AbortSignal.timeout(3000) }); if (!r.ok) throw new Error('no AWS role'); return r.text(); };
  return async () => {
    if (role && role.until - now() > 5 * 60_000) return role;
    const token = await ask('/api/token', { method: 'PUT', headers: { 'x-aws-ec2-metadata-token-ttl-seconds': '300' } }), headers = { 'x-aws-ec2-metadata-token': token }, base = '/meta-data/iam/security-credentials/';
    const k = JSON.parse(await ask(base + (await ask(base, { headers })).split('\n')[0].trim(), { headers }));
    if (!k.AccessKeyId) throw new Error('no AWS role');
    return role = { id: k.AccessKeyId, secret: k.SecretAccessKey, session: k.Token, until: Date.parse(k.Expiration) };
  };
}
