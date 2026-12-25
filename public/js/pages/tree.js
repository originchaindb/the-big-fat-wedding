// The family tree of both sides, and who in it is invited. /tree, /tree?who=<person>
import { S, add, avatar, call, canEdit, form, get, go, hrefOf, html, icon, list, refresh, save, saveMany, remove, sheet, showErrors, fields, toast, ui, whatsapp } from '../core.js';
import { label, listText, t, tn, word } from '../i18n.js';
import { plain } from './tasks.js';

const view = { wid: null, side: null, how: 'tree' };
const all = () => list('relative').sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
const person = (id) => { const p = get(id); return p?.kind === 'relative' ? p : null; };
const first = (n) => n.trim().split(/\s+/)[0];
const OF = { bride: t('Bride’s side'), groom: t('Groom’s side') };

// ---------- how people belong together ----------
export const partnerOf = (p) => person(p.partner) || all().find((x) => x.partner === p.id) || null;
const parentsOf = (p) => (p.parents || []).map(person).filter((x) => x && x.id !== p.id);
const childrenOf = (p) => all().filter((x) => x.id !== p.id && x.parents?.includes(p.id));
const siblingsOf = (p) => { const up = new Set(parentsOf(p).map((x) => x.id)); return up.size ? all().filter((x) => x.id !== p.id && x.parents?.some((id) => up.has(id))) : []; };
// One side as families: [{ people: [person, partner?], children: [family], see: [people already shown above] }]. Nobody is drawn twice, nobody is left out.
export function families(side) {
  const mine = all().filter((p) => (p.side || 'bride') === side), here = new Set(mine.map((p) => p.id)), seen = new Set();
  const up = (p) => parentsOf(p).filter((x) => here.has(x.id));
  const make = (p) => {
    const mate = partnerOf(p), people = [p, ...(mate && !seen.has(mate.id) ? [mate] : [])];
    people.forEach((x) => seen.add(x.id));
    const kids = mine.filter((x) => people.some((y) => x.parents?.includes(y.id))), see = kids.filter((k) => seen.has(k.id) && !people.includes(k));
    return { people, see, children: kids.map((k) => (seen.has(k.id) ? null : make(k))).filter(Boolean) };
  };
  // The oldest come first: people with no parents here whose partner has none either. The longest families lead.
  const depth = (p, been = new Set()) => (been.has(p.id) ? 0 : (been.add(p.id), 1 + Math.max(0, ...childrenOf(p).map((c) => depth(c, been)))));
  const tops = mine.filter((p) => !up(p).length && !(partnerOf(p) && up(partnerOf(p)).length)).sort((a, b) => depth(b) - depth(a));
  const out = [];
  for (const p of [...tops, ...mine]) if (!seen.has(p.id)) out.push(make(p));
  return out;
}

// ---------- invitations ----------
const isCouple = (p) => /^(the )?(bride|groom)$/i.test((p.relation || '').trim());
const asked = (g) => !!g.sent || (!!g.how && g.how !== 'not yet');
// 'none' not on the guest list, 'listed' on it but not invited yet, 'yes', 'late', 'couple'
export function invited(p) {
  if (p.late) return 'late';
  if (isCouple(p)) return 'couple';
  const g = get(p.guest);
  return g?.kind !== 'guest' ? 'none' : asked(g) || g.status !== 'waiting' ? 'yes' : 'listed';
}
const SAYS = { none: t('Not on the guest list'), listed: t('Not invited yet'), yes: t('Invited'), late: t('In loving memory'), couple: '' };
const stateOf = (p) => { const s = invited(p), g = get(p.guest); return s === 'yes' && g?.status === 'coming' ? t('Coming') : s === 'yes' && g?.status === 'not coming' ? t('Not coming') : SAYS[s]; };
const mark = (p) => { const s = invited(p); return s !== 'couple' && html`<span class="flex small ${s === 'yes' ? 't-leaf' : 'muted'}" style="gap:4px;${s === 'none' || s === 'listed' ? 'color:var(--due-text)' : ''}">${s === 'yes' && icon('check', 16)}${stateOf(p)}</span>`; };

