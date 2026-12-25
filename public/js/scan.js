// Reads QR codes with the camera, or from a photo. The browser's own reader is used where there is one, otherwise jsQR (vendor/jsqr.js, Apache 2.0).
//   const text = await scan({ title: 'Scan the code', hint: 'Point at the code' })        one code, then it closes. null when closed without one
//   await scan({ many: true, onCode: async (text) => ({ ok: true, title: 'Rao family', text: '4 people came' }) })   stays open for the next one
// onCode may answer a string, {ok, title, text}, or false for "not a code for this". typed: {label, hint, button} adds a box for people without a camera.
// readPhoto(file) gives the text of a code in a picture, or null.
import { t } from './i18n.js';
import { ApiError, html, icon, pickPhotos, sheet, ui } from './core.js';

const allowed = () => { const p = document.permissionsPolicy || document.featurePolicy; return !p?.allowsFeature || p.allowsFeature('camera'); };
export const hasCamera = () => !!navigator.mediaDevices?.getUserMedia && allowed();

// ---------- reading one picture ----------
let reader;   // (canvas) → text or null
async function getReader() {
  if (reader) return reader;
  let own = null;
  try { if (window.BarcodeDetector && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) own = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { /* use ours */ }
  const ours = async (c, hard) => {
    if (!window.jsQR) await import('./vendor/jsqr.js');
    const p = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
    return window.jsQR(p.data, p.width, p.height, { inversionAttempts: hard ? 'attemptBoth' : 'dontInvert' })?.data || null;
  };
  reader = async (c, hard) => {
    if (own) try { const hit = (await own.detect(c))[0]?.rawValue; if (hit || !hard) return hit || null; } catch { own = null; }
    return ours(c, hard);
  };
  return reader;
}
const paint = (c, src, w, h, sx = 0, sy = 0, sw = w, sh = h) => { const g = c.getContext('2d', { willReadFrequently: true }); c.width = w; c.height = h; g.fillStyle = 'white'; g.fillRect(0, 0, w, h); g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); return c; };
export async function readPhoto(file) {
  let img; try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new ApiError(t('We could not open that picture. Please choose another one.'), 0); }
  const read = await getReader(), c = document.createElement('canvas');
  try {
    for (const side of [1000, 500, 1600]) {   // a big photo is often read better when it is smaller
      const k = Math.min(1, side / Math.max(img.width, img.height)), hit = await read(paint(c, img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)), 0, 0, img.width, img.height), true);
      if (hit) return hit;
      if (k === 1 && side > 1000) break;
    }
    return null;
  } finally { img.close(); }
}

