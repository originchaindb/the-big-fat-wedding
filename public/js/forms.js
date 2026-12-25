// Every form of the app, built from schema.js: groups under plain headings, a label above every box, the right control for each kind of answer.
// core.js hands these out; pages import them from there. Nothing here may use core.js while the file loads, because the two import each other.
import { KINDS, clean } from './schema.js';
import { colourHex, swatch } from './art.js';
import { ApiError, S, addPhoto, avatar, canEdit, canMoney, ceremonyMeaning, ceremonyName, confirmSheet, fmt, get, go, html, icon, inner, list, officiant, photoStrip, pickPhotos, remove, removeSoon, sheet, store, telHref, toast } from './core.js';
import { dateText, language, problem, t, tn, word } from './i18n.js';

// ---------- which fields, in which groups ----------
// The first groups are always open. In a new form, the groups after '+' wait behind one clear "More details" line.
const NOTES = [word('Notes'), 'notes'];
const GROUPS = {
  ceremony: [[word('The ceremony'), 'name', 'localName', 'stage', 'side'], [word('When and where'), 'date', 'time', 'venue'], '+', [word('What to know'), 'dress', 'setup'], [word('Food'), 'plate'], NOTES, [word('Finished'), 'done']],
  task: [[word('What needs doing'), 'title', 'notes'], [word('When'), 'due', 'ceremony'], [word('Who will do it'), 'assignee', 'who'], '+', [word('Sorting'), 'side', 'area'], [word('Finished'), 'done']],
  todo: [[word('What needs doing'), 'title', 'notes'], [word('When'), 'due', 'remind', 'ceremony'], '+', [word('Finished'), 'done']],
  slot: [[word('What happens'), 'title', 'time', 'ceremony', 'who']],
  dish: [[word('The dish'), 'name', 'course', 'diet', 'ceremony'], NOTES],
  guest: [[word('Who they are'), 'name', 'side', 'count'], [word('How to reach them'), 'phone', 'email'], [word('Invitation'), 'invited', 'how'], '+', [word('Who invited them'), 'invitedBy', 'invitedOn'], [word('Their reply'), 'status', 'coming', 'attending', 'jain', 'nonveg'], [word('Room and travel'), 'stay', 'room', 'travel'], [word('Group and notes'), 'group', 'notes']],
  item: [[word('What to buy'), 'name', 'category', 'forWhom', 'side'], [word('Shop and price'), 'shop', 'status', 'cost'], '+', [word('For which ceremony'), 'ceremony'], NOTES],
  outfit: [[word('The outfit'), 'name', 'forWhom', 'side', 'ceremony'], [word('Colour and size'), 'colour', 'size'], [word('Shop and price'), 'shop', 'shopPhone', 'status', 'cost'], '+', [word('Fitting'), 'fittingDate', 'fittingTime'], NOTES],
  note: [['', 'title', 'body', 'colour'], [word('Keep with'), 'ceremony', 'pinned']],
  jewel: [[word('The piece'), 'name', 'metal', 'weight', 'purity', 'side'], [word('Buying it'), 'jeweller', 'status', 'cost', 'rented'], '+', [word('Keeping it safe'), 'keeper', 'hallmark', 'ceremony'], NOTES],
  vendor: [[word('Who they are'), 'name', 'category', 'contact', 'phone'], [word('Booking'), 'status', 'ceremonies', 'arrive'], [word('Price'), 'cost', 'includes'], '+', [word('More ways to reach them'), 'whatsapp', 'email', 'address', 'map'], [word('Other work and side'), 'also', 'side'], NOTES],
  booking: [[word('Who they are'), 'name', 'role', 'phone'], [word('Booking'), 'status', 'ceremonies', 'date', 'time', 'cost'], '+', [word('About them'), 'place', 'languages'], NOTES],
  expense: [[word('The cost'), 'name', 'category', 'cost', 'side'], NOTES],
  payment: [[word('What it is for'), 'for', 'label', 'amount'], [word('When'), 'state', 'date'], [word('How it was paid'), 'how', 'paidBy', 'reference'], NOTES],
  card: [[word('The card'), 'title', 'type'], [word('The words'), 'heading', 'names', 'families', 'words', 'footer'], [word('Ceremonies'), 'ceremonies'], [word('Look'), 'design', 'colours', 'language']],
  gift: [[word('Who gave it'), 'from', 'guest', 'side'], [word('The gift'), 'how', 'what', 'amount', 'ceremony', 'receivedBy'], [word('Thanks and notes'), 'thanked', 'notes']],
  quote: [[word('Who and what'), 'vendor', 'job'], [word('Price'), 'amount', 'per', 'count', 'advance'], [word('What you get'), 'includes', 'extras'], [word('Our view'), 'rating', 'notes']],
  trip: [[word('Who is travelling'), 'name', 'guest', 'people'], [word('The journey'), 'way', 'mode', 'number', 'place', 'date', 'time'], [word('Pickup'), 'pickup', 'driver', 'driverPhone', 'vehicle', 'status'], NOTES],
  performance: [[word('The performance'), 'title', 'performers', 'song', 'minutes', 'ceremony'], [word('Practice'), 'practiceDate', 'practiceTime', 'practicePlace', 'ready'], NOTES],
  relative: [[word('Who they are'), 'name', 'side', 'relation', 'late'], [word('Their family'), 'parents', 'partner'], [word('Invitation'), 'guest', 'phone'], NOTES],
  contact: [[word('Who to call'), 'name', 'role', 'phone', 'notes']],
};
const HIDE = { vendor: ['ceremony'], payment: [] };   // replaced by a newer field
const LABEL = { vendor: { name: word('Business name'), cost: word('Total price') }, task: { title: word('Task'), who: word('Or someone who is not in the app') }, todo: { title: word('Task') }, guest: { count: word('How many people') }, note: { colour: word('Colour of the note') }, outfit: { name: word('What is it'), cost: word('Price'), shopPhone: word('Phone of the shop') }, item: { name: word('What is it'), cost: word('Price') }, jewel: { name: word('What is it'), cost: word('Price') }, gift: { from: word('Name or family'), what: word('What they gave'), how: word('Given as') }, expense: { name: word('What was it for'), category: word('Kind of cost') } };
const EXAMPLE = { url: word('Paste the link from Google Maps'), email: word('You can leave this empty') };
const PEOPLE = ['forWhom', 'who', 'paidBy', 'keeper', 'invitedBy', 'receivedBy'];
const PAIRS = [['date', 'time'], ['fittingDate', 'fittingTime'], ['practiceDate', 'practiceTime'], ['contact', 'phone'], ['weight', 'purity']];
const KEEP = { guest: ['side', 'how', 'invited', 'invitedBy', 'invitedOn'], task: ['due', 'ceremony', 'side', 'area'], todo: ['due'], outfit: ['forWhom', 'side', 'ceremony'], item: ['category', 'side', 'shop', 'forWhom'], jewel: ['metal', 'side', 'jeweller'], vendor: ['ceremonies'], note: ['colour'], payment: ['for', 'how', 'paidBy'], dish: ['ceremony', 'course', 'diet'], slot: ['ceremony'], gift: ['side', 'ceremony', 'how', 'receivedBy'], expense: ['category', 'side'], relative: ['side'], trip: ['way', 'mode', 'place', 'date'] };
const PHOTOS = ['task', 'outfit', 'note', 'item', 'jewel', 'gift', 'vendor', 'booking', 'expense', 'payment', 'ceremony'];
const GROUP_NAMES = { vendor: word('Vendors'), outfit: word('Clothes'), item: word('Shopping'), jewel: word('Jewellery'), expense: word('Other costs') };
const COLOURS = [word('Red'), word('Maroon'), word('Pink'), word('Orange'), word('Yellow'), word('Gold'), word('Green'), word('Teal'), word('Blue'), word('Purple'), word('Ivory'), word('Black')];

