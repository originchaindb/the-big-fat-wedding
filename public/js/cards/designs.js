// The card designs, in the manner of good printed cards: hand-made paper or woven silk, one or two inks, fine line ornament and room for the words.
// Each is made for a width of 1080 and any height from 1350 (short) to 1920 (tall).
//   art(H, c) → SVG inside a 1080 x H picture.   area(H) → where the words go: { top, bottom, w, cx?, nw? }; nw: room for both names on one line.
//   fonts: names, body, caps (small capitals for English headings).   photo: the shape of a couple photo.
//   colours: [[id, name, colours], …]. paper is behind the words, ink and main are for the words, gold is the metal ink, deep the ground around, leaf the second ink.
//   for: faiths and regions it suits, so the right ones come first. dark: the words stand on a dark ground.
import { word } from '../i18n.js';
import * as m from './motifs.js';

const { P, L, C, R, at, times, turnBy, both, faint, def, use, down, foil, mix, light, dark, box, seg, dia, paper, paperDefs, silk, silkDefs, zariLine } = m, W = 1080;
const u = (H, a, b) => a + (b - a) * Math.max(0, Math.min(1, (H - 1350) / 570));   // a on the short card, b on the tall one
const defs = (...x) => `<defs>${x.join('')}</defs>`, G = 'url(#g)';
const flip = (H, inner) => `<g transform="translate(0 ${H}) scale(1 -1)">${inner}</g>`, four = (H, inner) => both(inner) + flip(H, both(inner));
// Two thin lines around the card, the way a printer finishes one.
const rules = (H, col, a = 40, b = 52) => box(a, a, W - a * 2, H - a * 2, col, 3) + box(b, b, W - b * 2, H - b * 2, col, 1.4);
// A line whose corners step inwards.
const notched = (i, H, q, col, lw) => L(`M${i + q} ${i}H${W - i - q}V${i + q}H${W - i}V${H - i - q}H${W - i - q}V${H - i}H${i + q}V${H - i - q}H${i}V${i + q}H${i + q}z`, col, lw);
const cloth = (c) => ({ base: c.paper, deep: c.deep, sheen: light(c.paper, 0.13), zari: c.gold });
// Words on silk stand on a calmer patch, so the weave never runs through a letter.
const calm = (c, H) => `<radialGradient id="calm" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="${mix(c.paper, c.deep, 0.35)}" stop-opacity=".96"/><stop offset=".6" stop-color="${mix(c.paper, c.deep, 0.35)}" stop-opacity=".8"/><stop offset="1" stop-color="${mix(c.paper, c.deep, 0.35)}" stop-opacity="0"/></radialGradient>`;

