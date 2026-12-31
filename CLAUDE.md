# keogan.ca4 — notes for future edits

Astro site (`output: 'static'`) deployed on Vercel. Auto-deploys on push to
`main`. See README.md for the /chips app.

## API endpoints — IMPORTANT gotcha

Because the site is `output: 'static'`, **Astro server routes in
`src/pages/api/` do NOT deploy** — they return 404 in production even with
`prerender = false`. The root `api/` directory (Vercel's native serverless
functions) owns the `/api/*` namespace instead.

**Rule: every backend endpoint goes in the root `api/` folder** as a native
Vercel function (`export default async function handler(req, res)`, using
`process.env`, NOT `import.meta.env`). Copy `api/keep-alive.js` as the template.
Do not add endpoints under `src/pages/api/` — they will silently 404.

(This is exactly how the guestbook notify endpoint was broken for its whole
life until it was ported from `src/pages/api/notify.ts` to `api/notify.js`.)

Current endpoints:
- `api/keep-alive.js` — daily Vercel cron (see vercel.json) that pings Supabase
  so the free-tier project doesn't pause. **Load-bearing:** if it stops, the DB
  eventually pauses and guestbook + /chips + notify all go down together. It also
  runs two sweeps: the 18-hour auto-end (below) and the five-day purge of single
  sessions (see "Deleting /chips data"). The ping runs first and unchanged, and
  neither sweep can take it down — their failures go in the response body.
- `api/notify.js` — Supabase Database Webhook target. Fires on new
  `guestbook_entries` rows and emails via Resend.
- `api/profile.js` — Supabase Database Webhook target. Fires on `sessions`
  UPDATE, acts only on the transition into `ended`, and rewrites the generated
  player profiles for anyone whose numbers have moved. See "Generated text" below.
- `api/recap.js` — called from the browser by the game-over screen; streams the
  session recap. The only endpoint reachable without a secret.

Both generating endpoints pin `maxDuration` in vercel.json rather than taking the
platform default, which has changed under this project more than once. A profile run
carrying five players takes ~25s and the whole table takes longer; a function killed
mid-generation stores nothing and leaves no row, so it looks like the drift gate
deciding nobody moved.

Shared, not endpoints (a leading underscore keeps them off the `/api/*` routes —
this is load-bearing: `api/profile.test.js` was briefly deployed as a live
function at `/api/profile.test` returning 500, which is why the test files are
named `_profile.test.js` and `_recap.test.js`):
- `api/_supabase.js` — `db()`, `json()`, `countOf()` over the REST API. Uses
  `SUPABASE_SERVICE_ROLE_KEY` when that is set, the publishable key otherwise (see
  "Locking down the generated text").
- `api/_prompts.js` — **the prompts that actually ship.** Single source: the
  prompt lab reads this file and runs it as its "shipped" column, so a variant is
  always compared against what is live. Edit here to change what the app says.
- `api/_drift.js` — decides whose profile is stale enough to be worth rewriting.

## Guestbook email flow

Guestbook page (`src/pages/guestbook.astro`) inserts rows into Supabase
directly from the client. A **Supabase Database Webhook** (configured in the
Supabase dashboard, NOT in this repo) POSTs each new row to
`https://keogan.ca/api/notify`, which sends an email via Resend.

Dependencies that live OUTSIDE this repo and can break the flow with no code
change — check these first if emails stop:
- **Vercel env vars:** `NOTIFY_SECRET`, `RESEND_API_KEY` (Production scope).
- **Supabase webhook config:** URL must be `/api/notify`, must send header
  `x-webhook-secret` matching `NOTIFY_SECRET`, on INSERT to `guestbook_entries`.
- **Resend:** the API key + the `from:` sender in `api/notify.js`.

`api/notify.js` returns Resend's error detail in its 500 response, so Vercel
function logs will show the real reason on failure (401 = secret mismatch;
500 with detail = Resend key/sender problem).

## Generated text: profiles, coaching, recaps

Three pieces of writing, all Claude Opus 5, all from `api/_prompts.js`:

- **Profile** — one or two lines under each name on the leaderboard's profiles tab.
- **Coaching** — "what to work on", shown only inside your own expanded card.
- **Recap** — a paragraph on the game-over screen when a session ends.

