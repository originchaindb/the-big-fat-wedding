// The pieces the wedding cards are drawn from. Every function gives an SVG string made only from numbers and checked colours.
// Shapes are drawn around their own middle or foot, then placed with at(x, y, size, shape, turn).
const HEX = /^#[0-9a-f]{6}$/i, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
export const light = (a, t) => mix(a, '#ffffff', t), dark = (a, t) => mix(a, '#12040c', t), okHex = (h) => HEX.test(h || '');
export const lum = (h) => { const [r, g, b] = rgb(h).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// The colour itself when it can be read on the ground, or the nearest shade of it that can.
export function readable(c, ground, need = 4.5) { const to = lum(ground) > 0.3 ? '#1a0610' : '#fffaf0'; for (let t = 0; t <= 1; t += 0.08) { const m = mix(c, to, t); if (contrast(m, ground) >= need) return m; } return to; }

export const n = (v) => +(+v).toFixed(1);
export const P = (d, fill = 'none', more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
export const L = (d, stroke, w = 2, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const C = (x, y, r, fill, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${more}/>`;
export const R = (x, y, w, h, fill, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" ${more}/>`;
export const E = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${more}/>`;
export const at = (x, y, s, inner, turn = 0) => `<g transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${n(turn)})` : ''} scale(${Array.isArray(s) ? s.join(' ') : s})">${inner}</g>`;
export const times = (k, fn) => Array.from({ length: Math.max(0, Math.round(k)) }, (_, i) => fn(i)).join('');
export const turnBy = (k, fn, from = 0) => times(k, (i) => `<g transform="rotate(${n(from + (360 / k) * i)})">${typeof fn === 'function' ? fn(i) : fn}</g>`);
export const both = (inner, W = 1080) => inner + `<g transform="translate(${W} 0) scale(-1 1)">${inner}</g>`;
export const faint = (o, inner) => `<g opacity="${o}">${inner}</g>`;
export const def = (id, inner) => `<g id="${id}">${inner}</g>`, use = (id, x, y, s = 1, turn = 0) => `<use href="#${id}" transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${n(turn)})` : ''} scale(${Array.isArray(s) ? s.join(' ') : s})"/>`;
const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('');
export const down = (id, list) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(list)}</linearGradient>`;
export const glow = (id, list, cx = 0.5, cy = 0.5, r = 0.5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;
// Gold leaf: bands of light and dark that run across the whole card, so every gold line catches the light in one direction.
export const foil = (id, g) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="420" y2="300" spreadMethod="reflect">${stops([[0, dark(g, 0.22)], [0.35, g], [0.55, light(g, 0.55)], [0.75, g], [1, dark(g, 0.12)]])}</linearGradient>`;
let seed = 7; export const reseed = (s = 7) => { seed = s; }; export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };

// ---------- flowers and leaves ----------
export const petal = (w, h) => `M0 0C${n(-w)} ${n(-h * 0.3)} ${n(-w * 0.78)} ${n(-h * 0.8)} 0 ${n(-h)}C${n(w * 0.78)} ${n(-h * 0.8)} ${n(w)} ${n(-h * 0.3)} 0 0z`;
export const round = (w, h) => `M0 0C${n(-w * 0.9)} ${n(-h * 0.25)} ${n(-w * 1.05)} ${n(-h)} ${n(-w * 0.12)} ${n(-h)}Q0 ${n(-h * 0.9)} ${n(w * 0.12)} ${n(-h)}C${n(w * 1.05)} ${n(-h)} ${n(w * 0.9)} ${n(-h * 0.25)} 0 0z`;
const spin = (a, inner) => `<g transform="rotate(${a})">${inner}</g>`;

