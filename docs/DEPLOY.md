# How TechFlow actually gets deployed

Read this before touching production, or before wondering why `main`
doesn't look byte-identical to what's live.

## The short version

- **`main`** — the real, readable source of the app
  (`apps/techflow/src/index.html`). All functional work happens here.
  This is what should be live, and there is a known, tracked gap right
  now (see below) between this file and what actually is live.
- **`ui-redesign-2026-09`** — staging-only visual work. Never goes to
  production directly. Anything approved from here gets ported into
  `main` deliberately, one change at a time — never merged wholesale.
- **`prod-snapshot`** — a read-only mirror of exactly what's live,
  refreshed after every verified deploy. If you want to know what users
  are actually seeing right now, without prod access, read
  `snapshots/prod-live.html` on that branch. Never branch work off it.

## Why production isn't just "build main and push it"

Production (techflow.workstationconsulting.com) is not deployed by
building `main` and shipping the result. It's deployed by **patching the
live minified bytes directly** — fetching what's currently live, applying
a verified diff of only the intended change, and pushing that back.

This exists for a real reason: a fresh build of `main` at any point in
this project's history has differed from what was actually live by more
than whitespace — sometimes a hand-fixed color that never made it back
into source, sometimes (right now) entire staging features that
accidentally landed in `main`'s history. Building and shipping `main`
blind would ship whatever untracked drift happens to be sitting in it,
with no review.

### The deploy method, in outline

1. Fetch the current live file and confirm it's what you think it is.
2. Build the last commit that's known to match live, and build the new
   commit you want to ship, with the same pipeline.
3. Diff those two builds — this isolates *only* your intended change,
   not any pre-existing drift between source and live.
4. Replay that diff onto the live bytes (line-level, then a
   statement-level pass for the single-line minified JS block; anything
   that can't be placed exactly-and-uniquely is reported, never guessed).
5. Run the full verification battery on the result before it ships:
   every script block parses; no new undefined identifiers or CSS
   variables (checked with a real JS parser, not string matching); the
   things that must never move (Sentry config, the Supabase key,
   database write calls, billing references) are byte-identical to
   before; the app's own test suites pass against the *patched file*,
   not just the source; a real headless-Chromium load produces zero new
   console errors.
6. Deploy through the Vercel API (the usual git-push deploy path isn't
   available on this account), with a guard that refuses to run if live
   production has moved since step 1.
7. After deploying: fetch live again, confirm it's byte-identical to
   what was verified, re-run the test suites against the live bytes, and
   check Sentry for anything new.

The scripts that do this live in a session-scoped scratch folder (not
committed — they're tooling, not the product) and get regenerated each
time from the same method. The point is the method, not any one script.

## The current known gap (as of 2026-09-27)

`main`'s source still contains **two staging-only features that were
never deployed to production**, discovered and partly closed while
trying to make a fresh build of `main` reproduce live byte-for-byte. A
fresh build's `<style>` block went from 195 differing lines against live
down to 77 — a plain 11px-legibility-floor pass and a literal-color
token swap were reverted (see the commit that touches `--sb-text-dim`
and the one after it). What's left, deliberately untouched:

- **KPI sparklines / the dashboard-card redesign** for Live Room tiles
  (`.kpi-spark`, `.kpi-trend`, the `.kpi:has(.kpi-icon)` grid layout,
  and the JS that renders it in `renderLiveRoom` — `sparklineSvg`,
  `kpiTrendChip`, around index.html:10211–10322)
- **A "chart with aside" layout** on the KPI Dashboard, with its own JS
  (`kpiThroughputSummary`, around index.html:21943)
- A modal open/close animation rework (`.modal-bg`/`.modal-card`
  transition-based show/hide, plus a `close-btn` size change and a
  `prefers-reduced-motion` block) — CSS only, no JS dependency found,
  should be safe to fold into the same pass as the two above

None of this is live. All of it is real, working code — it was just
never meant to ship to production, and ended up committed to `main`
instead of staying only on the UI branch.

**Why the JS-linked parts weren't reverted in the same pass as the CSS
cleanup:** `renderLiveRoom` is the exact function edited live three
times on 2026-09-27 (Wait/Repair/Turnaround, the range filter). Ripping
sparkline markup and its CSS out together needs its own dedicated,
separately-verified pass — build, diff, verify, browser-test, deploy
check — not a rushed hand-patch bundled onto the end of an already long
session, which is exactly how this drift happened the first time.

Until it's done: **do not build `main` and deploy it directly.** Use the
patch-the-live-bytes method above for any production change, however
small.

## If you're setting up Vercel

The Production Branch setting (Vercel project → Settings → Git) should
point at a branch nobody pushes ordinary work to — not `main` — for
exactly the reason above. Until the drift is fully closed, an automatic
build-and-deploy from `main` would ship untested visual changes. Ask
whoever has Vercel access to confirm this is set before giving anyone
push access that Vercel recognizes.

## Running TechFlow on your own computer

```
node apps/techflow/serve-local.js
```

Then open http://localhost:5500. No install needed (Node only). It serves
`apps/techflow/src/index.html` straight from git and re-reads it on every
request, so saving an edit and refreshing shows it. To test *exactly what
users see*, pass a saved copy of the live file instead:
`node apps/techflow/serve-local.js path\to\live-copy.html`. The `prod-snapshot`
branch keeps one at `snapshots/prod-live.html`.

**The local copy uses the real database.** The database address and key are
built into the app, and there is one Supabase project shared by staging,
production and localhost. Anything saved from localhost is real and visible to
everyone. So:

- Test with an obviously fake serial and clinic (for example serial
  `OP155S999901`, clinic `ZZ TEST - DELETE ME`) and never on a customer's unit.
- Remove the test job afterwards with **Delete this job** at the bottom of its
  card (it is voided, not erased, so the audit trail stays), and undo any
  per-serial data you wrote with a one-line SQL `UPDATE` on that serial.
- Sentry ignores errors from localhost on purpose, so a local crash will not
  appear there; watch the browser console (F12) instead.

### Signing in on localhost

The sign-in email normally sends you to the *live* site, so a local session can
never finish. `serve-local.js` fixes that while serving (it rewrites the one
magic-link call in memory; the file on disk and the live site are untouched),
so the link returns to the address you opened. One-time setup in Supabase:
**Authentication → URL Configuration → Redirect URLs → add
`http://localhost:5500/**`**. Without it Supabase ignores the request and falls
back to the live site. Then: open localhost:5500, enter your allowed email,
click the link in the email (it now opens localhost), and the name picker
appears. Nothing about authentication or database access is relaxed; you are
still a real signed-in user choosing a name and PIN.
