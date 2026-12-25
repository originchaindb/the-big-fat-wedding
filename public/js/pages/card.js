// The card studio: a large live card on one side; its design, colours, words, ceremonies and photo on the other.
import { t, word } from '../i18n.js';
import { ApiError, S, ceremonyName, add, addPhoto, api, fmt, form, get, go, html, icon, list, photoImg, photosOf, pickPhotos, refresh, save, sheet, toast, ui } from '../core.js';
import { box, couple, crowded, faithNow, mount, redraw, savePicture, savePrint, styles, suited, typeName } from '../cards/studio.js';
import { byId, swatches } from '../cards/designs.js';
import { LANGUAGES, WORDS, blessings, rtl, splitNames, starter, wordsOf } from '../cards/words.js';
import { dropCard } from './cards.js';
import { andText } from './shop.js';

const TABS = [['design', t('Design')], ['colours', t('Colours')], ['words', t('Words')], ['when', t('Ceremonies')], ['photo', t('Photo')]];
const AI = [word('English'), word('Hindi'), word('Kannada'), word('Tamil'), word('Telugu'), word('Malayalam'), word('Marathi'), word('Bengali'), word('Gujarati'), word('Punjabi'), word('Odia'), word('Urdu')];
const TEXT = ['heading', 'names', 'families', 'words', 'footer'];
let id = null, draft = null, shown = null, tab = 'design', timer = null, dirty = {}, base = '';

// draft is what the person sees now. shown is what the text boxes were last filled with: it changes only when we change the words
// for them, so typing (also with a Hindi or Tamil keyboard) is never interrupted by a redraw.
function open(card) {
  if (id !== card.id) { flush(); id = card.id; tab = 'design'; dirty = {}; base = ''; }
  const now = JSON.stringify(card.data);
  if (now !== base && !Object.keys(dirty).length) { base = now; draft = { ...card.data, names: card.data.names || couple().join(' and '), id }; const typing = document.activeElement?.closest?.('[data-line]'); if (!typing) shown = { ...draft }; }
}
function flush() { clearTimeout(timer); timer = null; const data = dirty, card = id; dirty = {}; if (card && Object.keys(data).length && get(card)) return save(card, data); }
function set(data, now) { draft = { ...draft, ...data }; dirty = { ...dirty, ...data }; boxes(); clearTimeout(timer); if (now) return flush(); timer = setTimeout(flush, 900); }
// Puts words into the boxes from code. They are written straight in, as the page is not redrawn when its own text is unchanged.
function fill(data) { for (const el of document.querySelectorAll('[data-line]')) { const v = data[el.dataset.line] ?? el.value; el.defaultValue = v; el.value = v; } const r = set(data, true); shown = { ...draft }; refresh(); return r; }
const boxes = () => { box('studio', draft, { scale: 0.75, onDrawn: tell }); box('mini', draft, { scale: 0.2 }); redraw('studio'); redraw('mini'); };
// A small card stays in sight on a phone while the person types further down.
let watch = null;
const tell = () => { const n = document.getElementById('cd-full'); if (n) n.hidden = !crowded('studio'); };
addEventListener('pagehide', () => flush());

const line = (k, name, rows, help) => { const ur = rtl(draft.language); return html`<div class="field"><label for="c-${k}">${name}</label><textarea id="c-${k}" name="${k}" data-line="${k}" rows="${rows}" maxlength="${{ heading: 200, names: 300, families: 600, words: 1500, footer: 300 }[k]}" ${ur && html`${t('dir="rtl"')}`} class="${ur ? 'cd-nastaliq' : 'cd-lines'}">${shown[k]}</textarea>${help && html`<span class="hint">${help}</span>`}</div>`; };
const firstLine = () => { const all = String(draft.heading || '').split('\n').filter((x) => x.trim()); return all.length > 1 ? all[0].trim() : ''; };
const withFirst = (b) => { const all = String(draft.heading || '').split('\n').filter((x) => x.trim()), rest = all.length > 1 ? all.slice(1) : all; return [b, ...rest].filter(Boolean).join('\n'); };

