# Security

Did you find a way to see or change a plan that is not yours, or another weak spot? Please do not open a public issue. Use **Security, Report a vulnerability** on this repository, or write to support@originchaindb.com with "The Big Fat Wedding" in the subject. Tell us how to repeat it. Never send real names, phone numbers or keys.

Only the newest version on `main` gets fixes. If you run a copy, update it with `git pull`, `npm install` and a new start.

If someone else saw your database key, make a new one: stop the app, run `npm run link`, sign in and choose to make a new key. The old one stops working, which can take a few minutes. If you set `OC_URL` and `OC_TOKEN` yourself, make the new key on your database's page at [OriginChainDB](https://app.originchaindb.com) and change `OC_TOKEN`.