const F = (kind) => KINDS[kind].f;
const isMoney = (f) => f.t === 'num' && (f.money || /₹/.test(f.l || '')), num = (n) => Number(n) || 0, two = (n) => String(n).padStart(2, '0');
const plain = (v) => String(v ?? '').replace(/[₹,\s]/g, '');
const labelOf = (kind, k) => { const own = LABEL[kind]?.[k] || F(kind)[k].l?.replace(/ \(₹\)$/, ''); return own ? t(own) : k === 'assignee' ? t('Someone in the app') : fmt.label(k); };
const nameOf = (i) => (i?.kind === 'ceremony' && ceremonyName(i)) || i?.data.name || i?.data.title || i?.data.from || i?.data.label || '';
const others = (f, self) => [f.kind].flat().flatMap((k) => list(k)).filter((c) => c.id !== self);
const helpers = () => S.members.filter((m) => m.role !== 'viewer');
const isEmpty = (v) => v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length);
const allowed = (kind, k) => { const f = F(kind)[k]; return !!f && !HIDE[kind]?.includes(k) && (f.form !== false || (kind === 'task' && k === 'assignee' && canEdit() && helpers().length > 1)) && !(f.money && !canMoney()); };
const shown = (kind, keys) => keys.filter((k) => allowed(kind, k) && !(F(kind)[k].t === 'ref' && !others(F(kind)[k]).length));
const groupsOf = (kind, keys) => {   // [{title, keys, more}]. A field the groups do not know yet goes to the end, never lost
  const all = GROUPS[kind] || [['', ...Object.keys(F(kind))]], out = []; let more = false;
  for (const g of all) { if (g === '+') { more = true; continue; } out.push({ title: t(g[0]), keys: g.slice(1).filter((k) => keys.includes(k)), more }); }
  const left = keys.filter((k) => !out.some((g) => g.keys.includes(k)));
  if (left.length) out.push({ title: out.length ? t('Other details') : '', keys: left, more });
  return out.filter((g) => g.keys.length);
};

// ---------- one field ----------
const commas = (v) => { const p = plain(v); return /^\d+$/.test(p) ? Number(p).toLocaleString('en-IN') : p; };
export function inWords(v) {
  let n = Math.round(Number(plain(v))); const out = [];
  if (!plain(v) || !(n >= 1000) || n > 1e13) return '';
  for (const [size, say] of [[1e7, word('{n} crore')], [1e5, word('{n} lakh')], [1e3, word('{n} thousand')]]) if (n >= size) { out.push(t(say, { n: Math.floor(n / size) })); n %= size; }
  if (n) out.push(n);
  return t('{words} rupees', { words: out.join(' ') });
}
const LONG = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
export function dayWords(d) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''), n = fmt.daysTo(d); if (!m || Number(m[1]) < 1900) return '';
  const date = dateText(new Date(+m[1], m[2] - 1, +m[3]), LONG);
  return n === 0 ? t('{date}, today', { date }) : n === 1 ? t('{date}, tomorrow', { date }) : d === S.wedding?.date ? t('{date}, the wedding day', { date }) : n > 1 && n < 100 ? t('{date}, in {n} days', { date, n }) : date;
}
const canSpeak = () => !window.Capacitor?.isNativePlatform?.() && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
const canContacts = () => 'contacts' in navigator && 'select' in navigator.contacts;
const nice = (phone) => { const p = String(phone || '').trim(), d = p.replace(/\D/g, ''), ten = p.startsWith('+') && !p.startsWith('+91') ? '' : d.length === 10 ? d : d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d[0] === '0' ? d.slice(1) : ''; return ten ? `${ten.slice(0, 5)} ${ten.slice(5)}` : p; };

