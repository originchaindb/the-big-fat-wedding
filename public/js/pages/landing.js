// The front page for visitors: a website, not an app page. Its styles are the part "front page" at the end of app.css.
// The pictures in /img/site are the real app with a made-up wedding. They load as they come into view and are not kept for offline.
import { confirmSheet, dropUnsent, go, html, icon, refresh, sheet, showErrors, silk, ui, unsent, t, tn } from '../core.js';
import { inState, statesOf } from '../theme.js';

const INSIDE = [['ceremonies', t('Every ceremony'), t('What to bring, who does what, and when')], ['dress', t('Dress'), t('Shops, fittings and what is ready')], ['jewel', t('Jewellery'), t('Weight, jeweller and who keeps it')], ['food', t('Food'), t('Menus, and how many to cook for')], ['vendors', t('Vendors'), t('Numbers, payments and arrival times')], ['purohit', t('Purohit or officiant'), t('What they ask you to bring')], ['travel', t('Travel and rooms'), t('Who comes when, and who meets them')], ['seat', t('Tables'), t('Seat families together, then move anyone')], ['photos', t('Photos'), t('See what is done, with pictures')]];
const STEPS = [[t('Answer a few short questions'), t('Names, date, place and tradition. You can skip what is not fixed.')], [t('See your plan'), t('Your ceremonies and tasks are there at once, with dates.')], [t('Share it with the family'), t('Send a link. They tap it and they are in.')]];

let index = null, asked = false, state = null, id = 'karnataka-vokkaliga-gowda';
const full = new Map();
const read = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
async function load() {
  if (!index && !asked) {
    asked = true;
    try { index = (await read('/data/index.json')).traditions; state = index.some((x) => x.states.includes('Karnataka')) ? 'Karnataka' : index[0]?.states[0]; } catch { asked = false; return; }
    refresh();
  }
  const one = shown();
  if (one && !full.has(one.id)) { full.set(one.id, one); try { full.set(one.id, await read(`/data/t/${one.id}.json`)); refresh(); } catch { full.delete(one.id); } }
}
const matching = () => (index || []).filter((x) => inState(x, state)).sort((a, b) => (b.states[0] === state) - (a.states[0] === state));   // its own traditions first
const shown = () => matching().find((x) => x.id === id) || matching()[0];

const RINGS = html.raw('<svg class="rings" viewBox="0 0 160 100" width="51" height="32" fill="none" stroke-width="6" aria-hidden="true"><g transform="translate(80 50)"><path d="M-7.450 39.420A44 44 0 1 1 6.360 28.680" stroke="#D9B36C"/><path d="M7.450-39.420A44 44 0 1 1-6.360-28.680" stroke="#F4EBDA"/></g></svg>');
const pic = (name, alt, w = 600, h = 1298, soon) => html`<img src="/img/site/${name}.webp" width="${w}" height="${h}" alt="${alt}" decoding="async" ${soon ? html.raw('fetchpriority="high"') : html.raw('loading="lazy"')}>`;
const phone = (name, alt, soon) => html`<div class="phone">${pic(name, alt, 600, 1298, soon)}</div>`;
const points = (all) => html`<ul class="points">${all.map((x) => html`<li>${icon('check', 20)}<span>${x}</span></li>`)}</ul>`;
const part = (id, title, sub, all, name, alt, tone = '') => html`<section class="part ${tone}" id="s-${id}"><div class="in"><div class="words"><h2 tabindex="-1">${title}</h2><p class="lead">${sub}</p>${points(all)}</div><div class="stage">${phone(name, alt)}</div></div></section>`;
const startBtn = (cls = 'btn gold') => html`<a class="${cls}" href="/start">${t('Start our wedding plan')}</a>`;

