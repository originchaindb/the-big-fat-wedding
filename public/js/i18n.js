// The ten languages. The English sentence is the key: t('Good morning, {name}', {name}).
// Other languages are in public/lang/<code>.json: {"English sentence": "translation"}; where words change with a number,
// the "{n} guests" sentence has {"one": "...", "other": "..."}. A sentence that is missing there shows in English.
//
//   t('Saved')                                   a whole sentence. Never glue pieces: t('Given to {name}', {name}), not t('Given to') + name
//   tn('{n} guest', '{n} guests', n, {more})     a sentence with a number: English for one, English for many, the number
//   parts('Read the {link}.', {link: html`..`})  a sentence with html inside: use it only in html`${parts(...)}`
//   word('Bride clothes')                        marks a sentence in a list or constant, so it gets translated. Show it later with t(x.label)
//   label('to buy')                              a stored choice ('to buy', 'both') as people read it
//   numberText(n), listText(['Meera', 'Arjun']), dateText(date, options), locale() for other uses of Intl with dates
//
// Works at the top of a file too: the page waits for the words, and changing the language opens the page again.
// Numbers in slots get their commas; send a year or a phone number as a string. Text people typed is never passed to t().
export const LANGUAGES = [['en', 'English', 'English'], ['hi', 'हिन्दी', 'Hindi'], ['kn', 'ಕನ್ನಡ', 'Kannada'], ['ta', 'தமிழ்', 'Tamil'], ['te', 'తెలుగు', 'Telugu'], ['ml', 'മലയാളം', 'Malayalam'], ['mr', 'मराठी', 'Marathi'], ['gu', 'ગુજરાતી', 'Gujarati'], ['bn', 'বাংলা', 'Bengali'], ['pa', 'ਪੰਜਾਬੀ', 'Punjabi']].map(([code, name, english]) => ({ code, name, english }));
export const isLanguage = (code) => LANGUAGES.some((l) => l.code === code);
// Languages that everyone may choose. Add a code here after a native speaker has read it.
// To read the others first, open the app once with ?languages=all at the end of the address: that phone then offers all of them.
export const OPEN = ['en'];
export const word = (text) => text;

const SLOT = /\{(\w+)\}/g;
// Chrome and Android have no Punjabi dates or lists of names: without this it shows "M02 14, Sun".
const PUNJABI = { months: 'ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ', month: 'ਜਨ ਫ਼ਰ ਮਾਰਚ ਅਪ੍ਰੈ ਮਈ ਜੂਨ ਜੁਲਾ ਅਗ ਸਤੰ ਅਕਤੂ ਨਵੰ ਦਸੰ', days: 'ਐਤਵਾਰ ਸੋਮਵਾਰ ਮੰਗਲਵਾਰ ਬੁੱਧਵਾਰ ਵੀਰਵਾਰ ਸ਼ੁੱਕਰਵਾਰ ਸ਼ਨਿੱਚਰਵਾਰ', day: 'ਐਤ ਸੋਮ ਮੰਗਲ ਬੁੱਧ ਵੀਰ ਸ਼ੁੱਕਰ ਸ਼ਨਿੱਚਰ', narrow: 'ਐ ਸੋ ਮੰ ਬੁੱ ਵੀ ਸ਼ੁੱ ਸ਼' };
for (const k in PUNJABI) PUNJABI[k] = PUNJABI[k].split(' ');
function punjabiDate(d, o) {
  const zone = { timeZone: o.timeZone }, month = +new Intl.DateTimeFormat('en-US', { ...zone, month: 'numeric' }).format(d) - 1, day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { ...zone, weekday: 'short' }).format(d));
  return new Intl.DateTimeFormat('en-IN', o).formatToParts(d).map((p) => (p.type === 'month' && !/\d/.test(p.value) ? PUNJABI[o.month === 'short' ? 'month' : 'months'][month] : p.type === 'weekday' ? PUNJABI[{ long: 'days', narrow: 'narrow' }[o.weekday] || 'day'][day] : p.type === 'dayPeriod' ? p.value.toUpperCase() : p.value)).join('');
}
// One language: its words and how it writes numbers and dates. The server makes one for each reader.
export function speaker(code, words = {}) {
  if (!isLanguage(code)) code = 'en';
  const locale = `${code}-IN-u-nu-latn`, NUMBERS = 'en-IN';   // for dates. Numbers have lakh commas and the digits of the phone keys in every language; Kannada and Tamil would not by themselves
  let rules;
  const show = (v) => (typeof v === 'number' ? v.toLocaleString(NUMBERS) : v ?? '');
  const find = (text, n) => {
    const got = code !== 'en' && Object.hasOwn(words, text) ? words[text] : null;
    if (!got || typeof got === 'string') return got || null;
    return got[typeof n === 'number' ? (rules ||= new Intl.PluralRules(code)).select(n) : 'other'] || got.other || null;
  };
  const fill = (text, slots) => (slots ? text.replace(SLOT, (all, k) => (Object.hasOwn(slots, k) ? show(slots[k]) : all)) : text);
  const t = (text, slots) => (text === null || text === undefined || text === '' ? '' : fill(find(String(text), slots?.n) || String(text), slots));
  const parts = (text, slots = {}) => (find(text, slots.n) || text).split(/(\{\w+\})/).map((p) => { const k = /^\{(\w+)\}$/.exec(p)?.[1]; return k && Object.hasOwn(slots, k) ? show(slots[k]) : p; });
  const tn = (one, many, n, slots) => { n = Number(n) || 0; return fill(find(many, n) || (n === 1 ? one : many), { n, ...slots }); };
  // Sentences that arrive finished, with a name or a number inside.
  const PROBLEMS = [[/^(.+) is needed$/, (m) => t('{field} is needed', { field: t(m[1]) })], [/^Keep it under (\d+) characters$/, (m) => t('Keep it under {n} characters', { n: +m[1] })],
    [/^This invitation is for (\d+) (?:person|people)$/, (m) => tn('This invitation is for {n} person', 'This invitation is for {n} people', m[1])]];
  return {
    code, locale, t, parts, tn,
    problem: (text) => { for (const [re, say] of code === 'en' ? [] : PROBLEMS) { const m = re.exec(text || ''); if (m) return say(m); } return t(text); },
    label: (v) => { if (!v) return ''; const text = v === 'both' ? 'Both families' : v[0].toUpperCase() + v.slice(1); return find(text) || text; },
    has: (text) => code === 'en' || !!find(text),
    numberText: (n, options) => (Number(n) || 0).toLocaleString(NUMBERS, options),
    listText: (names) => (code === 'pa' ? [names.slice(0, -1).join(', '), ...names.slice(-1)].filter(Boolean).join(' ਅਤੇ ') : new Intl.ListFormat(locale).format(names)),   // Meera, Arjun and Kiran
    dateText: (d, options = { weekday: 'short', day: 'numeric', month: 'short' }) => code === 'pa' ? punjabiDate(d, options) : new Intl.DateTimeFormat(locale, options).format(d),
  };
}

