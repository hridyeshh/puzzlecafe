# Front Page (option 4) Implementation Plan

**Goal:** Replace the 3D game parlour with option 4, "scene with floating cards": a light page of today's puzzles
over a pixel scene, that knows what this browser has solved, and opens the drive and sudoku.

**Architecture:** `index.html` holds the page's shell (`#home`: scene, nav, heading, sections, footer), its styles,
the drive's `<dialog>` and a loading veil. `src/landing.ts` reads the URL (drive, a game, or the page), builds the
cards from one `GAMES` list and the progress log, and opens the drive. `src/progress.ts` is the browser-kept log every
daily game writes and the page reads. `src/sudoku.ts` is reskinned to the page's look and writes the log.

**Tech stack:** TypeScript, Vite, plain DOM; no new dependencies. `node --test` for `progress.ts`.

**Spec:** `docs/superpowers/specs/2026-11-28-front-page-design.md`

## Global constraints

- No three.js on the front page; `main.ts` brings it when the drive starts.
- `src/world/` untouched. No new dependencies.
- The drive's ways in keep working: `?play…`, `?continue`, kept `puzzlecafe.chase` / `puzzlecafe.q`.
- The drive's CSS custom properties (`--ink`, `--dim`, …) are not reused; the page's are `--c-*`, set on `#home` and
  `.puzzle`.
- Run `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`; browser checks with playwright-core from `../thefaber`
  and system Chrome against `npx vite --port 5173`.
- Commits: the user commits.

## Review focus

1. A first visit with no storage at all (private mode, storage throwing): the page still draws, as a first visit.
2. Midnight: `dayKey` is the local date, so a puzzle finished at 00:05 counts for the new day, and the streak does not
   break before today's first solve.
3. `?play&place=…` and the map's travel links (`location.search = '?play&…'`) go straight into the drive with no flash
   of the page.
4. Phones: no Open Road button; cards one column; nothing wider than the screen at 390 px.

---

### Task 1: Progress log (`src/progress.ts`)

**Files:** create `src/progress.ts`, `src/progress.test.ts`; modify `package.json` (`test` gains
`src/progress.test.ts`).

- `export type Entry = { s: number; done?: true; level?: string }`, `export type Log = Record<string, Record<string, Entry>>`
- `dayKey(d: Date): string` — local `YYYY-MM-DD`.
- `readLog(): Log` — `JSON.parse(localStorage['puzzlecafe.days'])`, `{}` on anything wrong.
- `record(game: string, day: string, entry: Entry)` — read, set `log[day][game] = entry`, write; silent without
  storage.
- `streak(log: Log, today: Date): number` — count back from today (from yesterday when today has nothing solved).
- `solvedOn(log, day): number` — dailies solved that day.

- [ ] Tests first: `dayKey` (23:59 vs 00:00 next day, 31 Jan → 1 Feb, 31 Dec → 1 Jan); `streak`: empty → 0;
      today + 2 days before → 3; today empty, yesterday + day before → 2; gap two days ago → stops; entries without
      `done` do not count.
- [ ] Implement; `npm test` green.

### Task 2: The page's shell (`index.html`, `public/art/scene.svg`)

**Files:** modify `index.html`; create `public/art/scene.svg` (the canvas's stand-in, from the asset saved in the
scratchpad).

- [ ] Remove `#parlour` markup and every `#parlour`/`#pl-*` rule; swap the Google Fonts link for Instrument Sans
      (400, 500, 600) and Instrument Serif (regular, italic).
- [ ] Add `#home`: `<header class="hero">` (scene `<img>`, `<nav>` pill, `#hero-text`), `<section id="today">`,
      `<section id="games">` (`#shelf` grid, `#road` banner), `<section id="week" hidden>`, `<footer>` with the
      grass strip. The cards' containers are empty; `landing.ts` fills them.