// ---------- the drawing: every family is a box, its children hang below on a line ----------
const face = (p) => html`<a class="row" style="min-height:56px;padding:6px 0" href="/tree?who=${p.id}">${avatar(p.name, 40)}<span class="row-main"><span class="row-title">${p.name}</span>${p.relation && html`<span class="row-sub">${t(p.relation)}</span>`}${mark(p)}</span></a>`;
const box = (f) => html`<div class="panel plain" style="display:flex;flex-wrap:wrap;gap:0 16px;padding:4px 14px">${f.people.map((p) => html`<div style="flex:1 1 200px;margin:0;min-width:0">${face(p)}</div>`)}</div>`;
const LINE = 'position:absolute;left:0;border:0 solid var(--field);pointer-events:none';
function branch(kids) {
  return kids.length > 0 && html`<ul style="list-style:none;padding:0;margin:0 0 0 18px">${kids.map((k, i) => html`<li style="position:relative;padding:10px 0 0 18px"><span aria-hidden="true" style="${LINE};top:0;height:44px;width:14px;border-width:0 0 1.5px 1.5px;border-bottom-left-radius:10px"></span>${i < kids.length - 1 && html`<span aria-hidden="true" style="${LINE};top:0;bottom:0;border-left-width:1.5px"></span>`}
    ${k.link ? html`<a class="row" style="min-height:48px" href="/tree?who=${k.link.id}"><span class="row-main"><span class="row-title">${k.link.name}</span><span class="row-sub">${partnerOf(k.link) ? t('Shown with {name}', { name: partnerOf(k.link).name }) : t('Shown above')}</span></span></a>` : html`${box(k)}${branch(kidsOf(k))}`}</li>`)}</ul>`;
}
const kidsOf = (f) => [...f.children, ...f.see.map((p) => ({ link: p }))];
const drawing = (side) => { const fs = families(side); return html`<div class="stack">${fs.map((f) => html`<div role="group" aria-label="${t('Family of {names}', { names: listText(f.people.map((p) => p.name)) })}">${box(f)}${branch(kidsOf(f))}</div>`)}</div>`; };

// ---------- the list: people who still need an invitation first ----------
const line = (p) => { const s = invited(p); return html`<li class="flex">${ui.row({ title: p.name, sub: [t(p.relation), s === 'yes' && stateOf(p)].filter(Boolean).join(', '), lead: avatar(p.name, 44), href: `/tree?who=${p.id}` })}${s === 'none' ? html`<button class="btn link small" type="button" data-act="invite" data-id="${p.id}" aria-label="${t('Put {name} on the guest list', { name: p.name })}">${t('Add to guests')}</button>` : s === 'listed' && html`<a class="btn link small" href="/guest/${p.guest}" aria-label="${t('Invite {name}', { name: p.name })}">${t('Invite')}</a>`}</li>`; };
function listed(side) {
  const ps = all().filter((p) => p.side === side), of = (s) => ps.filter((p) => invited(p) === s);
  const sec = (title, people) => people.length > 0 && html`<section><div class="h2row"><h2>${title}</h2><span>${people.length}</span></div><ul class="list">${people.map(line)}</ul></section>`;
  return html`${sec(t('Not on the guest list'), of('none'))}${sec(t('Not invited yet'), of('listed'))}${sec(t('Invited'), of('yes'))}${sec(t('The couple'), of('couple'))}${sec(t('In loving memory'), of('late'))}`;
}

