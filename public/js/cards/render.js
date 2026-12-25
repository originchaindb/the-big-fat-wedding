// Draws a card: the design's picture first, then the words, on a canvas. Used for the preview, the pictures people send and the print file.
import { byId, coloursFor } from './designs.js';
import { contrast, readable } from './motifs.js';
import { ceremonyWords, dateWords, isJoin, rtl, splitNames, timeWords, wordsOf } from './words.js';

export const W = 1080;
export const SIZES = { tall: 1920, short: 1350, print: 1535 };   // print has the shape of A5 paper

// ---------- letters ----------
// Fonts that come with the app, each loaded only when a card needs it. When one does not load, the phone's own letters are used.
const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212', EXT = 'U+0100-02BA, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C4', DEVA = 'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+25CC, U+A830-A839, U+A8E0-A8FF';
// Cormorant's own figures hang below the line and are hard to read in dates, so its figures come from EB Garamond.
const FILES = [
  ['Great Vibes', 'great-vibes-latin', LATIN], ['Great Vibes', 'great-vibes-latin-ext', EXT], ['Cormorant Garamond', 'cormorant-garamond-latin', LATIN.replace('U+0000-00FF', 'U+0000-002F, U+003B-00FF')], ['Cormorant Garamond', 'eb-garamond-digits', 'U+0030-003A'], ['Cormorant Garamond', 'cormorant-garamond-latin-ext', EXT], ['Cinzel', 'cinzel-latin', LATIN], ['Cinzel', 'cinzel-latin-ext', EXT],
  ['Marcellus', 'marcellus-latin', LATIN], ['Marcellus', 'marcellus-latin-ext', EXT],
  ['Tiro Devanagari Hindi', 'tiro-devanagari-hindi-devanagari', DEVA], ['Tiro Kannada', 'tiro-kannada-kannada', 'U+0964-0965, U+0C80-0CF3, U+200C-200D, U+25CC'], ['Tiro Tamil', 'tiro-tamil-tamil', 'U+0B82-0BFA, U+200C-200D, U+25CC'], ['Tiro Telugu', 'tiro-telugu-telugu', 'U+0964-0965, U+0C00-0C7F, U+200C-200D, U+25CC'],
  ['Tiro Gurmukhi', 'tiro-gurmukhi-gurmukhi', 'U+0964-0965, U+0A01-0A76, U+200C-200D, U+25CC'], ['Tiro Bangla', 'tiro-bangla-bengali', 'U+0964-0965, U+0980-09FE, U+200C-200D, U+25CC'], ['Noto Serif Malayalam', 'noto-serif-malayalam-malayalam', 'U+0D00-0D7F, U+200C-200D, U+25CC'],
  ['Noto Serif Gujarati', 'noto-serif-gujarati-gujarati', 'U+0964-0965, U+0A80-0AFF, U+200C-200D, U+25CC'], ['Noto Serif Oriya', 'noto-serif-oriya-oriya', 'U+0964-0965, U+0B01-0B77, U+200C-200D, U+25CC'], ['Noto Nastaliq Urdu', 'noto-nastaliq-urdu-arabic', 'U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC'],
];
let ready = false;
function register() {
  if (ready) return; ready = true;
  for (const [name, file, range] of FILES) document.fonts.add(new FontFace(name, `url(${new URL(`./fonts/${file}.woff2`, import.meta.url)}) format("woff2")`, { unicodeRange: range, display: 'swap' }));
}
const SCRIPTS = [[/[\u0900-\u097F]/, 'Tiro Devanagari Hindi', 0.98], [/[\u0C80-\u0CFF]/, 'Tiro Kannada', 0.96], [/[\u0B80-\u0BFF]/, 'Tiro Tamil', 0.84], [/[\u0C00-\u0C7F]/, 'Tiro Telugu', 0.92], [/[\u0D00-\u0D7F]/, 'Noto Serif Malayalam', 0.8], [/[\u0A80-\u0AFF]/, 'Noto Serif Gujarati', 0.88], [/[\u0A00-\u0A7F]/, 'Tiro Gurmukhi', 0.98], [/[\u0980-\u09FF]/, 'Tiro Bangla', 0.96], [/[\u0B00-\u0B7F]/, 'Noto Serif Oriya', 0.88], [/[\u0600-\u06FF\uFB50-\uFEFC]/, 'Noto Nastaliq Urdu', 0.88]];
const ROLE = { vibes: ['Great Vibes', 1.24], cormorant: ['Cormorant Garamond', 1.12], cinzel: ['Cinzel', 0.86], marcellus: ['Marcellus', 0.92], anek: ['Anek Latin', 1] };
// The font for these words in this role, and how much to scale it so every script looks the same size.
function face(text, role, weight = 400) {
  const [name, k] = ROLE[role], s = SCRIPTS.find(([re]) => re.test(text));
  const stack = [...new Set([...(s ? [s[1]] : []), name, 'Cormorant Garamond', 'Tiro Devanagari Hindi'])].map((f) => `"${f}"`).join(',');
  return { stack: `${stack},"Noto Serif",serif`, k: s ? s[2] : k, weight: role === 'anek' && !s ? weight : 400, script: !!s };
}
const fontOf = (f, size) => `${f.weight} ${(size * f.k).toFixed(1)}px ${f.stack}`;

