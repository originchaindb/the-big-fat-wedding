// The look a page wears: Peacock, Rose, Midnight, or a tradition's or couple's own colours. The colours themselves are in app.css under [data-look].
// Own colours change only the silk and the accent, inside the same rules, and are checked here so words always read well.
import { SILKS, silkColours } from './art.js';

export const LOOKS = [['peacock', 'Peacock', 'Deep green silk, gold thread'], ['rose', 'Rose', 'Wine silk, soft gold thread'], ['midnight', 'Midnight', 'Night blue silk, copper thread']];
export const isLook = (x) => typeof x === 'string' && Object.hasOwn(SILKS, x);
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// ---------- light or dark, for this phone only ----------
const night = matchMedia('(prefers-color-scheme:dark)');
export const mode = () => (['light', 'dark'].includes(read('mode')) ? read('mode') : 'auto');
const dark = () => (mode() === 'auto' ? night.matches : mode() === 'dark');
export function setMode(m) { write('mode', m === 'auto' ? null : m); wear(); }

// source: a look's name, or colours. → {look, vars}
export function dress(source, isDark = dark()) {
  if (isLook(source)) return { look: isDark ? 'midnight' : source, vars: {} };
  const [a, b, c, z] = silkColours(source), silk = { '--silk-a': a, '--silk-b': b, '--silk-c': c, '--silk-z': z };
  if (isDark) { let p = z; for (let i = 0; i < 20 && contrast(p, '#1B2140') < 7; i++) p = mix(p, '#FFFFFF', 0.1); return { look: 'midnight', vars: { ...silk, '--accent': p, '--link': p, '--on-accent': '#1A1108' } }; }
  const [r, , bl] = rgb(a);
  return { look: r > bl + 6 ? 'rose' : 'peacock', vars: { ...silk, '--accent': a, '--link': a, '--on-accent': '#FFFFFF', '--soft': mix(a, '#FFFFFF', 0.94), '--line': mix(a, '#FFFFFF', 0.85) } };
}
const KEYS = ['--silk-a', '--silk-b', '--silk-c', '--silk-z', '--accent', '--link', '--on-accent', '--soft', '--line'];
export function put(el, source) {
  const { look, vars } = dress(source);
  el.dataset.look = look;
  for (const k of KEYS) vars[k] ? el.style.setProperty(k, vars[k]) : el.style.removeProperty(k);
  return vars;
}
// What the whole page wears. It is remembered, so the app opens in it before anything is loaded.
let worn = null;
try { worn = JSON.parse(read('worn')); } catch { /* first time */ }
export const chosen = () => (isLook(read('look')) ? read('look') : 'peacock');   // picked on this phone before there was a plan
export function choose(look) { write('look', look); wear(look); }
export function wear(source = worn || chosen()) {
  worn = source; write('worn', JSON.stringify(Array.isArray(source) || typeof source === 'string' ? source : null));
  return put(document.documentElement, source);
}
wear();
night.addEventListener('change', () => wear());