**Profiles and coaching cost nothing on most sessions.** When `api/profile.js`
fires it compares each player's current figures against `player_profiles.stats_snapshot`
— the numbers their existing text was written from — in plain JavaScript, and
returns without calling the model if nobody has moved past the thresholds in
`api/_drift.js` or doubled their hand count since their text was written. When someone has, ONE call carries the whole table (every
player's stats and every current profile) with only the drifted players named for
rewriting: the funniest lines are comparisons, and those need the whole table in
view.

Only players who were IN the session that just ended are candidates. That is
mostly redundant, but it is the safeguard that matters if the `player_stats`
arithmetic is ever corrected: without it, one fix would rewrite every profile at
once. With it, each catches up as its player next sits down.

**The recap is reachable from a browser** and so cannot hold a secret. Its
protection is structural: the session must exist, have ENDED, have at least 2
players and 5 dealt hands, and have no recap yet. That last one caps spend at one
generation per session, ever. The row is claimed before generating so two open
screens do not both pay, and a failed run deletes its own claim so the next visit
retries.

A claim is only honoured for three minutes. A function killed between claiming the
row and storing the text (a timeout, a crash) never runs its own cleanup, and the
null row it leaves behind would answer "already generating" forever; past the
timeout the next visit takes the claim over.

Fast mode is opt-in via `FAST_MODE=1` and defaults OFF: it is a research preview,
and an org without access gets a hard 429 naming a limit of zero rather than
slower output. Standard speed streams the first token in about 2s.

**Single sessions get a recap, but nothing else.** The recap is about the session in
front of you — `RECAP` in `_prompts.js` never mentions a series, a leaderboard or
standings — so a one-off reads exactly like any other session and belonging to a
series is not one of its preconditions. It draws on the same `DAILY_CAP`, which at a
few games a month is nowhere near binding.

What a single session still does NOT do is move anybody's profile. `api/profile.js`
skips them in the same guard that ignores non-endings, and `player_stats_source`
excludes them outright, so one-off play cannot reach VPIP, coaching or the profiles
tab at all. The two are independent: the recap only READS profiles, it never writes
them. A single session's recap row cascades away with the session at the five-day
purge, which is right — it belonged to a game-over screen that no longer has results
to show.

### What actually bounds the spend

Be clear-eyed about the guards above: the chips tables are anon-writable by design
and the publishable key ships in the browser bundle, so a determined stranger can
manufacture a session that satisfies "ended, 2 players, 5 dealt hands". The
per-session checks stop accidents and casual abuse. What bounds the money is:

1. **A spend limit on the Anthropic workspace.** Set in the console, outside this
   repo, and the only control that cannot be reasoned around. Do this.
2. **`DAILY_CAP` in `api/recap.js`** (20 recaps/day across all sessions) and
   **`DAILY_PROFILE_CAP` in `api/profile.js`** (60 profiles/day). Both are roughly
   twenty times normal use, so playing poker will never reach them.
3. **Drift gating**, which is why a quiet session costs nothing at all. This is
   what keeps the PROFILE side cheap; the recap has no equivalent, because a recap
   is written once per session and then never again.

### Locking down the generated text

`player_profiles` and `session_recaps` are the only tables whose contents cost
money to make, and the only ones nobody at the table should be writing by hand.
They ship anon-writable like everything else, which means the publishable key can
rewrite a profile or DELETE a stored recap — and deleting the recap row resets the
one-generation-per-session cap.

`supabase/lock-down-generated-text.sql` closes that, but **only run it after
setting `SUPABASE_SERVICE_ROLE_KEY` in Vercel and redeploying** — it revokes the
write access the functions otherwise rely on. Order matters; the file spells it
out. Reads stay open either way.

Dependencies OUTSIDE this repo, same as the guestbook flow:
- **Vercel env vars:** `ANTHROPIC_API_KEY`, `PROFILE_SECRET` (Production scope).
- **Supabase webhook:** `sessions` UPDATE → `https://keogan.ca/api/profile`, with
  header `x-webhook-secret` matching `PROFILE_SECRET`. It must be on **`public.sessions`**.
  `auth.sessions` exists too, the dashboard's schema picker will attach the trigger to
  it without complaint, and nothing in this app ever writes that table — so the webhook
  simply never fires and no profile is ever written. That is exactly how it shipped, and
  the symptom is indistinguishable from "nobody drifted": recaps keep working (they are
  browser-called and touch none of this), the leaderboard fills in normally, and only the
  profiles tab stays empty. The trigger is the first thing to check:

      select c.relname, n.nspname, t.tgname, pg_get_triggerdef(t.oid)
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where not t.tgisinternal and c.relname = 'sessions';

  Its pg_net timeout wants to be 30000, not the dashboard's default 5000: a full-table
  run takes ~25s and the request is sent either way, but at 5000 every successful run
  logs a timeout in `net._http_response` and that log stops being worth reading.
- **Migrations:** `supabase/player-profiles.sql`, `supabase/session-recaps.sql`.
- **Optional:** `SUPABASE_SERVICE_ROLE_KEY` (Production, SECRET — never `PUBLIC_`).

### One screen generates, every screen watches

`api/recap.js` claims the `session_recaps` row before calling the model, so exactly
one phone streams a given recap and the rest get a 202. Those phones do two things
at once (`src/chips/components/Cashout.svelte`):

- **Live text** comes over a Supabase realtime BROADCAST channel, `recap:<sessionId>`,
  relayed by the generating phone as it reads (`lib/utils/recapRelay.ts`). Broadcast
  is ephemeral pub/sub over the websocket the app already holds — no table, no
  publication change, nothing to migrate. Messages carry the WHOLE paragraph so far
  rather than deltas, so a dropped, late or out-of-order one repairs itself and a
  phone that subscribes late catches up on its first message. Receivers keep whichever
  text is longer.
- **The stored copy** is polled underneath it (`lib/utils/recapPolling.ts`), which is
  what makes the relay optional: if the generating phone locked, left, or finished
  before this one subscribed, the finished text still arrives. The poll also doubles
  as the "generation finished" signal, since the row is only written at the end.

The two are raced, so the caret stops on the relay's final message when there is one
and on the poll when there is not. Before this, the 202 was read as JSON, found no
`recap` key, and left every phone but the first showing nothing until a reload.

## Sessions that nobody ended

Nothing used to end a session except a human tapping "End session", and the
leaderboard counts only sessions with `status = 'ended'`. A game everyone walked
away from stayed `active` forever and contributed nothing — not to the board, not
to anyone's stats. DW-2026-07 was carrying two of these (five players each, played
in July) and they were invisible until the series was archived and someone counted
the rows.

