// Email through Amazon SES or Mailjet, with one function for both.
//
// createMail(env) → { ready, send(kind, to, data), routes }
//   data.language = the reader's language (hi, ta, …); without it the mail is in English.
//   send resolves when the provider accepted it and throws when it did not. The error never holds the address. Kinds and data:
//     code     { name, code, minutes, purpose: 'confirm' | 'move' }
//     invite   { name, from, title, url, days }
//     card     { name, title, type, subject, heading, words, url, unsubscribe, image: null | { mime, base64 } }
//     receipt  { name, device, when }                   a phone was moved
//     report   { id, about, reason }                    to our own support address: someone reported what another person added
//     changed  { when }                                 to the old address: the account has another email now
//   server/api.js leaves out the addresses in mail_blocks before it calls send.
//
// Addresses that bounced or complained go to mail_blocks: SES is asked for its list at most once an hour, while we are sending
// (SES itself also never sends to them again); Mailjet tells us at POST /api/mail/mailjet/<MAILJET_HOOK_KEY>.
import { createHash, timingSafeEqual } from 'node:crypto';
import { domainToASCII } from 'node:url';
import { fail, readEmail, sha } from './auth.js';
import { speakerOf } from './i18n.js';
import { roleKeys, signAws } from './aws.js';
export { signAws };

const HOUR = 3600_000, TIMEOUT = 15_000;
export class MailError extends Error { constructor(code) { super(`Mail was not sent (${code})`); this.name = 'MailError'; this.code = code; } }

// ---------- words ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const line = (s, max = 160) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max);
const first = (name, t) => line(name, 80) || t('friend');
const P = 'margin:0 0 16px;font:400 17px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1B2B2A';
function letter({ lang, imageAlt, heading, before = [], big, button, image, after = [], foot }) {
  const text = [heading, '', ...before, ...(big ? ['', big, ''] : []), ...(button ? ['', `${button[0]}: ${button[1]}`, ''] : []), ...after, '', ...foot.map((f) => (Array.isArray(f) ? `${f[0]}: ${f[1]}` : f))].join('\n');
  const p = (s, style = '') => `<p style="${P};${style}">${esc(s).replace(/\n/g, '<br>')}</p>`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(heading)}</title></head><body style="margin:0;background:#EEF3F2"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;border-top:6px solid #C9A24B"><tr><td style="padding:32px 28px">`
    + `<h1 style="margin:0 0 20px;font:400 28px/1.25 Georgia,'Times New Roman',serif;color:#1B2B2A">${esc(heading)}</h1>`
    + before.map((s) => p(s)).join('')
    + (big ? `<p style="margin:0 0 20px;padding:18px;border-radius:12px;background:#EEF3F2;text-align:center;font:600 34px/1.1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px;color:#1B2B2A">${esc(big)}</p>` : '')
    + (image ? `<p style="margin:0 0 20px"><img src="cid:card" width="504" alt="${esc(imageAlt)}" style="display:block;width:100%;height:auto;border:0;border-radius:12px"></p>` : '')
    + (button ? `<p style="margin:0 0 24px"><a href="${esc(button[1])}" style="display:inline-block;padding:16px 28px;border-radius:12px;background:#0B4F52;color:#fff;font:600 17px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-decoration:none">${esc(button[0])}</a></p>` : '')
    + after.map((s) => p(s)).join('')
    + `</td></tr></table><div style="max-width:560px;padding:20px 28px;text-align:left">${foot.map((f) => (Array.isArray(f) ? `<p style="${P};font-size:14px"><a href="${esc(f[1])}" style="color:#1B2B2A">${esc(f[0])}</a></p>` : p(f, 'font-size:14px'))).join('')}</div></td></tr></table></body></html>`;
  return { text, html };
}
const FROM_US = 'The Big Fat Wedding, the wedding planner for both families.';
// d.language is the language of the reader.
const WORDS = {
  code: (d, { t, code }) => ({ subject: t('{code} is your The Big Fat Wedding code', { code: d.code }), ...letter({
    lang: code, heading: d.purpose === 'move' ? t('Open your plan on this phone') : t('Confirm your email'), big: d.code,
    before: [t('Hello {name},', { name: first(d.name, t) }), d.purpose === 'move' ? t('Type this code on your new phone.') : t('Type this code in the app. It keeps your plan safe if you change your phone.')],
    after: [t('The code works for {n} minutes. Please do not share it with anyone. We will never ask you for it.', { n: d.minutes }), t('If you did not ask for it, you can ignore this email.')], foot: [t(FROM_US)] }) }),
  invite: (d, { t, code }) => ({ subject: line(t('{name} invites you to plan the wedding of {couple}', { name: first(d.from, t), couple: d.title }), 200), ...letter({
    lang: code, heading: t('Help plan the wedding of {couple}', { couple: line(d.title) }), button: [t('Join the plan'), d.url],
    before: [t('Hello {name},', { name: first(d.name, t) }), t('{name} would like you to join the plan. You will see the ceremonies, the dates and what needs doing. No password is needed.', { name: first(d.from, t) })],
    after: [t('This link is only for you. It works once, for {n} days.', { n: d.days })], foot: [t('You got this email because the family typed your address. If you do not know them, you can ignore it.'), t(FROM_US)] }) }),
  card: (d, { t, code }) => ({ subject: line(d.subject), ...letter({
    lang: code, imageAlt: t('The card'), heading: line(d.heading) || line(d.title), image: d.image, button: d.type === 'thank you' ? null : [d.type === 'update' ? t('See the details') : t('Tell the family if you are coming'), d.url],
    before: [t('Dear {name},', { name: first(d.name, t) }), ...(line(d.words) ? [String(d.words)] : [])], foot: [t('This email was sent for the family of {couple} by The Big Fat Wedding.', { couple: line(d.title) }), [t('Stop emails about this wedding'), d.unsubscribe]] }) }),
  // To ourselves, so in English only. It never holds what was reported.
  report: (d) => ({ subject: `Report: ${line(d.about, 20)}, ${line(d.reason, 20)}`, ...letter({ lang: 'en', heading: `Someone reported a ${line(d.about, 20)}`, before: [`Reason: ${line(d.reason, 20)}.`, `Report number: ${line(d.id, 40)}. The details are in the ai_reports table of the database.`], foot: [FROM_US] }) }),
  changed: (d, { t, code, dateText }) => ({ subject: t('The email of your plan was changed'), ...letter({
    lang: code, heading: t('Your plan has a new email address'), before: [t('Your The Big Fat Wedding plan now uses another email address, since {time} (India time).', { time: dateText(d.when, { timeZone: 'Asia/Kolkata', dateStyle: 'long', timeStyle: 'short' }) })],
    after: [t('If this was you, there is nothing to do.'), t('If it was not you, someone may have your phone. Open The Big Fat Wedding on another phone of yours and sign the lost one out, or ask the admin of your plan to remove it.')], foot: [t(FROM_US)] }) }),
  receipt: (d, { t, code, dateText }) => ({ subject: t('Your plan was opened on a new phone'), ...letter({
    lang: code, heading: t('Your plan is on a new phone'), before: [t('Hello {name},', { name: first(d.name, t) }), t('Your The Big Fat Wedding plan was opened on {phone} on {time} (India time).', { phone: line(d.device, 60), time: dateText(d.when, { timeZone: 'Asia/Kolkata', dateStyle: 'long', timeStyle: 'short' }) })],
    after: [t('If this was you, there is nothing to do.'), t('If it was not you, open The Big Fat Wedding on your old phone, go to My phones and sign out the new one. If you cannot, use your recovery code.')], foot: [t(FROM_US)] }) }),
};
export function compose(kind, data) { if (!Object.hasOwn(WORDS, kind)) throw new MailError('unknown kind'); return WORDS[kind](data, speakerOf(data.language)); }