// ---------- fine line ornament, as on a printed card. Everything takes the ink it is drawn with; ground hides what lies behind ----------
export const seg = (x1, y1, x2, y2, col, w = 2) => L(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, col, w);
export const box = (x, y, w, h, col, lw = 2, r = 0) => R(x, y, w, h, 'none', `rx="${r}" stroke="${col}" stroke-width="${lw}"`);
export const dia = (r, q = r) => `M0 ${n(-q)}L${n(r)} 0L0 ${n(q)}L${n(-r)} 0z`;
// A kolam drawn as the hand draws it: one line that loops around a diamond of dots. size: dots from the middle to a corner.
export function kolam(size, cell, col, w = 3) {
  const has = (i, j) => Math.abs(i) + Math.abs(j) <= size, D = [[0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]], T = [[-1, 1], [-1, -1], [1, -1], [1, 1]], B = [[-1, -1], [1, -1], [1, 1], [-1, 1]];   // where a line leaves and enters each side of a dot
  let d = '', dots = '';
  for (let i = -size; i <= size; i++) for (let j = -size; j <= size; j++) {
    if (!has(i, j)) continue;
    dots += C(i * cell, j * cell, w * 1.25, col);
    const on = D.map(([x, y], q) => (has(i + x * 2, j + y * 2) ? q : -1)).filter((q) => q >= 0), pt = (q, [x, y], k) => `${n((i + D[q][0] + x * k) * cell)} ${n((j + D[q][1] + y * k) * cell)}`;
    on.forEach((q, a) => { const to = on[(a + 1) % on.length], k = [0, 0.16, 0.46, 0.86, 1.08][(to - q + 4) % 4 || 4]; d += `M${pt(q, T[q], 0)}C${pt(q, T[q], k)} ${pt(to, B[to], k)} ${pt(to, B[to], 0)}`; });
  }
  return L(d, col, w) + dots;
}
// Rings of petals in outline: rings = [[how many, width, length, start, 'round'?, turn?], …]
export const rings = (list, col, w = 2, ground = 'none') => list.map(([k, a, b, r0, kind, from = 0]) => turnBy(k, `<g transform="translate(0 ${-r0})">${P(kind === 'round' ? round(a, b) : petal(a, b), ground, `stroke="${col}" stroke-width="${w}" stroke-linejoin="round"`)}</g>`, from)).join('');
// A leaf, a bud and an open flower, each standing on its foot.
export const leafLine = (w, h, col, lw = 2, ground = 'none') => P(petal(w, h), ground, `stroke="${col}" stroke-width="${lw}" stroke-linejoin="round"`) + L(`M0 0V${n(-h * 0.78)}`, col, lw * 0.7);
export const budLine = (s, col, lw = 2, ground = 'none') => [-24, 24, 0].map((a) => spin(a, P(petal(s * 0.24, s * (a ? 0.84 : 1)), ground, `stroke="${col}" stroke-width="${lw}" stroke-linejoin="round"`))).join('');
// Seen from above, with a notch in each petal and fine stamens.
export const bloomLine = (r, col, lw = 2, ground = 'none', k = 5) => turnBy(k, P(round(r * 0.48, r), ground, `stroke="${col}" stroke-width="${lw}" stroke-linejoin="round"`) + L(`M0 ${n(-r * 0.42)}V${n(-r * 0.74)}M${n(-r * 0.1)} ${n(-r * 0.42)}L${n(-r * 0.16)} ${n(-r * 0.66)}M${n(r * 0.1)} ${n(-r * 0.42)}L${n(r * 0.16)} ${n(-r * 0.66)}`, col, lw * 0.6)) + turnBy(k, seg(0, 0, 0, -r * 0.34, col, lw * 0.7) + C(0, -r * 0.36, lw * 1.1, col), 180 / k) + C(0, 0, r * 0.12, ground === 'none' ? col : ground, `stroke="${col}" stroke-width="${lw}"`);
// Two rows of petals, for the large flower of a spray.
export const roseLine = (r, col, lw = 2, ground = 'none') => rings([[8, r * 0.4, r, 0, 'round']], col, lw, ground) + rings([[8, r * 0.32, r * 0.74, 0, 'round', 22.5], [6, r * 0.26, r * 0.5, 0, 'round']], col, lw * 0.85, ground) + turnBy(10, seg(0, 0, 0, -r * 0.2, col, lw * 0.6) + C(0, -r * 0.22, lw, col)) + C(0, 0, r * 0.07, col);
// A lotus from the side in outline, about 230 wide and 130 tall.
export function lotusLine(col, lw = 2, ground = 'none') {
  const p = (a, w, h) => spin(a, P(petal(w, h), ground, `stroke="${col}" stroke-width="${lw}" stroke-linejoin="round"`) + L(`M0 ${n(-h * 0.3)}V${n(-h * 0.78)}`, col, lw * 0.6));
  return [[-80, 23, 106], [80, 23, 106], [-60, 27, 118], [60, 27, 118], [-40, 30, 124], [40, 30, 124], [-20, 32, 130], [20, 32, 130], [0, 34, 136], [-48, 30, 88], [48, 30, 88], [-25, 33, 98], [25, 33, 98], [0, 36, 104]].map((q) => p(...q)).join('');
}
// The flowering plant of Mughal borders, standing on its foot, about 170 wide and h tall.
export function plantLine(h, col, lw = 2, ground = 'none') {
  const y = (t) => n(-h * t), lf = (x, t, s, a) => at(x, -h * t, 1, leafLine(h * 0.05 * s, h * 0.24 * s, col, lw, ground), a);
  return L(`M0 0C${n(h * 0.02)} ${y(0.3)} ${n(-h * 0.02)} ${y(0.5)} 0 ${y(0.78)}M0 ${y(0.22)}C${n(-h * 0.12)} ${y(0.3)} ${n(-h * 0.2)} ${y(0.4)} ${n(-h * 0.21)} ${y(0.54)}M0 ${y(0.22)}C${n(h * 0.12)} ${y(0.3)} ${n(h * 0.2)} ${y(0.4)} ${n(h * 0.21)} ${y(0.54)}`, col, lw)
    + lf(0, 0.03, 1.1, -58) + lf(0, 0.03, 1.1, 58) + lf(0, 0.1, 0.8, -30) + lf(0, 0.1, 0.8, 30) + lf(-h * 0.13, 0.32, 0.55, -78) + lf(h * 0.13, 0.32, 0.55, 78) + lf(0, 0.44, 0.62, -42) + lf(0, 0.44, 0.62, 42) + lf(0, 0.6, 0.42, -44) + lf(0, 0.6, 0.42, 44)
    + at(-h * 0.21, -h * 0.53, 1, budLine(h * 0.17, col, lw, ground), -8) + at(h * 0.21, -h * 0.53, 1, budLine(h * 0.17, col, lw, ground), 8) + at(0, -h * 0.86, 1, bloomLine(h * 0.13, col, lw, ground, 6));
}
// A running vine along x: k waves of step wide, with a flower in one curve and a bud in the next.
export function vineLine(k, step, amp, col, lw = 2, ground = 'none') {
  let d = 'M0 0', on = '';
  for (let i = 0; i < k; i++) {
    const s = i % 2 ? 1 : -1, x = i * step, mx = x + step / 2;
    d += `C${n(x + step * 0.28)} ${n(s * amp * 1.3)} ${n(x + step * 0.72)} ${n(s * amp * 1.3)} ${n(x + step)} 0`;
    on += at(x + step * 0.1, s * amp * 0.44, 1, leafLine(amp * 0.17, amp * 0.72, col, lw, ground), s > 0 ? 62 : 118) + at(x + step * 0.9, s * amp * 0.44, 1, leafLine(amp * 0.17, amp * 0.72, col, lw, ground), s > 0 ? -62 : -118)
      + (i % 2 ? at(mx, amp * 0.02, 1, bloomLine(amp * 0.56, col, lw, ground)) : L(`M${n(mx)} ${n(s * amp * 0.98)}V${n(amp * 0.05)}`, col, lw) + at(mx, amp * 0.08, 1, budLine(amp * 0.62, col, lw, ground), 180));
  }
  return L(d, col, lw) + on;
}
// A leafy branch that bends, for the corners of a garden card.
export function branchLine(len, bend, k, col, lw = 2, ground = 'none', [lw_, lh] = [13, 58]) {
  const p = (t) => [2 * (1 - t) * t * bend * 0.2 + t * t * bend, -len * t]; let out = L(`M0 0Q${n(bend * 0.2)} ${n(-len / 2)} ${n(bend)} ${-len}`, col, lw);
  for (let i = 1; i <= k; i++) { const t = i / (k + 0.4), [x, y] = p(t), s = 1.08 - t * 0.45, a = (Math.atan2(bend * (0.4 + 1.6 * t), len) * 180) / Math.PI; for (const q of [-1, 1]) out += at(x, y, s, leafLine(lw_, lh, col, lw, ground), a + q * 48); }
  return out + at(bend, -len, 0.62, leafLine(lw_, lh, col, lw, ground), (Math.atan2(bend * 2, len) * 180) / Math.PI);
}
// The leaf of the bodhi tree, with its long tip.
export const bodhiLine = (col, lw = 2, ground = 'none') => P('M0 0C-16-14-62-14-62-54C-62-92-24-104-8-126Q-2-140 0-172Q2-140 8-126C24-104 62-92 62-54C62-14 16-14 0 0z', ground, `stroke="${col}" stroke-width="${lw}" stroke-linejoin="round"`) + L('M0 30V-150M0-18Q-26-26-46-50M0-18Q26-26 46-50M0-42Q-22-54-42-76M0-42Q22-54 42-76M0-70Q-14-82-24-98M0-70Q14-82 24-98', col, lw * 0.7);