const PANEL = {
  design: () => html`<div class="cd-grid">${suited(draft.type).map((d) => { const look = { ...draft, design: d.id, colours: d.id === draft.design ? draft.colours : '' }; return html`<button class="cd-pick" type="button" data-act="design" data-id="${d.id}" aria-pressed="${byId(draft.design).id === d.id}">${box(`d-${d.id}`, look, { scale: 0.26, label: t('{name} design', { name: t(d.name) }) })}${t(d.name)}</button>`; })}</div>`,
  colours() {
    const d = byId(draft.design), all = swatches(d, S.theme), on = all.some((x) => x.id === draft.colours) ? draft.colours : all[0].id;
    return html`<div class="cd-tones">${all.map((x) => html`<button class="pick" type="button" data-act="colour" data-id="${x.id}" aria-pressed="${x.id === on}"><span class="cd-dots" aria-hidden="true">${[x.c.deep, x.c.main, x.c.pink, x.c.gold].map((c) => html`<i style="background:${c}"></i>`)}</span><b style="flex:1">${t(x.name)}</b>${x.id === on && icon('check')}</button>`)}</div>`;
  },
  words() {
    const lang = draft.language || 'English', on = firstLine(), latin = lang !== 'English' && /^[\x00-\u024f\s]*$/.test(draft.names || ''), first = blessings(lang, faithNow());
    return html`<div class="field"><label for="c-lang">${t('Language')}</label><select id="c-lang" data-change="language">${LANGUAGES.map((l) => html`<option value="${l}" ${l === lang && 'selected'}>${WORDS[l].own}${l !== 'English' && ` (${t(l)})`}</option>`)}</select>${lang !== 'English' && html`<span class="hint">${t('Please ask an elder to read the card once before you send it.')}</span>`}</div>
      ${S.features.ai && AI.includes(lang) && html`<button class="btn ghost wide" type="button" data-act="ai">${icon('ask')}${t('Write the words for me')}</button>`}
      ${draft.type === 'invitation' && html`<fieldset class="field"><legend>${t('A blessing at the top')}</legend><div class="seg loose">${[...first, ''].map((b) => html`<label><input type="radio" name="bless" value="${b}" data-change="bless" ${b === on && 'checked'}><span>${b || t('None')}</span></label>`)}</div></fieldset>`}
      ${line('names', t('Names of the couple'), 3, latin ? t('You can type the names in {language} with your phone’s keyboard.', { language: t(lang) }) : t('One name on each line looks best.'))}
      ${line('families', t('Names of the families (if you like)'), 2, t('For example: Smt. Lakshmi and Shri Ramesh Rao'))}
      ${line('heading', t('Words above the names'), 2)}${line('words', t('Your message'), 4)}${line('footer', t('Last line'), 1)}
      <button class="btn link" type="button" data-act="again">${t('Put back our words in {language}', { language: wordsOf(lang).own })}</button>`;
  },
  when() {
    const all = list('ceremony'), on = draft.ceremonies || [];
    if (!all.length) return ui.empty({ picture: 'ceremonies', title: t('No ceremonies yet'), text: t('Add them to your plan and they can be shown on the card.'), action: { label: t('Go to ceremonies'), href: '/ceremonies' } });
    return html`<p class="muted">${t('Tick what this card should show. The day, time and place come from your plan.')}</p>${on.filter(get).length > 6 && html`<p class="notice">${t('That is a lot for one card. Two cards may be easier to read.')}</p>`}
      <ul class="list">${all.map(({ id: cid, data: c }) => { const need = [!c.date && [t('Add day'), t('day')], !c.time && [t('Add time'), t('time')], !c.venue && [t('Add place'), t('place')]].filter(Boolean), yes = on.includes(cid); return html`<li class="flex">${ui.row({ title: ceremonyName(c), sub: [fmt.date(c.date), fmt.time(c.time), c.venue].filter(Boolean).join(', ') || t('No day or place yet'), act: 'show', id: cid, tick: yes })}${need.length > 0 && html`<button class="btn link small" type="button" data-act="complete" data-id="${cid}" aria-label="${t('Add the {what} of {name}', { what: andText(need.map((x) => x[1])), name: ceremonyName(c) })}">${need[0][0]}</button>`}</li>`; })}</ul>`;
  },
  photo() {
    const pid = photosOf(id).at(-1), add_ = html`<button class="btn ghost wide" type="button" data-act="photo">${icon('camera')}${pid ? t('Choose another photo') : t('Choose a photo')}</button>`;
    return html`<p class="muted">${pid ? t('Your photo is on the card.') : t('A photo of the two of you, with a fine gold line around it. The card looks lovely without one too.')}</p>${pid && html`<div class="photo" style="max-width:180px">${photoImg(pid, { alt: t('Photo on the card') })}</div>`}${add_}${pid && html`<button class="btn link" type="button" data-act="nophoto">${t('Take the photo off')}</button>`}`;
  },
};