The daily cron now closes any `active` or `paused` session whose last LEDGER EVENT
is more than `IDLE_HOURS` (18) old, falling back to `created_at` when no hand was
ever dealt. Decision logic and the refund maths are in `api/_autoEnd.js`, tested in
`api/_autoEnd.test.js`.

Three things worth knowing before changing it:

- **The clock is the last event, not `players.last_heartbeat_at`.** A heartbeat only
  says a browser tab is open, which a forgotten laptop keeps saying indefinitely —
  exactly the session this is meant to close. An event says somebody actually bet,
  called, folded or dealt.
- **Ending a session is not flipping a status.** Chips still on the felt have to be
  handed back or the leaderboard scores them as permanent losses for whoever bet
  them, and the refund is capped at `sessions.pot` rather than `hand_total_bet` —
  read the comment on `endSession` for the live bug that shaped that rule.
  `planRefunds` in `api/_autoEnd.js` is a SECOND implementation of it; the two must
  stay in step.
- **The close is a compare-and-swap** (`status=neq.ended`), same as the client's,
  because the host can tap "End session" at the moment the cron fires. Whoever wins
  the swap owns the refund; the loser writes nothing.

`waiting` sessions are deliberately left alone: they were never started, so there
was no "End session" to skip and there are no players to settle. The purge sweeps
the single ones; series ones simply sit, contributing nothing.

## /chips series, and deleting data

A session is either a one-off (`sessions.series_id` null) or part of a named series.
Single play gets a game-over screen and nothing else: no leaderboard, no recap, no
contribution to anyone's profile, and it is deleted after five days. Series play
works as the leaderboard always did, scoped to one series. README.md has the user-
facing description, the URL scheme, and the runbook.

Ending a series is a **protocol, not a feature**. There is no UI for it and there
should not be. `scripts/end-series.mjs`, run in two separate invocations with a human
looking at a deployed page in between; the header of that file explains why the two
phases cannot be one command.

Two things that cost time the first time this was run for real:

- **Reads must page.** PostgREST caps a GET at 1000 rows and says nothing about it,
  so anything that has to be COMPLETE goes through `jsonAll()` in `api/_supabase.js`,
  never `json()`. The first archive of DW-2026-07 wrote a backup holding 1000 of its
  4947 events and looked perfectly healthy doing it. `jsonAll` demands an `order=`
  clause because paging an unordered query overlaps and skips rows instead — wrong
  rather than merely short. Phase one now re-counts every table off `Content-Range`
  and refuses to write a dump that disagrees.
- **From an agent sandbox, Node needs `NODE_USE_ENV_PROXY=1`.** `curl` picks up
  `HTTPS_PROXY` on its own; Node's fetch does not, and the egress proxy answers the
  direct connection with `403 Host not in allowlist`, which reads like a Supabase
  permissions problem and is not one. Irrelevant on a normal machine.

### Deleting /chips data

Until series shipped, the only DELETE in this repo removed ghost `players_identity`
rows during a merge. There are now exactly **two** places allowed to delete /chips
data, and nothing else should ever grow the ability:

- `api/keep-alive.js` — the five-day purge of single sessions (decision logic in
  `api/_purge.js`).
- `scripts/end-series.mjs --confirm` — the end-of-series wipe.

The rules both follow, and that any future deletion path must follow:

1. **Delete by explicit primary-key list, never by filter.** A filter travels as a
   query string and a lost parameter does not error, it widens the result:
   `DELETE /sessions?series_id=is.null` that loses its filter matches every session
   ever played. A list of ids cannot mean anything but those ids.
2. **Re-assert the predicate on the rows that came back**, before deleting them. That
   is the only place a widened result is visible.
3. **Refuse rather than correct.** An unexpected row, an oversized set, a cutoff in
   the future: delete nothing and report why. `api/_purge.js` is entirely this.
4. **Archive first, and verify the archive is deployed** before deleting anything.
5. **Never run a destructive statement against production while developing.** Use a
   separate project, or rows you created for the test and identified by id.

`players`, `rebuys`, `hands`, `events` and `session_recaps` all declare
`ON DELETE CASCADE` on `sessions`, so **one session row takes that session's entire
ledger with it** — every blind, bet, call and fold. There is no undo and no soft
delete anywhere in this schema. `player_stats` compounds it: deleted rows sit in the
snapshot until the next `refresh_player_stats()` and then vanish with nothing marking
the change, which is why the wipe refreshes it explicitly.

`series` rows are kept forever once ended — three small columns, and
`/chips/leaderboard` lists them as the directory. `player_profiles` rows survive a
wipe but their text does not: phase two nulls `profile`, `coaching` and
`stats_snapshot` for the series' players, so each new series starts blank and is
written from its own hands alone. Carrying the old blurb over meant the first rewrite
was handed it as `current_profile` and wrote towards it (confirmation bias). The text
lives on in the archive and the raw dump.

## Corner radii

Four tokens, `--radius-xs/sm/md/lg` (3 / 6 / 10 / 14px), defined identically in
`global.css` and `chips.css`, sized by the element and never by the screen.
Every rounded rectangle uses one of them **plus `corner-shape: var(--corner)`**.
Where `corner-shape: squircle` is supported, one `@supports` block scales every
token by 1.8 and sets `--corner: squircle`: a squircle at the same radius looks
much tighter, and 1.8x is what makes it read as equally rounded. The round values
are the real design, since iOS Safari has no `corner-shape` yet and shows them.

The only radius literals allowed: `2rem` pills (kept round, like Apple's capsules —
never give a pill `var(--corner)`, a squircled pill gets flat shoulders), `50%`
circles (same reason), `0` on inputs, and three decorations too small to matter
(the 1px confetti, the 2px home divider, the 4px slash icon). A new rounded box
takes a token.

## Main-site front end

- **Images live in `src/assets/images/`**, not `public/`, so Astro resizes and
  re-encodes them. Markdown uses relative paths (`../../assets/images/x.jpg`), cover
  photos take the same path in front matter (the schema uses `image()`), and
  `image.layout: 'constrained'` in `astro.config.mjs` gives markdown images a srcset.
  An image under `public/` ships at full size, untouched. What is left in
  `public/images/` is favicons, the slash glyph and files nothing links to.
- **Page transitions are native** (`@view-transition` in `global.css`), not Astro's
  `<ClientRouter />`, which is gone. Every navigation is a real page load, so a page
  script just runs: never wait for `astro:page-load`, which no longer fires. A
  `view-transition-name` must be unique on the page or the whole transition is
  skipped, which is why the repeated bottom back link is excluded.
