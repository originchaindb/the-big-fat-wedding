// Photos and voice notes: what we know about one is in `photos` or `sounds`, the bytes in `photo_bytes` (base64 text).
// OriginChainDB takes a request of up to 8 MiB and sets no smaller limit for a row,
// so a whole picture (at most 700 KB, 934 KB as base64) fits in one row. Two tables keep lists from reading pictures.
import { randomUUID } from 'node:crypto';
import { fail, isFull, seesKind as seesByRole, seesMoney, visible as visibleByRole } from './auth.js';

export const PHOTO_KINDS = new Set(['task', 'outfit', 'note', 'item', 'jewel', 'gift', 'vendor', 'booking', 'expense', 'payment', 'ceremony', 'card', 'quote', 'relative', 'trip', 'performance']);
const MAX = 700 * 1024, MAX_THUMB = 60 * 1024, PER_ITEM = 12, PER_WEDDING = 1000;
const MAX_SOUND = 1024 * 1024, MAX_SECONDS = 61, SOUNDS_PER_ITEM = 10, SOUNDS_PER_WEDDING = 500;
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const GONE = 'We could not find that photo.', NO_SOUND = 'We could not find that voice note.', NOT_FOUND = 'We could not find that.';

// ---------- two exceptions to the roles of auth.js ----------
// Everyone in a wedding sees who to call in an emergency, and whoever may see money sees the quotes.
const seenAs = (m, kind) => (kind === 'contact' && m?.role === 'helper' ? { ...m, role: 'viewer' } : kind === 'quote' && !isFull(m) && ['helper', 'viewer'].includes(m?.role) && seesMoney(m) ? { ...m, role: 'editor' } : m);
export const seesKind = (m, kind) => seesByRole(seenAs(m, kind), kind);
export const visible = (m, row) => visibleByRole(seenAs(m, row?.kind), row);

// ---------- pictures ----------
export function imageType(b) {
  if (b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 60 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}
// The phone already removes where and when a photo was taken. This does it again, for any other sender.
// Gives null for a file that is not built as it should be.
function withoutPlace(b, mime) {
  const keep = [];
  if (mime === 'image/jpeg') {
    keep.push(b.subarray(0, 2));
    for (let i = 2; i + 4 <= b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd9) { keep.push(b.subarray(i, i + 2)); return Buffer.concat(keep); }
      let end = i + 2 + b.readUInt16BE(i + 2);
      if (end > b.length) return null;
      const icc = m === 0xe2 && b.toString('latin1', i + 4, i + 15) === 'ICC_PROFILE', extra = (m > 0xe0 && m <= 0xef && m !== 0xee && !icc) || m === 0xfe;
      if (m === 0xda) while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;  // the picture itself
      if (!extra) keep.push(b.subarray(i, end));
      i = end;
    }
    if (b.at(-2) === 0xff && b.at(-1) === 0xd9) keep.push(b.subarray(-2));
    return Buffer.concat(keep);
  }
  if (mime === 'image/png') {
    keep.push(b.subarray(0, 8));
    for (let i = 8; i + 12 <= b.length;) {
      const end = i + 12 + b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8);
      if (end > b.length) return null;
      if (/^[A-Z]/.test(type) || ['iCCP', 'gAMA', 'cHRM', 'sRGB', 'tRNS', 'sBIT', 'pHYs'].includes(type)) keep.push(b.subarray(i, end));
      i = end;
      if (type === 'IEND') return Buffer.concat(keep);
    }
    return null;
  }
  for (let i = 12; i + 8 <= b.length;) {
    const type = b.toString('latin1', i, i + 4), size = b.readUInt32LE(i + 4), end = Math.min(i + 8 + size + (size % 2), b.length);
    if (i + 8 + size > b.length) return null;
    if (type !== 'EXIF' && type !== 'XMP ') { const part = Buffer.from(b.subarray(i, end)); if (type === 'VP8X') part[8] &= ~0x0c; keep.push(part); }
    i = end;
  }
  const body = Buffer.concat(keep), head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}
