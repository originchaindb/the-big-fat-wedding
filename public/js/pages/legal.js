import { S, api, go, html, icon, showErrors, toast, ui } from '../core.js';

// This copy of the app is run by one family or one person. OPERATOR_NAME and OPERATOR_EMAIL in .env say who.
// These pages are a starting point and not legal advice. If you offer the app to the public, write your own.
export const operator = () => S.features.site?.name || '', mailbox = () => S.features.site?.email || '';
const who = () => operator() || 'the person who gave you this address', mail = () => mailbox() ? html`<a href="mailto:${mailbox()}">${mailbox()}</a>` : 'the person who gave you this address';
const part = (title, ...body) => html`<section><h2>${title}</h2>${body}</section>`;
const p = (text) => html`<p>${text}</p>`;
const points = (...xs) => html`<ul>${xs.map((x) => html`<li>${x}</li>`)}</ul>`;
const contact = () => html`<p><b>${operator() || 'The person who gave you this address'}</b>${mailbox() && html`<br>Email: ${mail()}`}</p>`;

const top = (title) => ui.head({ title, back: '/' });
const privacy = () => html`${top('Privacy')}<main class="narrow">
  <div class="panel"><h2>In short</h2>${points('We keep what you type, so your families can plan together.', 'We do not sell it, show ads or follow you around the internet.', 'You can download or delete your details at any time.')}</div>
  ${part('Who runs this app', p(html`This is a copy of The Big Fat Wedding, an open source app. This copy is run by ${who()}, who decides how your details are used and is responsible for them. The makers of the app do not run this copy and cannot see what is in it.`), contact())}
  ${part('What we keep', points(
    html`<b>You:</b> your name, and your email or phone number. Also how you are related to the couple, and your choices in Settings.`,
    html`<b>Your phones:</b> there is no password. Each phone or browser gets a secret key that opens your plan. We keep a scrambled form of it, a simple name such as “iPhone, Safari”, and when it was last used. We do not read your phone’s own identity number.`,
    html`<b>Your wedding plan:</b> names of the couple, date, place, tradition, ceremonies, tasks, food, clothes, shopping, jewellery, vendors, costs, payments you note down, cards, gifts, comments and notes. Your tradition can show your religion or community. You choose if you want to add it.`,
    html`<b>My list:</b> your private tasks. Nobody else in the wedding can see them.`,
    html`<b>Photos</b> you choose to add. Your phone makes them smaller first, and this also removes the place where the photo was taken.`,
    html`<b>Voice notes</b> you choose to record, up to 60 seconds each, on a task, a note or another item. Everyone in the plan who can see that item can play them. The words of your voice note are kept only if you save them as text.`,
    html`<b>Photos from guests:</b> if your family opens guest photos, anyone with that link can add photos without an account. We keep the photos, the name the guest types, and a secret key that knows the same guest again. The family looks at them first, unless the admin chose to show them at once. A guest can ask to have a photo removed.`,
    html`<b>At the venue:</b> which guests came, how many, when, and which of you checked them in. Also the gifts you write down.`,
    html`<b>Your guests:</b> names, phone numbers, emails, replies, number of people, food choices, and room and travel details that your family adds or the guest sends.`,
    html`<b>People you invite to plan:</b> their name, relation, and the email or phone number you add for them.`,
    html`<b>Safety:</b> our server holds your internet address (IP address) in its memory for up to one hour, to stop people from guessing codes. The app does not save it in our database.`))}
  ${part('What we do not take', p('The app does not read your contacts, location or messages. It sees only the photos you pick. It uses the microphone only while you record a voice note or speak to fill a box, and the camera only while you scan a code. It never listens or looks by itself. If your phone lets you choose one contact to fill a form, the app gets only that one. There are no advertising or analytics tools. It never moves money, so please do not write card numbers, PINs or bank passwords in your notes.'))}
  ${part('Why we use it', p('We use your details only to run the app: to show your plan, share it with the people you invite, collect guest replies, send the messages you ask for, remind you, and keep the app safe. We do this with your consent, which you give when you start. You can take it back by deleting your account.'))}
  ${part('Who can see it', points(
    'The admin and the planners see and change the shared plan. The admin decides who can see money.',
    'Helpers see the ceremonies, and the tasks that are theirs or that nobody has taken yet.',
    'People who only look see ceremonies, tasks, timings and food. They do not see guests, notes, jewellery or gifts. They see costs only if the admin allows it.',
    'Everyone in a plan can see the names of the others in it.',
    'A guest with a reply link sees their own name and reply, the names of the couple, and only the ceremonies they are invited to. Anyone who has that link can open it.',
    'If you report a comment, a photo, a voice note or a person, the person who runs this copy gets your reason and may look at what you reported. We do not tell the other person who reported it.',
    'The person who runs this copy can open its database. They should look at your plan only if you ask for help, or if the law or the safety of the app needs it.'))}
  ${part('Companies that may help', p('Which of these are used depends on what the person who runs this copy has turned on.'), points(
    html`<b>OriginChainDB:</b> keeps the database, in an account of the person who runs this copy.`,
    html`<b>The company that hosts this copy,</b> if it does not run on a computer at home.`,
    html`<b>An email service (Amazon SES or Mailjet),</b> if emails are turned on. It gets the address, the name and the words of an email.`,
    html`<b>The maker of your browser,</b> if you turn on reminders. A reminder does not show amounts, phone numbers or guest names.`,
    html`<b>The speech service of your phone or browser:</b> if you tap Speak, or let the app write down the words of a voice note, that service hears you and sends back the words, under its own rules. The app does not use it unless you tap.`,
    html`<b>Anthropic, for Ask AI,</b> if it is turned on: see the next part.`),
    p('When you send something by WhatsApp, your own WhatsApp app opens and its rules apply.'))}
  ${part('Ask AI, the AI helper', p('It works only if you agree the first time you use it. Your question, and the parts of the plan needed to answer it, are sent to Anthropic, a company in the United States that makes the AI. The AI sees only what you may see yourself. We hide phone numbers, emails and addresses before sending. We do not keep a list of your questions.'),
    p('If you tap Report under an answer, we keep that answer and your reason, so that the person who runs this copy can look at it. The admin can turn the helper off for the whole wedding in Settings. Guests never have it.'))}
  ${part('If you add other people', p('Please add guests and family only if they would be happy with it, and tell them you use this app. A guest can ask you, or us, to correct or delete their details. Every wedding email has a link to stop more emails from that wedding.'))}
  ${part('How long we keep it', points(
    'Your plan stays until you delete it, or its admin deletes it.',
    'If you delete one thing in a plan, its details, photos and voice notes are erased as soon as the Undo message has gone.',
    'Photos from guests stay until the family deletes them or the plan. The link for guests stops 30 days after the wedding.',
    'If you delete your account, we erase it at once, with every plan where you are the admin.',
    'A phone stays signed in until you sign it out. A browser forgets after 400 days without use.',
    'Invitation links stop after 14 days, and group links after 7 days. Codes stop after 10 minutes.',
    'If an email comes back, or someone asks for no more emails, we keep a scrambled form of that address so that we do not write again.',
    'Something you report stays with us until it is sorted out, or until you or the admin delete the account or the plan.',
    'If the person who runs this copy makes backups, a backup keeps what was in it.'))}
  ${part('How it is protected', p('Phone keys, codes and invitation links are stored in scrambled form. Guest reply links are not, because your family needs to see them again. Details travel over a secure connection when this address starts with https. No app is perfectly safe.'))}
  ${part('Your rights', p('You can see, correct, download and delete your details in the app. You can also ask us to do it, ask how we use your details, take back your consent, or name a person who can act for you if you die or cannot act yourself.'), p(html`To get a copy, open Settings and tap Download my details. To delete, see <a href="/delete-account">Delete your account</a>.`))}
  ${part('Children', p('You must be 18 or older to use the app. Families may add a child as a guest. Please add only what the wedding needs.'))}
  ${part('What is kept on your phone', p('One cookie, or a key inside the app, keeps this phone signed in. We also keep the last copy of your plan on the phone, so that you can read it without internet, and small choices such as the page you used last. Signing out removes the plan from the phone, and so does leaving the plan. Only check-ins, gifts and journeys that were not sent yet stay, until you open your plan there again or delete them.'))}
  ${part('Questions and complaints', p(html`Write to ${mail()}.`))}
  ${part('Changes', p('If this page changes in an important way, the person who runs this copy should tell you.'))}
</main>`;

