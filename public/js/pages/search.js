import { S, PAGES, avatar, canEdit, canOpen, canWrite, celebrate, ceremonyMeaning, ceremonyName, fmt, get, hrefOf, html, icon, list, memberName, officiant, refresh, save, spot, spotFor, store, telHref, toast, ui, whatsappHref, language, t, word } from '../core.js';
import { KINDS } from '../schema.js';

const GROUPS = [['task', word('Tasks')], ['todo', word('My own list')], ['guest', word('Guests')], ['ceremony', word('Ceremonies')], ['vendor', word('Vendors')], ['booking', null], ['outfit', word('Dress')], ['jewel', word('Jewellery')], ['item', word('Shopping')], ['dish', word('Food')], ['slot', word('Timings')], ['note', word('Notes')], ['payment', word('Payments')], ['expense', word('Other costs')], ['gift', word('Gifts')], ['card', word('Wedding cards')], ['contact', word('Emergency numbers')], ['trip', word('Travel and pickups')], ['performance', word('Sangeet')], ['relative', word('Family tree')], ['quote', word('Quotes')]];
const view = { q: '', open: new Set() };
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nameOf = (i) => (i.kind === 'ceremony' ? ceremonyName(i) : i.kind === 'quote' ? [get(i.data.vendor)?.data.name, i.data.job && t(i.data.job)].filter(Boolean).join(', ') : '') || i.data.title || i.data.name || i.data.from || i.data.label || '';
const phoneOf = (i) => i.data.whatsapp || i.data.phone || i.data.shopPhone || i.data.driverPhone;