const fromBase64 = (text) => (/^[A-Za-z0-9+/]+={0,2}$/.test(text) ? Buffer.from(text, 'base64') : Buffer.alloc(0));
// Plain base64 or a data: address, as a canvas gives it.
export function readImage(v, max, name) {
  if (typeof v !== 'string') fail(400, 'Please choose a photo.', { [name]: 'Please choose a photo' });
  const text = v.replace(/^data:image\/[a-z+]+;base64,/, '');
  if (text.length > Math.ceil(max / 3) * 4) fail(413, 'That photo is too big. Please try a smaller one.');
  const bytes = fromBase64(text), mime = imageType(bytes), bare = mime && withoutPlace(bytes, mime);
  if (!mime || bytes.length > max || (!bare && /Exif|XML:com|xmpmeta/.test(bytes.toString('latin1')))) fail(400, 'We could not read that photo. Please use a JPEG, PNG or WebP picture.', { [name]: 'We could not read that photo' });
  const out = bare || bytes;
  return { mime, size: out.length, base64: out.toString('base64') };
}
export const readPhoto = (b) => ({ image: readImage(b.image, MAX, 'image'), thumb: readImage(b.thumb, MAX_THUMB, 'thumb') });
// The rows of bytes for one photo. before: guest photos use g:, so an id a guest chose can never touch a family photo.
export const pictureRows = (id, { image, thumb }, before = '') => [['photo_bytes', { id: `${before}${id}`, data: image.base64 }], ['photo_bytes', { id: `${before}${id}:t`, data: thumb.base64 }]];
export async function sendPicture(db, key, thumb, cache) {
  const row = await db.get('photo_bytes', thumb ? `${key}:t` : key);
  if (!row) fail(404, GONE);
  const raw = Buffer.from(row.data, 'base64');
  return { raw, type: imageType(raw) || 'application/octet-stream', headers: { 'cache-control': cache, 'content-disposition': 'inline' } };
}
// Everything to delete for these rows, as [table, id].
export const photoRows = (list) => list.flatMap((p) => [['photo_bytes', p.id], ['photo_bytes', `${p.id}:t`], ['photos', p.id]]);
export const soundRows = (list) => list.flatMap((s) => [['photo_bytes', `s:${s.id}`], ['sounds', s.id]]);

// ---------- voice notes ----------
export function audioType(b) {
  if (b.length < 40) return '';
  const at = (i, n) => b.toString('latin1', i, i + n);
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm';
  if (at(0, 4) === 'OggS') return 'audio/ogg';
  if (at(4, 4) === 'ftyp') return 'audio/mp4';
  if (at(0, 4) === 'RIFF' && at(8, 4) === 'WAVE') return 'audio/wav';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'audio/aac';
  if (at(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'audio/mpeg';
  return '';
}
function readSound(b) {
  const f = (m) => ({ audio: m }), n = Number(b.seconds);
  if (typeof b.audio !== 'string' || !b.audio) fail(400, 'Please record something first.', f('Please record something first'));
  const text = b.audio.replace(/^data:(audio|video)\/[\w.+-]+(;[\w-]+=("[^"]*"|[^;,"]*))*;base64,/, '');
  if (text.length > Math.ceil(MAX_SOUND / 3) * 4) fail(413, 'That voice note is too long. Please keep it under one minute.');
  const bytes = fromBase64(text), mime = audioType(bytes);
  if (!mime || bytes.length > MAX_SOUND) fail(400, 'We could not read that recording. Please try again.', f('Please record it again'));
  if (typeof b.seconds === 'object' || !(n > 0) || n > MAX_SECONDS) fail(400, 'Please keep it under one minute.', { seconds: 'Please keep it under one minute' });
  return { mime, size: bytes.length, base64: bytes.toString('base64'), seconds: Math.min(60, Math.max(1, Math.round(n))) };
}

