// The wedding's look: a named silk, the tradition's own colours, one of many ready sets, or the couple's own mix. And the photo on the front.
import { S, api, canEdit, html, icon, photoStrip, refresh, sheet, silk, toast, ui } from '../core.js';
import { listText, t } from '../i18n.js';
import { mainCeremony } from './ceremonies.js';
import { frontPhoto } from './home.js';
import { HOUSE_COLOURS, applyTheme, contrast, mix, packColours, readColours, weddingLook } from '../theme.js';
import { LOOKS } from '../look.js';

const and = (names) => listText(names.filter(Boolean));
let all = null, state = 'new';
async function load() {
  if (state === 'loading' || state === 'ready') return;
  state = 'loading';
  try { const r = await fetch('/data/index.json'); if (!r.ok) throw new Error(r.status); all = (await r.json()).traditions; state = 'ready'; } catch (e) { console.error(e); state = 'failed'; }
  refresh();
}
// Which family a set of colours belongs to: the first strong colour decides.
const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo; if (d < 50) return null; const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60; };
const familyOf = (cs) => { const h = cs.map(hue).find((x) => x !== null); return h === undefined ? 'light' : h < 18 || h >= 345 ? 'red' : h < 70 ? 'gold' : h < 175 ? 'green' : h < 265 ? 'blue' : 'pink'; };
const FAMILIES = [['all', t('All')], ['red', t('Red')], ['gold', t('Gold')], ['green', t('Green')], ['blue', t('Blue')], ['pink', t('Pink')]];
let family = 'all', trying = null, shown = 24;   // trying: {word, name, colours} looked at but not saved

// What the wedding wears now: {word, name, colours}
function current() {
  const word = S.wedding.theme || 'peacock', own = readColours(word), named = LOOKS.find(([id]) => id === word);
  return own ? { word, ...own } : named ? { word, name: named[1], colours: word } : { word, name: S.theme?.name || t('Our tradition'), colours: weddingLook() };
}
const names = () => and([S.wedding.bride, S.wedding.groom]);
const choice = (x, sub) => html`<button class="look" type="button" data-act="look" data-id="${x.word}" data-name="${x.name}" aria-pressed="${(trying || current()).word === x.word}"><span class="look-silk">${silk(x.colours)}</span><span class="look-name"><b>${x.name}</b>${sub && html`<small>${sub}</small>`}</span></button>`;
const setOf = (it) => ({ word: packColours(it.theme || it.name, it.colours), name: it.theme || it.name, colours: it.colours });

async function save(word, name) {
  const before = S.wedding.theme || null;
  if (word === before) { trying = null; return refresh(); }
  await api('PATCH', `/weddings/${S.wid}`, { theme: word });
  trying = null; applyTheme(null); refresh();
  toast(t('{name} is your wedding’s look now', { name }), { undo: () => api('PATCH', `/weddings/${S.wid}`, { theme: before }).then(() => { applyTheme(null); refresh(); }).catch((e) => toast(e.message)) });
}
function mixSheet() {
  const now = (trying || current()).colours, from = Array.isArray(now) ? now : HOUSE_COLOURS, start = [from[0], from[1], from[2] || HOUSE_COLOURS[3]];
  const s = sheet({ title: t('Mix your own colours'), body: html`<div class="hero card-hero" data-pic></div><div class="mix3">${[t('Silk'), t('Border thread'), t('Fold')].map((l, i) => html`<div class="field"><label for="mix-${i}">${l}</label><input type="color" id="mix-${i}" name="c${i}" value="${start[i].toLowerCase()}"></div>`)}</div><p class="hint">${t('Match the saree or the flowers. Words stay easy to read with any colours.')}</p>`,
    foot: html`<button class="btn" type="button" data-use>${t('Look at these')}</button>` });
  const read = () => [0, 1, 2].map((i) => s.root.querySelector(`[name=c${i}]`).value.toUpperCase());
  // Pale picks still need two strong colours, so deeper shades are added behind them.
  const full = (cs) => [...cs, mix(cs[0], '#14040F', 0.45), contrast(cs[1], '#FFFFFF') > 3 ? mix(cs[1], '#FFFFFF', 0.45) : cs[1]].map((c) => c.toUpperCase());
  const draw = () => { s.root.querySelector('[data-pic]').innerHTML = html`${silk(full(read()))}<div class="hero-text"><p class="num" style="font-size:var(--f28);line-height:1.15">${names()}</p></div>`; };
  s.root.addEventListener('input', draw); draw();
  s.root.querySelector('[data-use]').onclick = () => { const colours = full(read()); trying = { word: packColours(t('Our own colours'), colours), name: t('Our own colours'), colours }; s.close(); refresh(); scrollTo({ top: 0 }); };
}

