// Everything that touches Anthropic: the client, what a call costs, and how each way of stopping is handled.
import { HttpError } from '../auth.js';

// US dollars for a million tokens: in, out, and how much more a prompt over 100,000 tokens costs. Cached input: writing 1.25x, reading 0.1x.
const PRICES = { 'claude-haiku-5-5': [0.1, 0.5, 5], 'claude-haiku-4-5': [1, 5, 1], 'claude-sonnet-5-6': [2, 10, 1], 'claude-sonnet-5-5': [2, 10, 1], 'claude-sonnet-5': [2, 10, 1], 'claude-opus-5-6': [4, 20, 1] };
const UNKNOWN = [10, 50, 1];  // a model we have no price for counts as an expensive one, so the daily limit still holds
export const costOf = (model, u = {}, inrPerUsd = 100) => {
  const [i, o, more] = PRICES[model] || UNKNOWN, w = u.cache_creation_input_tokens || 0, r = u.cache_read_input_tokens || 0, all = (u.input_tokens || 0) + w + r;
  return ((((u.input_tokens || 0) + w * 1.25 + r * 0.1) * i + (u.output_tokens || 0) * o) / 1e6) * (all > 1e5 ? more : 1) * inrPerUsd;
};
export const BUSY = 'Ask AI is busy just now. Please try again in a minute.';
export class Stopped extends Error { constructor(why) { super(why); this.why = why; } }  // refusal | max_tokens | schema | other

// money: { hold(inr) → id, settle(id, inr) }: the daily limit of the whole app
export function createModel({ env, client, money }) {
  const model = env.AI_MODEL || 'claude-haiku-5-5', rate = Number(env.AI_INR_PER_USD) || 100;
  let made = client || null;
  const connect = async () => made ||= new (await import('@anthropic-ai/sdk')).default({ apiKey: env.ANTHROPIC_API_KEY, authToken: null, maxRetries: 1, logLevel: 'off' });

  async function once(body, deadline) {
    const left = deadline - Date.now();
    if (left < 1500) throw new HttpError(504, 'That took too long. Please try again.');
    // The most this call can cost is set aside first, so many questions at once cannot pass the limit together.
    const guess = costOf(model, { input_tokens: Math.ceil(JSON.stringify(body).length / 2), output_tokens: body.max_tokens }, rate), held = await money.hold(guess);
    let res, cost = guess;
    try {
      const api = await connect();
      res = await api.messages.create({ model, ...body, output_config: { effort: 'low', ...body.output_config } }, { timeout: left, signal: AbortSignal.timeout(left) });
      cost = costOf(model, res.usage, rate);
      return res;
    } catch (e) {
      const status = e?.status;
      if (status) cost = 0;  // an answer that is an error is not billed; after a timeout we cannot know
      // Never the message: it can repeat what was asked.
      console.error('ai call failed:', status || e?.name || 'error', e?.type || '');
      if (/Timeout|Abort/.test(e?.name || '') || /Timeout|Abort/.test(e?.constructor?.name || '')) throw new HttpError(504, 'That took too long. Please try again.');
      throw new HttpError(503, status === 401 || status === 403 || status === 400 || status === 404 ? 'Ask AI is not working just now. We are looking into it.' : BUSY);
    } finally { await money.settle(held, cost).catch(() => {}); }
  }
  return {
    model,
    // One answer from the model. Gives { calls } when it wants tools, or { value } that fits the schema. A cut-off or misshapen
    // answer is asked for once more; its tool calls are never run. Throws Stopped when there is nothing to use.
    async next(body, deadline) {
      for (let tries = 0; ; tries++) {
        const res = await once(tries ? { ...body, max_tokens: body.max_tokens * 2 } : body, deadline), why = res.stop_reason;
        if (why === 'tool_use') return { content: res.content, calls: res.content.filter((b) => b.type === 'tool_use') };
        if (why === 'end_turn') {
          try { return { content: res.content, value: JSON.parse(res.content.filter((b) => b.type === 'text').map((b) => b.text).join('')) }; } catch { /* not the shape we asked for */ }
        }
        const again = why === 'end_turn' || why === 'schema_enforcement_failed' || why === 'max_tokens';
        if (!again || tries) throw new Stopped(why === 'refusal' ? 'refusal' : why === 'max_tokens' ? 'max_tokens' : again ? 'schema' : 'other');
      }
    },
  };
}
