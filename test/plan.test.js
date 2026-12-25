import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildPlan, ceremonyChoices, dueFor, inOrder, paymentPlan, personalList, reschedule, rescheduleAll } from '../public/js/plan.js';
import { clean } from '../public/js/schema.js';

const today = '2026-12-23', far = '2027-12-10';
const cer = (name, localName, stage, daysFromWedding, needs, side = 'both') => ({ name, localName, stage, daysFromWedding, needs, side, what: 'About it.', setup: 'Set it up.' });
const T = {
  hindu: { id: 'h', name: 'Test Hindu wedding', faith: 'Hindu', askElders: ['Who leads'], attire: { bride: 'Silk sari', groom: 'Dhoti' }, jewellery: [{ name: 'Mangalsutra', who: 'bride', note: 'Tied by the groom' }], ceremonies: [
    cer('Engagement', 'Sagai', 'engagement', null, ['Rings']), cer('Turmeric ceremony', 'Haldi', 'pre-wedding', -1, ['Turmeric', 'Turmeric']), cer('Women bless the bride', 'Local name not found', 'pre-wedding', null, ['Lamp'], 'bride'),
    cer('Tying the mangalsutra', '', 'wedding', 0, ['Mangalsutra']), cer('Rounds of the fire', 'Phera', 'wedding', 0, ['Ghee']), cer('Farewell', 'Vidaai', 'send-off', 0, ['Decorated car'])] },
  tamil: { id: 't', name: 'Test Tamil wedding', faith: 'Hindu', ceremonies: [cer('Betrothal', 'Nichayathartham', 'engagement', null, ['Rings', 'Coconut']), cer('Tying the thali', '', 'wedding', 0, ['Thali']), cer('Swing ceremony', 'Oonjal', 'wedding', 0, ['Swing'])] },
  muslim: { id: 'm', name: 'Test Muslim wedding', faith: 'Muslim', ceremonies: [cer('Henna night', 'Mehndi', 'pre-wedding', -1, ['Henna cones']), cer('Marriage contract', 'Nikah', 'wedding', 0, ['Qazi', 'Mirror']), cer('Marriage feast', 'Walima', 'post-wedding', 1, ['Stage'])] },
  christian: { id: 'c', name: 'Test Christian wedding', faith: 'Christian', ceremonies: [cer('Church wedding', '', 'wedding', 0, ['Rings', 'Choir']), cer('Reception', '', 'post-wedding', 0, ['Cake'])] },
  sikh: { id: 's', name: 'Test Sikh wedding', faith: 'Sikh', ceremonies: [cer('Sikh marriage ceremony', 'Anand Karaj', 'wedding', 0, ['Palla'])] },
  jain: { id: 'j', name: 'Test Jain wedding', faith: 'Jain', ceremonies: [cer('Four rounds', 'Char Phera', 'wedding', 0, ['Rice'])] },
  parsi: { id: 'p', name: 'Test Parsi wedding', faith: 'Zoroastrian', ceremonies: [cer('Marriage prayers', 'Ashirwad', 'wedding', 0, ['Rice'])] },
  buddhist: { id: 'b', name: 'Test Buddhist wedding', faith: 'Buddhist', ceremonies: [cer('Blessing', '', 'wedding', 0, ['Candles'])] },
  other: { id: 'o', name: 'Test community wedding', faith: 'Community tradition', ceremonies: [cer('Main rite', '', 'wedding', 0, ['Rice'])] },
};
const build = (tradition, second, wedding = { date: far }, now = today) => buildPlan({ wedding, tradition, second, today: now });
const of = (items, kind) => items.filter((i) => i.kind === kind);
const titles = (items) => items.map((i) => i.data.title || i.data.name).join('\n');
const byKey = (items, key) => items.find((i) => i.kind === 'ceremony' && i.data.key === key);