function treePage() {
  const people = all(), side = view.side || (['bride', 'groom'].includes(S.side) ? S.side : null) || (people.length && !people.some((p) => p.side === 'bride') ? 'groom' : 'bride');
  const count = (s) => people.filter((p) => p.side === s).length, open = people.filter((p) => ['none', 'listed'].includes(invited(p))), mine = open.filter((p) => p.side === side);
  const has = count(side) > 0, name = S.wedding?.[side];
  return html`${ui.head({ title: t('Family tree'), back: '/family' })}<main>
    ${ui.tabs([['bride', `${OF.bride}${count('bride') ? ` (${count('bride')})` : ''}`], ['groom', `${OF.groom}${count('groom') ? ` (${count('groom')})` : ''}`]], side, 'side', { label: t('Whose side') })}
    ${!has && ui.empty({ picture: 'tree', title: side === 'bride' ? t('Start the bride’s family') : t('Start the groom’s family'), text: name ? t('Begin with {name}, parents and grandparents. Then add everyone else, one by one.', { name }) : t('Begin with the couple, parents and grandparents. Then add everyone else, one by one.'), action: { label: t('Start the tree'), act: 'begin', id: side } })}
    ${has && html`<div class="between" style="align-items:center;flex-wrap:wrap"><p class="grow muted" style="min-width:160px">${mine.length ? tn('{n} person not invited yet', '{n} people not invited yet', mine.length) : t('Everyone here is invited')}</p>
      <button class="btn ghost small" type="button" data-act="how">${icon(view.how === 'tree' ? 'rows' : 'tree', 20)}${view.how === 'tree' ? t('See as a list') : t('See as a tree')}</button></div>
    ${view.how === 'tree' ? html`<div class="cols"><div>${drawing(side)}</div><div>${mine.length > 0 && html`<section><div class="h2row"><h2>${t('Not invited yet')}</h2>${mine.length > 5 && html`<button type="button" data-act="how">${t('See all {n}', { n: mine.length })}</button>`}</div><ul class="list">${[...mine].sort((a, b) => (invited(a) === 'listed') - (invited(b) === 'listed')).slice(0, 5).map(line)}</ul></section>`}</div></div>` : html`<div class="narrow stack">${listed(side)}</div>`}
    <div class="foot-bar"><button class="btn" type="button" data-act="new" data-id="${side}">${icon('plus', 22)}${t('Add a person')}</button></div>`}</main>`;
}

// ---------- one person ----------
function personPage(p) {
  const mate = partnerOf(p), up = parentsOf(p), kids = childrenOf(p), sibs = siblingsOf(p), s = invited(p), g = get(p.guest);
  const kin = (title, people) => people.length > 0 && html`<h3 style="color:var(--link);margin-top:16px">${title}</h3><ul class="list">${people.map((x) => html`<li>${ui.row({ title: x.name, sub: [t(x.relation), invited(x) !== 'couple' && stateOf(x)].filter(Boolean).join(', '), lead: avatar(x.name, 44), href: `/tree?who=${x.id}`, right: icon('next', 20) })}</li>`)}</ul>`;
  const more = [up.length < 2 && ['parent', up.length ? t('Other parent') : t('Father or mother')], !mate && ['partner', t('Husband or wife')], ['child', t('Son or daughter')], up.length > 0 && ['sibling', t('Brother or sister')]].filter(Boolean);
  return html`${ui.head({ title: p.name, back: '/tree', action: { label: t('Edit'), act: 'edit', id: p.id } })}<main><div class="flex">${avatar(p.name, 64)}<div class="grow"><p class="big">${t(p.relation) || OF[p.side]}</p><p class="muted">${[p.relation && OF[p.side], p.late && t('In loving memory')].filter(Boolean).join(', ')}</p></div></div>
    <div class="cols"><div>
      ${!['late', 'couple'].includes(s) && html`<section><h2>${t('Invitation')}</h2>${g?.kind === 'guest' ? html`<ul class="list"><li>${ui.row({ title: g.name, sub: [tn('{n} person', '{n} people', g.count || 1), asked(g) && (g.how === 'card by hand' ? t('card given by hand') : g.how === 'WhatsApp' || !g.how || g.how === 'not yet' ? t('invited on WhatsApp') : t('invited by {how}', { how: label(g.how) }))].filter(Boolean).join(', '), lead: avatar(g.name, 44), right: ui.chip(stateOf(p), s === 'yes' && g.status !== 'not coming' ? 'leaf' : 'sand'), href: hrefOf(g) })}</li></ul><button class="btn link small" type="button" data-act="unlink" data-id="${p.id}">${t('This is the wrong guest')}</button>`
        : html`<p class="muted">${t('{name} is not on the guest list.', { name: first(p.name) })}</p><button class="btn" type="button" data-act="invite" data-id="${p.id}">${t('Add to the guest list')}</button>`}</section>`}
      ${p.phone && !p.late && html`<div class="actions"><button class="btn ghost small" type="button" data-act="phone" data-id="${p.id}">${icon('phone', 20)}${t('Call')}</button><button class="btn ghost small" type="button" data-act="chat" data-id="${p.id}">${icon('chat', 20)}${t('WhatsApp')}</button></div>`}
      ${p.notes && html`<section class="panel"><h2>${t('Notes')}</h2><p style="white-space:pre-line">${p.notes}</p></section>`}
      <section><h2>${t('{name}’s family', { name: first(p.name) })}</h2>${kin(up.length > 1 ? t('Parents') : t('Parent'), up)}${kin(t('Husband or wife'), mate ? [mate] : [])}${kin(t('Children'), kids)}${kin(t('Brothers and sisters'), sibs)}${!up.length && !mate && !kids.length && html`<p class="muted">${t('No one is linked yet.')}</p>`}</section></div>
    <div><section><h2>${t('Add to this family')}</h2><div class="list">${more.map(([k, label]) => ui.row({ title: label, act: 'kin', id: `${k}:${p.id}`, lead: icon('plus', 22) }))}</div></section></div></div></main>`;
}

