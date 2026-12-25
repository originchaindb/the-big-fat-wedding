// What the three card pages share: finding a card's ceremonies and photo, drawing previews in place, and saving files.
import { t } from '../i18n.js';
import { API_BASE, S, get, html, list, photoUrl, photosOf, refresh, shareImage, stored, toast, ceremonyName } from '../core.js';
import { faithsOf } from '../plan.js';
import { ceremonyWords, splitNames, joinNames, starter } from './words.js';
import { designsFor } from './designs.js';
import { cardPdf, cardPng, drawCard } from './render.js';

const native = !!window.Capacitor?.isNativePlatform?.();
// This part's own style file, added once. Pages wait for it, so nothing jumps.
let styled = null;
export const styles = () => styled ||= new Promise((done) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./cards.css', import.meta.url); l.onload = l.onerror = () => done(); document.head.append(l); setTimeout(done, 4000);
});

export const TYPES = [['invitation', t('Invitation')], ['update', t('Update')], ['thank you', t('Thank you')]];
export const typeName = (t_) => Object.fromEntries(TYPES)[t_] || t('Card');
// The faith for the first line of a card. Two different ones: both words, so blessings() starts with a line that suits both and offers each.
export const faithNow = () => { const two = list('ceremony').some((c) => c.data.key === 'wedding-2') && faithsOf(list('ceremony').map((c) => ({ id: c.id, data: stored(c) })), S.wedding).map((f) => ({ H: 'Hindu', J: 'Jain', S: 'Sikh', M: 'Muslim', C: 'Christian', P: 'Zoroastrian', B: 'Buddhist' })[f]).filter(Boolean); return two ? `${two.join(' + ')} +` : S.theme?.faith || ''; };
export const couple = () => [S.wedding?.bride, S.wedding?.groom].filter(Boolean);
export const origin = () => (native ? API_BASE : location.origin);
export const look = () => [S.theme?.faith, S.theme?.name, ...(S.theme?.states || []), ...(S.theme?.communities || []), S.wedding?.state].filter(Boolean).join(' ');

// The ceremonies on a card, in order of time. With none chosen, the wedding's own day and city.
export function rowsFor(card) {
  const rows = (card.ceremonies || []).map(get).filter((c) => c?.kind === 'ceremony').map(({ data: c }) => ({ name: ceremonyWords(c.name, card.language || 'English') !== c.name ? c.name : ceremonyName(c), date: c.date, time: c.time, venue: c.venue })).sort((a, b) => `${a.date || '9'}${a.time || ''}`.localeCompare(`${b.date || '9'}${b.time || ''}`));
  return rows.length || card.type === 'thank you' || !S.wedding?.date ? rows : [{ name: '', date: S.wedding.date, time: '', venue: [S.wedding.city, S.wedding.state].filter(Boolean).join(', ') }];
}
export const usualCeremonies = (type) => {
  if (type === 'thank you') return [];
  const all = list('ceremony').filter((c) => !c.data.done), main = all.filter((c) => c.data.stage === 'wedding' && c.data.date), pick = main.length ? main : all.filter((c) => c.data.date);
  const reception = all.find((c) => /reception|walima/i.test(c.data.name || '') && c.data.date);
  return [...new Set([pick.find((c) => c.data.key === 'wedding') || pick.find((c) => /^(wedding|nikah|muhurt|anand|vivah|holy)/i.test(c.data.name || '')) || pick.at(-1), reception].filter(Boolean).map((c) => c.id))];
};
// A new card's first contents.
export function fresh(type, design, language = 'English') {
  return { title: { invitation: t('Our invitation'), update: t('News for our guests'), 'thank you': t('Our thank you') }[type], type, design, colours: '', language, families: '', ceremonies: usualCeremonies(type), ...starter(type, language, couple(), faithNow()) };
}
export const showNames = (card) => joinNames(splitNames(card.names || couple().join(' and '), card.language));

