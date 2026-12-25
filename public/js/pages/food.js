import { parts, t, tn, word } from '../i18n.js';
import { S, add, canEdit, canMoney, closeSheet, fmt, form, get, headcount, html, icon, isQuote, list, remove, save, silk, sceneFor, sheet, spot, toast, ui, ceremonyName } from '../core.js';
import { KINDS } from '../schema.js';
import { line, quick, shareSheet, strip, vegMark } from './shop.js';

const COURSES = KINDS.dish.f.course.o;
const LOOSE = 'other';   // dishes that belong to no ceremony
let cur = null, offers = [], offer = null;

// ---------- the tradition's dishes, sorted into courses ----------
const NOT_A_DISH = /^(simple family meal|five-course|rice, lentils and sugar|sweets for the couple)|\bbeer\b|handia|\bwine\b/i;
// Anything that often has meat, fish or egg. When unsure it goes here, so it is never ticked for a family.
const MEAT = /chicken|mutton|lamb|beef|pork|pandi|duck|quail|goat|\bram\b|\bmeat|mangsho|mansa|fish|prawn|crab|chingudi|ilish|machha|moilee|pulimunchi|sukka|\bkori\b|machh?i\b|\bmaas\b|maaz|go(sht|sh)\b|margi|keema|kebab|kaleji|kofte\b|marag|haleem|luqmi|nihari|qorma|korma|rezala|rista|rogan josh|yakhni|gushtaba|trotter|parsinde|pasande|irachi|mutta|\begg|saoji|dalcha|biryani|shorba|momo|thukpa|skyu|^chi$|^mandi$|wedding cake|lagan nu (custard|patio)|(tambda|pandhra) rassa/i;
const PLANT = /vegetarian\)|fish-shaped|\bveg\b|paneer|malai kofta|nadru|jain/i;
const RULES = [
  ['Paan and coffee', /coffee|\btea\b|\bchai\b|kahwa|paan\b|beeda|betel|saunf|sulaimani|ghota/i],
  ['Live counter', /chaat|gol ?gappe|counter/i],
  ['Mains', /curry|curries|undhiyu|daa?l baa?ti|avial|\bbadi\b|\bsaag\b|aluchi|dahi baigana/i],
  ['Welcome drinks', /lassi|chaas|mattha|panakam|coconut$|sherbet|juice|lime water|buttermilk|milk (with|for)|water for|jigarthanda/i],
  ['Starters', /^mawa kachori|soup|shorba/i],
  ['Desserts', /wedding cake|kulfi|ice cream|pay(as|sa)|pradhaman|kheer|rabdi|rabidi|\brabri$|custard|meetha|sevai|phirni|shahi tukda|mishti doi/i],
  ['Sweets', /jal[ei]bi|jilebi|halwa|h?obbattu|opputtu|holige|bobbatlu|poornalu|poli\b|mysore pak|burfi|ladd?oo|laddu|malpua|\bpua\b|ghewar|ghevar|gulab jamun|r[ao]sh?[og]+[ou]lla|rasgulla|sandesh|lapsi|kansar|chiroti|huggi|koprapak|\bboi\b|parshad|mithai|bhaji boxes|shrikhand|aam ras|^churma|suvali|unnakkaya|mutta mala|\bghare\b|ichappad|a[dt]h?irasam|kesari|sweets?\b|chakkara|sakkarai|pitha\b|thekua|balushahi|khaja|anarsa|^lai$|tilkut|peda\b|petha\b|chhena poda|^arsa|singori|paniyaram|ukkarai|seeyam|kavuni/i],
  ['Starters', /kebab|tikka|samosa|kachori|khandvi|dhokla|cutlet|luqmi|\bfry\b|fritter|garelu|vad[ae]|\bbada\b|kaleji|sukka|mathri|tikki|dahi bhalla|bonda|bajji|pakodi|marag|maaz|momo|patra ni|sandwich/i],
  ['Rice', /biryani|pul(ao|av)|\brice\b|bhaa?t\b|chitranna|pulihora|puliyodh?arai|annam|bisi bele|khichdi|sadam|puttu|pongal|\bchuda|ponguzom/i],
  ['Breads', /\bbreads?\b|roti|rotti|chapati|kulcha|naan|paratha|sheermal|khamire|pathore|pathiri|dosa|appam|puri\b|poori|bhakri|parotta|idli|mudde|sangati|santhagai|ambali|\bluchi/i],
  ['Sides', /pickle|achaar|chutney|pachadi|raita|\bcurd|yogh?urt|pappadam|papad|appalam|chips|kosambari|koshimbir|inji|thoran|poriyal|kootu|usili|salad|salan/i],
];
const courseOf = (name) => RULES.find(([, re]) => re.test(name))?.[0] || 'Mains';
const dietOf = (name, muslim) => /jain/i.test(name) ? 'jain' : MEAT.test(name) && !PLANT.test(name) ? (muslim ? 'halal' : 'non-veg') : 'veg';
const isMeat = (d) => d.diet === 'non-veg' || d.diet === 'halal';
export function dishesFrom(tradition) {
  const muslim = /^(muslim|islam)/i.test(tradition?.faith || '');
  return (tradition?.food?.dishes || []).filter((n) => !NOT_A_DISH.test(n)).map((name) => {
    const diet = dietOf(name, muslim);
    return { name, course: courseOf(name), diet, on: diet !== 'non-veg' };
  });
}
const menuOf = (diet, rows) => Object.entries(rows).flatMap(([course, names]) => names.map((name) => ({ name, course, diet, on: true })));
const BASIC = [
  { title: t('Simple vegetarian meal'), dishes: menuOf('veg', { 'Welcome drinks': [t('Fresh lime water')], Starters: [t('Vegetable cutlet')], Sweets: [t('Gulab jamun')], Mains: [t('Paneer curry'), t('Mixed vegetable curry'), t('Dal')], Rice: [t('Steamed rice'), t('Vegetable pulao')], Breads: [t('Roti')], Sides: [t('Salad'), t('Curd'), t('Pickle and papad')], Desserts: [t('Ice cream')], 'Paan and coffee': [t('Paan'), t('Tea and coffee')] }) },
  { title: t('Snacks and tea'), dishes: menuOf('veg', { 'Welcome drinks': [t('Buttermilk'), t('Fruit juice')], Starters: [t('Samosa'), t('Paneer tikka'), t('Vegetable sandwiches')], 'Live counter': [t('Chaat counter')], Sweets: [t('Mixed sweets')], 'Paan and coffee': [t('Tea and coffee')] }) },
  { title: t('Jain meal'), text: t('No onion, garlic or root vegetables. Please check with your elders and the caterer.'), dishes: menuOf('jain', { Sweets: [t('Moong dal halwa')], Mains: [t('Jain paneer curry'), t('Jain dal'), t('Jain vegetable curry')], Rice: [t('Jain vegetable pulao')], Breads: [t('Phulka')], Sides: [t('Jain farsan')] }) },
];