- [ ] Add `<dialog id="drive">` (form method dialog: `#drive-options`, Start, Close, keys line) and `#veil` (hidden).
- [ ] Styles: page tokens on `#home, .puzzle, #drive` (`--c-page #F4F3EF`, `--c-ink #1E1E1B`, `--c-soft #56554F`,
      `--c-quiet #7C7B75`, `--c-line #E3E1DA`, `--c-focus #2F62D8`, serif and sans stacks); cards, pills, chips,
      `.rise` animation with `--i` stagger, hover only under `@media (hover: hover)`, reduced motion; `.puzzle` shared
      game page (bar, pills, select); `#veil` dark.
- [ ] Meta description and `theme-color` for the page.

### Task 3: The page's logic (`src/landing.ts`)

**Files:** rewrite `src/landing.ts`.

- [ ] `GAMES`: `{ id, title, line, tile, icon, today?: true, ready?: true }` for Sudoku, Killer Sudoku, Nonogram
      (today), Bridges, Word Ladder, Loop, Kakuro, Solitaire, The Mini; icons are the canvas's 15×15 SVGs.
- [ ] `LOAD: Record<string, () => Promise<{ start(p: URLSearchParams): void }>>` — `sudoku: () => import('./sudoku.ts')`.
- [ ] Routing: `?play` → `drive(null)`; first ready game id in the URL → import, `start(params)`, remove `#home`;
      else render.
- [ ] Render: returning = any log entry. Hero text (first visit / greeting + state line); today's three cards by
      state (new / started / solved / soon) with the next one lifted; small cards with status lines; streak chip and
      Archive link; Your week (seven tiles ending today, links to `?sudoku&date=`); sudoku's line from the kept level
      (`LEVELS` from `sudokugrid.ts`).
- [ ] Open Road: fine pointer → the banner is a `<button>` opening `#drive` with the chips (kept values checked);
      submit → keep choices, `drive(search)`. Otherwise a plain block with "Open on a computer to drive".
- [ ] `drive(search)`: show `#veil`, close the dialog, `history.replaceState` when search given, `await
      import('./main.ts')`, remove `#home` and `#veil`, `body.driving`; on failure the veil says so.

### Task 4: Sudoku in the page's look (`src/sudoku.ts`)

**Files:** modify `src/sudoku.ts`.

- [ ] `export function start(params: URLSearchParams)`: daily unless `sudoku=random`; date from `date=YYYY-MM-DD`
      (bad → today); level from `level=`, else kept, else medium; mistakes kept.
- [ ] Markup on `.puzzle`: bar (`← Today` link, title, date · level `<select>`, clock), board, pad, pill tools
      (Notes, Erase, Undo, Mistakes, New puzzle for random), won line, keys line.
- [ ] Board styles in the café look; drop VT323, Press Start 2P and the scanlines.
- [ ] The level `<select>` keeps the level and opens `?sudoku&level=…` (keeping `date=`); Mistakes toggles live and
      keeps.
- [ ] Each save of a daily calls `record('sudoku', dayKey(date), { s, done, level })`.

### Task 5: Clean-up

- [ ] Delete `public/arcade/` (masters stay in `art-src/arcade/`).
- [ ] `public/manifest.webmanifest`: `start_url` `/`, no `orientation`, description, page colours.
- [ ] `PLAN.md`: the intro's front-page lines, 6.4 superseded, 6.5's front page step done with this design and plan.

### Task 6: Checks

- [ ] `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`, `npm run build` (the landing chunk has no three.js).
- [ ] Headless Chrome: 1440×900 and 390×844, first visit and returning (seeded log); hover and focus rings; no
      horizontal scroll at 390.
- [ ] `?sudoku`: type a number, back to `/`, the card says "so far"; seed a solved entry, the card says Solved.
- [ ] Dialog → Start (Desert, chase off) → the drive runs (`?debug` shows text); `?play&place=desert` direct.

### Later (needs the user)

- The final scene through Figma: candidates, the user picks, it replaces `public/art/scene.svg`.
