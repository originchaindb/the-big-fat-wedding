import { t, tn } from '../i18n.js';
import { S, avatar, canMoney, canOpen, celebrate, fmt, form, get, html, icon, list, photoStrip, photosOf, refresh, ring, save, spot, toast, ui, whatsapp, copy } from '../core.js';
import { howName, waiting as unsent } from './shagun.js';
import { andText, bigPicture, ceremonyOf, facts, gone, lead, line, notesPanel, plain, saw, strip, tabs } from './shop.js';

let show = 'waiting', find = '';
const couple = () => andText([S.wedding?.bride, S.wedding?.groom]);
const cash = (g) => canMoney() && g.data.amount > 0 ? fmt.inr(g.data.amount) : '';
const what = (g) => plain(g.data.what) || (['cash', 'UPI', 'cheque'].includes(g.data.how) ? t('Shagun, {how}', { how: howName(g.data.how).toLowerCase().replace('upi', 'UPI') }) : g.data.amount > 0 ? t('Cash gift') : g.data.how === 'gold or silver' ? t('Gold or silver') : t('Gift not written down'));
const gifts = () => list('gift').reverse();
// The guest this gift is linked to, or the one with the same name, for their phone number.
const guestOf = (g) => { const own = get(g.data.guest); if (own?.kind === 'guest') return own; const n = plain(g.data.from).toLowerCase(); return list('guest').find((x) => plain(x.data.name).toLowerCase() === n); };
const thanks = (g) => { const said = plain(g.data.what).replace(/^(an?|the) /i, ''), w = /^.[A-Z]/.test(said) ? said : said.charAt(0).toLowerCase() + said.slice(1); return [t('Dear {name},', { name: plain(g.data.from) }), w ? t('Thank you so much for the {gift} and for your blessings. It meant a lot to us.', { gift: w }) : t('Thank you so much for your generous gift and for your blessings. It meant a lot to us.'), `${t('With love,')}\n${couple()}`].join('\n\n'); };

const row = (g) => html`<li class="flex"><button class="tick-btn" style="margin-left:-11px" type="button" data-act="thank" data-id="${g.id}" aria-pressed="${!!g.data.thanked}" aria-label="${t('Thanked {name}', { name: g.data.from })}"><span class="tick ${g.data.thanked ? 'on' : ''}">${icon('check', 16)}</span></button>${ui.row({ title: g.data.from, sub: line(what(g), ceremonyOf(g)?.data.localName || ceremonyOf(g)?.data.name), lead: lead(g, avatar(g.data.from, 44)), right: cash(g) || icon('next', 20), href: `/gifts/${g.id}` })}</li>`;

function all() {
  const every = gifts(), waiting = every.filter((g) => !g.data.thanked), done = every.length - waiting.length, q = find.trim().toLowerCase(), total = canMoney() ? every.reduce((t_, g) => t_ + (g.data.amount || 0), 0) : 0;
  const head = html`${ui.head({ title: t('Gifts'), sub: every.length ? waiting.length ? tn('{n} person to thank', '{n} people to thank', waiting.length) : t('Everyone is thanked') : t('Who gave what, and who to thank'), ...(every.length ? { action: { label: t('Add a gift'), act: 'add' } } : {}) })}${strip('gifts')}`, desk = canOpen('gifts') && html`<a class="pick" href="/shagun">${spot('gifts')}<span class="grow"><b>${t('Gift register')}</b>${unsent().length ? tn('{n} gift on this phone, not sent yet', '{n} gifts on this phone, not sent yet', unsent().length) : t('Fast entry at the venue, and the totals')}</span>${icon('next', 20)}</a>`;
  if (!every.length) return html`${head}<main>${ui.empty({ picture: 'gifts', title: t('No gifts yet'), text: t('Write down who gave what. Later you can thank each person with one tap.'), action: { label: t('Add a gift'), act: 'add' } })}${desk}</main>`;
  const seen = every.filter((g) => (show === 'all' || !!g.data.thanked === (show === 'thanked')) && (!q || `${g.data.from} ${g.data.what || ''}`.toLowerCase().includes(q)));
  const wide = innerWidth >= 1120;
  return html`${head}<main><div class="cols"><div>${!wide && desk}
      ${tabs([['waiting', t('To thank {n}', { n: waiting.length })], ['thanked', t('Thanked {n}', { n: done })], ['all', t('All')]], show, 'show')}
      ${(every.length > 8 || q) && html`<div class="search">${icon('search', 22)}<input type="search" id="gift-find" data-change="find" placeholder="${t('Find a name or a gift')}" aria-label="${t('Find a name or a gift')}" value="${find}"></div>`}
      ${seen.length ? html`${show !== 'thanked' && ui.hint('gifts', t('Tap a name to write a thank-you. Tap the circle when it is done.'))}<ul class="list">${seen.map(row)}</ul>` : q ? ui.empty({ picture: 'explore', title: t('Nothing matches that'), text: t('Try fewer letters, or look under All.') }) : show === 'waiting' ? ui.empty({ picture: 'gifts', title: t('Everyone is thanked'), text: t('New gifts will show here.') }) : ui.empty({ picture: 'send', title: t('No thank-yous yet'), text: t('They move here when you tap the circle.') })}
    </div><div>
      <section class="panel"><div class="flex">${ring((done / every.length) * 100, 84)}<div class="grow"><b class="big">${tn('{n} gift', '{n} gifts', every.length)}</b>${total > 0 && html`<span class="sub">${t('{amount} in cash', { amount: fmt.inr(total) })}</span>`}<span class="sub">${t('{done} of {total} thanked', { done, total: every.length })}</span></div></div></section>
      ${waiting.length > 0 && html`<a class="btn" href="/gifts/${waiting.at(-1).id}">${icon('heart', 20)}${t('Write the next thank-you')}</a>`}
      ${wide && desk}
    </div></div></main>`;
}

