import { t, tn } from '../i18n.js';
import { S, add, addPhoto, ceremonyName, get, html, icon, list, photoImg, photosOf, pickPhotos, save, toast, remove, ui } from '../core.js';
import { ceremonyOf, plain } from './shop.js';

// A note is a card in its own soft colour. The colours (n-sun and so on) are in app.css.
export const TONES = ['sun', 'blush', 'mint', 'lilac', 'sand', 'pink'];
export const paper = (n) => `n-${TONES.includes(n.data.colour) ? n.data.colour : 'sun'}`;
let find = '';

function card(n) {
  const d = n.data, p = photosOf(n.id), c = ceremonyOf(n), body = plain(d.body) && plain(d.body) !== plain(d.title) ? d.body : '';
  return html`<li class="${paper(n)}" style="background:var(--n);color:var(--ink);break-inside:avoid;position:relative;margin-bottom:12px;border-radius:var(--r2);overflow:hidden"><a href="/note/${n.id}" style="display:block;color:inherit;text-decoration:none">${p[0] && html`<span class="photo" style="border-radius:0;aspect-ratio:4/3;display:block">${photoImg(p[0])}</span>`}<span style="display:block;padding:16px 16px 14px"><b style="display:block;line-height:1.25;padding-right:36px;font-size:var(--f16)">${d.title}</b>${body && html`<span style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:9;overflow:hidden;margin-top:6px;white-space:pre-line;line-height:1.4">${body}</span>`}${(c || p.length > 1) && html`<span class="small" style="display:block;margin-top:10px;font-weight:600">${[ceremonyName(c), p.length > 1 && tn('{n} photo', '{n} photos', p.length)].filter(Boolean).join(', ')}</span>`}</span></a>
    <button class="icon-btn" type="button" style="position:absolute;right:2px;top:2px;${p[0] ? 'background:var(--card);color:var(--ink);margin:6px' : ''}" data-act="pin" data-id="${n.id}" aria-pressed="${!!d.pinned}" aria-label="${t('Keep {name} on top', { name: d.title })}">${html.raw(String(icon('star', 20)).replace('fill="none"', `fill="${d.pinned ? 'currentColor' : 'none'}"`))}</button></li>`;
}
const wall = (all) => html`<ul style="list-style:none;padding:0;${all.length > 1 ? 'columns:auto 158px;column-gap:12px' : 'max-width:420px'}">${all.map(card)}</ul>`;

export default {
  title: t('Notes'),
  render() {
    const all = list('note').reverse(), q = find.trim().toLowerCase(), seen = all.filter((n) => !q || `${n.data.title} ${n.data.body || ''} ${ceremonyOf(n)?.data.name || ''}`.toLowerCase().includes(q)), top = seen.filter((n) => n.data.pinned), rest = seen.filter((n) => !n.data.pinned);
    return html`${ui.head({ title: t('Notes'), sub: t('Anything you want to remember') })}<main>
      <form class="narrow stack" style="gap:12px" data-submit="write" novalidate><div class="field"><label for="note-new">${t('Write a note')}</label><textarea id="note-new" name="body" rows="2" maxlength="5000" style="min-height:72px"></textarea></div><p class="small muted">${t('The planners can read it.')}</p><div class="actions">${S.photos && html`<button class="btn small ghost" type="button" data-act="photo">${icon('camera', 20)}${t('Add a photo')}</button>`}<button class="btn small" type="submit">${t('Save note')}</button></div></form>
      ${(all.length > 6 || q) && html`<div class="search narrow">${icon('search', 22)}<input type="search" id="note-find" data-change="find" placeholder="${t('Find a note')}" aria-label="${t('Find a note')}" value="${find}"></div>`}
      ${top.length > 0 && html`<section><h2>${t('Kept on top')}</h2>${wall(top)}</section>`}
      ${rest.length > 0 && html`<section>${top.length > 0 && html`<h2>${t('Other notes')}</h2>`}${wall(rest)}</section>`}
      ${!seen.length && (q ? ui.empty({ picture: 'explore', title: t('No note matches that'), text: t('Try fewer letters.') }) : ui.empty({ picture: 'notes', title: t('No notes yet'), text: t('Songs you want, what the caterer said, where the car keys are. Write it above.') }))}</main>`;
  },
  actions: {
    find(el) { find = el.value; },
    async pin(el) { const n = get(el.dataset.id), was = !!n.data.pinned; if (await save(n.id, { pinned: !was })) toast(was ? t('No longer kept on top') : t('Kept on top'), { undo: () => save(n.id, { pinned: was }) }); },
    write: (el) => write(el.elements.body.value, []),
    async photo() { const files = await pickPhotos(); if (files.length) await write(document.getElementById('note-new')?.value || '', files); },
  },
};
async function write(text, files) {
  text = text.trim();
  const box = () => document.getElementById('note-new');
  if (!text && !files.length) return box()?.focus();
  // The first line is the title. One long line stays whole in the note.
  const [first, ...more] = text.split('\n'), short = first.length <= 60, title = !text ? t('Photo') : short ? first : `${first.slice(0, 57).replace(/\s+\S*$/, '')}...`;
  const made = await add('note', { title, body: short ? more.join('\n').trim() || null : text, colour: TONES[list('note').length % TONES.length] });
  if (!made) return;
  if (box()) { box().value = ''; }
  if (files.length) await addPhoto(made.id, files); else toast(t('Note saved'), { undo: () => remove(made.id) });
}