// ---------- the camera page ----------
const WHY = { NotAllowedError: t('The camera is not allowed for this app. Allow it in your phone’s settings, or choose a photo of the code.'), NotFoundError: t('We could not find a camera here. You can choose a photo of the code.'), NotReadableError: t('Another app is using the camera. Close it, then try again.') };
export function scan({ title = t('Scan a code'), hint = t('Hold the phone over the code. It is read by itself.'), onCode, many = false, typed } = {}) {
  return new Promise((done) => {
    const cam = hasCamera();
    let out = null, stream = null, timer = null, over = false, busy = false, last = { text: '', at: 0 }, facing = 'environment';
    const s = sheet({ title, page: true, body: html`<div class="narrow stack" style="gap:16px">
        ${cam && html`<div data-view style="position:relative;overflow:hidden;border-radius:var(--r2);background:black;aspect-ratio:1;max-height:56vh;margin:0 auto;width:100%"><video playsinline muted autoplay style="width:100%;height:100%;object-fit:cover;display:block" aria-label="${t('What the camera sees')}"></video><span aria-hidden="true" style="position:absolute;inset:16%;border:3px solid white;border-radius:var(--r2);box-shadow:0 0 0 100vmax rgb(0 0 0 / .35)"></span></div>`}
        <p class="center" data-hint>${cam ? hint : t('The camera cannot be used here. Choose a photo of the code from this phone.')}</p>
        <div role="status" aria-live="polite" data-said></div>
        <div class="actions" style="justify-content:center">${cam && html`<button class="btn small ghost" type="button" data-again hidden>${icon('camera', 20)}${t('Try again')}</button><button class="btn small ghost" type="button" data-torch hidden aria-pressed="false">${icon('sun', 20)}<span>${t('Light on')}</span></button><button class="btn small ghost" type="button" data-turn hidden>${icon('camera', 20)}${t('Other camera')}</button>`}<button class="btn small ghost" type="button" data-photo>${icon('photos', 20)}${t('Choose a photo')}</button></div>
        ${typed && html`<form class="stack" style="gap:12px" data-typed novalidate>${ui.field({ type: 'text', name: 'code', label: typed.label || t('Or type the code'), hint: typed.hint, max: 200 })}<button class="btn ghost" type="submit">${typed.button || t('Use this code')}</button></form>`}</div>`, foot: many && html`<button class="btn" type="button" data-close>${t('Finished')}</button>` });
    const root = s.root, at = (q) => root.querySelector(q), video = at('video'), canvas = document.createElement('canvas');
    const say = (ok, head, text) => { at('[data-said]').innerHTML = html`<div class="notice ${!ok && 'bad'} flex" style="${ok ? 'background:var(--ok);color:var(--ok-text)' : ''}">${icon(ok ? 'check' : 'warning', 24)}<span class="grow"><b style="display:block">${head}</b>${text}</span></div>`; };
    const stop = () => { clearTimeout(timer); for (const t_ of stream?.getTracks() || []) t_.stop(); stream = null; if (video) video.srcObject = null; };

    async function got(text) {
      text = String(text || '').trim();
      if (!text || busy || over || (many && text === last.text && Date.now() - last.at < 4000)) return;
      busy = true; last = { text, at: Date.now() };
      try {
        const r = onCode ? await onCode(text) : true;
        if (over) return;
        if (r === false) say(false, t('This is not the right code'), t('Please try the other one.'));
        else if (!many) { navigator.vibrate?.(30); out = text; s.close(); }
        else { const m = typeof r === 'string' ? { ok: true, title: r } : r?.title || r?.text ? r : { ok: true, title: t('Done') }; if (m.ok !== false) navigator.vibrate?.(30); say(m.ok !== false, m.title || (m.ok === false ? t('That did not work') : t('Done')), m.text); }
      } catch (e) { if (!(e instanceof ApiError)) console.error(e); if (!over) say(false, t('That did not work'), e instanceof ApiError ? e.message : t('Please try again.')); } finally { busy = false; last.at = Date.now(); }
    }
    async function look() {
      if (over || !stream) return;
      if (!busy && video.readyState >= 2 && document.visibilityState === 'visible') try {
        const side = Math.min(video.videoWidth, video.videoHeight), size = Math.min(640, side), read = await getReader();
        const hit = side && !over && await read(paint(canvas, video, size, size, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side));
        if (hit) await got(hit);
      } catch (e) { console.warn('Scan:', e.message); }
      timer = setTimeout(look, 120);
    }
    async function start() {
      stop(); at('[data-again]').hidden = true; at('[data-view]').hidden = false; at('[data-hint]').textContent = hint;
      let live = null;
      try { live = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } }); } catch (e) {
        if (over) return;
        at('[data-view]').hidden = true; at('[data-again]').hidden = false; at('[data-hint]').textContent = WHY[e.name] || t('The camera did not start. Try again, or choose a photo of the code.'); return;
      }
      if (over) return live.getTracks().forEach((t_) => t_.stop());   // closed while the phone was asking
      stream = live; video.srcObject = live; await video.play().catch(() => {});
      const track = live.getVideoTracks()[0]; track.onended = () => { if (!over && stream === live) at('[data-again]').hidden = false; };
      at('[data-torch]').hidden = !track.getCapabilities?.().torch;
      navigator.mediaDevices.enumerateDevices().then((all) => { if (!over) at('[data-turn]').hidden = all.filter((d) => d.kind === 'videoinput').length < 2; }).catch(() => {});
      clearTimeout(timer); look();
    }
    root.addEventListener('click', async (e) => {
      const hit = (q) => e.target.closest(q), torch = hit('[data-torch]');
      if (hit('[data-again]')) start();
      if (hit('[data-turn]')) { facing = facing === 'user' ? 'environment' : 'user'; start(); }
      if (torch) { const on = torch.getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); torch.setAttribute('aria-pressed', String(on)); torch.querySelector('span').textContent = on ? t('Light off') : t('Light on'); } catch { torch.hidden = true; } }
      if (hit('[data-photo]')) {
        const [f] = await pickPhotos(false); if (!f || over) return;
        try { const text = await readPhoto(f); last.text = ''; if (text) await got(text); else say(false, t('We could not find a code in that photo'), t('Take it closer, with good light, and try again.')); } catch (x) { say(false, t('That did not work'), x instanceof ApiError ? x.message : t('Please choose another photo.')); }
      }
    });
    at('[data-typed]')?.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); const i = e.target.elements.code; last.text = ''; if (i.value.trim()) got(i.value).then(() => { if (!over) i.value = ''; }); else i.focus(); });
    root.addEventListener('close', (e) => { if (e.target !== root) return; over = true; stop(); done(out); });
    if (cam) start();
  });
}