export const DESIGNS = [
  {
    id: 'gopuram', name: word('Kolam'), for: /hindu|south|kannada|tamil|telugu|andhra|karnataka/i, fonts: { names: 'marcellus', body: 'cormorant', caps: true }, photo: 'arch',
    colours: [['maroon', 'Maroon and gold', { paper: '#FBF6EC', ink: '#3A1620', main: '#7A1738', gold: '#A97B2C', deep: '#7A1738', pink: '#B65A6E', leaf: '#4E7357' }], ['green', 'Temple green', { ink: '#173028', main: '#1F5A45', deep: '#1F5A45' }], ['blue', 'Deep blue', { ink: '#1A2543', main: '#26427A', deep: '#26427A' }], ['plum', 'Plum', { ink: '#331A3A', main: '#5C2A66', deep: '#5C2A66' }]],
    area: (H) => ({ top: u(H, 380, 510), bottom: H - u(H, 150, 240), w: 760, nw: 720 }),
    art: (H, c) => defs(foil('g', c.gold), paperDefs(c.deep)) + paper(H, c.paper)
      + notched(40, H, 46, G, 4) + notched(54, H, 46, c.deep, 1.6)
      + four(H, at(66, 66, 1, C(0, 0, 4, c.deep) + L(dia(16), c.deep, 2)))
      + at(540, u(H, 222, 300), 1, m.kolam(3, u(H, 40, 50), c.deep, u(H, 2.8, 3.2)))
      + both(at(u(H, 300, 262), u(H, 222, 300), 1, m.kolam(1, u(H, 34, 40), G, 2.6)))
      + (H > 1600 ? at(540, H - 128, 1, both(at(120, 0, 1, seg(0, 0, -130, 0, G, 2)), 0) + m.kolam(1, 30, c.deep, 2.4)) : ''),
  },
  {
    id: 'lotus', name: word('Lotus'), for: /hindu|rajasthan|gujarat|jain|vaishnav|marwari|west/i, dark: true, fonts: { names: 'vibes', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['night', 'Night blue', { paper: '#162A46', ink: '#F7F0E2', main: '#F3DFB4', gold: '#D9B76A', deep: '#0F1E35', pink: '#D9B76A', leaf: '#5C86A8' }], ['green', 'Forest', { paper: '#123F37', deep: '#0B2C27', leaf: '#5E9C85' }], ['wine', 'Wine', { paper: '#5A1730', deep: '#3E0D20', leaf: '#B0607A' }], ['black', 'Black and gold', { paper: '#211F24', deep: '#141316', leaf: '#77706A' }]],
    area: (H) => ({ top: u(H, 175, 280), bottom: H - u(H, 350, 480), w: 780 }),
    art(H, c) {
      const s = u(H, 1.5, 1.95), foot = H - u(H, 104, 130), bg = mix(c.paper, c.deep, 0.5);
      return defs(foil('g', c.gold), paperDefs('#ffffff'), down('bg', [[0, c.deep], [0.45, c.paper], [1, c.deep]]), def('lt', m.lotusLine(G, 1.7, bg))) + paper(H, 'url(#bg)')
        + faint(0.55, times(6, (i) => { const r = 330 + i * 74; return `<path d="M${540 - r} ${foot}a${r} ${r * 0.72} 0 0 1 ${r * 2} 0" fill="none" stroke="${c.leaf}" stroke-width="1.6" stroke-dasharray="1 13" stroke-linecap="round"/>`; }))
        + R(0, foot, W, H - foot, c.deep) + rules(H, G) + box(52, foot, W - 104, 1, G, 1.6)
        + both(use('lt', 236, foot, s * 0.56) + use('lt', 92 + 52, foot, s * 0.3)) + use('lt', 540, foot, s)
        + times(3, (i) => L(`M${200 + i * 60} ${foot + 18 + i * 14}H${W - 200 - i * 60}`, G, 1.6))
        + both(at(52, 52, 1, L('M0 74Q74 74 74 0M0 58Q58 58 58 0', G, 1.6) + C(24, 24, 5, G)));
    },
  },
  {
    id: 'mahal', name: word('Palace arch'), for: /hindu|rajasthan|north|delhi|punjabi hindu|marwari|bania|up |awadh|muslim/i, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'ogee',
    colours: [['pink', 'Rose stone', { paper: '#FDF8F2', ink: '#421A22', main: '#8C2F45', gold: '#B3863B', deep: '#E9CFC8', pink: '#C78A86', leaf: '#8C2F45' }], ['sunset', 'Sandstone', { ink: '#40240F', main: '#8A4A1C', deep: '#EBD3B4', leaf: '#8A4A1C' }], ['teal', 'Peacock', { ink: '#10292B', main: '#0D4A4F', deep: '#C4D9D6', leaf: '#0D4A4F' }], ['violet', 'Violet', { ink: '#2C1C3D', main: '#573B78', deep: '#D9D0E4', leaf: '#573B78' }]],
    area: (H) => ({ top: u(H, 300, 430), bottom: H - u(H, 150, 210), w: 660, nw: 600 }),
    art(H, c) {
      const y = u(H, 116, 170), a = (i) => m.arch(118 + i, y + i * 1.05, W - 236 - i * 2, H - y - 104 - i * 2, 'foil');
      return defs(foil('g', c.gold), paperDefs(c.main), m.girih('jali', 90, c.leaf, 1.7)) + paper(H, c.deep) + faint(0.42, R(52, 52, W - 104, H - 104, 'url(#jali)')) + rules(H, c.leaf)
        + P(a(-14), c.deep) + L(a(-14), c.leaf, 1.6) + P(a(0), c.paper) + L(a(0), G, 4) + L(a(16), c.leaf, 1.4)
        + at(540, y + u(H, 104, 150), u(H, 0.72, 0.92), m.lotusLine(c.leaf, 2, c.paper)) + at(540, y + u(H, 104, 150) + 18, 1, both(seg(0, 0, -96, 0, G, 2) + C(-106, 0, 4, G), 0))
        + both(at(180, H - 104 - 18, u(H, 0.9, 1.1), m.plantLine(150, c.leaf, 1.8, c.paper))) ;
    },
  },
  {
    id: 'marigold', name: word('Banarasi silk'), for: /hindu|north|hindi|any/i, dark: true, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['rani', 'Rose silk', { paper: '#7A1738', ink: '#FBF1E4', main: '#F6DDB6', gold: '#E8C39A', deep: '#4C0B21', pink: '#E8C39A', leaf: '#9C2B50' }], ['green', 'Peacock silk', { paper: '#0F5257', gold: '#D9B76A', deep: '#083438' }], ['orange', 'Copper silk', { paper: '#8A3A17', gold: '#EBC588', deep: '#57200A' }], ['purple', 'Midnight silk', { paper: '#232B55', gold: '#E3AE8A', deep: '#12172F' }]],
    area: (H) => ({ top: u(H, 225, 330), bottom: H - u(H, 225, 330), w: 800 }),
    art: (H, c) => defs(foil('g', c.gold), silkDefs(H, cloth(c)), calm(c, H)) + silk(0, 0, W, H) + R(0, 0, W, H, 'url(#calm)')
      + [0, 1].map((e) => { const b = R(0, 0, W, u(H, 172, 212), c.deep, 'opacity=".55"') + at(0, 28, 1, zariLine(W, G)) + (H > 1500 ? at(0, 132, 1, times(27, (i) => at(20 + i * 40, 26, 1, L('M-20 20Q-20-14 0-22Q20-14 20 20', G, 2) + C(0, 6, 3.4, G)))) : at(0, 132, 1, seg(0, 0, W, 0, G, 2) + times(54, (i) => C(10 + i * 20, 14, 2.6, G)))) + seg(0, u(H, 172, 188), W, u(H, 172, 188), G, 2.4); return e ? flip(H, b) : b; }).join(''),
  },
  {
    id: 'alpona', name: word('Alpona'), for: /bengal|assam|odisha|odia|east|tripura|bihar|maithil/i, fonts: { names: 'marcellus', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['red', 'Red and white', { paper: '#FDFAF5', ink: '#3E1216', main: '#A01C26', gold: '#B0842F', deep: '#A01C26', pink: '#C4565C', leaf: '#A01C26' }], ['yellow', 'Turmeric', { paper: '#FCF5E3', ink: '#40280C', main: '#8F5410', deep: '#8F5410' }], ['pink', 'Pink', { ink: '#401626', main: '#96294F', deep: '#96294F' }], ['green', 'Green', { ink: '#16302A', main: '#1F5F4C', deep: '#1F5F4C' }]],
    area: (H) => ({ top: u(H, 345, 480), bottom: H - u(H, 205, 290), w: 760 }),
    art(H, c) {
      const s = u(H, 1, 1.32), d = c.deep;
      const wheel = C(0, 0, 300, c.paper) + C(0, 0, 268, 'none', `stroke="${d}" stroke-width="2"`) + turnBy(40, at(0, -268, 1, L('M-20 0Q-18-22 0-24Q18-22 20 0', d, 2.4) + C(0, -8, 2.6, d) + C(0, -34, 2.4, d))) + C(0, 0, 256, 'none', `stroke="${d}" stroke-width="5"`)
        + m.rings([[20, 26, 78, 168, 'round']], d, 2.6) + turnBy(20, L('M0-182V-224M-8-184L-13-214M8-184L13-214', d, 1.8)) + turnBy(20, C(0, -238, 3.4, d), 9) + C(0, 0, 160, 'none', `stroke="${d}" stroke-width="2"`) + C(0, 0, 151, 'none', `stroke="${d}" stroke-width="5"`)
        + m.rings([[12, 27, 84, 58, 0], [12, 20, 56, 52, 0, 15]], d, 2.6, c.paper) + m.rings([[8, 17, 50, 6, 0]], d, 2.4, c.paper) + C(0, 0, 8, d);
      const foot = m.vineLine(9, 108, u(H, 40, 48), d, 2.4, c.paper);
      return defs(foil('g', c.gold), paperDefs(d)) + paper(H, c.paper) + `<clipPath id="in"><rect x="40" y="40" width="1000" height="${H - 80}"/></clipPath><g clip-path="url(#in)">${at(540, 40, s, wheel)}</g>`
        + at(54, H - u(H, 118, 150), 1, foot) + [u(H, 178, 226), 62].map((q) => seg(62, H - q, W - 62, H - q, d, 2)).join('') + box(40, 40, W - 80, H - 80, d, 5) + box(52, 52, W - 104, H - 104, d, 1.6);
    },
  },
  {
    id: 'nikah', name: word('Star jaali'), for: /muslim|kashmir|urdu|hyderabad|lucknow/i, fonts: { names: 'vibes', body: 'cormorant', caps: true }, photo: 'ogee',
    colours: [['emerald', 'Emerald and gold', { paper: '#FBF8F0', ink: '#17332B', main: '#14523F', gold: '#C49A48', deep: '#0E3F31', pink: '#C49A48', leaf: '#14523F' }], ['navy', 'Midnight', { ink: '#1A2342', main: '#24407A', deep: '#152348' }], ['wine', 'Wine', { ink: '#3A1220', main: '#7A1F3F', deep: '#4F1128' }], ['sand', 'Sand', { ink: '#3F2F1E', main: '#7C5626', deep: '#A98F6B' }]],
    area: (H) => ({ top: u(H, 330, 480), bottom: H - u(H, 140, 200), w: 650 }),
    art(H, c) {
      const y = u(H, 92, 140), a = (i) => m.arch(124 + i, y + i * 1.25, W - 248 - i * 2, H - y - 92 - i * 2.2, 'point');
      return defs(foil('g', c.gold), paperDefs(c.deep), m.girih('gr', 108, light(c.gold, 0.15), 2.4), m.girih('gs', 72, c.gold, 1.5), `<clipPath id="in"><path d="${a(24)}"/></clipPath><linearGradient id="fd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.paper}" stop-opacity="0"/><stop offset="1" stop-color="${c.paper}"/></linearGradient>`)
        + R(0, 0, W, H, c.deep) + faint(0.55, R(0, 0, W, H, 'url(#gr)')) + rules(H, G, 26, 38)
        + P(a(-12), c.deep) + L(a(-12), G, 2) + P(a(0), c.paper) + L(a(0), G, 5) + `<g clip-path="url(#in)">${paper(H, c.paper)}${faint(0.6, R(0, y, W, u(H, 200, 280), 'url(#gs)'))}${R(0, y + u(H, 60, 80), W, u(H, 142, 202), 'url(#fd)')}</g>` + L(a(18), G, 1.6)
        + at(540, y + u(H, 176, 244), u(H, 0.8, 1), m.star(52, 8, 0.7654, c.paper, `stroke="${c.gold}" stroke-width="2.4"`) + m.star(38, 8, 0.7654, 'none', `stroke="${c.gold}" stroke-width="1.6"`) + `<g transform="rotate(-28)">${m.crescent(19, G)}</g>`);
    },
  },
  {
    id: 'noor', name: word('Mughal garden'), for: /muslim|kashmir|lucknow|awadh|any|sindhi|kayastha/i, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'arch',
    colours: [['ivory', 'Ivory and rose', { paper: '#FCF9F2', ink: '#3E2026', main: '#8A3148', gold: '#B28B45', deep: '#F3EADB', pink: '#B4637A', leaf: '#5F7C66' }], ['blue', 'Lapis', { ink: '#1D2B4B', main: '#2B4E8C', deep: '#E6EBF3', pink: '#4E74AE', leaf: '#5B7F86' }], ['saffron', 'Saffron', { ink: '#43280F', main: '#96500F', deep: '#F8E9CF', pink: '#C27A2C', leaf: '#75804E' }], ['mint', 'Mint', { ink: '#1B352D', main: '#23614D', deep: '#E1EDE6', pink: '#4E8F79', leaf: '#5C8A74' }]],
    area: (H) => ({ top: u(H, 195, 270), bottom: H - u(H, 375, 480), w: 690 }),
    art(H, c) {
      const b = 96, i0 = 44, inner = i0 + b, plant = u(H, 158, 250), rows = Math.round((H - inner * 2) / 90), st = (H - inner * 2) / rows;
      const bud = m.bloomLine(25, c.pink, 1.8, c.deep), lf = m.leafLine(8, 32, c.leaf, 1.6, c.deep), unit = [40, 140, 220, 320].map((q) => at(0, 0, 1, `<g transform="translate(0 -24)">${lf}</g>`, q)).join('') + bud;
      const side = (len, k) => times(k, (i) => use('un', (len / k) * (i + 0.5), 0));
      return defs(foil('g', c.gold), paperDefs(c.main), def('un', unit), def('pl', m.plantLine(plant, c.leaf, 2, c.paper)))
        + paper(H, c.deep) + at(inner, i0 + b / 2, 1, side(W - inner * 2, 9)) + at(inner, H - i0 - b / 2, 1, side(W - inner * 2, 9)) + both(`<g transform="translate(${i0 + b / 2} ${inner}) rotate(90)">${side(H - inner * 2, rows)}</g>`) + four(H, at(i0 + b / 2, i0 + b / 2, 1.1, m.rings([[8, 9, 34, 0]], G, 1.8)))
        + box(i0 - 12, i0 - 12, W - i0 * 2 + 24, H - i0 * 2 + 24, G, 1.6) + box(i0, i0, W - i0 * 2, H - i0 * 2, G, 4) + paper(H, c.paper, inner, inner, W - inner * 2, H - inner * 2) + box(inner, inner, W - inner * 2, H - inner * 2, G, 4) + box(inner + 14, inner + 14, W - inner * 2 - 28, H - inner * 2 - 28, G, 1.5)
        + seg(inner + 40, H - inner - 40, W - inner - 40, H - inner - 40, G, 1.8) + [[250, 0.8], [395, 0.94], [540, 1.06], [685, 0.94], [830, 0.8]].map(([x, s]) => use('pl', x, H - inner - 40, s)).join('');
    },
  },
  {
    id: 'phulkari', name: word('Phulkari'), for: /sikh|punjab|haryana|jat|himachal/i, fonts: { names: 'marcellus', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['pink', 'Rose and saffron', { paper: '#FCF7EE', ink: '#401420', main: '#8E1F42', gold: '#D19A3A', deep: '#8E1F42', pink: '#E0A548', leaf: '#F0D9A8' }], ['blue', 'Royal blue', { ink: '#18233F', main: '#26437F', deep: '#26437F' }], ['orange', 'Saffron', { ink: '#42220C', main: '#9A4A12', deep: '#9A4A12' }], ['green', 'Green', { ink: '#16302A', main: '#17594A', deep: '#17594A' }]],
    area: (H) => ({ top: u(H, 320, 440), bottom: H - u(H, 320, 440), w: 780 }),
    art(H, c) {
      // Darning stitch: every small diamond is laid in threads that turn direction, so it shines two ways.
      const cell = (x, y, a, col) => at(x, y, 1, times(9, (i) => { const q = -24 + i * 6, r = 28 - Math.abs(q); return a ? seg(q, -r * 0.94, q, r * 0.94, col, 2.6) : seg(-r * 0.94, q, r * 0.94, q, col, 2.6); }));
      const rows = Math.round(u(H, 3, 5)), T = 60, h = rows * T, band = R(0, 0, W, h + 34, c.deep) + times(rows, (j) => times(18, (i) => cell(30 + i * T, 32 + j * T, (i + j) % 2, (Math.abs(i - 8.5) + j) % 4 < 2 ? c.gold : c.leaf))) + times(rows + 1, (j) => times(19, (i) => P(dia(5), c.leaf, `transform="translate(${i * T} ${2 + j * T})"`)));
      const edge = band + seg(0, h + 34, W, h + 34, c.gold, 5) + times(36, (i) => L(`M${i * 30} ${h + 46}l15 16l15-16`, c.deep, 2.4) + C(i * 30 + 15, h + 78, 2.8, c.deep));
      return defs(foil('g', c.gold), paperDefs(c.deep)) + paper(H, c.paper) + edge + flip(H, edge);
    },
  },
  {
    id: 'chapel', name: word('Chapel window'), for: /christ|goa|anglo|kerala syrian|khasi|naga|mizo|any/i, fonts: { names: 'vibes', body: 'cormorant', caps: true }, photo: 'arch',
    colours: [['sage', 'Sage and white', { paper: '#FDFCF8', ink: '#2B3A32', main: '#46664F', gold: '#B0935A', deep: '#EDF1EA', pink: '#B0935A', leaf: '#6E8D77' }], ['blush', 'Blush', { ink: '#46292F', main: '#8E4A5A', deep: '#F8ECEA', leaf: '#8F9C85' }], ['blue', 'Dusty blue', { ink: '#26364A', main: '#40607F', deep: '#E8EEF3', leaf: '#7C95A6' }], ['wine', 'Burgundy', { ink: '#3C141F', main: '#7A1F38', deep: '#F4ECEA', leaf: '#6F8069' }]],
    area: (H) => ({ top: u(H, 330, 480), bottom: H - u(H, 175, 240), w: 640 }),
    art(H, c) {
      const y = u(H, 76, 100), a = (i) => m.arch(140 + i, y + i * 1.3, W - 280 - i * 2, H - y - 84 - i, 'lancet'), ry = y + u(H, 176, 240), s = u(H, 0.76, 1), leaf = (d) => m.branchLine(...d, c.leaf, 2, c.paper);
      return defs(foil('g', c.gold), paperDefs(c.main)) + paper(H, c.deep) + P(a(0), c.paper) + L(a(0), G, 4) + L(a(14), G, 1.5)
        + at(540, ry, s, C(0, 0, 92, 'none', `stroke="${c.gold}" stroke-width="2.4"`) + C(0, 0, 82, 'none', `stroke="${c.gold}" stroke-width="1.4"`) + m.rings([[8, 25, 78, 2, 'round']], G, 2) + turnBy(8, C(0, -62, 6, 'none', `stroke="${c.gold}" stroke-width="1.6"`)) + C(0, 0, 13, c.paper, `stroke="${c.gold}" stroke-width="2"`))
        + at(540, y - 30, 1, L('M0-26V26M-15-8H15', G, 3))
        + both(at(96, H - 40, u(H, 0.86, 1.12), at(0, 0, 1, leaf([430, 16, 9])) + at(20, 0, 1, leaf([170, 190, 5])) + at(-6, 0, 1, leaf([250, -80, 5])) + at(120, -118, 1, m.bloomLine(30, c.main, 2, c.paper)) + at(26, -250, 1, m.bloomLine(26, c.main, 2, c.paper)) + at(50, -74, 1, m.roseLine(58, c.main, 2, c.paper))));
    },
  },
  {
    id: 'dilwara', name: word('Marble lace'), for: /jain|gujarat|rajasthan|marwari|any/i, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['marble', 'Marble and gold', { paper: '#FCFAF6', ink: '#3A2A1C', main: '#7A4A22', gold: '#B18A47', deep: '#B18A47', pink: '#B18A47', leaf: '#8F7A58' }], ['red', 'Red and gold', { ink: '#3E1216', main: '#9A1F2A', deep: '#9A1F2A' }], ['rose', 'Rose', { ink: '#42202E', main: '#8A3A5A', deep: '#A8617C' }], ['green', 'Jade', { ink: '#19332B', main: '#1F5F4C', deep: '#4C8571' }]],
    area: (H) => ({ top: u(H, 375, 520), bottom: H - u(H, 120, 170), w: 760 }),
    art(H, c) {
      const d = c.deep, s = u(H, 1.1, 1.5);
      const rose = C(0, 0, 292, 'none', `stroke="${d}" stroke-width="1.6"`) + m.rings([[32, 15, 44, 244, 'round']], d, 1.8) + C(0, 0, 242, 'none', `stroke="${d}" stroke-width="3"`) + turnBy(48, C(0, -231, 3, d)) + C(0, 0, 220, 'none', `stroke="${d}" stroke-width="1.6"`) + m.rings([[24, 19, 66, 152, 0], [24, 11, 38, 152, 0]], d, 1.8) + turnBy(24, C(0, -206, 3, d), 7.5) + C(0, 0, 150, 'none', `stroke="${d}" stroke-width="3"`) + C(0, 0, 140, 'none', `stroke="${d}" stroke-width="1.4"`) + m.rings([[16, 18, 60, 78, 'round'], [16, 10, 36, 80, 'round']], d, 1.8) + C(0, 0, 76, 'none', `stroke="${d}" stroke-width="2.6"`) + m.rings([[12, 14, 62, 10, 0]], d, 1.8, c.paper) + C(0, 0, 11, c.paper, `stroke="${d}" stroke-width="2"`);
      return defs(foil('g', c.gold), paperDefs(c.main)) + paper(H, c.paper) + `<clipPath id="in"><rect x="40" y="40" width="1000" height="${H - 80}"/></clipPath><g clip-path="url(#in)">${at(540, 40, s, rose)}${faint(0.5, both(at(40, H - 40, u(H, 0.5, 0.62), rose)))}</g>` + rules(H, G);
    },
  },
  {
    id: 'gara', name: word('Gara embroidery'), for: /parsi|zoroast|irani|any/i, dark: true, fonts: { names: 'vibes', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['purple', 'Aubergine', { paper: '#3B1F3E', ink: '#F8F1EA', main: '#F4DFCB', gold: '#D8B98C', deep: '#28132B', pink: '#F3E7DA', leaf: '#CDBFB4' }], ['red', 'Red', { paper: '#7C1A26', deep: '#540E18' }], ['teal', 'Teal', { paper: '#0F4B50', deep: '#083236' }], ['black', 'Black', { paper: '#232024', deep: '#151316' }]],
    area: (H) => ({ top: u(H, 245, 320), bottom: H - u(H, 245, 320), w: 690 }),
    art(H, c) {
      const i0 = 112, k = Math.round((W - i0 * 2) / 142), st = (W - i0 * 2) / k, kv = Math.round((H - i0 * 2) / 142) | 1, sv = (H - i0 * 2) / kv, amp = 40, bg = mix(c.paper, c.deep, 0.35), v = (n_, s) => m.vineLine(n_, s, amp, c.pink, 2, bg);
      return defs(foil('g', c.gold), paperDefs('#ffffff'), silkDefs(H, cloth(c), 0)) + silk(0, 0, W, H, false) + R(36, 36, W - 72, H - 72, bg, 'opacity=".9"') + R(188, 188, W - 376, H - 376, c.paper) + R(188, 188, W - 376, H - 376, 'url(#thread)')
        + at(i0, i0, 1, v(k, st)) + `<g transform="translate(${W - i0} ${H - i0}) rotate(180)">${v(k, st)}</g><g transform="translate(${W - i0} ${i0}) rotate(90)">${v(kv, sv)}</g><g transform="translate(${i0} ${H - i0}) rotate(-90)">${v(kv, sv)}</g>`
        + four(H, at(i0, i0, 1, m.roseLine(56, G, 2, bg))) + box(36, 36, W - 72, H - 72, G, 3) + box(48, 48, W - 96, H - 96, G, 1.4) + box(176, 176, W - 352, H - 352, G, 1.4) + box(188, 188, W - 376, H - 376, G, 3);
    },
  },
  {
    id: 'bodhi', name: word('Bodhi leaf'), for: /buddh|ladakh|navayana|ambedkar|sikkim|tamang|monpa|any/i, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['saffron', 'Saffron', { paper: '#FDF9F0', ink: '#3F2712', main: '#8A4A14', gold: '#C08A34', deep: '#C08A34', pink: '#C08A34', leaf: '#A9823F' }], ['blue', 'Sky blue', { ink: '#1C2C46', main: '#2B5387', leaf: '#6787AC', deep: '#6787AC' }], ['maroon', 'Monastery red', { ink: '#3C1519', main: '#7E2229', leaf: '#A65A55', deep: '#A65A55' }], ['green', 'Valley green', { ink: '#1C3128', main: '#2B5F49', leaf: '#6C927E', deep: '#6C927E' }]],
    area: (H) => ({ top: u(H, 360, 500), bottom: H - u(H, 190, 270), w: 760 }),
    art(H, c) {
      const s = u(H, 0.86, 1.14), lf = m.bodhiLine(c.leaf, 2.2, c.paper), spray = (x, y, a, z) => use('bl', x, y, z, a);
      return defs(foil('g', c.gold), paperDefs(c.main), def('bl', lf)) + paper(H, c.paper) + rules(H, G)
        + at(540, u(H, 208, 290), s, C(0, 0, 128, 'none', `stroke="${c.gold}" stroke-width="1.8"`) + C(0, 0, 118, 'none', `stroke="${c.gold}" stroke-width="3.4"`) + turnBy(36, seg(0, -134, 0, -146, G, 2)) + at(0, 62, 0.94, lf))
        + `<clipPath id="in"><rect x="52" y="52" width="976" height="${H - 104}"/></clipPath><g clip-path="url(#in)">${both(at(0, H, u(H, 0.82, 1), L('M52-20C150-60 250-60 360-34M52-60C70-150 60-240 84-330', c.leaf, 2.4) + spray(130, -58, 18, 0.8) + spray(226, -58, 40, 0.68) + spray(330, -40, 62, 0.56) + spray(68, -150, 14, 0.8) + spray(74, -262, -8, 0.62) + spray(66, -58, -14, 0.9)))}</g>`;
    },
  },
  {
    id: 'paithani', name: word('Paithani silk'), for: /maharashtra|marathi|maratha|koli|agri|hindu/i, dark: true, fonts: { names: 'marcellus', body: 'cormorant', caps: true }, photo: 'arch',
    colours: [['purple', 'Purple and green', { paper: '#4A1F52', ink: '#FAF1E2', main: '#F2DBA6', gold: '#D9B45E', deep: '#30123A', pink: '#D9B45E', leaf: '#14523F' }], ['pink', 'Rose and gold', { paper: '#851D45', deep: '#560F2B', leaf: '#4A1240' }], ['green', 'Parrot green', { paper: '#1C5A40', deep: '#0E3A28', leaf: '#6E1735' }], ['blue', 'Blue', { paper: '#1F3B70', deep: '#122549', leaf: '#6E1735' }]],
    area: (H) => ({ top: u(H, 165, 250), bottom: H - u(H, 330, 440), w: 690, nw: 640 }),
    art(H, c) {
      const b = 112, h = u(H, 250, 330), edge = `<g transform="translate(${b} 0) rotate(90)">${R(0, 0, H, b, c.leaf)}${at(0, 12, 1, zariLine(H, G))}</g>`;
      const buta = (s) => at(0, 0, s, P('M0 40C-46 40-52-10-26-38C-8-58 6-60 14-84C36-54 50-30 46 0C44 26 28 40 0 40z', c.paper, `stroke="${c.gold}" stroke-width="3"`) + L('M0 26C-32 24-36-8-16-30C-2-44 6-48 12-60C26-38 34-22 32 0C30 18 18 26 0 26z', G, 1.8) + at(0, 4, 0.2, m.rings([[8, 20, 70, 0]], G, 8)) + L('M0 40V56M-14 56H14', G, 3));
      return defs(foil('g', c.gold), silkDefs(H, cloth(c), 0.8), calm(c, H)) + silk(0, 0, W, H) + R(0, 0, W, H, 'url(#calm)') + both(edge)
        + R(0, H - h, W, h, c.leaf) + at(0, H - h, 1, zariLine(W, G)) + at(0, H - 88 - 14, 1, zariLine(W, G, 45)) + times(9, (i) => at(60 + i * 120, H - h + 88 + (h - 190) / 2 + 12, 1, buta(u(H, 0.5, 0.92)))) ;
    },
  },
  {
    id: 'kasavu', name: word('Kasavu'), for: /kerala|malayal|nair|ezhava|mappila|lakshadweep|goa|konkan|coast|beach/i, fonts: { names: 'cormorant', body: 'cormorant', caps: true }, photo: 'arch',
    colours: [['cream', 'Cream and gold', { paper: '#FBF7EC', ink: '#38291A', main: '#7A5718', gold: '#C39A3F', deep: '#C39A3F', pink: '#C39A3F', leaf: '#7A5718' }], ['green', 'Coconut green', { ink: '#1D3328', main: '#28604A', leaf: '#28604A' }], ['sunset', 'Temple red', { ink: '#3E1A14', main: '#8E2A20', leaf: '#8E2A20' }], ['blue', 'Lagoon', { ink: '#17303A', main: '#1F5C6C', leaf: '#1F5C6C' }]],
    area: (H) => ({ top: u(H, 330, 450), bottom: H - u(H, 260, 340), w: 780 }),
    art(H, c) {
      const y = H - u(H, 200, 250), lamp = L('M0-150V96M-30 96Q0 70 30 96M-46 108H46M-30 96H30', c.leaf, 2.6) + [[-6, 58], [-60, 46], [-106, 34]].map(([q, r]) => L(`M${-r} ${q}Q0 ${q + 24} ${r} ${q}Q0 ${q + 9} ${-r} ${q}`, c.leaf, 2.4) + [-1, 1].map((z) => L(`M${z * r} ${q}q6-12 0-22q-6 10 0 22`, G, 2)).join('')).join('') + L('M0-150q9-18 0-34q-9 16 0 34', G, 2.2) + [20, 44, 64].map((q) => L(`M-8 ${q}Q0 ${q + 7} 8 ${q}`, c.leaf, 2)).join('');
      return defs(foil('g', c.gold), `<pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 1.500h6M0 4.500h6M1.500 0v6M4.500 0v6" stroke="${c.main}" stroke-opacity=".06" stroke-width="1"/></pattern>`) + R(0, 0, W, H, c.paper) + R(0, 0, W, H, 'url(#weave)')
        + R(0, y, W, u(H, 92, 118), G) + R(0, y, W, u(H, 92, 118), 'url(#weave)') + [-16, -26, u(H, 104, 130), u(H, 114, 140)].map((q) => R(0, y + q, W, 4, G)).join('') + R(0, y - 42, W, 7, c.leaf) + R(0, y + u(H, 124, 150), W, 7, c.leaf)
        + R(0, 0, W, 34, G) + R(0, 44, W, 4, G) + R(0, 56, W, 7, c.leaf) + at(540, u(H, 222, 296), u(H, 0.72, 0.92), lamp);
    },
  },
  {
    id: 'garden', name: word('Rose spray'), for: /any|christ|civil|court|interfaith|intercommunity|diaspora|destination/i, fonts: { names: 'vibes', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['blush', 'Blush', { paper: '#FDF9F6', ink: '#43282E', main: '#8E4456', gold: '#B8925A', deep: '#F4E4E0', pink: '#A9606F', leaf: '#74866F' }], ['peach', 'Peach', { ink: '#46291A', main: '#95522F', deep: '#F8E6D9', pink: '#BC7650', leaf: '#7F8763' }], ['lilac', 'Lilac', { ink: '#332940', main: '#634A80', deep: '#EBE4F0', pink: '#846C9E', leaf: '#76897C' }], ['red', 'Red roses', { ink: '#3C141A', main: '#8E1F2F', deep: '#F5E4E1', pink: '#9E3340', leaf: '#5C735E' }]],
    area: (H) => ({ top: u(H, 250, 370), bottom: H - u(H, 250, 370), w: 720 }),
    art(H, c) {
      const b = (len, bend, k, a, x = 0, y = 0) => at(x, y, 1, m.branchLine(len, bend, k, c.leaf, 2, c.paper), a), rose = (x, y, r) => at(x, y, 1, m.roseLine(r, c.pink, 2, c.paper)), bud = (x, y, s, a) => at(x, y, 1, m.budLine(s, c.pink, 2, c.paper), a);
      const spray = b(420, 40, 8, 84, 90, 70) + b(400, -40, 8, 186, 70, 90) + b(270, 30, 5, 112, 100, 90) + b(270, -30, 5, 158, 90, 100) + bud(330, 118, 54, 100) + bud(118, 330, 54, 170) + rose(214, 92, 50) + rose(92, 214, 50) + rose(116, 116, 88) + at(206, 206, 1, m.bloomLine(34, c.pink, 2, c.paper)), s = u(H, 0.78, 1);
      return defs(foil('g', c.gold), paperDefs(c.main)) + paper(H, c.paper) + box(60, 60, W - 120, H - 120, G, 2.4) + box(74, 74, W - 148, H - 148, G, 1.3) + at(0, 0, s, spray) + `<g transform="translate(${W} ${H}) rotate(180) scale(${s})">${spray}</g>`;
    },
  },
  {
    id: 'journey', name: word('Journey'), for: /update|travel/i, fonts: { names: 'marcellus', body: 'cormorant', caps: true }, photo: 'round',
    colours: [['morning', 'Ivory', { paper: '#FBF9F4', ink: '#23303A', main: '#24506B', gold: '#B38C44', deep: '#24506B', pink: '#B38C44', leaf: '#7F98A5' }], ['evening', 'Rose', { ink: '#3A1A24', main: '#7A1738', deep: '#7A1738', leaf: '#B08A93' }], ['sea', 'Sea', { ink: '#10292B', main: '#0D4A4F', deep: '#0D4A4F', leaf: '#7FA3A1' }], ['hills', 'Hills', { ink: '#22301F', main: '#3C5E37', deep: '#3C5E37', leaf: '#8DA184' }]],
    area: (H) => ({ top: u(H, 330, 440), bottom: H - u(H, 190, 260), w: 780 }),
    art(H, c) {
      const y = u(H, 210, 270), pin = L('M0 0C-26-30-34-46-34-62A34 34 0 1 1 34-62C34-46 26-30 0 0z', c.deep, 3) + C(0, -62, 11, G);
      const lines = (r, k) => times(k, (i) => `<ellipse cx="0" cy="0" rx="${r + i * 54}" ry="${(r + i * 54) * 0.62}" fill="none" stroke="${c.leaf}" stroke-width="1.6" transform="rotate(-18)"/>`);
      return defs(foil('g', c.gold), paperDefs(c.main), `<clipPath id="in"><rect x="52" y="52" width="976" height="${H - 104}"/></clipPath>`) + paper(H, c.paper) + `<g clip-path="url(#in)">${faint(0.5, at(70, H - 40, 1, lines(60, 6)) + at(1040, 60, 1, lines(70, 6)))}</g>` + rules(H, G)
        + `<path d="M220 ${y}C340 ${y - 110} 440 ${y + 90} 560 ${y}S780 ${y - 90} 858 ${y - 6}" fill="none" stroke="${c.deep}" stroke-width="3.4" stroke-dasharray="2 14" stroke-linecap="round"/>` + C(220, y, 13, c.paper, `stroke="${c.deep}" stroke-width="3"`) + C(220, y, 4.5, G) + at(860, y - 6, 1, pin)
        + at(540, H - 124, 1, both(seg(0, 0, -110, 0, G, 2), 0) + m.star(26, 4, 0.34, c.deep));
    },
  },
];