export default {
  title: () => draft?.title || t('Card'),
  async render(params) {
    await styles();
    const card = get(params.id);
    if (card?.kind !== 'card') return html`${ui.head({ title: t('Card'), back: '/cards' })}<main>${ui.empty({ picture: 'cards', title: t('This card is not here'), text: t('It may have been deleted.'), action: { label: t('See all cards'), href: '/cards' } })}</main>`;
    open(card);
    const tabs = TABS.filter(([k]) => (k !== 'photo' || S.photos) && (k !== 'when' || draft.type !== 'thank you'));
    if (!tabs.some(([k]) => k === tab)) tab = 'design';
    return html`${ui.head({ title: draft.title, sub: typeName(draft.type), back: '/cards', action: { label: t('Rename, copy or delete'), act: 'more', icon: 'more2' } })}<main><div class="cd-room">
      <div class="cd-stage"><button class="cd-zoom" type="button" data-act="zoom" aria-label="${t('See the card large')}">${box('studio', draft, { scale: 0.75, onDrawn: tell })}</button>
        <p class="notice" id="cd-full" role="status" ${crowded('studio') ? '' : 'hidden'}>${t('There is a lot on this card, so the letters are small. Try fewer words or ceremonies.')}</p>
        <div class="flex"><button class="btn ghost small" type="button" data-act="files" style="flex:1">${icon('download', 20)}${t('Save or print')}</button><a class="btn small" href="/send/${id}" data-act="send" style="flex:1">${icon('send', 20)}${t('Send')}</a></div></div>
      <div class="cd-panel"><div class="cd-top">${ui.tabs(tabs, tab, 'tab')}<button class="cd-mini" type="button" data-act="zoom" aria-label="${t('See the card large')}">${box('mini', draft, { scale: 0.2 })}</button></div>${PANEL[tab]()}</div></div></main>`;
  },
  after(page) {
    mount(page);
    const row = page.querySelector('.cd-top>.tabs'), on = row?.querySelector('[aria-pressed=true]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    watch?.disconnect(); const stage = page.querySelector('.cd-zoom'), top = page.querySelector('.cd-top');
    if (stage && top) { watch = new IntersectionObserver(([e]) => top.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-90px 0px 0px' }); watch.observe(stage); }
    for (const el of page.querySelectorAll('[data-line]')) el.oninput = () => set({ [el.dataset.line]: el.value });
  },
  actions: {
    tab: (el) => { shown = { ...draft }; tab = el.dataset.id; },
    design: (el) => { if (el.dataset.id !== draft.design) set({ design: el.dataset.id, colours: '' }, true); },
    colour: (el) => { set({ colours: el.dataset.id }, true); },
    language(el) {
      // Lines that are still ours change to the new language. What the person wrote themselves stays.
      const from = draft.language || 'English', to = el.value, faith = faithNow(), a = starter(draft.type, from, couple(), faith), b = starter(draft.type, to, couple(), faith), out = { language: to };
      let own = false;
      for (const k of ['words', 'footer']) if ((draft[k] || '').trim() === a[k]) out[k] = b[k]; else if ((draft[k] || '').trim()) own = true;
      const rows = (draft.heading || '').split('\n').map((x) => x.trim()).filter(Boolean), bless = rows.length > 1 ? rows[0] : '', at = blessings(from, faith).indexOf(bless), ourLine = a.heading.split('\n').at(-1);
      out.heading = [at < 0 ? bless : blessings(to, faith)[at], rows.at(-1) === ourLine ? b.heading.split('\n').at(-1) : rows.slice(bless ? 1 : 0).join('\n')].filter(Boolean).join('\n');
      const names = splitNames(draft.names, from).split('\n'); if (names.length === 3 && names[1].trim() === wordsOf(from).and) out.names = [names[0], wordsOf(to).and, names[2]].join('\n');
      fill(out); if (own) toast(t('We kept the words you wrote yourself.'));
    },
    bless: (el) => { fill({ heading: withFirst(el.value) }); },
    again() {
      const before = Object.fromEntries(TEXT.map((k) => [k, draft[k] || '']));
      const s = starter(draft.type, draft.language || 'English', couple(), faithNow()); fill({ heading: s.heading, words: s.words, footer: s.footer });
      toast(t('Our words are back'), { undo: () => fill(before) });
    },
    show: (el) => { const on = draft.ceremonies || [], x = el.dataset.id; set({ ceremonies: on.includes(x) ? on.filter((c) => c !== x) : [...on.filter(get), x] }, true); },
    complete: (el) => { form('ceremony', { item: get(el.dataset.id), fields: ['name', 'date', 'time', 'venue'], title: get(el.dataset.id).data.name, onSaved: () => redraw() }); },
    async photo() {
      const [file] = await pickPhotos(false); if (!file) return;
      const old = photosOf(id), card = id; if (!(await addPhoto(card, [file]))) return;
      for (const p of old) await drop(p, card);
    },
    async nophoto() { for (const p of photosOf(id)) await drop(p, id); toast(t('The photo is off the card')); },
    zoom() { const s = sheet({ title: draft.title, body: html`<div class="cd-full">${box('zoom', draft, { scale: 1 })}</div>` }); mount(s.root); },
    async send() { await flush(); go(`/send/${id}`); },
    async files() {
      await flush();
      const card = { ...draft }, item = (size, name, sub) => html`<button class="cd-pick" type="button" data-size="${size}">${box(`f-${size}`, card, { size, scale: 0.3, label: name })}${name}<span class="sub">${sub}</span></button>`;
      const s = sheet({ title: t('Save or print'), body: html`<p class="muted">${t('Tap the shape you need.')}</p><div class="cd-sizes">${item('tall', t('Tall picture'), t('WhatsApp and status'))}${item('short', t('Short picture'), t('Instagram post'))}${item('print', t('Print file'), t('A5 paper, PDF'))}</div><p class="hint" data-busy role="status"></p>` });
      mount(s.root);
      s.root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-size]'), say = s.root.querySelector('[data-busy]'); if (!b || b.getAttribute('aria-busy')) return;
        b.setAttribute('aria-busy', 'true'); say.textContent = t('Making your file');
        try { await (b.dataset.size === 'print' ? savePrint(card) : savePicture(card, b.dataset.size)); } catch (err) { console.error(err); toast(t('That file could not be made. Please try again.')); } finally { b.removeAttribute('aria-busy'); say.textContent = ''; }
      });
    },
    more() {
      const s = sheet({ title: t('This card'), body: html`<form data-name class="field"><label for="c-title">${t('Name of this card')}</label><div class="flex"><input id="c-title" name="title" maxlength="160" value="${draft.title}" autocomplete="off"><button class="btn small" type="submit">${t('Save')}</button></div></form><div class="list"><button class="row" type="button" data-do="copy">${icon('copy')}<span class="row-main"><span class="row-title">${t('Make a copy')}</span><span class="row-sub">${t('For another language or another family')}</span></span></button><button class="row" type="button" data-do="drop">${icon('trash')}<span class="row-main"><span class="row-title">${t('Delete this card')}</span></span></button></div>` });
      s.root.querySelector('[data-name]').addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const title = e.target.elements.title.value.trim(); if (title) { set({ title }, true); refresh(); s.close(); } });
      s.root.addEventListener('click', async (e) => {
        const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return; s.close();
        if (what === 'drop') { await flush(); return dropCard(id); }
        await flush(); const { id: _, ...data } = draft, made = await add('card', { ...data, title: t('{name}, copy', { name: data.title }).slice(0, 160) }); if (made) { go(`/card/${made.id}`); toast(t('This is the copy. Change it as you like.')); }
      });
    },
    ai: () => writer(),
  },
};
async function drop(pid, card) {
  try { await api('DELETE', `/photos/${pid}`); S.photos = { ...S.photos, [card]: photosOf(card).filter((p) => p !== pid) }; refresh(); redraw(); } catch (e) { toast(e instanceof ApiError ? e.message : t('That did not work. Please try again.')); }
}

