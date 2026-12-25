import { language, parts, t, tn, word } from '../i18n.js';
import { S, add, api, ApiError, avatar, canEdit, canMoney, canOpen, copy, fmt, get, headcount, hrefOf, html, icon, list, officiant, openAdd, refresh, sheet, spot, spotFor, store, telHref, toast, ui, whatsapp, ceremonyName } from '../core.js';
import { KINDS } from '../schema.js';

const VOICE = window.SpeechRecognition || window.webkitSpeechRecognition;
// Some browsers have voice typing but this address may not use the microphone; then the button is not shown.
const mayListen = () => { const p = document.permissionsPolicy || document.featurePolicy; return !!VOICE && (!p?.allowsFeature || p.allowsFeature('microphone')); };
const SPEAK = [['en-IN', 'English'], ['hi-IN', 'हिन्दी'], ['kn-IN', 'ಕನ್ನಡ'], ['ta-IN', 'தமிழ்'], ['te-IN', 'తెలుగు'], ['ml-IN', 'മലയാളം'], ['mr-IN', 'मराठी'], ['bn-IN', 'বাংলা'], ['gu-IN', 'ગુજરાતી'], ['pa-IN', 'ਪੰਜਾਬੀ'], ['ur-IN', 'اردو']];
const LANGUAGES = [word('English'), word('Hindi'), word('Kannada'), word('Tamil'), word('Telugu'), word('Malayalam'), word('Marathi'), word('Bengali'), word('Gujarati'), word('Punjabi'), word('Odia'), word('Urdu')];
const TYPES = [['invite', t('Invite a guest')], ['card', t('Card words')], ['update', t('News for guests')], ['thanks', t('Thank you')], ['vendor', t('To a vendor')]];
const TONES = [['warm', t('Warm')], ['formal', t('Formal')], ['simple', t('Simple')], ['joyful', t('Joyful')]];
const REASONS = [['wrong', t('It is wrong')], ['private', t('It shows something private')], ['rude', t('It is rude or hurtful')], ['other', t('Something else')]];

// The chat lives only while the app is open. It is never saved.
let chat = [], owner = '', left = null, tab = 'ask', waiting = false, ear = null, draft = null, want = { type: 'invite', tone: 'warm', language: 'English', ceremony: '' }, land = false;
const mine = () => { const now = `${S.user?.id}:${S.wid}`; if (owner !== now) { hush(); owner = now; chat = []; left = null; draft = null; tab = 'ask'; waiting = false; want = { type: 'invite', tone: 'warm', language: 'English', ceremony: '' }; } return owner; };
const hush = () => { const e = ear; ear = null; try { e?.abort(); } catch { /* already quiet */ } };
const agreed = () => S.prefs?.ai === true;

// Questions that this wedding can answer now.
function ideas() {
  const today = fmt.today(), out = [], next = list('ceremony').find((c) => c.data.date >= today) || list('ceremony')[0], open = list('task').filter((t_) => !t_.data.done), name = next && ceremonyName(next);
  const flowers = open.find((t_) => /flower/i.test(t_.data.title)), gift = open.find((t_) => t_.data.assignee && t_.data.assignee !== S.user?.id);
  if (open.some((t_) => t_.data.assignee === S.user?.id) || list('todo').some((t_) => !t_.data.done)) out.push([t('What do I have to do this week?'), 'my']);
  if (open.some((t_) => t_.data.due && t_.data.due < today)) out.push([t('Which tasks are late?'), 'checklist']);
  if (name) out.push([open.some((t_) => t_.data.ceremony === next.id) ? t('What is left to do for {name}?', { name }) : t('When and where is {name}?', { name }), 'ceremonies']);
  if (canEdit() && list('guest').length) out.push([name ? t('How many people are coming to {name}?', { name }) : t('How many guests are coming?'), 'guests']);
  if (canMoney() && list('payment').some((p) => p.data.state !== 'paid')) out.push([t('What do we have to pay next?'), 'payments']);
  if (flowers) out.push([t('Who is bringing the flowers?'), 'flowers']); else if (gift) out.push([t('Who is doing “{task}”?', { task: gift.data.title }), 'family']);
  if (canMoney() && S.wedding?.budget) out.push([t('How much of our budget is left?'), 'budget']);
  if (canEdit() && list('booking').some((b) => b.data.status === 'booked')) out.push([t('What has our {officiant} asked for?', { officiant: t(officiant()).toLowerCase() }), 'purohit']);
  if (canEdit() && list('guest').length && headcount().jain) out.push([t('How many Jain meals do we need?'), 'food']);
  if (S.wedding?.traditionId && name) out.push([t('What do families usually need for {name}?', { name }), 'explore']);
  if (S.wedding?.date) out.push([t('How many days are left?'), 'calendar']);
  return out;
}

