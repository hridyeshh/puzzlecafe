# Accounts and the Go Backend (Phase 7.1) Implementation Plan

**Goal:** puzzlecafe accounts (Google, or a link by email) on a Go backend that keeps each player's daily results, so
streaks follow them across devices and signed-in players get an archive of every past day. Visitors play as they do
now: the browser keeps their log and never calls the backend.

**Architecture:** A Go service in `backend/` (this repo), built like `../stickynotes/stickynotes-backend`: chi,
pgx + sqlc, embedded golang-migrate, slog, the same error envelope; Postgres; Railway. The site calls `/api/*` on its
own origin; Vercel rewrites that to Railway (Vite's proxy does it in dev), so the session is a first-party `HttpOnly`
cookie and there is no CORS. Results take the shape of the browser's log (`src/progress.ts`): the site sends what
changed since its last sync and gets the merged log back. `src/account.ts` holds every network call; the front page
and a new `src/archive.ts` use it.

**Tech stack:** Go (`go 1.26.9` in `go.mod`, as stickynotes-backend; the local 1.25 downloads it), chi v5.4.0,
httprate v0.15.0, pgx v5.9.2, golang-migrate v4.19.1, google/uuid v1.6.0, godotenv v1.5.1, sqlc 1.30, Postgres 17;
Resend's HTTP API for email (net/http, no SDK); Google Identity Services in the browser. TypeScript, Vite, plain DOM;
`node --test`.

**Spec:** `docs/superpowers/specs/2026-11-28-topic-of-the-day-design.md` (draft; this is its "Order of work" 1).

**Depends on:** `docs/superpowers/plans/2026-11-28-front-page.md` being done (`progress.ts`, `landing.ts`'s `GAMES`
and `LOAD` routing, `sudoku.ts`'s `start(params)` with `date=`) for Tasks 5–9. Tasks 1–4 touch only `backend/` and
can run any time.

## Calls this plan makes

The spec left these to the builder. Each can be undone without touching the rest.

1. **`backend/` in this repo**, deployed by Railway from that folder: one `PLAN.md`, and an API change lands with its
   client change. (Otherwise a `puzzlecafe-backend` repo like stickynotes'; only paths change.)
2. **One opaque session cookie**, not stickynotes' JWT and refresh pair, which exists for an extension and a Next.js
   server. puzzlecafe has one browser client on one origin. The token is 32 random bytes, stored as SHA-256, and lasts
   400 days (Chrome's cookie cap) with no sliding: `HttpOnly; Secure; SameSite=Lax; Path=/api`.
3. **Same origin through a Vercel rewrite.** It works on `*.vercel.app` before a domain exists (a Railway URL would be
   a third-party cookie there). Cross-site writes are refused by Go's `http.CrossOriginProtection` (stdlib since 1.25).
4. **The email is the account.** Google (its verified email) and the emailed link sign in to the same one. No Google
   `sub` is stored (ponytail: a changed Google email makes a new account; store `sub` if that ever bites).
5. **Resend** sends the sign-in emails, one JSON POST from net/http. The morning email (7.2) can move to SES when
   volume says so.
6. **The link signs in by itself**: the page redeems it on load, with no Continue button (ponytail: if mail scanners
   that run scripts start burning links, add the button).
7. **Results are the log's shape**: one row per day per game. A solved day never un-solves; otherwise the latest write
   wins. The browser's `record()` follows the same rule, so the two never disagree. Boards don't sync: a puzzle
   started on the phone starts afresh on the laptop, and its time travels in the summary. Streaks stay computed in the
   browser from the merged log.
8. **Genres, onboarding and the time zone move to 7.2**, with the topics, so 7.1 asks for nothing that does nothing yet.
9. **The archive is the signed-in page.** Any past day stays open by URL for everyone (puzzles come from the date in
   the browser), and "Your week" stays for visitors.

## Needs the user

- **Google Cloud:** a puzzlecafe project (not stickynotes'), an OAuth consent screen (External; openid, email,
  profile), a Web client with JavaScript origins `http://localhost:5173`, `http://localhost:4173` and the site's URL.
  Its ID goes in `GOOGLE_CLIENT_ID` (`src/account.ts`, public) and `GOOGLE_CLIENT_IDS` (Railway). Until then the Google
  button stays hidden.
- **A sending domain, before 7.1 goes live.** The name is not chosen; a subdomain of thefaber.in would unblock it now.
  Resend gives the SPF, DKIM and DMARC records, then an API key. Until then links go to the backend's log, and only on
  localhost.
- **Railway:** a project with Postgres and a service from this repo, root `backend`, watch paths `backend/**`.
- **Vercel:** the site's first deploy (PLAN.md: "The user deploys the demo later").

## Global constraints

- `src/world/` untouched; the games and the drive run without the backend. Visitors make no API calls: the site calls
  only when `puzzlecafe.account` (set at sign-in) is in localStorage.
- No new npm dependency; Google's script loads only when the sign-in dialog opens. Backend pins as above: stickynotes'
  production set, all older than two weeks. No JWT library.
- Never copy stickynotes' env values; puzzlecafe gets its own Google client, Resend key and database.
- Every query on user data filters by the session's `user_id`; there is no row-level security.
- Logs never carry an email address or a token (the one exception: the localhost link in Task 3).
- Commits: the user commits.
- Backend: `make docker-up && make test` (Postgres 17 on :5434, clear of stickynotes' :5433), `go vet ./...`, and
  `make sqlc` after editing `migrations/` or `queries/`. Site: `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`,
  `npm run build`. Browser checks use playwright-core from `../thefaber` and system Chrome against
  `npx vite --port 5173`, which proxies to the backend on :8080.
- When done, update `PLAN.md` (Phase 7's 7.1, and the "No backend" decision) per `CLAUDE.md`.

## Review focus

1. A cross-site page can't sign anyone in or out, or write results. Task 2 tests `Sec-Fetch-Site: cross-site` and a
   foreign `Origin` (→ 403), and that the rewrite's case (`Origin` is the site, `Host` is Railway) still passes.
2. Links are single use under a race, last 15 minutes and are hashed at rest. Asking for one never says whether an
   account exists. Five an hour per address. Task 3.
3. A Google token minted for another app never signs in (the `aud` test copied from stickynotes). Task 2.
4. Another account can't read or change these results, and deleting the account deletes them. Task 4.
5. An old device can't un-solve a day, in the browser or the backend. Tasks 4 and 5.
6. On a shared computer, sign-out clears the browser's log, so the next person's sign-in can't upload it. Tasks 5, 9.
7. Midnight and time zones: a day is the browser's local date (`dayKey`). The server never converts it, and refuses
   only a day that has not begun anywhere (later than today in UTC+14). Task 4.

---

### Task 1: The backend's bones and schema

**Files:**
- Create in `backend/`: `go.mod` (`github.com/hridyeshh/puzzlecafe/backend`), `Makefile`, `docker-compose.yml`,
  `sqlc.yaml`, `railway.json`, `.env.example`, `cmd/api/main.go`, `cmd/api/main_test.go`,
  `internal/config/config.go`, `internal/config/config_test.go`, `internal/types/errors.go`, `internal/types/api.go`,
  `migrations/embed.go`, `migrations/000001_init.up.sql`, `migrations/000001_init.down.sql`, `queries/auth.sql`,
  `queries/results.sql`, and `internal/db/` (generated).
- Modify: `.gitignore` (add `!.env.example`; `.env*` hides it today), `CLAUDE.md` (one bullet for `backend/`: the
  commands and the `user_id` rule).

Copy from stickynotes-backend and trim: `main.go` (pool, `runMigrations`, graceful shutdown, `routes(cfg, pool)` kept
apart from `main` so tests run the real router), `Makefile` (database `puzzlecafe`, port 5434), `docker-compose.yml`,
`sqlc.yaml` (the same overrides, minus the `highlights` and `topic_suggestions` columns), `railway.json`,
`types/errors.go` and `WriteJSON`, and `clientIP` from `middleware/ratelimit_key.go`.

**Interfaces:**
- `config.Config{ Port, DatabaseURL, SiteURL string; GoogleClientIDs []string; GoogleTokenInfoURL string;
  ResendAPIKey, ResendURL, EmailFrom string }`. `Load()`:
  - requires `DATABASE_URL`, and `SITE_URL` as a bare http(s) origin with no path;
  - requires `RESEND_API_KEY` and `EMAIL_FROM` unless `SITE_URL` is `http://localhost…` (then links are logged);
  - warns at boot when `GOOGLE_CLIENT_IDS` is empty (Google sign-in then refuses every token).
- `routes(cfg, pool) http.Handler`:
  - middleware in this order: `ClientIPFromXFFTrustedProxies(2)` (Vercel sets the client's address and Railway's edge
    appends Vercel's; checked in Task 10), Logger, Recoverer, `Timeout(30s)`, `RequestSize(1 << 20)`, then `httprate`
    at 300/min keyed by `clientIP`;
  - all of it inside `http.NewCrossOriginProtection()`, with `AddTrustedOrigin(cfg.SiteURL)` and a deny handler that
    writes 403 `FORBIDDEN` through `types.WriteError`;
  - `GET /health` pings Postgres.

Schema, `000001_init.up.sql`:

```sql
-- puzzlecafe accounts: users, their sessions, emailed sign-in links, and daily puzzle results.

CREATE TABLE users (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The account is the email: Google (a verified email) and the emailed link both sign in to it.
    email      TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
    name       TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per signed-in browser. The cookie holds the token; only its SHA-256 is kept.
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Emailed links: single use, 15 minutes. By email, not user: the first link makes the account.
CREATE TABLE email_links (
    token_hash TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_links_email_idx ON email_links (email, created_at);

-- One summary per daily puzzle per day, in the shape of the browser's log (src/progress.ts). day is the player's local
-- date. Puzzles are never stored: they come from the date.
CREATE TABLE results (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day        DATE NOT NULL,
    game       TEXT NOT NULL CHECK (game ~ '^[a-z0-9-]{1,32}$'),
    seconds    INTEGER NOT NULL CHECK (seconds BETWEEN 0 AND 604800),
    done       BOOLEAN NOT NULL DEFAULT false,
    level      TEXT NOT NULL DEFAULT '' CHECK (level ~ '^[a-z0-9-]{0,16}$'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day, game)
);
```

`000001_init.down.sql`: `DROP TABLE IF EXISTS results, email_links, sessions, users;`

Queries, `queries/auth.sql` and `queries/results.sql`:

```sql
-- name: UpsertUser :one
-- A name (from Google) fills an empty one and never overwrites it.
INSERT INTO users (email, name) VALUES (@email, @name)
ON CONFLICT (email) DO UPDATE SET name = CASE WHEN users.name = '' THEN EXCLUDED.name ELSE users.name END
RETURNING *;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: DeleteUser :exec
-- Sessions and results go by cascade; links are by email, so they go here.
WITH gone AS (DELETE FROM users WHERE id = $1 RETURNING email)
DELETE FROM email_links WHERE email IN (SELECT email FROM gone);

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);

-- name: SessionUser :one
SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now();

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = $1;

-- name: CreateEmailLink :exec
INSERT INTO email_links (token_hash, email, expires_at) VALUES ($1, $2, $3);

-- name: RecentEmailLinks :one
SELECT count(*) FROM email_links WHERE email = $1 AND created_at > now() - interval '1 hour';

-- name: UseEmailLink :one
-- One statement, so two racing clicks can't both win.
UPDATE email_links SET used_at = now()
WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
RETURNING email;

-- name: MergeResults :exec
-- A solved day never un-solves (an old device's unsolved entry can't undo it); otherwise the latest write wins, so a
-- later solve (at another level, say) replaces an earlier one. src/progress.ts's record() keeps the same rule.
INSERT INTO results (user_id, day, game, seconds, done, level)
SELECT @user_id::uuid, unnest(@days::text[])::date, unnest(@games::text[]), unnest(@seconds::int[]),
       unnest(@dones::boolean[]), unnest(@levels::text[])
ON CONFLICT (user_id, day, game) DO UPDATE
SET seconds = EXCLUDED.seconds, done = EXCLUDED.done, level = EXCLUDED.level, updated_at = now()
WHERE EXCLUDED.done OR NOT results.done;

-- name: ListResults :many
SELECT to_char(day, 'YYYY-MM-DD')::text AS day, game, seconds, done, level
FROM results WHERE user_id = $1 ORDER BY day, game;
```

- [ ] **Step 1: Write the failing tests.**
  - `config_test.go`: `Load` refuses no `DATABASE_URL`, a `SITE_URL` with a path, and a public `SITE_URL` without
    `RESEND_API_KEY`; it accepts `http://localhost:5173` without one.
  - `main_test.go`: `newTestAPI`, copied. It skips without `TEST_DATABASE_URL`, runs migrations, serves the real
    `routes()` from httptest, and stands up stub servers for Google and Resend. Each request carries its own
    `X-Forwarded-For: <random address>, 127.0.0.1`, so per-IP limits don't trip across tests. `TestHealth` expects
    200 `{"status":"ok"}`.
- [ ] **Step 2: Run** `make docker-up && make test`. Expected: FAIL (no code yet).
- [ ] **Step 3: Implement**, run `make sqlc`, and `go mod tidy` with the pins above.
- [ ] **Step 4: Run** `make test` and `go vet ./...`. Expected: PASS.

### Task 2: Sessions and Google sign-in (`internal/auth`)

**Files:** create `backend/internal/auth/auth.go`, plus `google.go` and `google_test.go` (copied from stickynotes);
modify `backend/cmd/api/main.go` (routes) and `main_test.go`.

**Interfaces:**
- `auth.NewHandler(q *db.Queries, cfg *config.Config) *Handler`.
- `(*Handler).Authenticate(next http.Handler) http.Handler` reads the `session` cookie and runs `SessionUser` on its
  SHA-256, putting the user id in the context; otherwise 401 `UNAUTHORIZED`. `auth.UserID(ctx) uuid.UUID` reads it
  back. No separate reqctx or token packages: nothing else needs them without importing auth.
- `startSession(w, r, user)` makes 32 random bytes as hex and calls `CreateSession`. It sets
  `session=…; Path=/api; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax` and answers 200 `{ "email", "name" }`.
- Routes under `/api/v1`:
  - `POST /auth/google { credential }` (20/min): the ID token from Google Identity Services. Check it with
    `verifyGoogleIDToken`, require a verified email, then `UpsertUser(lower(email), name)`.
  - `POST /auth/logout` (public): delete the cookie's session if there is one, clear the cookie, 204.
  - `GET /me` → `{ email, name }`.
  - `DELETE /me` → `DeleteUser`, clear the cookie, 204.

- [ ] **Step 1: Write the failing test** `TestSessions`. Each run's addresses are unique (`ana-<8 hex>`). The stub
  turns the credential into `<credential>@example.com`; the credential `other-app` gets a foreign `aud` and
  `unverified` gets `email_verified: false`. Cases:
  - sign in → a cookie with exactly those attributes;
  - `/me` with the cookie → the user; without one → 401; with a made-up one → 401;
  - foreign `aud` → 401; unverified email → 401;
  - logout → the cookie is cleared and the old value gets 401;
  - a POST with `Sec-Fetch-Site: cross-site` → 403 and no cookie; `Origin: https://evil.example` → 403;
    `Origin: <SiteURL>` → 200 (the rewrite's case);
  - `DELETE /me` → 401 afterwards, and signing in again makes a new id.
  The test carries the cookie by hand, because a cookie jar won't send a `Secure` cookie to an http test server.
- [ ] **Step 2: Run** `make test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `make test`. Expected: PASS, the copied `google_test.go` included.

### Task 3: Emailed links (`internal/auth/email.go`)

**Files:** create `backend/internal/auth/email.go`; modify `backend/cmd/api/main.go` and `main_test.go`.

**Interfaces:**
- `POST /auth/email { email }` (5/min):
  - Parse with `net/mail.ParseAddress`, accept the address alone (no display name), at most 254 characters,
    lowercased; anything else is 400.
  - While `RecentEmailLinks` is under 5, make a token, store its hash for 15 minutes and send
    `${SITE_URL}/?signin=<token>`.
  - Answer 204 either way: the reply never says whether an account exists or that the cap was hit. A failed send →
    503, and the page says so.
- `POST /auth/email/verify { token }` (20/min): `UseEmailLink`, then `UpsertUser(email, '')`, then `startSession`.
  No row → 401 `INVALID_TOKEN`.
- `sendLink(ctx, to, link) error`: Resend's `POST {ResendURL}/emails` with `Authorization: Bearer` and
  `{ from, to, subject: "Sign in to puzzlecafe", html, text }`, 5 s timeout. The body: a Sign in button, then "The
  link works once, for 15 minutes. If you didn't ask for it, ignore this email." Without a key (localhost only, by
  config) it logs the link instead.

- [ ] **Step 1: Write the failing test** `TestEmailLinks`. The Resend stub keeps what it receives. Cases:
  - a request → 204 and one email, to the lowercased address, from `EMAIL_FROM`, containing
    `<SiteURL>/?signin=<64 hex>`;
  - verify → a cookie and the user; the same token again → 401;
  - a link expired by SQL (`UPDATE email_links SET expires_at = now() - interval '1 second'`) → 401;
  - the sixth request for one address in an hour → 204 and no email;
  - `""`, `nope`, `Ana <a@b.com>` and a 255-character address → 400;
  - Google and a link for the same address → one user id;
  - six requests from one address within a minute → the sixth is 429.
- [ ] **Step 2: Run** `make test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `make test`. Expected: PASS.

### Task 4: Results (`internal/results`)

**Files:** create `backend/internal/results/results.go` and `results_test.go`; modify `backend/cmd/api/main.go` and
`main_test.go`.

**Interfaces:**
- `POST /api/v1/results` (signed in).
  - Request: `{ "days": { "2026-11-28": { "sudoku": { "s": 372, "done": true, "level": "medium" } } } }`.
  - Answer: 200 `{ "days": { …every result the user has… } }`, with `done` only when true and `level` only when set:
    exactly `progress.ts`'s `Log`.
  - `{ "days": {} }` writes nothing and returns everything. More than 5000 entries → 400.
- `clean(days map[string]map[string]entry, now time.Time) []row` (pure):
  - Drops an entry whose key is bad: a day that isn't a real `YYYY-MM-DD`, or is later than `now` in UTC+14 (the last
    day to have begun anywhere), or a game outside `^[a-z0-9-]{1,32}$`.
  - Coerces the rest, because a bad hint should never cost a result: `s` is floored and clamped to 0–604800, and a
    level outside `^[a-z0-9-]{0,16}$` becomes `''`.
  - `s` decodes as a float, so `372.9` doesn't fail the whole batch.

- [ ] **Step 1: Write the failing tests.**
  - `results_test.go` (`clean`): `2026-02-30` and `26-11-28` are dropped; with `now` = 2026-11-28T09:59Z, `2026-11-29`
    is dropped, and at 10:00Z it is kept; `Sudoku` and a 33-character id are dropped and `killer-sudoku` kept; −1
    becomes 0, 10⁹ becomes 604800, 372.9 becomes 372; `Medium` becomes `''`.
  - `TestResults`:
    - A posts a solved 27th and an unsolved 28th → both come back;
    - a later unsolved 27th leaves it solved at 372 s, and a later solve (300 s, `hard`) replaces it;
    - a new unsolved 28th replaces the old one;
    - `{}` returns everything;
    - B sees `{}`, and B's writes don't touch A's;
    - 5001 entries → 400; no cookie → 401;
    - A deletes the account and signs in again → `{}`.
- [ ] **Step 2: Run** `make test`. Expected: FAIL.
- [ ] **Step 3: Implement**: one `MergeResults` call per request, then `ListResults` for the answer.
- [ ] **Step 4: Run** `make test`. Expected: PASS.

### Task 5: The browser's side (`vite.config.ts`, `progress.ts`, `account.ts`, `vercel.json`)

**Files:** create `vite.config.ts`, `vercel.json` and `src/account.ts`; modify `src/progress.ts` and
`src/progress.test.ts`.

- `vite.config.ts`: `server.proxy` maps `/api` to `http://localhost:8080` (`vite preview` inherits it).
- `vercel.json`: `{ "rewrites": [{ "source": "/api/:path*", "destination": "https://<railway domain>/api/:path*" }] }`.
  The domain comes in Task 10.
- `progress.ts`:
  - `readLog(key = KEY)` and `writeLog(log, key = KEY)`, silent without storage.
  - `record()` keeps a solved entry when an unsolved one comes for the same day and game: the backend's rule.
  - `changedDays(base, log): Log` returns the entries of `log` that `base` lacks or differs on in `s`, `done` or
    `level`. It compares field by field, not as JSON, because key order differs between browser and server. Entries
    found only in `base` are not returned: nothing is ever deleted.
- `account.ts` (browser only):
  - `GOOGLE_CLIENT_ID`: a public constant; empty means no Google button.
  - `signedIn()`: whether `puzzlecafe.account` is set. This hint is why visitors never call the API.
  - `me()`: `GET /me`. A 401 clears the hint and gives `null`; a network failure gives `null` and keeps the hint.
  - `google(credential)`, `emailLink(email)`, `verifyLink(token)`: each sets the hint on success.
  - `signOut()` and `deleteAccount()`: clear the hint, `puzzlecafe.synced` and the log. Game boards stay on the device
    (ponytail: they never upload; clear `puzzlecafe.<game>.<seed>` keys too if that matters).
  - `sync(): Promise<Log>`: POST `changedDays(readLog(SYNCED), readLog())`. On a first sign-in in this browser that is
    everything ("Phase 7 uploads this log when an account is made"). Write the merged answer to the log and to
    `puzzlecafe.synced`, and return it.
  - `watch()`: when the page turns hidden (`visibilitychange`), POST what changed since the last sync with
    `keepalive`. A day's few entries fit its 64 KB cap; if more is waiting, the next front-page sync carries it.
    Repeats are harmless, so nothing is marked as sent.
  - `showGoogle(el, done)`: load `https://accounts.google.com/gsi/client` once, `initialize({ client_id, callback })`,
    then `renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with' })`. A five-line
    `declare const google` instead of a types package.

- [ ] **Step 1: Write the failing tests** in `progress.test.ts`, with a Map standing in for localStorage:
  - `changedDays`: an empty base → everything; the same entries with keys in another order → `{}`; a changed `s`,
    `done` or `level` → that entry alone; an entry only in base → not returned.
  - `record`: solved, then unsolved for the same day and game → still solved; solved, then solved again → replaced.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`. Expected: PASS.

### Task 6: Signing in on the front page (`index.html`, `landing.ts`, `src/games.ts`)

**Files:** create `src/games.ts`; modify `index.html` and `src/landing.ts`.

- Move `GAMES` (and its type) from `landing.ts` into `src/games.ts`, so `archive.ts` can read it without running the
  page. The router reads `LOAD`'s keys, so `archive` routes like a game.
- **Nav.** Signed out: a "Sign in" pill (the canvas's). Signed in: a round button with the email's first letter
  (`aria-label` "Account"). Nothing shows until `me()` answers, and visitors never ask.
- **`<dialog id="signin">`**, outside `#home` and styled like the drive's dialog:
  - "Keep your streak on every device", then "Sign in and your results come with you, and every past day opens.";
  - the Google button, "or", an Email field and "Email me a link";
  - after sending: "Check your inbox. The link works once, for 15 minutes." and "Use another email";
  - "What we keep", linking to `/privacy.html`.
- **The link.** `?signin` opens the dialog. `?signin=<token>` redeems at once ("Signing you in…"), then
  `history.replaceState` takes the token out of the address bar. A dead link shows "That link has expired or was
  already used." with the email form.
- **`<dialog id="account">`**: "Signed in as …", Sign out, and Delete account, which asks "This deletes your account
  and every result kept with it." with "Delete for good" and "Keep my account".
- **After any sign-in**, `sync()`, then re-render from the merged log it returns (not from storage, which can be
  blocked), without replaying the cards' rise. Signed in on load: render from the browser's log first, then `sync()`
  and the same quiet re-render.
- Game routes and `?archive` call `watch()` when `signedIn()`.
- **Returning and signed out**: a "Keep your streak on every device" panel under Your week ("Sign in with Google or
  your email. Your results come with you." and a Sign in button).
- **Signed in**: the greeting takes the first name when Google gave one ("Good morning, Ana"); the nav's Archive and an
  "Every day" link in Your week open `?archive`.

- [ ] Build it; `npx tsc --noEmit -p .` and `npx oxlint src`. The flows are checked in Task 9.

### Task 7: The archive (`src/archive.ts`)

**Files:** create `src/archive.ts`; modify `src/landing.ts` (`LOAD.archive`).

- `start(params)` renders the `.puzzle` page look. The bar has "← Today", "Archive" and the month (`?archive=2026-11`)
  with ‹ ›. › stops at this month; ‹ stops at `FIRST_DAY = '2026-11-17'`, sudoku's first daily.
- One row per day, newest first, never after today: "Wed 25", then each ready game from `GAMES` as a link to
  `?<id>&date=<day>`: "Sudoku · 6:12 ✓", "Sudoku · 3:10 so far", or just "Sudoku".
- It renders from the browser's log, then again after `sync()` when signed in (someone may arrive from a bookmark).
- Signed out: "Sign in to open any past day" and a link to `/?signin`.

- [ ] Build it; types and lint. Checked in Task 9.

### Task 8: What we keep (`public/privacy.html`)

**Files:** create `public/privacy.html`; modify `index.html` (footer link).

- One static page in the site's look. It covers: the email and name (Google's, when used); results per day and game; a
  session cookie; no IP addresses and no tracking; email used only to sign in; deleting the account deletes everything
  at once; a contact. Linked from the footer and both dialogs. 7.2 adds genres, the time zone and the morning email.

### Task 9: Checks

- [ ] `make test`, `go vet ./...`; `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`, `npm run build`.
- [ ] Headless Chrome against Vite and the backend (`SITE_URL=http://localhost:5173` with no Resend key, so links go to
  the log):
  - a first visit makes no `/api` request;
  - email sign-in with the logged link, and the token leaves the address bar;
  - a browser with a seeded log signs in, and the log reaches the backend;
  - a second, fresh browser context signs in to the same address, and its page shows the first one's solved card and
    streak;
  - solve the sudoku in one context and hide the tab; the other shows it solved after a reload;
  - sign out, and the page is a first visit again;
  - delete the account, and signing in again starts empty;
  - archive months and day links;
  - at 390 px wide, both dialogs fit.
- [ ] `curl -X POST localhost:8080/api/v1/auth/logout -H 'Sec-Fetch-Site: cross-site'` → 403.

### Task 10: Deploy (with the user)

- [ ] Railway: the service (root `backend`, watch `backend/**`) and Postgres, with `DATABASE_URL=${{Postgres.DATABASE_URL}}`,
  `SITE_URL`, `GOOGLE_CLIENT_IDS`, `RESEND_API_KEY` and `EMAIL_FROM`. `/health` is green.
- [ ] `vercel.json` gets the Railway domain, `account.ts` gets `GOOGLE_CLIENT_ID`, and the site deploys.
- [ ] Through the rewrite, check once:
  - the cookie comes back on the site's origin;
  - `X-Forwarded-For` reaches the backend as "client, Vercel" (otherwise change `ClientIPFromXFFTrustedProxies(2)`);
  - a sign-in email arrives and passes SPF, DKIM and DMARC.
- [ ] `PLAN.md`: the "No backend" decision becomes the backend (the drive and visitors still need none), and Phase 7's
  7.1 is done with this plan.