// ---------- keeping the links true ----------
const above = (p, id, been = new Set()) => parentsOf(p).some((x) => x.id === id || (!been.has(x.id) && (been.add(x.id), above(x, id, been))));
// Husband and wife point at each other, and nobody is their own grandparent.
async function tidy(made) {
  const p = made && person(made.id), edits = [];
  if (!p) return;
  const up = parentsOf(p), good = up.filter((x) => x.id !== p.partner && !above(x, p.id));
  if (up.length !== (p.parents || []).length || good.length !== up.length) edits.push({ id: p.id, data: { parents: good.map((x) => x.id) } });
  for (const x of all()) {
    if (x.id === p.id) continue;
    if (x.id === p.partner) { if (x.partner !== p.id) edits.push({ id: x.id, data: { partner: p.id } }); } else if (x.partner && (x.partner === p.id || x.partner === p.partner)) edits.push({ id: x.id, data: { partner: null } });
  }
  if (edits.length) await saveMany(edits);
  if (good.length < up.length) toast(t('{parent} cannot be a parent of {name}, so we left that out.', { parent: up.find((x) => !good.includes(x)).name, name: p.name }));
}
const LINKS = ['partner', 'parents'];
const personForm = (opts) => form('relative', { again: false, ...opts, onSaved: async (made, data) => { if (!opts.item || LINKS.some((k) => k in data)) await tidy(made); await opts.then?.(made); } });

function addKin(kind, p) {
  const mate = partnerOf(p), up = parentsOf(p);
  if (kind === 'partner') return personForm({ title: t('Husband or wife of {name}', { name: p.name }), preset: { side: p.side, partner: p.id } });
  if (kind === 'child') return personForm({ title: t('Son or daughter of {name}', { name: p.name }), preset: { side: p.side, parents: [p.id, mate?.id].filter(Boolean) } });
  if (kind === 'sibling') return personForm({ title: t('Brother or sister of {name}', { name: p.name }), preset: { side: p.side, parents: up.map((x) => x.id) } });
  const other = up[0] && !partnerOf(up[0]) ? up[0].id : null;
  return personForm({ title: t('Parent of {name}', { name: p.name }), preset: { side: p.side, ...(other ? { partner: other } : {}) }, then: (made) => made && save(p.id, { parents: [...up.map((x) => x.id), made.id] }) });
}