// ---------- words written by AI, always a draft ----------
const TONE = [['warm', t('Warm')], ['formal', t('Formal')], ['simple', t('Simple')], ['joyful', t('Joyful')]];
function writer() {
  let text = '', busy = false, bad = '';
  const type = { invitation: 'card', update: 'update', 'thank you': 'thanks' }[draft.type] || 'card', lang = draft.language || 'English', s = sheet({ title: t('Write for me'), body: html`<div data-in></div>` }), at = s.root.querySelector('[data-in]');
  let want = { tone: 'warm', hint: '' };
  const yes = () => S.prefs?.ai === true;
  const draw = () => {
    at.innerHTML = !yes() ? html`<div class="stack"><p>${t('An AI writes a first draft. You read it and change it before anyone sees it.')}</p><ul class="list"><li class="row">${icon('send')}<span>${t('The day, place and names on this card, and your wish, are sent to Anthropic.')}</span></li><li class="row">${icon('phone')}<span>${t('Phone numbers, emails and guest lists are not sent.')}</span></li></ul><button class="btn wide" type="button" data-do="agree">${t('Yes, I agree')}</button><a class="btn link" href="/privacy">${t('Read about privacy')}</a></div>`
      : html`<form class="stack"><fieldset class="field"><legend>${t('How should it sound?')}</legend><div class="seg">${TONE.map(([k, n]) => html`<label><input type="radio" name="tone" value="${k}" ${k === want.tone && 'checked'}><span>${n}</span></label>`)}</div></fieldset>
        <div class="field"><label for="ai-hint">${t('Anything to mention? (if you like)')}</label><textarea id="ai-hint" name="hint" rows="2" maxlength="300">${want.hint}</textarea><span class="hint">${t('For example: Please come early for breakfast')}</span></div>
        ${bad && html`<p class="notice bad" role="alert">${bad}</p>`}
        ${text && html`<div class="panel"><div class="flex" style="justify-content:space-between">${ui.chip(t('Draft by AI'))}<button class="btn link small" type="button" data-do="report">${t('Report')}</button></div><label class="label" for="ai-text">${t('Read it and change what you like')}</label><textarea id="ai-text" name="text" rows="6" ${rtl(lang) && html`${t('dir="rtl"')}`} class="${rtl(lang) ? 'cd-nastaliq' : 'cd-lines'}">${text}</textarea></div><button class="btn wide" type="button" data-do="use">${t('Put it on the card')}</button>`}
        <button class="btn ${text ? 'ghost' : ''} wide" type="submit" ${busy && 'aria-busy="true" disabled'}>${busy ? t('Writing') : text ? t('Write it again') : t('Write it')}</button></form>`;
  };
  draw();
  at.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation(); if (busy) return;
    const f = new FormData(e.target); want = { tone: f.get('tone') || 'warm', hint: f.get('hint') || '' }; busy = true; bad = ''; draw();
    try { const r = await api('POST', `/weddings/${S.wid}/write`, { type, language: lang, tone: want.tone, hint: want.hint, families: (draft.families || '').slice(0, 300) || undefined, ceremony: (draft.ceremonies || []).find(get) }); text = r.text; } catch (x) { if (x.fields?.consent) S.prefs = { ...S.prefs, ai: null }; bad = x instanceof ApiError ? x.message : t('That did not work. Please try again.'); }
    busy = false; if (s.root.open) draw();
  });
  at.addEventListener('click', async (e) => {
    const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return;
    if (what === 'agree') try { await api('PATCH', '/account', { prefs: { ai: true } }); S.prefs = { ...S.prefs, ai: true }; draw(); } catch (x) { toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
    if (what === 'use') { const words = at.querySelector('[name=text]').value.trim().slice(0, 1500), before = draft.words; s.close(); fill({ words }); toast(t('The words are on your card'), { undo: () => fill({ words: before }) }); }
    if (what === 'report') try { await api('POST', `/weddings/${S.wid}/ai-reports`, { kind: 'draft', reason: 'wrong', text: at.querySelector('[name=text]').value.slice(0, 4000) }); toast(t('Thank you. The draft was sent to us and we will look at it.')); } catch (x) { toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
  });
}