// ---------- pieces ----------
const label = (text) => html`<span class="chip" style="gap:6px">${icon('ask', 18)}${text}</span>`;
const SMALL = { '/budget': 'budget', '/guests': 'guests', '/family': 'family', '/': 'calendar' };
function source(s) {
  if (s.kind === 'guide') return ui.row({ title: s.title, sub: t('Our wedding guide, not your plan'), lead: spot('explore'), href: s.href, right: icon('next', 20) });
  if (s.kind === 'page') return ui.row({ title: s.title, sub: s.href === '/' ? t('Your wedding') : t('See the full list'), lead: spot(SMALL[s.href] || s.href.slice(1)), href: s.href, right: icon('next', 20) });
  if (s.kind === 'person') return ui.row({ title: s.title, sub: S.members.find((m) => m.id === s.id)?.relation || t('Family'), lead: avatar(s.id, 44), href: `/person/${s.id}`, right: icon('next', 20) });
  const it = get(s.id), d = it?.data || {}, when = d.due || d.date || d.fittingDate, phone = d.phone || d.whatsapp || d.shopPhone, kind = it?.kind || s.kind;
  const row = ui.row({ title: d.title || d.name || d.from || d.label || s.title, sub: [kind === 'booking' ? t(officiant()) : fmt.label(KINDS[kind]?.one || 'record'), when && fmt.date(when), d.time && fmt.time(d.time), d.venue].filter(Boolean).join(', '), lead: spot(spotFor(it || { kind, data: { name: s.title } })), href: hrefOf(it || s), right: icon('next', 20) });
  return phone ? html`<li class="flex">${row}<a class="icon-btn" href="${telHref(phone)}" aria-label="${t('Call {name}', { name: s.title })}">${icon('phone')}</a></li>` : row;
}
const ADD = { guest: t('Add a guest'), task: t('Add a task'), vendor: t('Add a vendor'), outfit: t('Add an outfit'), item: t('Add an item'), payment: t('Add a payment'), todo: t('Add it to my list'), note: t('Add a note') };
function answer(t_, i, last) {
  if (t_.wait) return html`<div role="status"><p class="small muted" style="margin-bottom:8px">${t('Looking in your plan')}</p><div class="skel" aria-hidden="true" style="padding:0"><i class="b" style="height:120px"></i></div></div>`;
  if (t_.error) return html`<div class="notice bad" role="alert"><p>${t_.error}</p>${last && html`<button class="btn small ghost" type="button" style="margin-top:12px" data-act="again" data-id="${i}">${t('Try again')}</button>`}</div>`;
  const r = t_.reply;
  return html`<article class="panel" ${last && html`${t('id="ask-last" tabindex="-1"')}`} style="outline:none">
    <div class="flex" style="justify-content:space-between;flex-wrap:wrap;gap:8px">${label(r.from === 'guide' ? t('AI answer from our guide') : t('AI answer'))}<button class="btn small link" type="button" style="padding-inline:8px" data-act="report" data-id="${i}">${t('Report')}</button></div>
    <p style="white-space:pre-line;overflow-wrap:anywhere;font-size:var(--f16)">${r.answer}</p>
    ${r.sources.length > 0 && html`<div><h3 class="small muted" style="margin:12px 0 8px;font-weight:600">${t('Where this comes from')}</h3><ul class="list">${r.sources.map((s) => { const x = source(s); return String(x).startsWith('<li') ? x : html`<li>${x}</li>`; })}</ul></div>`}
    ${r.why === 'missing' && last && (canEdit() || r.add === 'todo') && html`<button class="btn small ghost" type="button" data-act="put" data-id="${i}">${icon('plus', 20)}${ADD[r.add] || ADD.note}</button>`}
    ${r.found && html`<p class="small muted">${t('AI can make mistakes. Tap a card to check.')}</p>`}</article>`;
}
const suggestion = ([q, pic]) => html`<li>${ui.row({ title: q, lead: spot(pic), act: 'pick', id: q, right: icon('next', 20) })}</li>`;