// ---------- lines ----------
const parts = (word) => (Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)].map((s) => s.segment) : [...word]);
// Breaks words into lines no wider than max, with lines of about equal length.
function wrap(g, text, max) {
  const flow = (w) => {
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (let word of para.trim().split(/\s+/)) {
        if (g.measureText(word).width > w) { let bit = ''; for (const c of parts(word)) { if (bit && g.measureText(bit + c).width > w) { if (line) { out.push(line); line = ''; } out.push(bit); bit = c; } else bit += c; } word = bit; }
        const next = line ? `${line} ${word}` : word;
        if (line && g.measureText(next).width > w) { out.push(line); line = word; } else line = next;
      }
      if (line) out.push(line);
    }
    return out;
  };
  const full = flow(max); if (full.length < 2) return full;
  let lo = Math.min(max, Math.max(max * 0.5, ...text.trim().split(/\s+/).map((x) => g.measureText(x).width + 1))), hi = max;   // never narrower than the longest word
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (flow(mid).length > full.length) lo = mid; else hi = mid; }
  return flow(hi);
}

// ---------- the parts of a card, from top to bottom ----------
// { text, role, size, color, weight, gap (space above), caps, big, lead } or { rule } or { photo }
// o.beside: names on one line. o.grid: ceremonies two by two. Both are for cards with a lot to say.
function blocks(card, d, c, o) {
  const F = d.fonts, out = [], lang = card.language || 'English', push = (b) => { if (b.photo || b.rule || String(b.text || '').trim()) out.push(b); };
  const ground = c.ground || c.paper, ink = readable(c.ink, ground, 7), main = readable(c.main, ground, 4.5), gold = readable(c.accent || c.gold, ground, 4.5);
  const top = String(card.heading || '').trim().split('\n').map((x) => x.trim()).filter(Boolean), first = top.length > 1 ? top.shift() : '';
  push({ text: first, role: F.body, size: 38, color: gold, gap: 0 });
  if (o.photo) push({ photo: true, gap: 26, size: 330 });
  if (o.guest) push({ text: wordsOf(lang).dear.replace('{n}', o.guest), role: F.body, size: 44, color: main, gap: 20 });
  const loud = card.type === 'thank you' || card.type === 'update';
  push({ text: top.join('\n'), role: loud ? F.names : F.body, size: loud ? 92 : 40, color: loud ? main : ink, gap: 22, caps: !loud && F.caps });
  push({ text: card.families, role: F.body, size: 40, color: ink, gap: 16 });
  const three = splitNames(card.names || o.couple, lang), rowsOf = three.split('\n').map((x) => x.trim()).filter(Boolean), side = o.beside && rowsOf.length === 3 && isJoin(rowsOf[1]);
  push({ names: side ? rowsOf.join(' ') : three, one: side, text: card.names || o.couple, role: F.names, size: loud ? 78 : 138, color: loud ? ink : main, join: gold, gap: 40 });
  push({ text: card.words, role: F.body, size: 40, color: ink, gap: 30 });
  const rows = o.rows || [];
  if (rows.length) {
    push({ rule: true, color: gold, gap: 30, size: 26 });
    const place = rows.length > 1 && rows[0].venue && rows.every((r) => r.venue === rows[0].venue) ? rows[0].venue : '';
    if (rows.length === 1) {
      const r = rows[0];
      push({ text: ceremonyWords(r.name, lang), role: F.body, size: 44, color: main, gap: 24, caps: F.caps });
      push({ text: dateWords(r.date, lang), role: F.date || F.body, size: 56, color: ink, gap: 10 });
      push({ text: timeWords(r.time, lang), role: F.body, size: 46, color: ink, gap: 8 });
      push({ text: r.venue, role: F.body, size: 42, color: ink, gap: 10 });
    } else {
      const years = new Set(rows.map((r) => (r.date || '').slice(0, 4)).filter(Boolean)), many = rows.length > 5;
      const cells = rows.map((r, i) => [
        { text: ceremonyWords(r.name, lang), role: F.body, size: 44, color: main, gap: 0, weight: 700 },
        { text: [dateWords(r.date, lang, { year: years.size > 1 || i === rows.length - 1 }), timeWords(r.time, lang)].filter(Boolean).join(o.grid ? '\n' : rtl(lang) ? '، ' : ', '), role: F.body, size: 39, color: ink, gap: 2 },
        ...(place ? [] : [{ text: r.venue, role: F.body, size: 35, color: ink, gap: 0 }]),
      ].filter((b) => String(b.text || '').trim()));
      if (o.grid) push({ grid: cells, rtl: rtl(lang), rule: false, text: cells.flat().map((b) => b.text).join(' '), role: F.body, gap: 22 });
      else cells.forEach((cell, i) => cell.forEach((b, j) => push(j ? b : { ...b, gap: i ? (many ? 16 : 22) : 22 })));
      push({ text: place, role: F.body, size: 42, color: main, gap: 26 });
    }
  }
  push({ text: card.footer, role: F.body, size: 37, color: gold, gap: 30 });
  if (out[0]) out[0].gap = 0;
  return out;
}