// ---------- helpers ----------
const mealOf = (id) => id === LOOSE ? { id: LOOSE, name: t('Other dishes') } : get(id)?.kind === 'ceremony' ? get(id) : null;
const dishesOf = (id) => list('dish').filter((d) => id === LOOSE ? !mealOf(d.ceremony) : d.ceremony === id);
const byCourse = (dishes) => COURSES.map((c) => [c, dishes.filter((d) => (d.course || 'Mains') === c)]).filter(([, ds]) => ds.length);
const when = (c) => [fmt.date(c.date), fmt.time(c.time)].filter(Boolean).join(', ');
const tag = (d) => d.diet && d.diet !== 'veg' ? `${d.name} (${d.diet === 'jain' ? LOOKS.jain : LOOKS[d.diet]?.toLowerCase() || d.diet})` : d.name;
const people = (n) => tn('{n} person', '{n} people', n);
const estimate = (id) => Math.round(headcount(id).cookFor * (get(id)?.plate || 0));
const caterersOf = (id) => list('vendor').filter((v) => v.category === 'Catering' && (v.ceremony === id || !mealOf(v.ceremony))).sort((a, b) => (b.ceremony === id) - (a.ceremony === id));

const spotOf = (c) => ({ baraat: 'travel', sendoff: 'travel', register: 'paper', puja: 'lamp' })[sceneFor(c)] || 'ceremonies', spotSmall = html`<span class="row" style="width:auto;padding:0;min-height:0">${spot('vendors')}</span>`;
const LOOKS = { veg: t('Veg'), jain: t('Jain'), 'non-veg': t('Non-veg'), halal: t('Halal') };
const mark = (d) => html`${vegMark(d.diet)}<span>${d.name}</span>${(d.diet === 'jain' || d.diet === 'halal') && html`<span class="small muted">${LOOKS[d.diet]}</span>`}`;