// ---------- the first few people at once ----------
function begin(side) {
  const own = S.wedding?.[side] || '', one = (name, label, value) => ui.field({ type: 'text', name, label, value, max: 160, optional: name !== 'self' });
  const s = sheet({ page: true, title: side === 'bride' ? t('The bride’s family') : t('The groom’s family'), body: html`<form class="form-body" data-first novalidate><p class="muted">${t('Fill in what you know. You can add the rest later.')}</p>
      <section class="form-group"><h3>${side === 'bride' ? t('The bride') : t('The groom')}</h3>${one('self', t('Name'), own)}</section>
      <section class="form-group"><h3>${t('Parents')}</h3>${one('m', t('Mother'))}${one('f', t('Father'))}</section>
      <section class="form-group"><h3>${t('Mother’s parents')}</h3>${one('mm', t('Grandmother'))}${one('mf', t('Grandfather'))}</section>
      <section class="form-group"><h3>${t('Father’s parents')}</h3>${one('fm', t('Grandmother'))}${one('ff', t('Grandfather'))}</section></form>`, foot: html`<button class="btn" type="button" data-save>${t('Start the tree')}</button>` });
  const f = s.root.querySelector('[data-first]'), btn = s.root.querySelector('[data-save]');
  fields.wire(f);
  const go_ = async () => {
    const v = Object.fromEntries(['self', 'm', 'f', 'mm', 'mf', 'fm', 'ff'].map((k) => [k, (fields.value(f, k) || '').trim()]));
    if (!v.self) return showErrors(f, { self: t('Type a name to begin') });
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    // Saved in English, so both families can read it in their own language.
    const relation = { self: side === 'bride' ? word('Bride') : word('Groom'), m: word('Mother'), f: word('Father'), mm: word('Mother’s mother'), mf: word('Mother’s father'), fm: word('Father’s mother'), ff: word('Father’s father') }, keys = Object.keys(v).filter((k) => v[k]);
    const made = await add('relative', keys.map((k) => ({ name: v[k], side, relation: relation[k] })));
    if (made) {
      const id = Object.fromEntries(keys.map((k, i) => [k, made[i].id])), pair = (...ks) => ks.map((k) => id[k]).filter(Boolean), links = { self: { parents: pair('m', 'f') }, m: { parents: pair('mm', 'mf'), partner: id.f }, f: { parents: pair('fm', 'ff'), partner: id.m }, mm: { partner: id.mf }, mf: { partner: id.mm }, fm: { partner: id.ff }, ff: { partner: id.fm } };
      // A grandparent whose own child was left out still belongs to the tree, on their own.
      const edits = keys.map((k) => ({ id: id[k], data: Object.fromEntries(Object.entries(links[k]).filter(([, x]) => x?.length)) })).filter((e) => Object.keys(e.data).length);
      const other = all().find((x) => x.side !== side && isCouple(x) && !partnerOf(x));
      if (other) edits.push({ id: id.self, data: { ...edits.find((e) => e.id === id.self)?.data, partner: other.id } }, { id: other.id, data: { partner: id.self } });
      if (edits.length) await saveMany(edits);
      view.side = side; s.close(); toast(tn('{n} person added', '{n} people added', made.length), { undo: () => remove(made.map((x) => x.id)) }); refresh();
    } else { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  };
  btn.onclick = go_; f.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); go_(); });
}