const terms = () => html`${top('Terms of use')}<main class="narrow">
  ${part('About these terms', p(html`This copy of The Big Fat Wedding is run by ${who()}. When you start using it, you agree to these terms and to the <a href="/privacy">privacy page</a>.`))}
  ${part('Using the app', points('You must be 18 or older.', 'Give your own email or phone number, not someone else’s.', 'Anyone who can unlock your phone can open your plan. Please use a screen lock, and sign out a phone that you lose or sell.', 'Keep your recovery code and invitation links to yourself. We never ask for your code.', 'The app is free and open source.'))}
  ${part('Your plan is yours', p('What you type and the photos you add stay yours. You allow us to store them and show them to the people you invite, only so that the app can work.'), p('The admin controls the plan. They can choose what each person may do, remove people, hand the plan to someone else, or delete it for everyone. Planners can change and delete things in it.'))}
  ${part('Please do not', points('Add details or photos of people who do not want to be added.', 'Share harmful, hateful or illegal things.', 'Send cards or emails to people who do not know your family.', 'Use the app to ask for, give or record dowry. Dowry is against the law in India.', 'Try to open plans that are not yours, or try to break the app.'), p('If someone does these things, tap Report next to what they added, or on their page. The person who runs this copy gets your report. The admin can delete it or remove the person at once.'), p('We may close an account that does these things. When we can, we will tell you first.'))}
  ${part('Traditions and advice', p('We collected the traditions, food and shopping ideas with care, but every family is different. Please check with your elders and your priest or officiant. The pages about marriage papers are general help and not legal advice. Please check with your local office.'))}
  ${part('Ask AI', p('The AI helper reads your plan and answers from it. It can make mistakes, so please check important things, such as dates, times and money, in the plan itself. What it writes for you is a draft. Read it before you send it.'))}
  ${part('Vendors and money', p('We do not sell wedding services and we do not take or send payments. Vendors in your plan are people you added. Any deal is between you and them. Payments in the app are only notes that you write.'))}
  ${part('Reminders and messages', p('Reminders can come late or not at all, for example when a phone is off. Please do not depend on them alone for the wedding day.'))}
  ${part('If something goes wrong', p('This is free, open source software and comes without a guarantee. Please save a copy of important lists before the wedding. Nothing here takes away the rights the law gives you.'))}
  ${part('Ending', p(html`You can <a href="/delete-account">delete your account</a> at any time.`))}
  ${part('Contact', contact())}
</main>`;

