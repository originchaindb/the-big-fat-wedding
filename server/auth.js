import { createHash, randomBytes, randomInt } from 'node:crypto';
import { KINDS } from '../public/js/schema.js';
import { speakerOf } from './i18n.js';

// An answer for a person. text is a whole English sentence, with slots such as {n}; index.js says it in the reader's language.
export class HttpError extends Error {
  constructor(status, text, fields, slots) { super(speakerOf('en').t(text, slots)); this.status = status; this.fields = fields; this.text = text; this.slots = slots; }
}
export const fail = (status, text, fields, slots) => { throw new HttpError(status, text, fields, slots); };

const COOKIE = 'sid', DAY = 864e5, COOKIE_DAYS = 400;  // browsers keep a cookie 400 days at most; it is renewed while in use
export const newToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha = (s) => createHash('sha256').update(s).digest('hex');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // no I, O, 0 or 1: they are easy to mix up
export const newCode = (n) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const newDigits = () => String(randomInt(1e6)).padStart(6, '0');
export const spaced = (code) => code.match(/.{4}/g).join('-');
export const readCode = (v, n) => { const s = typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''; return s.length === n ? s : ''; };

// ---------- what a person may see ----------
// The only way any part of the server may turn a stored row into something a person gets: sync, photos, export, AI.
// member is a row of `members`; row is a row of `items`. Gives { id, kind, data, rev, rsvp? } or null.
const COSTS = new Set(['vendor', 'booking', 'expense', 'payment']);  // opened to a helper or viewer who may see money
export const isFull = (m) => m?.role === 'owner' || m?.role === 'editor';
export const seesMoney = (m) => m?.role === 'owner' || Number(m?.money) === 1;
// Amounts. Cash in a gift counts too.
export const isMoney = (kind, k) => Boolean(KINDS[kind].f[k].money) || (kind === 'gift' && k === 'amount');
export function seesKind(member, kind) {
  const K = Object.hasOwn(KINDS, kind) && KINDS[kind];
  if (!K || !['owner', 'editor', 'helper', 'viewer'].includes(member?.role)) return false;
  if (K.owner) return true;  // each person sees their own, see below
  if ((K.money || kind === 'expense') && !seesMoney(member)) return false;
  if (isFull(member) || (COSTS.has(kind) && seesMoney(member))) return true;
  return member.role === 'helper' ? kind === 'ceremony' || kind === 'task' : Boolean(K.viewer);
}
export function visible(member, row) {
  if (!row || Number(row.deleted) || !member || row.wedding_id !== member.wedding_id || !seesKind(member, row.kind)) return null;
  const K = KINDS[row.kind];
  if (K.owner && row.user_id !== member.user_id) return null;
  const all = typeof row.data === 'string' ? JSON.parse(row.data) : row.data, data = {};
  if (member.role === 'helper' && row.kind === 'task' && all.assignee && all.assignee !== member.user_id) return null;
  for (const [k, v] of Object.entries(all)) if (Object.hasOwn(K.f, k) && (!isMoney(row.kind, k) || seesMoney(member))) data[k] = v;
  const out = { id: row.id, kind: row.kind, data, rev: Number(row.rev) };
  if (isFull(member) && row.rsvp) out.rsvp = row.rsvp;
  return out;
}

// ---------- contact and device ----------
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
export function readEmail(v) { const s = typeof v === 'string' ? v.trim().toLowerCase() : ''; return s.length <= 254 && EMAIL.test(s) ? s : ''; }
// Indian numbers may be typed any way people write them; others need their country code.
export function readPhone(v) {
  if (typeof v !== 'string' || !/^[+\d\s().-]{8,30}$/.test(v.trim())) return '';
  let s = v.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (!s.startsWith('+')) { s = s.replace(/^0/, ''); s = /^[6-9]\d{9}$/.test(s) ? `+91${s}` : /^91[6-9]\d{9}$/.test(s) ? `+${s}` : ''; }
  return (s.startsWith('+91') ? /^\+91[6-9]\d{9}$/ : /^\+[1-9]\d{7,14}$/).test(s) ? s : '';
}
export function readContact(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { email: '', phone: '' };
  const email = readEmail(s), phone = email ? '' : readPhone(s);
  return email || phone ? { email, phone } : null;
}
export function readDevice(d) {
  const name = typeof d?.name === 'string' ? d.name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) : '';
  const platform = ['ios', 'android', 'web'].includes(d?.platform) ? d.platform : 'web';
  return { name: name || { ios: 'iPhone', android: 'Android phone', web: 'Web browser' }[platform], platform };
}
export const deviceRow = (id, userId, d, now) => ({ id, user_id: userId, name: d.name, platform: d.platform, created: now, seen: now, push: '', push_kind: '' });