// spec: {type, name, label, value, options, hint, optional, max, min, placeholder, people, colours, days, required, open}
// type: text long phone email url money number count date time choice pick many tone who yes. options: ['a', 'b'] or [[value, label, small?]]
export function control(spec) {
  const { type = 'text', name: k, label, value: v, hint, optional, max } = spec, id = `f-${k}`, opts = (spec.options || []).map((o) => (Array.isArray(o) ? o : [o, fmt.label(String(o))]));   // [value, name, a small word, more to find it by]
  const err = html`<span class="err" id="${id}-e"></span>`, told = html`id="${id}" name="${k}" aria-describedby="${id}-h ${id}-e"`, may = optional && html` <small>${t('Optional')}</small>`, help = html`<span class="hint" id="${id}-h">${hint}</span>`;
  const top = (extra) => html`<div class="label-row"><label for="${id}">${label}${may}</label>${extra}</div>`, wrap = (body, extra) => html`<div class="field">${top(extra)}${body}${help}${err}</div>`;
  const set = (body, extra, cls = '') => html`<fieldset class="field ${cls}"><legend>${label}${may}</legend>${extra}${body}${help}${err}</fieldset>`;
  if (type === 'yes') return html`<div class="field yes"><label class="check"><span>${label}${hint && html`<small>${hint}</small>`}</span><input class="switch" type="checkbox" role="switch" id="${id}" name="${k}" ${v ? 'checked' : ''}></label>${err}</div>`;
  if (type === 'choice') return set(html`<div class="seg">${opts.map(([o, l]) => html`<label><input type="radio" name="${k}" value="${o}" ${o === v ? 'checked' : ''}><span>${l}</span></label>`)}</div>`);
  if (type === 'tone') return set(html`<div class="tones">${opts.map(([o, l]) => html`<label class="tone n-${o}"><input type="radio" name="${k}" value="${o}" ${o === v ? 'checked' : ''} aria-label="${l}"><span>${icon('check', 20)}</span></label>`)}</div>`);
  if (type === 'who') return set(html`<div class="faces">${[{ id: '', name: t('No one yet') }, ...helpers()].map((m) => html`<label data-who="${m.id}"><input type="radio" name="${k}" value="${m.id}" ${(v || '') === m.id ? 'checked' : ''}>${avatar(m.id ? m : null, 52)}<span>${m.id === S.user?.id ? t('You') : m.id ? m.name.split(' ')[0] : m.name}</span></label>`)}</div>`);
  if (type === 'many') {
    const long = opts.length > 12, box = ([o, l, s, more]) => html`<label><input type="checkbox" name="${k}" value="${o}" data-more="${more || ''}" ${v?.includes(o) ? 'checked' : ''}><span>${l}${s && html` <small>${s}</small>`}</span></label>`;
    return set(html`<div class="seg many ${long && 'few'}" data-many-of="${label}">${opts.map(box)}</div>${long && html`<button class="btn soft small" type="button" data-choose-many>${icon('plus', 20)}${t('Choose from the list')}</button>`}`, !long && opts.length > 2 && html`<button class="legend-act" type="button" data-all>${t('Choose all')}</button>`);
  }
  if (type === 'pick') {
    const groups = spec.groups || [['', opts]], blank = spec.blank ?? t('Choose'), now = groups.flatMap((g) => g[1]).find((o) => o[0] === v), item = ([o, l, s, more]) => html`<option value="${o}" ${o === v ? 'selected' : ''} data-small="${[more, s].filter(Boolean).join(', ')}">${l}</option>`;
    return html`<div class="field"><div class="label-row"><label for="${id}-b">${label}${may}</label></div><div class="picker"><select ${told} tabindex="-1" aria-hidden="true">${(optional || !now) && html`<option value="">${blank}</option>`}${groups.map(([g, os]) => g ? html`<optgroup label="${g}">${os.map(item)}</optgroup>` : os.map(item))}</select><button class="box" type="button" id="${id}-b" data-pick-one="${label}" aria-haspopup="dialog" aria-describedby="${id}-h ${id}-e"><span ${!now && html`class="none"`}>${now ? now[1] : blank}</span>${icon('down', 20)}</button></div>${help}${err}</div>`;
  }
  if (type === 'long') return wrap(html`<textarea ${told} rows="${spec.rows || 3}" maxlength="${max || 2000}" autocapitalize="sentences" placeholder="${spec.placeholder || ''}">${v}</textarea>`, canSpeak() && html`<button class="legend-act" type="button" data-speak>${icon('mic', 18)}<span>${t('Speak')}</span></button>`);
  if (type === 'count') return wrap(html`<div class="stepper"><button class="icon-btn soft" type="button" data-add="-1" aria-label="${t('One less')}">${icon('minus')}</button><input ${told} type="text" inputmode="numeric" autocomplete="off" data-min="${spec.min ?? 0}" data-max="${max || 200}" value="${v}"><button class="icon-btn soft" type="button" data-add="1" aria-label="${t('One more')}">${icon('plus')}</button></div>`);
  if (type === 'money') return html`<div class="field">${top()}<div class="box in"><span class="pre" aria-hidden="true">₹</span><input ${told} type="text" inputmode="numeric" autocomplete="off" data-money value="${commas(v)}"></div><span class="hint" id="${id}-h" data-words>${inWords(v) || hint}</span>${err}</div>`;
  if (type === 'phone') return wrap(html`<div class="box in tel"><span class="pre" ${/^\s*\+/.test(v || '') && 'hidden'}>+91</span><input ${told} type="tel" inputmode="tel" autocomplete="${spec.autocomplete || 'off'}" maxlength="20" data-phone value="${nice(v)}">${canContacts() && html`<button class="icon-btn" type="button" data-contacts aria-label="${t('Choose from your contacts')}">${icon('user', 20)}</button>`}</div>`);
  if (type === 'date') return html`<div class="field">${top()}<div class="box in" data-open><input ${told} type="date" value="${v}" ${spec.min && html`min="${spec.min}"`} ${spec.maxDate && html`max="${spec.maxDate}"`}>${icon('calendar', 20)}</div>${spec.days && html`<div class="quick">${[[t('Today'), 0], [t('Tomorrow'), 1], [t('In a week'), 7]].map(([l, n]) => html`<button type="button" data-day="${n}">${l}</button>`)}</div>`}<span class="hint" id="${id}-h" data-dayname>${dayWords(v) || hint}</span>${err}</div>`;
  if (type === 'time') return wrap(html`<div class="box in" data-open><input ${told} type="time" value="${v}">${icon('clock', 20)}</div>`);
  if (type === 'number') return wrap(html`<input ${told} type="text" inputmode="decimal" autocomplete="off" value="${v}">`);
  const more = type === 'email' ? html`type="email" inputmode="email" autocapitalize="off" spellcheck="false"` : type === 'url' ? html`type="url" inputmode="url" autocapitalize="off" spellcheck="false"` : html`type="text" autocapitalize="sentences"`;
  const people = spec.people && helpers().length > 0 && html`<div class="quick" data-people>${helpers().slice(0, 8).map((m) => html`<button type="button" data-fill="${m.name}">${avatar(m, 28)}${m.name.split(' ')[0]}</button>`)}</div>`;
  const colours = spec.colours && html`<div class="quick cloths">${COLOURS.map((c) => html`<button type="button" data-fill="${c}" aria-label="${t(c)}" title="${t(c)}">${html.raw(swatch(c))}</button>`)}</div>`;
  return wrap(html`<input ${told} ${more} autocomplete="${spec.autocomplete || 'off'}" ${max && html`maxlength="${max}"`} placeholder="${spec.placeholder || ''}" value="${v}" ${spec.required && 'required'}>${people}${colours}`);
}

