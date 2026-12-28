# Progress log

## 2026-12-07 — Audit, TODO.md, and restoring `npm run lint`

### Audit baseline (before any change)

| Check | Command | Result |
| --- | --- | --- |
| Install | `npm ci` | OK (27 audit findings; 12 in production deps, 1 critical in `next@16.2.4`) |
| Typecheck | `npx tsc --noEmit` | Pass |
| Tests | `npm test` (vitest) | Pass: 14 files, 341 tests |
| Build | `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` | Pass |
| Lint | `npm run lint` | **Broken**: `next lint` no longer exists in Next 16 (it parsed `lint` as a directory). `npx eslint .` also crashed: `eslint-config-next@15.3.1` has no `core-web-vitals`/`typescript` flat-config entry points. |

Other findings are recorded as TODO.md items 2–10 (unauthenticated content-creation routes trusting `creatorId` from the body, unauthenticated wallet/user lookups by id, the admin-allowlist inconsistency in `admin/resolve`, vulnerable/unused dependencies, missing payment-route tests, no README). No secrets were found in the tree or history; `public/validation-key.txt` and `public/pi.toml` hold the Pi domain-validation key, which is meant to be public.

### Done: TODO item 1 — restore lint

- `package.json`: `lint` script is now `eslint .` (the ESLint CLI, per Next 16's upgrade guide); `eslint-config-next` bumped `15.3.1` → `^16.2.4` to match `next`.
- `eslint.config.mjs`: the four React Compiler rules that eslint-config-next 16 newly reports as errors (`react-hooks/set-state-in-effect`, `purity`, `immutability`, `preserve-manual-memoization`) are set to `warn`, with a comment. They flagged 21 places in existing client pages; fixing them is a UI refactor, now TODO item 10.
- `src/app/layout.tsx`: inline `eslint-disable-next-line @next/next/no-sync-scripts` with a reason on the Pi SDK `<script>`, which must load synchronously so `window.Pi` exists before client code calls it. No behaviour change.

### Verification (after the change)

- `npm run lint` → exit 0, 0 errors, 44 warnings
- `npx tsc --noEmit` → exit 0
- `npm test` → 14 files, 341 tests passed
- `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` → exit 0

No test was added: the change is lint tooling only, verified by running lint itself.

### Open questions (not acted on)

1. **`vercel.json` `functions` block** lists routes that do not exist in this repo (`app/api/lottery/*`, `app/api/paid-polls/*`, `app/api/group-lottery/*`, `app/api/notifications`, `app/api/referral`, `app/api/ads`, `app/api/profile/[uid]`) and omits the `src/` prefix. It looks copied from another project. Safe to delete those entries? Left alone because it affects deployment config.
2. **`X-Frame-Options: ALLOWALL`** in `vercel.json` is not a valid value (browsers ignore it, so framing is effectively unrestricted). Pi Browser needs framing, so the right fix is probably to drop the header and set `Content-Security-Policy: frame-ancestors 'self' https://*.minepi.com https://*.pinet.com`. Needs the owner's confirmation before changing, since a wrong value breaks the app inside Pi.
3. **Creator `rewardPool`** is accepted from the client on prediction/challenge creation. Is it meant to be funded (debited from the creator's PPA) or purely a display number? TODO item 3 will bound it as non-negative, but whether it should be charged is a product decision.

## 2026-12-18 — Require a session to create predictions, polls and challenges

### Done: TODO item 2

- `src/app/api/{predictions,polls,challenges}/route.ts`: `POST` now calls `getSessionUser(req)` first and returns 401 `Not signed in` without one. `creatorId` comes from `session.id`; a `creatorId` in the body is ignored, so nobody can publish as another user.
- `src/app/creator/new/{prediction,poll,challenge}/page.tsx`: `creatorId` dropped from the request bodies. The pages already used `apiFetch`, which sends the Pi bearer token, so no other client change was needed.
- `__tests__/create-routes-auth.test.ts` (new, 9 tests): for each route, with `@/lib/auth` and Prisma mocked: no session → 401 and nothing written; session plus a forged body `creatorId` → created as the session user; session and no body `creatorId` → created as the session user.

### Verification

- `npm run lint` → exit 0, 0 errors, 44 warnings (unchanged)
- `npx tsc --noEmit` → exit 0
- `npm test` → 15 files, 350 tests passed
- `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` → exit 0

### Note for TODO item 3

`src/app/creator/new/challenge/page.tsx` sends `durationDays: 365`, but item 3 bounds `durationDays` to 1–30. Item 3 has to either change that page or allow a longer range for challenges, or creator challenges will start failing with 400.

## 2026-12-21 — zod validation for the create routes

### Done: TODO item 3

- `src/lib/content-schemas.ts` (new): `CreatePredictionSchema`, `CreatePollSchema`, `CreateChallengeSchema` plus `readBody()`/`parseBody()`. Title trimmed, 1–120 chars; `category` and `difficulty` are the Prisma enums (`difficulty` defaults to `MEDIUM`); `options` 2–6 distinct non-empty strings up to 60 chars; `questions` 1–10, each with 2–4 distinct options, `correctAnswer` one of them and an integer `timeSeconds` 5–120; `rewardPool` a non-negative integer up to the Postgres INT max, defaulting to 0. Unknown keys (a legacy `creatorId`) are stripped.
- `src/app/api/{predictions,polls,challenges}/route.ts`: `POST` validates after the session check and returns 400 `{ error, issues }` for a bad or non-JSON body; nothing reaches Prisma. `error` is one readable line (e.g. `durationDays: durationDays must be at most 30`) because the creator pages show `data.error` as-is.
- `__tests__/content-schemas.test.ts` (new, 62 tests): accepted/rejected cases for each schema, and for each route: 400 on an invalid body, 400 on non-JSON, 400 on an out-of-range `durationDays`, 200 on a valid body, and the values passed to Prisma.

**`durationDays` decision:** 1–30 integer for predictions and polls, as the item says (their pages offer 1/3/7/14). Challenges allow **1–365**, because `src/app/creator/new/challenge/page.tsx` publishes with `durationDays: 365`; capping them at 30 would have made every creator challenge fail with 400. If challenges should also be capped at 30, the page needs changing at the same time as the schema.

**`rewardPool`:** only bounded (non-negative integer). Whether it should be debited from the creator is still open question 3 from 2026-12-07.

### Verification

- `npm run lint` → exit 0, 0 errors, 42 warnings (was 44: the unused `options`/`weighted` destructures in the routes are gone)
- `npx tsc --noEmit` → exit 0
- `npm test` → 16 files, 412 tests passed
- `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` → exit 0

### Left open

- The prediction route validates `options` but still does not store it (predictions are Yes/No and `Content` has no options column). Unchanged behaviour; noting it in case custom prediction options were intended.

## 2026-12-21 — Wallet and creator stats answer for the session user only

Branch `claude/wizardly-hawking-ig4zzx`, stacked on PR #7 (`claude/wizardly-hawking-nphpqa`, item 3), which is still open.

### Done: TODO item 4

- `src/app/api/wallet/route.ts`, `src/app/api/creator/stats/route.ts`: `GET` calls `getSessionUser(req)` first and returns 401 `Not signed in` without a session. A `userId` in the query is ignored. Response shapes are unchanged.
- `src/app/wallet/page.tsx`, `src/app/creator/page.tsx`: no longer send `userId`. The profile is restored from `localStorage` on reload, so a page can have a user but no valid Pi token; it now shows the existing "Sign in with Pi" screen then, instead of an empty wallet or zeroed stats, and loads the data again after sign-in.
- `src/lib/pi-session.ts`: `apiFetch`'s silent re-authentication now calls `Pi.init` before `Pi.authenticate`. After a reload in Pi Browser the cached-profile path in `usePiAuth` returns before its own `Pi.init`, so the wallet, which needs a token from now on, could have asked returning players to sign in again on every visit. This helps every other `apiFetch` page too.
- `__tests__/session-scoped-reads.test.ts` (new, 8 tests): for both routes, 401 with nothing read from the database, with and without a `userId`; signed in, someone else's `userId` still returns the session user's data. All 8 fail against the old routes.
- `__tests__/api-fetch-refresh.test.ts` (new, 2 tests): `apiFetch` with no token initialises the SDK, re-authenticates and sends the token (fails against the old code); with no way to get one it throws `NotSignedInError`.

### Verification

- `npm run lint` → exit 0, 0 errors, 40 warnings (was 42)
- `npx tsc --noEmit` → exit 0
- `npm test` → 18 files, 422 tests passed
- `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` → exit 0

### Left open

- Not tried in the real Pi Browser: the SDK is a stand-in in the tests. Worth one check after deploy: open the app, reload, open Wallet; it should load without asking to sign in.
- The two pages' expired-session screens have no automated test (the repo has no component test setup); they are covered by typecheck, lint and build only.
- `GET /api/user/[id]` still returns `ppaBalance` and `piUserId` to anyone. That is TODO item 5.

## 2026-12-22 — `GET /api/user/[id]` shows private fields to their owner only

This branch goes straight to `main` and carries the commits of the open PRs #6, #7 and #8. Merging it lands all of them; or merge those first and it shrinks to this item.

**Done**
- The route returns `piUserId` and `ppaBalance` only when the id is the signed-in user. Everyone else gets the public stats. A token that no longer works gets a 401, so the app signs in again.
- New `src/lib/own-user.ts` (`fetchOwnUser`) sends the token and refuses the public record. `usePiAuth` uses it to restore and refresh the player; `AuthProvider` had its own copy of the refresh, now removed.
- After a reload in Pi Browser there is no token yet, so the app now goes straight to Pi sign-in instead of showing the player from the saved id. The player appears once Pi answers.
- New `__tests__/user-route.test.ts` (9 tests).

**Verification**
- `npm run lint`: 0 errors, 40 warnings (unchanged)
- `npx tsc --noEmit`: exit 0
- `npm test`: 19 files, 431 tests passed
- `npm run build` with a placeholder `DATABASE_URL`: exit 0

**Left open / questions for the owner**
- **Check in the real Pi Browser before or right after deploying:** open the app signed in, reload, and see that you are still signed in with the right balance. The hook itself has no automated test.

## 2026-12-23 — `POST /api/admin/resolve` uses the shared admin list

This branch goes straight to `main` and carries the commit of the open PR #9. Merging it lands both; or merge #9 first and it shrinks to this item.

**Done**
- The route now calls `isAdminUsername()` like the other admin routes. Its own list became empty when `PPA_ADMIN_USERNAMES` was set but blank, which locked every admin out of settling markets.
- New `__tests__/admin-resolve-auth.test.ts` (4 tests).

**Verification**
- `npm run lint`: 0 errors, 40 warnings (unchanged)
- `npx tsc --noEmit`: exit 0
- `npm test`: 20 files, 435 tests passed
- `npm run build` with a placeholder `DATABASE_URL`: exit 0

**Left open / questions for the owner**
- The Vercel preview of PR #9 and of this one failed with "Resource provisioning failed" before any code was built. Each preview gets its own database copy, and the Neon project `neon-celeste-car` has 10 branches, which looks like the plan limit. Deleting old `preview/…` branches there and redeploying should fix it. None were deleted here.
- The Pi Browser check asked for in the last entry still applies.

## 2026-12-24 — npm audit findings cleared

This branch goes straight to `main` and carries the commits of the open PRs #9 and #10. Merging it lands all of them; or merge those first and it shrinks to this item.

**Done**
- `npm audit` went from 21 findings (3 critical, 12 high) to 0, development tools included.
- `next` 16.2.4 → 16.5.3, `zod` → 4.6.7, `vitest` → 4.1.12, plus `npm audit fix` for the rest.
- Removed four packages nothing imports: `@anthropic-ai/sdk`, `pusher`, `pusher-js`, `@stellar/stellar-sdk`.

**Verification**
- `npm ci` from the new lock file, `npm audit`: 0 vulnerabilities
- `npm run lint`: 0 errors, 40 warnings (unchanged)
- `npx tsc --noEmit`: exit 0
- `npm test`: 435 tests passed
- `npm run build` with placeholder env vars: exit 0
- Started the built app on an empty throwaway Postgres: home, predictions, polls, challenges, leaderboard and wallet pages answer 200, and creating a prediction without signing in answers 401

**Left open / questions for the owner**
- Pi sign-in and payments were not tried on the new Next.js version. Check them once in Pi Browser before merging.
- `npm audit fix` on npm 10 crashes on this project. I used npm 11 for the lock file; `npm ci` works with npm 10.

## 2026-12-25 — Tests for the Pi payment routes

This branch goes straight to `main` and carries the commits of the open PRs #9, #10 and #11. Merging it lands all of them; or merge those first and it shrinks to this item.

**Done**
- New `__tests__/pi-payment-routes.test.ts` (46 tests) for the four approve and complete routes: no session, someone else's payment, wrong amounts, Pi refusing or down, and replays. No app code changed.
- The real crediting and ledger code runs against an in-memory database, so the tests check the balance itself.

**Verification**
- `npm test`: 481 tests passed
- `npm run lint`: 0 errors, 40 warnings (unchanged)
- `npx tsc --noEmit`, `npm run build` with placeholder env vars: exit 0
- Broke the code on purpose four ways (each of the three ownership checks, and the key that prevents a double credit): the tests failed each time
- Nothing was tested against the real Pi API

**Left open / questions for the owner**
- Bug found, not fixed: if `/api/ppa/topup/complete` is called twice for one payment and Pi refuses the second call, the top-up is marked `FAILED` although the PPA was credited. The balance stays right; the record is wrong. Should I fix it?
- No route checks the payment's memo, which the TODO item mentioned, so there is nothing to test. The amount and the owner are checked against Pi's record. Is that enough?
- The Pi Browser check from the last entries still applies.

## 2026-12-26 — README

This branch goes straight to `main` and carries the commits of the open PRs #9, #10, #11 and #12. Merging it lands all of them; or merge those first and it shrinks to this item.

**Done**
- New `README.md`: what the app is, local setup, commands, database changes, every environment variable and what happens without it, and links to the other documents. No app code changed.
- New `__tests__/readme-env.test.ts` fails if the README's list and the variables the app reads differ.

**Verification**
- Followed the setup steps on an empty throwaway Postgres: the migrations apply and match the schema, 108 questions load, and the app's main pages open. Signing in was not tried.
- `npm test`: 482 tests passed
- `npm run lint`: 0 errors, 40 warnings (unchanged)
- `npx tsc --noEmit`, `npm run build` with a placeholder database: exit 0

**Left open / questions for the owner**
- Bug found, not fixed: `npm run db:seed` crashes the second time it runs, because it looks for its demo rows under different ids than it saves them with. The README says to run it once. Should I fix it?
- Still waiting from the last entries: the top-up wrongly marked `FAILED` when Pi refuses a repeated call, and the Pi Browser check before merging.
- One TODO item is left: the ESLint warnings.

## 2026-12-27 — ESLint warnings fixed, React rules back to errors

This branch goes straight to `main` and carries the commits of the open PRs #9, #10, #11, #12 and #13. Merging it lands all of them; or merge those first and it shrinks to this item.

**Done**
- All 40 remaining warnings are gone, and the four React rules in `eslint.config.mjs` are errors again.
- Pages now ignore a slow answer to an earlier filter or tab, instead of letting it replace the newer one.
- Bug fixed on the way: opening `/challenges/daily` directly while signed in kept saying "Sign in with Pi" after sign-in had finished.
- `src/hooks/usePiAuth.ts` (sign-in) was reorganised. The steps and timeouts are the same.
- One lint exception stays, with its reason beside it: partner logos on `/discover` use a plain `<img>`, because they can come from any host.
- `no-unused-vars` now allows `const { secret, ...safe } = row`, which the partner API uses to leave a field out.

**Verification**
- `npm run lint`: 0 errors, 0 warnings
- `npm test`: 482 tests passed; `npx tsc --noEmit`, `npm run build` with placeholder env vars: exit 0
- Ran the old and new builds side by side in Chromium with a fake API and a fake Pi SDK: 30 scenarios covering sign-in, the sign-in callback, and the changed pages. Text and API calls were the same in 29; the other is the daily challenge bug above.
- No automated test was added for these pages. Nothing was tried in the real Pi Browser.

**Left open / questions for the owner**
- Check sign-in, a reload while signed in, and one payment in Pi Browser before merging.
- Every TODO item is now done. What should come next?
- Still waiting from the last entries: the top-up wrongly marked `FAILED` when Pi refuses a repeated call, and `npm run db:seed` crashing on its second run. Should I fix them?