const FIRST = new Map(DESIGNS.map((d) => [d.id, d]));
export const byId = (id) => FIRST.get(id) || DESIGNS[0];
// Designs that suit this wedding come first; every design stays available to everyone.
export function designsFor(type, look = '') {
  const score = (d) => (d.id === 'journey' ? (type === 'update' ? 9 : -1) : (d.for.test(look) ? 2 : 0) + (/any/.test(d.for.source) ? 1 : 0));
  return [...DESIGNS].sort((a, b) => score(b) - score(a));
}
// The wedding's own colours as inks: the strongest one, made deep enough to print, and a softer one for the second ink.
function inks(theme) {
  const all = (theme?.decor?.colours || theme?.colours || []).filter(m.okHex), strength = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v); };
  let main = [...all].sort((a, b) => strength(b) - strength(a)).find((h) => m.lum(h) < 0.35) || [...all].sort((a, b) => strength(b) - strength(a))[0] || '#0F5257';
  while (m.lum(main) > 0.09) main = dark(main, 0.08);
  return { main, soft: all.find((h) => h !== main && m.lum(h) < 0.5 && strength(h) > 40) || light(main, 0.35) };
}
// The colours of a design: one of its own sets, or the wedding's own ('ours').
export function coloursFor(d, id, theme) {
  const base = d.colours[0][2], set = d.colours.find((x) => x[0] === id), c = { ...base, ...(set ? set[2] : {}) };
  if (id !== 'ours') return c;
  const { main, soft } = inks(theme);
  if (d.dark) return { ...c, paper: main, deep: dark(main, 0.4), leaf: d.id === 'paithani' ? dark(soft, 0.45) : c.leaf };
  return { ...c, main, ink: dark(main, 0.55), deep: m.lum(base.deep) > 0.45 ? light(main, 0.86) : main, pink: base.pink === base.gold ? base.gold : light(main, 0.25), leaf: m.lum(base.leaf) > 0.12 ? light(soft, 0.15) : main };
}
export const swatches = (d, theme) => [...d.colours.map(([id, name]) => ({ id, name, c: coloursFor(d, id) })), { id: 'ours', name: word('Our wedding colours'), c: coloursFor(d, 'ours', theme) }];