export function createPhotos({ db, write, memberOf, limiter, now }) {
  const show = (p) => ({ id: p.id, item: p.item_id, by: p.user_id, created: Number(p.created) });
  const showSound = (s) => ({ ...show(s), seconds: Number(s.seconds) });
  async function seen(table, id, user, gone) {
    const file = UUID.test(id) && await db.get(table, id.toLowerCase()), member = file && await memberOf(file.wedding_id, user.id);
    if (!member || !visible(member, await db.get('items', file.item_id))) fail(404, gone);
    return file;
  }
  // May this person add to this item? Helpers may, on tasks they can see. A voice note may also go on one's own list.
  function mayAdd(member, row, sound) {
    if (!visible(member, row)) fail(404, NOT_FOUND);
    const own = sound && row.kind === 'todo';
    if (!PHOTO_KINDS.has(row.kind) && !own) fail(400, sound ? 'Voice notes cannot be added here.' : 'Photos cannot be added here.');
    if (!isFull(member) && !own && !(member.role === 'helper' && row.kind === 'task')) fail(403, 'You can look at this plan, but not change it.');
  }
  const itemOf = (v) => { const id = typeof v === 'string' ? v.toLowerCase() : ''; return UUID.test(id) ? id : fail(404, NOT_FOUND); };
  const listOf = (table, name, look) => async (c, wid) => {
    const item = itemOf(c.query.get('item'));
    if (!visible(c.member, await db.get('items', item))) fail(404, NOT_FOUND);
    return { body: { [name]: (await db.find(table, { item_id: item })).filter((p) => p.wedding_id === wid).sort((a, b) => a.created - b.created).map(look) } };
  };
  const removal = (table, rows, gone, words) => async (c, id) => {
    const file = await seen(table, id, c.user, gone);
    return { body: await write(file.wedding_id, () => c.access(file.wedding_id, 'view'), async ({ member }) => {
      const p = await db.get(table, file.id);
      if (!p) fail(404, gone);
      if (p.user_id !== c.user.id && member.role !== 'owner') fail(403, words);
      return { dels: rows([p]), reply: { ok: true } };
    }) };
  };

  const routes = [
    ['POST', '/api/weddings/:id/photos', { user: true, wedding: 'view', max: 1.2 * 1024 * 1024 }, async (c, wid) => {
      limiter.take('upload', c.user.id);
      const item = itemOf(c.body.item);
      mayAdd(c.member, await db.get('items', item));
      const pic = readPhoto(c.body);
      return { status: 201, body: await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        mayAdd(member, await db.get('items', item));
        const all = await db.find('photos', { wedding_id: wid });
        if (all.length >= PER_WEDDING) fail(400, 'This plan already has {n} photos. Please delete some first.', undefined, { n: PER_WEDDING });
        if (all.filter((p) => p.item_id === item).length >= PER_ITEM) fail(400, 'You can add up to {n} photos here.', undefined, { n: PER_ITEM });
        const row = { id: randomUUID(), wedding_id: wid, item_id: item, user_id: c.user.id, mime: pic.image.mime, size: pic.image.size, created: now() };
        return { puts: [...pictureRows(row.id, pic), ['photos', row]], reply: { photo: show(row) } };
      }) };
    }],
    ['GET', '/api/weddings/:id/photos', { user: true, wedding: 'view' }, listOf('photos', 'photos', show)],
    ['GET', '/api/photos/:pid', { user: true }, async (c, pid) => sendPicture(db, (await seen('photos', pid, c.user, GONE)).id, c.query.get('thumb') === '1', 'private, max-age=86400')],
    ['DELETE', '/api/photos/:pid', { user: true }, removal('photos', photoRows, GONE, 'Only the person who added this photo, or the admin, can delete it.')],

    ['POST', '/api/weddings/:id/sounds', { user: true, wedding: 'view', max: 1.5 * 1024 * 1024 }, async (c, wid) => {
      limiter.take('upload', c.user.id);
      const item = itemOf(c.body.item), id = c.body.id == null ? randomUUID() : itemOf(c.body.id);
      mayAdd(c.member, await db.get('items', item), true);
      const s = readSound(c.body);
      return { status: 201, body: await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        mayAdd(member, await db.get('items', item), true);
        const old = await db.get('sounds', id);
        if (old) return old.wedding_id === wid && old.item_id === item && old.user_id === c.user.id ? { reply: { sound: showSound(old) } } : fail(409, 'This was already saved.');
        const all = await db.find('sounds', { wedding_id: wid });
        if (all.length >= SOUNDS_PER_WEDDING) fail(400, 'This plan already has {n} voice notes. Please delete some first.', undefined, { n: SOUNDS_PER_WEDDING });
        if (all.filter((x) => x.item_id === item).length >= SOUNDS_PER_ITEM) fail(400, 'You can add up to {n} voice notes here.', undefined, { n: SOUNDS_PER_ITEM });
        const row = { id, wedding_id: wid, item_id: item, user_id: c.user.id, mime: s.mime, size: s.size, seconds: s.seconds, created: now() };
        return { puts: [['photo_bytes', { id: `s:${id}`, data: s.base64 }], ['sounds', row]], reply: { sound: showSound(row) } };
      }) };
    }],
    ['GET', '/api/weddings/:id/sounds', { user: true, wedding: 'view' }, listOf('sounds', 'sounds', showSound)],
    ['GET', '/api/sounds/:sound', { user: true }, async (c, id) => {
      const s = await seen('sounds', id, c.user, NO_SOUND), row = (await db.get('photo_bytes', `s:${s.id}`)) || fail(404, NO_SOUND);
      return { raw: Buffer.from(row.data, 'base64'), type: s.mime, ranges: true, headers: { 'cache-control': 'private, max-age=86400', 'content-disposition': 'inline' } };
    }],
    ['DELETE', '/api/sounds/:sound', { user: true }, removal('sounds', soundRows, NO_SOUND, 'Only the person who recorded this, or the admin, can delete it.')],
  ];
  return { routes };
}