const effects = () => html`${part('What is deleted', points('Your name, email, phone number and all your phones.', 'My list, your comments, and the photos and voice notes you added.', 'Every wedding plan where you are the admin, with its guests, replies, photos, voice notes, costs and gifts. It goes away for everyone in it.', 'You are taken out of plans where someone else is the admin.'))}
  ${part('What stays', points('Tasks, guests and other things you added to a plan with another admin. That family still needs them. Your name is not on them any more.', 'Backups, if the person who runs this copy makes them.'))}`;
function remove() {
  const mine = S.weddings.filter((w) => w.role === 'owner'), others = S.wid && S.role === 'owner' ? S.members.length - 1 : 0;
  return html`${ui.head({ title: 'Delete your account', sub: 'The Big Fat Wedding', back: S.user && S.wid ? '/settings' : '/' })}<main class="narrow">
    ${S.user ? html`${mine.length > 0 && html`<div class="notice bad"><b>${mine.length === 1 ? 'This plan' : 'These plans'} will be deleted for everyone</b>${points(...mine.map((w) => w.title))}</div>
        <div class="list">${ui.row({ title: 'Download my details first', sub: 'Keep a copy of everything', act: 'copyFirst', right: icon('download', 20) })}${others > 0 && ui.row({ title: 'Give the plan to someone else', sub: 'Make another person the admin, and the plan stays', href: '/family', right: icon('next', 20) })}</div>`}${effects()}
      <section class="panel"><h2 style="font-size:var(--f20)">Delete now</h2><form class="stack" data-submit="erase" novalidate><p>You are ${S.user.name}${(S.user.email || S.user.phone) && `, ${S.user.email || S.user.phone}`}.</p>
        <div class="field"><label for="del-word">Type the word DELETE</label><input id="del-word" name="confirm" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" aria-describedby="del-word-e"><span class="err" id="del-word-e"></span></div>
        <button class="btn danger" type="submit">Delete my account for ever</button></form></section>`
    : html`<p>This page is for people who use this copy of The Big Fat Wedding.</p>
      ${part('How to delete', html`<ol><li>Open The Big Fat Wedding on the phone you use it with.</li><li>Tap All, then Settings, then Delete my account.</li><li>Type the word DELETE and tap the button.</li></ol><p>It is deleted at once.</p>`)}
      <a class="btn ghost" href="/move">Open my plan on this phone first</a>${effects()}`}
    ${part('Only one plan?', p('To delete one wedding plan and keep your account, open the plan, then Settings, then Delete this wedding plan.'))}
    ${part('If you cannot open your plan', p(html`Write to ${mail()} from the email address in your account.`), p(html`<a href="/privacy">Read the privacy page</a>`))}
  </main>`;
}

const at = () => location.pathname.split('/').filter(Boolean).at(-1);
const pages = { privacy: ['Privacy', privacy], terms: ['Terms of use', terms], 'delete-account': ['Delete your account', remove] };
const pick = (params) => pages[params?.page] || pages[at()] || pages.privacy;

export default {
  title: (params) => pick(params)[0],
  render: (params) => pick(params)[1](),
  actions: {
    copyFirst: () => import('./settings.js').then((m) => m.downloadAll()),
    async erase(form) {
      const confirm = form.elements.confirm.value.trim();
      if (confirm.toUpperCase() !== 'DELETE') return showErrors(form, { confirm: 'Please type the word DELETE' });
      await api('DELETE', '/account', { confirm });
      go('/', { replace: true });
      toast('Your account is deleted. We wish you a happy wedding.');
    },
  },
};
