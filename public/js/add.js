// What the plus button opens: the form that fits the page you are on, or a list of everything that can be added. openAdd(tab, preset) from core.js calls it.
import { S, add, canMoney, canWrite, fields, fmt, form, go, hrefOf, html, icon, remove, sheet, spot, t, tn, toast, ui, word } from './core.js';
import { canRecord, record, saveVoice } from './voice.js';

const KINDS = {   // name, one line about it, and how to write many at once
  guest: { name: word('Guest'), sub: word('A person or a family to invite'), lines: word('One family on each line. After a comma you can write how many people, and the phone number.'), eg: word('Shah family, 4, 98450 55502\nLakshmi aunty, 2') },
  task: { name: word('Task'), sub: word('For the wedding list, seen by the family'), lines: word('One task on each line.'), eg: word('Book the flowers\nCall the caterer') },
  todo: { name: word('Just for me'), sub: word('For my own list, only I see it'), lines: word('One thing on each line. Only you will see these.'), eg: word('Pack my bag\nCall my friends') },
  vendor: { name: word('Vendor'), sub: word('Caterer, photographer, hall and others') },
  payment: { name: word('Payment'), sub: word('Money paid, or due soon'), money: true },
  outfit: { name: word('Dress'), sub: word('A saree, a sherwani, a suit'), lines: word('One outfit on each line.'), eg: word('Wedding saree\nReception gown') },
  item: { name: word('Thing to buy'), sub: word('Puja items, decor, return gifts'), lines: word('One thing on each line.'), eg: word('Coconuts, 11\nReturn gift bags') },
  jewel: { name: word('Jewellery'), sub: word('A piece to buy, borrow or keep safe') },
  gift: { name: word('Gift'), sub: word('Something you received') },
  note: { name: word('Note'), sub: word('An idea, a list, anything to remember') },
  trip: { name: word('Journey'), sub: word('A guest arriving or leaving, and the pickup') },
  relative: { name: word('Family member'), sub: word('For the family tree') },
  performance: { name: word('Sangeet performance'), sub: word('A dance, a song, a speech') },
  quote: { name: word('Quote'), sub: word('A price a vendor gave you, to compare'), money: true },
  contact: { name: word('Emergency number'), sub: word('Doctor, driver, electrician, hall manager') },
};
const open = (k) => canWrite(k) && (!KINDS[k].money || canMoney());
// The plus knows where you are.
const HERE = { checklist: 'task', task: 'task', guests: 'guest', guest: 'guest', dress: 'outfit', outfit: 'outfit', shopping: 'item', notes: 'note', note: 'note', my: 'todo', vendors: 'vendor', vendor: 'vendor', payments: 'payment', payment: 'payment', jewellery: 'jewel', gifts: 'gift', travel: 'trip', tree: 'relative', sangeet: 'performance', quotes: 'quote', 'help-now': 'contact' };
const SPEAK = ['task', 'todo', 'note'];   // these can be spoken instead of typed
const FIRST_KEY = { note: 'title', task: 'title', todo: 'title' };

function parse(kind, text) {
  return text.split(/\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/, '').trim()).filter(Boolean).slice(0, 200).map((line) => {
    if (kind !== 'guest') return { [FIRST_KEY[kind] || 'name']: line.slice(0, 160) };
    const out = { name: '' }, rest = [];
    for (const part of line.split(/[,\t;]/).map((x) => x.trim()).filter(Boolean)) {
      const bare = part.replace(/[\s()+-]/g, '');
      if (/^\d{8,15}$/.test(bare)) out.phone = part.slice(0, 20); else if (/^\d{1,3}( ?(people|persons?))?$/i.test(part) && parseInt(part, 10) > 0) out.count = Math.min(200, parseInt(part, 10)); else rest.push(part);
    }
    out.name = rest.join(', ').slice(0, 160) || line.slice(0, 160);
    return out;
  });
}

export function openAdd(tab, preset = {}) {
  const kinds = Object.keys(KINDS).filter(open), place = location.pathname.split('/').filter(Boolean);
  if (!kinds.length) return toast(t('You can look at this plan, but not change it.'));
  if (place[0] === 'ceremony' && place[1] && !preset.ceremony) preset = { ...preset, ceremony: place[1], invited: [place[1]], ceremonies: [place[1]] };
  const here = HERE[place[0]];
  return kinds.includes(tab) ? one(tab, preset) : tab !== 'all' && kinds.includes(here) ? one(here, preset, true) : chooser(kinds, preset);
}