// ---------- all meals ----------
// A plan can hold thirty small rituals. Those without food or guests wait under "Other ceremonies".
const MEAL = /engage|sangeet|haldi|mehe?ndi|reception|party|meal|feast|lunch|dinner|sadhya|walima|nikah|baraat|wedding ceremony/i;
const isMeal = (c) => dishesOf(c.id).length || c.plate > 0 || headcount(c.id).cookFor || MEAL.test(`${c.name} ${c.localName || ''} ${c.key || ''}`);
const hero = (c, inner) => html`<div class="hero card-hero">${silk()}<div class="hero-text">${inner}</div></div>`;
function meals() {
  const cs = list('ceremony'), loose = dishesOf(LOOSE), edit = canEdit(), head = (sub) => html`${ui.head({ title: t('Food'), sub, back: !edit && '/more' })}${strip('food')}`;
  if (!cs.length && !loose.length) return html`${head(t('One menu for each ceremony'))}<main>${ui.empty({ picture: 'food', title: t('No meals yet'), text: edit ? t('Each ceremony has its own menu. Add a ceremony first.') : t('The family has not planned the food yet.'), action: edit && { label: t('See ceremonies'), href: '/ceremonies' } })}</main>`;
  const row = (c) => {
    const n = dishesOf(c.id).length, cook = edit && c.id !== LOOSE ? headcount(c.id).cookFor : 0;
    return html`<li>${ui.row({ title: ceremonyName(c), sub: line(when(c), cook > 0 && people(cook)), lead: spot(c.id === LOOSE ? 'food' : spotOf(c)), right: n ? ui.chip(tn('{n} dish', '{n} dishes', n), 'leaf') : edit ? ui.chip(t('No menu yet'), 'grey') : icon('next', 20), href: `/food/${c.id}` })}</li>`;
  };
  const picked = cs.filter(isMeal), main = cs.length > 8 && picked.length ? picked : cs, rest = cs.filter((c) => !main.includes(c)), ready = main.filter((c) => dishesOf(c.id).length).length, today = fmt.today();
  const has = (c) => dishesOf(c.id).length > 0, next = main.find((c) => c.date >= today && has(c) !== edit) || main.find((c) => c.date >= today) || main[0], n = next && dishesOf(next.id).length, h = next && edit ? headcount(next.id) : null;
  const caterers = edit ? list('vendor').filter((v) => v.category === 'Catering') : [];
  return html`${head(tn('{done} of {n} menu ready', '{done} of {n} menus ready', main.length, { done: ready }))}<main><div class="cols"><div>
      ${next && hero(next, html`<h2>${ceremonyName(next)}</h2><p>${line(when(next), h?.cookFor > 0 && t('cook for {n}', { n: h.cookFor }), n > 0 && tn('{n} dish', '{n} dishes', n))}</p><a class="btn" style="margin-top:12px;background:#fff;color:var(--silk-b)" href="/food/${next.id}">${n ? t('See the menu') : edit ? t('Choose the menu') : t('Open')}</a>`)}
      <section><h2>${t('All meals')}</h2><ul class="list">${main.map(row)}${loose.length > 0 && row(mealOf(LOOSE))}</ul></section>
      ${rest.length > 0 && html`<details class="more"><summary><span>${t('Other ceremonies')}</span><small>${rest.length}</small></summary><ul class="list">${rest.map(row)}</ul></details>`}
    </div>${edit && html`<div>
      <section><div class="h2row"><h2>${t('Caterers')}</h2><button type="button" style="min-width:48px;justify-content:flex-end" data-act="newCaterer">${t('Add')}</button></div>${caterers.length ? html`<ul class="list">${caterers.map((v) => html`<li>${ui.row({ title: v.name, sub: line(fmt.label(v.status), ceremonyName(mealOf(v.ceremony))), lead: spot('vendors'), right: icon('next', 20), href: `/vendor/${v.id}` })}</li>`)}</ul>` : html`<p class="muted">${t('Add your caterer to keep the number, the price and the payments together.')}</p>`}</section>
      <p class="notice">${t('The number of people comes from your guest list: everyone coming, and those who have not replied yet.')}</p></div>`}</div></main>`;
}

