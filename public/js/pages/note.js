import { t, tn } from '../i18n.js';
import { S, ceremonyName, fmt, get, html, icon, list, openAdd, photoStrip, removeSoon, save, toast, ui } from '../core.js';
import { voiceStrip } from '../voice.js';
import { TONES, paper } from './notes.js';
import { gone, plain, saw, shareSheet } from './shop.js';

const NAMES = { sun: t('Gold'), blush: t('Rose'), mint: t('Green'), lilac: t('Lilac'), sand: t('Sand'), pink: t('Pink') };
// The words save by themselves while the person writes. The page is not drawn again for that, so the keyboard stays open.
let shown = null, timer = null, waiting = null;
const note = (id) => { const n = get(id); return n?.kind === 'note' ? n : null; };
const say = (text) => { const s = document.getElementById('note-saved'); if (s) s.textContent = text; };
async function flush() {
  clearTimeout(timer);
  const w = waiting; waiting = null;
  if (!w || !note(w.id)) return;
  const d = note(w.id).data, data = Object.fromEntries(Object.entries(w.data).filter(([k, v]) => v !== (d[k] || '')));
  if (!Object.keys(data).length) return say(t('Saved'));
  const ok = await save(w.id, data);
  if (!waiting) say(ok ? t('Saved') : t('Not saved yet'));
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

export default {
  title: (p) => note(p.id)?.data.title || t('Note'),
  render({ id }) {
    const n = note(id);
    if (!n) return gone(id, t('Notes'), '/notes');
    saw(id);
    const d = n.data, writing = shown?.id === id && (waiting?.id === id || document.activeElement?.closest?.('#note-form'));
    if (!writing) shown = { id, title: d.title, body: d.body || '' };
    return html`${ui.head({ title: t('Note'), back: '/notes', action: { icon: 'star', label: d.pinned ? t('Do not keep on top') : t('Keep on top'), act: 'pin', id } })}<main class="narrow">
      <form id="note-form" class="stack ${paper(n)}" style="padding:20px 18px 14px;border-radius:var(--r2);gap:16px;background:var(--n)"><div class="field"><label for="note-title">${t('Title')}</label><input id="note-title" name="title" maxlength="160" autocomplete="off" value="${shown.title}"></div><div class="field"><label for="note-body">${t('Note')}</label><textarea id="note-body" name="body" maxlength="5000" rows="8" style="min-height:200px;line-height:1.5">${shown.body}</textarea></div>
        <div class="flex small muted"><span class="grow">${d.pinned ? t('Kept on top') : ''}</span><span id="note-saved" role="status">${t('Saved')}</span></div></form>
      <div class="field" role="group" aria-labelledby="note-colour"><span class="label" id="note-colour">${t('Colour')}</span><div class="tones">${TONES.map((k) => { const on = (d.colour || 'sun') === k; return html`<button class="n-${k}" type="button" data-act="colour" data-id="${k}" aria-pressed="${on}" aria-label="${NAMES[k]}" style="width:48px;height:48px;padding:0;display:grid;place-items:center;border:${on ? '2px solid var(--accent)' : '1px solid var(--line)'};border-radius:var(--r1);background:var(--n);color:var(--ink)">${on && icon('check', 20)}</button>`; })}</div></div>
      ${S.photos && html`<section><h2>${t('Photos')}</h2>${photoStrip(id, { add: true })}</section>`}
      ${voiceStrip(id, { add: true }) && html`<section><h2>${t('Voice notes')}</h2>${voiceStrip(id, { add: true })}</section>`}
      ${list('ceremony').length > 0 && html`<div class="field"><label for="note-for">${t('For a ceremony')}</label><select id="note-for" data-change="ceremony"><option value="">${t('Not for one ceremony')}</option>${list('ceremony').map((c) => html`<option value="${c.id}" ${c.id === d.ceremony && 'selected'}>${ceremonyName(c)}${c.data.date && `, ${fmt.date(c.data.date)}`}</option>`)}</select></div>`}
      <div class="actions"><button class="btn small ghost" type="button" data-act="share">${icon('share', 20)}${t('Share')}</button><button class="btn small ghost" type="button" data-act="task">${icon('checklist', 20)}${t('Make it a task')}</button><button class="btn small danger" type="button" data-act="drop">${icon('trash', 20)}${t('Delete')}</button></div></main>`;
  },
  after(root, { id }) {
    const f = root.querySelector('#note-form');
    f?.addEventListener('input', () => {
      const title = f.elements.title.value.trim(), body = f.elements.body.value;
      if (!title && !body.trim()) return;
      waiting = { id, data: { title: title || body.trim().split('\n')[0].slice(0, 60), body } };
      say(t('Saving')); clearTimeout(timer); timer = setTimeout(flush, 900);
    });
    f?.addEventListener('focusout', () => { clearTimeout(timer); timer = setTimeout(flush, 300); });   // later, so a tap on a colour is not lost
  },
  actions: {
    async pin(el) { await flush(); const n = note(el.dataset.id), was = !!n.data.pinned; if (await save(n.id, { pinned: !was })) toast(was ? t('No longer kept on top') : t('Kept on top')); },
    colour: (el) => save(shown.id, { colour: el.dataset.id }),
    async ceremony(el) { if (await save(shown.id, { ceremony: el.value || null })) toast(t('Saved')); },
    async share() { await flush(); const d = note(shown.id).data; shareSheet(t('Share this note'), [d.title, d.body].filter((x) => plain(x)).join('\n\n')); },
    async task() { await flush(); const d = note(shown.id).data; openAdd('task', { title: d.title, notes: (d.body || '').slice(0, 2000), ceremony: d.ceremony || null }); },
    async drop() {
      await flush();
      removeSoon(note(shown.id).id, t('Note deleted'));   // gone() in shop.js then goes back to the notes
    },
  },
};
