// The server speaks the reader's language with the same words as the app: public/lang/<code>.json.
//   speakerOf('hi') → { t, tn, label, dateText, … }, see speaker() in public/js/i18n.js. A language without a file is English.
import { readFileSync, statSync } from 'node:fs';
import { speaker } from '../public/js/i18n.js';

const English = speaker('en'), known = new Map();
export function speakerOf(code) {
  if (!/^[a-z]{2}$/.test(code || '') || code === 'en') return English;
  const file = new URL(`../public/lang/${code}.json`, import.meta.url);
  try {
    const stamp = statSync(file).mtimeMs, hit = known.get(code);
    if (hit?.stamp === stamp) return hit.say;
    const say = speaker(code, JSON.parse(readFileSync(file, 'utf8')));
    known.set(code, { stamp, say });
    return say;
  } catch { return English; }
}