function looks() {
  const one = shown();
  if (!one) return '';
  const states = statesOf(index);
  return html`<section class="part ivory" id="s-traditions"><div class="in"><div class="words"><h2 tabindex="-1">${t('Made for your tradition')}</h2><p class="lead">${tn('{n} tradition from every part of India, each with its own ceremonies, colours and flowers.', '{n} traditions from every part of India, each with its own ceremonies, colours and flowers.', index.length)}</p>
      <div class="choose"><div class="field"><label for="l-state">${t('State')}</label><select id="l-state" data-change="state">${states.map((s) => html`<option value="${s}" ${s === state ? 'selected' : ''}>${t(s)}</option>`)}</select></div>
        <div class="field"><label for="l-trad">${t('Tradition')}</label><select id="l-trad" data-change="tradition">${matching().map((x) => html`<option value="${x.id}" ${x.id === one.id ? 'selected' : ''}>${x.name}</option>`)}</select></div></div>
      <p>${one.summary}</p><p><a class="btn ghost" href="/explore/${one.id}">${t('See its ceremonies')}</a></p></div>
    <div class="hero card-hero cloth">${silk(full.get(one.id) || one)}<div class="hero-text"><p class="num">${one.name}</p>${one.theme && html`<p>${one.theme}</p>`}</div></div></div></section>`;
}
const foot = ([href, name]) => html`<a href="${href}">${name}</a>`;
const jump = (id, name) => html`<button type="button" data-act="jump" data-id="${id}">${name}</button>`;

