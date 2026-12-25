# How to build a page in the Silk look (read before you start)

White surfaces, thin lines, plenty of room, one picture: silk. **No drawings of people, clothes, flowers, buildings or things.** See every piece at `/dev/ui` (local server only).

**A page** is `public/js/pages/<first path segment>.js` and exports `{ title, render(params) → html, actions, after?(root, params) }`. Addresses are in `app.js` and `PAGES` in `core.js`. Never write a hex colour, `<style>`, inline handler, emoji, or your own `<svg>` picture.

**Shape.** `html\`${ui.head({title, sub, back, action:{label, act, icon?, any?}})}<main>…</main>\``.
- No `back` = a main page: large title, with search, Ask and bell at its right by themselves; the action shows under it with its words.
- `back: '/vendors'` = a detail page: thin bar with arrow, centred title, action at the right. It returns to where the person was.
- The tabs of Plan and People (`hub`) are put in by the app. The + adds things everywhere.
- Wide screens: `<div class="cols"><div>…</div><div>…</div></div>`; `.narrow` limits text pages.

**Silk** (from `core.js`, already safe html)
| Call | Gives |
|---|---|
| `silk()` | the wedding's silk with its zari border, for a hero. `silk(colour)`: another one. `colour`: a word (`'maroon'`), a hex, a list of colours, or a tradition. `silk(colour, {zari: false})` without the border |
| `swatch(colour)` | a square of cloth in that colour, for a dress or thing without a photo. `swatch(outfit)` reads the colour (or the name) of an item |
| `spot(name)`, `ui.picture(name)` | one thin line icon on a quiet square. Names: any icon, or a page's name |
| `icon(name, size)` | one thin line icon alone |
| `avatar(memberOrIdOrName, size)` | initials in a quiet circle |

Hero: `<header class="hero">${silk()}<div class="hero-text"><h1 tabindex="-1">Meera<br>and Arjun</h1><p>…</p></div></header>`; inside main use `<div class="hero card-hero">`. With a photo of the couple: `<header class="hero photo">${photoImg(pid,{thumb:false})}${silk(null,{only:'zari'})}<div class="hero-text">…`. Text on silk is white by itself. Names on silk: `<h1 style="${nameSize(bride, groom)}">` makes long names smaller, so they are never cut.
A thing without a photo: `photosOf(id)[0] ? photoImg(…) : swatch(item)`. Nothing else.
Old names still work and never draw a cartoon: `scene()` is silk, `outfitArt()` is a swatch, `spot()` and `marigold()` are line icons, `celebrate(el)` only draws the tick.

**Themes.** `peacock` (default), `rose`, `midnight` (also the dark mode of all), or the tradition's or couple's own colours. `ui.looks()` gives the finished chooser (saves for the whole wedding when the person may, works before signing in too); put it in a form or settings page and do nothing else. `ui.modes()` gives "Same as my phone, Light, Dark" for this phone.

**Colours by name only**, so every theme and dark mode works: `--ground` page, `--card` surface, `--soft` quiet fill, `--ink` text, `--grey` second text, `--line` thin line, `--accent` + `--on-accent` main button, `--link` links and group headings (zari gold or accent), `--ok` + `--ok-text` good, `--due` + `--due-text` waiting, `--bad` + `--bad-soft`. (Old names `--petal --sand --mint --lilac --sun --leaf --night --coral` point to these.)
**Sizes** `--f13` (bar only) `--f14 --f16 --f20 --f28 --f36 --f44`, corners `--r1` field, `--r2` card, `--r3` sheet, `--rb` button, gaps in steps of 4px. Headings use `--disp` by themselves (h1, h2, `.num`, `.stat b`, `.nums b`): never set `font-weight` over 600.