// ---------- cloth ----------
// Woven silk: folds of light, a small woven repeat and the threads. base, deep, sheen: three tones of one colour. zari: the metal thread.
export const silkDefs = (H, { base, deep, sheen, zari }, buti = 1) => `<linearGradient id="fold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1080" y2="${n(H * 0.3)}">${[[0, deep], [0.16, base], [0.3, sheen], [0.43, base], [0.56, deep], [0.7, sheen], [0.84, base], [1, deep]].map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>
  <pattern id="buti" width="72" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">${P('M36 21l6 15-6 15-6-15zM21 36l15-6 15 6-15 6z', zari, `opacity="${0.5 * buti}"`)}${[[0, 0], [72, 0], [0, 72], [72, 72]].map(([x, y]) => C(x, y, 2.3, zari, `opacity="${0.55 * buti}"`)).join('')}</pattern>
  <pattern id="thread" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 1h6M0 4h6" stroke="#000" stroke-opacity=".09" stroke-width="1.2"/></pattern>`;
export const silk = (x, y, w, h, buti = true) => R(x, y, w, h, 'url(#fold)') + (buti ? R(x, y, w, h, 'url(#buti)') : '') + R(x, y, w, h, 'url(#thread)');
// A woven gold border 88 tall across w, from its top edge.
export function zariLine(w, col, tile = 60, lw = 2.6) {
  const k = Math.round(w / tile), t = w / k;
  return [0, 8, 80, 88].map((y) => seg(0, y, w, y, col, lw)).join('') + times(k, (i) => at((i + 0.5) * t, 44, 1, L(dia(20, 27), col, lw) + P(dia(9.5, 13), col))) + times(k + 1, (i) => seg(i * t, 28, i * t, 60, col, lw));
}
// Hand-made paper: a very soft grain, only seen close by.
export const paperDefs = (c) => `<pattern id="grain" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 2h9M0 6.5h9M3 0v9M7.500 0v9" stroke="${c}" stroke-opacity=".035" stroke-width="1"/></pattern>`;
export const paper = (H, fill, x = 0, y = 0, w = 1080, h = H) => R(x, y, w, h, fill) + R(x, y, w, h, 'url(#grain)');