// Everything written in an item, and the names it points to, as one line of plain letters.
function wordsOf(i) {
  const out = [];
  for (const [k, f] of Object.entries(KINDS[i.kind].f)) {
    const v = i.data[k];
    if (!v || (f.form === false && k !== 'assignee')) continue;
    if (f.t === 'str' || f.t === 'text' || f.t === 'enum') out.push(k === 'assignee' ? memberName(v) : v, f.t === 'enum' ? fmt.label(v) : '');
    else if (f.t === 'many') out.push(...v, ...v.map((x) => t(x)));
    else if (f.t === 'ref' || f.t === 'refs') out.push(...[v].flat().map((id) => (get(id) ? nameOf(get(id)) : '')));
    else if (f.t === 'date') out.push(fmt.date(v));
  }
  return plain(out.join(' '));
}
const PER = { 'one plate': word('for one plate'), 'one day': word('for one day'), 'one event': word('for one event') };
function about(i) {
  const d = i.data, at = ceremonyName(get(d.ceremony));
  return ({
    task: () => [at, memberName(d.assignee) || d.who, d.due && !d.done && fmt.date(d.due), d.done && t('Finished')], todo: () => [d.due && fmt.date(d.due), t('Only you see this')], guest: () => [fmt.plural(d.count || 1, 'person', 'people'), fmt.label(d.status), d.group],
    ceremony: () => [ceremonyMeaning(i), d.date && fmt.date(d.date), fmt.time(d.time), d.venue], vendor: () => [d.category && t(d.category), fmt.label(d.status), d.contact], booking: () => [d.role && t(d.role), d.place], outfit: () => [d.forWhom, at, fmt.label(d.status)], jewel: () => [fmt.label(d.metal), d.keeper && t('with {name}', { name: d.keeper }), fmt.label(d.status)],
    item: () => [d.shop, fmt.label(d.status)], dish: () => [d.course && t(d.course), at], slot: () => [fmt.time(d.time), at], note: () => [d.body?.replace(/\s+/g, ' ').slice(0, 80)], payment: () => [fmt.inr(d.amount), fmt.label(d.state), d.date && fmt.date(d.date)], expense: () => [d.category && t(d.category)], gift: () => [d.what, d.thanked ? t('Thanked') : t('Not thanked yet')], card: () => [fmt.label(d.type)],
    contact: () => [d.role && t(d.role), d.notes], trip: () => [fmt.label(d.way), [d.mode && fmt.label(d.mode), d.number].filter(Boolean).join(' '), d.date && fmt.date(d.date), fmt.time(d.time), d.pickup && t('needs a pickup')], performance: () => [d.performers, d.song, at], relative: () => [d.relation, d.side === 'groom' ? t('Groom’s side') : t('Bride’s side')], quote: () => [fmt.inr(d.amount), d.per && d.per !== 'everything' && t(PER[d.per] || d.per), d.chosen && t('Chosen')],
  }[i.kind] || (() => []))().filter(Boolean).join(', ');
}
function row(i) {
  const d = i.data, name = nameOf(i), phone = phoneOf(i), ticks = (i.kind === 'task' || i.kind === 'todo') && canWrite(i.kind);
  return html`<li class="flex">${ticks && html`<button class="tick-btn" style="margin-left:-11px" type="button" data-act="tick" data-id="${i.id}" aria-pressed="${!!d.done}" aria-label="${t('Finished')}: ${name}"><span class="tick ${d.done ? 'on' : ''}">${icon('check', 16)}</span></button>`}
    <a class="row ${d.done && ticks ? 'done' : ''}" href="${hrefOf(i)}" ${ticks && html`style="padding-left:6px"`}>${!ticks && (i.kind === 'guest' ? avatar(name, 44) : spot(spotFor(i)))}<span class="row-main"><span class="row-title">${name}</span><span class="row-sub">${about(i)}</span></span></a>
    ${phone && html`<a class="icon-btn" href="${telHref(phone)}" aria-label="${t('Call {name}', { name })}">${icon('phone', 22)}</a><a class="icon-btn" href="${whatsappHref(phone)}" target="_blank" rel="noopener" aria-label="${t('WhatsApp {name}', { name })}">${icon('chat', 22)}</a>`}</li>`;
}
function results() {
  const need = plain(view.q).split(/\s+/).filter(Boolean), hit = (w) => need.every((n) => w.includes(n)), first = (i) => { const n = plain(nameOf(i)); return n.startsWith(need[0]) ? 0 : n.includes(need[0]) ? 1 : 2; };
  const pages = PAGES.filter((p) => canOpen(p) && hit(plain(`${p.name} ${p.key} ${p.words}`))), people = S.members.filter((m) => hit(plain(`${m.name} ${m.relation || ''} ${t(m.relation)}`)));
  const found = GROUPS.map(([kind, title]) => [kind, t(title || officiant()), list(kind).filter((i) => hit(wordsOf(i))).sort((a, b) => first(a) - first(b) || !!a.data.done - !!b.data.done)]).filter((g) => g[2].length);
  const all = pages.length + people.length + found.reduce((n, g) => n + g[2].length, 0);
  if (!all) return ui.empty({ picture: 'explore', title: t('Nothing found'), text: t('We looked everywhere for “{words}”. Try a shorter word.', { words: view.q.trim() }), action: canEdit() && { label: t('Add something new'), act: 'app-add' } });
  return html`<p class="muted" role="status">${fmt.plural(all, 'result')}</p>
    ${pages.length > 0 && html`<section><h2>${t('Pages')}</h2><div class="places">${pages.slice(0, 8).map((p) => ui.place({ href: p.path, name: p.name, picture: p.picture }))}</div></section>`}
    ${people.length > 0 && html`<section><h2>${t('Family')}</h2><ul class="list">${people.map((m) => html`<li>${ui.row({ href: `/person/${m.id}`, lead: avatar(m, 44), title: m.name, sub: t(m.relation), right: icon('next', 20) })}</li>`)}</ul></section>`}
    ${found.map(([kind, title, items]) => { const some = view.open.has(kind) ? items : items.slice(0, 5); return html`<section><div class="h2row"><h2>${title}</h2><span>${items.length}</span></div><ul class="list">${some.map(row)}</ul>${items.length > some.length && html`<button class="btn soft small" type="button" data-act="more" data-id="${kind}">${t('Show all {n}', { n: items.length })}</button>`}</section>`; })}`;
}
function start() {
  let keys = []; try { keys = JSON.parse(store.get('recent')) || []; } catch { /* first time */ }
  const pages = [...keys, 'checklist', 'guests', 'ceremonies', 'vendors', 'food', 'help-now'].map((k) => PAGES.find((p) => p.key === k)).filter((p, i, a) => p && canOpen(p) && a.indexOf(p) === i).slice(0, 8);
  const tries = [...new Set([ceremonyName(list('ceremony')[0]), S.members.find((m) => m.id !== S.user?.id)?.name.split(' ')[0], canEdit() && language() === 'en' && 'Not invited', canEdit() && t('Photographer'), t('Finished')].filter(Boolean))].slice(0, 4);
  return html`<section><h2>${t('Try one of these')}</h2><div class="chips">${tries.map((x) => html`<button class="btn soft small" type="button" data-act="try" data-id="${x}">${x}</button>`)}</div></section>
    <section><h2>${t('Go to')}</h2><div class="places">${pages.map((p) => ui.place({ href: p.path, name: p.name, picture: p.picture }))}</div></section>`;
}
const ask = (q) => { view.q = q; view.open.clear(); history.replaceState(history.state, '', q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search'); };

export default {
  title: t('Search'),
  render({ q }) {
    if (q.q !== undefined && view.from !== q) { view.q = q.q; }
    if (view.from !== q) { if (q.q === undefined) view.q = ''; view.open.clear(); view.from = q; }
    return html`${ui.head({ title: t('Search'), back: '/' })}<main><div class="field"><label for="search-all">${t('Search your wedding plan')}</label><div class="search">${icon('search')}<input type="search" id="search-all" data-change="type" value="${view.q}" placeholder="${t('A name, a task, a shop')}" autocomplete="off" autocapitalize="off" enterkeyhint="search"></div></div>${view.q.trim() ? results() : start()}</main>`;
  },
  after(root) { const i = root.querySelector('#search-all'); if (i && view.met !== view.from) { view.met = view.from; if (!view.q) i.focus({ preventScroll: true }); } },
  actions: {
    type(el) { ask(el.value); },
    try(el) { const w = el.dataset.id; ask(w); const i = document.getElementById('search-all'); if (i) i.value = w; refresh(); },
    more(el) { view.open.add(el.dataset.id); refresh(); },
    async tick(el) {
      const id = el.dataset.id, was = !!get(id)?.data.done;
      if (!was) celebrate(el);
      if (await save(id, { done: !was })) toast(was ? t('Back on the list') : t('Done. Well done!'), { undo: () => save(id, { done: was }) });
    },
  },
};