| Need | Use |
|---|---|
| Section | `<section><div class="h2row"><h2>For you to do</h2><a href="/my">See all</a></div>…</section>` |
| List | `<ul class="list"><li>${ui.row({title, sub, right, lead, href or act+id, tick})}</li></ul>`: plain rows with thin lines. `lead`: `avatar(m,42)` or `spot('food')`. A second button: `li.flex` with the row and an `.icon-btn` |
| State word | `ui.chip(text, tone)`: `leaf` good, `sand` waiting or due, `accent`, `grey`, none |
| Section tabs, filters | `ui.tabs([[key,name]], current, act)`: a segmented bar up to 4, a row of chips over 4. `ui.faces(members, current, act)`. A second filter under a bar: `ui.tabs(items, current, act, {chips: true})`. Which ceremony: `ui.which('Which ceremony?', items, current, act)`, chips up to 5, then a labelled list; the action reads `chosenIn(el)` |
| Numbers | `<div class="count"><div><b>53</b>days to go</div>…</div>` line of 3 under a hero; `.nums` boxed row of 2 to 4; `.stat > b`; `data-count="184"` counts up; `ring(pct, size, text?)`, `ui.bar(pct, 'leaf sun tall')`, `.split` |
| Dates in a row | `<div class="evs"><a class="ev" href><b>12</b><i>Feb</i><strong>Mehendi</strong><span>4:00 pm</span></a></div>` |
| Boxes | `.panel` (+ `sand mint plain night`), `.notice(.bad)`, `.card`, `.card.up` (picture on top), `.pick`, `.grid2(.auto)` |
| Buttons | one `.btn` per screen; others `.ghost .soft .danger .link`, `.small`, `.wide`; `<div class="foot-bar"><button class="btn">…</button></div>` as the last thing in main stays above the bar. `.icon-btn` always with `aria-label` |
| States | `ui.loading()` (skeleton), `ui.empty({picture, title, text, action})`, `ui.error()`, `ui.hint(key, 'one line')` |
| Sheets | `sheet({title, body, foot, onReady(root, close), guard, page})`, `page: true` fills the screen with Cancel and a fixed foot; `confirmSheet`, `toast(text, {undo})`. Prefer Undo to a question |

**Forms: do not build your own.** `form(kind, {item, preset, fields, title, onSaved(item), again})` opens a full page with groups, every kind of field, errors under the field, a kept draft, delete, photos and "Save and add another" (`again: true`; on by itself when there is no `onSaved`). Fewer than 5 `fields` open as a sheet.
- Details page: `ui.details(item)` shows every filled field in the same groups; `ui.details(item, {skip: ['name']})`.
- Part of a form in your own sheet: `fields.html(kind, keys, values)`, `fields.wire(root)`, `fields.read(root, kind, keys)`, `fields.check(kind, data)`, `showErrors(form, errors)`.
- A field that is not in `schema.js`: `ui.field({type, name, label, value, options, hint, optional})`; type: `text long phone email money number count date time choice pick many yes`. Then `fields.wire(root)`; `fields.value(root, name)` reads it clean (`money` and `number` without commas, `many` as a list, `yes` as true or false).
- By hand, if you must: `<div class="field"><label for="x">Name <small>optional</small></label><input id="x" name="x"><span class="hint">…</span><span class="err"></span></div>`. The label is always above the box.
- `openAdd(tab?, preset?)`: no tab shows the list of things to add; `guest task todo outfit item vendor payment note` opens that form.

**Actions.** `data-act="name" data-id="…"`, `data-change`, `data-submit` run `actions.name(el, event)`; the page draws again by itself (`refresh()` if only your own state changed). Work everywhere: `data-act="app-add" data-id="guest"`, `app-call` and `app-whatsapp` (data-id = number, data-text), `app-photo-add` (data-id = item), `app-back`, `app-retry`.
**People:** `memberName(id)`, `me()`, `await assignPicker(task)`. **Photos:** `photoStrip(itemId, {add:true})`, `photosOf(id)`, `photoImg(pid, {thumb:false})`, `photoUrl`, `await addPhoto(itemId, files?)`. **Contact:** `call(phone)`, `whatsapp(phone, text)`, `telHref`, `whatsappHref`, `await copy(text)`, `await shareImage(blob, text)`. **Money:** `money()`, `paidFor(item)` → `{cost, paid, due, next, list}`, only when `canMoney()`.
**Finishing:** `celebrate(el)`, `save(id, {done:true})`, a toast with Undo.
**Who may do what:** `canEdit()`, `canMoney()`, `canWrite(kind)`, `canOpen('edit')`. Hide a choice whose service is off: `S.features.ai`, `.mail`, `.push`; `S.photos === null` means no photos. **Words:** `officiant()` gives Purohit, Qazi, Granthi or Priest. `hrefOf(item)` gives an item's address.

**Rules.** Nothing below 14px except the bar, targets 48px, one main button on a screen, text contrast AA. No bounce, no confetti, 150 to 250 ms. Check 390x844, 1280x800, all three themes, and `html{font-size:200%}`.