// ---------- one meal ----------
function pricePanel(c, h) {
  const sum = estimate(c.id), caterers = caterersOf(c.id), rupees = canMoney(), counted = rupees && caterers.some((v) => (v.cost || v.paid) && !isQuote('vendor', v));
  if (!rupees && !caterers.length) return html`<button class="btn ghost" type="button" data-act="addCaterer">${icon('plus', 20)}${t('Add the caterer')}</button>`;
  return html`<section class="panel"><h2>${caterers.length ? t('Caterer') : t('Cost of this meal')}</h2>
    ${caterers.map((v) => html`<a class="flex" style="color:inherit;text-decoration:none;min-height:56px" href="/vendor/${v.id}">${spotSmall}<span class="grow"><span class="row-title">${v.name}</span><span class="row-sub">${line(v.ceremony === c.id ? t('For this meal') : t('For all meals'), fmt.label(v.status))}</span></span>${rupees && v.cost > 0 && html`<b>${fmt.inr(v.cost)}</b>`}${icon('next', 20)}</a>`)}
    ${rupees && html`${sum > 0 && html`<p><b class="big">${fmt.inr(sum)}</b><span class="sub">${tn('About, for {n} person at {price} a plate', 'About, for {n} people at {price} a plate', h.cookFor, { price: fmt.inr(c.plate) })}</span></p>`}
    <p class="small muted">${counted ? [t('The caterer\'s price is counted in your budget.'), sum > 0 && t('This sum is only a guide.')].filter(Boolean).join(' ') : caterers.length ? t('This is not in your budget yet. Open the caterer, write the agreed price and mark it as booked.') : sum > 0 ? t('This is only a guide. Add your caterer to count it in your budget.') : c.plate ? t('Invite guests to this ceremony to see the cost.') : t('Write the price of one plate to see what this meal may cost.')}</p>`}
    <div class="actions">${rupees && html`<button class="btn small ghost" type="button" data-act="plate">${c.plate ? t('Change price') : t('Add plate price')}</button>`}${!caterers.length && html`<button class="btn small ghost" type="button" data-act="addCaterer">${t('Add caterer')}</button>`}</div></section>`;
}
function meal(id) {
  const c = mealOf(id), edit = canEdit(), dishes = c ? dishesOf(id) : [];
  if (!c) return html`${ui.head({ title: t('Food'), back: '/food' })}<main>${ui.empty({ picture: 'food', title: t('This meal is not here'), text: t('The ceremony may have been deleted.'), action: { label: t('See all meals'), href: '/food' } })}</main>`;
  const real = id !== LOOSE, h = edit && real ? headcount(id) : null;
  const noJain = h?.jain > 0 && dishes.length > 0 && !dishes.some((d) => d.diet === 'jain');
  const noMeat = h?.nonveg > 0 && dishes.length > 0 && !dishes.some(isMeat);
  const menu = html`<div class="grid2 auto" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))">${byCourse(dishes).map(([course, ds]) => html`<section class="panel" style="padding-bottom:8px"><div class="h2row" style="align-items:center"><h3>${t(course)}</h3>${edit ? html`<button type="button" style="min-width:48px;justify-content:flex-end;margin-right:-4px" data-act="addTo" data-id="${course}" aria-label="${t('Add to {course}', { course: t(course) })}">${icon('plus', 22)}</button>` : html`<span>${ds.length}</span>`}</div><ul class="list" style="margin-top:0">${ds.map((d) => html`<li>${edit ? html`<button class="flex" style="width:100%;min-height:48px;border:0;background:none;padding:4px 0;text-align:left;font-weight:500" type="button" data-act="dish" data-id="${d.id}" aria-label="${t('Change {name}', { name: d.name })}">${mark(d)}</button>` : html`<div class="flex" style="min-height:44px;font-weight:500">${mark(d)}</div>`}${d.notes && html`<p class="small muted" style="padding:0 0 8px 28px">${d.notes}</p>`}</li>`)}</ul></section>`)}</div>`;
  return html`${ui.head({ title: ceremonyName(c), sub: real ? when(c) || t('Date not fixed yet') : t('Not for one ceremony'), back: '/food', action: { label: t('Add a dish'), act: 'add' } })}<main><div class="cols"><div>
      ${dishes.length ? html`${(noJain || noMeat) && html`<p class="notice">${parts(word('{who}, but this menu has none yet.'), { who: html`<b>${noJain ? tn('{n} guest needs Jain food', '{n} guests need Jain food', h.jain) : tn('{n} guest asked for non-veg food', '{n} guests asked for non-veg food', h.nonveg)}</b>` })}</p>`}<div class="h2row"><h2>${t('Menu')}</h2><span>${tn('{n} dish', '{n} dishes', dishes.length)}</span></div>${menu}
        <div class="actions"><button class="btn" type="button" data-act="share">${icon('chat', 20)}${t('Send menu')}</button>${edit && real && html`<button class="btn ghost" type="button" data-act="suggest">${t('More ideas')}</button>`}</div>`
      : ui.empty({ picture: 'food', title: t('No dishes yet'), text: edit ? t('Start with a ready menu, then change anything you like.') : t('The family has not added the menu yet.'), action: edit && (real ? { label: t('Choose a menu'), act: 'suggest' } : { label: t('Add a dish'), act: 'add' }) })}
    </div>${h && html`<div>
      <section class="panel"><h2>${t('Cook for')}</h2>${h.cookFor ? html`<div class="nums"><div><b data-count="${h.cookFor}">${h.cookFor}</b>${t('people')}</div><div><b>${h.veg}</b>${t('veg')}</div>${h.jain > 0 && html`<div><b>${h.jain}</b>${t('Jain')}</div>`}${h.nonveg > 0 && html`<div><b>${h.nonveg}</b>${t('non-veg')}</div>`}</div><p class="small">${t('{coming} coming, {waiting} yet to reply.', { coming: h.coming, waiting: h.waiting })}</p>` : html`<p>${t('No guests are invited to this ceremony yet.')}</p><div class="actions"><a class="btn small ghost" href="/guests">${t('Go to guests')}</a></div>`}</section>
      ${pricePanel(c, h)}
      ${S.theme?.food?.style && html`<section class="panel"><h2>${S.theme.name}</h2><p>${S.theme.food.style}</p></section>`}</div>`}</div></main>`;
}