function chooser(kinds, preset) {
  const s = sheet({ title: t('What do you want to add?'), body: html`${canRecord() && kinds.some((k) => SPEAK.includes(k)) && html`<button class="pick" type="button" data-voice-add>${icon('mic', 26)}<span class="grow"><b>${t('Say it')}</b>${t('Speak, and keep it as a task or a note')}</span>${icon('next', 20)}</button>`}<div class="list">${kinds.map((k) => html`<button class="row" type="button" data-tab="${k}">${spot(k)}<span class="row-main"><span class="row-title">${t(KINDS[k].name)}</span><span class="row-sub">${t(KINDS[k].sub)}</span></span>${icon('next', 20)}</button>`)}</div>` });
  s.root.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (e.target.closest('[data-voice-add]')) { s.close(); return speak(kinds, preset); } if (b) { s.close(); one(b.dataset.tab, preset); } });
  return s;
}

function one(kind, preset, guessed) {
  const K = KINDS[kind];
  return form(kind, {
    preset: Object.keys(preset).length ? preset : undefined, again: true,
    links: [SPEAK.includes(kind) && canRecord() && { text: t('Say it instead'), icon: 'mic', act: () => speak(Object.keys(KINDS).filter(open), preset, kind) }, K.lines && { text: t('Add many at once'), icon: 'paste', act: () => many(kind, preset) }, guessed && { text: t('Add something else'), icon: 'plus', act: () => openAdd('all') }].filter(Boolean),
    fix: kind === 'guest' ? (d) => (d.how && d.how !== 'not yet' ? { ...d, invitedBy: d.invitedBy || S.user.name, invitedOn: d.invitedOn || fmt.today() } : d) : kind === 'note' ? (d) => (!d.title?.trim() && d.body?.trim() ? { ...d, title: d.body.trim().split('\n')[0].slice(0, 60) } : d) : null,
  });
}

// Speak first, then choose where it goes. The words become the title and the notes; the voice stays with it.
async function speak(kinds, preset, kind) {
  const names = { task: t('Family task'), todo: t('Just for me'), note: t('Note') }, can = SPEAK.filter((k) => kinds.includes(k)), first = kind || can[0];
  const take = await record({ title: t('Say it'), words: t('What you said'), button: t('Save'), more: can.length > 1 && ui.field({ type: 'choice', name: 'as', label: t('Keep it as'), value: first, options: can.map((k) => [k, names[k]]) }) });
  if (!take) return;
  const k = fields.value(take.form, 'as') || first, words = take.words, line = words.split('\n')[0], short = line.length > 70 ? `${line.slice(0, 67).replace(/\s+\S*$/, '')}...` : line, time = new Date();
  const title = short || t('Voice note, {date}, {time}', { date: fmt.date(fmt.today()).replace(/^\w+ /, ''), time: fmt.time(`${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`) });
  const made = await add(k, { ...preset, title, ...(words && words !== short ? { [k === 'note' ? 'body' : 'notes']: words } : {}) });
  if (!made) return;
  const kept = await saveVoice(made.id, take);
  toast(kept ? { task: t('Saved in the wedding list'), todo: t('Saved in your own list'), note: t('Saved in your notes') }[k]
    : { task: t('The words are saved in the wedding list, without the voice'), todo: t('The words are saved in your own list, without the voice'), note: t('The words are saved in your notes, without the voice') }[k], { undo: () => remove(made.id) });
  if (k !== 'todo') go(hrefOf(made));
}

function many(kind, preset) {
  const K = KINDS[kind], keys = kind === 'guest' ? ['side', 'invited'] : ['task', 'item', 'outfit'].includes(kind) ? ['side'] : [];
  const s = sheet({ title: t('Add many at once'), page: true, body: html`<form class="form-body" id="add-many" novalidate><div class="field"><label for="add-lines">${t('Write or paste your list')}</label><textarea id="add-lines" name="lines" rows="9" aria-describedby="add-help"></textarea><span class="hint" id="add-help">${t(K.lines)}</span></div>
      <div class="panel"><p class="small muted">${t('For example')}</p><p style="white-space:pre-line">${t(K.eg)}</p></div>${keys.length > 0 && html`<section class="form-group"><h3>${t('For all of them')}</h3>${fields.html(kind, keys, preset)}</section>`}</form>`,
    foot: html`<button class="btn" type="submit" form="add-many" disabled>${t('Save')}</button>` });
  const f = s.root.querySelector('form'), btn = s.root.querySelector('.sheet-foot .btn'), rows = () => parse(kind, f.elements.lines.value);
  fields.wire(f);
  f.addEventListener('input', () => { const n = rows().length; btn.disabled = !n; btn.textContent = n ? t('Save {n}', { n }) : t('Save'); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const shared = { ...preset, ...fields.read(f, kind, keys) }, all = rows().map((r) => ({ ...shared, ...r }));
    if (!all.length || btn.disabled) return;
    btn.disabled = true; const made = await add(kind, all); btn.disabled = false;
    if (!made) return;
    s.close(); toast(tn('{n} added', '{n} added', made.length), { undo: () => remove(made.map((x) => x.id)) });
  });
  f.elements.lines.focus();
}