function schemaField(kind, k, v, self) {
  const f = F(kind)[k], base = { name: k, label: labelOf(kind, k), value: v, max: f.max, required: f.req };
  const optional = !f.req && !('d' in f), dated = (c) => [c.id, nameOf(c) || t('Without a name'), c.data.date ? (language() === 'en' ? fmt.date(c.data.date).replace(/^\w+ /, '') : dateText(new Date(`${c.data.date}T12:00`), { day: 'numeric', month: 'short' })) : '', c.kind === 'ceremony' ? ceremonyMeaning(c) : ''];
  if (k === 'assignee') return control({ ...base, type: 'who' });
  if (f.t === 'bool') return control({ ...base, type: 'yes' });
  if (f.t === 'refs') {
    const all = others(f, self);
    return all.length ? control({ ...base, type: 'many', options: all.map(dated) }) : html`<div class="field"><span class="label">${base.label}</span><p class="hint">${f.kind === 'ceremony' ? t('Add a ceremony first. Then you can choose it here.') : t('Add more people first. Then you can choose them here.')}</p></div>`;
  }
  if (f.t === 'many') return control({ ...base, type: 'many', optional, options: f.o });
  if (f.t === 'enum') return control({ ...base, type: kind === 'note' && k === 'colour' ? 'tone' : f.o.length <= 4 && f.o.map(fmt.label).join('').length <= 38 ? 'choice' : 'pick', options: f.o });
  if (f.t === 'ref') {
    const groups = Array.isArray(f.kind) ? f.kind.filter((x) => list(x).length).map((x) => [x === 'booking' ? t(officiant()) : t(GROUP_NAMES[x]) || fmt.label(x), list(x).map(dated)]) : null;
    return control({ ...base, type: 'pick', optional, groups: groups || [['', others(f, self).map(dated)]], blank: f.kind === 'ceremony' ? t('Not for one ceremony') : t('Choose') });
  }
  if (f.t === 'text') return control({ ...base, type: 'long', optional });
  if (f.t === 'date') return control({ ...base, type: 'date', optional, days: k === 'due' });
  if (f.t === 'time') return control({ ...base, type: 'time', optional });
  if (f.t === 'num') return control({ ...base, type: isMoney(f) ? 'money' : f.max && f.max <= 200 ? 'count' : 'number', optional: optional && !(f.max && f.max <= 200), min: f.min });
  const what = /phone|whatsapp/i.test(k) || /phone|whatsapp/i.test(f.l) ? 'phone' : k === 'email' ? 'email' : k === 'map' ? 'url' : 'text';
  return control({ ...base, type: what, optional, people: PEOPLE.includes(k) && !(kind === 'task' && helpers().length > 1 && canEdit()), colours: k === 'colour', placeholder: what === 'url' ? t(EXAMPLE.url) : '' });
}
function fieldsHtml(kind, keys, vals, self) {
  const out = [], left = [...keys];
  while (left.length) {
    const k = left.shift(), pair = PAIRS.find((p) => p[0] === k && left[0] === p[1]);
    out.push(pair ? html`<div class="two">${schemaField(kind, k, vals[k], self)}${schemaField(kind, left.shift(), vals[pair[1]], self)}</div>` : schemaField(kind, k, vals[k], self));
  }
  return out;
}

// ---------- reading and checking ----------
const readOne = (el, k, t) => {
  const all = [...el.querySelectorAll(`[name="${CSS.escape(k)}"]`)], a = all[0];
  if (!a) return undefined;
  if (a.type === 'checkbox') return t === 'bool' || a.getAttribute('role') === 'switch' ? a.checked : all.filter((x) => x.checked).map((x) => x.value);
  if (a.type === 'radio') return all.find((x) => x.checked)?.value || null;
  return a.dataset.money !== undefined || t === 'num' || a.dataset.max ? plain(a.value) : a.value;
};
const read = (el, kind, keys) => Object.fromEntries(keys.map((k) => [k, readOne(el, k, F(kind)[k].t)]).filter(([, v]) => v !== undefined));
// The rules of schema.js, and a kind word about phones, emails and links that cannot work.
function check(kind, data, partial) {
  const { errors } = clean(kind, data, partial);
  for (const [k, v] of Object.entries(data)) {
    if (errors[k] || typeof v !== 'string' || !v.trim() || !F(kind)[k]) continue;
    const d = v.replace(/\D/g, ''), isPhone = /phone|whatsapp/i.test(k) || /phone|whatsapp/i.test(F(kind)[k].l || '');
    if (isPhone && F(kind)[k].t === 'str' && (d.length < 8 || d.length > 15 || /[a-z]/i.test(v))) errors[k] = t('Please check this number. A mobile number in India has 10 digits.');
    if (k === 'email' && !/^\S+@\S+\.\S{2,}$/.test(v.trim())) errors[k] = t('Please check this email. It should look like name@example.com');
    if (k === 'map' && !/^https?:\/\/\S+\.\S+/i.test(v.trim())) errors[k] = t('Please paste the whole link. It starts with https://');
  }
  for (const [k, m] of Object.entries(errors)) errors[k] = m === 'Enter a valid number' ? t('Please use numbers only, like 25000') : / is needed$/.test(m) ? m : problem(m);
  return errors;
}