function sound(items, now = today) {
  const ceremonies = new Set(of(items, 'ceremony').map((c) => c.id)), seen = new Set();
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.equal(new Set(of(items, 'ceremony').map((c) => c.data.key)).size, ceremonies.size);
  assert.ok(byKey(items, 'wedding'));
  for (const { id, kind, data } of items) {
    const r = clean(kind, data);
    assert.deepEqual(r.errors, {}, JSON.stringify(data));
    assert.deepEqual(r.data, data);
    assert.match(id, /^[0-9a-f-]{36}$/);
    if (data.ceremony) assert.ok(ceremonies.has(data.ceremony));
    for (const c of data.ceremonies || []) assert.ok(ceremonies.has(c));
    if (data.booking) assert.ok(items.some((i) => i.kind === 'booking' && i.id === data.booking) && data.area === 'need');
    if (kind === 'task') assert.ok(!data.assignee && !data.who, 'starter tasks belong to no one yet');
    if (kind === 'item') assert.doesNotMatch(data.category, /clothes/i);
    if (kind === 'ceremony') assert.equal(Boolean(data.date) && !Number.isInteger(data.off), false);
    if (data.due) assert.ok(data.due >= now, `${data.title} is in the past`);
    if (kind === 'task') { const k = `${data.ceremony}|${data.title.toLowerCase()}`; assert.ok(!seen.has(k), `twice: ${data.title}`); seen.add(k); }
  }
  assert.doesNotMatch(JSON.stringify(items), /dowry|dahej|undefined|\{\w+\}/i);
}

test('general plan covers every ceremony and area', () => {
  const items = build(), tasks = of(items, 'task');
  sound(items);
  assert.deepEqual(of(items, 'ceremony').map((c) => c.data.key), ['engagement', 'ring', 'bride-family', 'groom-family', 'bride-party', 'groom-party', 'shastra', 'mehendi', 'haldi', 'sangeet', 'wedding', 'reception', 'send-off']);
  assert.ok(tasks.length >= 100 && tasks.length <= 125, `${tasks.length} tasks`);
  for (const area of ['plan', 'need', 'shopping', 'jewellery', 'food', 'guests', 'paperwork', 'travel', 'after']) assert.ok(tasks.some((t) => t.data.area === area), area);
  for (const c of of(items, 'ceremony')) assert.ok(tasks.some((t) => t.data.ceremony === c.id), c.data.name);
  for (const side of ['both', 'bride', 'groom']) assert.ok(tasks.some((t) => t.data.side === side));
  assert.ok(tasks.every((t) => t.data.due && Number.isFinite(t.data.off)));
  assert.doesNotMatch(titles(items), /puja|qazi|church|gurdwara|alcohol|meat/i);
});

test('no date gives a plan without dates', () => {
  for (const items of [build(null, null, {}), build(T.hindu, null, { date: null }), build(T.muslim, T.sikh, { date: '' })]) {
    sound(items);
    assert.ok(items.every((i) => !i.data.due && !i.data.date));
  }
});

test('dueFor squeezes long lead times and is never in the past', () => {
  assert.equal(dueFor('2027-12-10', -30, today), '2027-11-10');
  assert.equal(dueFor('2027-12-10', 5, today), '2027-12-15');
  assert.equal(dueFor(null, -30, today), null);
  assert.equal(dueFor('2027-01-22', -2, today), '2027-01-20');
  for (const date of ['2026-12-20', today, '2026-12-24', '2027-01-10', '2027-03-01', '2027-09-01', far]) {
    const dues = [-400, -300, -200, -100, -40, -10, -3, -1, 0].map((off) => dueFor(date, off, today));
    assert.deepEqual([...dues].sort(), dues, date);
    assert.ok(dues[0] >= today);
    if (date >= today) assert.ok(dues.at(-1) <= date);
  }
});

test('short notice', () => {
  for (const date of [today, '2026-12-24', '2027-01-06']) for (const t of [null, ...Object.values(T)]) {
    const items = build(t, null, { date });
    sound(items);
    assert.equal(byKey(items, 'wedding').data.date, date);
    assert.ok(of(items, 'ceremony').every((c) => !c.data.date || c.data.date >= today));
  }
});

test('each faith gets its own tasks and nobody else\'s', () => {
  const own = { hindu: /puja list/i, muslim: /qazi/i, christian: /church/i, sikh: /gurdwara/i, jain: /jain food/i, parsi: /agiary/i, buddhist: /monk/i, other: /person leading the ceremony/i };
  for (const [name, re] of Object.entries(own)) {
    const items = build(T[name]);
    sound(items);
    assert.match(titles(items), re);
    for (const [other, no] of Object.entries(own)) if (other !== name) assert.doesNotMatch(titles(items), no, `${name} has ${other}`);
    if (!/hindu|jain/.test(name)) assert.doesNotMatch(titles(items), /puja|muhurtham|sacred fire|mangalsutra/i);
    assert.doesNotMatch(titles(items), /alcohol|liquor|\bmeat/i);
  }
});

