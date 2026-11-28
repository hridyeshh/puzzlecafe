# The front page, option 4 "scene with floating cards": design

2026-11-28. Replaces the game parlour (Phase 6, 6.1 and 6.4) as the front page. The games of 6.5 come after it, one
at a time, and each one lights up its card here.

## Intent

The site is about calm daily puzzles now, with the drive as one thing on the table (the user, 2026-11-28: "this
website will be about calm games, like sudoku, crossword and etc."). The user picked option 4 on the canvas
https://claude.ai/artifact/BSrKd1hVPj1k6eWQpo7bSx (boards `O4Landing` and `O4Home`, page "Options 1 · 2 · 4"),
after Cofounder and mymind on Mobbin:

- the pixel scene full-bleed at the top, a white pill nav floating on it with a coloured dot per item;
- a big centred serif line (Instrument Serif) over the scene;
- today's three puzzles as big white cards rising out of the scene into the off-white page;
- every other game as a small card under "Also on the table", and an Open Road banner;
- a strip of pixel grass at the foot;
- signed in: a greeting over the scene, solved cards fade back, the next one rises, a streak, "Your week".

## Goals

- A page that loads in a blink on a phone: no three.js, no 3D model, no video on the front page.
- One list of games drives the page, so adding a game later is one entry and one module.
- "Signed in" works today without accounts: progress kept in the browser decides the greeting, the card states, the
  streak and the week (PLAN.md 6.5: sign-in itself is Phase 7).
- Sudoku looks like it belongs to this page, and sets the look every later puzzle reuses.

## Non-goals (now)

- Accounts, sign-in and syncing (Phase 7). The design's "Sign in" pill, the "Keep your streak on every device" section
  and the account button are left out until there is something behind them.
- The final hero art. The scene is the SVG stand-in drawn for the canvas until Figma art is picked (see The builder's
  calls).
- The other games themselves: their cards show "Soon" until each is built.
- A full archive page. "Your week" (the last seven days) is the archive for now.

## Anti-goals

- Dead buttons: nothing on the page that looks clickable and does nothing.
- A framework or a new dependency for one page.
- Breaking the drive's ways in: `?play` (the map's travel links), `?continue`, the kept chase and graphics choices,
  and `?sudoku` must keep working.
- The drive on a phone: it is desktop only (PLAN.md, 2026-11-28).

## Constraints

- `CLAUDE.md`: `src/world/` untouched; no new dependencies; art goes through Figma (the stand-in is already there, the
  final scene goes through candidates the user picks); `PLAN.md` gets the step and its status.
- The drive's styles in `index.html` stay as they are; its custom properties (`--ink` is light text for the HUD) do
  not mix with the page's, so the page's live under its own names.
- Games are full page loads today (`?sudoku` imports `sudoku.ts`, Back reloads `/`); that stays.

## Approaches considered

1. **Static shell in `index.html`, cards drawn by `landing.ts` from one list** (chosen). Hero, nav and footer are
   markup; the cards depend on what the browser kept, so they are built from `GAMES` on load. Plain links (`?sudoku`)
   keep middle-click, new tabs and the back button working with no router.
2. **A component library (Lit, Preact)**: nicer templating, but a dependency and a build step for ten cards.
3. **Keep the parlour as an intro before the page**: the user chose option 4; a 1.7 MB cabinet in front of a
   sudoku is the opposite of calm.

## The design

### The page (`#home` in `index.html`)

`#home` is a fixed layer over the page that scrolls on its own (`position: fixed; inset: 0; overflow-y: auto`), as
the parlour was, so `body` keeps `overflow: hidden` for the drive and nothing else in `index.html` changes.

Top to bottom:

1. **Scene.** `public/art/scene.svg` (the canvas's 320×180 pixel stand-in, 8.7 KB, `shape-rendering: crispEdges`)
   covering the hero, `object-position` 55% 60%; height `clamp(520px, 78svh, 760px)`. A soft scrim behind the heading
   keeps white text readable over the light part of the sky.
2. **Nav.** A white pill centred 20 px from the top: the wordmark "puzzlecafe" in Instrument Serif, then Today
   (orange dot `#E2762E`), Games (yellow `#E5B636`), Archive (pink `#D16BA5`, only when there is a week to show), Open
   Road (green `#4E9A5A`). Returning players also get a "4-day streak" chip (`#FFF4CC`). It wraps on a phone.
3. **Heading.**
   - First visit: "A quiet table for *daily* puzzles" (84 px, `clamp` down to 44 px), then "New every morning, the
     same for everyone. No download."
   - Returning: the date ("Saturday, 28 November"), "Good morning / afternoon / evening" by the local hour, and a line
     from today's state: "Three on the table today." / "One done. Two still on the table." / "Two done. The nonogram
     is still on the table." / "All three done. See you tomorrow."
4. **Today** (`#today`). Three big cards pulled up into the scene (`margin-top: -260px`, -220 returning), on a grid
   `repeat(auto-fit, minmax(280px, 1fr))`, max width 1160 px. A card: a white 26 px-round frame, a coloured tile with a
   15×15 pixel icon (inline SVG from the canvas), the title in Instrument Serif 34 px, a note, a pill.

   | State | Note | Pill | Look |
   |---|---|---|---|
   | new | the game's line ("Medium · 32 givens") | Play (black) | normal |
   | started | "3:10 so far" | Continue (black) | normal |
   | solved | the time ("6:12") | View (outline) | "Solved" badge on the tile, opacity 0.92 |
   | soon | the game's line | Soon (grey, not a link) | the card is a `<div>`, muted |

   Returning, the first of the three that is ready and not solved is the **next** one: lifted 14 px with a deeper
   shadow ("the next one rises").
   Today's three are fixed for now: Sudoku, Killer Sudoku, Nonogram (the design's, and the build order of 6.5).
5. **Also on the table** (`#games`), "*any time you like*" in grey italic. Small cards (`minmax(170px, 1fr)`): a 44 px
   pixel icon, the name, and returning players a status line (Solved · 6:12 / Half done / New today / Soon). Bridges,
   Word Ladder, Loop, Kakuro, Solitaire, The Mini. Under them the **Open Road** banner: the scene again
   (`object-position` 30% 63%), a dark glass pill "Open Road · A quiet drive between puzzles · Computer only". On a
   computer it is a button that opens the drive's dialog; on a phone or tablet (no fine pointer) it is not a button
   and reads "Open on a computer to drive".
6. **Your week** (`#week`, returning only). A white panel: "Your week", "4-day streak · 19 solved this month", and
   seven day tiles ending today: green `#D8EEDC` with the count solved, a dashed outline for a day with nothing,
   today in yellow `#F3C64A`. Each day links to that day's sudoku (`?sudoku&date=2026-11-25`); when more games
   exist the tile can open that day's table instead.