// ---------- making the fields work ----------
function choose(title, rows, many) {   // a searchable list. → the values picked, or null when closed
  return new Promise((done) => {
    let out = null;
    const line = ([o, l, s, on, g], i, all) => html`${g && g !== all[i - 1]?.[4] && html`<h3 class="pick-group">${g}</h3>`}<button class="row" type="button" role="${many ? 'checkbox' : 'radio'}" aria-checked="${!!on}" data-v="${o}" data-find="${`${l} ${s || ''} ${g || ''}`.toLowerCase()}"><span class="row-main"><span class="row-title">${l}</span>${s && html`<span class="row-sub">${s}</span>`}</span><span class="tick ${on && 'on'}">${icon('check', 16)}</span></button>`;
    const s = sheet({ title, body: html`${rows.length > 7 && html`<label class="label" for="pick-find" style="margin-bottom:-4px">${t('Search this list')}</label><div class="search">${icon('search', 20)}<input type="search" id="pick-find" autocomplete="off"></div>`}<div class="list picks" role="${many ? 'group' : 'radiogroup'}" aria-label="${title}">${rows.map(line)}</div><p class="muted" data-none hidden>${t('Nothing here with that name.')}</p>`, foot: many && html`<button class="btn" type="button" data-ok>${t('Done')}</button>` });
    s.root.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); let n = 0; for (const b of s.root.querySelectorAll('[data-find]')) { b.hidden = !b.dataset.find.includes(q); n += !b.hidden; } for (const h of s.root.querySelectorAll('.pick-group')) h.hidden = !!q; s.root.querySelector('[data-none]').hidden = n > 0; });
    s.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (e.target.closest('[data-ok]')) { out = [...s.root.querySelectorAll('[aria-checked=true]')].map((x) => x.dataset.v); return s.close(); }
      if (!b) return;
      if (!many) { out = b.dataset.v; return s.close(); }
      const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(on)); b.querySelector('.tick').classList.toggle('on', on);
    });
    s.root.addEventListener('close', () => done(out));
    s.root.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'center' });
  });
}
const fire = (el, type = 'input') => el.dispatchEvent(new Event(type, { bubbles: true }));
let hearing = null;
function speak(btn) {   // the phone's own speech service writes into the box; the person checks it before saving
  const box = btn.closest('.field').querySelector('textarea'), hint = btn.closest('.field').querySelector('.hint'), say = btn.querySelector('span');
  if (hearing) return hearing.stop();
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition, r = new Speech(), before = box.value.trim(), was = hint.textContent;
  r.lang = language() !== 'en' ? `${language()}-IN` : navigator.languages?.find((l) => /-IN$/.test(l)) || 'en-IN'; r.interimResults = true; r.continuous = true;
  hearing = r; say.textContent = t('Stop'); btn.classList.add('live'); hint.textContent = t('Listening. This phone’s own speech service writes your words.');
  r.onresult = (e) => { box.value = [before, [...e.results].map((x) => x[0].transcript.trim()).join(' ')].filter(Boolean).join(' '); fire(box); };
  r.onerror = (e) => { hint.dataset.failed = '1'; hint.textContent = e.error === 'not-allowed' ? t('Please allow the microphone in your phone’s settings, or type here.') : t('We could not hear that. Please try again, or type here.'); };
  r.onend = () => { hearing = null; say.textContent = t('Speak'); btn.classList.remove('live'); if (!hint.dataset.failed) hint.textContent = was; delete hint.dataset.failed; };
  r.start();
}
function wire(el) {
  el.addEventListener('input', (e) => {
    const t = e.target, field = t.closest('.field'); if (!field) return;
    if (t.dataset.money !== undefined) {   // commas as you type, with the cursor kept after the same digit
      const at = t.value.slice(0, t.selectionStart ?? t.value.length).replace(/[^\d.]/g, '').length, next = commas(t.value.replace(/[^\d.,₹\s]/g, ''));
      if (next !== t.value) { t.value = next; let i = 0, seen = 0; while (i < next.length && seen < at) { if (/[\d.]/.test(next[i])) seen++; i++; } if (document.activeElement === t) t.setSelectionRange(i, i); }
      const w = field.querySelector('[data-words]'); if (w) w.textContent = inWords(t.value);
    }
    if (t.dataset.phone !== undefined) { const pre = field.querySelector('.pre'); if (pre) pre.hidden = /^\s*\+/.test(t.value); }
    if (t.type === 'date') { const w = field.querySelector('[data-dayname]'); if (w) w.textContent = dayWords(t.value); }
    if (t.getAttribute('aria-invalid')) { t.removeAttribute('aria-invalid'); const x = field.querySelector('.err'); if (x) x.textContent = ''; }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.phone !== undefined) t.value = nice(t.value);
    if (t.localName === 'select' && t.closest('.picker')) { const o = t.selectedOptions[0], s = t.parentElement.querySelector('.box>span'); s.textContent = o?.textContent || ''; s.classList.toggle('none', !t.value); t.parentElement.querySelector('.box').removeAttribute('aria-invalid'); const x = t.closest('.field').querySelector('.err'); if (x) x.textContent = ''; }
  });
  el.addEventListener('click', async (e) => {
    const at = (q) => e.target.closest(q), step = at('[data-add]'), day = at('[data-day]'), fill = at('[data-fill]'), one = at('[data-pick-one]'), many = at('[data-choose-many]'), all = at('[data-all]'), open = at('[data-open]');
    if (fill && fill.type === 'button') { const i = fill.closest('.field').querySelector('input'); i.value = fill.dataset.fill; fire(i); }
    if (all) { const boxes = [...all.closest('fieldset').querySelectorAll('input')], on = boxes.some((b) => !b.checked); boxes.forEach((b) => { b.checked = on; }); all.textContent = on ? t('Clear all') : t('Choose all'); fire(boxes[0]); }
    if (step) { const i = step.parentElement.querySelector('input'); i.value = Math.min(+i.dataset.max, Math.max(+i.dataset.min, num(plain(i.value)) + +step.dataset.add)); fire(i); }
    if (day && day.type === 'button') { const t = new Date(), i = day.closest('.field').querySelector('input'); t.setDate(t.getDate() + +day.dataset.day); i.value = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`; fire(i); }
    if (open && !at('input')) { const i = open.querySelector('input'); try { i.showPicker(); } catch { i.focus(); } }
    if (at('[data-speak]')) speak(at('[data-speak]'));
    if (at('[data-contacts]')) try {
      const [c] = await navigator.contacts.select(['name', 'tel']), i = at('[data-contacts]').parentElement.querySelector('input'), n = el.querySelector('[name="contact"]') || el.querySelector('[name="name"]');
      if (c?.tel?.[0]) { i.value = nice(c.tel[0]); fire(i); } if (c?.name?.[0] && n && !n.value) { n.value = c.name[0]; fire(n); }
    } catch { /* closed without choosing */ }
    if (one) {
      const select = one.parentElement.querySelector('select'), got = await choose(one.dataset.pickOne, [...select.options].map((o) => [o.value, o.textContent, o.dataset.small, o.selected, o.parentElement.label]));
      if (got !== null) { select.value = got; fire(select); fire(select, 'change'); }
      one.focus();
    }
    if (many) {
      const box = many.parentElement.querySelector('.seg'), inputs = [...box.querySelectorAll('input')], got = await choose(box.dataset.manyOf, inputs.map((i) => [i.value, i.nextElementSibling.firstChild.textContent, [i.dataset.more, i.nextElementSibling.querySelector('small')?.textContent].filter(Boolean).join(', '), i.checked]), true);
      if (got) { inputs.forEach((i) => { i.checked = got.includes(i.value); }); fire(inputs[0]); }
      many.focus();
    }
  });
}
const start = (kind, given) => ({ ...Object.fromEntries(Object.entries(F(kind)).filter(([, f]) => 'd' in f).map(([k, f]) => [k, f.d])), ...(F(kind).side && S.side !== 'all' ? { side: S.side } : {}), ...(given || {}) });
// For a page or sheet that builds its own form. html(kind, keys, values), read(root, kind, keys), check(kind, data) → errors, wire(root), value(root, name)
export const fields = { html: (kind, keys, given) => fieldsHtml(kind, shown(kind, keys), start(kind, given)), read: (root, kind, keys) => read(root, kind, shown(kind, keys)), check: (kind, data) => check(kind, data), wire, value: (root, name) => readOne(root, name) };
// Shows server or form errors beside their fields. Returns true if at least one was placed.
export function showErrors(form, errors = {}) {
  let first;
  for (const e of form.querySelectorAll('.err')) e.textContent = '';
  for (const e of form.querySelectorAll('[aria-invalid]')) e.removeAttribute('aria-invalid');
  for (const [k, msg] of Object.entries(errors)) {
    let el = form.querySelector(`[name="${CSS.escape(k)}"]`);
    if (!el) continue;
    const wrap = el.closest('.field') || el.parentElement;
    let e = wrap.querySelector('.err');
    if (!e) { e = document.createElement('span'); e.className = 'err'; e.id = `e-${k}`; wrap.append(e); el.setAttribute('aria-describedby', e.id); }
    if (el.closest('.picker')) el = el.parentElement.querySelector('.box');
    e.textContent = / is needed$/.test(msg) ? (el.classList.contains('box') ? t('Please choose one') : t('Please fill this in')) : msg; el.setAttribute('aria-invalid', 'true');
    const d = el.closest('details'); if (d) d.open = true;
    first ||= el;
  }
  first?.focus(); first?.scrollIntoView({ block: 'center' });
  return !!first;
}

// ---------- every filled field of an item, for its own page ----------
export function details(item, { skip = [] } = {}) {
  const kind = item.kind, d = item.data;
  const value = (k) => {
    const f = F(kind)[k], v = d[k];
    if (isEmpty(v) && !(f.t === 'num' && v === 0)) return null;
    if (k === 'assignee') { const m = S.members.find((x) => x.id === v); return m && html`<span class="flex" style="gap:8px">${avatar(m, 28)}${m.name}</span>`; }
    if (f.t === 'bool') return t('Yes');
    if (f.t === 'ref') { const o = get(v); return o && nameOf(o); }
    if (f.t === 'refs') return v.map((x) => nameOf(get(x))).filter(Boolean).join(', ') || null;
    if (f.t === 'many') return v.map((x) => fmt.label(x)).join(', ');
    if (f.t === 'date') return dayWords(v); if (f.t === 'time') return fmt.time(v);
    if (isMoney(f)) return fmt.inr(v);
    if (/phone|whatsapp/i.test(k)) return html`<a href="${telHref(v)}">${nice(v)}</a>`;
    if (k === 'email') return html`<a href="mailto:${encodeURIComponent(v).replace(/%40/g, '@')}">${v}</a>`;
    if (k === 'map') return /^https?:\/\//i.test(v) ? html`<a href="${v}" target="_blank" rel="noopener noreferrer">${t('Open the map')}</a>` : v;
    if (f.t === 'text') return html`<span style="white-space:pre-line">${v}</span>`;
    return f.t === 'enum' ? fmt.label(v) : String(v);
  };
  const keys = Object.keys(F(kind)).filter((k) => !skip.includes(k) && allowed(kind, k));
  return groupsOf(kind, keys).map((g) => ({ title: g.title, rows: g.keys.map((k) => [labelOf(kind, k), value(k)]).filter(([, v]) => v !== null && v !== undefined && v !== '') })).filter((g) => g.rows.length)
    .map((g) => html`<section class="facts">${g.title && html`<h3>${g.title}</h3>`}<dl>${g.rows.map(([l, v]) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`)}</dl></section>`);
}

// ---------- a half-filled form is kept until it is saved ----------
const draftKey = (kind, item, preset) => `draft:${S.wid}:${item?.id || `${kind}${preset && Object.keys(preset).length ? JSON.stringify(preset).slice(0, 200) : ''}`}`;
const getDraft = (key) => { try { const d = JSON.parse(store.get(key)); return d && Date.now() - d.at < 14 * 864e5 ? d : null; } catch { return null; } };
export function dropDrafts(wid) { try { for (const k of Object.keys(localStorage)) if (k.startsWith('draft:') && (!wid || k.includes(wid))) localStorage.removeItem(k); } catch { /* private mode */ } }

// A family that said yes and is then asked to one more ceremony counts there too, until they say something else. One taken off is not counted any more.
export function withReply(kind, was, data) {
  if (kind !== 'guest' || !data.invited || data.attending || was?.status !== 'coming' || !was.attending?.length) return data;
  const news = data.invited.filter((id) => !was.invited?.includes(id));
  return { ...data, attending: [...new Set([...was.attending.filter((id) => data.invited.includes(id) || !was.invited?.includes(id)), ...news])] };
}
// The form for one kind. Opens a full page; a very short one opens as a sheet.
// again: "Save and add another". links: [{text, icon, act}] quiet buttons at the top. fix(data): last changes before saving a new one
export function form(kind, { item, preset, fields: only, title, onSaved, again = !onSaved, links = [], fix, page } = {}) {
  const one = kind === 'booking' ? (language() === 'en' ? officiant().toLowerCase() : t(officiant())) : t({ jewel: word('jewellery'), item: word('thing to buy') }[kind] || KINDS[kind].one), old = item ? (get(item.id) || item).data || item : null, fresh = !old, self = item?.id;
  const keys = shown(kind, only || [...new Set([...(GROUPS[kind] || []).flatMap((g) => (g === '+' ? [] : g.slice(1))), ...Object.keys(F(kind))])]).filter((k) => !(fresh && ['done', 'doneAt'].includes(k)));
  const groups = only ? [{ title: '', keys, more: false }] : groupsOf(kind, keys), full = page ?? keys.length > 4;
  const key = draftKey(kind, item, preset), blank = () => ({ ...start(kind, preset), ...Object.fromEntries(Object.entries(F(kind)).filter(([k, f]) => f.t === 'enum' && f.d === 'Other' && !preset?.[k]).map(([k]) => [k, null])) });   // "Other" is never chosen for them
  let begin = old || blank();
  // A new thing keeps the whole form. An edit keeps only the boxes that were changed, with what stood there before, so it never puts back old values of other people's work.
  const draft = getDraft(key), kept = draft && (fresh || draft.was) ? draft.data : null, withPhotos = PHOTOS.includes(kind) && S.photos && !only;
  if (kept && fresh) begin = { ...begin, ...kept };
  let ids = [inner.uuid()];   // the same for every try, so nothing is saved twice
  let files = [], urls = [], count = 0;
  const strip = () => fresh ? html`<div class="photos">${urls.map((u, i) => html`<button class="photo" type="button" data-unpick="${i}" aria-label="${t('Take photo {n} away', { n: i + 1 })}"><img src="${u}" alt=""></button>`)}<button class="photo add" type="button" data-pickphoto>${icon('camera')}<span>${t('Add photo')}</span></button></div>` : photoStrip(item.id, { add: true });
  const group = (g) => html`<section class="form-group">${g.title && !(g.keys.length === 1 && labelOf(kind, g.keys[0]) === g.title) && html`<h3>${g.title}</h3>`}${fieldsHtml(kind, g.keys, begin, self)}</section>`;
  const body = () => {
    const front = groups.filter((g) => !fresh || !g.more), rest = groups.filter((g) => fresh && g.more);
    return html`${links.length > 0 && html`<div class="top-links">${links.map((l, i) => html`<button class="head-act" type="button" data-link="${i}">${l.icon && icon(l.icon, 20)}${l.text}</button>`)}</div>`}<p class="notice bad" role="alert" data-bad hidden></p>${front.map(group)}
      ${withPhotos && html`<section class="form-group" data-photos><h3>${t('Photos')}</h3><div data-strip>${strip()}</div></section>`}
      ${rest.length > 0 && html`<details class="more" ${kept && rest.some((g) => g.keys.some((k) => !isEmpty(kept[k]) && kept[k] !== F(kind)[k].d)) && 'open'}><summary><span>${t('More details')}<small>${rest.map((g) => g.title).join(', ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</small></span></summary>${rest.map(group)}</details>`}
      ${!fresh && html`<button class="btn danger small" type="button" data-del>${icon('trash', 20)}${t('Delete this {what}', { what: one })}</button>`}`;
  };
  const label = title || (fresh ? t('New {what}', { what: one }) : t('Edit {what}', { what: one })), pair = fresh && again, saveText = full && !pair ? t('Save {what}', { what: one }) : t('Save');
  const s = inner.open(label, html`<form class="sheet-form" novalidate><div class="sheet-body">${kept && html`<p class="notice draft"><span>${t('We kept what you typed last time.')}</span><button class="btn link small" type="button" data-fresh>${t('Start again')}</button></p>`} <p class="notice" role="status" data-theirs hidden></p><div class="form-body" data-form>${body()}</div></div>
    <div class="sheet-foot ${pair && 'pair'}">${pair && html`<button class="btn ghost" type="submit" name="then" value="again">${t('Save and add another')}</button>`}<button class="btn" type="submit" name="then" value="save">${saveText}</button></div></form>`, async () => { if (busy) return false; keep(); if (changed()) toast(fresh ? t('We kept what you typed. Open the form again to finish it.') : t('Not saved yet. We kept what you typed for later.')); return true; }, { page: full });
  const root = s.root, el = root.querySelector('form'), box = el.querySelector('[data-form]'), btn = el.querySelector('[value=save]');
  let busy = false, saved = false, timer;
  const now = () => read(el, kind, keys), snap = () => JSON.stringify(now());
  const opened = now(), touched = (data) => Object.fromEntries(Object.entries(data).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(opened[k] ?? null)));   // the boxes this person changed
  if (kept && !fresh) {
    begin = { ...begin, ...kept }; box.innerHTML = body();
    const theirs = Object.keys(kept).filter((k) => keys.includes(k) && JSON.stringify(draft.was[k] ?? null) !== JSON.stringify(opened[k] ?? null)), say = el.querySelector('[data-theirs]');
    if (theirs.length) { say.hidden = false; say.textContent = t('Someone else has changed this since you typed: {list}. Please check it before you save.', { list: theirs.map((k) => labelOf(kind, k)).join(', ') }); }
  }
  let first = snap(); if (kept) first = '';
  const changed = () => !saved && snap() !== first;
  const keep = () => {
    clearTimeout(timer); if (!changed()) return;
    if (fresh) return store.set(key, JSON.stringify({ at: Date.now(), data: now() }));
    const data = touched(now()); store.set(key, Object.keys(data).length ? JSON.stringify({ at: Date.now(), data, was: Object.fromEntries(Object.keys(data).map((k) => [k, opened[k] ?? null])) }) : null);
  };
  const forget = () => { clearTimeout(timer); store.set(key, null); };
  const settle = (on, text) => { busy = on; for (const b of el.querySelectorAll('.sheet-foot button')) b.disabled = on; btn.textContent = on ? text : saveText; };
  const noPhotos = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; files = []; };
  const failed = (e) => {
    const bad = box.querySelector('[data-bad]'); if (!(e instanceof ApiError)) console.error(e);
    const placed = showErrors(el, e.fields); bad.hidden = placed;
    if (!placed) { bad.textContent = e instanceof ApiError ? e.message : t('Something went wrong. Please try again.'); bad.scrollIntoView({ block: 'nearest' }); }
  };
  wire(el);
  el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(keep, 500); });
  el.addEventListener('click', async (e) => {
    const at = (q) => e.target.closest(q), un = at('[data-unpick]');
    if (at('[data-link]')) { s.close(); return links[at('[data-link]').dataset.link].act(now()); }
    if (at('[data-fresh]')) { forget(); begin = old || blank(); box.innerHTML = body(); at('.notice').remove(); el.querySelector('[data-theirs]').hidden = true; first = snap(); }
    if (at('[data-pickphoto]')) { const more = (await pickPhotos()).slice(0, 12 - files.length); files.push(...more); urls.push(...more.map((f) => URL.createObjectURL(f))); const x = box.querySelector('[data-strip]'); if (x) x.innerHTML = strip(); }
    if (un) { const i = +un.dataset.unpick; URL.revokeObjectURL(urls[i]); urls.splice(i, 1); files.splice(i, 1); box.querySelector('[data-strip]').innerHTML = strip(); }
    if (at('[data-act="app-photo-add"]')) { e.stopPropagation(); await addPhoto(item.id); const x = box.querySelector('[data-strip]'); if (x) x.innerHTML = strip(); }
  });
  root.addEventListener('close', () => { noPhotos(); hearing?.stop(); });
  el.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const more = e.submitter?.value === 'again'; let data = now();
    if (fresh && fix) data = fix(data) || data;
    const errors = check(kind, data, !fresh);
    if (Object.keys(errors).length) return failed(new ApiError(t('Please check the details.'), 400, errors));
    showErrors(el, {}); box.querySelector('[data-bad]').hidden = true;
    // An edit sends only what changed, so two people can edit different parts at once.
    if (!fresh) data = withReply(kind, get(item.id)?.data, inner.tidy(kind, touched(data), true));
    settle(true, t('Saving'));
    try {
      let made = item && get(item.id);
      if (fresh) [made] = await inner.create(kind, [{ ...start(kind, preset), ...Object.fromEntries(Object.entries(data).filter(([k, v]) => !(v === null || v === '') || !('d' in F(kind)[k]))) }], ids);
      else if (!made) throw new ApiError(t('Someone else deleted this.'), 404);
      else if (Object.keys(data).length) { await inner.change([{ id: item.id, data }]); made = get(item.id); }
      forget(); saved = true; ids = [inner.uuid()];
      if (files.length && made) { const send = files; files = []; addPhoto(made.id, send); }
      if (more) {
        count++; toast(count > 1 ? t('{name} saved. {n} so far', { name: nameOf(made) || fmt.label(one), n: count }) : t('{name} saved', { name: nameOf(made) || fmt.label(one) }), { undo: () => remove(made.id) });
        noPhotos(); begin = { ...blank(), ...Object.fromEntries((KEEP[kind] || []).map((k) => [k, data[k]]).filter(([, v]) => v !== undefined)) };
        box.innerHTML = body(); el.querySelector('.draft')?.remove(); el.querySelector('.sheet-body').scrollTop = 0; saved = false; first = snap(); settle(false); return firstBox()?.focus({ preventScroll: true });
      }
      s.close();
      // Lists that show one side would hide it, and it would look lost.
      const name = nameOf(made) || fmt.label(one), hidden = fresh && ['bride', 'groom'].includes(made.data.side) && S.side !== 'all' && made.data.side !== S.side;
      if (fresh && !onSaved) toast(hidden ? t('{name} saved for the other family. Your lists show one side now, so it is hidden there.', { name }) : t('{name} saved', { name }), { undo: () => remove(made.id) });
      try { await onSaved?.(made, data); } catch (err) { console.error(err); toast(t('Something went wrong. Please try again.')); }
    } catch (err) { settle(false); failed(err); }
  });
  root.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-del]') || busy) return;
    const parts = kind === 'ceremony' ? ['task', 'slot', 'dish'].flatMap(list).filter((i) => i.data.ceremony === item.id).map((i) => i.id) : [];
    const ask = kind === 'ceremony' ? t('Its tasks, timings and dishes will be deleted too. You cannot undo this.') : kind === 'guest' ? t('Their reply will be deleted and their invitation link will stop working.') : '';
    const unpaid = list('payment').filter((p) => p.data.for === item.id && p.data.state !== 'paid').map((p) => p.id);
    const more = unpaid.length ? tn('{n} payment that is still due goes with it, so nobody is reminded of it. What is already paid stays in your budget.', '{n} payments that are still due go with it, so nobody is reminded of them. What is already paid stays in your budget.', unpaid.length) : '';
    if ((ask || more) && !(await confirmSheet({ title: t('Delete {name}?', { name: nameOf(get(item.id) || item) || one }), body: ask || more, yes: t('Delete') }))) return;
    if (ask) { settle(true, t('Deleting')); if (!(await remove([...parts, item.id]))) return settle(false); }
    forget(); saved = true; s.close();
    if (location.pathname.endsWith(`/${item.id}`)) go({ ceremony: '/ceremonies', task: '/checklist', guest: '/guests', vendor: '/vendors', outfit: '/dress', note: '/notes', card: '/cards', payment: '/payments', jewel: '/jewellery', item: '/shopping', gift: '/gifts', booking: '/purohit', quote: '/quotes', trip: '/travel', performance: '/sangeet', relative: '/tree', contact: '/help-now' }[kind] || '/', { replace: true });
    if (ask) toast(t('Deleted')); else removeSoon([item.id, ...unpaid], t('Deleted'));
  });
  const firstBox = () => el.querySelector('.field input:not([type=radio],[type=checkbox]),.field textarea');
  if (fresh && matchMedia('(pointer:fine)').matches) firstBox()?.focus({ preventScroll: true });
  return s;
}
