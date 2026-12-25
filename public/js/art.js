// Silk, swatches and thin line icons: the only pictures the app makes by itself. No drawings of people, clothes, flowers or places.
// Every function returns an SVG string made only from numbers and checked hex colours, so html.raw() is safe. Pages use them through core.js.
//   silk(colour, {zari, only})  woven silk (the buti grow quiet at the lower left, where words sit) with a zari border. No colour: the page's own silk, from --silk-* in app.css
//   swatch(colour)              a square of cloth, for a thing without a photo
//   ICONS, iconPath(name)       line icons on a 24 grid
//   spot(name)                  one line icon on a quiet square
// The older names (scene, outfit, garland, bloom and so on) stay, and give silk, a swatch, a line, or nothing.

// ---------- colour ----------
const HEX = /^#[0-9a-f]{6}$/i, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (h) => { const c = rgb(h); return Math.max(...c) - Math.min(...c); };
const listOf = (t) => (Array.isArray(t) ? t : t?.decor?.colours || t?.colours || []).filter((c) => HEX.test(c));
const NAMES = { red: '#C8102E', maroon: '#7B1230', crimson: '#B0102F', pink: '#E0487F', rani: '#D81159', magenta: '#C2185B', peach: '#FFB48A', coral: '#FF6B35', orange: '#F26A1B', saffron: '#FF9933', rust: '#A8431F', mustard: '#D99A0B', yellow: '#FFC72C', gold: '#D9A21B', golden: '#D9A21B', cream: '#FFF3D0', ivory: '#FFF8E6', beige: '#E8D3B0', white: '#FFFFFF', green: '#0B7A55', mint: '#8FD3B4', olive: '#6B7A2A', bottle: '#0A4A35', teal: '#0E7C86', turquoise: '#26B5B5', blue: '#2456B8', navy: '#17254F', sky: '#7CB9E8', royal: '#2740A8', purple: '#6A2C91', violet: '#6A2C91', lavender: '#C3A6E0', lilac: '#C3A6E0', wine: '#5E1230', plum: '#4A0D33', brown: '#6B3A1E', black: '#1E1218', grey: '#8B858A', gray: '#8B858A', silver: '#C4C4CC' };
export function colourHex(words, or = '#7A1738') { const w = String(words || '').toLowerCase().trim(); if (HEX.test(w)) return w; const hits = w.split(/[^a-z]+/).filter((x) => Object.hasOwn(NAMES, x)); return hits.length ? NAMES[hits.at(-1)] : or; }

