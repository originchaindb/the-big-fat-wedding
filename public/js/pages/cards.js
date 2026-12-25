// Wedding cards: the cards this family has made, and every design to start a new one from.
import { t, tn } from '../i18n.js';
import { S, add, canEdit, get, go, html, icon, list, removeSoon, ui } from '../core.js';
import { TYPES, box, fresh, mount, styles, suited, typeName } from '../cards/studio.js';

let type = 'invitation';
const SAY = { invitation: t('Tap the one you like. You can change every word and colour.'), update: t('For guests who are coming: the time, the place and how to reach.'), 'thank you': t('For everyone who came and blessed you.') };
const invited = (g) => g.sent || (g.how && g.how !== 'not yet');

export default {
  title: t('Wedding cards'),
  async render() {
    await styles();
    const mine = list('card'), guests = list('guest'), done = guests.filter((g) => invited(g.data)).length, all = suited(type);
    return html`${ui.head({ title: t('Wedding cards'), sub: mine.length ? [tn('{n} card made', '{n} cards made', mine.length), guests.length && tn('{done} of {n} family invited', '{done} of {n} families invited', guests.length, { done })].filter(Boolean).join(', ') : t('Make one, then send it to everyone') })}<main>
      ${mine.length > 0 && html`<section><div class="h2row"><h2>${t('Your cards')}</h2></div><ul class="cd-grid cd-mine list-plain" style="list-style:none;padding:0">${mine.map((c) => html`<li><a class="cd-pick" href="/card/${c.id}">${box(`mine-${c.id}`, { ...c.data, id: c.id })}${c.data.title}<span class="sub">${typeName(c.data.type)}, ${t(c.data.language || 'English')}</span></a><a class="btn small wide" href="/send/${c.id}">${icon('send', 20)}${t('Send')}</a></li>`)}</ul></section>`}
      <section><div class="h2row"><h2>${mine.length ? t('Make another card') : t('Choose a design')}</h2><span>${tn('{n} design', '{n} designs', all.length)}</span></div>
        <div class="cd-tabs">${ui.tabs(TYPES, type, 'type')}</div><p class="muted">${SAY[type]}</p>
        <div class="cd-grid" style="margin-top:20px">${all.map((d) => { const card = fresh(type, d.id); return html`<button class="cd-pick" type="button" data-act="make" data-id="${d.id}">${box(`new-${type}-${d.id}`, card, { label: t('{name} design', { name: t(d.name) }) })}${t(d.name)}</button>`; })}</div></section></main>`;
  },
  after: (page) => mount(page),
  actions: {
    type: (el) => { type = el.dataset.id; },
    async make(el) {
      const made = await add('card', fresh(type, el.dataset.id));
      if (made) go(`/card/${made.id}`);
    },
  },
};
export async function dropCard(id) {
  const c = get(id); if (!c || !canEdit()) return;
  go('/cards', { replace: true }); removeSoon(id, t('Card deleted'));
}
