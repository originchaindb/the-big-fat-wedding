# The Big Fat Wedding

An Indian wedding planner for both families: ceremonies, tasks, guests, food, clothes, vendors and money in one shared plan. Free, open source, and yours to run.

Your plan is kept in your own free [OriginChainDB](https://originchaindb.com) database. The app makes it and links it for you the first time you start.

<p>
  <img src="public/img/site/home.webp" width="24%" alt="The home page with the days left, what to do next and the next ceremony">
  <img src="public/img/site/tasks.webp" width="24%" alt="The shared list of tasks">
  <img src="public/img/site/guests.webp" width="24%" alt="Guests and their replies">
  <img src="public/img/site/budget.webp" width="24%" alt="The budget with what is paid and what is due">
</p>

## Start

You need [Node.js 24](https://nodejs.org) or newer.

```sh
git clone https://github.com/originchaindb/the-big-fat-wedding.git   # or your own fork
cd the-big-fat-wedding
npm install
npm start
```

A setup page opens in your browser. If it does not, open the link that is shown in the terminal.

<img src="docs/setup.png" width="300" align="right" alt="The setup page, with Continue with Google">

Choose **Continue with Google** and pick your account. That is all: your free database is made, and the planner opens with you signed in.

No Google account, or not on your own computer? Choose **Use my email instead**. OriginChainDB emails you 6 numbers, and you type them on the same page. When the app does not run on the computer you are looking at, the page shows only this way, because Google can send you back only to an app on your own computer.

Do you have a free database already? The app asks before it uses it. It must then make a new key, and other apps that use that database need the new key too. If you know the address and the key, you can type them instead, and nothing changes for the other apps.

No computer at hand? Open your fork in **GitHub Codespaces** (Code, Codespaces, Create). It installs and starts by itself, and shows the same link in its terminal. There you use your email.

<br clear="right">

## What it does

- **Plans that fit the family.** 144 wedding traditions from across India, each with its ceremonies, food, clothes and questions for the elders. Two traditions can be joined for one wedding.
- **Everyone helps.** Invite by link, WhatsApp or email. The admin chooses who plans, who helps, who only looks, and who sees money.
- **Guests.** Invitation cards, replies, food choices, travel, rooms, seating and check-in at the door.
- **Money.** Budget, quotes, payments that are due, gifts and shagun. The app only keeps notes. It never moves money.
- **The day itself.** A running order, music and performances, and photos from guests.
- **No passwords.** A phone stays signed in, and a code moves the plan to a new phone.

The traditions were collected with care, but families differ, so please ask your elders. Corrections are very welcome.

The app is in English. Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Tamil and Telugu are translated but still hidden, because no native speaker has read them yet. Add `?languages=all` to the address to see them, and [help us finish one](CONTRIBUTING.md).

## How the link works

| | |
|---|---|
| With Google | You sign in at Google. OriginChainDB sends your browser back to the app with a code that is good once, and the app swaps it for the key. The app sees your name and email, never your password. |
| With a code by email | The sign-in is used once to make the database, then ended. |
| The key | Kept in `data/connection.json` on your computer. Only your user can read it, and git ignores it. |
| The setup page | Works only with the link from your terminal, and only until the app is linked. |
| Link again | Stop the app, then `npm run link` |
| On a hosting service | Set `OC_URL` and `OC_TOKEN` to the two values in `data/connection.json`. They are used instead of the file. |

**Never put the key in your repository.** Anyone who has it can read and change your plan.

The free database holds 2 GB, sleeps when nobody uses it and wakes up by itself, so the first page can take some seconds. OriginChainDB deletes a free database that nobody has used for 90 days, and emails you 14 days before. There is one free database for each account. See [the current plans](https://originchaindb.com/pricing).

## Share it with the family

On your own computer, the app is only for that computer. To open it on phones, put it on a server with an `https://` address. With [Docker](https://docs.docker.com/get-docker/) and a domain that points to your server:

```sh
cp .env.example .env     # set APP_URL=https://plan.example.com and TRUST_PROXY=1
DOMAIN=plan.example.com docker compose --profile web up -d
docker compose logs app  # shows the setup link
```

To link that copy again: `docker compose run --rm app rm /data/connection.json`, then `docker compose restart app` and look in the logs.

Any service that runs Node.js 24 or a Dockerfile works too. Set `APP_URL`, `TRUST_PROXY`, `HOST=0.0.0.0`, `OC_URL` and `OC_TOKEN` there.

Good to know before you share the address:

- Anyone who can open it can start a plan of their own in your database. They cannot see yours.
- You run this copy, so you look after the data of the people in it. Set `OPERATOR_NAME` and `OPERATOR_EMAIL`, and read the privacy page and terms in `public/js/pages/legal.js`. They are a starting point, not legal advice.

## Extras

All of these are off until you set them in `.env`. The app works without them. [.env.example](.env.example) explains each one.

- **Emails** for invitations and codes, through Amazon SES or Mailjet, from your own domain.
- **Reminders on phones.** `npm run reminder-keys` makes the two keys.
- **Ask AI**, which answers questions from your plan. It uses Claude and needs your own Anthropic API key. It costs money, and `AI_DAILY_LIMIT_INR` is the most it may spend in a day.

## Keep a copy

```sh
npm run --silent backup > backup.ndjson                      # everything, also the photos
RESTORE_FILE=backup.ndjson npm run backup                    # puts it back
```

The free database has no backups of its own. Please make a copy now and then, and one just before the wedding. The file holds names, phone numbers and photos, so keep it private.

## Change it

There is no build step. The pages are plain JavaScript in `public/`, the server is in `server/`, and the tables are in `db/`. `npm run dev` starts again after each change to the server.

```sh
npm test                 # needs no account and no internet
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the rest, also the tests in a real browser.

## Licence

The code is under the [MIT licence](LICENSE), and [NOTICE.md](NOTICE.md) lists the work of others. The licence does not cover the name "The Big Fat Wedding" and the logo with two rings. For your family, use them as they are. If you offer a changed app to the public, please give it your own name and logo.

Made by Silicoyn Technologies, the company behind OriginChainDB.