function composer() {
  const lang = store.get('speak') || `${language()}-IN`, voice = mayListen();
  return html`<form data-submit="send" class="no-print" style="position:${parseFloat(getComputedStyle(document.documentElement).fontSize) > 22 ? 'static' : 'sticky'};z-index:5;bottom:max(24px,calc(var(--nav) - var(--rail,0px)),calc(var(--kb) + 12px));padding:12px;border-radius:var(--r2);background:var(--card);border:1px solid var(--line)">
    ${ear && html`<p class="small" role="status" style="padding:4px 12px 8px;font-weight:600">${t('Listening. Speak now.')}</p>`}
    <label class="label" for="ask-q" style="display:block;padding:2px 0 6px">${t('Your question')}</label><textarea id="ask-q" name="q" rows="1" maxlength="400" enterkeyhint="send" autocomplete="off" style="min-height:52px;max-height:140px;resize:none"></textarea>
    <div class="flex" style="gap:8px;margin-top:8px">${voice && html`<label for="ask-lang" class="sr">${t('Speak in')}</label><select id="ask-lang" data-change="lang" style="width:auto;min-width:0;min-height:48px;padding:8px 40px 8px 12px;border-color:transparent">${SPEAK.map(([k, n]) => html`<option value="${k}" ${k === lang && html`selected`}>${n}</option>`)}</select>`}${voice && html`<button class="icon-btn ghost" type="button" data-act="speak" aria-pressed="${!!ear}" aria-label="${ear ? t('Stop listening') : t('Speak your question')}">${ear ? icon('close') : html.raw('<svg class="ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.500a3 3 0 013 3v5a3 3 0 01-6 0v-5a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21M8.500 21h7"/></svg>')}</button>`}
    <button class="btn small" type="submit" style="margin-left:auto" ${waiting && html`disabled`}>${icon('send', 20)}${t('Ask')}</button></div></form>`;
}
const sides = () => html`<div><section class="panel"><h2>${t('What it knows')}</h2><p>${canEdit() ? canMoney() ? t('Only this wedding: tasks, ceremonies, people, guests, vendors, clothes and notes, and money.') : t('Only this wedding: tasks, ceremonies, people, guests, vendors, clothes and notes.') : canMoney() ? t('Only this wedding: tasks, ceremonies, people, and money.') : t('Only this wedding: tasks, ceremonies, people.')} ${t('It also has our own guide to wedding customs.')}</p><p>${t('It can only see what you can see. It cannot change your plan or send anything.')}</p></section>
  <section class="panel"><h2>${t('Better to ask a person')}</h2><p>${t('For muhurtha and customs, ask your elders and your {officiant}. For health, law or loans, ask someone who knows.', { officiant: t(officiant()).toLowerCase() })}</p></section>
  <p class="small muted">${t('Answers are written by Claude, an AI by Anthropic.')} ${left !== null && `${tn('{n} question left today for this wedding.', '{n} questions left today for this wedding.', left)} `}<a href="/privacy">${t('How we keep your details safe')}</a></p></div>`;