// ---------- silk ----------
// The four colours of a cloth: its own, its shade, its light, its zari thread.
export const SILKS = { peacock: ['#0F5257', '#083438', '#1C7478', '#D9B76A'], rose: ['#7A1738', '#4C0B21', '#9C2B50', '#E8C39A'], midnight: ['#232B55', '#12172F', '#38427A', '#E3AE8A'] };
const INK = '#0d0b10', WHITE = '#ffffff', GOLD = '#D9B76A';
export function silkColours(colour) {
  if (typeof colour === 'string' && Object.hasOwn(SILKS, colour)) return SILKS[colour];
  const cs = typeof colour === 'string' ? [colourHex(colour, SILKS.peacock[0])] : listOf(colour);
  if (!cs.length) return SILKS.peacock;
  const strong = cs.filter((c) => sat(c) > 50), main = strong.find((c) => lum(c) < 0.2) || strong[0] || cs[0];
  let a = main; for (let i = 0; i < 40 && 1.05 / (lum(a) + 0.05) < 8; i++) a = mix(a, INK, 0.06);   // white words must read well on it
  const thread = cs.find((c) => c !== main && lum(c) > 0.3 && lum(c) < 0.8 && rgb(c)[0] > rgb(c)[2] + 40 && rgb(c)[1] > rgb(c)[2]);
  return [a, mix(a, INK, 0.42), mix(a, WHITE, 0.2), thread ? mix(thread, GOLD, 0.5) : GOLD];
}
const idOf = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `k${h.toString(36)}`; };   // the same cloth always gets the same id, so a page that did not change is not drawn again
// zari: false leaves out the border. only: 'zari' gives the border alone, for the bottom of a photo.
export function silk(colour, { zari = true, only } = {}) {
  const own = !(colour === undefined || colour === null || colour === ''), [a, b, c, z] = own ? silkColours(colour) : ['a', 'b', 'c', 'z'], id = idOf(`${a}${b}${c}${z}`);
  const fill = (k, hex) => own ? `fill="${hex}"` : `class="sk-${k}"`, line = own ? `stroke="${z}"` : 'class="sk-l"', stop = (at, k, more = '') => `<stop offset="${at}" ${own ? `stop-color="${{ a, b, c }[k]}"` : `class="st-${k}"`}${more}/>`;
  const folds = (name, x, y, ks) => `<linearGradient id="${id}${name}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${x}" y2="${y}" spreadMethod="repeat">${ks.map(([at, k]) => stop(at, k)).join('')}</linearGradient>`;
  const border = zari || only === 'zari' ? `<svg y="100%" width="100%" height="1" overflow="visible"><rect y="-46" width="100%" height="46" ${fill('b', b)}/><rect y="-40" width="100%" height="34" fill="url(#${id}b)"/></svg>` : '';
  const cloth = only === 'zari' ? '' : `<rect width="100%" height="100%" fill="url(#${id}f)"/><rect width="100%" height="100%" fill="url(#${id}g)" opacity=".35"/><rect width="100%" height="100%" fill="url(#${id}p)" mask="url(#${id}m)"/><rect width="100%" height="100%" fill="url(#${id}w)"/><rect width="100%" height="100%" fill="url(#${id}s)"/>`;
  return `<svg class="silk art-scene${only === 'zari' ? ' zari' : ''}" width="100%" height="100%" aria-hidden="true"><defs>${folds('f', 452, 150, [[0, 'b'], [0.16, 'a'], [0.3, 'c'], [0.43, 'a'], [0.56, 'b'], [0.7, 'c'], [0.84, 'a'], [1, 'b']])}${folds('g', 710, 90, [[0, 'b'], [0.3, 'a'], [0.52, 'c'], [0.7, 'b'], [1, 'b']])}
<pattern id="${id}p" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><g ${fill('z', z)}><path d="M13 7.5l2.2 5.5-2.2 5.5-2.2-5.5zM7.500 13l5.500-2.200 5.500 2.200-5.500 2.200z" opacity=".5"/><g opacity=".55"><circle r=".9"/><circle cx="26" r=".9"/><circle cy="26" r=".9"/><circle cx="26" cy="26" r=".9"/></g></g></pattern>
<pattern id="${id}w" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0h3M0 1.500h3" stroke="#000" stroke-opacity=".1" stroke-width=".6"/></pattern>
<pattern id="${id}b" width="24" height="34" patternUnits="userSpaceOnUse" x="50%" y="-40"><g fill="none" ${line}><path d="M0 1h24M0 4h24M0 30h24M0 33h24M0 11v12M24 11v12"/><path d="M12 7l8 10-8 10-8-10z" stroke-width="1.100"/></g><path d="M12 12l4 5-4 5-4-5z" ${fill('z', z)}/></pattern>
<linearGradient id="${id}q" x1="0" y1="1" x2=".8" y2="0"><stop offset=".1" stop-color="#fff" stop-opacity=".3"/><stop offset=".75" stop-color="#fff"/></linearGradient><mask id="${id}m"><rect width="100%" height="100%" fill="url(#${id}q)"/></mask>
<linearGradient id="${id}s" x1="0" x2="0" y1="0" y2="1">${stop(0, 'b', ' stop-opacity=".25"')}${stop(0.45, 'b', ' stop-opacity=".35"')}${stop(1, 'b', ' stop-opacity=".85"')}</linearGradient></defs>${cloth}${border}</svg>`;
}

// The size of a large title on silk: as big as the look allows, and never so big that its longest word breaks, at any text size.
export function titleSize(words, width = 138) { const n = Math.max(6, ...String(words || '').split(/\s+/).map((w) => w.length)); return `font-size:min(clamp(var(--f44),5vw,3.75rem),${(width / n).toFixed(1)}vw);line-height:1.06`; }

