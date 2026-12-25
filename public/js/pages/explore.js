// Wedding traditions of India: by state, city, faith and community; one page for each tradition and city; marriage papers.
import { S, html, icon, ui, list, add, api, sheet, toast, go, refresh, canEdit, fmt, brief, silk, spot, swatch } from '../core.js';
import { language, t, tn, word } from '../i18n.js';
import { titleSize } from '../art.js';
import { coloursOf, inState } from '../theme.js';
import { dueFor } from '../plan.js';
import { fiveTabs } from './ceremonies.js';

const STAGES = { match: t('Before the engagement'), engagement: t('Engagement'), 'pre-wedding': t('Before the wedding day'), wedding: t('The wedding day'), 'send-off': t('Send-off'), 'post-wedding': t('After the wedding') };
const ALSO = { bangalore: 'bengaluru', mysore: 'mysuru', bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai', cochin: 'kochi', trivandrum: 'thiruvananthapuram', calicut: 'kozhikode', baroda: 'vadodara', mangalore: 'mangaluru', gurgaon: 'gurugram', vizag: 'visakhapatnam', hubli: 'hubballi', belgaum: 'belagavi', orissa: 'odisha', coorg: 'kodagu', benares: 'varanasi', banaras: 'varanasi', allahabad: 'prayagraj', pondicherry: 'puducherry', trichy: 'tiruchirappalli', nikah: 'muslim', church: 'christian', parsi: 'zoroastrian', banjara: 'lambada', marwadi: 'marwari' };

// ---------- data ----------
let index = null, indexState = 'new', hay = null;
const full = new Map(), failed = new Set(), waiting = new Set();
const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
async function loadIndex() {
  if (indexState === 'loading' || indexState === 'ready') return;
  indexState = 'loading';
  try {
    const d = await json('/data/index.json');
    if (!Array.isArray(d.traditions) || !Array.isArray(d.cities)) throw new Error('Unexpected index.json');
    index = d; indexState = 'ready';
    hay = new Map(d.traditions.map((it) => [it.id, plain([it.name, it.faith, it.theme, it.summary, ...it.states, ...it.communities, ...citiesOf(it.id).map((c) => c.city)].join(' '))]));
  } catch (e) { console.error(e); indexState = 'failed'; }
  refresh();
}
async function loadOne(id) {
  if (full.has(id) || waiting.has(id) || failed.has(id)) return;
  waiting.add(id);
  try { full.set(id, await json(`/data/t/${id}.json`)); } catch (e) { console.error(e); failed.add(id); }
  waiting.delete(id); refresh();
}
const plain = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const citiesOf = (id) => index.cities.filter((c) => c.traditionIds.includes(id));
const files = new Map();   // cities.json and legal.json, asked for once
function file(name) {
  const f = files.get(name);
  if (!f) { files.set(name, { state: 'loading' }); json(`/data/${name}.json`).then((d) => files.set(name, { state: 'ready', d }), (e) => { console.error(e); files.set(name, { state: 'failed' }); }).then(refresh); }
  return files.get(name);
}
const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y));

