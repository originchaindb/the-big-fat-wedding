// The ten languages: how t() works, and which sentences have no translation yet.
//   node --test test/i18n.test.js           checks everything and lists what is missing for each language
//   node test/i18n.test.js --keys           prints every English sentence as JSON, for the translators
//   node test/i18n.test.js --missing hi     prints the ones Hindi does not have. "" is an empty place to fill in
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LANGUAGES, dateText, label, numberText, parts, speaker, t, tn } from '../public/js/i18n.js';
import { planWords } from '../public/js/plan.js';
import { KINDS } from '../public/js/schema.js';
import { fail } from '../server/auth.js';
import { compose } from '../server/mail.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(ROOT + f, 'utf8');
const js = (dir, deep) => readdirSync(ROOT + dir, { recursive: deep }).filter((f) => f.endsWith('.js') && !/^vendor|^fonts/.test(f)).map((f) => dir + f);

// ---------- every sentence a person can see ----------
const Q = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"`, bare = (q) => q.slice(1, -1).replace(/\\n/g, '\n').replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');
const ONE = new RegExp(String.raw`(?<![\w.$])(?:say\.)?(?:t|word|parts)\(\s*(${Q})`, 'g'), TWO = new RegExp(String.raw`(?<![\w.$])(?:say\.)?tn\(\s*(${Q}),\s*(${Q})`, 'g'), PLURAL = new RegExp(String.raw`fmt\.plural\((?:[^()'"]|\([^()]*\))*,\s*(${Q})(?:,\s*(${Q}))?\)`, 'g');
export function sentences() {
  const CODE = /^(selected|checked|disabled|required|open|data-[\w-]+)$|="|^\[data-/;   // attributes, not words
  const out = new Map(), add = (s, from, one) => { if (/\p{L}{2}/u.test(s) && !CODE.test(s) && !out.has(s)) out.set(s, { from, ...(one && { one }) }); };
  for (const file of [...js('public/js/', true), ...js('server/')]) {
    if (/i18n\.js$/.test(file) && file.startsWith('server')) continue;
    const text = read(file).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    for (const m of text.matchAll(ONE)) add(bare(m[1]), file);
    for (const m of text.matchAll(TWO)) add(bare(m[2]), file, bare(m[1]));
    for (const m of text.matchAll(PLURAL)) { const one = bare(m[1]); add(`{n} ${m[2] ? bare(m[2]) : `${one}s`}`, file, `{n} ${one}`); }
    for (const m of text.matchAll(/(?<![\w.$])t\((?!['"`])[^()'"`]*\?\s*('(?:[^'\\\n]|\\.)*')\s*:\s*('(?:[^'\\\n]|\\.)*')/g)) { add(bare(m[1]), file); add(bare(m[2]), file); }   // t(x ? 'a' : 'b')
    if (file.includes('/pages/')) for (const m of text.matchAll(new RegExp(String.raw`^  title: (${Q}),$`, 'gm'))) add(bare(m[1]), file);
  }
  for (const m of read('public/js/core.js').matchAll(/\['\/[\w-]*', '([^']+)', '[\w-]+', '[\w-]+', '([^']*)'/g)) { add(m[1], 'core.js, PAGES'); add(m[2], 'core.js, PAGES'); }
  for (const m of read('public/js/look.js').matchAll(/\['[a-z]+', '([^']+)', '([^']+)'\]/g)) { add(m[1], 'look.js'); add(m[2], 'look.js'); }
  // Names of fields and choices. A choice is shown with a capital by label(); inside a sentence it is used as it is.
  for (const [kind, K] of Object.entries(KINDS)) {
    add(K.one, `schema.js, ${kind}`); add(K.one[0].toUpperCase() + K.one.slice(1), `schema.js, ${kind}`);
    if (kind === 'guest') for (const o of K.f.status.o) add(o, 'schema.js, guest');   // "Meera: not coming"
    for (const f of Object.values(K.f)) { if (f.l) { add(f.l, `schema.js, ${kind}`); add(f.l.replace(/ \(₹\)$/, ''), `schema.js, ${kind}`); } for (const o of f.o || []) add(o === 'both' ? 'Both families' : o[0].toUpperCase() + o.slice(1), `schema.js, ${kind}`); }
  }
  for (const m of read('public/js/schema.js').matchAll(/bad\('([^']+)'\)|kind: '([A-Z][^']+)'/g)) add(m[1] || m[2], 'schema.js');
  // What the server answers: whole sentences in the files that hold its routes.
  for (const f of ['index', 'api', 'auth', 'moves', 'guestphotos', 'photos', 'ai', 'notify', 'mail']) {
    const text = read(`server/${f}.js`).split('\n').filter((l) => !/^\s*(\/\/|\*)|console\.error/.test(l)).join('\n');
    for (const m of text.matchAll(/'([A-Z][^'\\\n{}<>;=]* [^'\\\n<>;=]*)'/g)) if (!/charset|Hello \{|^(GET|POST|PATCH|DELETE|AWS|WHERE|XMP) ?|^Content|^Bearer/.test(m[1])) add(m[1], `server/${f}.js`);
  }
  for (const s of planWords()) add(s, 'plan.js, the starting plan');
  return out;
}
const words = (code) => (existsSync(`${ROOT}public/lang/${code}.json`) ? JSON.parse(read(`public/lang/${code}.json`)) : null);
const missing = (code) => { const has = words(code) || {}; return [...sentences()].filter(([s]) => !has[s]); };

const ask = process.argv.find((a) => a === '--keys' || a === '--missing');
if (ask) {
  const list = ask === '--keys' ? [...sentences()] : missing(process.argv[process.argv.indexOf(ask) + 1]);
  // A sentence with a number needs one text for each plural form of the language. In all nine these are "one" and "other".
  process.stdout.write(`${JSON.stringify(Object.fromEntries(list.map(([s, { one }]) => [s, one ? { one: '', other: '' } : ''])), null, 1)}\n`);
} else {
  const slots = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join(' ');

  test('t() fills slots, counts, and falls back to English', () => {
    assert.equal(t('Given to {name}', { name: 'Ramesh' }), 'Given to Ramesh');
    assert.equal(t('{a} and {b}', { a: '{b}', b: 'x' }), '{b} and x', 'a name that looks like a slot stays a name');
    assert.equal(t(''), ''); assert.equal(t(undefined), '');
    assert.equal(tn('{n} guest', '{n} guests', 1), '1 guest'); assert.equal(tn('{n} guest', '{n} guests', 120000), '1,20,000 guests'); assert.equal(tn('{n} guest', '{n} guests', 0), '0 guests');
    assert.deepEqual(parts('Read the {link}.', { link: 7 }), ['Read the ', '7', '.']);
    assert.equal(label('to buy'), 'To buy'); assert.equal(label('both'), 'Both families'); assert.equal(numberText(2500000), '25,00,000');
    const hi = speaker('hi', { '{n} guests': { one: '{n} मेहमान', other: '{n} मेहमानों' }, 'Given to {name}': '{name} को दिया', 'To buy': 'ख़रीदना है', '{field} is needed': '{field} ज़रूरी है', Name: 'नाम' });
    assert.equal(hi.t('Given to {name}', { name: 'राम' }), 'राम को दिया'); assert.equal(hi.t('Not there'), 'Not there');
    assert.equal(hi.tn('{n} guest', '{n} guests', 1), '1 मेहमान'); assert.equal(hi.tn('{n} guest', '{n} guests', 5), '5 मेहमानों');
    assert.equal(hi.tn('{n} table', '{n} tables', 1), '1 table', 'English keeps its own singular');
    assert.equal(hi.label('to buy'), 'ख़रीदना है'); assert.equal(hi.problem('Name is needed'), 'नाम ज़रूरी है');
    assert.equal(speaker('xx').code, 'en');
  });

  test('dates and lakh numbers in every language, always with the digits of the phone keys', () => {
    const d = new Date(2027, 1, 14);
    assert.match(dateText(d), /^Sun,? 14 Feb$/);
    for (const { code } of LANGUAGES) { const s = speaker(code); assert.equal(s.numberText(1234567), '12,34,567', code); assert.match(s.dateText(d), /14/, code); }
  });

  test('server: errors and letters in the reader’s language', () => {
    assert.throws(() => fail(400, 'You can add up to {n} photos here.', undefined, { n: 12 }), (e) => e.message === 'You can add up to 12 photos here.' && e.text.includes('{n}'));
    for (const { code } of LANGUAGES) for (const [kind, data] of [['code', { name: 'A', code: '123456', minutes: 10 }], ['invite', { name: '', from: 'B', title: 'M & A', url: 'https://x.example', days: 14 }], ['receipt', { name: 'A', device: 'iPhone', when: 0 }]]) {
      const m = compose(kind, { ...data, language: code }); assert.ok(m.subject && m.html && !/\{\w+\}|undefined/.test(m.subject + m.text), `${code} ${kind}`);
    }
  });

  test('sentences are whole: no code, no pieces', () => {
    const all = [...sentences()];
    assert.ok(all.length > 800, `only ${all.length} found`);
    for (const [s, { from }] of all) assert.ok(!/\$\{|<\/?\w+|\b(class|style|aria)=/.test(s) && s === s.trim(), `${from}: "${s}"`);
  });

  // A translation that breaks a slot shows wrong words, so it fails. A missing one shows English, so it is only listed.
  for (const { code, english } of LANGUAGES.slice(1)) test(`${english}`, (ctx) => {
    const has = words(code), known = sentences();
    if (!has) return ctx.skip(`public/lang/${code}.json is not there yet`);
    const forms = new Set(new Intl.PluralRules(code).resolvedOptions().pluralCategories), gone = missing(code);
    for (const [s, v] of Object.entries(has)) {
      if (!v) continue;
      for (const [form, text] of typeof v === 'string' ? [['', v]] : Object.entries(v)) {
        if (form) assert.ok(forms.has(form), `"${s}": ${code} has no form "${form}"`);
        assert.ok(!/~~|\^|\|/.test(text) || /~~|\^|\|/.test(s), `"${s}" → "${text}": two forms in one`);
        const lost = slots(s).split(' ').filter((x) => x && !text.includes(x) && !(x === '{n}' && form === 'one')), extra = slots(text).split(' ').filter((x) => x && !s.includes(x) && x !== '{n}');
        assert.ok(!lost.length && !extra.length, `"${s}" → "${text}": slots ${[...lost, ...extra].join(' ')}`);
      }
      if (typeof v === 'object') assert.ok(v.other, `"${s}" needs "other"`);
    }
    ctx.diagnostic(`${known.size - gone.length} of ${known.size} sentences`);
    if (gone.length) ctx.diagnostic(`missing: ${gone.slice(0, 200).map(([s]) => JSON.stringify(s)).join(' ')}${gone.length > 200 ? ` and ${gone.length - 200} more` : ''}`);
  });
}

test('the app has the same name in every language', { skip: process.argv.includes('--keys') || process.argv.includes('--missing') }, () => {
  const name = 'The Big Fat Wedding';
  for (const f of readdirSync(new URL('../public/lang/', import.meta.url))) for (const [k, v] of Object.entries(JSON.parse(readFileSync(new URL(`../public/lang/${f}`, import.meta.url), 'utf8')))) if (k.includes(name)) for (const one of typeof v === 'object' ? Object.values(v) : [v]) assert.ok(!one || one.includes(name), `${f}: ${k}`);
});