// Measures everything at scale s. Every line keeps room for the tallest and deepest letter in it, so nothing is cut or touches.
function layout(g, list, w, s, loose, nw = w) {
  let y = 0, small = 99; const draw = [];
  const line = (text, f, size, color, more = {}) => {
    g.font = fontOf(f, size); const m = g.measureText(text), up = Math.max(m.actualBoundingBoxAscent, size * 0.6), low = Math.max(m.actualBoundingBoxDescent, size * 0.16);
    y += up; draw.push({ text, font: g.font, color, y, width: m.width, size, ...more }); y += low + size * 0.13;
  };
  for (const b of list) {
    y += b.gap * s * loose;
    if (b.rule) { draw.push({ rule: true, y: y + (b.size * s) / 2, size: b.size * s, color: b.color }); y += b.size * s; continue; }
    if (b.photo) { const h = b.size * s; draw.push({ photo: true, y, h }); y += h * 1.07; continue; }
    if (b.grid) {
      const half = w / 2 - 22 * s;
      for (let i = 0; i < b.grid.length; i += 2) {
        const pair = b.grid.slice(i, i + 2).map((cell) => layout(g, cell, b.grid.length - i === 1 ? w : half, s, 1)), tall = Math.max(...pair.map((p) => p.height));
        pair.forEach((p, j) => { small = Math.min(small, p.small); for (const q of p.draw) draw.push({ ...q, y: y + q.y, dx: pair.length < 2 ? 0 : (j ? 1 : -1) * (b.rtl ? -1 : 1) * (w / 4 + 11 * s) }); });
        y += tall + (i + 2 < b.grid.length ? 26 * s * loose : 0);
      }
      continue;
    }
    if (b.names) {
      const rows = b.names.split('\n').map((x) => x.trim()).filter(Boolean), people = rows.filter((r) => !isJoin(r)), k = rows.length > 1 || b.size < 100 ? 1 : 1.05;
      let size = b.size * s * k;
      const fit = (t) => { const f = face(t, b.role); g.font = fontOf(f, size); return (b.one ? nw : w) / g.measureText(t).width; };
      const least = Math.min(1, ...people.map(fit)); size *= Math.max(least, b.one ? 0.4 : 0.62);
      if (!b.one) size *= Math.max(0.5, Math.min(1, ...people.flatMap((r) => r.split(/\s+/)).map(fit)) * 0.995);   // the longest word stays whole
      for (const r of rows) {
        const f = face(r, isJoin(r) ? (b.role === 'vibes' ? 'vibes' : 'cormorant') : b.role);
        if (isJoin(r) && rows.length > 1) line(r, f, size * 0.46, b.join, { wings: true });
        else { g.font = fontOf(f, size); for (const t of wrap(g, r, w)) line(t, f, size, b.color); }
      }
      continue;
    }
    const f = face(b.text, b.caps && !SCRIPTS.some(([re]) => re.test(b.text)) ? 'cinzel' : b.role, b.weight || (b.size > 50 ? 700 : 550)), full = b.size * s; g.font = fontOf(f, full);
    const size = full * Math.max(0.6, Math.min(1, (w * 0.995) / Math.max(1, ...b.text.trim().split(/\s+/).map((x) => g.measureText(x).width))));
    small = Math.min(small, size); g.font = fontOf(f, size);
    for (const t of wrap(g, b.text.trim(), w)) line(t, f, size, b.color);
  }
  return { height: y, draw, small };
}
const TIGHT = 21;   // letters smaller than this on a 1080 wide card are hard to read on a phone
function place(g, card, d, c, H, o) {
  const a = d.area(H), room = a.bottom - a.top;
  let best = null, list;
  // The plain arrangement is the most beautiful, so the closer ones are used only when the words would be too small.
  for (const way of [{}, { beside: true }, ...((o.rows || []).length > 2 ? [{ grid: true }, { grid: true, beside: true }] : [])]) {
    const tryList = blocks(card, d, c, { ...o, ...way }); let got = null;
    for (let s = H > 1700 ? 1.24 : 1.1; s > 0.3; s -= 0.03) { got = layout(g, tryList, a.w, s, 1, a.nw); if (got.height <= room) { got.s = s; break; } }
    if (!best || (got.s || 0) > (best.s || 0) + 0.02) { best = got; list = tryList; }
    if (best.s >= 0.68) break;
  }
  // Spare room becomes air between the parts, up to a point; the rest is shared above and below.
  if (best.s) for (let k = 2.1; k > 1; k -= 0.1) { const more = layout(g, list, a.w, best.s, k, a.nw); if (more.height <= room * 0.97) { best = { ...more, s: best.s }; break; } }
  return { ...best, area: a, y0: a.top + Math.max(0, room - best.height) * (d.lift ?? 0.5), crowded: !best.s || best.small < TIGHT };
}

