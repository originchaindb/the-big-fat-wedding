# Help to make it better

Corrections to a tradition or a translation are as welcome as code.

- **A tradition:** one file each in `public/data/t`, and a short entry with the same `id` in `public/data/index.json`. Say in the pull request how you know, for example "my family does it this way" or a link.
- **A language:** `public/lang`. The English words are the key. Keep the words in `{braces}` as they are. `node test/i18n.test.js --missing hi` lists what Hindi still needs. When a native speaker has read all of a language, add its code to `OPEN` in `public/js/i18n.js`, and everyone can choose it.
- **Code:** plain JavaScript, no build step and as few packages as possible. For pages, read [docs/design.md](docs/design.md) first. Open `/dev/ui` on your own computer to see every piece.

Before you send a pull request:

```sh
npm test

# in a real browser; the first line only once
npm install --no-save playwright && npx playwright install chromium
node test/e2e.mjs                  # everything
node test/e2e.mjs guests money     # only some parts
```

The tests use a small stand-in for the database and pretend services, so they need no account. After a change in `server/db.js`, also run `npm run check-database`. It tries a real, linked database in two throwaway tables and removes them.

Please never put real names, phone numbers, photos or keys in an issue, a test or a picture. By sending a change you agree that it is published under the MIT licence.
