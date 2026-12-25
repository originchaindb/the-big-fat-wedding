// Ask AI: questions about the plan, and drafts of words. Off without ANTHROPIC_API_KEY.
//
// createAI({ db, env, now, visible, client?, limits? }) → { ready, routes }
//   POST /api/weddings/:id/ask { question, history?: [{ question, answer }] } → { found, answer, sources, from?, why?, add?, left, ai: true }
//     sources: [{ kind, id, title }] for a record or a person, { kind: 'page' | 'guide', href, title } for a total or our own guide.
//     from: plan | guide | both. why (found: false): missing | closed | faith | law | health | money | no. add: what the add sheet can open with.
//   POST /api/weddings/:id/write { type: card|invite|update|thanks|vendor, language, tone: warm|formal|simple|joyful, hint?, ceremony?, guest?, families? }
//     → { text, template, left, ai: true }: a draft to change, never sent by itself. People who can change the plan only.
//   POST /api/weddings/:id/ai-reports { kind: answer|draft, reason: wrong|private|rude|other, text }
//   Everyone says yes once before the first use: PATCH /api/account { prefs: { ai: true } }. Without it both answer 403 with fields.consent.
// Env: ANTHROPIC_API_KEY, AI_MODEL (claude-haiku-5-5), AI_DAILY_LIMIT_INR (200, whole app), AI_INR_PER_USD (100).
// What is asked, answered or written is never logged or stored, except a report that a person sends.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { fail, netOf } from './auth.js';
import { ask } from './ai/ask.js';
import { createModel } from './ai/model.js';
import { openPlan } from './ai/plan.js';
import { forbidden } from './ai/safe.js';
import { LANGUAGES, TONES, TYPES, slotsFor, write } from './ai/write.js';

const TIME = 21_000;  // the app stops waiting after 25 seconds
const REASONS = ['wrong', 'private', 'rude', 'other'];
const words = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');