test('a tradition replaces matching general ceremonies and keeps its needs', () => {
  const items = build(T.hindu), haldi = byKey(items, 'haldi');
  assert.equal(haldi.data.name, 'Turmeric ceremony');
  assert.equal(haldi.data.date, '2027-12-09');
  assert.equal(of(items, 'ceremony').filter((c) => /haldi|turmeric/i.test(c.data.name + c.data.localName)).length, 1);
  assert.equal(of(items, 'task').filter((t) => t.data.ceremony === haldi.id && t.data.area === 'need').length, 1);
  const bless = byKey(items, 'women-bless-the-bride');
  assert.deepEqual([bless.data.localName, bless.data.date, bless.data.side], [null, null, 'bride']);
  assert.ok(of(items, 'task').find((t) => t.data.ceremony === bless.id).data.due);
  assert.equal(of(items, 'jewel').filter((j) => /mangalsutra/i.test(j.data.name)).length, 1);
  assert.equal(byKey(items, 'wedding').data.ask, 'Who leads');
  assert.equal(byKey(build(T.muslim), 'reception').data.localName, 'Walima');
});

test('chosen ceremonies only', () => {
  assert.deepEqual(of(build(null, null, { date: far, ceremonies: ['haldi'] }), 'ceremony').map((c) => c.data.key), ['haldi', 'wedding']);
  const items = build(T.hindu, null, { date: far, ceremonies: ['haldi', 'sangeet', 'Rounds of the fire'] });
  assert.deepEqual(of(items, 'ceremony').map((c) => c.data.key).sort(), ['haldi', 'rounds-of-the-fire', 'sangeet', 'wedding']);
  sound(items);
  assert.ok(ceremonyChoices(T.christian).some((c) => c.key === 'sangeet' && !c.on));
});

test('two traditions of one faith share one wedding', () => {
  const items = build(T.hindu, T.tamil), names = titles(of(items, 'ceremony'));
  sound(items);
  assert.equal(byKey(items, 'wedding-2'), undefined);
  assert.equal(byKey(items, 'engagement').data.localName, 'Sagai / Nichayathartham');
  assert.match(names, /Swing ceremony/);
  assert.doesNotMatch(names, /Tying the thali/);
  assert.match(titles(of(items, 'task')), /Coconut/);
  assert.equal(titles(items).match(/^Book the priest$/gm).length, 1);
  assert.equal(build(T.hindu, T.hindu).length, build(T.hindu).length);
});

test('interfaith weddings keep both ceremonies apart', () => {
  const items = build(T.hindu, T.christian), a = byKey(items, 'wedding'), b = byKey(items, 'wedding-2');
  sound(items);
  assert.deepEqual([a.data.name, b.data.name, b.data.date], [T.hindu.name, T.christian.name, far]);
  const inside = (c) => titles(items.filter((i) => i.data.ceremony === c.id));
  assert.match(inside(a), /puja list/i);
  assert.match(inside(b), /banns/i);
  assert.doesNotMatch(inside(b), /puja|muhurtham|sacred fire/i);
  assert.match(titles(items), /civil marriage/);
  assert.equal(of(items, 'ceremony').filter((c) => /^Reception/.test(c.data.name)).length, 1);
});

test('reschedule moves only open tasks that still have off', () => {
  const items = build(T.hindu), haldi = byKey(items, 'haldi'), mine = of(items, 'task').filter((t) => t.data.ceremony === haldi.id);
  mine[0].data.done = true;
  mine[1].data.off = null;
  const edits = reschedule(items, haldi.id, '2027-12-05', today);
  assert.deepEqual(edits.map((e) => e.id).sort(), mine.slice(2).map((t) => t.id).sort());
  for (const e of edits) { assert.deepEqual(Object.keys(e.data), ['due']); assert.ok(e.data.due <= '2027-12-05'); assert.deepEqual(clean('task', e.data, true).errors, {}); }
  assert.deepEqual(reschedule(items, haldi.id, haldi.data.date, today), []);
  const main = new Set(reschedule(items, byKey(items, 'wedding').id, '2027-11-10', today).map((e) => e.id));
  assert.ok(items.some((i) => i.kind === 'task' && !i.data.ceremony && main.has(i.id)));
  assert.ok(!mine.some((t) => main.has(t.id)));
  assert.ok(reschedule(items, haldi.id, today, today).every((e) => e.data.due >= today));
});

test('setting the date later gives the same plan as starting with it', () => {
  for (const [a, b] of [[null], [T.hindu], [T.muslim, T.sikh]]) {
    // Only a plan without a date has the job of fixing one.
    const items = build(a, b, {}).filter((i) => !/^Fix the wedding date/.test(i.data.title)), want = build(a, b);
    const edits = new Map(rescheduleAll(items, far, today).map((e) => [e.id, e.data]));
    const bare = (i) => ({ ...i.data, ...edits.get(i.id), ceremony: 0, ceremonies: 0, booking: 0 });
    assert.deepEqual(items.map(bare), want.map(bare));
  }
});