// ---------- arches ----------
export const arch = (x, y, w, h, kind = 'round') => {
  const r = w / 2, x2 = x + w, cx = x + r, b = y + h;
  if (kind === 'point') { const t = y + r * 1.02; return `M${x} ${b}V${n(t)}C${x} ${n(y + r * 0.42)} ${n(x + r * 0.58)} ${n(y + r * 0.26)} ${cx} ${y}C${n(x2 - r * 0.58)} ${n(y + r * 0.26)} ${x2} ${n(y + r * 0.42)} ${x2} ${n(t)}V${b}z`; }
  if (kind === 'lancet') { const t = y + r * 1.25; return `M${x} ${b}V${n(t)}C${x} ${n(y + r * 0.7)} ${n(x + r * 0.5)} ${n(y + r * 0.2)} ${cx} ${y}C${n(x2 - r * 0.5)} ${n(y + r * 0.2)} ${x2} ${n(y + r * 0.7)} ${x2} ${n(t)}V${b}z`; }
  if (kind === 'foil') {   // many-lobed Mughal arch
    const t = y + r * 0.96, half = [[0, 0], [0.05, -0.27], [0.17, -0.47], [0.34, -0.64], [0.56, -0.78], [0.8, -0.87]].map(([a, d]) => [x + r * a, t + r * d]), a = (p, q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); return `A${n(d * 0.56)} ${n(d * 0.56)} 0 0 1 ${n(q[0])} ${n(q[1])}`; };
    const m = half.map(([px, py]) => [x2 - (px - x), py]).reverse();
    return `M${x} ${b}V${n(t)}${half.slice(1).map((q, i) => a(half[i], q)).join('')}Q${n(cx - r * 0.06)} ${n(y + r * 0.05)} ${cx} ${n(y - r * 0.05)}Q${n(cx + r * 0.06)} ${n(y + r * 0.05)} ${n(m[0][0])} ${n(m[0][1])}${m.slice(1).map((q, i) => a(m[i], q)).join('')}V${b}z`;
  }
  return `M${x} ${b}V${n(y + r)}a${r} ${r} 0 0 1 ${w} 0V${b}z`;
};
export const crescent = (r, fill) => P(`M${n(r * 0.42)} ${n(-r * 0.9)}A${r} ${r} 0 1 0 ${n(r * 0.42)} ${n(r * 0.9)}A${n(r * 0.8)} ${n(r * 0.8)} 0 1 1 ${n(r * 0.42)} ${n(-r * 0.9)}z`, fill);
export const star = (r, k, inner, fill, more) => P(`M${Array.from({ length: k * 2 }, (_, i) => { const a = (Math.PI / k) * i - Math.PI / 2, q = i % 2 ? r * inner : r; return `${n(q * Math.cos(a))} ${n(q * Math.sin(a))}`; }).join('L')}z`, fill, more);
// Jaali: a pierced screen of eight-pointed stars, for <pattern>.
export const girih = (id, T, line, w) => { const r = T / 2, q = r * 0.4142; return `<pattern id="${id}" width="${T}" height="${T}" patternUnits="userSpaceOnUse">${at(r, r, 1, star(r, 8, 0.7654, 'none', `stroke="${line}" stroke-width="${w}"`) + star(r * 0.5, 8, 0.7654, 'none', `stroke="${line}" stroke-width="${w * 0.8}"`)) + L(`M0 ${n(q)}L${n(q)} 0M${n(T - q)} 0L${T} ${n(q)}M0 ${n(T - q)}L${n(q)} ${T}M${n(T - q)} ${T}L${T} ${n(T - q)}`, line, w * 0.8)}</pattern>`; };