// { token, via: 'bearer' | 'cookie' } or null. A Bearer header always wins over the cookie.
export function readToken(req) {
  const h = req.headers.authorization;
  if (h) return { token: /^Bearer ([\w-]{20,200})$/i.exec(h)?.[1] ?? '', via: 'bearer' };
  const c = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{20,200})(?:;|$)`).exec(req.headers.cookie || '')?.[1];
  return c ? { token: c, via: 'cookie' } : null;
}
export const deviceCookie = (token, secure) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? COOKIE_DAYS * 86400 : 0}${secure ? '; Secure' : ''}`;

// { user, device, renewed } or null. Once a day the device is marked as seen, and the web cookie is renewed.
export async function readSession(db, token, now) {
  if (!token) return null;
  const id = sha(token);
  let device = await db.get('devices', id);
  const user = device && await db.get('users', device.user_id);
  if (!user) return null;
  const renewed = now - Number(device.seen) > DAY;
  if (renewed) {  // read again inside the transaction, so a phone that was just signed out stays signed out
    device = await db.tx(async (t) => { const d = await t.get('devices', id); if (d) await t.put('devices', { ...d, seen: now }); return d; });
    if (!device) return null;
  }
  return { user, device, renewed };
}

// ---------- limits ----------
// Thousands of Indian phones can share one address, so limits by address are wide and only stop floods.
// The tight ones count by person, link or email address.
const MIN = 60_000, HOUR = 60 * MIN;
export const LIMITS = {
  start: [600, HOUR], move: [1500, 15 * MIN], link: [3000, 15 * MIN],                        // by address
  email: [3, HOUR], code: [60, HOUR], prove: [10, HOUR], mailFrom: [30, HOUR],                // codes: by receiver, by address, by person; invitation mail: by sender
  emailAll: [12, HOUR], emailDay: [20, DAY], codeProve: [60, HOUR],                                                // codes: by receiver from everywhere, confirming by address
  mailAll: [3000, DAY],                                                                       // codes that really go out, whole app: one count for confirming, one for moving, one for moving to a proved address
  token: [120, 15 * MIN], write: [1200, 5 * MIN], upload: [600, HOUR], recovery: [10, HOUR],  // by link or by person
};
export function rateLimiter(overrides = {}, clock = Date.now) {
  const rules = { ...LIMITS, ...overrides }, hits = new Map();
  let swept = clock();
  return {
    take(rule, who, max = rules[rule]?.[0], span = rules[rule]?.[1]) {
      const now = clock(), key = `${rule}|${who}`;
      if (now - swept > MIN) { swept = now; for (const [k, v] of hits) if (v.until <= now) hits.delete(k); }
      let h = hits.get(key);
      if (!h || h.until <= now) hits.set(key, h = { n: 0, until: now + span });
      if (++h.n > max) {
        const e = new HttpError(429, 'Too many tries. Please wait a few minutes and try again.');
        e.retryAfter = Math.ceil((h.until - now) / 1000);
        throw e;
      }
      return h.n;
    },
    max: (rule) => rules[rule]?.[0],
    clear(rule, who) { hits.delete(`${rule}|${who}`); },
  };
}

// The wider network of an address: a /48 for IPv6 (clientIp gives a /64), the address itself for IPv4.
export const netOf = (ip) => (String(ip).includes(':') ? String(ip).split(':').slice(0, 3).join(':') : String(ip));

// hops = how many proxies we trust; the client address is that many entries from the right.
export function clientIp(req, hops) {
  let ip = req.socket.remoteAddress || '';
  if (hops > 0) {
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    ip = chain[chain.length - hops] || ip;
  }
  ip = ip.replace(/^::ffff:(?=\d+\.)/, '');
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::'), h = head.split(':');  // one IPv6 home is a /64
  if (tail !== undefined) while (h.length < 4) h.push('0');
  return h.slice(0, 4).join(':');
}
