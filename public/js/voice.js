// Voice notes: hold to speak, listen, check the words, save. Played back in place.
//   voiceStrip(itemId, { add: true })     the voice notes of one item, with a button to add one
//   await record({ title, more, foot })   → {blob, seconds, words, form} or null. more: extra fields, shown when the person checks the recording
//   await saveVoice(itemId, take)         sends it. → true or false
// The buttons work on every page: appActions in core.js calls play, add and drop here.
import { language, t } from './i18n.js';
import { API_BASE, ApiError, S, api, bus, canEdit, canWrite, confirmSheet, fields, fmt, get, html, icon, memberName, refresh, save, sheet, soundsOf, store, sync, toast, ui } from './core.js';

const MOST = 60, native = !!window.Capacitor?.isNativePlatform?.(), Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const allowed = () => { const p = document.permissionsPolicy || document.featurePolicy; return !p?.allowsFeature || p.allowsFeature('microphone'); };
export const canRecord = () => !!S.sounds && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia && allowed();
// The words can be written while the person speaks only where two listeners may share the microphone. On phones the box for the words has its own Speak button.
const together = () => !native && !!Speech && matchMedia('(pointer:fine)').matches;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : [8, 4, 4, 4, 12].map((n, i) => { const h = [...crypto.getRandomValues(new Uint8Array(n))].map((b) => (b & 15).toString(16)).join(''); return i === 2 ? `4${h.slice(1)}` : i === 3 ? `a${h.slice(1)}` : h; }).join('-');
const base64 = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = () => no(f.error); f.readAsDataURL(blob); });

// ---------- playing ----------
const audio = new Audio(), urls = new Map(), about = new Map();   // about: item → {n, by: {soundId: {by, created}}}
let now = null;   // the voice note that is open
audio.preload = 'none';
const total = () => now?.seconds || (Number.isFinite(audio.duration) ? audio.duration : 0);
const pct = () => Math.min(100, total() ? (audio.currentTime / total()) * 100 : 0);
audio.addEventListener('timeupdate', () => { for (const r of document.querySelectorAll(`[data-voice="${now?.id}"]`)) { r.querySelector('.bar>i').style.width = `${pct()}%`; r.querySelector('[data-time]').textContent = clock(audio.currentTime); } });
for (const e of ['play', 'pause', 'ended']) audio.addEventListener(e, () => { if (e === 'ended') now = null; paint(); refresh(); });
bus.addEventListener('signedout', () => { audio.pause(); audio.removeAttribute('src'); now = null; for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); about.clear(); });
bus.addEventListener('route', () => { if (!audio.paused) audio.pause(); });
// Players inside a sheet are not drawn again by the router.
function paint() { for (const r of document.querySelectorAll('dialog [data-voice]')) { const on = r.dataset.voice === now?.id && !audio.paused, b = r.querySelector('button'); b.innerHTML = icon(on ? 'pause' : 'play', 24); b.setAttribute('aria-label', on ? t('Pause') : t('Listen')); if (r.dataset.voice !== now?.id) { r.querySelector('.bar>i').style.width = 0; r.querySelector('[data-time]').textContent = clock(+r.dataset.seconds); } } }

async function sourceOf(id) {
  const path = `/api/sounds/${encodeURIComponent(id)}`;
  if (!native) return path;
  if (!urls.has(id)) { const r = await fetch(API_BASE + path, { headers: { authorization: `Bearer ${store.get('token')}` } }).catch(() => null); if (!r?.ok) throw new ApiError(t('This voice note did not open. Please check your internet.'), 0); urls.set(id, URL.createObjectURL(await r.blob())); }
  return urls.get(id);
}
export async function play(id, seconds, src) {
  if (now?.id === id) { if (audio.paused) await audio.play().catch(() => {}); else audio.pause(); return; }
  now = { id, seconds };
  audio.src = src || await sourceOf(id);
  try { await audio.play(); } catch (e) {
    if (e.name === 'AbortError') return;
    now = null; refresh();
    toast(navigator.onLine === false ? t('You are offline. Voice notes need the internet.') : e.name === 'NotSupportedError' ? t('This phone could not play this voice note.') : t('This voice note did not open. Please try again.'));
  }
}
const player = (id, seconds, sub, after, act) => { const on = now?.id === id && !audio.paused, open = now?.id === id; return html`<div class="flex" data-voice="${id}" data-seconds="${seconds}" style="gap:12px;width:100%;min-height:64px"><button class="icon-btn soft" type="button" ${act || html`data-act="app-voice" data-id="${id}" data-seconds="${seconds}"`} aria-label="${on ? t('Pause') : t('Listen')}">${icon(on ? 'pause' : 'play', 24)}</button><span class="grow"><span class="bar" style="display:block" aria-hidden="true"><i style="width:${open ? pct().toFixed(1) : 0}%"></i></span><span class="flex small muted" style="gap:8px;margin-top:6px"><span data-time>${clock(open && audio.currentTime ? audio.currentTime : seconds)}</span>${sub && html`<span class="grow">${sub}</span>`}</span></span>${after}</div>`; };

