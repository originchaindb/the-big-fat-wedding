import { t } from '../i18n.js';
import { PAGES, S, canOpen, copy, html, icon, ui } from '../core.js';
import { mailbox } from './legal.js';

// [question, answer, where to go, button, other words people type]. need: only shown when that service is on.
const TOPICS = [
  [t('Starting'), 'home', [
    [t('How do I start?'), t('Tap Start our wedding plan and answer a few short questions. We make your list of ceremonies and tasks from your answers. You can change everything later.'), '/start', t('Start a plan'), 'begin new account sign up'],
    [t('Do I need a password?'), t('No. Your phone opens your plan by itself. If you get a new phone, you bring your plan over in a minute.'), '/move', t('Move to a new phone'), 'login log in forgot'],
    [t('Our date or place is not fixed yet'), t('That is fine. Skip the question. When you know, open Settings, then Wedding details, and we work out the dates for your tasks.'), '/settings', t('Open Settings'), 'date venue change'],
    [t('We follow two traditions'), t('Choose the first one, then tap Add the other family’s tradition. Both are joined in one plan. You can also add it later in Settings.'), '/settings', t('Open Settings'), 'inter caste interfaith two families'],
    [t('Can I use it on a computer?'), t('Yes. Open the same address in the browser of your computer, tap Open my plan on this phone, and use the code from your phone. Tick “Also keep this phone signed in” to use both.'), '/move', t('Get the code'), 'laptop desktop website'],
  ]],
  [t('Family'), 'family', [
    [t('How do I invite my family?'), t('Open People, then Family, and tap the plus. Type their name, choose what they can do, and send the link by WhatsApp. They tap it and they are in.'), '/family', t('Invite someone'), 'add people share link join'],
    [t('Who can see what?'), t('Planners see and change everything. Helpers see ceremonies and their own tasks. People who only look see ceremonies and tasks. The admin chooses who can see money.'), '/family', t('See your family'), 'admin editor viewer helper role money hide'],
    [t('Can others see My list?'), t('No. My list is only for you. Not even the admin can open it. If you want everyone to see something, tap Share with everyone.'), '/my', t('Open My list'), 'private personal secret'],
    [t('How do I give a task to someone?'), t('Open the task and choose who will do it. They see it in their own list.'), '/checklist', t('Open the wedding list'), 'assign who does'],
    [t('How do I make someone else the admin?'), t('Open Family, tap their name, then Make them the admin. You stay as a planner.'), '/family', t('Open Family'), 'hand over owner'],
  ]],
  [t('Guests and cards'), 'cards', [
    [t('How do guests reply?'), t('Each guest gets their own link. They tap it, say who is coming, and choose food. They do not need the app or an account.'), '/guests', t('Open Guests'), 'rsvp reply coming'],
    [t('Can I send all WhatsApp messages at once?'), t('WhatsApp does not allow an app to send for you. We open each guest one by one with the card ready. You tap send, then Next guest.'), '/cards', t('Open Wedding cards'), 'bulk many invitation'],
    [t('A guest asks to be taken out'), t('Open the guest and tap Delete. Their name, number and reply are erased at once.'), '/guests', t('Open Guests'), 'remove delete privacy'],
  ]],
  [t('Money'), 'payments', [
    [t('Does the app pay my vendors?'), t('No. You pay them as you always do. Here you only write down what was paid and what is due, so nobody pays twice or forgets.'), '/payments', t('Open Payments'), 'upi bank card transfer'],
    [t('How do I see what is due?'), t('Open Payments. The ones for this week are on top, and late ones are marked.'), '/payments', t('Open Payments'), 'advance balance'],
  ]],
  [t('Phones and safety'), 'devices', [
    [t('I have a new phone'), t('With the old phone in hand, open Move to a new phone and scan the code. Without it, use your email, your recovery code, or ask your family admin for a link.'), '/move', t('Move to a new phone'), 'change lost broken stolen transfer'],
    [t('I lost my phone'), t('Open your plan on another phone first. Then open My phones and sign out the lost one.'), '/devices', t('My phones'), 'stolen'],
    [t('Does it work without internet?'), t('You can read your plan as you last saw it. To add or change things you need internet.'), null, null, 'offline network'],
    [t('Reminders do not come'), t('Open Reminders and see what is turned on. Also check that your phone allows notifications from The Big Fat Wedding.'), '/notifications', t('Open Reminders'), 'notification bell alert'],
    [t('How do I save or delete my details?'), t('In Settings you can download everything we keep about you. You can delete your account there too. It is erased at once.'), '/settings', t('Open Settings'), 'export remove account privacy data'],
  ]],
  [t('Ask AI'), 'ask', [
    [t('What can I ask?'), t('Anything that is written in your plan: “What is due this week?”, “Who brings the flowers?”. It answers only from your plan and our wedding guide, and shows where it found the answer.'), '/ask', t('Ask something'), 'ai question robot'],
    [t('Can it be wrong?'), t('Yes, sometimes. Please tap the card under the answer to check. For muhurtha and customs, please ask your elders and your purohit or officiant.'), '/ask', t('Open Ask'), 'ai mistake'],
  ], () => S.features.ai],
];
let q = '';
const needPlan = (href) => !['/start', '/move'].includes(href);

