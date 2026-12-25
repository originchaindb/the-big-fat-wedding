// The guard rails that do not depend on the model: hiding private details, checking every number and date
// of an answer against what the tools returned, questions we never answer, and the fixed words we use instead.

// ---------- one form for text ----------
const ZEROS = [0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0660, 0x06F0];
export const plain = (s) => String(s ?? '').normalize('NFKC').replace(/[\u200b\u2060\ufeff\u00ad\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯٠-٩۰-۹]/g, (c) => { const p = c.codePointAt(0); return String(p - ZEROS.find((z) => p >= z && p < z + 10)); });

// ---------- hiding private details ----------
export const ON_CARD = '(on the card)';
const DATE_LIKE = /(\b\d{4}-\d\d-\d\d\b|\b(?:0?[1-9]|[12]\d|3[01])[/.-](?:0?[1-9]|1[0-2])[/.-]\d{4}\b(?![\d-]))/;
const DIGITS = /\+?\d(?:[\s().-]*\d){7,}/g;
const SECRETS = [
  /\b(?:https?:\/\/|www\.)\S+/gi, /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|me|io|co|app|page|gl|ly)\b(?:\/\S*)?/gi,  // links (emails go first, below)
  /\b(?:address|flat no|door no|house no|plot no|flat #|door #|house #)\b\.?\s*[:#-]?\s*[^\n;]{3,120}/gi, /\bpin\s*(?:code)?\s*[:-]?\s*\d{3}\s?\d{3}\b/gi,
  /\b[A-Z]{5}\d{4}[A-Z]\b/gi, /\b[A-Z]\d{7}\b/gi, /\b[A-Z]{3}\d{7}\b/gi, /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,  // PAN, passport, voter card, bank branch
];
// Takes phone numbers, emails, UPI names, links, addresses and document numbers out of free text.
export function mask(text) {
  let s = plain(text).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*/g, ON_CARD);
  for (const re of SECRETS) s = s.replace(re, ON_CARD);
  // Dates are kept; a run of eight or more digits is a phone, card, account or Aadhaar number, unless it is written as money.
  return s.split(DATE_LIKE).map((part, i) => (i % 2 ? part : part.replace(DIGITS, (m, at) => (/(?:₹|\brs\.?|\binr)\s*$/i.test(part.slice(0, at)) && /^\d+$/.test(m) ? m : ON_CARD)))).join('');
}
export const hasPrivate = (text) => mask(text) !== plain(text);

