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

## 2026-12-08 — Require a session on the content-create routes (TODO item 2)

### What changed

- `src/app/api/{predictions,polls,challenges}/route.ts`: `POST` now calls `getSessionUser(req)` first and returns `401 {"error":"Not signed in"}` without a session. `creatorId` comes from the session user; any `creatorId` in the body is ignored. `GET` handlers unchanged.
- `src/app/creator/new/{prediction,poll,challenge}/page.tsx`: no longer send `creatorId`. They already use `apiFetch`, which attaches the Pi bearer token.
- `__tests__/create-routes-auth.test.ts` (new, 6 tests): for each route, with `@/lib/auth` and `@/lib/prisma` mocked, no session → 401 and nothing written; with a session → the row is created with the session user's id even when the body names another `creatorId`.

### Verification

- `npm ci` → OK
- `npx tsc --noEmit` → exit 0
- `npm run lint` → exit 0, 0 errors, 44 warnings (unchanged; TODO item 10)
- `npm test` → 15 files, 347 tests passed (was 14 / 341)
- `DATABASE_URL=postgresql://u:p@localhost:5432/db npm run build` → exit 0

### Open questions

- None new. Body validation (bad `durationDays`, missing `options`, etc. still 500) is TODO item 3; the `rewardPool` funding question from 2026-12-07 still stands.