// ---------- putting someone on the guest list ----------
function inviteSheet(p) {
  const mate = partnerOf(p), group = [p, mate, ...childrenOf(p), ...(mate ? childrenOf(mate) : [])].filter((x, i, a) => x && a.indexOf(x) === i && (x === p || invited(x) === 'none'));
  const words = plain(p.name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), like = (g) => words.filter((w) => plain(g.name).split(/[^\p{L}\p{N}]+/u).includes(w)).length;
  const guests = list('guest').sort((a, b) => like(b) - like(a) || a.name.localeCompare(b.name)), close_ = guests.filter(like).slice(0, 3);
  const s = sheet({ title: t('Add to the guest list'), body: html`<form data-invite class="form-body" novalidate>${group.length > 1 ? html`<div class="field" role="group" aria-label="${t('One invitation for')}"><span class="label">${t('One invitation for')}</span><div class="checks">${group.map((x) => html`<label class="check"><span>${x.name}${x.relation && html`<small class="sub">${t(x.relation)}</small>`}</span><input type="checkbox" name="who" value="${x.id}" checked></label>`)}</div><span class="err"></span></div>` : html`<p>${p.name}${p.relation && `, ${t(p.relation)}`}</p>`}
      ${guests.length > 0 && ui.field({ type: 'pick', name: 'guest', label: t('Already on the list under another name?'), optional: true, blank: t('No, add a new guest'), value: guests.find((g) => plain(g.name) === plain(p.name))?.id || '', hint: close_.length ? t('Close to: {names}', { names: close_.map((g) => g.name).join(', ') }) : '', options: guests.map((g) => [g.id, g.name, tn('{n} person', '{n} people', g.count || 1)]) })}</form>`, foot: html`<button class="btn" type="button" data-save>${t('Save')}</button>` });
  const f = s.root.querySelector('[data-invite]'), btn = s.root.querySelector('[data-save]');
  fields.wire(f);
  btn.onclick = async () => {
    const who = group.length > 1 ? group.filter((x) => (fields.value(f, 'who') || []).includes(x.id)) : [p];
    if (!who.length) return showErrors(f, { who: t('Choose at least one person') });
    btn.disabled = true;
    const picked = guests.length > 0 && get(fields.value(f, 'guest')), before = who.map((x) => ({ id: x.id, data: { guest: x.guest || null } }));
    const g = picked || await add('guest', { name: who.length > 1 ? `${who[0].name} and family`.slice(0, 160) : who[0].name, side: p.side, group: t('Family'), count: who.length, phone: who.find((x) => x.phone)?.phone || null });
    if (!g || !await saveMany(who.map((x) => ({ id: x.id, data: { guest: g.id } })))) { btn.disabled = false; return; }
    s.close(); toast(picked ? t('Linked to {name}', { name: g.name }) : t('{name} is on the guest list', { name: g.name }), { undo: async () => { await saveMany(before.filter((e) => get(e.id))); if (!picked) await remove(g.id); } });
  };
}

const one = (params) => person(params.id || params.q?.who);
export default {
  title: (params) => one(params)?.name || t('Family tree'),
  render(params) {
    if (view.wid !== S.wid) Object.assign(view, { wid: S.wid, side: null, how: 'tree' });
    const p = one(params);
    return p ? personPage(p) : treePage();   // a deleted one falls back to the tree
  },
  actions: {
    side(el) { view.side = el.dataset.id; refresh(); },
    how() { view.how = view.how === 'tree' ? 'list' : 'tree'; scrollTo(0, 0); refresh(); },
    begin(el) { begin(el.dataset.id); },
    new(el) { personForm({ preset: { side: el.dataset.id }, then: (p) => { if (p) { view.side = p.side; go(`/tree?who=${p.id}`); } } }); },
    edit(el) { const p = person(el.dataset.id); if (p) personForm({ item: p }); },
    kin(el) { const [kind, id] = el.dataset.id.split(':'), p = person(id); if (p) addKin(kind, p); },
    invite(el) { const p = person(el.dataset.id); if (p && canEdit()) inviteSheet(p); },
    async unlink(el) { const p = person(el.dataset.id), old = p?.guest; if (p && await save(p.id, { guest: null })) toast(t('Taken off that guest'), { undo: () => save(p.id, { guest: old }) }); },
    phone(el) { call(person(el.dataset.id)?.phone); },
    chat(el) { whatsapp(person(el.dataset.id)?.phone); },
  },
};