// ---------- this phone ----------
const web = typeof document !== 'undefined';
const kept = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
if (web && /[?&]languages=all(&|$)/.test(location.search)) keep('languages', 'all');
export const offered = () => LANGUAGES.filter((l) => OPEN.includes(l.code) || kept('languages') === 'all' || kept('language') === l.code);
export function phoneLanguage() {
  for (const l of (web && navigator.languages) || []) { const c = l.toLowerCase().split('-')[0]; if (offered().some((x) => x.code === c)) return c; }
  return 'en';
}
async function load(code) {
  if (code === 'en') return {};
  let old = null;
  try { const k = JSON.parse(kept('words')); if (k.code === code) old = k.words; } catch { /* none kept */ }
  try {
    const r = await fetch(`/lang/${code}.json`, { cache: 'no-cache', signal: AbortSignal.timeout(old ? 2000 : 8000) });
    if (!r.ok) throw 0;
    const words = await r.json();
    keep('words', JSON.stringify({ code, words }));
    return words;
  } catch { return old; }   // no signal: the words this phone had
}
let now = speaker('en');
async function use(code) {
  const words = await load(code);
  now = words ? speaker(code, words) : speaker('en');   // without its words everything stays English, dates too
  if (web) document.documentElement.lang = `${now.code}-IN`;
}
export const language = () => now.code;
export const locale = () => now.locale;
export const chosenLanguage = () => (isLanguage(kept('language')) ? kept('language') : null);   // null: nobody chose yet
export const t = (text, slots) => now.t(text, slots);
export const tn = (one, many, n, slots) => now.tn(one, many, n, slots);
export const parts = (text, slots) => now.parts(text, slots);
export const label = (value) => now.label(value);
export const numberText = (n, options) => now.numberText(n, options);
export const listText = (names) => now.listText(names);
export const dateText = (d, options) => now.dateText(d, options);
// Changes the language of this phone and opens the page again in it. For a signed-in person use chooseLanguage() in core.js, which also saves it for them.
export async function setLanguage(code, { reload = true } = {}) {
  if (!isLanguage(code)) return false;
  const before = chosenLanguage(), saved = keep('language', code);
  if (code === now.code || code === before) return false;   // before: its words could not be loaded just now
  if (reload && saved && web) { location.reload(); return true; }
  await use(code);
  return true;
}
// What clean() in schema.js says about a field, in the reader's language. Other sentences go through t().
export const problem = (text) => now.problem(text);
if (web) await use(chosenLanguage() || phoneLanguage());