// ---------- ready menus ----------
const loaded = {};
async function second() {
  const id = S.wedding?.secondTraditionId;
  if (!id || id === S.wedding.traditionId) return null;
  return loaded[id] ||= await fetch(`/data/t/${encodeURIComponent(id)}.json`).then((r) => r.ok ? r.json() : null).catch(() => null);
}
async function readyMenus(id) {
  const c = get(id), gurdwara = /anand karaj|langar|gurdwara/i.test(`${c.name} ${c.localName || ''} ${c.venue || ''}`);
  const own = [S.theme, await second()].filter((t_) => t_?.food?.dishes?.length).map((t_) => ({ title: t_.name, text: t_.food.style, dishes: dishesFrom(t_) }));
  const copies = list('ceremony').filter((x) => x.id !== id && dishesOf(x.id).length).map((x) => ({ title: t('Same as {name}', { name: x.name }), dishes: dishesOf(x.id).map((d) => ({ name: d.name, course: d.course || 'Mains', diet: d.diet || 'veg', notes: d.notes, on: true })) }));
  const have = new Set(dishesOf(id).map((d) => d.name.toLowerCase()));
  return [...own, ...copies, ...BASIC].map((m) => ({ ...m, dishes: m.dishes.filter((d) => !have.has(d.name.toLowerCase()) && !(gurdwara && isMeat(d))) })).filter((m) => m.dishes.length);
}

function shareText(id, counts) {
  const c = mealOf(id), h = counts && headcount(id);
  return [ceremonyName(c), [when(c), c.venue].filter(Boolean).join(', '), h && [tn('Cook for about {n} person', 'Cook for about {n} people', h.cookFor), h.jain && t('{n} Jain', { n: h.jain }), h.nonveg && t('{n} non-veg', { n: h.nonveg })].filter(Boolean).join(', '), '',
    ...byCourse(dishesOf(id)).map(([course, ds]) => `${t(course)}: ${ds.map(tag).join(', ')}`)].filter((x) => x || x === '').join('\n').trim();
}