// ---------- drawing ----------
const pictures = new Map();
function background(d, H, c) {
  const key = `${d.id}|${H}|${JSON.stringify(c)}`;
  if (!pictures.has(key)) {
    if (pictures.size > 40) pictures.delete(pictures.keys().next().value);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${d.art(H, c)}</svg>`;
    pictures.set(key, new Promise((ok, no) => { const i = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(url), 20000); }; i.onerror = () => { pictures.delete(key); no(new Error('The drawing did not load')); }; i.src = url; }));
  }
  return pictures.get(key);
}
function framePhoto(g, img, cx, y, h, d, c) {
  const kind = d.photo || 'round', w = kind === 'round' ? h : h * 0.8, iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const path = (k) => { const x = cx - w / 2 - k, t = y - k, ww = w + k * 2, hh = h + k * 2, r = ww / 2; g.beginPath(); if (kind === 'round') g.arc(cx, y + h / 2, h / 2 + k, 0, 7); else if (kind === 'arch') { g.moveTo(x, t + hh); g.lineTo(x, t + r); g.arc(cx, t + r, r, Math.PI, 0); g.lineTo(x + ww, t + hh); g.closePath(); } else { g.moveTo(x, t + hh); g.lineTo(x, t + r * 0.95); g.bezierCurveTo(x, t + r * 0.4, cx - r * 0.5, t + r * 0.22, cx, t); g.bezierCurveTo(cx + r * 0.5, t + r * 0.22, x + ww, t + r * 0.4, x + ww, t + r * 0.95); g.lineTo(x + ww, t + hh); g.closePath(); } };
  path(-1); g.fillStyle = c.gold; g.save(); path(0); g.clip();
  const k = Math.max(w / iw, h / ih); g.drawImage(img, cx - (iw * k) / 2, y - (ih * k - h) * 0.32, iw * k, ih * k); g.restore();
  g.strokeStyle = c.gold; g.lineWidth = h * 0.022; path(h * 0.011); g.stroke(); g.lineWidth = h * 0.007; path(h * 0.045); g.stroke();
}
function rule(g, cx, y, size, color) {
  g.fillStyle = g.strokeStyle = color; g.lineWidth = Math.max(1.5, size * 0.07);
  for (const q of [-1, 1]) { g.beginPath(); g.moveTo(cx + q * size * 1.5, y); g.lineTo(cx + q * size * 6, y); g.stroke(); g.beginPath(); g.arc(cx + q * size * 6.2, y, size * 0.12, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + q * size * 0.78, y, size * 0.42, size * 0.17, 0, 0, 7); g.fill(); }
  g.beginPath(); g.moveTo(cx, y - size * 0.42); g.quadraticCurveTo(cx + size * 0.26, y, cx, y + size * 0.42); g.quadraticCurveTo(cx - size * 0.26, y, cx, y - size * 0.42); g.fill();
}
const fontsFor = (list) => { const need = new Map(); for (const b of list) for (const t of String(b.text || '').split('\n')) for (const role of new Set([b.role, 'cormorant', ...(b.caps ? ['cinzel'] : [])])) if (t && role) { const f = face(t, role, b.weight || 700); for (const one of f.stack.split(',').filter((x) => x[0] === '"')) need.set(`${f.weight} 40px ${one}|${one}`, (need.get(`${f.weight} 40px ${one}|${one}`) || '') + t); } return need; };

// card: the saved choices. o: { size, scale, rows, guest, photo (a loaded picture), theme }
// Answers with { canvas, crowded }. canvas: draws into this one, or makes a new one.
export async function drawCard(card, { size = 'tall', scale = 1, canvas, stale, ...o } = {}) {
  register();
  const d = byId(card.design), c = coloursFor(d, card.colours, o.theme), H = SIZES[size] || SIZES.tall, picture = await background(d, H, c), look = blocks(card, d, c, o);
  // Letters that do not arrive in a few seconds are not waited for.
  await Promise.race([Promise.all([...fontsFor(look)].map(([k, t]) => document.fonts.load(k.split('|')[0], t).catch(() => {}))), new Promise((done) => setTimeout(done, 6000))]);
  if (stale?.()) return null;
  const to = canvas || document.createElement('canvas'); to.width = Math.round(W * scale); to.height = Math.round(H * scale);
  const g = to.getContext('2d'); g.scale(scale, scale); g.drawImage(picture, 0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.direction = rtl(card.language) ? 'rtl' : 'ltr';
  const at = place(g, card, d, c, H, o), cx = at.area.cx ?? W / 2;
  for (const q of at.draw) {
    const y = at.y0 + q.y;
    if (q.rule) rule(g, cx, y, q.size, q.color);
    else if (q.photo) framePhoto(g, o.photo, cx, y, q.h, d, c);
    else {
      g.font = q.font; g.fillStyle = q.color; g.direction = /[\u0590-\u08ff]/.test(q.text) ? 'rtl' : 'ltr'; g.fillText(q.text, cx + (q.dx || 0), y);
      if (q.wings) { g.strokeStyle = q.color; g.lineWidth = 2.5; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * (q.width / 2 + q.size * 0.4), y - q.size * 0.24); g.lineTo(cx + s * (q.width / 2 + q.size * 0.4 + 90), y - q.size * 0.24); g.stroke(); } }
    }
  }
  return { canvas: to, crowded: at.crowded, scale: at.s || 0, contrast: contrast(readable(c.ink, c.ground || c.paper, 7), c.ground || c.paper) };
}

// ---------- files ----------
const blobOf = (canvas, type, q) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made'))), type, q));
export async function cardPng(card, o) { return blobOf((await drawCard(card, o)).canvas, 'image/png'); }
// A smaller file for email: JPEG, always under `most` bytes.
export async function cardJpeg(card, o, most = 640e3) { const { canvas } = await drawCard(card, o); for (let q = 0.9; q > 0.3; q -= 0.1) { const b = await blobOf(canvas, 'image/jpeg', q); if (b.size <= most) return b; } throw new Error('The picture is too big'); }
// One A5 page, 300 dots an inch: a very small PDF file written by hand around one JPEG.
export async function cardPdf(card, o) {
  const { canvas } = await drawCard(card, { ...o, size: 'print', scale: 1748 / W }), jpeg = new Uint8Array(await (await blobOf(canvas, 'image/jpeg', 0.94)).arrayBuffer());
  const enc = new TextEncoder(), out = [], marks = []; let at = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); at += b.length; }, obj = (i, head, body) => { marks[i] = at; put(`${i} 0 obj\n${head}\n`); if (body) { put('stream\n'); put(body); put('\nendstream\n'); } put('endobj\n'); };
  const w = 419.53, h = 595.28, page = `q ${w} 0 0 ${h} 0 0 cm /Card Do Q`;
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Card 5 0 R >> >> /Contents 4 0 R >>`);
  obj(4, `<< /Length ${page.length} >>`, page); obj(5, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const start = at; put(`xref\n0 6\n0000000000 65535 f \n${marks.slice(1).map((m) => `${String(m).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
}