// ---------- choosing ----------
// The state, city and faith live in the address, so Back and a shared link work. Only the typed words are kept here.
let q = '', shown = 24;
const link = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v)); return `/explore${p.size ? `?${p}` : ''}`; };
const ALL_INDIA = (it) => it.states[0] === word('All India');
const hits = (words) => (it) => { const h = hay.get(it.id); return words.split(' ').every((w) => h.includes(w) || (ALSO[w] && h.includes(ALSO[w]))); };
function find({ state, faith, community }) {
  const words = plain(q), here = (it) => it.states.includes(state) || citiesOf(it.id).some((c) => c.state === state);
  let out = index.traditions.filter((it) => (!state || here(it) || inState(it, state)) && (!faith || it.faith === faith) && (!community || it.communities.includes(community)) && (!words || hits(words)(it)));
  if (words) out = [...out].sort((a, b) => plain(b.name).includes(words) - plain(a.name).includes(words));
  else if (state) out = [...out].sort((a, b) => ALL_INDIA(a) - ALL_INDIA(b) || b.states.includes(state) - a.states.includes(state));
  return out;
}
const statesNow = () => uniq([...index.traditions.flatMap((it) => it.states), ...index.cities.map((c) => c.state)]).filter((s) => s !== 'All India' && !/^(outside|abroad)/i.test(s));
const FAITHS = [word('Hindu'), word('Muslim'), word('Sikh'), word('Christian'), word('Buddhist'), word('Jain'), word('Civil ceremony'), word('Zoroastrian'), word('Jewish')];
// 'Zoroastrian' in the research is what families call Parsi.
const FAITH_NAMES = { Zoroastrian: word('Parsi'), 'Any faith': word('Any faith'), 'Two faiths': word('Two faiths'), 'Community tradition': word('Community tradition') };
const faithName = (f) => t(FAITH_NAMES[f] || f);
const inEnglish = () => language() !== 'en' && html`<p class="muted small">${t('What we found about each tradition is written in English for now.')}</p>`;   // public/data is not translated yet
const wears = (it) => silk(coloursOf(it));
const flowersOf = (it) => (it.flowers || []).map((x) => x.replace(/\s*[(;].*$/, '')).filter((x) => x && x.length < 26 && !/choice|suggest/i.test(x)).slice(0, 2).join(' and ');
const confirmLine = html`<span class="chip sand" style="white-space:normal;text-align:left">${t('Ask your elders to confirm')}</span>`;

function card(it) {
  const mine = [S.wedding?.traditionId, S.wedding?.secondTraditionId].includes(it.id), sub = [it.states.slice(0, 2).map((x) => t(x)).join(', '), it.ceremonies && tn('{n} ceremony', '{n} ceremonies', it.ceremonies)].filter(Boolean).join(', ');
  return html`<a class="look" style="text-decoration:none" href="/explore/${it.id}"><span class="look-silk">${wears(it)}</span><span class="look-name"><b>${it.name}</b><small>${sub}</small>${mine ? html`<small>${ui.chip(t('In your plan'), 'leaf')}</small>` : it.ask ? html`<small>${confirmLine}</small>` : flowersOf(it) && html`<small>${flowersOf(it)}</small>`}</span></a>`;
}
const LOOKS = 'grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))';
const cards = (found) => html`<div class="looks" style="${LOOKS}">${found.slice(0, shown).map(card)}</div>${found.length > shown && html`<button class="btn ghost" type="button" data-act="more">${t('Show more ({n})', { n: found.length - shown })}</button>`}`;
const searchBox = () => html`<div class="field"><label for="explore-q">${t('Search by city, community or faith')}</label><div class="search">${icon('search', 22)}<input type="search" id="explore-q" name="q" data-change="search" value="${q}" autocomplete="off" enterkeyhint="search"></div></div>`;
const back = () => (S.user ? '/more' : '/');
const nothing = () => ui.empty({ picture: 'explore', title: t('Nothing found'), text: t('Try fewer words, or another spelling. If your tradition is not here yet, you can still make a plan and name every ceremony yourself.'), action: { label: t('Clear'), act: 'clear' } });

const tile = (name, sub, href) => html`<a class="place" style="padding-inline:16px" href="${href}"><span><b>${name}</b><span class="sub">${sub}</span></span></a>`;
function front() {
  const mine = [S.wedding?.traditionId, S.wedding?.secondTraditionId].map((id) => index.traditions.find((it) => it.id === id)).filter(Boolean), near = S.wedding?.state, faiths = [...new Set(index.traditions.map((it) => it.faith))].map((f) => [f, index.traditions.filter((it) => it.faith === f).length]).sort((a, b) => b[1] - a[1]).filter(([f]) => FAITHS.includes(f));
  const states = statesNow(), city = near && index.cities.find((c) => c.state === near && plain(c.city) === plain(S.wedding.city || ''));
  return html`${ui.head({ title: t('Traditions'), sub: t('{n} ways to marry, from every part of India', { n: index.traditions.length }), back: back() })}<main>${searchBox()}
    ${q ? results({}) : html`
    ${mine.length > 0 && html`<section><h2>${t('In your plan')}</h2><div class="grid2 auto" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))">${mine.map((it) => html`<a class="hero card-hero" style="text-decoration:none" href="/explore/${it.id}">${wears(it)}<div class="hero-text"><h3 class="num" style="font-size:var(--f28);line-height:1.15;font-weight:400">${it.name}</h3><p>${it.theme}</p></div></a>`)}</div></section>`}
    ${city && html`<a class="pick" href="/explore/${cityId(city)}">${spot('explore')}<span><b>${t('Weddings in {city}', { city: city.city })}</b>${t('Halls, season and local customs')}</span></a>`}
    <section><h2>${t('By faith')}</h2><div class="places">${faiths.map(([f, n]) => tile(faithName(f), tn('{n} tradition', '{n} traditions', n), link({ faith: f })))}</div></section>
    <section><h2>${t('By state')}</h2><div class="places">${[...(near ? [near] : []), ...states.filter((s) => s !== near)].map((s) => { const own = index.traditions.filter((it) => it.states.includes(s)), n = own.length || citiesIn(s).length; return tile(t(s), own.length ? tn('{n} tradition', '{n} traditions', n) : tn('{n} city', '{n} cities', n), link({ state: s })); })}</div></section>
    <section><h2>${t('Good to know')}</h2><div class="grid2 auto">${S.wedding && html`<a class="pick" href="/themes">${spot('themes')}<span><b>${t('Colours')}</b>${t('Choose the look of your wedding')}</span></a>`}<a class="pick" href="/explore/papers">${spot('paper')}<span><b>${t('Marriage papers')}</b>${t('What to carry and where to go')}</span></a></div></section>`}
    <p class="muted small">${t('Every family does things a little differently. Use this as a start, and ask your elders.')}</p></main>`;
}
const citiesIn = (state) => index.cities.filter((c) => c.state === state);
const slug = (s) => plain(s).replace(/ /g, '-');
const cityId = (c) => `city-${slug(c.city)}`;
function results(f) {
  const found = find(f);
  return found.length ? html`<h2>${tn('{n} wedding tradition', '{n} wedding traditions', found.length)}</h2>${cards(found)}` : nothing();
}
function filtered(f) {
  const title = f.community || t(f.state) || faithName(f.faith), cities = f.state ? citiesIn(f.state) : [], pool = find({ state: f.state }), faiths = uniq(pool.map((it) => it.faith)), groups = uniq(find({ state: f.state, faith: f.faith }).filter((it) => !f.state || !ALL_INDIA(it)).flatMap((it) => it.communities)).filter((c) => c.length < 60);
  return html`${ui.head({ title, sub: f.state ? t('Weddings of {state}', { state: t(f.state) }) : t('Weddings across India'), back: '/explore' })}<main>${searchBox()}
    ${cities.length > 0 && !q && html`<section><h2 style="margin-bottom:16px">${t('Cities')}</h2><div class="tabs scroll">${cities.map((c) => html`<a href="/explore/${cityId(c)}">${icon('pin', 18)}${c.city}</a>`)}</div></section>`}
    ${f.state && faiths.length > 1 && html`<div class="tabs scroll" role="group" aria-label="${t('Faith')}">${[['', t('All')], ...faiths.map((x) => [x, faithName(x)])].map(([k, n]) => html`<a href="${link({ ...f, faith: k, community: '' })}" ${(f.faith || '') === k && html`aria-current="true"`}>${n}</a>`)}</div>`}
    ${groups.length > 3 && html`<div class="field"><label for="x-com">${t('Community')}</label><select id="x-com" data-change="community"><option value="">${t('Any community')}</option>${groups.map((c) => html`<option value="${c}" ${c === f.community ? 'selected' : ''}>${c}</option>`)}</select></div>`}
    ${results(f)}</main>`;
}

// ---------- shared pieces ----------
const opened = new Set();
const idea = (s) => String(s || '').replace(/\b(design suggestion|suggestion|suggested)\s*:\s*/gi, 'Idea: ');
const months = (n) => n >= 60 ? t('About {n} months', { n: Math.round(n / 30) }) : n >= 21 ? t('About {n} weeks', { n: Math.round(n / 7) }) : tn('{n} day', '{n} days', n);
const when = (d) => d === null ? '' : d === 0 ? t('On the wedding day') : d < 0 ? t('{time} before', { time: months(Math.abs(d)) }) : t('{time} after', { time: months(d) });
const whose = { bride: t('Bride’s side'), groom: t('Groom’s side') };
const linkName = (url) => {
  const u = new URL(url), last = u.pathname.split('/').filter(Boolean).at(-1) || '';
  let it = last; try { it = decodeURIComponent(last); } catch { /* keep it as written */ }
  it = it.replace(/\.(html?|aspx?|php|pdf|cms|ece)$/i, '').replace(/[-_+]+/g, ' ').trim();
  return [u.hostname.replace(/^www\./, ''), /[a-z]{4}/i.test(it) && !/^[a-f0-9\s]+$/i.test(it) ? it.slice(0, 70) : ''];
};
const sources = (urls) => html`<ul class="list">${urls.map((u) => { const [host, page] = linkName(u); return html`<li><a class="row" href="${u}" target="_blank" rel="noopener noreferrer"><span class="row-main"><span class="row-title">${page || host}</span>${page && html`<span class="row-sub">${host}</span>`}</span>${icon('link', 18)}<span class="sr">${t('Opens another website')}</span></a></li>`; })}</ul>`;
const bullets = (items) => html`<ul class="stack" style="gap:6px;padding-left:20px">${items.map((x) => html`<li>${idea(x)}</li>`)}</ul>`;
const fold = (key, summary, body, cls = '') => html`<details class="${cls}" data-fold="${key}" ${opened.has(key) ? 'open' : ''}><summary>${summary}</summary><div class="stack" style="padding-bottom:12px">${body}</div></details>`;
const read = (key, urls) => urls?.length > 0 && fold(`${key}/src`, t('Where we read this'), sources(urls));
const box = (title, text) => text && html`<section class="panel"><h2>${title}</h2><p>${idea(text)}</p></section>`;

// ---------- one tradition ----------
const inPlan = (c) => list('ceremony').some((x) => plain(x.data.name) === plain(c.name) || (c.localName && plain(x.data.localName || '') === plain(c.localName)));
const view = { id: '', tab: 'steps' };
const TABS = [['steps', t('Steps')], ['clothes', t('Clothes')], ['food', t('Food')], ['setup', t('Setup')], ['about', t('About')]];

function step(it, c, i) {
  const facts = [when(c.daysFromWedding), whose[c.side]].filter(Boolean).join(', ');
  return html`<li>${fold(`${it.id}/${c.key}`, html`<span aria-hidden="true" style="flex:none;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--line)">${i}</span><span class="grow" style="color:var(--ink);padding:10px 0"><span class="row-title">${c.localName || c.name}</span>${[c.localName && c.localName !== c.name && c.name, facts].filter(Boolean).map((x) => html`<span class="sub" style="font-weight:400">${x}</span>`)}</span>`, html`
    <p>${idea(c.what)}</p>
    ${c.needs.length > 0 && html`<div><h3 style="margin-bottom:6px">${t('What you need')}</h3>${bullets(c.needs)}</div>`}
    ${c.setup && html`<div><h3 style="margin-bottom:6px">${t('How to set it up')}</h3><p>${idea(c.setup)}</p></div>`}
    ${S.wedding && canEdit() && (inPlan(c) ? html`<p class="flex t-leaf" style="gap:6px">${icon('check', 20)}${t('This is in your plan')}</p>` : html`<button class="btn ghost small" style="align-self:flex-start" type="button" data-act="addCeremony" data-id="${c.key}">${icon('plus', 20)}${t('Add to our plan')}</button>`)}
    ${read(`${it.id}/${c.key}`, c.sourceUrls)}`)}</li>`;
}
function steps(it) {
  let i = 0;
  return html`${ui.hint('explore-steps', t('Tap a step to see what happens and what you need.'))}${Object.entries(STAGES).map(([s, name]) => { const cs = it.ceremonies.filter((c) => c.stage === s); return cs.length > 0 && html`<section><h2>${name}</h2><ul class="list">${cs.map((c) => { i += 1; return step(it, c, i); })}</ul></section>`; })}`;
}
const BODY = {
  steps,
  clothes: (it) => { const who = { bride: t('Bride'), groom: t('Groom'), family: t('Family') }; return html`${box(t('Bride'), it.attire.bride)}${box(t('Groom'), it.attire.groom)}${it.jewellery.length > 0 && html`<section><h2>${t('Jewellery')}</h2><ul class="list">${it.jewellery.map((j) => html`<li>${ui.row({ title: j.name, sub: j.note && idea(j.note), right: html`<span class="muted">${who[j.who]}</span>` })}</li>`)}</ul></section>`}${!it.attire.bride && !it.attire.groom && !it.jewellery.length && ask()}`; },
  food: (it) => html`${box(t('How it is served'), it.food.style)}${it.food.dishes.length > 0 && html`<section><h2>${t('Dishes')}</h2><div class="chips">${it.food.dishes.map((d) => html`<span class="chip" style="white-space:normal;min-height:40px">${d}</span>`)}</div></section>`}${it.music.length > 0 && html`<section class="panel"><h2>${t('Music')}</h2>${bullets(it.music)}</section>`}${!it.food.style && !it.food.dishes.length && ask()}`,
  setup: (it) => html`<section><h2>${it.decor.theme || t('Colours')}</h2><div class="flex" style="flex-wrap:wrap;gap:12px">${it.decor.colours.slice(0, 6).map((c) => html`${swatch(c)}`)}</div></section>${box(t('Mandap or stage'), it.decor.mandap)}${box(t('Entrance'), it.decor.entrance)}${box(t('Seating'), it.decor.seating)}${it.decor.flowers.length > 0 && html`<section class="panel"><h2>${t('Flowers')}</h2>${bullets(it.decor.flowers)}</section>`}`,
  about: (it) => html`<ul class="kv">${[[t('Faith'), it.faithNote || faithName(it.faith)], [t('Community'), it.communities.join(', ')], [t('Language'), it.languages.map((x) => t(x)).join(', ')], [t('Where'), it.states.map((x) => t(x)).join(', ')]].filter(([, v]) => v).map(([k, v]) => html`<li><span>${k}</span><span>${v}</span></li>`)}</ul>
    ${it.cities.length > 0 && html`<section><h2>${t('City by city')}</h2><div class="chips">${it.cities.map((c) => html`<a class="btn ghost small" href="/explore/${cityId(c)}">${icon('pin', 18)}${c.city}</a>`)}</div></section>`}
    <section class="panel"><h2>${t('Where we read this')}</h2>${it.howWeKnow && html`<p>${it.howWeKnow}</p>`}<p class="muted">${t('Lines that start with “Idea” are planning tips, not custom. Families and priests differ, so ask before you decide.')}</p>${fold(`${it.id}/src`, tn('See {n} website', 'See {n} websites', it.sourceUrls.length), sources(it.sourceUrls))}</section>`,
};
const ask = () => ui.empty({ picture: 'family', title: t('Please ask your elders'), text: t('We did not find enough about this part. Your family will know best.') });
function useButton(it) {
  const w = S.wedding;
  if (w?.traditionId === it.id || w?.secondTraditionId === it.id) return html`<p class="notice">${w.traditionId === it.id ? t('This is your wedding’s tradition.') : t('This is your wedding’s second tradition.')}</p>`;
  if (w && !canEdit()) return '';
  return html`<button class="btn" type="button" data-act="use" data-id="${it.id}">${w ? t('Use for our wedding') : t('Start a plan with this')}</button>`;
}
const failedPage = (title, id) => html`${ui.head({ title, back: '/explore' })}<main>${ui.error({ title: t('This page did not load'), text: t('Please check your internet and try again.'), act: id ? 'retryOne' : 'retry' })}</main>`;
const lost = () => html`${ui.head({ title: t('Traditions'), back: '/explore' })}<main>${ui.empty({ picture: 'explore', title: t('We could not find this one'), text: t('The name may have changed.'), action: { label: t('See all traditions'), href: '/explore' } })}</main>`;

function detail(id) {
  const entry = index.traditions.find((it) => it.id === id);
  if (!entry) return lost();
  if (failed.has(id)) return failedPage(entry.name, id);
  const it = full.get(id);
  if (!it) { loadOne(id); return html`${ui.head({ title: entry.name, back: '/explore' })}<main>${ui.loading()}</main>`; }
  if (view.id !== id) Object.assign(view, { id, tab: 'steps' });
  return html`<header class="hero">${wears(it)}<a class="icon-btn no-print" style="position:absolute;top:calc(8px + var(--st));left:var(--pad)" href="/explore" data-act="app-back" aria-label="${t('Back')}">${icon('back')}</a>
      <div class="hero-text"><span class="chip">${entry.states.slice(0, 3).map((x) => t(x)).join(', ')}</span><h1 tabindex="-1" style="margin-top:12px;${titleSize(it.name)}">${it.name}</h1><p>${it.decor.theme}</p></div></header><main>
    <div class="cols"><div>${inEnglish()}<p>${it.summary}</p>${useButton(it)}
      ${it.confidence === 'low' && html`<p class="notice"><b>${t('Ask your elders to confirm.')}</b> ${t('We found only a little written about these weddings.')}</p>`}
      ${fiveTabs(TABS, view.tab)}<div class="stack" style="gap:20px">${BODY[view.tab](it)}</div></div>
    <div>${it.askElders.length > 0 && html`<section class="panel"><h2>${t('Ask your elders')}</h2>${bullets(it.askElders)}</section>`}</div></div></main>`;
}

// ---------- one city ----------
function cityPage(id) {
  const f = file('cities');
  if (f.state === 'failed') return failedPage(t('City'));
  if (f.state !== 'ready') return html`${ui.head({ title: t('City'), back: '/explore' })}<main>${ui.loading()}</main>`;
  const c = f.d.find((x) => x.id === id);
  if (!c) return lost();
  const found = index.traditions.filter((it) => c.traditionIds.includes(it.id)), it = found[0];
  return html`<header class="hero">${it ? wears(it) : silk()}<a class="icon-btn no-print" style="position:absolute;top:calc(8px + var(--st));left:var(--pad)" href="/explore" data-act="app-back" aria-label="${t('Back')}">${icon('back')}</a>
      <div class="hero-text"><span class="chip">${t(c.state)}</span><h1 tabindex="-1" style="margin-top:12px;${titleSize(t('Weddings in {city}', { city: c.city }))}">${t('Weddings in {city}', { city: c.city })}</h1></div></header><main><div class="cols"><div>${inEnglish()}
    ${box(t('What is special here'), c.whatIsDifferent)}${box(t('Halls and setup'), c.venuesAndSetup)}${box(t('Wedding season'), c.season)}
    <section class="panel">${read(id, c.sourceUrls)}</section></div><div>
    ${found.length > 0 && html`<section><h2>${t('Traditions here')}</h2><div class="looks" style="${LOOKS}">${found.map(card)}</div></section>`}
    ${!found.length && html`<a class="pick" href="${link({ state: c.state })}">${spot('explore')}<span><b>${t('Choose your own tradition')}</b>${t('Families here bring their customs with them')}</span></a>`}</div></div></main>`;
}

// ---------- marriage papers ----------
function papers() {
  const f = file('legal'), head = ui.head({ title: t('Marriage papers'), sub: t('Registering your marriage in India'), back: '/explore' });
  if (f.state === 'failed') return failedPage(t('Marriage papers'));
  if (f.state !== 'ready') return html`${head}<main>${ui.loading()}</main>`;
  const [first, ...rest] = f.d;
  return html`${head}<main class="narrow">${inEnglish()}${first && html`<section class="panel"><h2>${first.topic}</h2><p>${first.what}</p>${bullets(first.steps)}</section>`}
    <ul class="list">${rest.map((x) => html`<li>${fold(`law/${x.topic}`, html`<span class="grow" style="color:var(--ink);padding:12px 0">${x.topic}</span>`, html`<p>${x.what}</p>${bullets(x.steps)}${read(`law/${x.topic}`, x.sourceUrls)}`)}</li>`)}</ul>
    <p class="muted small">${t('This is general information, not legal advice. Rules and fees change, so please check with your registrar.')}</p></main>`;
}

const idOf = (params) => params?.traditionId || params?.id || decodeURIComponent(location.pathname.split('/')[2] || '');
function useSheet(it) {
  const w = S.wedding, main = index.traditions.find((x) => x.id === w.traditionId);
  sheet({
    title: t('Use for our wedding'),
    body: html`<p>${it.name}</p>
      <button class="pick" type="button" data-slot="traditionId"><span><b>${main ? t('Change to this one') : t('Make it our tradition')}</b>${main ? t('Now it is {name}.', { name: main.name }) : t('Your app takes these colours.')}</span></button>
      ${main && html`<button class="pick" type="button" data-slot="secondTraditionId"><span><b>${t('Add as our second tradition')}</b>${t('For two families with different customs.')}</span></button>`}
      <p class="muted">${t('Your tasks and ceremonies stay as they are. To bring in a new ceremony, open it on this page and tap “Add to our plan”.')}</p>`,
    onReady(root, close) {
      root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-slot]'); if (!b || b.disabled) return;
        const all = root.querySelectorAll('[data-slot]'), change = { [b.dataset.slot]: it.id };
        // The same tradition is never both first and second.
        if (b.dataset.slot === 'traditionId' && w.secondTraditionId === it.id) change.secondTraditionId = null;
        all.forEach((x) => { x.disabled = true; });
        try {
          await api('PATCH', `/weddings/${w.id}`, change);
          close(); refresh();
          toast(t('Saved to your wedding'), { undo: () => api('PATCH', `/weddings/${w.id}`, Object.fromEntries(Object.keys(change).map((k) => [k, w[k] ?? null]))).then(refresh).catch((err) => toast(err.message)) });
        } catch (err) { all.forEach((x) => { x.disabled = false; }); toast(err.message); }
      });
    },
  });
}

