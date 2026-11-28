# Topic of the day, accounts and the puzzlecafe backend

Status: draft for the user's approval, 2026-11-28. Brainstormed with the user in one session; every point marked
"the user" is theirs, every point marked "call" is Claude's proposal that the user saw or can still change.

## Intent and why

puzzlecafe is a site of calm daily games (sudoku now; crossword, nonogram, word ladder and others later; the open-world
drive on desktop only). The games are what bring people in. Topic of the day is a small daily gift on top of them: one
short read a day about something the reader cares about, opening with a fun fact. It is there only today, so there is a
gentle reason to come back today (the user: "it will create the lil urgency to read it today"). It is not a growth or
search channel (the user: "it is just a fun fact of the day thing, people will find us using our games").

Accounts arrive with it, so a player can replay past puzzles and keep results across devices, and stickynotes joins in:
a reader can save a topic's notes into a notebook on their stickynotes dashboard. This is the first time two thefaber
products share users.

## What the reader sees

### Accounts
- Sign up and sign in on puzzlecafe with an email link or Google (call). puzzlecafe has its own accounts; one thefaber
  sign-on for every product comes later (the user).
- Onboarding asks which genres they like to read about (the user). Genres can be changed any time (the user).
- Settings: genres, the morning email on or off, connect or disconnect stickynotes, time zone (taken from the browser).

### Puzzles
- Visitors play today's puzzles. Signed-in users can also open any past day (call; the user first said "today's or
  yesterday's", then "a puzzle from the past").
- Puzzles stay generated in the browser from the date and level, as `src/sudokugrid.ts` does now; the backend never
  stores a puzzle, only a user's results: progress, time, solved or not, streaks (the user: the backend saves previous
  puzzle results).

### Topic of the day
- Each genre gets one topic a day; everyone who picked a genre reads the same one (the user chose this over fully
  personal topics).
- A short read, about 600 words, three minutes (the user): the fun fact as the hook, the story behind it, why it
  matters, one picture, a "Read more" link and the list of sources (the user asked for the read-more link).
- A visitor sees one topic a day, chosen at random from all of that day's topics, whatever the genre (the user). The
  choice sticks for the day in that browser, so reloading does not deal a new one (call).
- A signed-in user sees one topic a day from their own genres, not one per genre (the user), taking the genres in turn
  (call). The turn is worked out from the date, so the site and that morning's email always show the same topic.
- Every topic has a public link that works for the day and expires when the next day's topic is ready (the user). An
  expired link shows "This was the topic for 28 November. Today's topic is here" rather than an error (call). The day is
  the reader's local day, as the sudoku's is (call). Expiry applies to everyone, signed in or not (call).
- Topic pages ask search engines not to index them (call; search does not matter here).

### The morning email
- Signed-in users with the email on get their one topic each morning, whole, not a teaser (the user).
- It carries the same "Make notes" button as the site, which works with one tap without signing in (call) and only on
  that day (the user).
- One-click unsubscribe and the sender's postal address in the footer, as mail rules require (call).

### Make notes (stickynotes)
- A signed-in user taps "Connect stickynotes"; stickynotes asks them to sign in, or to create an account if they have
  none, then asks whether puzzlecafe may add notes (the user; the permission step is a call). puzzlecafe never sees the
  stickynotes password; either side can disconnect.
- "Make notes" (site or email) works only on the topic's day (the user). It starts a stickynotes job that summarises the
  topic into notes (the user) in one notebook per user named "Fun fact · Topic of the day" (the user), one dated entry
  per saved topic (call).
- Tapping it before connecting leads to the connect step first, then saves (call).

## Goals
- One good topic a day per genre, published with nobody checking it each morning (the user: publish on their own).
- Accounts that cost a puzzle player one step, never more.
- Results and streaks that follow a player across devices.
- Notes in stickynotes for readers who want to keep a topic.

## Non-goals
- One thefaber sign-on (later, the user).
- Search traffic for topics; topics are not how people find the site (the user).
- Topics written per person.
- Human review before publishing (the user).
- Games inside the drive; the drive on phones (the user, earlier today).
- Comments, sharing feeds, paid plans.

## Anti-goals (a failure even if it works)
- A wrong fact sent to every inbox at once.
- Topics that read as thin or generic, so people stop opening the email.
- Sign-up friction that lands on the games.
- AI cost that grows with the number of users.
- Any user data (email, name) in a prompt to Gemini's free tier, whose inputs Google may use.
- Republishing other people's articles.

## Constraints
- Backend in Go (the user), built like `../Stickynotes/stickynotes-backend`: Go, Postgres, sqlc, migrations in SQL,
  token sessions, hosted on Railway (call, to match).
- The site stays Vite + TypeScript on Vercel; `src/world.ts` and the game stay pure and need no backend to run.
- This replaces "No backend" in `PLAN.md`'s decisions (2026-10-26); saves and share links in localStorage and the URL
  hash keep working for visitors.