export function createAI({ db, env = {}, now = Date.now, visible, client, limits = {} }) {
  if (!env.ANTHROPIC_API_KEY && !client) return { ready: false, routes: [] };
  const LIMIT = { ask: 30, write: 30, person: 60, share: 0.05, unproved: 0.4, place: 300, minute: 10, inr: Number(env.AI_DAILY_LIMIT_INR) >= 0 && env.AI_DAILY_LIMIT_INR ? Number(env.AI_DAILY_LIMIT_INR) : 200, ...limits };
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now());

  // One app process, so a simple queue keeps the counters right. They live in the database, so a restart does not reset a day.
  let queue = Promise.resolve();
  const inTurn = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
  const count = (id, wid, change, max = Infinity) => inTurn(async () => {
    const row = await db.get('counters', id), n = Math.max(0, (Number(row?.n) || 0) + change);
    if (change > 0 && n > max) return null;
    await db.put('counters', { id, wedding_id: wid, n, created: Number(row?.created) || now() });
    return n;
  });
  const UNIT = 10_000;  // money is counted in ten-thousandths of a rupee
  const asking = new AsyncLocalStorage();  // { uid, proved, spent }: who this work is for, and whether anything was paid for it
  const RESTING = 'Ask AI is resting for today. Please try again tomorrow.';
  const money = {
    async hold(inr) {
      const id = `ai-inr:${today()}`, n = Math.ceil(inr * UNIT);
      if (await count(id, '', n, LIMIT.inr * UNIT) === null) fail(503, RESTING);
      const uid = asking.getStore()?.uid, own = uid && `ai-inr:u:${uid}:${today()}`;
      // Nobody may use more than their share of the day's money.
      if (own && await count(own, '', n, Math.max(LIMIT.inr * LIMIT.share * UNIT, n)) === null) { await count(id, '', -n); fail(429, RESTING); }
      // Accounts can be made without proving anything, so together they get only a part of the day's money.
      const pool = asking.getStore() && !asking.getStore().proved && `ai-inr:new:${today()}`;
      if (pool && await count(pool, '', n, Math.max(LIMIT.inr * LIMIT.unproved * UNIT, n)) === null) { await count(id, '', -n); if (own) await count(own, '', -n); fail(429, 'Please confirm your email in Settings to use Ask AI today.'); }
      return { id, own, pool, n };
    },
    async settle({ id, own, pool, n }, inr) {
      const real = Math.ceil(inr * UNIT), work = asking.getStore();
      if (work && real > 0) work.spent = true;
      await count(id, '', real - n);
      if (own) await count(own, '', real - n);
      if (pool) await count(pool, '', real - n);
    },
  };
  const places = new Map();
  const model = createModel({ env, client, money });

  function allowed(c) {
    if (JSON.parse(c.wedding.data).ai === false) fail(403, 'Ask AI is turned off for this wedding.');
    if (JSON.parse(c.user.prefs || '{}').ai !== true) fail(403, 'Please say yes first, so you know what is sent.', { consent: 'Please say yes first' });
  }
  // Counts one use for the wedding and one for the person (kept apart from the wedding, so deleting it resets nothing).
  // Both are given back only when nothing was paid for.
  async function counted(name, c, wid, work) {
    c.take('ai', c.user.id, LIMIT.minute, 60_000);
    // One address: only uses that were paid for count, so refused questions block nobody.
    const place = `${today()}|${netOf(c.ip)}`;
    for (const k of places.keys()) if (!k.startsWith(today())) places.delete(k);
    if ((places.get(place) || 0) >= LIMIT.place) fail(429, RESTING);
    const id = `${name}:${wid}:${today()}`, n = await count(id, wid, 1, LIMIT[name]);
    if (n === null) fail(429, name === 'ask' ? 'This wedding has asked its {n} questions for today. Please come back tomorrow.' : 'This wedding has made its {n} drafts for today. Please come back tomorrow.', undefined, { n: name === 'ask' ? LIMIT.ask : LIMIT.write });
    const own = `${name}:u:${c.user.id}:${today()}`, mine = await count(own, '', 1, LIMIT.person);
    if (mine === null) { await count(id, wid, -1); fail(429, RESTING); }
    const job = { uid: c.user.id, proved: Boolean(Number(c.user.email_ok)), spent: false };
    try { return { ...await asking.run(job, work), left: Math.min(LIMIT[name] - n, LIMIT.person - mine), ai: true }; } catch (e) {
      if (!job.spent) await Promise.all([count(id, wid, -1), count(own, '', -1)]).catch(() => {});
      throw e;
    } finally { if (job.spent) places.set(place, (places.get(place) || 0) + 1); }
  }
  const open = (c) => openPlan({ db, visible, wedding: c.wedding, member: c.member, user: c.user, today: today() });

  return {
    ready: true,
    routes: [
      ['POST', '/api/weddings/:id/ask', { user: true, wedding: 'view' }, async (c, wid) => {
        allowed(c);
        const question = words(c.body.question, 400), history = c.body.history ?? [];
        if (question.length < 2) fail(400, 'Please type a question.', { question: 'Please type a question' });
        if (question.length > 400) fail(400, 'Please ask in fewer words.', { question: 'Keep it under 400 characters' });
        if (!Array.isArray(history) || history.length > 20 || history.some((h) => typeof h?.question !== 'string' || typeof h?.answer !== 'string')) fail(400, 'We could not read that. Please try again.');
        const deadline = Date.now() + TIME, past = history.slice(-3).map((h) => ({ question: words(h.question, 400), answer: words(h.answer, 1200) }));
        return { body: await counted('ask', c, wid, async () => ask({ plan: await open(c), model, question, history: past, today: today(), user: c.user, deadline })) };
      }],
      ['POST', '/api/weddings/:id/write', { user: true, wedding: 'edit' }, async (c, wid) => {
        allowed(c);
        const { type, language = 'English', tone = 'warm', ceremony, guest } = c.body, hint = words(c.body.hint, 300), families = words(c.body.families, 300), f = {};
        if (typeof type !== 'string' || !Object.hasOwn(TYPES, type)) f.type = 'Pick one of the choices';
        if (typeof language !== 'string' || !Object.hasOwn(LANGUAGES, language)) f.language = 'Pick one of the choices';
        if (typeof tone !== 'string' || !Object.hasOwn(TONES, tone)) f.tone = 'Pick one of the choices';
        if (hint.length > 300) f.hint = 'Keep it under 300 characters';
        if (families.length > 300) f.families = 'Keep it under 300 characters';
        if (Object.keys(f).length) fail(400, 'Please check the details below.', f);
        if (forbidden(hint)) fail(422, 'I cannot help with that. Please write about something else.');
        const deadline = Date.now() + TIME;
        return { body: await counted('write', c, wid, async () => {
          const plan = await open(c);
          for (const [id, kind] of [[ceremony, 'ceremony'], [guest, 'guest']]) if (id && plan.byId.get(id)?.kind !== kind) fail(404, 'We could not find that.');
          const out = await write({ plan, model, type, language, tone, hint, slots: slotsFor(plan, { ceremony, guest, families, language }), deadline });
          return out || fail(422, 'That draft did not come out right. Please try again, or change your wish a little.');
        }) };
      }],
      ['POST', '/api/weddings/:id/ai-reports', { user: true, wedding: 'view' }, async (c, wid) => {
        const { kind, reason } = c.body, text = words(c.body.text, 4000).slice(0, 4000);
        if (!['answer', 'draft'].includes(kind) || !REASONS.includes(reason) || !text) fail(400, 'Please choose what is wrong.');
        c.take('ai-report', c.user.id, 20, 3600_000);
        await db.put('ai_reports', { id: randomUUID(), wedding_id: wid, user_id: c.user.id, kind, reason, body: text, created: now() });
        return { status: 201, body: { ok: true } };
      }],
    ],
  };
}