// A square of cloth in its true colour, folded once, with a thin woven edge.
export function swatch(colour) {
  const a = colourHex(Array.isArray(colour) ? listOf(colour)[0] : colour, '#B9AFA4'), light = lum(a) > 0.45, b = mix(a, INK, light ? 0.16 : 0.34), c = mix(a, WHITE, light ? 0.45 : 0.24);
  const z = light ? (sat(a) > 90 ? '#8A3B12' : '#B08A3E') : '#E3C27E', id = idOf(`s${a}`);
  return `<svg class="silk-swatch art-outfit" viewBox="0 0 160 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="${id}f" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="${b}"/><stop offset=".2" stop-color="${a}"/><stop offset=".38" stop-color="${c}"/><stop offset=".56" stop-color="${a}"/><stop offset=".74" stop-color="${b}"/><stop offset=".88" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></linearGradient><pattern id="${id}p" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><path d="M10 6l1.500 4-1.500 4-1.500-4z" fill="${z}" opacity=".5"/></pattern><pattern id="${id}b" width="16" height="22" y="132" patternUnits="userSpaceOnUse"><path d="M0 1h16M0 21h16" stroke="${z}"/><path d="M8 5l4 6-4 6-4-6z" fill="${z}"/></pattern></defs><path fill="url(#${id}f)" d="M0 0h160v160H0z"/><path fill="url(#${id}p)" d="M0 0h160v128H0z"/><path fill="${b}" opacity=".55" d="M0 128h160v32H0z"/><path fill="url(#${id}b)" d="M0 132h160v22H0z"/></svg>`;
}