- Gemini on its free tier at first (the user). Free-tier limits and models change without notice, so the daily job
  retries, can fall back to a smaller model, and switching to a paid key is a config change only.
- AI cost scales with genres, not users: about 20–30 requests and ~100k tokens in, ~20k out a day for 10 genres.
  Stickynotes summarises each topic once and reuses it for every reader who saves it (call).
- Sources must allow reuse. Text adapted from Wikipedia is CC BY-SA 4.0: those topics carry the attribution and the
  same licence on the page and in the email. NASA images only when marked public domain; otherwise link, do not embed.
- Links in a topic come only from the pages the job fetched, never from the model's text.
- Email: SPF, DKIM and DMARC on the sending domain; List-Unsubscribe headers; a privacy page (emails, genres, time
  zone and results are stored).

## Approaches (accounts and stickynotes)
- **A. puzzlecafe accounts, stickynotes an optional connection.** Chosen by the user ("A for now"). Puzzle players
  face no extra account; stickynotes stays optional. Costs two account systems and a permission step between them.
- B. "Sign in with stickynotes" as the only login. One account and no auth in puzzlecafe, but every puzzle player must
  make a stickynotes account, and a stickynotes outage locks puzzlecafe sign-in.
- C. One shared thefaber account first. Cleanest long term; means rebuilding stickynotes' sign-in into a shared service
  before anything else. Deferred to later (the user).

## How it fits together

```
 browser (Vite site)                puzzlecafe-backend (Go, Railway)          stickynotes-backend (Go)
 ───────────────────                ────────────────────────────────          ────────────────────────
 games (pure, local)                accounts, sessions, genres
 sign in, onboarding   ───────────► puzzle results and streaks
 topic page, settings  ───────────► topics: today's for this reader
 "Make notes"          ───────────► forwards topic on its day   ──────────►  notes job (summary, once
                                    stickynotes connection (grant)            per topic) → notebook
                                    daily topic job ──► sources (Wikipedia, NASA, museums), Gemini
                                    morning email   ──► email provider
```

### The daily topic job
1. Topics for date D must be live before D starts anywhere (UTC+14 reaches D at 10:00 UTC on D−1). The job runs early
   on D−1, retries through the morning, and by the deadline publishes a fallback for any genre that failed (call).
2. Per genre: fetch the day's material from that genre's sources, ask Gemini for the topic in the house shape (hook,
   story, why it matters, picture, read more, sources), then a second Gemini pass checks every claim against the
   fetched sources. Any claim the sources do not back fails the genre, which gets an evergreen fallback (call).
3. Evergreen fallbacks: a pool per genre, written the same way ahead of time from the same kinds of sources (call).
4. Sources by genre (call; the starting set): History: Wikipedia's daily feed (featured article, on this day). Space:
   NASA's picture of the day plus Wikipedia. Art and culture: the Met and Smithsonian open-access collections.
   Science and nature: Wikipedia. Technology: Hacker News for what is current, the linked pages for facts. Current
   affairs: Wikipedia's current-events pages only, written plainly with no opinion.
5. A "Report a mistake" link on every topic; an admin can correct or pull a topic, and the corrected text replaces it.

### The morning email
- Sent around 07:00 in each user's time zone (call) with that day's topic for them, from a provider such as Amazon SES
  or Resend (left to the builder; email is the cost that grows with users).
- The "Make notes" link is signed for that user and topic and stops working when their day ends.

### What stickynotes has to add
Stickynotes has accounts but no notebooks today, so this is new work there too:
- a permission step that lets a user grant puzzlecafe the right to add notes (an OAuth-style authorise and token
  exchange), and a way to revoke it;
- an endpoint that receives a topic from puzzlecafe for a connected user;
- the notes job: summarise a topic once, keep the summary by topic, add it as a dated entry for each user who saves it;
- notebooks, starting with one per user named "Fun fact · Topic of the day".

### Site changes
Sign-in and onboarding, the topic page (today's and the expired page), settings, the past-puzzles archive for
signed-in users, results saved to the backend when signed in (and in the browser as now when not). The front-page
redesign being chosen on the canvas is separate work.

## Left to the builder
- Table design, endpoint shapes, the session-token format, the email provider, the Gemini model names, the evergreen
  pool size, the job scheduler, how the browser's time zone is trusted (a reader faking a time zone sees another day's
  topic; this is not a security boundary).

## Order of work
Three projects, each planned and built on its own (call):
1. The Go backend, accounts and puzzle results with the past-puzzles archive.
2. Topic of the day: the daily job, the topic page and the morning email.
3. The stickynotes connection, in both backends.

## Open, for the user
- Which genres at launch (proposal: History, Space, Science, Nature, Technology, Art and culture; Current affairs once
  the rest has run cleanly for a few weeks).
- The sending domain: the email needs the site's real domain, so it waits for the name to be chosen.
- Whether 07:00 local is the right hour for the email.