function one(id) {
  const g = get(id);
  if (g?.kind !== 'gift') return gone(id, t('Gifts'), '/gifts');
  saw(id);
  const d = g.data, c = ceremonyOf(g), guest = guestOf(g), next = gifts().filter((x) => !x.data.thanked && x.id !== id).at(-1), phone = plain(guest?.data.phone);
  return html`${ui.head({ title: d.from, sub: what(g), back: '/gifts', action: { icon: 'edit', label: t('Change details'), act: 'edit', id } })}<main><div class="cols"><div>
    <section class="panel"><h2>${d.thanked ? t('You have thanked them') : t('Say thank you')}</h2>
      ${!d.thanked && html`<div class="field"><label for="thanks-words">${t('Your thank-you message')}</label><textarea id="thanks-words" rows="7">${thanks(g)}</textarea>${!phone && html`<span class="hint">${t('WhatsApp will ask you whom to send it to.')}</span>`}</div>
        <div class="actions"><button class="btn small" type="button" data-act="send" data-id="${id}">${icon('chat', 20)}WhatsApp</button><button class="btn small ghost" type="button" data-act="copy">${icon('copy', 20)}${t('Copy')}</button></div>`}
      <div class="actions"><button class="btn small ghost" type="button" data-act="thank" data-id="${id}">${d.thanked ? t('Not thanked yet') : html`${icon('check', 20)}${t('Mark as thanked')}`}</button></div></section>
    ${d.thanked && next && html`<a class="btn" href="/gifts/${next.id}">${t('Next: {name}', { name: next.data.from })}</a>`}
  </div><div>
    ${photosOf(id).length > 0 && bigPicture(g)}
    ${S.photos && html`<section><h2>${t('Photo of the gift')}</h2>${photoStrip(id, { add: true })}</section>`}
    <section><h2>${t('Details')}</h2>${facts([[t('Gift'), what(g)], [t('Given as'), d.how && howName(d.how)], [t('Amount'), cash(g)], [t('Received by'), plain(d.receivedBy)], [t('Given at'), c && line(c.data.localName || c.data.name, fmt.date(c.data.date))], [t('Side'), { bride: t('Bride\'s side'), groom: t('Groom\'s side') }[d.side] || t('Both families')], [t('Guest'), guest && html`<a style="display:inline-flex;align-items:center;min-height:48px" href="/guest/${guest.id}">${guest.data.name}</a>`]])}</section>
    ${notesPanel(g)}
  </div></div></main>`;
}

const words = () => document.getElementById('thanks-words')?.value || '';
export default {
  title: (p) => (p?.id && get(p.id)?.data.from) || t('Gifts'),
  render: ({ id }) => id ? one(id) : all(),
  actions: {
    add() { form('gift', { title: t('Add a gift') }); },
    edit(el) { const item = get(el.dataset.id); if (item) form('gift', { item }); },
    show(el) { show = el.dataset.id; refresh(); },
    find(el) { find = el.value; },
    copy: () => copy(words()),
    send(el) { const g = get(el.dataset.id); whatsapp(plain(guestOf(g)?.data.phone), words()); toast(t('When it is sent, mark {name} as thanked.', { name: plain(g.data.from) })); },
    async thank(el) {
      const g = get(el.dataset.id), was = !!g.data.thanked;
      if (!was) celebrate(el.querySelector('.tick') || el);
      if (await save(g.id, { thanked: !was })) toast(was ? t('{name} is back in To thank', { name: g.data.from }) : t('{name} is thanked', { name: g.data.from }), { undo: () => save(g.id, { thanked: was }) });
    },
  },
};
