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

## 2026-12-18 — TODO item 3 (zod validation on create routes): blocked on an owner decision

Branch `claude/wizardly-hawking-6lrci7`, stacked on PR #6 (`claude/wizardly-hawking-p15vgi`, item 2, still unmerged). No code changed and no PR opened; item 3 stays unchecked.

### Question for the owner

TODO item 3 says to bound `durationDays` to a 1–30 integer on all three create routes. But `src/app/creator/new/challenge/page.tsx` always sends `durationDays: 365` and gives the creator no duration picker. So applying 1–30 to `POST /api/challenges` would make every creator challenge fail with 400. (The prediction and poll pages offer only small day choices, so 1–30 is fine there.)

How long should a creator challenge stay live?

- **A.** Apply 1–30 to challenges too, and change the challenge page to send ≤30 (e.g. 30, or add a day picker like the poll page). Creator challenges then expire after at most 30 days instead of a year.
- **B.** Keep year-long challenges: validate challenges with their own range (e.g. 1–365) and predictions/polls with 1–30. Update the TODO wording.
- **C.** Something else, e.g. the server ignores the client value and sets a fixed challenge lifetime.

Everything else in item 3 is clear and ready to build once this is answered: zod schemas with title length (the pages cap it at 120 for predictions/polls and 60 for challenges), `category` limited to the Prisma `Category` enum, `difficulty` limited to `Difficulty`, non-empty `options` and `questions`, and non-negative integer `rewardPool`. Whether `rewardPool` should be charged (open question 3 from 2026-12-07) is still not decided. Item 3 only bounds it.

### Verification

None run: nothing changed except this log.
