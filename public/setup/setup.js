// The setup page. Each step comes from the server; this file only shows it. See server/setup.js.
const main = document.getElementById('main'), SIGN_UP = 'https://app.originchaindb.com/signup?src=big-fat-wedding', TERMS = 'https://app.originchaindb.com/legal/msa', PRIVACY = 'https://originchaindb.com/privacy';
// The key is in the address, after the #. It stays there, so that the page can be loaded again.
const key = location.hash.slice(1);
let viaGoogle = false, oneClick = false, typed = { name: '', email: '' }, state = null;
const here = location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);   // the app runs on this computer

async function call(name, body) {
  let res;
  try { res = await fetch(`/setup/api/${name}`, { method: body ? 'POST' : 'GET', headers: { 'x-setup-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), cache: 'no-store' }); } catch { return { ...state, error: 'The app does not answer. Is it still running in the terminal?', lost: true }; }
  const got = await res.json().catch(() => ({}));
  return got.step || got.key === false ? got : { ...state, error: got.error || 'Something went wrong. Please try again.' };
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return n; };
const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const field = (id, label, props, hint) => { const i = el('input', { id, name: id, ...props }); if (hint) i.setAttribute('aria-describedby', `${id}-h`); return el('div', { className: 'field' }, el('label', { htmlFor: id }, label), i, hint && el('small', { id: `${id}-h` }, hint)); };
const button = (text, onclick, className = 'btn') => el('button', { type: onclick ? 'button' : 'submit', className, onclick }, text);
const form = (onsend, ...kids) => el('form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); onsend(Object.fromEntries(new FormData(e.target))); } }, ...kids);
const tick = (name, ...words) => el('label', { className: 'agree' }, el('input', { type: 'checkbox', name }), el('span', {}, ...words));
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

async function send(name, body) {
  if (main.ariaBusy === 'true') return;
  main.ariaBusy = 'true';
  for (const b of main.querySelectorAll('button')) { b.disabled = true; if (b.matches('.btn:not(.ghost)')) b.textContent = 'One moment…'; }
  const got = await call(name, body);
  main.ariaBusy = 'false';
  if (got.go) return location.assign(got.go);
  show(got);
}
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });   // back from Google with the back button

const VIEWS = {
  details() {
    if (oneClick && here) {
      const google = button('', () => send('google', { from: location.origin }), 'btn google');
      google.innerHTML = G; google.append('Continue with Google');
      return [el('h2', {}, 'Start with Google'), el('p', {}, 'One click makes your free database and opens your planner. It is free and needs no card.'), google,
        el('p', { className: 'fine' }, 'By continuing you accept the OriginChainDB ', link(TERMS, 'terms'), ' and ', link(PRIVACY, 'privacy policy'), '. Google shares your name and email address, for your OriginChainDB account and for this planner.'),
        el('details', { open: !!state.error && /your email/.test(state.error) }, el('summary', {}, 'Use my email instead'), details('Email me a code')), paste()];
    }
    if (oneClick) return [el('h2', {}, 'Get your free database'), el('p', {}, 'It is made for you by OriginChainDB. It is free and needs no card.'), details('Email me a code'), paste()];   // Google sends people back only to their own computer
    if (!viaGoogle) {
      const google = el('a', { className: 'btn google', href: SIGN_UP, target: '_blank', rel: 'noopener', onclick: () => { viaGoogle = true; setTimeout(() => show({ step: 'details' }), 300); } });
      google.innerHTML = G; google.append('Continue with Google');
      return [el('h2', {}, 'Get your free database'), el('p', {}, 'It is made for you by OriginChainDB. It is free and needs no card.'), google, el('p', { className: 'or' }, 'or fill in your details'), details('Email me a code'), paste()];
    }
    return [el('h2', {}, 'Finish with Google, then come back'),
      el('ol', {}, el('li', {}, 'In the new tab, choose Continue with Google and finish signing in to OriginChainDB.'), el('li', {}, 'Come back here and type the same Gmail address. We email you a code, so that only you can link your database.')),
      details('I have signed in, email me a code'), el('p', {}, link(SIGN_UP, 'Open OriginChainDB again')), button('Use my details instead', () => { viaGoogle = false; show({ step: 'details' }); }, 'plain')];
  },
  code: () => [el('h2', {}, 'Type the code from your email'), el('p', {}, 'OriginChainDB sent 6 numbers to ', el('b', {}, state.email), '. It can take a minute. Please look in spam too.'),
    form((v) => send('code', v), field('code', 'Code', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 9, className: 'code' }), button('Link my database')),
    button('Send a new code, or use another email', () => send('restart', {}), 'plain')],
  second: () => [el('h2', {}, 'One more code'), el('p', {}, 'Your OriginChainDB account is protected by an authenticator app. Type its code, or one of your recovery codes.'),
    form((v) => send('code', v), field('code', 'Code', { autocomplete: 'one-time-code', maxLength: 40, className: 'code' }), button('Continue')), button('Start again', () => send('restart', {}), 'plain')],
  signedIn: () => [el('h2', {}, 'Your database is not ready yet'), el('p', {}, 'You are signed in. We could not make the database just now.'), button('Try again', () => send('again', {})), button('Start again', () => send('restart', {}), 'plain')],
  held: () => [el('h2', {}, 'You already have a free database'), el('p', {}, 'OriginChainDB gives one free database to each person. Yours is called ', el('b', {}, state.name), '. This app can use it. It adds its own tables and does not touch the others.'),
    el('p', { className: 'warn' }, 'To link it, we must make a new key. Any other app that uses this database stops working until you give it the new key. If you made it just now, nothing else uses it yet.'),
    form((v) => send('renew', { sure: v.sure === 'on' }), tick('sure', 'Make a new key and use this database'), button('Link this database')),
    paste('I know its address and key'), button('Use another email', () => send('restart', {}), 'plain')],
  working: () => [el('div', { className: 'work' }, el('div', { className: 'spin' }), el('div', {}, el('h2', {}, 'Getting your planner ready'), el('p', { className: 'fine' }, 'This can take a minute, or a few when the database is new. Please keep the page open.')))],
  retry: () => [el('h2', {}, 'Not ready yet'), button('Try again', () => send('again', {})), button('Start again', () => send('restart', {}), 'plain')],
  done: () => [el('div', { className: 'work' }, el('div', { className: 'spin' }), el('div', {}, el('h2', {}, 'Your database is linked'), el('p', { className: 'fine' }, 'Opening your planner…')))],
};
const details = (words) => form((v) => { typed = { name: v.name, email: v.email }; send('start', { ...typed, terms: v.terms === 'on' }); },
  field('name', 'Your name', { autocomplete: 'name', maxLength: 80, value: typed.name }), field('email', 'Email', { type: 'email', inputMode: 'email', autocomplete: 'email', autocapitalize: 'none', maxLength: 200, value: typed.email }),
  tick('terms', 'I accept the OriginChainDB ', link(TERMS, 'terms'), ' and ', link(PRIVACY, 'privacy policy'), '.'), button(words),
  el('p', { className: 'fine' }, 'If you are new, this makes your OriginChainDB account. There is no password to remember: you sign in there with a code or with Google.'));
const paste = (words = 'I already have a database address and key') => el('details', {}, el('summary', {}, words), form((v) => send('paste', v),
  field('url', 'Address (OC_URL)', { type: 'url', autocomplete: 'off', spellcheck: false, placeholder: 'https://…/v1/tenants/…' }, 'From your database’s page on OriginChainDB, under Connect.'), field('token', 'Key (OC_TOKEN)', { type: 'password', autocomplete: 'off', spellcheck: false }), button('Link it', null, 'btn ghost')));

function show(next) {
  const moved = next.step !== state?.step;
  state = next;
  if ('oneClick' in next) oneClick = next.oneClick;
  if (next.key === false) return main.replaceChildren(el('div', { className: 'setup' }, el('h2', {}, 'Open the setup link'), el('p', {}, 'Look in the terminal where you started the app. It shows a link that ends with a long key. Open that link here.'), el('p', { className: 'fine' }, 'This makes sure that only you can choose the database.')));
  const kept = !moved && Object.fromEntries([...main.querySelectorAll('input')].map((i) => [i.id || i.name, i.type === 'checkbox' ? i.checked : i.value]));
  const open = !moved && [...main.querySelectorAll('details')].map((d) => d.open);
  const box = el('div', { className: 'setup' }, next.error && el('p', { className: 'bad', role: 'alert' }, next.error), ...(VIEWS[next.step] || VIEWS.details)());
  for (const i of kept ? box.querySelectorAll('input') : []) { const v = kept[i.id || i.name]; if (v !== undefined) if (i.type === 'checkbox') i.checked = v; else i.value = v; }
  for (const [i, d] of open ? box.querySelectorAll('details').entries() : []) d.open ||= open[i];
  main.replaceChildren(box);
  if (moved) box.querySelector('input.code')?.focus();
  if (next.error) box.querySelector('.bad').scrollIntoView({ block: 'nearest' });
  if (next.step === 'working') setTimeout(look, 1200);
  if (next.step === 'done') opened();
}
async function look() { const got = await call('state'); if (got.lost) return opened(); if (got.step !== 'working' || got.error) show(got); else setTimeout(look, 1200); }
// The same server stops the setup page and starts the app, which takes a moment.
async function opened(n = 0) {
  try { const r = await fetch('/healthz', { cache: 'no-store' }), v = await r.json(); if (v.ok && !v.setup) return location.replace(state.me ? await join(state.me) : '/'); } catch { /* between the two */ }
  if (n < 60) return setTimeout(() => opened(n + 1), 700);
  show({ step: 'done', error: 'The app did not open. Please look in the terminal, and start it again if it has stopped.' });
}
// Google told us the name and the email, so the planner need not ask. If this does not work, it asks.
async function join({ name, email }) {
  const device = await import('/js/pages/auth.js').then((m) => m.thisDevice(), () => undefined);
  const res = await fetch('/api/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, contact: email, device }) }).catch(() => null);
  return res?.ok ? '/start' : '/';
}
setTimeout(() => state || main.replaceChildren(el('div', { className: 'setup' }, el('p', { className: 'fine' }, 'One moment…'))), 400);   // OriginChainDB can be slow to answer
call('state').then(show);
