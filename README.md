# Pap Pad App (PPA)

A daily knowledge game for Pi Network. Everyone gets the same questions each
day, at three levels of difficulty. Players also vote in polls and make
predictions, and build reputation, tiers and streaks.

PPA is also the name of the in-app credit. Players earn it, or buy it with Pi.
It has no cash value and cannot be turned back into Pi. The rules behind that
are in `src/lib/ppa/policy.ts`.

Built with Next.js, React, Prisma and Postgres (Neon), hosted on Vercel.

## Run it locally

You need Node 22 and an empty Postgres database that is not a live one.

1. `npm ci`
2. Create a file named `.env` in this folder. Git ignores it.

   ```
   DATABASE_URL=postgresql://user:password@localhost:5432/ppa
   ```

3. Create the tables: `npx prisma migrate deploy`
4. Load the questions: `npx tsx --env-file=.env scripts/seed-questions.ts`
5. `npm run dev`, then open http://localhost:3000

This is enough to look around. Playing needs a signed-in Pi account: follow
[WEB-SIGNIN.md](WEB-SIGNIN.md) to sign in from an ordinary browser. Buying PPA
only works inside Pi Browser and needs `PI_API_KEY`.

`npm run db:seed` adds demo predictions, polls and challenges. Run it once, and
only on a local database: a second run stops with an error, and its demo account
starts with a balance that has no ledger entry, which `scripts/preflight.ts`
reports as a problem.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the tests (no database needed) |
| `npm run lint` | Run ESLint |
| `npx tsc --noEmit` | Check the types |
| `npm run build` | Build for production |
| `npm start` | Serve the production build |
| `npm run db:studio` | Browse the database |

## Database changes

The tables are defined in `prisma/schema.prisma`, and each change has a
migration in `prisma/migrations`.

- To change the schema, edit it and run `npx prisma migrate dev --name <name>`
  against a local database. Commit the new migration.
- The Vercel build does not run migrations. Run `npx prisma migrate deploy`
  against the live database before deploying code that needs one.
- `npm run db:push` changes the tables without a migration. Keep it to a local
  database you can throw away.

## Environment variables

Only `DATABASE_URL` is needed to start. [`.env.mainnet.example`](.env.mainnet.example)
is the template for Mainnet and explains each setting in more detail.

Values starting with `NEXT_PUBLIC_` are visible to everyone and are fixed when
the app is built, so rebuild after changing one.

| Variable | What it is for | If it is not set |
| --- | --- | --- |
| `DATABASE_URL` | Postgres connection | Nothing that reads data works |
| `PI_API_KEY` | Approve and complete Pi payments. Each network has its own key | Payments fail; signing in still works |
| `NEXT_PUBLIC_PI_NETWORK` | `mainnet` removes the Testnet labels. The key decides the network, not this | Shown as Testnet |
| `NEXT_PUBLIC_PI_SANDBOX` | `true` uses the Pi sandbox in development | Off |
| `NEXT_PUBLIC_APP_URL` | Address the home and challenges pages use to load their lists | `http://localhost:3000`, so those lists are empty on a server |
| `NEXT_PUBLIC_PI_CLIENT_ID` | Sign-in outside Pi Browser | Sign-in works in Pi Browser only |
| `NEXT_PUBLIC_PI_SIGNIN_ORIGIN` | The verified domain, when the app has more than one address | Sign-in starts on the current address |
| `PPA_ADMIN_USERNAMES` | Pi usernames of the admins, separated by commas | The default in `src/lib/admin.ts` |
| `PPA_ALLOW_PLAINTEXT_KEYS` | `false` refuses partner API keys stored unhashed | Old unhashed keys still work |
| `CRON_SECRET` | Lets Vercel run the daily challenge job | The job answers 401; the first player of the day creates the challenges |
| `STAKER_PERKS_ENABLED` | `true` turns on supporter tiers | Off |
| `PI_STAKING_API_URL` | Pi staking address; may contain `{uid}` | Stakes are not read |
| `PI_STAKING_AUTH` | `server` sends `PI_API_KEY`; anything else sends the player's token | The player's token |
| `PI_STAKING_FIELD` | Name of the stake field in Pi's answer | The usual names are tried |

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app` | Pages, and the API routes under `src/app/api` |
| `src/lib` | Game rules, ledger, sign-in and payments; PPA rules in `src/lib/ppa` |
| `src/components`, `src/hooks` | Interface parts, Pi sign-in and payment hooks |
| `scripts` | Maintenance scripts. The comment at the top of each says how to run it |
| `data` | The question pool |
| `__tests__` | Tests |

`GET /api/health` tells whether the app is up and can reach its database.

## More documents

- [MAINNET.md](MAINNET.md): the steps to go to Mainnet, and what stays on Testnet
- [WEB-SIGNIN.md](WEB-SIGNIN.md): how sign-in outside Pi Browser works, and its setup
- [data/README.md](data/README.md): how to add and review questions
- [TODO.md](TODO.md) and [PROGRESS.md](PROGRESS.md): what is left, and what was done