const WIDE = 'grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))';
export default {
  title: t('Themes'),
  render() {
    const head = ui.head({ title: t('Themes'), sub: t('The silk of your wedding'), back: '/more' }), edit = canEdit();
    if (!S.wedding) return html`${head}<main>${ui.empty({ picture: 'themes', title: t('Start your plan first'), action: { label: t('Start'), href: '/start' } })}</main>`;
    if (state === 'new') load();
    const x = trying || current(), changed = trying && trying.word !== current().word, main = mainCeremony();
    const near = (all || []).filter((y) => y.states.includes(S.wedding.state) && y.id !== S.wedding.traditionId).slice(0, 6), rest = (all || []).filter((y) => family === 'all' || familyOf(y.colours) === family);
    return html`${head}<main><div class="cols"><div>
      <section class="hero card-hero" style="min-height:clamp(220px,32vw,420px)">${silk(x.colours)}<div class="hero-text"><p>${changed ? t('Trying: {name}', { name: x.name }) : t('Your theme now: {name}', { name: x.name })}</p><p class="num" style="font-size:var(--f28);line-height:1.15">${names()}</p></div></section>
      ${edit && changed && html`<div class="actions"><button class="btn ghost" type="button" data-act="stop">${t('Keep the old one')}</button><button class="btn" type="button" data-act="use">${t('Use this one')}</button></div>`}
      </div><div>
      <section><h2>${t('Choose the colours for your plan')}</h2>${ui.looks()}</section>
      ${edit && html`<section><h2>${t('Your own colours')}</h2><button class="pick" type="button" data-act="mix">${ui.picture('themes')}<span class="grow"><b>${t('Mix your own')}</b>${t('Pick three colours, for example from the saree')}</span>${icon('next', 20)}</button></section>`}
      </div></div>
      ${main && S.photos && html`<section><h2>${t('Photo on the front page')}</h2><p class="muted">${frontPhoto() ? t('The first photo here is on Home, over the silk.') : t('Add a photo of the two of you, and it takes the place of the silk on Home.')}</p>${photoStrip(main.id, { add: edit })}</section>`}
      ${edit && near.length > 0 && html`<section><h2>${t('From {state}', { state: t(S.wedding.state) })}</h2><div class="looks" style="${WIDE}">${near.map((y) => choice(setOf(y), y.name))}</div></section>`}
      ${edit && (state === 'failed' ? ui.error({ text: t('Please check your internet and try again.'), act: 'again' }) : !all ? ui.loading() : html`<section><h2>${t('More colours, from every tradition')}</h2><div style="margin-block:16px">${ui.tabs(FAMILIES, family, 'family')}</div><div class="looks" style="${WIDE}">${rest.slice(0, shown).map((y) => choice(setOf(y), y.states[0]))}</div></section>${rest.length > shown && html`<button class="btn ghost" type="button" data-act="more">${t('Show more ({n})', { n: rest.length - shown })}</button>`}`)}</main>`;
  },
  actions: {
    again() { state = 'new'; refresh(); },
    family(el) { family = el.dataset.id; shown = 24; refresh(); },
    more() { shown += 24; refresh(); },
    look(el) { const c = readColours(el.dataset.id); if (!c) return; trying = { word: el.dataset.id, name: el.dataset.name, colours: c.colours }; refresh(); if (innerWidth < 1120) scrollTo({ top: 0, behavior: 'smooth' }); },
    stop() { trying = null; refresh(); },
    mix: mixSheet,
    use: () => save(trying.word, trying.name),
  },
};