const now = () => Object.fromEntries(new URLSearchParams(location.search));
export default {
  title: (params) => index?.traditions.find((it) => it.id === idOf(params))?.name || (idOf(params) === 'papers' ? t('Marriage papers') : t('Traditions')),
  render(params) {
    if (indexState === 'failed') return failedPage(t('Traditions'));
    if (!index) { loadIndex(); return html`${ui.head({ title: t('Traditions'), back: back() })}<main>${ui.loading()}</main>`; }
    const id = idOf(params), f = now();
    if (id) return id === 'papers' ? papers() : id.startsWith('city-') ? cityPage(id) : detail(id);
    return f.state || f.faith || f.community ? filtered(f) : front();
  },
  actions: {
    tab(el) { view.tab = el.dataset.id; refresh(); },
    more() { shown += 24; refresh(); },
    search(el) { q = el.value; shown = 24; refresh(); },
    community(el) { shown = 24; go(link({ ...now(), community: el.value }), { replace: true }); },
    clear() { q = ''; shown = 24; if (location.search) go('/explore'); else refresh(); },
    retry() { indexState = index ? indexState : 'new'; for (const [k, f] of files) if (f.state === 'failed') files.delete(k); refresh(); },
    retryOne() { failed.delete(idOf()); refresh(); },
    use(el) {
      const it = index.traditions.find((x) => x.id === el.dataset.id);
      if (S.wedding) return useSheet(it);
      brief.set('traditionId', it.id);
      go(`/start?tradition=${encodeURIComponent(it.id)}`);
    },
    async addCeremony(el) {
      const c = full.get(idOf())?.ceremonies.find((x) => x.key === el.dataset.id); if (!c || el.disabled) return;
      el.disabled = true;
      const today = fmt.today(), off = c.daysFromWedding, date = off === null ? null : dueFor(S.wedding.date, off, today);
      const made = await add('ceremony', { name: c.name, localName: c.localName, stage: c.stage, side: c.side, off, date, about: c.what, setup: c.setup });
      if (!made) { el.disabled = false; return; }
      const tasks = c.needs.map((n) => ({ title: n, ceremony: made.id, side: c.side, area: 'need', off: -5, due: dueFor(date || S.wedding.date, -5, today) }));
      if (tasks.length && !(await add('task', tasks))) return;
      toast(t('{name} is in your plan', { name: c.name }));
    },
  },
  after(root) {
    for (const d of root.querySelectorAll('[data-fold]')) d.ontoggle = () => opened[d.open ? 'add' : 'delete'](d.dataset.fold);
  },
};
