import { t, tn, word } from '../i18n.js';
import { S, fmt, form, get, html, icon, photoStrip, photosOf, save, toast, ui, ceremonyName } from '../core.js';
import { colourHex } from '../art.js';
import { WEAR, asOutfit, bigPicture, ceremonyOf, contact, drawOutfit, detailsOf, gone, isClothes, line, moneyActions, moneyPanel, notesPanel, plain, quick, saveWear, saw, step, wearerName, wearStatus, tabs } from './shop.js';

const COLOURS = [word('Red'), word('Maroon'), word('Pink'), word('Orange'), word('Yellow'), word('Gold'), word('Ivory'), word('Green'), word('Teal'), word('Navy'), word('Purple'), word('Black')];
const find = (id) => { const i = get(id); return i && isClothes(i) ? i : null; };

function fitting(i) {
  const d = i.data, st = wearStatus(i);
  if (st === 'ready') return false;
  const button = (words, cls = 'ghost') => html`<button class="btn small ${cls}" type="button" data-act="fitting" data-id="${i.id}">${words}</button>`;
  if (!d.fittingDate) return html`<section class="panel"><h2>${t('Fitting')}</h2><p class="muted">${t('No fitting date yet.')}</p><div class="actions">${button(html`${icon('calendar', 20)}${t('Set a date')}`, 'ghost')}</div></section>`;
  const days = fmt.daysTo(d.fittingDate);
  return html`<section class="panel"><span class="sub">${days < 0 ? t('Last fitting') : days === 0 ? t('The fitting is today') : days === 1 ? t('The fitting is tomorrow') : tn('Next fitting, in {n} day', 'Next fitting, in {n} days', days)}</span><b class="big">${line(fmt.date(d.fittingDate), fmt.time(d.fittingTime))}</b>
    ${days < 0 ? html`<p>${t('How did it go?')}</p><div class="actions"><button class="btn small" type="button" data-act="fits" data-id="${i.id}">${icon('check', 20)}${t('It fits')}</button>${button(t('One more fitting'), 'ghost')}</div>` : html`<div class="actions">${button(t('Change the date'), 'ghost')}</div>`}</section>`;
}

export default {
  title: (p) => find(p.id)?.data.name || t('Outfit'),
  render({ id }) {
    const i = find(id);
    if (!i) return gone(id, t('Dress'), '/dress');
    saw(id);
    const d = i.data, st = wearStatus(i), c = ceremonyOf(i), photo = photosOf(id).length > 0, now = plain(d.colour).toLowerCase();
    return html`${ui.head({ title: d.name, sub: line(t('For {name}', { name: wearerName(i) }), c && ceremonyName(c)), back: '/dress', action: { icon: 'edit', label: t('Change details'), act: 'edit', id } })}<main><div class="cols"><div>
      ${bigPicture(i, drawOutfit(i), true)}
      <section><h2>${t('Where is it now?')}</h2>${tabs(WEAR, st, 'status')}</section>
      ${fitting(i)}
      ${moneyPanel(i)}
    </div><div>
      ${!photo && html`<section><h2>${t('Colour')}</h2><div class="quick" role="group" aria-label="${t('Colour')}">${COLOURS.map((k) => html`<button class="dotted" type="button" data-act="colour" data-id="${k}" aria-pressed="${now === k.toLowerCase()}" aria-label="${t(k)}"><i style="background:${colourHex(k)}${now === k.toLowerCase() ? ';outline:3px solid var(--link);outline-offset:3px' : ''}"></i></button>`)}</div></section>`}
      ${S.photos && html`<section><h2>${t('Photos')}</h2>${!photo && html`<p class="muted">${t('The outfit, the bill, or a design to show the tailor.')}</p>`}${photoStrip(id, { add: true })}</section>`}
      ${detailsOf(i, ['fittingDate', 'fittingTime'])}${contact(d.shopPhone, `${t('Hello, this is about {name} for {person}.', { name: d.name, person: wearerName(i) })} `)}
      ${notesPanel(i)}
    </div></div></main>`;
  },
  actions: {
    ...moneyActions,
    async edit(el) { const i = await asOutfit(find(el.dataset.id)); if (i) form('outfit', { item: i }); },
    async colour(el) { const i = await asOutfit(find(location.pathname.split('/').pop())); if (i) await save(i.id, { colour: el.dataset.id }); },
    async fitting(el) {
      const i = await asOutfit(find(el.dataset.id));
      if (i) quick({ title: t('Fitting'), kind: 'outfit', keys: ['fittingDate', 'fittingTime'], values: i.data, onSave: async (d) => { const ok = await save(i.id, { ...d, ...(d.fittingDate && wearStatus(i) !== 'ready' && { status: 'fitting' }) }); if (ok) toast(d.fittingDate ? t('Fitting on {date}', { date: fmt.date(d.fittingDate) }) : t('Fitting date removed')); return ok; } });
    },
    fits(el) { const i = find(el.dataset.id); return step(i, 'ready', { last: 'ready', words: t('{name} is ready', { name: i.data.name }), set: (st) => saveWear(i, st), from: wearStatus(i) }, el); },
    status(el) { const i = find(location.pathname.split('/').pop()), to = el.dataset.id; return step(i, to, { last: 'ready', words: t('{name}: {status}', { name: i.data.name, status: WEAR.find(([k]) => k === to)[1].toLowerCase() }), set: (st) => saveWear(i, st), from: wearStatus(i) }, el); },
  },
};