// Who spoke, and when. Asked once for each item, so the list says it and only the right person sees Delete.
async function ask(item) {
  const n = soundsOf(item).map((s) => s.id).join(), had = about.get(item);
  if (had?.n === n) return;
  about.set(item, { n, by: had?.by || {} });
  try { const r = await api('GET', `/weddings/${S.wid}/sounds?item=${encodeURIComponent(item)}`); about.set(item, { n, by: Object.fromEntries(r.sounds.map((s) => [s.id, s])) }); refresh(); } catch { /* the notes still play */ }
}
const dayOf = (ms) => { const d = new Date(ms), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return day === fmt.today() ? t('Today') : fmt.date(day); };
export function voiceStrip(itemId, { add = false } = {}) {
  const all = soundsOf(itemId), kind = get(itemId)?.kind, may = add && canRecord() && !!kind && (canEdit() || canWrite(kind)) && all.length < 10;
  if (!all.length && !may) return '';
  if (all.length) ask(itemId);
  return html`${all.length > 0 && html`<ul class="list">${all.map((s) => { const x = about.get(itemId)?.by[s.id]; return html`<li>${player(s.id, s.seconds, x && [x.by === S.user?.id ? t('You') : memberName(x.by), dayOf(x.created)].filter(Boolean).join(', '), html`${x && x.by !== S.user?.id && html`<button class="btn link small" type="button" data-act="app-report" data-kind="sound" data-id="${s.id}" aria-label="${t('Report this voice note')}">${t('Report')}</button>`}${(S.role === 'owner' || x?.by === S.user?.id) && html`<button class="icon-btn" type="button" data-act="app-voice-drop" data-id="${s.id}" data-item="${itemId}" aria-label="${t('Delete this voice note')}">${icon('trash', 20)}</button>`}`)}</li>`; })}</ul>`}
    ${may && html`<button class="btn small ghost" type="button" style="margin-top:8px" data-act="app-voice-add" data-id="${itemId}">${icon('mic', 20)}${t('Add a voice note')}</button>`}`;
}
export async function drop(id, item) {
  if (!await confirmSheet({ title: t('Delete this voice note?'), body: t('It will be gone for everyone. You cannot undo this.'), yes: t('Delete') })) return;
  if (now?.id === id) { audio.pause(); now = null; }
  await api('DELETE', `/sounds/${id}`);
  S.sounds = { ...S.sounds, [item]: soundsOf(item).filter((s) => s.id !== id) }; refresh(); toast(t('Voice note deleted')); sync();
}