export default {
  title: (p) => (p?.id && ceremonyName(mealOf(p.id))) || t('Food'),
  render({ id }) { cur = id || null; return id ? meal(id) : meals(); },
  actions: {
    add: () => form('dish', { preset: cur !== LOOSE ? { ceremony: cur } : {} }),
    addTo(el) { const course = el.dataset.id; form('dish', { preset: { course, ...(cur !== LOOSE && { ceremony: cur }) } }); },
    dish(el) { const item = get(el.dataset.id); if (item) form('dish', { item }); },
    async suggest() {
      const id = cur;
      offers = await readyMenus(id);
      if (id !== cur) return;
      if (!offers.length) return toast(t('Every dish we know is on this menu already. Use the plus button to add your own.'));
      sheet({ title: t('Choose a menu'), body: html`<p class="muted">${t('You will pick the dishes next. Nothing is added yet.')}</p>${offers.map((m, i) => html`<button class="pick" type="button" data-act="pickMenu" data-id="${i}"><span class="grow"><b>${m.title}</b>${m.text || m.dishes.slice(0, 4).map((d) => d.name).join(', ')}</span>${icon('next', 20)}</button>`)}` });
    },
    pickMenu(el) {
      offer = { meal: cur, ...offers[el.dataset.id] };
      if (!offer.dishes) return;
      closeSheet();
      const rows = offer.dishes.map((d, i) => ({ ...d, i }));
      sheet({ title: offer.title, body: html`<form class="stack" id="menu-form" data-submit="addMenu"><p class="muted">${t('Untick what you do not want. You can change everything later.')}</p>${rows.some((d) => !d.on) && html`<p class="notice">${t('Dishes that may have meat, fish or egg are not ticked. Tick them if your family serves them.')}</p>`}
        ${byCourse(rows).map(([course, ds]) => html`<fieldset class="field" style="margin:0"><legend>${t(course)}</legend><div class="checks">${ds.map((d) => html`<label class="check"><input type="checkbox" name="dish" value="${d.i}" ${d.on ? 'checked' : ''}>${vegMark(d.diet)}<span>${d.name}</span>${(d.diet === 'jain' || d.diet === 'halal') && ui.chip(LOOKS[d.diet])}</label>`)}</div></fieldset>`)}
        </form>`, foot: html`<button class="btn" type="submit" form="menu-form">${t('Add these dishes')}</button>` });
    },
    async addMenu(el) {
      const picked = [...el.querySelectorAll('[name=dish]:checked')].map((x) => offer.dishes[x.value]);
      if (!picked.length) return toast(t('Tick at least one dish.'));
      const made = await add('dish', picked.map(({ name, course, diet, notes }) => ({ name, course, diet, ...(notes && { notes }), ceremony: offer.meal })));
      if (!made) return;
      closeSheet();
      toast(tn('{n} dish added', '{n} dishes added', made.length), { undo: () => remove(made.map((d) => d.id)) });
    },
    // A small sheet of its own: the ceremony form would also offer to delete the ceremony.
    plate() { quick({ title: t('Price of one plate'), kind: 'ceremony', keys: ['plate'], values: get(cur).data, text: t('Ask the caterer what is included. Leave it empty if you do not know.'), onSave: (d) => save(cur, d) }); },
    newCaterer() { form('vendor', { title: t('Add caterer'), preset: { category: 'Catering', side: 'both' } }); },
    addCaterer() {
      const c = get(cur), h = headcount(cur), sum = estimate(cur);
      form('vendor', { title: t('Add caterer'), preset: { category: 'Catering', ceremony: cur, side: c.side || 'both', ...(sum > 0 && canMoney() && { cost: sum }), ...(c.plate && canMoney() && { notes: tn('{price} a plate for about {n} person', '{price} a plate for about {n} people', h.cookFor, { price: fmt.inr(c.plate) }) }) }, onSaved: (v) => toast(!canMoney() ? t('Caterer added') : !v?.cost ? t('Caterer added. Add the price when you know it.') : isQuote('vendor', v) ? t('Caterer added. The price counts in your budget when you mark it as booked.') : t('Caterer added. The price is now in your budget.')) });
    },
    share() {
      const id = cur, counts = canEdit() && id !== LOOSE && headcount(id).cookFor > 0;
      shareSheet(t('Send the menu'), (root) => shareText(id, !!root.querySelector('#share-counts')?.checked), { before: counts && html`<label class="check"><input type="checkbox" id="share-counts" checked><span>${t('Say how many people to cook for')}</span></label>` });
    },
  },
};
