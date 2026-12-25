// Photos from guests, who have no account: a link (shown as a QR) per ceremony, and the family's side of it.
// A guest's phone keeps a random key; we keep only its hash.
import { randomUUID } from 'node:crypto';
import { fail, isFull, newToken, sha, netOf } from './auth.js';
import { pictureRows, readPhoto, sendPicture } from './photos.js';

const DAY = 864e5, HOUR = 36e5, QUARTER = 9e5;
export const PER_GUEST = 20, PER_WEDDING = 300, PER_PLACE = 240;
const MAX_SENDERS = 2000, JOINS = 400, DAYS_AFTER = 30, DAYS_NO_DATE = 180;
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ENDED = 'This photo link has ended. Please ask the family for a new one.', GONE = 'We could not find that photo.';
const BLOCKED = 'You cannot add photos here any more. Please speak to the family.';

export const guestPhotoRows = (list) => list.flatMap((p) => [['photo_bytes', `g:${p.id}`], ['photo_bytes', `g:${p.id}:t`], ['guest_photos', p.id]]);

export function createGuestPhotos({ db, write, tell, now, appUrl, titleOf }) {
  const FULL_ONLY = 'You can look at these photos, but not change them.';
  const byAge = (a, b) => a.created - b.created;
  const used = (photos, sender) => photos.filter((p) => p.sender_id === sender).length;
  const leftFor = (photos, sender) => Math.max(0, Math.min(PER_GUEST - used(photos, sender), PER_WEDDING - photos.length));

  async function ceremonyOf(link) {
    const r = link.ceremony_id ? await db.get('items', link.ceremony_id) : null;
    return r && !Number(r.deleted) && r.kind === 'ceremony' && r.wedding_id === link.wedding_id ? JSON.parse(r.data) : null;
  }
  // The link ends 30 days after the wedding, or after its own ceremony if that is later. It moves with the date.
  function endOf(link, wedding, ceremony) {
    const last = [JSON.parse(wedding.data).date, ceremony?.date].filter(Boolean).sort().at(-1);
    return last ? Date.parse(`${last}T00:00:00+05:30`) + (DAYS_AFTER + 1) * DAY : Number(link.created) + DAYS_NO_DATE * DAY;
  }

  // ---------- the guest's side ----------
  async function openLink(token) {
    const [link] = /^[\w-]{20,60}$/.test(token) ? await db.find('guest_links', { token }, { limit: 1 }) : [];
    const wedding = link && Number(link.open) ? await db.get('weddings', link.wedding_id) : null;
    if (!wedding) fail(404, ENDED);
    const ceremony = await ceremonyOf(link);
    if (endOf(link, wedding, ceremony) <= now()) fail(404, ENDED);
    return { link, wedding, ceremony };
  }
  async function senderOf(c, wid) {
    const s = c.guestKey && await db.get('guest_senders', sha(c.guestKey));
    return s?.wedding_id === wid ? s : null;
  }
  const inLink = (p, link) => p.wedding_id === link.wedding_id && (!link.ceremony_id || p.ceremony_id === link.ceremony_id);
  const forGuest = (p, me) => ({ id: p.id, name: p.name, mine: p.sender_id === me?.id, state: p.state, created: Number(p.created) });
  async function onePhoto(id, link) {
    const p = UUID.test(id) ? await db.get('guest_photos', id.toLowerCase()) : null;
    return p && inLink(p, link) ? p : fail(404, GONE);
  }

  // ---------- the family's side ----------
  const linkRow = async (id, wid) => { const l = UUID.test(id) ? await db.get('guest_links', id.toLowerCase()) : null; return l?.wedding_id === wid ? l : fail(404, 'We could not find that link.'); };
  const showLink = async (c, l, wedding, senders) => ({
    id: l.id, ceremony: l.ceremony_id || null, url: `${appUrl || c.origin}/p/${l.token}`, open: Boolean(Number(l.open)), approve: Boolean(Number(l.approve)),
    ends: endOf(l, wedding, await ceremonyOf(l)), senders: senders.filter((s) => s.link_id === l.id).length,
  });
  const forFamily = (p) => ({ id: p.id, ceremony: p.ceremony_id || null, name: p.name, sender: p.sender_id, state: p.state, asked: Number(p.asked) === 1, created: Number(p.created) });
  const chosen = (b) => {
    if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 200 || b.ids.some((x) => typeof x !== 'string' || !UUID.test(x))) fail(400, 'Please choose some photos.');
    return new Set(b.ids.map((x) => x.toLowerCase()));
  };
  const pick = async (wid, ids) => {
    const list = (await db.find('guest_photos', { wedding_id: wid })).filter((p) => ids.has(p.id));
    return list.length ? list : fail(404, GONE);  // some may be gone already; the rest still counts
  };
  const flags = (b, names) => { const f = {}; for (const k of names) if (k in b && typeof b[k] !== 'boolean') f[k] = 'Please choose yes or no'; if (Object.keys(f).length) fail(400, 'Please check the details below.', f); };

  const routes = [
    ['GET', '/api/p/:token', {}, async (c, token) => {
      c.take('token', `p:${c.ip}`, 12_000, QUARTER);  // a whole wedding can be on the wifi of one hall
      const { link, wedding, ceremony } = await openLink(token), wid = link.wedding_id, w = JSON.parse(wedding.data);
      const [me, photos] = await Promise.all([senderOf(c, wid), db.find('guest_photos', { wedding_id: wid })]);
      return { body: {
        title: titleOf(w), ceremony: ceremony && { name: ceremony.name, localName: ceremony.localName || null, date: ceremony.date || null }, theme: w.theme || null, traditionId: w.traditionId || null,
        approve: Boolean(Number(link.approve)), max: PER_GUEST, full: photos.length >= PER_WEDDING,
        me: me && { name: me.name, left: leftFor(photos, me.id), blocked: Boolean(Number(me.blocked)) },
        photos: photos.filter((p) => inLink(p, link) && (p.state === 'shown' || p.sender_id === me?.id)).sort(byAge).reverse().map((p) => forGuest(p, me)),
      } };
    }],
    ['POST', '/api/p/:token/join', {}, async (c, token) => {
      const name = typeof c.body.name === 'string' ? c.body.name.replace(/[\p{C}\s]+/gu, ' ').trim() : '', f = {};
      if (!name || name.length > 80) f.name = 'Please enter your name';
      if (c.body.agree !== true) f.agree = 'Please tick this to go on';
      if (Object.keys(f).length) fail(400, 'Please check the details below.', f);
      const key = newToken(), { link } = await openLink(token);
      c.take('token', `pjoin:${link.id}:${c.ip}`, JOINS, HOUR);  // a hall of guests on one wifi still fits
      await write(link.wedding_id, () => openLink(token), async ({ link: l }) => {
        // Only people who added a photo count, and names that never did are forgotten after a day, so nobody can fill the list.
        const [senders, photos] = await Promise.all([db.find('guest_senders', { wedding_id: l.wedding_id }), db.find('guest_photos', { wedding_id: l.wedding_id })]), busy = new Set(photos.map((p) => p.sender_id));
        if (senders.filter((s) => busy.has(s.id) || Number(s.blocked)).length >= MAX_SENDERS) fail(400, 'Too many people have joined. Please ask the family.');
        const old = senders.filter((s) => !busy.has(s.id) && !Number(s.blocked) && Number(s.created) < now() - DAY).slice(0, 2000);
        return { dels: old.map((s) => ['guest_senders', s.id]), puts: [['guest_senders', { id: sha(key), wedding_id: l.wedding_id, link_id: l.id, name, blocked: 0, created: now() }]], reply: {} };
      });
      return { status: 201, body: { key, name } };
    }],
    ['POST', '/api/p/:token/photos', { max: 1.2 * 1024 * 1024 }, async (c, token) => {
      c.take('token', `pup:${c.ip}`, 4000, HOUR);
      const { link: { wedding_id: wid } } = await openLink(token), me = (await senderOf(c, wid)) || fail(401, 'Please enter your name first.');
      c.take('token', `pme:${me.id}`, 90, HOUR);
      const id = c.body.id == null ? randomUUID() : UUID.test(c.body.id) ? c.body.id.toLowerCase() : fail(400, 'That photo has a wrong id.');
      const pic = readPhoto(c.body);
      let fresh = false;
      const { rev, ...body } = await write(wid, () => openLink(token), async ({ link }) => {
        const [s, photos, old] = await Promise.all([db.get('guest_senders', me.id), db.find('guest_photos', { wedding_id: wid }), db.get('guest_photos', id)]);
        if (!s || Number(s.blocked)) fail(403, BLOCKED);
        if (old) return old.sender_id === me.id ? { reply: { photo: forGuest(old, me), left: leftFor(photos, me.id) } } : fail(409, 'This was already saved.');
        if (photos.length >= PER_WEDDING) fail(400, 'The album is full. Thank you for wanting to share.');
        if (used(photos, me.id) >= PER_GUEST) fail(400, 'You have added {n} photos, which is the most for one person. Thank you.', undefined, { n: PER_GUEST });
        const row = { id, wedding_id: wid, ceremony_id: link.ceremony_id, sender_id: me.id, name: s.name, mime: pic.image.mime, size: pic.image.size, state: Number(link.approve) ? 'waiting' : 'shown', asked: 0, created: now() };
        // One phone under many names must not fill the album alone. Wide, because the guests in one hall share an address.
        c.take('token', `pfill:${wid}:${netOf(c.ip)}`, PER_PLACE, 24 * HOUR);
        fresh = true;
        return { puts: [...pictureRows(id, pic, 'g:'), ['guest_photos', row]], reply: { photo: forGuest(row, me), left: leftFor([...photos, row], me.id) } };
      });
      if (fresh) tell.emit({ type: 'guest_photo', wid, state: body.photo.state });
      return { status: 201, body };
    }],
    ['GET', '/api/p/:token/photos/:photo', {}, async (c, token, id) => {
      c.take('token', `pimg:${c.ip}`, 60_000, QUARTER);
      const { link } = await openLink(token), p = await onePhoto(id, link);
      if (p.state !== 'shown' && (await senderOf(c, link.wedding_id))?.id !== p.sender_id) fail(404, GONE);
      return sendPicture(db, `g:${p.id}`, c.query.get('thumb') === '1', 'private, max-age=60');  // short: it may be taken down
    }],
    // Anyone with the link may ask. The photo comes down at once and the family decides; after that it is not taken down again.
    ['POST', '/api/p/:token/photos/:photo/remove', {}, async (c, token, id) => {
      c.take('token', `pask:${c.ip}`, 60, HOUR);
      const { link } = await openLink(token), first = await onePhoto(id, link), me = await senderOf(c, link.wedding_id), mine = me?.id === first.sender_id;
      if (!mine && first.state !== 'shown') fail(404, GONE);
      let news = false;
      const { rev, ...body } = await write(link.wedding_id, () => openLink(token), async ({ link: l }) => {
        const p = await onePhoto(id, l);
        if (mine) return { dels: guestPhotoRows([p]), reply: { gone: true } };
        if (Number(p.asked) === 1) return { reply: { asked: true } };
        news = true;
        return { puts: [['guest_photos', { ...p, state: Number(p.asked) === 2 ? p.state : 'waiting', asked: 1 }]], reply: { asked: true } };
      });
      if (news) tell.emit({ type: 'guest_photo_asked', wid: link.wedding_id });
      return { body };
    }],

    ['GET', '/api/weddings/:id/guest-photos', { user: true, wedding: 'view' }, async (c, wid) => {
      const [links, photos, senders] = await Promise.all(['guest_links', 'guest_photos', 'guest_senders'].map((t) => db.find(t, { wedding_id: wid })));
      const newest = photos.sort(byAge).reverse();
      if (!isFull(c.member)) return { body: { links: [], senders: [], left: 0, photos: newest.filter((p) => p.state === 'shown').map((p) => ({ ...forFamily(p), sender: null, asked: false })) } };
      return { body: {
        links: await Promise.all(links.sort(byAge).map((l) => showLink(c, l, c.wedding, senders))), photos: newest.map(forFamily), left: Math.max(0, PER_WEDDING - photos.length),
        senders: senders.sort(byAge).map((s) => ({ id: s.id, name: s.name, blocked: Boolean(Number(s.blocked)), photos: used(photos, s.id) })),
      } };
    }],
    ['PATCH', '/api/weddings/:id/guest-photos', { user: true, wedding: 'view' }, async (c, wid) => {
      const ids = chosen(c.body), { state } = c.body;
      if (!['shown', 'hidden'].includes(state)) fail(400, 'Please choose show or hide.');
      return { body: await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        if (!isFull(member)) fail(403, FULL_ONLY);
        const list = (await pick(wid, ids)).map((p) => ({ ...p, state, asked: Number(p.asked) ? 2 : 0 }));
        return { puts: list.map((p) => ['guest_photos', p]), reply: { photos: list.map(forFamily) } };
      }) };
    }],
    ['DELETE', '/api/weddings/:id/guest-photos', { user: true, wedding: 'view' }, async (c, wid) => {
      const ids = chosen(c.body);
      return { body: await write(wid, () => c.access(wid, 'view'), async ({ member }) => {
        if (!isFull(member)) fail(403, FULL_ONLY);
        return { dels: guestPhotoRows(await pick(wid, ids)), reply: { ok: true } };
      }) };
    }],
    ['POST', '/api/weddings/:id/guest-photos/links', { user: true, wedding: 'own' }, async (c, wid) => {
      flags(c.body, ['approve']);
      const id = typeof c.body.ceremony === 'string' ? c.body.ceremony.toLowerCase() : '';
      let row;
      const { rev } = await write(wid, () => c.access(wid, 'own'), async ({ wedding }) => {
        const probe = { wedding_id: wid, ceremony_id: id, created: now() }, ceremony = id && UUID.test(id) ? await ceremonyOf(probe) : null;
        if (id && !ceremony) fail(404, 'We could not find that ceremony.');
        if (endOf(probe, wedding, ceremony) <= now()) fail(400, 'The wedding was more than 30 days ago, so this link would not open. Please check the date.');
        const old = (await db.find('guest_links', { wedding_id: wid })).find((l) => l.ceremony_id === id);
        row = old ? { ...old, open: 1, ...('approve' in c.body ? { approve: c.body.approve ? 1 : 0 } : {}) } : { id: randomUUID(), ...probe, token: newToken(16), open: 1, approve: c.body.approve === false ? 0 : 1 };
        return { puts: [['guest_links', row]], reply: {} };
      });
      return { status: 201, body: { ...(await showLink(c, row, c.wedding, await db.find('guest_senders', { wedding_id: wid }))), rev } };
    }],
    ['PATCH', '/api/weddings/:id/guest-photos/links/:link', { user: true, wedding: 'own' }, async (c, wid, id) => {
      flags(c.body, ['open', 'approve', 'renew']);
      let row;
      const { rev } = await write(wid, () => c.access(wid, 'own'), async () => {
        row = { ...await linkRow(id, wid) };
        for (const k of ['open', 'approve']) if (k in c.body) row[k] = c.body[k] ? 1 : 0;
        if (c.body.renew) Object.assign(row, { token: newToken(16), open: 1 });
        return { puts: [['guest_links', row]], reply: {} };
      });
      return { body: { ...(await showLink(c, row, c.wedding, await db.find('guest_senders', { wedding_id: wid }))), rev } };
    }],
    ['DELETE', '/api/weddings/:id/guest-photos/links/:link', { user: true, wedding: 'own' }, async (c, wid, id) => ({
      body: await write(wid, () => c.access(wid, 'own'), async () => ({ dels: [['guest_links', (await linkRow(id, wid)).id]], reply: { ok: true } })),
    })],
    ['PATCH', '/api/weddings/:id/guest-photos/senders/:sender', { user: true, wedding: 'own' }, async (c, wid, id) => {
      if (typeof c.body.blocked !== 'boolean') fail(400, 'Please choose yes or no.');
      flags(c.body, ['renew']);
      let row = null;
      const body = await write(wid, () => c.access(wid, 'own'), async () => {
        const s = /^[0-9a-f]{64}$/.test(id) ? await db.get('guest_senders', id) : null;
        if (s?.wedding_id !== wid) fail(404, 'We could not find that person.');
        const hide = c.body.blocked ? (await db.find('guest_photos', { wedding_id: wid })).filter((p) => p.sender_id === id && p.state !== 'hidden') : [];
        // They could join again under another name, so from now on the family looks first. renew: also a new address, the old QR stops.
        const links = c.body.blocked ? (await db.find('guest_links', { wedding_id: wid })).map((l) => ({ ...l, approve: 1, ...(c.body.renew && l.id === s.link_id ? { token: newToken(16), open: 1 } : {}) })) : [];
        row = links.find((l) => l.id === s.link_id) || null;
        return { puts: [...links.map((l) => ['guest_links', l]), ['guest_senders', { ...s, blocked: c.body.blocked ? 1 : 0 }], ...hide.map((p) => ['guest_photos', { ...p, state: 'hidden' }])], reply: { ok: true, hidden: hide.length } };
      });
      return { body: { ...body, link: row && await showLink(c, row, c.wedding, await db.find('guest_senders', { wedding_id: wid })) } };
    }],
    ['GET', '/api/guest-photos/:photo', { user: true }, async (c, id) => {
      const p = UUID.test(id) ? await db.get('guest_photos', id.toLowerCase()) : null, member = p && await db.get('members', `${p.wedding_id}:${c.user.id}`);
      if (!member || (p.state !== 'shown' && !isFull(member))) fail(404, GONE);
      return sendPicture(db, `g:${p.id}`, c.query.get('thumb') === '1', 'private, max-age=3600');
    }],
  ];
  return { routes };
}