7. **Footer.** "puzzlecafe · a thefaber production" (https://thefaber.in), paperboxd (https://paperboxd.in),
   stickynotes (https://www.stickynotes.in); then 64 px of the scene's bottom edge as the grass strip.

Colours and type, from the boards: page `#F4F3EF`, ink `#1E1E1B`, secondary `#56554F`, quiet `#7C7B75` (large text
only), hairline `#E3E1DA`, focus ring `#2F62D8`; Instrument Serif for display, Instrument Sans 400/500/600 for the rest,
from Google Fonts. The parlour's four fonts go.

### Motion

- On load the three cards rise out of the scene: from 48 px down and transparent, 600 ms, `cubic-bezier(0.22, 1,
  0.36, 1)`, 70 ms apart; the small cards follow 150 ms later. Nothing moves with `prefers-reduced-motion`.
- Hover (only where hover exists): cards lift 6 px with a deeper shadow over 250 ms; pills 1 px.
- The drive's dialog fades in from 96% scale in 200 ms.

### The drive's dialog and loading

A native `<dialog>` (focus trap, Esc and the backdrop close it for free) holds what the parlour's CRT asked: **Start
in** (Where I left off, when a save exists; Coast; Countryside; Mountains; Desert; the seven cities), **Chase mode**
(Off, Easy, Normal, Hard) and **Graphics** (Auto, Low, Medium, High), as radio chips, each kept in localStorage under
the same keys as today (`puzzlecafe.chase`, `puzzlecafe.q`), plus the keys line and a Start button. Start writes the
same URL as today (`?play&place=…&chase=…`), shows a dark loading veil ("Loading Open Road", a bar, the keys),
imports `main.ts`, and removes `#home` and the veil once the game is up. A failed import says so on the veil.

### Ways in

`landing.ts` reads the URL once:

- `?play` (with anything after it): the veil, then the drive, as today.
- `?<game>` for a ready game (`?sudoku`, later `?killer`, `?nonogram`, …): import that game's module and remove
  `#home`. Each game module exports `start(params: URLSearchParams)`.
- anything else: the page.

Back from a game goes to `/` as today.

### Progress kept in the browser (`src/progress.ts`)

One localStorage key, `puzzlecafe.days`, shared by the page and every daily game:

```ts
type Entry = { s: number; done?: true; level?: string };   // seconds spent, solved, the level played
type Log = Record<string, Record<string, Entry>>;          // 'YYYY-MM-DD' (local) → game id → entry
```

- `dayKey(date)`: the local date as `YYYY-MM-DD`.
- `readLog()` / `record(game, day, entry)`: read and merge, ignoring a broken or missing store.
- `streak(log, today)`: days in a row with at least one solved daily, ending today, or yesterday while today has none
  yet.
- Returning = the log has any entry. Random (non-daily) puzzles do not count.

Each game keeps its own detailed save as sudoku does (`puzzlecafe.sudoku.<seed>`); the log is only the summary the page
needs. Phase 7 uploads this log when an account is made.

### Sudoku in the new look

`sudoku.ts` keeps its logic and changes its skin and its ways in:

- The café look: the off-white page, a white board with ink lines (thick between boxes), givens in ink, your numbers
  in blue `#2F62D8`, same numbers highlighted yellow, mistakes in red `#C8452F`, Instrument Sans; no scanlines.
- A top bar: "← Today" (a link to `/`), "Sudoku", the date, the level as a native `<select>` (changing it opens that
  level's puzzle, `?sudoku&level=hard`, and keeps the choice), the clock.
- Tools as pills: Notes, Erase, Undo, Mistakes shown/hidden (kept, as now), and for random puzzles New puzzle.
- `?sudoku&date=YYYY-MM-DD` plays a past day; `?sudoku=random` a random one, as now.
- Every save of a daily also calls `record('sudoku', day, { s, done, level })`.
- "Back to the parlour" becomes "← Today"; Esc still goes back.

The game page's shared look (bar, pills, page colours) lives in `index.html` under `.puzzle`, so later games bring
only their board's styles.

### What goes

The parlour's markup and styles, its 3D code in `landing.ts`, `public/arcade/` (the masters stay in
`art-src/arcade/`), the Permanent Marker, Press Start 2P, VT323 and Yellowtail fonts, and its sound switch
(`puzzlecafe.parloursound`). The web manifest starts at `/` (not straight into the drive), drops the landscape lock
(puzzles are played upright on phones) and takes the page's colours.

## Testing

- `src/progress.test.ts` (added to `npm test`): `dayKey` across midnight and month ends; `streak` with today solved,
  today empty and yesterday solved, a gap, an empty log.
- `npx tsc --noEmit -p .`, `npx oxlint src`, `npm test`.
- In headless Chrome (playwright-core from `../thefaber`): screenshots at 1440×900 and 390×844, first visit and
  returning (a log seeded into localStorage); `?sudoku` plays and its solve shows on the page; the dialog's Start
  reaches the drive (`#debug` text with `?debug`); `?play&place=desert` still goes straight in.

## The builder's calls

- **The final scene.** Through Figma per `CLAUDE.md`: pixel-art candidates of the meadow above the sea with a café
  table, a sudoku and a cup, the user picks; then it replaces `public/art/scene.svg` (a PNG at 320×180, scaled with
  `image-rendering: pixelated`). Not part of this build; the stand-in ships.
- **Today's three** are fixed. Rotating them by date is a one-line change once there are more dailies than three.
- **Open Road** is a banner on both pages; `O4Home` drew it as a small card in the grid. One layout is less code and
  the drive keeps its picture.