// ---------- the couple's photo ----------
const photos = new Map();
// The loaded picture, or null while it is on its way (the page draws again when it is here).
export function photoFor(card) {
  const pid = card.id && photosOf(card.id).at(-1); if (!pid) return null;
  const src = photoUrl(pid, false); if (src.startsWith('data:')) return null;
  if (!photos.has(src)) { const i = new Image(); photos.set(src, null); i.onload = () => { photos.set(src, i); refresh(); redraw(); }; i.onerror = () => { photos.delete(src); }; i.src = src; }
  return photos.get(src);
}
export const photoReady = async (card) => { for (let i = 0; i < 40 && card.id && photosOf(card.id).length && !photoFor(card); i++) await new Promise((r) => setTimeout(r, 150)); return photoFor(card); };

// ---------- previews ----------
// box(key, card, opts) goes into the page; mount(root) draws it. A finished drawing is kept and moved into the new page, so nothing flickers.
const boxes = new Map();
let root = null, eye = null, busy = false; const waiting = new Set();
const sign = (b) => JSON.stringify([b.card, b.o.size, b.o.rows, b.o.guest, b.o.couple, b.o.scale, S.theme?.id, b.card.id && photosOf(b.card.id).at(-1), !!photoFor(b.card)]);
export function box(key, card, o = {}) {
  const old = boxes.get(key);
  boxes.set(key, { ...old, card, o: { size: 'tall', scale: 0.34, rows: rowsFor(card), couple: couple().join(' and '), ...o } });
  return html`<span class="cd ${o.size && o.size !== 'tall' ? o.size : ''} ${o.cls || ''}" data-card="${key}" role="img" aria-label="${o.label || t('Card for {names}', { names: showNames(card) })}"></span>`;
}
async function work() {
  if (busy) return; busy = true;
  while (waiting.size) {
    const key = [...waiting][0]; waiting.delete(key);
    const b = boxes.get(key), el = root?.querySelector(`[data-card="${CSS.escape(key)}"]`) || document.querySelector(`dialog [data-card="${CSS.escape(key)}"]`);
    if (!b || !el) continue;
    const is = sign(b); if (b.done === is && b.canvas) { if (!el.contains(b.canvas)) el.replaceChildren(b.canvas); continue; }
    try {
      const seen = el.clientWidth * Math.min(3, devicePixelRatio || 1) / 1080, out = await drawCard(b.card, { ...b.o, scale: seen ? Math.min(1, Math.max(0.12, seen)) : b.o.scale, theme: S.theme, photo: photoFor(b.card) }), now = boxes.get(key);
      now.canvas = out.canvas; now.done = is; now.crowded = out.crowded; now.o.onDrawn?.(out);
      const spot = document.querySelector(`dialog [data-card="${CSS.escape(key)}"]`) || root?.querySelector(`[data-card="${CSS.escape(key)}"]`); spot?.replaceChildren(out.canvas);
      if (sign(now) !== is) waiting.add(key);
    } catch (e) { console.error(e); }
    await new Promise((r) => setTimeout(r));
  }
  busy = false;
}
export function mount(page, all = page.querySelectorAll('[data-card]')) {
  if (!page.matches?.('dialog')) root = page;
  eye ||= new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { eye.unobserve(e.target); waiting.add(e.target.dataset.card); } work(); }, { rootMargin: '300px' });
  for (const el of all) { const b = boxes.get(el.dataset.card); if (b?.canvas) { el.replaceChildren(b.canvas); if (b.done === sign(b)) continue; waiting.add(el.dataset.card); } else eye.observe(el); }
  work();
}
export const redraw = (key) => { for (const k of key ? [key] : boxes.keys()) waiting.add(k); work(); };
export const crowded = (key) => !!boxes.get(key)?.crowded;

// ---------- files ----------
const clean = (s) => String(s).normalize('NFKD').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 50) || 'wedding-card';
export const fileName = (card, end) => `${clean(couple().join(' and '))}-${clean(typeName(card.type))}.${end}`;
export async function keep(blob, name, words) {
  if (native) return shareImage(blob, '', name);   // the phone's own sheet has "Save"
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(words); return 'saved';
}
export const options = async (card, more = {}) => ({ rows: rowsFor(card), couple: couple().join(' and '), theme: S.theme, photo: await photoReady(card), ...more });
export const savePicture = async (card, size) => keep(await cardPng(card, await options(card, { size })), fileName(card, 'png'), t('The picture is in your downloads.'));
export const savePrint = async (card) => keep(await cardPdf(card, await options(card)), fileName(card, 'pdf'), t('The print file is in your downloads.'));
export const suited = (type) => designsFor(type, look());