const consent = () => html`<main class="narrow"><section style="display:grid;gap:16px">
  <h2>${t('Before you start')}</h2>
  <p>${t('Ask a question about your wedding and an AI finds the answer in your plan.')}</p>
  <ul class="panel" style="display:grid;gap:16px;list-style:none;margin:0">${[['send', t('Your question, and the parts of your plan needed to answer it, are sent to Anthropic. This can include names, dates and notes.')], ['phone', t('We take out phone numbers, emails and the addresses of vendors first.')], ['eye', t('It only sees what you can see. Your questions are not saved by us.')], ['warning', t('AI can make mistakes. Every answer shows where it came from, so you can check.')]].map(([i, t_]) => html`<li class="flex" style="align-items:flex-start"><span style="flex:none;color:var(--link)">${icon(i, 24)}</span><span>${t_}</span></li>`)}</ul>
  <button class="btn wide" type="button" data-act="agree">${t('Yes, I agree')}</button><a class="btn wide ghost" href="/" data-act="app-back">${t('Not now')}</a><p class="small muted center"><a href="/privacy">${t('Read about privacy')}</a></p></section></main>`;

// ---------- writing for me ----------
function writer() {
  const cers = list('ceremony'), seg = (name, all, on) => html`<div class="seg loose">${all.map(([k, n]) => html`<label><input type="radio" name="${name}" value="${k}" data-change="want" ${on === k && html`checked`}><span>${n}</span></label>`)}</div>`;
  return html`<div class="cols"><div><form class="panel" data-submit="write" style="padding:20px">
    <fieldset class="field"><legend>${t('What do you need?')}</legend>${seg('type', TYPES, want.type)}</fieldset>
    <div class="two"><div class="field"><label for="w-lang">${t('Language')}</label><select id="w-lang" name="language" data-change="want">${LANGUAGES.map((l) => html`<option value="${l}" ${l === want.language && html`selected`}>${t(l)}</option>`)}</select></div>
    ${cers.length > 0 && html`<div class="field"><label for="w-cer">${t('Ceremony')}</label><select id="w-cer" name="ceremony" data-change="want"><option value="">${t('The wedding')}</option>${cers.map((c) => html`<option value="${c.id}" ${c.id === want.ceremony && html`selected`}>${ceremonyName(c)}</option>`)}</select></div>`}</div>
    <fieldset class="field"><legend>${t('How should it sound?')}</legend>${seg('tone', TONES, want.tone)}</fieldset>
    <div class="field"><label for="w-hint">${t('Anything to mention? (if you like)')}</label><textarea id="w-hint" name="hint" rows="2" maxlength="300"></textarea><p class="hint">${t('For example: Please come early for breakfast. Names, dates and places are filled in from your plan.')}</p></div>
    <button class="btn wide" type="submit" style="margin-top:20px">${icon('edit', 20)}${draft ? t('Write it again') : t('Write it for me')}</button></form></div>
  <div>${draft?.wait ? html`<div role="status"><p class="small muted" style="margin-bottom:8px">${t('Writing your words')}</p><div class="skel" aria-hidden="true" style="padding:0"><i class="b"></i></div></div>`
    : draft?.error ? html`<div class="notice bad" role="alert"><p>${draft.error}</p></div>`
    : draft ? html`<section class="panel" id="ask-last" tabindex="-1" style="padding:20px;scroll-margin-top:112px;outline:none"><div class="flex" style="justify-content:space-between;flex-wrap:wrap;gap:8px">${label(t('AI draft'))}<button class="btn small link" type="button" style="padding-inline:8px" data-act="report" data-id="draft">${t('Report')}</button></div>
      <label class="label" for="w-text">${t('Read it and change what you like')}</label><textarea id="w-text" rows="7" style="min-height:180px">${draft.text}</textarea>
      <div class="actions"><button class="btn small" type="button" data-act="copyDraft">${icon('copy', 20)}${t('Copy')}</button><button class="btn small" type="button" data-act="shareDraft">${icon('share', 20)}WhatsApp</button><button class="btn small ghost" type="button" data-act="keepDraft">${icon('note', 20)}${t('Save as a note')}</button></div>
      <p class="small muted">${t('Nothing is sent until you send it.')}${want.type === 'card' && html` ${parts('To use it on a card, copy it and open {link}.', { link: html`<a href="/cards">${t('Wedding cards')}</a>` })}`}</p></section>`
    : html`<section class="panel"><h2>${t('Words for every moment')}</h2><p>${t('Pick what you need and we write a first draft in your language. You can change every word.')}</p></section>`}</div></div>`;
}