// ---------- line icons, 24 by 24 ----------
const P = (d) => `<path d="${d}"/>`, C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`, B = (x, y, w, h, r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
export const ICONS = {
  home: P('M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z'), plan: P('M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2'), people: C(9, 8, 3.2) + P('M3 20c0-3.5 2.6-6 6-6s6 2.5 6 6M16 5.2a3.200 3.200 0 0 1 0 5.600M18 14.600c2 .8 3 2.800 3 5.400'), all: B(4, 4, 6, 6, 1.5) + B(14, 4, 6, 6, 1.5) + B(4, 14, 6, 6, 1.5) + B(14, 14, 6, 6, 1.5),
  plus: P('M12 5v14M5 12h14'), minus: P('M5 12h14'), back: P('M15 5l-7 7 7 7'), next: P('M9 5l7 7-7 7'), down: P('M7 10l5 5 5-5'), up: P('M7 14l5-5 5 5'), check: P('M5 12.500l4.500 4.500L19 7.500'), close: P('M6 6l12 12M18 6L6 18'), search: C(11, 11, 6) + P('M20 20l-4.500-4.500'), filter: P('M4 7h16M7 12h10M10 17h4'), sort: P('M8 5v14M5 16l3 3 3-3M16 19V5M13 8l3-3 3 3'), more2: C(5, 12, 0.8) + C(12, 12, 0.8) + C(19, 12, 0.8),
  bell: P('M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4'), ask: P('M5 5h14a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 19 17h-7l-4.500 3.500V17H5a1.500 1.500 0 0 1-1.500-1.500v-9A1.500 1.500 0 0 1 5 5zM12 7.800q.4 2.800 3.200 3.200-2.800.4-3.200 3.200-.4-2.800-3.200-3.200 2.800-.4 3.200-3.200z'), chat: P('M4 20l1.300-4.100A8 8 0 1 1 12 20a8.300 8.300 0 0 1-3.800-.9z'),
  calendar: B(4, 5.5, 16, 14.5) + P('M4 10h16M8 3.500v4M16 3.500v4'), ceremonies: B(4, 5.5, 16, 14.5) + P('M4 10h16M8 3.500v4M16 3.500v4M12 12.200l1.800 2.800-1.800 2.800-1.800-2.800z'), clock: C(12, 12, 8) + P('M12 7.500V12l3 2'), sun: C(12, 12, 3.8) + P('M12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600L18 18M6 18l1.400-1.400M16.600 7.400L18 6'), moon: P('M19.500 14A8 8 0 1 1 10 4.500a6.300 6.300 0 0 0 9.500 9.500z'),
  user: C(12, 8, 3.6) + P('M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500'), my: C(9, 8, 3.2) + P('M3 20c0-3.500 2.600-6 6-6 1.200 0 2.300.3 3.200.8M14.500 18l2 2 4-4.500'), family: C(7.5, 7.5, 2.7) + C(16.5, 7.5, 2.7) + C(12, 14.6, 2) + P('M2.500 17.500c0-3 2.100-5 5-5 .9 0 1.700.2 2.400.5M21.500 17.500c0-3-2.100-5-5-5-.9 0-1.700.2-2.400.5M8.300 20.500c.3-1.900 1.700-3.100 3.700-3.100s3.400 1.200 3.700 3.100'),
  vendors: P('M5.500 12v7a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-7M4 9l1.500-5h13L20 9M4 9a2.670 2.670 0 0 0 5.330 0 2.670 2.670 0 0 0 5.340 0A2.670 2.670 0 0 0 20 9zM10 20v-4.500h4V20'), lamp: P('M4 13.500h16c0 3.600-3.200 6-8 6s-8-2.400-8-6zM12 4c1.800 2 2.600 3.200 2.600 4.400a2.600 2.600 0 0 1-5.200 0C9.400 7.200 10.200 6 12 4z'), seat: C(12, 12, 4.3) + P('M9.500 3.500h5M9.500 20.500h5M3.500 9.500v5M20.500 9.500v5'), room: P('M3 19v-13M3 15.500h18V19M21 15.500v-2.500a2.500 2.500 0 0 0-2.500-2.500H10.500v5') + C(6.800, 11.800, 1.7),
  cards: B(5, 3.5, 14, 17, 1.5) + P('M12 7.500l3 4.500-3 4.500-3-4.500zM8 3.500v17M16 3.500v17'), dress: P('M12 9V7.700a2 2 0 1 0-2-2M12 9l8.200 6.100c.9.700.4 2-.7 2h-15c-1.100 0-1.600-1.300-.7-2z'), jewellery: P('M7 4.500h10l3.500 5L12 20 3.500 9.500zM3.500 9.500h17M9 9.500L12 20l3-10.500L12 4.500z'), shopping: P('M5.500 8h13l1 11a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1zM9 10.500V7a3 3 0 0 1 6 0v3.500'), food: P('M7 3.500V9M4.500 3.500V7a2.500 2.500 0 0 0 5 0V3.500M7 9.500v11M17.500 20.500V14H15c0-5 .8-9 2.500-10.500z'),
  gifts: B(4, 8.5, 16, 4, 1) + P('M5.500 12.500V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-6.500M12 8.500V20M12 8.500C8 8.500 6.500 7 6.500 5.700 6.500 3.500 10.500 2.500 12 8.500zM12 8.500c4 0 5.500-1.500 5.500-2.800 0-2.200-4-3.200-5.500 2.800z'), budget: P('M7 5h10M7 9.200h10M7 13.400h3a4.200 4.200 0 0 0 0-8.400M7 13.400l7 6.600'), receipt: P('M6 3.500h12v17l-3-1.800-3 1.800-3-1.800-3 1.800zM9.500 8h5M9.500 12h5'), photos: B(4, 5, 16, 14) + P('M4 16l4.500-4.500 4 4 2.500-2.500 5 4.500') + C(15.500, 9, 1.300), camera: P('M4 9a1 1 0 0 1 1-1h2.500L9 6h6l1.500 2H19a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z') + C(12, 13, 3.2),
  note: P('M6 3.500h8l4 4v13H6zM14 3.500v4h4M9 12h6M9 15.500h6'), map: P('M4 6.500l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.500v13M15 6.500v13'), themes: P('M12 3.500c3.700 4 5.800 7 5.800 10a5.800 5.800 0 0 1-11.600 0c0-3 2.100-6 5.800-10zM12 16.500a3 3 0 0 0 3-3'), device: B(7, 3, 10, 18) + P('M11 18h2'), move: B(4, 5, 8, 14, 1.5) + P('M15.500 8.500L19 12l-3.500 3.500M19 12h-7'), settings: P('M4 8h8M18 8h2M4 16h2M12 16h8') + C(15, 8, 2.500) + C(9, 16, 2.500), help: C(12, 12, 8) + P('M9.800 9.700c0-3 4.700-3 4.700-.2 0 1.900-2.500 1.900-2.500 3.900M12 16.300v.01'),
  edit: P('M4.500 19.500l1-4L16 5l3 3L8.500 18.500zM13.500 7.500l3 3'), trash: P('M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.500 10.500v5.500M13.500 10.500v5.500'), send: P('M4 12l16-7.500-5.500 15-3.500-6zM11 13.500l4-4'), share: P('M12 15V4M8.500 7.500L12 4l3.500 3.500M6 12H5v8h14v-8h-1'), copy: B(9, 9, 11, 11) + P('M5.500 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5'), print: P('M7 8.500V4h10v4.500M7 17H4.500V8.500h15V17H17M7 14h10v6H7z'), download: P('M12 4v11M8.500 11.500L12 15l3.500-3.500M5 20h14'), upload: P('M12 15V4M8.500 7.500L12 4l3.500 3.500M5 20h14'), link: P('M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1'), paste: P('M9 5H6v15.500h12V5h-3') + B(9, 3.5, 6, 3.5, 1) + P('M9 12h6M9 15.500h4'), logout: P('M13.500 4.500H5v15h8.500M10.500 12H20M17 8.500l3.500 3.500-3.500 3.500'),
  phone: P('M6 4h3l1.500 4.500-2 1.500a12 12 0 0 0 5.500 5.500l1.500-2L20 15v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2z'), mail: B(3.5, 6, 17, 12) + P('M4 7.500l8 6 8-6'), pin: P('M12 20.500c-4.400-4.700-6.500-7.900-6.500-10.700a6.500 6.500 0 0 1 13 0c0 2.800-2.100 6-6.500 10.700z') + C(12, 9.8, 2.300), info: C(12, 12, 8) + P('M12 11.500v4.500M12 8v.01'), warning: P('M12 4.500l8.500 15h-17zM12 10v4.500M12 17v.01'), eye: P('M2.500 12c4.500-7.300 14.500-7.300 19 0-4.500 7.300-14.500 7.300-19 0z') + C(12, 12, 2.800), lock: B(5.5, 10.5, 13, 9.500) + P('M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500M12 14v2.500'), wifi: P('M4 9.500a12 12 0 0 1 16 0M7 13a7.500 7.500 0 0 1 10 0M12 17v.01'), offline: P('M4 9.500a12 12 0 0 1 4-2.300M12 6.500a12 12 0 0 1 8 3M7 13a7.500 7.500 0 0 1 3-1.700M12 17v.01M4.500 4.500l15 15'),
  star: P('M12 4l2.500 5.100 5.600.8-4 4 .9 5.600-5-2.700-5 2.700.9-5.600-4-4 5.600-.8z'), heart: P('M12 19.500C5.500 15 4 12 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300c0 2.700-1.500 5.700-8 10.200z'), decor: P('M12 20.500V11M12 11c0-3.700 2.200-6.300 6-6.800 0 4-2.300 6.500-6 6.800zM12 15c0-2.700-2-4.800-5.500-5.300 0 3.300 2.200 5.300 5.500 5.300z'), mic: B(9, 3.5, 6, 10.500, 3) + P('M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v2.500'), play: P('M8 5.500v13l10.500-6.500z'), pause: P('M8.500 6v12M15.500 6v12'), stop: B(6.5, 6.5, 11, 11), box: P('M4 13.500L6.500 6h11l2.500 7.500V19H4zM4 13.500h4.500l1 2.500h5l1-2.500H20'),
  car: P('M4 16.500v-4l2-6h12l2 6v4zM4 12.500h16M6 16.500V19M18 16.500V19M7.500 14.500h1M15.500 14.500h1'), train: B(6, 3.5, 12, 13.500, 3) + P('M6 11h12M9 14h.01M15 14h.01M8.500 17l-2 3.500M15.500 17l2 3.500'), plane: P('M10.500 13.500L4 11.500l1.500-1.500 6.500.5L16.500 6c1-1 2.500-1.500 3-1s0 2-1 3L14 12.500l.5 6.500-1.500 1.500-2-6.500-3 3v2l-1.500 1-1-3-3-1 1-1.500h2z'), music: C(7.5, 17.5, 2.500) + C(17, 15.5, 2.500) + P('M10 17.500V6.500l9.500-2v11M10 10l9.500-2'), tree: B(9, 3.5, 6, 4.500, 1) + B(3.5, 16, 6, 4.500, 1) + B(14.5, 16, 6, 4.500, 1) + P('M12 8v4M6.500 16v-4h11v4'), qr: B(4, 4, 6, 6, 1) + B(14, 4, 6, 6, 1) + B(4, 14, 6, 6, 1) + P('M14 14h2.500v2.500H14zM20 14v.01M17.500 20H20v-2.500M14 20v.01'), scales: P('M12 4v16M7.500 20h9M5 6.500h14M5 6.500L2.500 13a2.700 2.700 0 0 0 5 0zM19 6.500L16.500 13a2.700 2.700 0 0 0 5 0z'), sos: C(12, 12, 8) + P('M12 8v8M8 12h8'), language: C(12, 12, 8) + P('M4 12h16M12 4c5 5 5 11 0 16-5-5-5-11 0-16z'), rows: P('M4 6h16M4 12h16M4 18h16'), drag: C(9, 6, 0.8) + C(15, 6, 0.8) + C(9, 12, 0.8) + C(15, 12, 0.8) + C(9, 18, 0.8) + C(15, 18, 0.8),
};
const SAME = { checklist: 'plan', list: 'plan', tasks: 'plan', task: 'plan', guests: 'people', guest: 'people', more: 'all', grid: 'all', menu: 'rows', add: 'plus', ceremony: 'ceremonies', mandap: 'ceremonies', date: 'calendar', calendar2: 'calendar', today: 'sun', time: 'clock', slot: 'clock', chevron: 'next', forward: 'next', right: 'next', arrow: 'next', left: 'back', tick: 'check', done: 'check', x: 'close', cancel: 'close', whatsapp: 'chat', invite: 'send', jewel: 'jewellery', gem: 'jewellery', diamond: 'jewellery', rupee: 'budget', money: 'budget', bag: 'shopping', item: 'shopping', shop: 'vendors', store: 'vendors', vendor: 'vendors', venue: 'vendors', gift: 'gifts', shagun: 'gifts', sendoff: 'car', 'send-off': 'car', travel: 'car', pickup: 'car', delete: 'trash', bin: 'trash', pencil: 'edit', call: 'phone', place: 'pin', location: 'pin', gear: 'settings', alert: 'warning', warn: 'warning', person: 'user', bride: 'user', groom: 'user', explore: 'map', tradition: 'map', theme: 'themes', colours: 'themes', flower: 'decor', flowers: 'decor', bed: 'room', rooms: 'room', stay: 'room', hotel: 'room', email: 'mail', notes: 'note', doc: 'note', paper: 'note', purohit: 'lamp', booking: 'lamp', puja: 'lamp', seating: 'seat', payments: 'receipt', payment: 'receipt', bank: 'receipt', notifications: 'bell', devices: 'device', outfit: 'dress', card: 'cards', photo: 'photos', album: 'photos', empty: 'box', quotes: 'scales', quote: 'scales', checkin: 'qr', sangeet: 'music', performance: 'music', dish: 'food', voice: 'mic', 'help-now': 'sos', contact: 'sos', after: 'heart', relative: 'tree', trip: 'car', expense: 'budget', todo: 'my', 'guest-photos': 'camera' };
export const iconPath = (name) => ICONS[name] || ICONS[SAME[name]] || C(12, 12, 3);

// ---------- a line icon on a quiet square ----------
export const SPOTS = ['home', 'my', 'checklist', 'ceremonies', 'calendar', 'today', 'guests', 'family', 'person', 'vendors', 'purohit', 'seating', 'rooms', 'cards', 'send', 'dress', 'outfit', 'jewellery', 'shopping', 'food', 'budget', 'payments', 'gifts', 'notes', 'photos', 'explore', 'themes', 'ask', 'notifications', 'move', 'devices', 'settings', 'help', 'flowers', 'travel', 'paper', 'lamp', 'empty', 'lock', 'offline', 'quotes', 'checkin', 'sangeet', 'tree', 'help-now', 'after', 'language'];
export const spot = (name) => `<svg class="art-spot" viewBox="0 0 48 48" aria-hidden="true"><path class="tile" d="M0 0h48v48H0z"/><g transform="translate(12 12)">${iconPath(name)}</g></svg>`;
const KIND_SPOT = { guest: 'guests', vendor: 'vendors', booking: 'purohit', note: 'notes', todo: 'my', payment: 'payments', expense: 'budget', gift: 'gifts', jewel: 'jewellery', item: 'shopping', outfit: 'dress', dish: 'food', card: 'cards', ceremony: 'ceremonies', slot: 'today', quote: 'quotes', trip: 'travel', performance: 'sangeet', relative: 'tree', contact: 'help-now' };
export function spotFor(item) {
  const d = item?.data || item || {}, w = `${d.title || ''} ${d.name || ''}`.toLowerCase();
  if (item?.kind && item.kind !== 'task') return KIND_SPOT[item.kind] || 'lamp';
  const hit = [[/flower|garland|decor|stage|mandap/, 'flowers'], [/card|invit/, 'cards'], [/sare|dress|lehenga|sherwani|blouse|cloth|outfit|stitch|tailor|fitting/, 'dress'], [/gold|jewel|ring|bangle|necklace|thali|mangalsutra/, 'jewellery'], [/food|cater|menu|sweet|cake|cook|meal/, 'food'], [/photo|video|album/, 'photos'], [/pay|budget|money|advance|bank/, 'payments'], [/room|hotel|stay/, 'rooms'], [/car\b|bus|travel|ticket|passport|pack/, 'travel'], [/guest/, 'guests'], [/purohit|pandit|priest|qazi|granthi|shastri|officiant/, 'purohit'], [/gift/, 'gifts'], [/hall|venue|book/, 'vendors'], [/puja|lamp|havan|kalash/, 'lamp']].find(([re]) => re.test(w));
  return hit?.[1] || { need: 'lamp', shopping: 'shopping', jewellery: 'jewellery', food: 'food', guests: 'guests', paperwork: 'paper', travel: 'travel' }[d.area] || 'checklist';
}

// ---------- which ceremony is this ----------
const WORDS = [[/haldi|turmeric|pithi|gaye holud|mangala? ?snan|nalangu|ubtan|manjal|mayun|manjha/, 'haldi'], [/mehe?ndi|henna|rasm-e-hina/, 'mehendi'], [/baraa?t|procession|vara ?puja|milni|janavas|jaan\b/, 'baraat'], [/sangeet|music|cocktail|garba|dandiya|dance|party|bachelor|ladies/, 'sangeet'],
  [/recept|walima|valima|dinner|lunch|feast|bou ?bhat/, 'reception'], [/send|vidaa?i|bidaai|rukhsat|departure|appagint|car\b|travel|honeymoon/, 'sendoff'], [/engage|ring|roka|sagai|nischay|nichay|mangni|betroth|kurmai|tilak|misri|agree/, 'engagement'], [/nikah|nikaah|mehr/, 'nikah'], [/anand|akhand|gurdwara|ardaas|chunni/, 'anand'],
  [/church|mass|nuptial|rosary|roce|vow|blessing of/, 'church'], [/court|regist|notice|special marriage/, 'register'], [/buddh|lotus|paritta/, 'lotus'], [/puja|pooja|ganesh|ganapati|kalash|griha|satya|naandi|nandi|mangal|prayer|temple|homa|havan/, 'puja']];
export const SCENES = ['mandap', 'haldi', 'mehendi', 'baraat', 'sangeet', 'reception', 'sendoff', 'engagement', 'nikah', 'anand', 'church', 'register', 'lotus', 'puja'];
export function sceneFor(ceremony, faith = '') {
  const w = `${ceremony?.key || ''} ${ceremony?.name || ''} ${ceremony?.localName || ''}`.toLowerCase(), hit = WORDS.find(([re]) => re.test(w)), f = String(faith || '').toLowerCase();
  if (hit) return hit[1];
  return /muslim|islam/.test(f) ? 'nikah' : /sikh/.test(f) ? 'anand' : /christ/.test(f) ? 'church' : /buddh/.test(f) ? 'lotus' : /court|civil|secular/.test(f) ? 'register' : /parsi|zoroast/.test(f) ? 'reception' : 'mandap';
}

// ---------- older names ----------
export const scene = (name, theme) => silk(listOf(theme).length ? theme : null);
export const OUTFITS = ['saree', 'lehenga', 'gown', 'sherwani', 'kurta', 'dhoti', 'suit', 'sharara'];
export function outfitKind(words, side) {
  const w = String(words || '').toLowerCase();
  return /lehenga|lehnga|chaniya|ghagra|half saree|langa|skirt/.test(w) ? 'lehenga' : /sharara|gharara|salwar|anarkali|churidar|kameez/.test(w) ? 'sharara' : /gown|frock|dress|veil/.test(w) ? 'gown' : /sherwani|achkan|bandhgala|jodhpuri/.test(w) ? 'sherwani' : /dhoti|panche|veshti|mundu|pancha|dhotar/.test(w) ? 'dhoti' : /suit|blazer|tuxedo|coat|shirt|tie\b/.test(w) ? 'suit' : /kurta|pyjama|pajama|pathani/.test(w) ? 'kurta' : /sare|sari|silk|kanji|banaras|pattu|chunri|dupatta/.test(w) ? 'saree' : side === 'groom' ? 'sherwani' : 'saree';
}
export const outfit = (kind, colour) => swatch(colour);
export const FLOWERS = { marigold: ['', '', ''], rose: ['', '', ''], jasmine: ['', '', ''] };
export const garland = () => '', bloom = garland, flower = garland, toran = garland, diya = garland, paisley = garland;
// The wedding's colours by their old names, for the card designs.
const MARI = ['#8A5A1E', '#B98A3C', '#E3C27E'], ROSE = ['#5E1230', '#9C2B50', '#D9A0B4'], JASMINE = ['#D9CDB4', '#F4EEE0', '#D9B76A'];
const HOUSE = { night: '#083438', hill: '#062A2D', disc: '#0F5257', ring: '#8C6A22', sun: '#D9B76A', cloth: '#0F5257', cream: '#F7F1E3', shade: '#E6D7B4', drape: '#4F8A8E', wood: '#5B4320', brass: '#B98A3C', leaf: '#1D5B3A', f1: MARI, f2: ROSE };
const far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
export function palette(theme) {
  const raw = Array.isArray(theme) ? theme : theme?.decor?.colours || theme?.colours || [], cs = raw.filter((c) => HEX.test(c)), strong = cs.filter((c) => sat(c) > 60);
  if (strong.length < 2) return { ...HOUSE };
  const byDark = [...strong].sort((a, b) => lum(a) - lum(b)), deep = byDark.find((c) => lum(c) < 0.25) || '#8C1046';
  const sun = byDark.filter((c) => lum(c) > 0.28).at(-1) || HOUSE.sun, disc = lum(deep) < 0.05 ? mix(deep, '#ffffff', 0.18) : deep;
  const mid = strong.find((c) => far(c, deep) > 70 && far(c, sun) > 70) || mix(disc, sun, 0.5), words = JSON.stringify(theme?.decor || theme?.flowers || '').toLowerCase();
  const cloth = far(disc, sun) > 90 ? disc : mix(disc, '#1a0612', 0.35), blooms = [/marigold|genda/.test(words) && MARI, /jasmine|mogra|tuberose|lily|white/.test(words) && JASMINE, /rose|gulab|lotus/.test(words) && ROSE].filter(Boolean);
  return { ...HOUSE, night: mix(disc, '#14040f', 0.66), hill: mix(disc, '#0d030a', 0.84), disc, ring: mix(mid, disc, 0.15), sun, cloth, drape: mix(cloth, '#ffffff', 0.38),
    leaf: cs.find((c) => { const [r, g, b] = rgb(c); return g > r + 14 && g > b + 4 && lum(c) < 0.3; }) || HOUSE.leaf, f1: blooms[0] || MARI, f2: blooms[1] || (blooms[0] === ROSE ? JASMINE : ROSE) };
}
const n = (v) => +(+v).toFixed(1);
// An arch as a path, for borders of printed cards.
export function arch(x, y, w, h, kind = 'round') {
  const r = w / 2, x2 = x + w, cx = x + r, b = y + h;
  if (kind === 'point') return `M${x} ${b}V${n(y + h * 0.42)}Q${x} ${n(y + h * 0.16)} ${cx} ${y}Q${x2} ${n(y + h * 0.16)} ${x2} ${n(y + h * 0.42)}V${b}z`;
  if (kind === 'ogee') return `M${x} ${b}V${n(y + h * 0.45)}C${x} ${n(y + h * 0.18)} ${n(cx - r * 0.28)} ${n(y + h * 0.2)} ${cx} ${y}C${n(cx + r * 0.28)} ${n(y + h * 0.2)} ${x2} ${n(y + h * 0.18)} ${x2} ${n(y + h * 0.45)}V${b}z`;
  if (kind === 'foil') { const t = y + h * 0.44, u = r / 3.2; return `M${x} ${b}V${n(t)}a${n(u)} ${n(u)} 0 01${n(r * 0.18)} ${n(-h * 0.17)}a${n(u)} ${n(u)} 0 01${n(r * 0.36)} ${n(-h * 0.13)}Q${n(cx - r * 0.12)} ${n(y + h * 0.1)} ${cx} ${y}Q${n(cx + r * 0.12)} ${n(y + h * 0.1)} ${n(cx + r * 0.46)} ${n(t - h * 0.3)}a${n(u)} ${n(u)} 0 01${n(r * 0.36)} ${n(h * 0.13)}a${n(u)} ${n(u)} 0 01${n(r * 0.18)} ${n(h * 0.17)}V${b}z`; }
  return `M${x} ${b}V${n(y + r)}a${r} ${r} 0 01${w} 0V${b}z`;
}