export default {
  title: '',
  render: () => html`<header class="hero site-hero">${silk(undefined, { zari: false })}
      <div class="site-bar"><p class="name">${RINGS}<span>${t('The Big Fat Wedding')}</span></p><nav aria-label="${t('On this page')}">${jump('family', t('Family'))}${jump('cards', t('Cards'))}${jump('money', t('Money'))}${index ? jump('traditions', t('Traditions')) : ''}<a href="/help">${t('Help')}</a></nav><a class="have" href="/move">${t('I have a plan')}</a></div>
      <div class="site-top"><div class="say"><h1 tabindex="-1">${t('One wedding.')}<br>${t('Everyone helps.')}</h1><p class="lead">${t('The Indian wedding planner for both families. Plan every ceremony, share the work and see it get done.')}</p>
        <div class="actions">${startBtn()}<button class="btn clear" type="button" data-act="link">${icon('link', 20)}${t('I have an invite link')}</button></div><p class="fine">${t('Free. No password. No adverts.')}</p></div>
        <div class="pair">${phone('guests', t('The guest list, with who is coming'), true)}${phone('home', t('The home page of a wedding plan, with what to do next'), true)}</div></div>
      ${silk(undefined, { only: 'zari' })}</header>
    <main class="site">
      ${(unsent() > 0 || ui.languages()) && html`<div class="in top-notes">${unsent() > 0 && html`<div class="notice" role="status"><p>${tn('{n} entry on this phone was not sent: a check-in, a gift or a journey. Open your plan on this phone again, and it is sent by itself.', '{n} entries on this phone were not sent: check-ins, gifts or journeys. Open your plan on this phone again, and they are sent by themselves.', unsent())}</p><div class="flex" style="flex-wrap:wrap"><a class="btn small" href="/move">${t('Open my plan')}</a><button class="btn link small" type="button" data-act="dropUnsent">${t('Delete them')}</button></div></div>`}${ui.languages()}</div>`}
      <section class="facts"><ul class="in"><li><b class="num">144</b><span>${t('traditions, each with its own ceremonies')}</span></li><li><b class="num">35</b><span>${t('states and union territories')}</span></li><li><b class="num">1</b><span>${t('plan that both families share')}</span></li></ul></section>
      ${part('family', t('Everyone knows what to do'), t('Give each task to someone. They tick it off, add a photo, and the whole family sees it is done.'), [t('Invite people with a link, by WhatsApp or email'), t('Choose who plans, who helps and who only looks'), t('Each person also has a private list')], 'tasks', t('The wedding list, with a person beside each task'), 'ivory')}
      <section class="part cards" id="s-cards"><div class="in"><div class="words"><h2 tabindex="-1">${t('Cards your guests will keep')}</h2><p class="lead">${t('Pick a design, change every word and colour, and send it by WhatsApp or email with each family’s name on it.')}</p></div>
        <div class="deck">${[['marigold', t('Banarasi silk')], ['lotus', t('Lotus')], ['paithani', t('Paithani')], ['kasavu', t('Kasavu')]].map(([k, name]) => html`<div class="card-pic">${pic(`card-${k}`, t('{name} design', { name }), 440, 784)}</div>`)}</div></div></section>
      ${part('guests', t('Guests reply in one tap'), t('Each family gets its own link. They say who is coming and what they eat.'), [t('See who is coming, waiting or cannot come'), t('Know how many to cook for, veg, Jain and non-veg'), t('Plan tables, rooms, trains and pickups')], 'rsvp', t('The invitation a guest opens, with a yes and a no button'), 'ivory flip')}
      ${part('money', t('Money, without the worry'), t('Write down each advance and balance. See what is paid and what is due this week.'), [t('Set a budget and see where it goes'), t('Compare prices from different vendors'), t('You choose who in the family can see it')], 'budget', t('The budget, with what is paid and what is left'))}
      ${looks()}
      ${part('ask', t('Ask, and it looks in your plan'), t('Who is our caterer? What is due this week? Ask AI finds the answer in your own wedding plan.'), [t('It answers only from your plan and our wedding guide'), t('Every answer shows where it came from'), t('It works only if you say yes to it first')], 'ask', t('A question to Ask AI and its answer'), 'flip')}
      <section class="part ivory desk"><div class="in"><div class="words"><h2 tabindex="-1">${t('On your phone and your computer')}</h2><p class="lead">${t('It opens in your browser, so there is nothing to install. Start on the phone, and sit down with the big screen when you need it.')}</p></div><div class="laptop">${pic('desktop', t('The same wedding plan on a computer'), 1440, 900)}</div></div></section>
      <section class="part"><div class="in"><h2 tabindex="-1">${t('Everything in one place')}</h2><ul class="inside">${INSIDE.map(([i, title, sub]) => html`<li>${icon(i, 26)}<div><b>${title}</b><span>${sub}</span></div></li>`)}</ul></div></section>
      <section class="part ivory"><div class="in"><h2 tabindex="-1">${t('How it works')}</h2><ol class="steps">${STEPS.map(([name, s], i) => html`<li><b class="num" aria-hidden="true">${i + 1}</b><h3>${name}</h3><p>${s}</p></li>`)}</ol></div></section>
      <section class="hero close">${silk()}<div class="in">${RINGS}<h2 tabindex="-1">${t('Every family does it a little differently')}</h2><p class="lead">${t('Rename, move, add or remove anything. If two traditions come together, choose both. Your elders have the last word.')}</p>${startBtn()}</div></section>
      <footer class="site-foot"><div class="in"><div class="who"><p class="name">${RINGS}<span>${t('The Big Fat Wedding')}</span></p><p>${t('One plan for both families.')}</p></div>
        <nav aria-label="${t('More')}"><div><h2>${t('Plan')}</h2>${[['/start', t('Start a plan')], ['/move', t('Open my plan')], ['/explore', t('Traditions')]].map(foot)}</div><div><h2>${t('Help')}</h2>${[['/help', t('Help')], ['/delete-account', t('Delete account')]].map(foot)}</div><div><h2>${t('Legal')}</h2>${[['/privacy', t('Privacy')], ['/terms', t('Terms')]].map(foot)}</div></nav>
        <p class="made">${t('The pictures show a made-up wedding.')} Open source, by Silicoyn. <a href="https://github.com/originchaindb/the-big-fat-wedding" rel="noopener">Get the code</a>. Runs on <a href="https://originchaindb.com" rel="noopener">OriginChainDB</a>.</p></div></footer>
    </main>`,
  after() { load(); },
  actions: {
    jump: (el) => { const s = document.getElementById(`s-${el.dataset.id}`); s?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); s?.querySelector('h2')?.focus({ preventScroll: true }); },
    state: (el) => { state = el.value; id = null; },
    tradition: (el) => { id = el.value; },
    async dropUnsent() { if (await confirmSheet({ title: t('Delete them?'), body: t('Nobody will see these entries. You cannot undo this.'), yes: t('Delete') })) { dropUnsent(); refresh(); } },
    link() {
      sheet({
        title: t('Open your invite link'), body: html`<p class="muted">${t('Tap the link in the message from your family. If that does not open, copy it and paste it here.')}</p><form class="stack" style="margin-top:16px" novalidate><div class="field"><label for="l-link">${t('Your link')}</label><input id="l-link" name="link" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="l-link-e"><span class="err" id="l-link-e"></span></div><button class="btn" type="submit">${t('Open the plan')}</button></form>`,
        onReady(root, close) {
          const form = root.querySelector('form');
          form.addEventListener('submit', (e) => {
            e.preventDefault(); showErrors(form, {});
            // A guest may paste their reply link here too.
            const hit = /\/(join|rsvp)\/([\w-]{20,100})/.exec(form.elements.link.value);
            if (!hit) return showErrors(form, { link: 'Please paste the whole link from the message' });
            close(); go(`/${hit[1]}/${hit[2]}`);
          });
        },
      });
    },
  },
};
