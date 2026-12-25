import { S } from './core.js';
import * as art from './art.js';
import { chosen, contrast, isLook, mix, put, wear } from './look.js';
export { contrast, mix };

// Some kinds of wedding, such as a court wedding, fit every state.
export const inState = (t, state) => t.states.includes(state) || t.states[0] === 'All India';
export const statesOf = (traditions) => [...new Set(traditions.flatMap((t) => t.states))].filter((s) => s !== 'All India').sort();
const HEX = /^#[0-9a-f]{6}$/i;
export const coloursOf = (t) => {
  const c = (Array.isArray(t) ? t : t?.decor?.colours || t?.colours || []).filter((x) => HEX.test(x));
  return c.length >= 2 ? c : HOUSE_COLOURS;
};

// What this wedding wears: S.wedding.theme is 'peacock', 'rose', 'midnight', 'tradition', the couple's own colours as one word, or nothing yet.
export function weddingLook() {
  const word = S.wedding?.theme, mine = word && readColours(word);
  return isLook(word) ? word : mine ? mine.colours : word === 'tradition' && own ? coloursOf(own) : S.wedding ? 'peacock' : chosen();
}
// applyTheme(null) or applyTheme(S.theme): the wedding's own look. Anything else, such as another tradition: its colours, until the next page.
// Give an element to dress only that part of the page.
export function applyTheme(t, el = document.documentElement) {
  const source = !t || t === S.theme ? weddingLook() : isLook(t) ? t : coloursOf(t);
  return el === document.documentElement ? wear(source) : put(el, source);
}

// Folded cloth in a tradition's colours, one beside the other. Every value is checked hex, so the string is safe for html.raw.
export function swatch(t, w = 84, h = 92) {
  const cs = coloursOf(t).slice(0, 4), n = cs.length, id = `f${cs.join('').replace(/#/g, '')}`;
  return `<svg class="swatch" width="${w}" height="${h}" viewBox="0 0 ${n} 1" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-opacity=".28"/><stop offset=".35" stop-color="#fff" stop-opacity=".22"/><stop offset=".7" stop-opacity="0"/><stop offset="1" stop-opacity=".22"/></linearGradient></defs>${cs.map((c, i) => `<path d="M${i} 0h1.020v1h-1.020z" fill="${c}"/><path d="M${i} 0h1.020v1h-1.020z" fill="url(#${id})"/>`).join('')}</svg>`;
}

// A tradition's silk.
export const sceneName = (t) => art.sceneFor({}, t?.faith);
export const scene = (t) => art.silk(coloursOf(t));

// ---------- colours the couple chose themselves ----------
// The wedding keeps them as one word, "rosewater-and-emerald--0f6b4f-c8a24a-d98ba3", so every phone can draw them without asking for a file.
const plain = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const HOUSE_COLOURS = ['#0F5257', '#D9B76A', '#1C7478', '#083438', '#F1F5F4'];
export const packColours = (name, colours) => `${plain(name).slice(0, 40).replace(/-+$/, '') || 'our-colours'}--${colours.filter((c) => HEX.test(c)).slice(0, 5).map((c) => c.slice(1).toLowerCase()).join('-')}`;
export function readColours(word) {
  const [name, list] = String(word || '').split('--'), colours = (list || '').split('-').map((c) => `#${c.toUpperCase()}`).filter((c) => HEX.test(c));
  return colours.length >= 2 ? { name: name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), colours } : null;
}
// S.theme is the wedding's tradition. When the couple chose other colours, every page sees the tradition with those colours in it.
// app.js sets S.theme on each page; this keeps the choice in one place instead of in every page.
let own = S.theme, last = {};
export const ownTheme = () => own;   // the tradition with its first colours
Object.defineProperty(S, 'theme', {
  configurable: true, enumerable: true,
  set(t) { own = t; },
  get() {
    const word = S.wedding?.theme, mine = word && readColours(word);
    if (!mine) return own;
    if (last.word !== word || last.own !== own) last = { word, own, t: { faith: '', ...own, id: `${own?.id || ''}+${word}`, decor: { ...own?.decor, theme: mine.name, colours: mine.colours } } };
    return last.t;
  },
});