// ---------- recording ----------
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];   // the first plays on every phone
const cannot = new Set();
const WHY = { NotAllowedError: t('Please allow the microphone for this app in your phone’s settings.'), NotFoundError: t('We could not find a microphone here.'), NotReadableError: t('Another app is using the microphone. Close it, then try again.') };
export function record({ title = t('Voice note'), words: named = t('The words'), more = '', button = t('Save voice note') } = {}) {
  return new Promise((done) => {
    let out = null, rec = null, stream = null, ear = null, parts = [], t0 = 0, tick = null, over = false, state = 'idle', held = 0, heard = '', take = null, url = null, saved = false;
    audio.pause();
    const s = sheet({ title, page: true, guard: async () => state !== 'check' || saved || confirmSheet({ title: t('Leave without saving?'), body: t('Your voice note will be lost.'), yes: t('Leave'), no: t('Stay') }),
      body: html`<div class="narrow" data-stage></div>`, foot: html`<button class="btn ghost" type="button" data-redo>${t('Speak again')}</button><button class="btn" type="button" data-save>${button}</button>` });
    const root = s.root, stage = root.querySelector('[data-stage]'), foot = root.querySelector('.sheet-foot');
    const speakPage = (problem) => {
      foot.hidden = true; foot.style.display = 'none';
      stage.innerHTML = html`<div class="stack center" style="gap:20px;padding-top:32px"><p data-line>${problem || t('Hold the button and speak. Let go when you finish.')}</p>
        <button type="button" data-hold class="btn" style="width:136px;height:136px;min-height:136px;border-radius:50%;margin:0 auto;padding:0;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none" aria-label="${t('Start speaking')}">${icon('mic', 48)}</button>
        <b class="num" style="font-size:var(--f36)" data-clock role="timer">0:00</b><div style="max-width:280px;width:100%;margin:0 auto">${ui.bar(0)}</div>
        <p class="small muted">${t('Or tap once to start, and once more to stop. Up to one minute.')}</p>${together() && html`<p class="small muted">${t('Your browser’s own speech service writes down the words, so you can check them.')}</p>`}</div>`;
    };
    const checkPage = () => {
      foot.hidden = false; foot.style.display = '';
      stage.innerHTML = html`<form class="form-body" data-check novalidate><section class="form-group"><h3>${t('Listen to it')}</h3>${player('new', take.seconds, '', '', html`data-listen`)}</section>
        <section class="form-group">${more}${named && ui.field({ type: 'long', name: 'words', label: named, value: heard, optional: true, max: 1900, rows: 4, hint: heard ? t('Written by your browser’s speech service. Please check it.') : Speech && !native ? t('Type them, or tap Speak. This phone’s own speech service writes them.') : t('So that others can also read it.') })}</section></form>`;
      fields.wire(stage);
    };
    const quiet = () => { clearInterval(tick); for (const t_ of stream?.getTracks() || []) t_.stop(); stream = null; try { ear?.stop(); } catch { /* already stopped */ } };

    // Some browsers say they can write a kind of sound file and then cannot. The next kind is tried at once.
    function roll() {
      const type = TYPES.find((t_) => MediaRecorder.isTypeSupported(t_) && !cannot.has(t_)), r = rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
      parts = []; t0 = performance.now();
      r.ondataavailable = (e) => { if (e.data.size && r === rec) parts.push(e.data); };
      r.onerror = () => { if (r !== rec || !stream) return; r.onstop = null; if (type) { cannot.add(type); roll(); if (state === 'ending') rec.stop(); } else { quiet(); state = 'idle'; if (!over) speakPage(t('The microphone did not work. Please try again.')); } };
      r.onstop = () => { if (r === rec) finish(); }; r.start(1000);
    }
    async function begin() {
      stage.querySelector('[data-line]').textContent = t('Starting the microphone');
      state = 'asking'; parts = []; heard = '';
      let live; try { live = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { state = 'idle'; if (!over) speakPage(WHY[e.name] || t('The microphone did not start. Please try again.')); return; }
      if (over || state !== 'asking') { live.getTracks().forEach((t_) => t_.stop()); if (!over) { state = 'idle'; root.querySelector('[data-line]').textContent = t('The microphone is ready. Hold the button and speak.'); } return; }
      stream = live;
      roll(); state = 'on';
      navigator.vibrate?.(20);
      if (together()) try {
        ear = new Speech(); ear.lang = language() !== 'en' ? `${language()}-IN` : navigator.languages?.find((l) => /-IN$/.test(l)) || 'en-IN'; ear.continuous = true; ear.interimResults = true;
        ear.onresult = (e) => { heard = [...e.results].map((r) => r[0].transcript.trim()).join(' '); const box = stage.querySelector('[name=words]'); if (box && !box.dataset.touched) box.value = heard; };
        ear.onerror = () => {}; ear.start(live.getAudioTracks()[0]);
      } catch { ear = null; }
      const b = stage.querySelector('[data-hold]'); b.innerHTML = icon('stop', 48); b.setAttribute('aria-label', t('Stop')); stage.querySelector('[data-line]').textContent = t('We are listening');
      tick = setInterval(() => { const n = (performance.now() - t0) / 1000; stage.querySelector('[data-clock]').textContent = clock(Math.min(MOST, n)); stage.querySelector('.bar>i').style.width = `${Math.min(100, (n / MOST) * 100)}%`; if (n >= MOST - 0.3) end(); }, 200);
    }
    const end = () => { if (state === 'asking') { state = 'stopped'; return; } if (state !== 'on') return; state = 'ending'; clearInterval(tick); rec.stop(); };
    function finish() {
      const seconds = Math.max(1, Math.min(MOST, Math.round((performance.now() - t0) / 1000))), brief = performance.now() - t0 < 900, type = (rec.mimeType || parts[0]?.type || 'audio/webm').split(';')[0];
      quiet();
      if (over) return;
      const blob = new Blob(parts, { type });
      if (brief || !blob.size) { state = 'idle'; return speakPage(t('That was very short. Hold the button while you speak.')); }
      take = { blob, seconds }; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); state = 'check'; checkPage();
    }
    // Hold and let go, or tap and tap again. The keyboard taps too.
    stage.addEventListener('pointerdown', (e) => { if (!e.target.closest('[data-hold]') || e.button) return; if (state === 'on') { held = -1; return end(); } if (state !== 'idle') return; held = performance.now(); e.target.closest('[data-hold]').setPointerCapture?.(e.pointerId); begin(); });
    const up = () => { if (held > 0 && performance.now() - held > 600) end(); };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
    stage.addEventListener('click', (e) => {
      if (e.target.closest('[data-listen]')) return play('new', take.seconds, url);
      if (e.target.closest('[data-hold]') && e.detail === 0) { if (state === 'idle') { held = 0; begin(); } else end(); }   // keyboard and screen readers
    });
    stage.addEventListener('input', (e) => { if (e.target.name === 'words') e.target.dataset.touched = '1'; });
    stage.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); });
    foot.addEventListener('click', (e) => {
      if (e.target.closest('[data-redo]')) { if (now?.id === 'new') { audio.pause(); now = null; } take = null; state = 'idle'; speakPage(); }
      if (e.target.closest('[data-save]') && take) { saved = true; out = { ...take, words: String(fields.value(stage, 'words') || '').trim(), form: stage.querySelector('form') }; s.close(); }
    });
    root.addEventListener('close', (e) => { if (e.target !== root) return; over = true; if (rec?.state === 'recording') rec.stop(); quiet(); if (now?.id === 'new') { audio.pause(); audio.removeAttribute('src'); now = null; } if (url) URL.revokeObjectURL(url); done(out); });
    speakPage();
  });
}
export async function saveVoice(itemId, take) {
  const wid = S.wid, id = take.id ||= uuid();   // the same id, so trying again never saves it twice
  toast(t('Saving your voice note'));
  try {
    const { sound } = await api('POST', `/weddings/${wid}/sounds`, { id, item: itemId, audio: await base64(take.blob), seconds: take.seconds });
    if (wid === S.wid) S.sounds = { ...S.sounds, [itemId]: [...soundsOf(itemId).filter((s) => s.id !== sound.id), { id: sound.id, seconds: sound.seconds }] };
    refresh(); return true;
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    // The recording is still here: ask, and try once more.
    return await confirmSheet({ title: t('Your voice note is not saved yet'), body: e instanceof ApiError ? e.message : t('Something went wrong.'), yes: t('Try again'), no: t('Leave it') }) ? saveVoice(itemId, take) : false;
  }
}
const PLACE = { note: 'body' };
export async function add(itemId) {
  const kind = get(itemId)?.kind, key = PLACE[kind] || 'notes', take = await record({ words: kind === 'note' ? t('Words for the note') : t('Words for the notes') });
  if (!take || !await saveVoice(itemId, take)) return;
  const before = get(itemId)?.data[key] || '';
  if (take.words && !await save(itemId, { [key]: [before, take.words].filter(Boolean).join('\n').slice(0, kind === 'note' ? 5000 : 2000) })) return;
  toast(t('Voice note saved'));
}
