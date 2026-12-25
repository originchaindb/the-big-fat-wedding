// Every piece of the design system on one page. Opens at /dev/ui on a local server only (see app.js).
import { avatar, celebrate, confirmSheet, form, html, icon, openAdd, refresh, ring, sheet, silk, spot, swatch, toast, ui } from '../core.js';
import { SPOTS } from '../art.js';
import { KINDS } from '../schema.js';

const box = (title, body) => html`<section><h2>${title}</h2>${body}</section>`, people = ['Meera', 'Arjun', 'Savitha', 'Ramesh', 'Divya', 'Kiran', 'Nani', 'Joseph'];
const CLOTH = [['Wedding saree', 'red'], ['Mehendi lehenga', 'green'], ['Reception gown', 'ivory'], ['Sherwani', 'cream'], ['Kurta', 'navy'], ['Panche set', 'white'], ['Suit', 'black'], ['Sharara', 'lavender']];
let tab = 'bride', on = false;

export default {
  title: 'Design',
  render: () => html`${ui.head({ title: 'Design pieces', sub: 'Everything the pages are built from', action: { icon: 'plus', label: 'Add', act: 'app-add' } })}<main>
    ${ui.hint('dev', 'This is a one-line tip. It goes away for good when closed.')}
    ${box('Hero', html`<div class="hero card-hero">${silk()}<div class="hero-text"><h2 style="font-size:var(--f28)">53 days to go</h2><p>Sunday 14 February, Mysuru</p></div></div>`)}
    ${box('Buttons', html`<div class="actions"><button class="btn" data-act="party">${icon('check', 20)}Mark done</button><button class="btn ghost" data-act="toast">Message with Undo</button></div><div class="chips"><button class="btn small ghost">Ghost</button><button class="btn small danger">Delete</button><button class="btn small" disabled>Not now</button><button class="btn small link">Link</button></div>`)}
    ${box('Tabs and choices', html`${ui.tabs([['bride', 'Bride'], ['groom', 'Groom'], ['family', 'Family']], tab, 'tab')}<div class="chips" style="margin-top:12px">${[['Coming', 'leaf'], ['Waiting', 'sand'], ['Not yet', ''], ['Today', 'accent'], ['Closed', 'grey']].map(([t, c]) => ui.chip(t, c))}</div>`)}
    ${box('Rows', html`<ul class="list"><li>${ui.row({ title: 'Buy havan wood and rice', sub: 'For the purohit', right: ui.chip('Today', 'accent'), tick: on, act: 'tick', id: 'x' })}</li><li>${ui.row({ title: 'Lakshmi aunty', sub: 'WhatsApp, 12 Dec', lead: avatar('Lakshmi', 42), right: ui.chip('Coming', 'leaf'), href: '/dev/ui' })}</li><li>${ui.row({ title: 'Stage flowers', sub: 'Finished by Divya', lead: spot('flowers') })}</li></ul>`)}
    ${box('Numbers', html`<div class="grid2"><div class="stat"><b data-count="184">184</b>of 320 guests coming</div><div class="stat"><b>₹18.4 L</b>used so far</div></div><div class="flex">${ring(62, 88)}${ring(100, 64)}${ring(8, 48)}</div><div class="avatars">${people.map((p) => avatar(p, 42))}</div>${ui.bar(64)}`)}
    ${box('Panels', html`<div class="panel">A quiet panel.</div><p class="notice">A quiet message.</p><p class="notice bad">Something needs care.</p>`)}
    ${box('Themes', ui.looks())}
    ${box('Silk and swatches', html`<div class="grid2 auto">${CLOTH.map(([name, colour]) => html`<div class="card">${swatch(colour)}<span><b>${name}</b><span class="sub">${colour}</span></span></div>`)}</div>`)}
    ${box('Icons', html`<div class="places">${SPOTS.map((s) => ui.place({ act: 'none', name: s, picture: s }))}</div>`)}
    ${box('Sheets and forms', html`<div class="chips"><button class="btn small ghost" data-act="add">Add</button><button class="btn small ghost" data-act="sheet">Plain sheet</button><button class="btn small ghost" data-act="ask">Question</button>${Object.keys(KINDS).map((k) => html`<button class="btn small ghost" data-act="form" data-id="${k}">${KINDS[k].one}</button>`)}</div>`)}
    ${box('Waiting, empty and failed', html`${ui.loading()}${ui.empty({ title: 'No photos yet', text: 'Finished work shows here with its photos.', picture: 'photos', action: { label: 'Add a photo', act: 'none' } })}${ui.error({ act: 'none' })}`)}</main>`,
  actions: {
    none() {}, party(el) { celebrate(el); }, toast() { toast('Flowers ordered', { undo() {} }); }, tab(el) { tab = el.dataset.id; refresh(); }, tick() { on = !on; refresh(); },
    add() { openAdd('guest'); }, form(el) { form(el.dataset.id); }, sheet() { sheet({ title: 'A plain sheet', body: html`<p>Pull the top down, tap outside, or use the cross to close it.</p>` }); }, ask() { confirmSheet({ title: 'Delete this card?', body: 'You cannot undo this.', yes: 'Delete' }); },
  },
};