test('every tradition is in the list that people choose from', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')), files = readdirSync(new URL('../public/data/t/', import.meta.url)).map((f) => f.slice(0, -5));
  assert.deepEqual(read('index.json').traditions.map((x) => x.id).sort(), files.sort()); for (const f of files) assert.equal(read(`t/${f}.json`).id, f);
});

test('every tradition, alone and in pairs', () => {
  const dir = new URL('../public/data/t/', import.meta.url), all = [];
  for (const f of readdirSync(dir)) all.push(JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
  assert.ok(all.length > 100);
  all.forEach((t, n) => {
    for (const second of [null, all[(n * 7 + 5) % all.length]]) {
      const items = build(t, second);
      sound(items);
      assert.ok(items.length < 500, `${t.id}: ${items.length}`);
    }
    if (/^(muslim|christian|sikh)/i.test(t.faith)) assert.doesNotMatch(titles(build(t)), /puja|muhurtham|homam/i, t.id);
  });
});

test('ceremonies keep their natural order, dated or not', () => {
  for (const wedding of [{ date: far }, {}]) {
    const cs = of(buildPlan({ wedding, tradition: T.hindu, today }), 'ceremony'), ids = cs.map((c) => c.id);
    assert.deepEqual([...ids].sort(), ids);
    assert.deepEqual(inOrder([...cs].reverse()).map((c) => c.data.key).filter((k) => /engagement|women|haldi|wedding|reception/.test(k)), ['engagement', 'haldi', 'women-bless-the-bride', 'wedding', 'reception']);
    assert.ok(!Number.isInteger(byKey(cs, 'women-bless-the-bride').data.off));
  }
  const edits = rescheduleAll(buildPlan({ wedding: {}, tradition: T.hindu, today }), far, today).filter((e) => e.data.date).length;
  assert.equal(edits, of(build(T.hindu), 'ceremony').filter((c) => c.data.date).length);
});

test('the person who leads is ready to be booked, with the right name', () => {
  const role = (t, second) => of(build(t, second), 'booking').map((b) => b.data.role);
  assert.deepEqual([role(T.hindu), role(T.muslim), role(T.sikh), role(T.christian), role(T.other), role(null)], [['Pandit'], ['Qazi'], ['Granthi'], ['Priest'], ['Other'], ['Other']]);
  assert.deepEqual(role({ ...T.tamil, states: ['Tamil Nadu'] }), ['Purohit']);
  assert.deepEqual(role(T.hindu, T.christian), ['Pandit', 'Priest']);
  for (const t of Object.values(T)) assert.ok(of(build(t), 'task').some((x) => x.data.booking), t.id);
});

test('clothes are outfits, and regional customs are not invented', () => {
  const outfits = titles(of(build(), 'outfit'));
  assert.match(outfits, /^Bride's wedding outfit$/m); assert.match(outfits, /^Groom's sangeet outfit$/m);
  const plain = { ...T.tamil, ceremonies: [cer('Wedding rites', '', 'wedding', 0, ['No special items', 'Priest'])] }, items = build(plain);
  assert.doesNotMatch(titles(items), /mangalsutra|sacred fire|special items|^Priest$/im);
  assert.equal(byKey(items, 'engagement').data.localName, null);
});

test('Andaman weddings get the local advice, others do not', () => {
  assert.match(titles(build(null, null, { date: far, state: 'Andaman and Nicobar Islands' })), /ferries/);
  assert.doesNotMatch(titles(build(null, null, { date: far, state: 'Goa' })), /ferries/);
});

test('after the wedding: every plan has it, with the state\'s own registration limit', () => {
  const after = (t, state, date = far) => of(build(t, null, { date, state }), 'task').filter((x) => x.data.area === 'after'), note = (t, state) => after(t, state).find((x) => /^Register the marriage/.test(x.data.title)).data.notes;
  for (const t of [null, ...Object.values(T)]) {
    const all = after(t, 'Karnataka'), said = titles(all);
    for (const re of [/^Register/m, /^Return rented/m, /^Check final bills/m, /^Thank guests/m, /photos/, /whether anyone wants to change a name/]) assert.match(said, re);
    for (const x of all) assert.ok(x.data.off > 0 && x.data.due > far && !x.data.ceremony, x.data.title);
  }
  assert.ok(after(null, 'Goa', null).every((x) => !x.data.due));
  assert.match(note(T.hindu, 'Kerala'), /45 days/); assert.match(note(T.sikh, 'Tamil Nadu'), /30 days/); assert.match(note(T.hindu, 'Tamil Nadu'), /90 days/);
  for (const [t, state] of [[T.hindu, 'Karnataka'], [T.hindu, 'Punjab'], [T.hindu, undefined], [T.christian, 'Maharashtra'], [T.muslim, 'Goa']]) assert.doesNotMatch(note(t, state), /\d+ days/, state);
  for (const state of ['Kerala', 'Goa', undefined]) assert.match(note(null, state), /check with your registrar/);
  assert.match(after(null).find((x) => /change a name/.test(x.data.title)).data.notes, /Nobody has to/);
  // The registration day is always inside the shortest limit.
  assert.ok(after(null, 'Rajasthan').find((x) => /^Register/.test(x.data.title)).data.off < 30);
});

test('my list suits the person, the side and the faith', () => {
  const own = { hindu: /priest/i, muslim: /qazi|nikahnama/i, christian: /church|hymn/i, sikh: /gurdwara|laavan/i };
  for (const [name, t] of Object.entries(T)) for (const date of [far, null, '2027-01-02']) {
    const ceremonies = of(build(t, null, { date }), 'ceremony');
    for (const relation of ['Bride', 'Groom', 'Mother', 'Father', 'Brother', 'Sister', 'Friend', 'Relative', 'Planner', 'Other', 'Unknown']) for (const side of ['bride', 'groom', 'both']) {
      const list = personalList({ relation, side, wedding: { date }, ceremonies, today }), all = list.map((x) => x.data.title).join('\n');
      assert.ok(list.length >= 6 && list.length <= 12, `${name} ${relation}: ${list.length}`);
      assert.equal(new Set(all.split('\n')).size, list.length);
      assert.doesNotMatch(all, /\{|undefined|dowry/);
      for (const x of list) { assert.equal(x.kind, 'todo'); assert.deepEqual(clean('todo', x.data).errors, {}); assert.ok(date ? x.data.due >= today : !x.data.due); }
      if (/Bride|Mother/.test(relation)) for (const [k, re] of Object.entries(own)) if (own[name]) assert.equal(re.test(all), k === name, `${name} ${relation} ${k}`);
    }
  }
  const words = (side) => personalList({ relation: 'Mother', side, wedding: {}, ceremonies: [], today }).map((x) => x.data.title).join();
  assert.match(words('bride'), /my daughter/); assert.match(words('groom'), /my son/); assert.match(words('both'), /the couple/);
});

test('my list reads the right faith for every tradition', () => {
  const dir = new URL('../public/data/t/', import.meta.url), kind = (f) => (/^(hindu|jain)/i.test(f) ? 'priest what' : /^muslim/i.test(f) ? 'qazi' : /^christian/i.test(f) ? 'church' : /^sikh/i.test(f) ? 'gurdwara' : 'who leads');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const t = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), wedding = { traditionId: t.id }, ceremonies = of(buildPlan({ wedding, tradition: t, today }), 'ceremony');
    const all = personalList({ relation: 'Mother', side: 'bride', wedding, ceremonies, today }).map((x) => x.data.title).join();
    assert.deepEqual(['priest what', 'qazi', 'church', 'gurdwara', 'who leads'].filter((w) => all.includes(w)), [kind(t.faith)], t.id);
  }
});

test('suggested payments add up and are never in the past', () => {
  for (const kind of ['vendor', 'booking', 'outfit', 'item', 'jewel', 'expense']) for (const category of ['Venue', 'Photography', 'Mehendi', 'Other']) for (const cost of [1, 99, 21000, 333333]) for (const paid of [0, 50]) for (const eventDate of [far, today, '2026-12-01', '2027-01-05', null]) {
    const rows = paymentPlan({ kind, id: 'x', data: { category, cost }, eventDate, paid, today });
    assert.equal(rows.reduce((n, r) => n + r.amount, 0), Math.max(0, cost - paid));
    for (const r of rows) { assert.deepEqual(clean('payment', r).errors, {}); assert.ok(r.amount > 0 && (!r.date || r.date >= today)); }
  }
  assert.deepEqual(paymentPlan({ kind: 'vendor', data: { category: 'Catering', cost: 100000 }, eventDate: far, today }).map((r) => [r.label, r.amount, r.date]), [['Advance', 30000, today], ['Second payment', 40000, '2027-11-10'], ['Final payment', 30000, '2027-12-11']]);
  assert.deepEqual(paymentPlan({ kind: 'vendor', data: {}, today }), []);
});