export default {
  title: t('Help'),
  render() {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1), inside = !!(S.user && S.wid);
    const groups = TOPICS.filter((t_) => !t_[3] || t_[3]()).map(([name, pic, qs]) => [name, pic, qs.filter((x) => words.every((w) => `${name} ${x[0]} ${x[1]} ${x[4]}`.toLowerCase().includes(w)))]).filter((g) => g[2].length);
    const one = ([ask, answer, href, label]) => html`<details><summary style="color:var(--ink);line-height:1.3;padding-block:8px">${ask}</summary><div style="padding:0 0 18px"><p>${answer}</p>${href && (inside ? canOpen(PAGES.find((p) => p.path === href.split('?')[0]) || 'all') : !needPlan(href)) && html`<a class="btn ghost small" style="margin-top:12px" href="${href}">${label}</a>`}</div></details>`;
    return html`${ui.head({ title: t('Help'), sub: t('Short answers to common questions.'), back: inside ? '/more' : '/' })}<main>
      <div class="field"><label for="h-find">${t('What do you need help with?')}</label><div class="search">${icon('search', 22)}<input type="search" id="h-find" data-change="find" value="${q}" autocomplete="off"></div></div>
      <div class="cols"><div>${groups.map(([name, pic, qs]) => html`<section><div class="flex" style="margin-bottom:4px">${ui.picture(pic)}<h2>${name}</h2></div><div class="list">${qs.map(one)}</div></section>`)}
        ${!groups.length && ui.empty({ picture: 'help', title: t('No answer for that yet'), text: t('Try one simple word, like guest, phone or money. Or write to us.') })}</div>
      <div>${mailbox() && html`<section class="panel"><h2>${t('Write to us')}</h2><p>${t('Tell us what happened in your own words.')}</p><p style="overflow-wrap:anywhere"><b>${mailbox()}</b></p><div class="actions"><a class="btn small" href="mailto:${mailbox()}">${icon('mail', 20)}${t('Email us')}</a><button class="btn small ghost" type="button" data-act="copyMail">${t('Copy address')}</button></div><p class="small">${t('Please do not send your recovery code or bank details. We never ask for them.')}</p></section>`}
        <section><h2>${t('About The Big Fat Wedding')}</h2><div class="list">${ui.row({ title: t('Privacy'), sub: t('What we keep and who sees it'), href: '/privacy', right: icon('next', 20) })}${ui.row({ title: t('Terms of use'), href: '/terms', right: icon('next', 20) })}${ui.row({ title: t('Delete your account'), href: '/delete-account', right: icon('next', 20) })}</div><p class="small muted"><a href="https://github.com/originchaindb/the-big-fat-wedding" rel="noopener">Open source</a>. Runs on <a href="https://originchaindb.com" rel="noopener">OriginChainDB</a>.</p></section></div></div></main>`;
  },
  actions: { find(el) { q = el.value; }, copyMail: () => copy(mailbox()) },
};