- **Both fonts are self-hosted**: Charter and Libre Baskerville, in `public/fonts/`,
  with identical `@font-face` blocks in `global.css` and `chips.css`. Nothing loads
  from Google Fonts.
- **The home page's desktop split is pure CSS** (one grid row as tall as the content;
  the rail stretches to it). It replaced a script that measured on every resize and
  reproduces it to the pixel at 1100, 1440 and 1920 wide.
- The `2027` (`YEAR` in `index.astro`: foot of the viewport on desktop, under the
  social icons on mobile and on the photo) is hardcoded on purpose: it dates this
  version of the site.
- `:focus-visible` and `prefers-reduced-motion` are handled once, at the top and the
  foot of `global.css`. /chips has its own, per component.

## The photo home page

Tablets and desktops get a different home page: his photo of the lake, edge to edge
and softly moving, with the same few words on it (`HomePhoto.astro`). **`PHOTO` in
`index.astro` is the one place that decides who gets it**: a window at least 1000px
wide and between 4:3 and 7:3, for the reasons in the comment there. Every other screen
gets the older page, unchanged, and downloads none of the photo. So the home page's
links now exist three times: desktop, mobile and photo.

- **CSS alone places everything**, in `--u` (a 1440th of the photo's width) from
  `--shore` (where the far shore meets the water), so the words keep their spot on the
  photo in any window. The canvas reads the photo's place off the `<img>` under it.
- **It is drawn live, not a video.** `src/lib/lake/` puts the layers in
  `src/assets/lake/` back together about 30 times a second with WebGL2, in a 60-second
  loop. It is imported only once the photo is on screen, and stops when it isn't.
- **`lake-opening.jpg` is the first frame.** Anything that changes the look at t = 0
  (camera, canoes, trees, ripples, grain, the order random numbers are drawn in) needs
  a new one, or the picture jumps when the canvas fades in over it.
- **No motion for whoever asks for less**, or has no WebGL2: they get the scan itself,
  `lake.jpg`.
- Same picture in light and dark. Its white and the colour behind it are literals on
  purpose, like the cover header's.

The scripts that cut the layers out of the scan are not in this repo. They are with the
project's files, in `homepage-photo/motion-source/`.

## Dark mode

The main site (`global.css`) follows the OS light/dark setting on every device, with
no toggle. Light is pure white; dark is neutral greys on `#111` on a monitor, and on
OLED black with the gutter narrowed 1.75rem -> 1.1rem on touch-only devices (a second
block gated on `(hover: none) and (pointer: coarse)`, so a narrow desktop window stays
`#111`). Token names and values match chips.css, except that /chips stays `#000` in
dark everywhere, because its money and series colours were validated against it. The
cover header's literals are deliberate (they sit on a photo). Same rule as below: no
colour literals.

`--faint` and `--whisper` are set by contrast floors, not taste: `--faint` carries real
text (dates, read times, tags, back links, labels) at 4.74:1 on white, `--whisper` is
3.03:1 and is for marks only, never words. Lighter breaks the floor; the comment on the
token block in `global.css` has the numbers.

`/chips` follows the phone's light/dark setting and has no toggle, by design: the
OS already has one, and a second switch is a second thing to be out of step.
`ChipsLayout.astro` loads `src/styles/chips.css` and never `global.css`.

The whole implementation is one `@media (prefers-color-scheme: dark)` block in
`chips.css` that redefines the `:root` tokens. **Nothing else is duplicated for
dark**, which gives one rule for anything added to /chips later:

> Never write a colour literal. Use a token and the new thing is dark-correct
> without anyone thinking about it.

Three literals survive, all in `Table.svelte`, all commented in place: the QR
box's white quiet zone (a scanner needs it light in both modes) and the white
text plus its drop shadow on the rainbow turn bar. A literal anywhere else is the
only way to break this — `dist/chips/**` can be grepped for `#` inside a colour
declaration to check.

Two details that are easy to undo by accident:

- **Money and identity keep their hues; only lightness moves.** Three series
  slots (blue, green, violet) sink into the dark surface at their shipped values
  and are lifted; the other five are byte-identical in both modes. The palette's
  slot ORDER is the colourblind guarantee (see the header of `chips.css`), so
  re-hueing or reordering for dark would void it.
- **Series colours are painted through `seriesVar(slot)`, not `SERIES_COLORS`.**
  `PlayerSeries.color` is still the light-mode hex and still the definition of
  the slot; `colorVar` is the same slot as `var(--series-N)`, and that is what
  the chart's stroke and the leaderboard's swatch use. The chart's stroke had to
  move from the `stroke` presentation attribute to an inline `style` for this —
  presentation attributes cannot hold a `var()`.

Overlays (modal, drawer, blind-schedule sheet) are separated from the page by
`--backdrop`, not by their shadow: paper-on-paper with a drop shadow is a
light-mode idea, and a grey shadow on a dark surface reads as a glow. That is why
`--shadow-strong` / `--shadow-soft` go black-and-stronger in dark rather than
just being inverted.

## Poker rules this app implements

Mostly standard, with two deliberate house simplifications. If you change any of
these, `src/chips/lib/utils/betting.ts` and `seatOrder.test.ts` are where the rules
are actually pinned down.

- **Heads-up: the button posts the small blind**, acts first preflop and last
  afterwards. Standard everywhere. (Until 2026-08 this app had it backwards — the
  dealer on the big blind — so heads-up hands played before then reconstruct with
  SB and BB swapped in `player_stats`. Nothing else is affected.)
- **A short all-in does not reopen the betting.** An all-in for less than a full
  raise leaves players who have already acted with call-or-fold only:
  `facingShortAllIn` reads it off the ledger, `canRaise` hides the raise panel, and
  `placeBet` refuses it. Crucially `placeBet` also stops clearing everyone's
  `acted_on_street` in that case — clearing it is what "reopened" means here.
- **HOUSE RULE — minimum raise is DOUBLE the current bet**, not the standard
  current-bet-plus-last-increment (which is smaller in a re-raised pot). Easier to
  explain across a kitchen table. `minRaiseTotal` is the one definition; the short
  all-in test uses it too, so the two cannot disagree about what a full raise is.
- **HOUSE RULE — voided and reset hands still count in the stats.** The chips go
  back, but the decisions were real, so VPIP/PFR/AF keep them.
- **Dead button**: someone who busts or leaves mid-hand keeps the button on their
  seat until the next deal, so the blinds do not shift under a hand in progress.
  Everything that orders play goes through `buttonIndexIn` for this.
- **Sitting out** (`players.sitting_out`) is dealt out exactly like a busted player.
  `dealtIn` / `dealtOutAfterRefund` in `table.ts` are the one definition; everything that
  deals goes through them, and `endHand` splits its folded/unfolded writes by id list so
  the column never appears in a query filter. It writes no ledger event on purpose —
  `player_stats` would read a new event type as hand participation. See README.md.
- **A settled hand sets the next one up immediately, and then waits on the deal.**
  The moment the last pot is awarded (or the fold-win pot is), `endHand` runs on its
  own: button moves, blinds post, and `sessions.awaiting_deal` goes true. Nobody can
  act while it is true — the dealer (or the host, as with the street confirm) taps
  Deal once the cards are out, everyone else sees "waiting for X to deal". The point
  is the badges: leaving the table parked on the finished hand meant the dealer, SB
  and BB pills still named the players from the hand that just ended, which is
  exactly when somebody needs to know whose deal it is. `voidHand` and `resetHand`
  land in the same state; `startGame` does not, because "Start game" IS that tap.
  Two things follow from the setup happening early:
  - A rebuy or a join during the wait would otherwise sit out a hand it was in time
    for — the blinds were worked out without their chips. `startDeal` re-deals onto
    the same button (`resetHand`) when it finds somebody dealt out who has chips, so
    the blinds stay refundable right up to the Deal tap.
  - The old `showdown` "Next hand" button is gone; the host menu's is the recovery
    path if that automatic `endHand` ever fails.

## Invariants worth not breaking

- **Chip conservation.** `sum(stacks) + pot == sum(buy-ins)` at every settled
  moment. The table banner watches it, `supabase/session-audit.sql` finds where it
  broke, and `supabase/repairs/` is what fixing it afterwards costs.
- **Never write an absolute stack from the realtime cache.** Every function that
  writes `stack`, `total_buyin` or `pot` as a value rather than a delta re-reads the
  row first. This is not defensive habit; it is the cause of every chip-minting bug
  this app has had. `callBet`, `awardPot`, `awardPayouts`, `adjustChips`,
  `giveChips`, `doRebuy`, `endHand`, `redealHand` and `reorderSeats` all do it, and
  `chipMoves.test.ts` holds the mock honest by making the cache disagree with the
  database on purpose.
- **One seat per identity per session**, enforced by a unique index (added in
  `supabase/one-seat-per-identity.sql`). `joinSession` treats losing the insert race
  as a rejoin. The index is also why merging identities goes through the
  `merge_identities()` SQL function rather than two statements from the client:
  merging someone who played one session under two identities gives the survivor two
  chairs in that session, and those have to be folded into one before the repoint,
  or it violates the index and the client silently no-ops. `merge_seats()` does the
  folding — stacks and buy-ins add, and every reference is repointed BEFORE the row
  goes, because `events.player_id` is ON DELETE SET NULL and an ownerless event
  drops out of its hand's ring in `player_stats`.
- **Seat order is not unique**, so every ordering goes through `bySeat` in
  `src/chips/lib/utils/seat.ts`, which breaks ties by id. Two clients disagreeing
  about turn order is the failure this prevents.

## player_stats is a snapshot, not a view

`supabase/player-stats.sql` defines `player_stats_source` (the query) and
`player_stats` (a MATERIALIZED snapshot of it). Read the snapshot; never point
anything at the source.

**The source counts ended SERIES sessions only.** Single sessions are excluded, and
the second reason is the one that costs money if you undo it: they are deleted after
five days, so if their hands were counted here, the next `refresh_player_stats()`
would silently subtract them — and `api/profile.js` decides whom to rewrite by
comparing current figures against the ones each profile was written from, so that
subtraction reads as drift and buys a full-table rewrite caused by nothing but a
scheduled delete. The source cannot be planned — the planner estimates its
first stage at ~13 rows when it returns thousands and nested-loops all the way up,
taking over two minutes on a ledger each stage handles in milliseconds, so every
Data API query against it failed on the 3-second statement timeout. The full
diagnosis is in the file.

`refresh_player_stats()` rebuilds it (~70ms) and carries its own planner setting so
it cannot be run without one. It is called from `endSession` in
`src/chips/lib/services/table.ts` and again by `api/profile.js`, which is
deliberate belt-and-braces: the client call is fire-and-forget so a failed refresh
can never surface to the host as "ending the game failed".

## Tuning the prompts

`scripts/prompt-lab/` — see its README. The fast loop is `npm run lab:table`,
which prints live stats as a pasteable markdown table for an ordinary Claude chat;
that is how the current profile prompt was arrived at. `npm run lab` is for
comparing variants against the shipped prompt with repeats and across models.

## SC1 course (/sc1)

A self-study course, "Superconducting Circuits 1". Not linked from the site yet:
pages are `noindex` and left out of the sitemap until it is ready to be found.

- **One MDX file per module** in `src/content/sc1/<id>.mdx`, where `<id>` is the
  module's id in `src/sc1/lib/syllabus.ts`. The syllabus is the single list of every
  module (written or not), its number, title and order; the course home, the module
  nav and the spaced-review picker all read it. Writing a module = adding its MDX
  file plus its question bank in `src/sc1/questions/<id>.ts` (register it in
  `questions/index.ts`).
- **Every module follows the seven steps** in `STEPS`, each wrapped in `<Step>`.
  Components find their module from the URL, so MDX tags never repeat it.
- **Math is rendered at build time.** MDX goes through remark-math + rehype-katex;
  question-bank strings go through `tex()` in `src/sc1/lib/tex.ts` before they are
  handed to an island. No KaTeX script ships to the browser, only its CSS and fonts.
- **Nothing is ever locked.** Progress lives in localStorage (`sc1:progress:v1`,
  `src/sc1/lib/progress.ts`) and only drives ticks, scores and "suggested next".
  The 80% quiz mark is advice. Don't add gating.
- **Sims are Svelte islands with no code shown to learners.** Physics goes in
  `src/sc1/lib/sims/*.ts` with vitest tests that pin the behaviour the lab text
  promises (e.g. `jtl.test.ts`: one quantum delivered at defaults, stalls at zero
  bias, latches when underdamped). If the lab text quotes a number, a test should
  hold it.
- A bound Svelte prop with a fallback can't be bound to `undefined`
  (`props_invalid_value`): give every quiz answer a `''` key before it renders.
- Building locally needs `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` set
  (any value) or /chips pages fail to prerender; same for vitest's recapRelay suite.