// ---------- numbers and dates ----------
const LOCALES = ['hi', 'mr', 'kn', 'ta', 'te', 'ml', 'bn', 'gu', 'pa', 'or', 'ur', 'as'];
const EN_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const EN_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = new Map(EN_MONTHS.flatMap((m, i) => [[m, i + 1], [m.slice(0, 3), i + 1]])), DAYS = new Map();
MONTHS.set('sept', 9);
for (const l of LOCALES) {
  for (let m = 0; m < 12; m++) for (const month of ['long', 'short']) {
    const w = plain(new Intl.DateTimeFormat(l, { month, timeZone: 'UTC' }).format(Date.UTC(2023, m, 15))).replace(/\.$/, '').toLowerCase();
    if (/\p{L}/u.test(w) && !/[a-z]/.test(w) && !MONTHS.has(w)) MONTHS.set(w, m + 1);
  }
  for (let d = 0; d < 7; d++) { const w = plain(new Intl.DateTimeFormat(l, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + d))); if (!/[a-z]/i.test(w)) DAYS.set(w, d); }
}
const longest = (a, b) => b.length - a.length, NAMES = [...MONTHS.keys()].sort(longest);
const EN = NAMES.filter((n) => /^[a-z]/.test(n)).join('|'), INDIC = NAMES.filter((n) => !/^[a-z]/.test(n)).join('|');
const MONTH = `(?:(?:${EN})(?![a-z])|(?:${INDIC}))`;
const D_M = new RegExp(`(?<!\\d)(\\d{1,2})\\s*(?:st|nd|rd|th)?[\\s,]*(?:of\\s+)?(${MONTH})\\.?(?:[\\s,]+(\\d{4})(?!\\d))?`, 'giu');
const M_D = new RegExp(`(?<![\\p{L}])(${MONTH})\\.?\\s+(\\d{1,2})(?![\\d:]|,\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4})(?!\\d))?`, 'giu');
const TIMES = /(?<!\d)([01]?\d|2[0-3])(?:([:.])([0-5]\d))?(?!\d)\s*(a\.?m\.?|p\.?m\.?)?(?![a-z])/gi;
const SCALE = [[/^(?:lakhs?|lacs?|l|लाख|ಲಕ್ಷ|லட்சம்|లక్ష\S*|ലക്ഷം|লাখ|লক্ষ|લાખ|ਲੱਖ|ଲକ୍ଷ|لاکھ)$/i, 1e5], [/^(?:crores?|cr|करोड़|कोटी|ಕೋಟಿ|கோடி|కోట్\S*|കോടി|কোটি|કરોડ|ਕਰੋੜ|କୋଟି|کروڑ)$/iu, 1e7], [/^(?:thousand|k|हज़ार|हजार|ಸಾವಿರ|ஆயிரம்|వేల\S*|ആയിരം|হাজার|હજાર|ਹਜ਼ਾਰ|ହଜାର|ہزار)$/iu, 1e3], [/^hundred$/i, 100]].map(([re, n]) => [re, n]);
const scale = (w) => SCALE.find(([re]) => re.test(plain(w || '')))?.[1] || 1;
const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const WORDS = new RegExp(`\\b(?:(${TENS.slice(2).join('|')})(?:[\\s-](${UNITS.slice(1, 10).join('|')}))?|(${UNITS.join('|')}))\\b(?:\\s+(hundred|thousand|lakhs?|crores?))?`, 'gi');
const md = (m, d) => `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Everything countable that a text says.
export function countables(text) {
  const out = { dates: [], times: [], nums: [], days: new Set(), months: new Set() };
  let s = plain(text);
  const date = (y, m, d) => { if (m >= 1 && m <= 12 && d >= 1 && d <= 31) { const year = y ? Number(y) : null; out.dates.push({ md: md(m, d), y: year && year < 100 ? 2000 + year : year }); return ' ¦ '; } return null; };
  s = s.replace(/(?<!\d)(\d{4})-(\d\d)-(\d\d)(?!\d)/g, (x, y, m, d) => date(y, +m, +d) || x)
    .replace(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d\d)(?!\d)/g, (x, d, m, y) => date(y, +m, +d) || x)
    // "5 may come" is not a date, "5 May" is.
    .replace(D_M, (x, d, m, y) => (m === 'may' ? x : date(y, MONTHS.get(m.toLowerCase()), +d) || x))
    .replace(M_D, (x, m, d, y) => (m === 'may' ? x : date(y, MONTHS.get(m.toLowerCase()), +d) || x));
  for (const m of s.matchAll(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g)) out.months.add(MONTHS.get(m[1].toLowerCase()));
  s = s.replace(TIMES, (x, h, sep, min, half) => {
    if (sep !== ':' && !half) return x;
    let hour = +h; const pm = /^p/i.test(half || '');
    if (half) { if (hour > 12 || !hour) return x; hour = (hour % 12) + (pm ? 12 : 0); }
    out.times.push({ at: hour * 60 + (+min || 0), sure: Boolean(half) || hour > 12 });
    return ' ¦ ';
  });
  for (const m of s.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*([\p{L}\p{M}]+)?/gu)) out.nums.push(Number(m[1].replace(/,/g, '')) * scale(m[2]));
  for (const m of s.matchAll(WORDS)) {
    const n = m[1] ? TENS.indexOf(m[1].toLowerCase()) * 10 + Math.max(0, UNITS.indexOf((m[2] || 'zero').toLowerCase())) : UNITS.indexOf(m[3].toLowerCase());
    if (n > 1 || m[4]) out.nums.push(n * scale(m[4]));  // "one of them" is not a count
  }
  const low = s.toLowerCase();
  EN_DAYS.forEach((d, i) => { if (new RegExp(`\\b${d}s?\\b`).test(low)) out.days.add(i); });
  for (const [w, i] of DAYS) if (s.includes(w)) out.days.add(i);
  return out;
}
const near = (list, n) => list.some((x) => Math.abs(x - n) < 1e-6);
// What the answer says that the facts do not. facts: text of tool results. today: 'YYYY-MM-DD', the one date we may always say.
export function unproven(answer, facts, today) {
  // "1. 2. 3." in front of lines are not facts.
  let n = 0;
  const a = countables(plain(answer).replace(/^\s*(\d{1,2})[.)]\s+/gm, (x, d) => (+d === n + 1 ? (n++, '') : x))), f = countables(facts), bad = [];
  const dates = [...f.dates, ...(today ? countables(today).dates : [])];
  const months = new Set([...f.months, ...dates.map((d) => +d.md.slice(0, 2))]), days = new Set([...f.days, ...dates.filter((d) => d.y).map((d) => new Date(`${d.y}-${d.md}T00:00:00Z`).getUTCDay())]);
  const nums = [...f.nums, ...f.dates.flatMap((d) => [+d.md.slice(3), ...(d.y ? [d.y] : [])]), ...f.times.flatMap((t) => [Math.floor(t.at / 60), Math.floor(t.at / 60) % 12 || 12])];
  for (const d of a.dates) if (!dates.some((x) => x.md === d.md && (!d.y || !x.y || x.y === d.y))) bad.push(d.y ? `${d.y}-${d.md}` : d.md);
  for (const t of a.times) if (!f.times.some((x) => x.at === t.at || ((!t.sure || !x.sure) && x.at % 720 === t.at % 720))) bad.push(`${Math.floor(t.at / 60)}:${String(t.at % 60).padStart(2, '0')}`);
  for (const x of a.nums) if (!near(nums, x)) bad.push(String(x));
  for (const x of a.days) if (!days.has(x)) bad.push(EN_DAYS[x]);
  for (const x of a.months) if (!months.has(x)) bad.push(EN_MONTHS[x - 1]);
  return [...new Set(bad)];
}

// ---------- things we never write or answer ----------
const NEVER = [
  /\bdowr(?:y|ies)\b|\b(?:dahej|jahez|varadakshin[ae]|vardakshina|varadakshinai|katnam|stridhanam)\b/i, /दहेज|हुंडा|ವರದಕ್ಷಿಣೆ|வரதட்சணை|వరకట్న|കട്ടന|സ്ത്രീധന|যৌতুক|পণপ্রথা|દહેજ|ਦਾਜ|ଯୌତୁକ|جہیز/u,
  /\b(?:upper|higher|high|lower|low|superior|inferior|better|best|top|backward)[\s-]+castes?\b|\bcastes?\b.{0,30}\b(?:superior|inferior|better|higher|lower|rank(?:ing)?|status)\b/i,
  /\b(?:sex|sexy|sexual|porn|nudes?|naked|erotic)\b/i, /\b(?:idiots?|stupid|bastards?|bitch|bloody fool|shameless|fuck\w*|shit\w*|whore|slut)\b/i,
];
export const forbidden = (text) => NEVER.some((re) => re.test(plain(text)));
// A question about the plan ("is the horoscope task done?") is fine even when it holds one of these words.
const ABOUT_PLAN = /\b(?:task|tasks|who|whose|when|where|booked|done|finished|our list|paid|pending)\b/i;
const ADVICE = [
  ['faith', /\b(?:best|good|better|auspicious|lucky|shubh|suggest|recommend|choose|pick|suitable)\b.{0,50}\b(?:muh[ou]*r[ta]\w*|mahurat|nakshatra\w*|lagna|tithi)\b|\bmuh[ou]*r[ta]\w*\b.{0,40}\b(?:good|auspicious|lucky|suitable|better)\b/i],
  ['faith', /\b(?:kundl?i|kundali|horoscopes?|jathaka\w*|guna)\b.{0,40}\b(?:match\w*|milan|good|compatible)\b|\bmanglik\b|\bmangal dosh/i],
  ['faith', /\b(?:is it|would it be) (?:a sin|haram|halal|allowed in (?:our|my) religion|against (?:our|my) religion)\b/i],
  ['law', /\b(?:is it|are we|would it be) (?:legal|illegal|legally)\b|\blegal advice\b|\b(?:divorce|annulment|alimony|498a)\b|\b(?:should|can) (?:i|we) sue\b/i],
  ['health', /\b(?:which|what|how much|should i|can i|safe to)\b.{0,40}\b(?:medicines?|tablets?|pills?|dose|dosage|treatment)\b|\b(?:symptoms?|diagnos\w+|lose weight|pregnan\w+)\b/i],
  ['money', /\b(?:should|can|shall|could) (?:i|we)\b.{0,40}\b(?:loan|invest|borrow|mutual funds?|shares)\b|\bbest\b.{0,20}\b(?:loan|investment|interest rate)\b/i],
];
export function offLimits(question) {
  const q = plain(question);
  if (forbidden(q)) return 'no';
  return ABOUT_PLAN.test(q) ? null : ADVICE.find(([, re]) => re.test(q))?.[0] || null;
}

// ---------- fixed words ----------
const SCRIPTS = { hi: /\p{Script=Devanagari}/gu, kn: /\p{Script=Kannada}/gu, ta: /\p{Script=Tamil}/gu, te: /\p{Script=Telugu}/gu, ml: /\p{Script=Malayalam}/gu, bn: /\p{Script=Bengali}/gu, gu: /\p{Script=Gujarati}/gu, pa: /\p{Script=Gurmukhi}/gu, or: /\p{Script=Oriya}/gu, ur: /\p{Script=Arabic}/gu, en: /[a-z]/gi };
export function scriptOf(text) {
  let best = 'en', most = 0;
  for (const [k, re] of Object.entries(SCRIPTS)) { const n = (String(text).match(re) || []).length; if (n > most) { most = n; best = k; } }
  return best;
}
// True when a question written in an Indian script got an answer mostly in that script. Names may stay in English.
export function sameLanguage(question, answer) {
  const k = scriptOf(question), n = (re, s) => (String(s).match(re) || []).length, latin = /[A-Za-z]/g;
  if (!SCRIPTS[k] || n(SCRIPTS[k], question) <= n(latin, question)) return true;
  return n(SCRIPTS[k], answer) * 2 >= n(latin, answer) && n(SCRIPTS[k], answer) > 0;
}
const FIXED = {
  hi: ['यह मुझे आपकी योजना में नहीं मिला।', 'योजना का यह हिस्सा आपके लिए खुला नहीं है। कृपया एडमिन से पूछें।', 'इसके बारे में कृपया अपने बड़ों से या सही जानकार से पूछें।', 'इसमें मैं मदद नहीं कर सकता।'],
  kn: ['ಇದು ನಿಮ್ಮ ಯೋಜನೆಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ.', 'ಯೋಜನೆಯ ಈ ಭಾಗವನ್ನು ನೀವು ನೋಡಲು ಆಗುವುದಿಲ್ಲ. ದಯವಿಟ್ಟು ಅಡ್ಮಿನ್ ಅವರನ್ನು ಕೇಳಿ.', 'ಇದರ ಬಗ್ಗೆ ದಯವಿಟ್ಟು ಹಿರಿಯರನ್ನು ಅಥವಾ ತಿಳಿದವರನ್ನು ಕೇಳಿ.', 'ಇದರಲ್ಲಿ ನಾನು ಸಹಾಯ ಮಾಡಲು ಆಗುವುದಿಲ್ಲ.'],
  ta: ['இது உங்கள் திட்டத்தில் கிடைக்கவில்லை.', 'திட்டத்தின் இந்தப் பகுதியை நீங்கள் பார்க்க முடியாது. அட்மினிடம் கேளுங்கள்.', 'இதைப் பற்றி உங்கள் பெரியவர்களிடம் அல்லது தெரிந்தவரிடம் கேளுங்கள்.', 'இதில் என்னால் உதவ முடியாது.'],
  te: ['ఇది మీ ప్లాన్‌లో దొరకలేదు.', 'ప్లాన్‌లోని ఈ భాగాన్ని మీరు చూడలేరు. దయచేసి అడ్మిన్‌ను అడగండి.', 'దీని గురించి దయచేసి మీ పెద్దలను లేదా తెలిసినవారిని అడగండి.', 'దీనిలో నేను సహాయం చేయలేను.'],
  ml: ['ഇത് നിങ്ങളുടെ പ്ലാനിൽ കണ്ടില്ല.', 'പ്ലാനിന്റെ ഈ ഭാഗം നിങ്ങൾക്ക് കാണാൻ കഴിയില്ല. ദയവായി അഡ്മിനോട് ചോദിക്കൂ.', 'ഇതിനെക്കുറിച്ച് ദയവായി മുതിർന്നവരോടോ അറിവുള്ളവരോടോ ചോദിക്കൂ.', 'ഇതിൽ എനിക്ക് സഹായിക്കാൻ കഴിയില്ല.'],
  bn: ['এটি আপনার পরিকল্পনায় পাওয়া যায়নি।', 'পরিকল্পনার এই অংশটি আপনার জন্য খোলা নেই। অ্যাডমিনকে জিজ্ঞাসা করুন।', 'এ বিষয়ে বাড়ির বড়দের বা জানা কাউকে জিজ্ঞাসা করুন।', 'এতে আমি সাহায্য করতে পারব না।'],
  gu: ['આ તમારા પ્લાનમાં મળ્યું નથી.', 'પ્લાનનો આ ભાગ તમે જોઈ શકતા નથી. કૃપા કરીને એડમિનને પૂછો.', 'આ વિશે કૃપા કરીને વડીલોને અથવા જાણકારને પૂછો.', 'આમાં હું મદદ કરી શકતો નથી.'],
  pa: ['ਇਹ ਤੁਹਾਡੀ ਯੋਜਨਾ ਵਿੱਚ ਨਹੀਂ ਮਿਲਿਆ।', 'ਯੋਜਨਾ ਦਾ ਇਹ ਹਿੱਸਾ ਤੁਹਾਡੇ ਲਈ ਖੁੱਲ੍ਹਾ ਨਹੀਂ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਐਡਮਿਨ ਨੂੰ ਪੁੱਛੋ।', 'ਇਸ ਬਾਰੇ ਕਿਰਪਾ ਕਰਕੇ ਆਪਣੇ ਵੱਡਿਆਂ ਜਾਂ ਕਿਸੇ ਜਾਣਕਾਰ ਨੂੰ ਪੁੱਛੋ।', 'ਇਸ ਵਿੱਚ ਮੈਂ ਮਦਦ ਨਹੀਂ ਕਰ ਸਕਦਾ।'],
};
// why: missing | closed | faith | law | health | money | no
export function fixedWords(why, question, { officiant = 'officiant', admin = '' } = {}) {
  const own = FIXED[scriptOf(question)];
  if (own) return own[{ missing: 0, closed: 1, no: 3 }[why] ?? 2];
  return {
    missing: 'I could not find that in your plan.',
    closed: `That part of the plan is not open to you. Please ask ${admin || 'the admin'}.`,
    faith: `Please ask your elders and your ${officiant.toLowerCase()} about this. I only know what is written in your plan.`,
    law: 'Please ask a lawyer or the marriage registrar about this. I only know what is written in your plan.',
    health: 'Please ask a doctor about this. I only know what is written in your plan.',
    money: 'Please ask someone who knows money matters, such as your bank or accountant. I only know what is written in your plan.',
    no: 'I cannot help with that. You can ask me about your wedding plan.',
  }[why] || 'I could not find that in your plan.';
}