export function createMail(env = {}, { db, fetch = globalThis.fetch, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const provider = String(env.MAIL_PROVIDER || 'off').toLowerCase(), region = env.SES_REGION || env.AWS_REGION || 'ap-south-1';
  const from = readEmail(/<([^>]+)>/.exec(env.MAIL_FROM || '')?.[1] ?? env.MAIL_FROM ?? '');
  // Emails come from your own domain. The domains of OriginChainDB are not yours to use.
  const others = /(^|[@.])originchain(db\.com|\.ai)$/, name = line(env.MAIL_FROM_NAME, 60) || 'The Big Fat Wedding', reply = readEmail(env.MAIL_REPLY_TO || '');
  const ready = Boolean(from && !others.test(from) && !others.test(reply) && (provider === 'ses' || (provider === 'mailjet' && env.MAILJET_API_KEY && env.MAILJET_SECRET_KEY)));
  if (!ready && provider !== 'off') console.error('Email is off: please check MAIL_PROVIDER, MAIL_FROM and the keys.');
  const ascii = (email) => { const at = email.lastIndexOf('@'); return `${email.slice(0, at)}@${domainToASCII(email.slice(at + 1))}`; };

  // Tries again only when the provider says "too busy", so nobody gets the same email twice.
  async function http(url, make) {
    for (let n = 0; ; n++) {
      let res, body;
      try { res = await fetch(url, { ...(await make()), redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) }); body = await res.json().catch(() => null); } catch (e) { throw e instanceof MailError ? e : new MailError('no answer'); }
      if (res.ok) return body;
      if (![429, 503].includes(res.status) || n >= 2) throw new MailError(`status ${res.status}`);
      await wait(600 * 3 ** n);
    }
  }

  // ---------- Amazon SES ----------
  // The server's own role is best: no key is kept anywhere. Keys in the settings are for a server outside AWS.
  const role = roleKeys({ fetch, now });
  const keys = async () => (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY ? { id: env.AWS_ACCESS_KEY_ID, secret: env.AWS_SECRET_ACCESS_KEY, session: env.AWS_SESSION_TOKEN } : role().catch(() => { throw new MailError('no AWS role'); }));
  const ses = (method, path, json) => {
    const url = `https://email.${region}.amazonaws.com${path}`, body = json ? JSON.stringify(json) : '';
    return http(url, async () => ({ method, ...(json ? { body } : {}), headers: signAws({ method, url, body, headers: json ? { 'content-type': 'application/json' } : {}, region, service: 'ses', keys: await keys(), time: now() }) }));
  };
  const SENDER = `=?UTF-8?B?${Buffer.from(name).toString('base64')}?= <${from && ascii(from)}>`, utf = (Data) => ({ Data, Charset: 'UTF-8' });
  const sendSes = (to, m, headers, image) => ses('POST', '/v2/email/outbound-emails', {
    FromEmailAddress: SENDER, ...(reply ? { ReplyToAddresses: [ascii(reply)] } : {}), Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: utf(m.subject), Body: { Text: utf(m.text), Html: utf(m.html) }, ...(headers.length ? { Headers: headers.map(([Name, Value]) => ({ Name, Value })) } : {}),
      ...(image ? { Attachments: [{ RawContent: image.base64, ContentDisposition: 'INLINE', ContentId: 'card', ContentType: image.mime, FileName: `card.${image.mime.split('/')[1]}`, ContentTransferEncoding: 'BASE64' }] } : {}) } },
  });

  // ---------- Mailjet ----------
  const sendMailjet = async (to, m, headers, image) => {
    const body = JSON.stringify({ Messages: [{ From: { Email: ascii(from), Name: name }, ...(reply ? { ReplyTo: { Email: ascii(reply) } } : {}), To: [{ Email: to }], Subject: m.subject, TextPart: m.text, HTMLPart: m.html, TrackOpens: 'disabled', TrackClicks: 'disabled',
      ...(headers.length ? { Headers: Object.fromEntries(headers) } : {}), ...(image ? { InlinedAttachments: [{ ContentType: image.mime, Filename: `card.${image.mime.split('/')[1]}`, ContentID: 'card', Base64Content: image.base64 }] } : {}) }] });
    const out = await http('https://api.mailjet.com/v3.1/send', () => ({ method: 'POST', body, headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${env.MAILJET_API_KEY}:${env.MAILJET_SECRET_KEY}`).toString('base64')}` } }));
    if (out?.Messages?.[0]?.Status !== 'success') throw new MailError('refused');
  };

  // ---------- addresses we must not write to ----------
  const block = async (email, reason) => { const to = readEmail(email); if (to) await db.put('mail_blocks', { id: sha(to), wedding_id: '', reason, created: now() }); };
  let asked = 0;
  async function learn() {
    if (provider !== 'ses' || now() - asked < HOUR) return;
    const since = asked ? asked - HOUR : now() - 30 * 24 * HOUR;
    asked = now();
    let next = '';
    do {
      const q = new URLSearchParams({ PageSize: '100', StartDate: new Date(since).toISOString().replace(/\.\d+/, ''), ...(next ? { NextToken: next } : {}) });
      const r = await ses('GET', `/v2/email/suppression/addresses?${q}`);
      for (const x of r?.SuppressedDestinationSummaries || []) await block(x.EmailAddress, String(x.Reason).toLowerCase());
      next = r?.NextToken;
    } while (next);
  }

  const hook = String(env.MAILJET_HOOK_KEY || ''), sameKey = (k) => timingSafeEqual(createHash('sha256').update(k).digest(), createHash('sha256').update(hook).digest());
  const routes = provider === 'mailjet' && hook.length >= 20 ? [['POST', '/api/mail/mailjet/:key', { limit: 'link' }, async (c, key) => {
    if (!sameKey(key)) fail(404, 'We could not find that page.');
    const { event, email, hard_bounce: hard } = c.body;
    if (event === 'spam' || event === 'unsub' || (event === 'bounce' && hard)) await block(email, event === 'spam' ? 'complaint' : event);
    return { body: { ok: true } };
  }]] : [];

  return {
    ready, routes, learn,
    async send(kind, to, data) {
      if (!ready) throw new MailError('off');
      const m = compose(kind, data), image = kind === 'card' ? data.image : null;
      const headers = kind === 'card' ? [['List-Unsubscribe', `<${data.unsubscribe}>`], ['List-Unsubscribe-Post', 'List-Unsubscribe=One-Click']] : [];
      await (provider === 'ses' ? sendSes : sendMailjet)(ascii(to), m, headers, image);
      learn().catch((e) => console.error('Asking for bounced addresses failed:', e?.code || e?.name));
      return true;
    },
  };
}