async function question(q, at = chat.length) {
  q = q.replace(/\s+/g, ' ').trim();
  if (waiting) return;
  if (q.length < 2) { toast(t('Please type a question')); return document.getElementById('ask-q')?.focus(); }
  const who = mine(), t_ = { q, wait: true }, history = chat.slice(0, at).filter((x) => x.reply?.found).slice(-3).map((x) => ({ question: x.q, answer: x.reply.answer }));
  hush(); chat[at] = t_; waiting = true; refresh();
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`ask-${at}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })));
  try { const r = await api('POST', `/weddings/${S.wid}/ask`, { question: q, history }); t_.reply = r; if (who === owner) left = r.left ?? left; } catch (e) {
    t_.error = e instanceof ApiError ? e.message : t('Something went wrong. Please try again.');
    if (e.fields?.consent) S.prefs = { ...S.prefs, ai: null };
  }
  t_.wait = false;
  if (who === owner) { waiting = false; land = true; refresh(); }
}

export default {
  title: t('Ask AI'),
  render() {
    mine();
    const head = ui.head({ title: t('Ask AI'), sub: t('Answers from your own wedding plan.'), back: '/more' });
    if (!canOpen('ai')) return html`${head}<main>${ui.empty({ picture: 'ask', title: t('Not available just now'), text: navigator.onLine ? t('Everything else in your plan works.') : t('You need internet to ask a question.'), action: { label: t('Go home'), href: '/' } })}</main>`;
    if (S.wedding?.ai === false) return html`${head}<main>${ui.empty({ picture: 'ask', title: t('Turned off for this wedding'), text: S.role === 'owner' ? t('You can turn it on again in Settings.') : t('The admin of this wedding has turned this off.'), action: S.role === 'owner' ? { label: t('Open Settings'), href: '/settings' } : { label: t('Search instead'), href: '/search' } })}</main>`;
    if (!agreed()) return html`${head}${consent()}`;
    const tabs = canEdit() && ui.tabs([['ask', t('Ask')], ['write', t('Write for me')]], tab, 'tab');
    if (tab === 'write' && canEdit()) return html`${head}<main>${tabs}${writer()}</main>`;
    const used = new Set(chat.map((t_) => t_.q)), all = ideas().filter(([q]) => !used.has(q));
    return html`${head}<main>${tabs}<div class="cols"><div style="display:flex;flex-direction:column;gap:20px;min-width:0">
      ${chat.length ? chat.map((t_, i) => html`<section id="ask-${i}" style="display:grid;gap:12px;scroll-margin-top:112px"><h2 style="justify-self:end;max-width:88%;padding:12px 18px;border-radius:var(--r2) var(--r2) 4px var(--r2);background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:var(--f16);font-weight:500;letter-spacing:0;overflow-wrap:anywhere"><span class="sr">${t('You asked:')} </span>${t_.q}</h2>${answer(t_, i, i === chat.length - 1)}</section>`)
        : html`<section><h2 style="font-size:var(--f28);line-height:1.15">${S.user?.name ? t('What would you like to know, {name}?', { name: S.user.name.split(' ')[0] }) : t('What would you like to know?')}</h2><p style="margin-top:8px">${mayListen() ? t('Type in any language, or tap the microphone and speak.') : t('Type in any language.')}</p></section>`}
      ${composer()}
      ${!waiting && all.length > 0 && html`<section><h2 style="font-size:var(--f16);margin-bottom:12px">${chat.length ? t('You can also ask') : t('Try one of these')}</h2><ul class="list">${all.slice(0, chat.length ? 2 : 5).map(suggestion)}</ul></section>`}</div>${sides()}</div></main>`;
  },
  after(root) {
    const q = root.querySelector('#ask-q');
    q?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); q.form.requestSubmit(); } });
    if (land) { land = false; const el = root.querySelector('#ask-last'); el?.focus({ preventScroll: true }); (el?.closest('section[id^="ask-"]') || el)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  },
  actions: {
    tab(el) { hush(); tab = el.dataset.id; },
    async agree() { await api('PATCH', '/account', { prefs: { ai: true } }); S.prefs = { ...S.prefs, ai: true }; },
    send(form) { const q = form.elements.q, v = q.value; if (v.trim().length > 1 && !waiting) q.value = ''; return question(v); },
    pick: (el) => question(el.dataset.id),
    again: (el) => question(chat[+el.dataset.id].q, +el.dataset.id),
    put(el) { const t_ = chat[+el.dataset.id]; openAdd(t_.reply.add || 'note'); },
    lang(el) { store.set('speak', el.value); hush(); },
    speak() {
      if (ear) return hush();
      const e = ear = new VOICE(), box = () => document.getElementById('ask-q'), before = box()?.value.trim() || '';
      e.lang = store.get('speak') || `${language()}-IN`; e.interimResults = true; e.maxAlternatives = 1;
      e.onresult = (ev) => { if (ear === e && box()) box().value = `${before} ${[...ev.results].map((r) => r[0].transcript).join('')}`.trim().slice(0, 400); };
      e.onerror = (ev) => { if (ear !== e || ev.error === 'aborted') return; toast({ 'not-allowed': t('Please allow the microphone for this app, or type your question.'), 'service-not-allowed': t('Voice typing is not available here. Please type your question.'), 'no-speech': t('We could not hear you. Please try again.'), network: t('Voice typing needs internet.') }[ev.error] || t('Voice typing stopped. Please type your question.')); };
      e.onend = () => { if (ear === e) { ear = null; refresh(); setTimeout(() => box()?.focus(), 50); } };
      try { e.start(); } catch { ear = null; toast(t('Voice typing is not available here. Please type your question.')); }
    },
    report(el) {
      const isDraft = el.dataset.id === 'draft', text = isDraft ? draft.text : chat[+el.dataset.id].reply.answer;
      const s = sheet({ title: t('What is wrong?'), body: html`<form id="ask-report"><fieldset class="field"><legend class="sr">${t('What is wrong?')}</legend>${REASONS.map(([k, n], i) => html`<label class="check"><input type="radio" name="reason" value="${k}" ${!i && html`checked`}><span>${n}</span></label>`)}</fieldset><p class="small muted" style="margin:12px 0 20px">${isDraft ? t('We get this draft and your reason, so we can make it better. Your question is not sent.') : t('We get this answer and your reason, so we can make it better. Your question is not sent.')}</p><button class="btn wide" type="submit">${t('Send report')}</button></form>` });
      s.root.querySelector('#ask-report').addEventListener('submit', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true;
        try { await api('POST', `/weddings/${S.wid}/ai-reports`, { kind: isDraft ? 'draft' : 'answer', reason: new FormData(e.target).get('reason'), text }); s.close(); toast(t('Thank you. We will look at it.')); } catch (x) { b.disabled = false; toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
      });
    },
    want(el) { want = { ...want, [el.name]: el.value }; },
    async write(form) {
      if (draft?.wait) return;
      const who = mine(), hint = form.elements.hint.value.trim(), made = draft = { wait: true };
      refresh();
      try { const r = await api('POST', `/weddings/${S.wid}/write`, { ...want, ceremony: want.ceremony && get(want.ceremony) ? want.ceremony : undefined, hint }); made.text = r.text; } catch (e) { made.error = e instanceof ApiError ? e.message : t('Something went wrong. Please try again.'); }
      made.wait = false; if (who === owner) { land = true; refresh(); }
    },
    copyDraft: () => copy(document.getElementById('w-text').value),
    shareDraft: () => whatsapp('', document.getElementById('w-text').value),
    async keepDraft() { const body = document.getElementById('w-text').value, title = TYPES.find(([k]) => k === want.type)[1]; draft.text = body; if (await add('note', { title, body })) toast(t('Saved in Notes')); },
  },
};
