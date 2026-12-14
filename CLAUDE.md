# TechFlow — project guide for Claude Code

Read this first. It is the operating manual for working on this repo safely. The product
docs (what the screens do, how staff use them) live in `docs/`; this file is about how to
change the code without breaking a live shop.

Last reviewed: 2026-11-01.

> **State on 2026-11-01. This block supersedes anything further down that disagrees.** Full detail: `docs/engineering/ENVIRONMENTS.md` (live vs staging, migrations, sign-in) and `docs/RELEASES.md` (every production release; what is staging-only).
> - **Migration 83 IS applied** in the live database (the ledger tables exist); section 11 below still says it is not. **Migration 84 is NOT applied.** 85, 86, 87 and 88 are applied.
> - **`ledger_settings.mirror` is `'on'`** in the live database (section 11 says no switch was flipped; that is out of date, and who changed it is not recorded). The mirror writes extra rows on every action.
> - **View-only accounts for outside people are live** (2026-10-28, migration 88, Team screen "View-only access"). Enforced in the database; see ENVIRONMENTS.md. A staff-only guard on `check_tech_pin` and `increment_refurb_count` is proposed, not applied.
> - **Database compute was raised from Nano to Micro on 2026-10-29** (disk IO budget ran low on working days). Watch the Disk IO balance at the end of each working day.
> - **Staging still shares the live database.** A separate staging project is planned (`tools/deploy/make_staging_db.js`); the access token cannot create projects, so it needs an organisation Owner or Administrator.
> - **Production:** file fingerprint `e124dfccf08a` (release 2026-12-14b, see docs/RELEASES.md), deployment `dpl_GZKJsvPsdev8pyeyqQaU7XjTFWBD` (previous, for rollback: `dpl_BVMopzbpXgWP3duxQrdiGn6f8rpS`). Still held back from production: the voided-billing-line export change (commit a449cce, needs Isaac/Amanda) and the Client History part filter. **Migration 101 (audit triggers) is applied.** Vercel needs a token that has been re-authenticated for the `workstation-consulting` team (company SSO is enforced); a plain personal token is refused with a 403.
> - **`main` is not the working branch yet.** Most October work sits on `fix/shock-count-percent-sign` (a historical name). `main` is behind it until the pull request in the repository-organisation change is merged. Merging does not deploy.
> - **Two scripts named below exist only in `scratchpad/` and are not in git** (`db_test_rts.js`, `make_flow_diagram.js`): they read a token out of an old file or a path in another project. Rewrite them on `tools/lib/env.js` if they are needed again. Newer real-database test to copy from: `tools/tests/db_test_external_viewer.js`.

---

## 1. What this is

TechFlow is the internal operations system for **SoftWave TRT**, a company that refurbishes
and repairs shockwave-therapy applicators. A clinic sends a unit in; it is checked in, worked
on by a technician, checked again before it goes out (Final QC), billed, and shipped.

- **Live, used all day by about 15 people.** There is no maintenance window. A broken deploy
  stops the shop.
- The whole front end is **one file**: `apps/techflow/src/index.html` (about 1.5 MB, vanilla
  JavaScript, no framework, no build step in the repo). Everything else is the database.
- **Supabase** is the backend (Postgres, auth, storage, realtime). **Vercel** hosts the file.
- **Staging and production share ONE Supabase database.** A test write on staging is a real
  write. Never test with a customer's unit; use an obviously fake serial and clinic.

People: **Tobiloba** (the developer you talk to; non-technical in database terms, relays what
the client says), **Isaac** (client lead, decides behaviour), **Amanda** (client, billing and
accounting), **Alexa** (looks clinics up for a living), **Leithan** (does Final QC), **Taylor**
(checks units in). Staff roster and roles are in the `users` table.

---

## 2. Hard rules (these have all been learned the hard way)

1. **Never deploy to production unless Tobiloba says to, for that specific push.** Permission
   to build or test is not permission to ship. Approval for one deploy does not carry to the next.
2. **Production is not built from any git commit.** It is patched live bytes (section 6).
   **Never push or deploy a fresh build of `main`.**
3. **Do not push to `origin/main` without asking.** The live Vercel project is git-linked to
   `main`. Git builds are blocked today ONLY because the commit author (Tobiloba) is not a member of the Vercel team. A commit by the team owner (Isaac) would NOT be blocked and would deploy a fresh, unpatched build of `main` to production. See `docs/engineering/ENVIRONMENTS.md` (hazard section). Until Vercel's production branch is changed, never merge or push to `main` with the owner's GitHub account.
4. **Never change data to make a number look better.** Do not void, merge, edit or delete other
   people's records unless named. Show the problem, hand the list to Isaac, let him decide.
5. **Nothing that changes the accounting/billing export without Isaac or Amanda signing off.**
6. **Never invent Electrical Safety readings. Never file a deviation in a real person's name.**
7. **Do not hard-code a person's name as a permission check.** Use capability flags (section 8).
8. **No UI redesign rides along with a functional change headed to production.**
9. **Check new logic against real production rows BEFORE shipping**, not after a bug report.
   Tobiloba is done with same-day live hotfixes.
10. **Tests must assert rules, not snapshots.** "Exactly 6 jobs close" broke a week later when a
    seventh replacement shipped. Assert the invariant.
11. **Everything lives on GitHub; nothing may exist only on the laptop.** Work on a feature branch, commit often,
    and push before ending any block of work and before and after every deploy: `node tools/backup-check.js` shows
    what is missing, `node tools/backup-check.js --push` pushes the current branch (it scans for secrets first and
    refuses to push `main`). "Git-ignored" means **not backed up**, so anything that matters is never left only in
    `scratchpad/`. A Stop hook enforces this. Say at the end of a reply whether the work is backed up. Secrets go in
    `tools/.env.local`, never in git (see `docs/engineering/SECRETS_AND_ACCESS.md`).
13. **Release gate (2026-11-25).** Before any production deploy run `node tools/release_gate.js` on the exact patched file: it runs the real-data tests behind every bug that has reached the shop (stock pile, Important List, Final QC, FAQ, dates, billing rows) plus `tools/tests/test_invariants_live.js` (no unit that left in the pile, no leaked stock record, no stuck assigned entry, red highlight, no YYYY-MM-DD). It writes `tools/deploy/.gate_ok`; the deploy scripts refuse to run without it (copy that check into every new deploy script). A bug found by a person gets a rule added to that invariants test or a new test the same day, so it cannot return. Every date shown to people is MM/DD/YYYY (the `usDatesIn` converter does it on screen; stored values stay ISO).
12. **Report everything you did, not only what was asked.** New files, settings, branches, pushes, anything run against
    the shared database, and anything you noticed on the way (unpushed work, a leaked secret, a stale doc) is
    reported in the same reply, plainly, with what you have and have not verified. Do not leave it for later.

14. **Any SQL for Tobiloba to run is pasted IN THE CHAT, in a code block, every time (standing rule; he has said it more than once).** A migration file in the repo is not enough: he runs SQL from the chat. Paste the full text of the migration and, separately, its rollback, in the same reply that mentions them. Never say "the SQL is in file X" without also pasting it.

---

## 3. Repository and branches

GitHub: `WorkstationConsulting/softwave-techflow`.

Full model: `docs/engineering/BRANCHING_AND_RELEASES.md` (GitHub flow). In short:

| Branch | Role |
|---|---|
| `main` | The readable source of truth. Changes arrive by pull request from short-lived branches (`feature/`, `fix/`, `chore/`, `docs/`), deleted after merging. Merging does **not** deploy. |
| `prod-snapshot` | Read-only mirror of the exact bytes that are live, one commit per deploy, tagged `prod-YYYY-MM-DD`. Never branch from it. |
| `feature/ui-redesign-v2` | Staging-only visual redesign. Never goes to production wholesale. |
| `archive/*` | Frozen history (`supabase-integration`, `dev`, the old staging branch). Read-only. |

Layout: `apps/techflow/src/index.html` (the app), `apps/techflow/supabase/migrations/*.sql`
(88 files, numbered `20260701000001` to `…0082+`, **applied manually**), `docs/` (guides),
`scratchpad/` (**gitignored**, tests and tooling, see section 9).

**Line endings: the source file uses CRLF.** Anything that reads it, edits it, or compares it
must preserve `\r\n` or the production patch pipeline will not match.

---

## 4. Environments

| Thing | Value |
|---|---|
| Production | `https://techflow.workstationconsulting.com` |
| Vercel team | `team_LqzcFNo18i6Yx56ytg42feYA` |
| **Live Vercel project** | `softwave-techflow`, `prj_xPYu3hlemwuumQ2TBn1aXO5Z5r9V` (serves the production domain) |
| Dormant Vercel project | `techflow`, `prj_KfFwWjmAPBZWzYVb4x4Rd3N7kSsT` (do not use; its deploys are blocked) |
| **Staging** | `https://softwave-techflow-staging.vercel.app` (a stable alias; re-point it at each new staging deployment) |
| Vercel root directory | `apps/techflow/src`, so API uploads must use paths like `apps/techflow/src/index.html` |
| Supabase project | `vqgdqjiobsxktkdalsgb` (shared by staging and production) |

Staging is behind Vercel SSO. Use the project's protection-bypass key (named "Isaac staging
preview access" in Vercel project settings) with
`?x-vercel-protection-bypass=<key>&x-vercel-set-bypass-cookie=true`. **Secrets are never put in
this file.** Keys and tokens are in the git-ignored scratch scripts and in Vercel/Supabase.

**Vercel plan is Hobby: git-triggered builds come back `BLOCKED`. Only API deploys work**
(the same call with `target: 'production'` or no target for a preview). That, not a missing
integration, is why git pushes never deploy.

**Headless Windows tooling that works here:** Edge at
`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` (headless screenshots),
Playwright with `chromium_headless_shell-1243` (real-browser tests).

---

## 5. Architecture in one page

**Auth is two-stage.** (1) The workstation signs in to Supabase (email link, Microsoft, or
password) which gives the JWT that row-level security checks. (2) The person then picks their
name and enters a personal password, verified server-side by the `check_tech_pin` RPC
(bcrypt). Everything is attributed to the person from stage 2, not the device.

**RLS:** every table is protected. 25 tables carry one `ALL` policy on `is_softwavetrt_user()`
(email ends `@softwavetrt.com`, plus one developer exception). `users` is read-only to the
client; writes go through `SECURITY DEFINER` RPCs (`admin_upsert_user`, `admin_set_user_pin`).

**Client state:** one global `APP` object. `APP.data.service` is a live cache of the working set
of service requests, kept fresh by one realtime channel (`service_requests_live`). Renderers
read the cache synchronously.

**The legacy shape adapter.** Renderers expect a flat "legacy" row (status as a display string,
technician as a name). `mapServiceRow` converts database rows into it. **`mapServiceRow` does
NOT copy the database `voided` flag**, see section 7.

**Key tables:** `service_requests` (the spine: one row per visit of one unit; 70+ columns),
`applicators` (serial catalogue), `billing_entries` (denormalised ledger, `UNIQUE(request_id)`,
created by DB triggers), `qc_events` (every QC pass/fail), `audit_log`, `users`, `customers`,
`stock_records` and the `current_stock_state` view, `recharge_generations`, `void_records`.

**Triggers that matter:** a `qc_events` insert with `is_final_pass` fires `auto_create_billing`;
`auto_create_billing_on_stock_or_mts` covers units that never reach QC. Business ids
(`SW-####`, `SRV-…`) are minted in the database, never by the client.

**Statuses** (`service_requests.status`): `needs_sorting`, `checked_in`, `in_progress`,
`pending_final_qc`, `shipped`, `stocked` (shown as **TRT Stock**), `to_mts`, `merged`,
`backlog`, `credit_hold`, `waiting_replacement`. `STATUS_TO_DB` / `STATUS_FROM_DB` translate.

**Shop day:** 5 pm US Eastern cut-off, weekends roll to Monday (`shopDayFromTs`,
`currentShopDay`, `SHOP_DAY_ENDS_HOUR`). Never use `new Date().toISOString().slice(0,10)` for
"today" (that is the UTC date). Use `nyDateFromTs` / `localDateStr`.

**Sentry** is configured in the head of the page (error-only, origin-filtered, 25 events per
session). Never touch it as a side effect. Test it with `Sentry.captureMessage`, not a thrown
console error (that is filtered on purpose).

---

## 6. How production actually gets deployed

Production is **patched, not rebuilt**, because a fresh build of the source has always differed
from what is live (hand-fixed styling, staging-only features that must not ship). The method:

1. Fetch the current live file; confirm it equals the file the previous deploy produced.
2. Build the **last-shipped commit** and the **new commit** with the same pipeline
   (`parse5` + `terser` with `mangle:false, compress:false` + `postcss`, checked with `acorn`).
3. **Discover** what changed between those two builds: changed and added functions by brace
   matching, plus markup/CSS edits by line diff of what is left.
4. **Completeness proof:** the edit list applied to the OLD build must reproduce the NEW build
   **byte for byte**, or the patcher refuses to write. Never skip this.
5. Replay the same edits onto the live bytes. Every edit must match **exactly once**. Where
   production carries its own drift, the script stops rather than guess.
6. Verify the patched file: every script block parses; every `onclick="fn()"` names a real
   function; Sentry, the Supabase key and every database write call are unchanged; real
   Chromium loads it with no new console errors; the new behaviour works on real data.
7. Deploy through the Vercel API with `target: 'production'`, with a guard that **aborts if live
   production has moved** since step 1. Afterwards fetch the live site and require it to be
   byte-identical to the verified file.
8. Always prepare the rollback first: re-point the domain alias at the previous deployment id.
   It deletes nothing.

The scripts that do this (`build_generic.js`, `assemble2.js`, `stm_diff.js`, `verify_static.js`, `verify_browser.js`,
and every `make_*`, `deploy_prod_*`, `rollback_prod_*` ever used) are committed in `tools/deploy/`
(older ones in `tools/deploy/history/`). The step-by-step guide is `docs/engineering/DEPLOYMENT.md`.
**Claude's session may be blocked from running a production deploy.** If so, prepare
everything, then hand Tobiloba the exact two-line command to run himself, and verify afterwards
from the outside (fetch the live URL; run the checks against it).

Staging deploys are the same API call without `target`, then re-point the staging alias.

**What the live file actually is (found 2026-10-05):** the readable source with CSS comments stripped (postcss) and only the main inline `<script>` minified by terser (`mangle:false, compress:false`); everything else, including HTML comments, is untouched. No commit matches it exactly. The proven way to build the production file is: new build minus anything deliberately held back, after checking that no statement or line on live is unique (see `scratchpad/prodpatch/provenance*.js`), then compare a real export from live vs the patched file. Production ships ONE file, `index.html`.

---

## 7. Known traps in this codebase (each one has already caused a real bug)

- **The 1,000-row silent cap.** The server returns at most 1,000 rows per request and reports
  no error. `.limit(3000)` returns 1,000. Use `fetchAllRows(() => query)` for anything that can
  grow. **Still uncapped and growing, in order of urgency:** `billing_entries` (759 now, passes
  1,000 around **2026-10-20**; tracking numbers and ship dates would silently go blank),
  `recharge_generations` (about Nov 4), `qc_events` (about Nov 9), and the Audit Log screen's
  filtered view (month filter shows at most 1,000; September alone has 5,000+).
- **The id-list limit.** `refreshServiceData` sends every request id in one URL. The server
  accepts roughly 3,000 and fails at 4,000 (about 83 days away). Chunk it.
- **`!r.voided` does nothing on mapped rows.** `mapServiceRow` only changes `status` to
  `'Voided'`. Use `historyIsLive(r)` (`!r.voided && r.status !== 'Voided'`). Fixed in Client
  History only. Still wrong in: `replacementSnNeedsElecBackfill`, `lookupClinicMatches`,
  `techActivityRowsFor`, `applyFinalQcSerialTypo`, `trtStockUsedFor`, `replacementJobFor`,
  `renderMyHistory`, `renderMyHeldTab`, `renderAdminTechViewJobs` (about 219 serials get a false
  clash on the serial-typo fix; 64 clinics show voided rows in Lookup).
- **"Shipped" does not mean it left.** The app sets `shipped` by itself when a TRT Stock unit's
  internal service completes ("Internal TRT Stock service complete (auto-billed, no Final QC
  required)", 80+ times). Proof a unit left is a **tracking number or a Scan to Ship
  confirmation**. `replacementAlreadyShipped` requires it.
- **A ticket hidden from Final QC (found 2026-10-05, OP155S008136 New Orleans Saints).** `replacementAlreadyShipped` hid a replacement ticket because the same serial had shipped on another ticket three days EARLIER. A shipment from before the ticket existed is not proof its replacement left; the rule now ignores it. `scratchpad/test_hidden_final_qc.js` asserts the rules on real rows (nothing Pending Final QC is hidden without being listed in the on-screen notice; no ticket is hidden by an older shipment) and fails on the old code. Run it after ANY change to the Final QC list filters (`list_final_qc`, `isStockServiceJob`, `fulfilledUnderReplacementIds`, `replacementAlreadyShipped`).
- **`replacementJobFor` / `isStockServiceJob`** are load-bearing: a stock unit worked for a
  clinic creates TWO records under the clinic's name. Trace relationships through
  `outgoing_service_job_id`, never by guessing serials. Auto-merge was wrongly merging these
  (43 records); it is disabled.
- **Merged is not voided.** Merged TRT Stock work must stay visible in history.
- **TRT Stock naming.** The green button decides TRT Stock vs Final QC from the clinic name
  (`clinicIsTrtStock`). Grabbing from the stock pile now renames the unit to `TRT Stock`
  (`grab_from_stock`); 21 units already in the pile still carry clinic names until grabbed.
- **Escaping.** `mapServiceRow` already HTML-escapes clinic, doctor, notes, technician and shock
  fields. Do not escape them again; do escape `app_sn`, `work_done`, dates and anything else.
  A value inside an `onclick="f('…')"` needs `jsAttr()`, not just `escapeHtml`.
- **Browsers restore checkbox state on reload.** `scanShipOtherCarrier` needs
  `autocomplete="off"`, or barcode scanning silently stops.
- **PostgreSQL overloads, not replaces.** Migration 82 created a second `admin_upsert_user`
  instead of replacing the first. The old 10-parameter version still exists; drop it.
- **Clinic names are free text.** `customers` has 7 rows against 1,000+ jobs. Email is only
  reliable when the customer name matches the row's clinic (`historyClinicEmail`). The same
  clinic appears under several spellings.
- **Two clinic names are stored with a literal `&amp;`** ("Solutions Acupuncture &amp;
  Naturopathic", "Symmetry Chiropractic &amp; Acupuncture"). Fixing it touches billing: ask first.
- **A comment containing the text `<style>`** fools naive regexes over the HTML (it swallowed
  the `:root` colour tokens in a test harness). Use the first `<style>` match only.
- **Shell quoting.** Backslashes and backticks inside `node -e "…"` through Bash get mangled
  (regexes, `\n`, `\u2014`). Write a script file with the Write tool instead.
- **Tests that pass while the bug is live.** Asserting "an email is shown" cannot tell right
  from wrong. Recompute expected values independently (see `test_data_verified.js`).

---

## 8. Business rules

- **Final QC** (Isaac's definition): a check on the units we worked on before they go out. The
  person doing it (Leithan) also does the **electrical safety test** whose readings go on the
  recharge sheet, because the paper sheets are not kept on site. Do not remove or bypass that
  step. The queue number is mostly real backlog: about 36 jobs enter and about 28 leave per
  working day. Stock-only work (RETURN TO STOCK, CHECKED/CLEANED) does not go out to a client but
  **passing it is how it gets billed**; do not remove it from the queue without the existing
  auto-complete-as-TRT-Stock path.
- **Backlog:** Current = Checked In + TRT Stock + Needs Sorting + Credit Hold. Customer Backlog =
  Checked In only. Total = Checked In + TRT Stock not yet refurbed + Needs Sorting.
- **Timings** are in business days: Wait = check-in to grabbed; Repair = grabbed to work
  completed; Turnaround = check-in to work completed. The Live Room "Avg Turn Around" tile is a
  different measure (dock-in to ship date, last 90 days, calendar days).
- **First Pass Yield** = shipped without ever failing Final QC / all QC'd.
- **Billing type** (`auto_create_billing`): clinic `TRT Stock` → `TRT_STOCK_SERVICE`;
  REPLACEMENT / REPAIR-REPLACEMENT / REPLACEMENT FOR APP NOT HERE → `CUSTOMER_REPLACEMENT`;
  UPGRADE TO… → `CUSTOMER_UPGRADE`; NEW APP → `CUSTOMER_NEW_APP`; otherwise `CUSTOMER_SERVICE`.
  TRT Stock lines are billed at $0 (traceability, not revenue).
- **Permissions are capabilities, not names.** `users.can_stage_ship`, `can_final_qc`,
  `can_room_qc`, `can_triage_ready_queue`, `view_only`, plus `role` (admin, tech, billing, cs).
  Shipping uses `isShippingOnly(user)`. **No check in the page tests for a person's name any more (2026-11-15).** The check-in desk follows `can_triage_ready_queue`, Final QC follows `can_final_qc` and role, and the two jobs that belong to a position (the missing-export reminder `audit_export`, complaint tickets `ticket_owner`) follow `users.duties` (migration 97, written, NOT applied; until it is run the previous holders keep them). `tools/tests/test_duties.js` fails if a name check comes back.

---

## 9. Testing

The suite lives in `tools/tests/test_*.js` (committed; run it with `node tools/tests/run_suite.js`). Each test extracts
real functions from `index.html` by name and runs them on **live production rows** read through
the Supabase management API. Tokens come from `tools/.env.local` through `tools/lib/env.js` (never a literal in
a script). `scratchpad/` is the private, git-ignored place for throwaway one-off scripts only; if you use one twice,
tidy it into `tools/`. Guide: `docs/engineering/TESTING.md`.

- `test_data_verified.js` recomputes every Client History cell independently and compares.
- `test_final_qc_shipped.js`, `test_grab_from_stock.js`, `test_search_history_wiring.js`,
  `test_master_history.js`, `test_history_warehouse.js` cover the recent work.
- A run of everything should show **12 pre-existing failures** (stale tests from earlier
  sessions: `test_client_history_bug`, `test_design_updates`, `test_ftq_done_count`, `test_isaac`,
  `test_isaac6/7/8`, `test_item11`, `test_notes`, `test_ready_queue_in_history`,
  `test_trt_usedfor_onpatched`, `test_trt_usedfor_safety`). A 13th failure is yours.
- To verify visually: render the real panel with the real CSS in headless Edge and read the
  screenshot, and check computed styles. Do not trust a test page whose colours did not resolve.
- Before shipping, run the real-browser checks against the **patched production file**, not just
  the source.
- **Whole-site audit (2026-10-12, after `openDrawer` crashed every Edit User / Add Team Member panel for two weeks):**
  `scratchpad/audit/` holds `audit_screens.js` (opens all 18 screens as admin, tech, billing and cs on real rows, writes
  blocked), `audit_clicks.js` (clicks EVERY inline button and link, about 1,350, and lists each that throws; run it on the
  patched production file too, `node audit_clicks.js <file>`), `audit_data.js` (read-only database and data health:
  row limits, duplicate functions, functions anon can run, duplicate open jobs, orphan billing) and an ESLint `no-undef` /
  `no-use-before-define` pass over the extracted main script. **Run `audit_clicks.js` and the ESLint pass before every deploy;
  the expected result is zero throws and zero `no-undef`.** The click audit on the pre-fix live file flagged the password
  bug, so it is the check that would have caught it.

---

## 10. How to work with Tobiloba

- He is not a database person and is relaying a client. Explain in plain words, say what is and
  is not live, and give exact copy-paste commands for anything he must run.
- When he asks for a message for Isaac: plain text, no checkboxes or tables, no "AI" phrasing,
  specific and honest about what was wrong.
- Say what you have **not** verified (for example you cannot log in as a user).
- If a request is ambiguous or the client contradicted themselves, say so and confirm before
  coding. If you find a problem with a request, say it briefly and still deliver.
- Be efficient with tokens when asked.

---

## 11. Open items (as of 2026-10-03)

1. **Billing and QC-event load past 1,000 rows: FIXED on staging 2026-10-05, not in production yet.**
   `fetchByIdChunks` loads them in chunks of 300 ids, each paged. `scratchpad/test_row_cap.js` imitates the
   server's silent cap and id-list limit and fails on the old code (1,000 of 2,600 keep their tracking
   number). Still open: the Audit Log screen's filtered view (month filter shows at most 1,000).
   `recharge_generations` history is deliberately the newest 100.
2. **Voided-record filters** in the older functions listed in section 7.
3. **TRT Stock grab rename** (`5881d56`): built, verified on the patched production file, **not
   yet deployed** at the time of writing. Check whether it is live before assuming.
4. **Final QC queue growth.** Proposed: show age (new vs waiting), route stock-only jobs through
   the existing auto-complete path (needs Isaac and Amanda), and give Isaac the list of 35 jobs
   waiting 8+ days with nothing later shipped, to confirm one by one.
5. **Isaac's incoming/outgoing serial request** (N/A checkbox on incoming, "same as incoming"
   on outgoing): not built; needs his answer on which form. 19 records currently have a
   replacement serial equal to the incoming one.
6. Drop the duplicate `admin_upsert_user` overload; run
   `UPDATE users SET can_stage_ship=false WHERE name='Workstation Consulting'` (inactive account).
7. Replace name-based permission checks with capability flags.
8. Data to hand to Isaac, not to fix: the `&amp;` clinic names; 3 test records still live and
   counted as shipped; 1 unvoided test billing row; 2 serials open in two jobs at once
   (`OP155S005672`, `OP155S005961`); 36 jobs 14+ days in Final QC; 5 tracking numbers recorded
   against different clinics.
9. Master spreadsheet sheets with no TechFlow equivalent (Loaners, Devices, Cartridges, Portal
   Payments, Refurb Discounts, Upgrades): new features, not adjustments.
10. `docs/DEPLOY.md` and `docs/CLAUDE_CONTEXT.md` are out of date (see below).
11. **Isaac's 2026-10-03 call** (raw transcript: `docs/calls/2026-10-03-isaac-call-transcript.md`).
    Built on the staging branch, **staging only, not in production**:
    - A stock unit used for a clinic's replacement now *displays* as `TRT Stock`, "used for
      replacement for <clinic>", status "Used for replacement" (Client History, CSV, My History).
      Display only: the stored name is untouched, because shipping, Final QC routing and billing
      read it. 149 of 158 such units are stored under the clinic's name by design (see
      `existing replacement` code near `Ship serviced stock as replacement`).
    - Units in the TRT Stock pile read `TRT Stock`, with "Came from <clinic>" (`stockPileClinicHtml`).
    - "Waiting for Replacement": 16 of 16 jobs are really `REPAIR-SENT TO MTS` (waiting for the
      vendor to send the unit back). `waitingReason` / `waitingSummary` say why each is waiting and
      give both lists the same numbers. The two lists are different statuses (`Waiting for
      Replacement` vs `Backlog`); that is why they showed 4 and 6.
    - Lookup shows every record for a serial, including when it went out as a replacement.
    - Scan to Ship lists show the unit that physically ships (`shipSerialHtml`): 90 replacement
      rows used to read "No serial".
    **Migration 83 (`serial_ledger_and_replacement_obligations`, + `_ROLLBACK.sql`) is written and tested but NOT applied**
    (DDL is blocked for Claude; Tobiloba runs it). Purely additive: no trigger on, and no foreign key into, any existing
    table. It adds an append-only serial ledger, stock episodes, replacement obligations/assignments, serial-scoped QC
    cycles, shipments, accounting activity (never an invented amount), idempotency + outbox, mapping/quarantine, derived
    views, strict commands (`serial_move`, `rep_*`, `qc_*`, `ship_*`, `acct_*`), and "observe" commands for the live
    screens (`serial_observe`, `rep_observe_assignment`, `ship_observe_out`: record the fact, never refuse for business
    reasons). SQLSTATEs: RP403 not permitted, RP404 not found, RP409 conflict, RP422 not allowed. Every command names a
    person (`p_actor`) and `_require()` checks capability flags from `users` (never names). Per-key advisory locks make
    simultaneous retries return the saved answer. Backfills are dry-run unless told `true`.
    In the app (all behind `ledgerFlagOn()` = `?ledger=1`, or the shop-wide `ledger_settings.mirror = 'on'`): a best-effort
    **mirror** wrapped around `api()` (never awaited, never throws, failures only in `window.__ledgerLog`); an admin-only
    **Replacements** screen with buttons for every strict command; read-only strips on Lookup, Client History and both
    waiting lists. Flag off = none of it runs.
    Tests: `apps/techflow/supabase/tests/ledger/` (T01-T32 on PGlite, plus real-Postgres simultaneous transactions;
    `npm install && npm test`). Browser tests (mirror, Replacements, strips, call-vs-signature contract) are in
    `scratchpad/`. Hand-run scripts and the full step-by-step guide with an honest done / not-done list: `docs/ledger/`.
    **Migration 84 (`ledger_flow_switches`, + `_ROLLBACK.sql`; needs 83; roll back 84 first) holds every change to how the shop
    runs, each behind a `ledger_settings` switch whose default is TODAY's behaviour:** `billing_source` qc|service (service = billing line
    created when work is done, as WAITING_FINAL_QC/PENDING, made READY/PASSED by the Final QC pass; the app's export now treats only
    READY/EXPORTED lines as billable via `billingLineReady`, so DO NOT flip it until that app change is on production),
    `service_gate` off|log|enforce (server-side REPAIR/REFURB required fields, mirrors the form), `verify_identity` off|on
    (`ledger_session_start` proves the person typed their own password; checked in `_require`), `mirror` off|on (shop-wide recording).
    It also adds the electrical-safety policy table `qc_requirements` (seeded * = REQUIRED = what Final QC does today; the policy wins over
    any request), clinic number resolution (`resolve_clinic`, exact or reviewed alias only), `serial_aliases` + `quarantine_resolve`
    (reviewed, never auto-merged), and `shadow_differences()` (old screens vs ledger). The migration REPLACES the live
    `auto_create_billing()`; its rollback restores the live text exactly (verified character for character).
    Tests: `apps/techflow/supabase/tests/ledger/` (`npm install && npm test`): T01-T32 on PGlite, real simultaneous transactions on a
    real PostgreSQL 18, and `test_flow_switches.js` which builds a replica of the REAL schema from the repo migrations (exclude
    *_ROLLBACK.sql!) and requires 84-with-defaults to behave identically to the original. Browser tests (mirror, Replacements,
    strips, chips, call-vs-signature contract) are in `scratchpad/`. Hand-run SQL, the step-by-step guide and the plain message
    to Isaac listing every flow change: `docs/ledger/`. The embedded Postgres tests can leave a `postgres.exe`; `replica.js`
    `stopOrphans()` clears it.
    NOT done: a production deploy of any of it (Tobiloba only), flipping any switch on the shared DB, retiring the old lists (wait for
    `shadow_differences()` to reach zero with the mirror on), the electrical-safety exemption list (Isaac to say which models).
    Do the baseline backfill BEFORE turning the mirror on for everyone.
    Real-data traps found while dry-running (do not re-learn): `replacement_sn = app_sn` is the normal REPLACEMENT FOR APP
    NOT HERE shape, not a fault; `OE050` is a real serial prefix; "Not here clinic" and "Tradeshow - ALEX" are not clinics
    a unit "came from". The embedded Postgres test can leave a `postgres.exe` on port 54329: stop it before rerunning.
    Not touched on purpose: how replacement units are renamed at assignment time (shipping, Final QC routing and billing
    depend on it).
12. **Isaac's 2026-10-04 call** (staging branch `ui-redesign-2026-10`, NOT in production). Clinic job + Work Done RETURN TO STOCK now has a
    **Complete service** button: `saveInlineUpdate` saves, then api `complete_return_to_stock` moves the unit to TRT Stock (renamed, status
    stocked; the migration-79 trigger bills it READY / TRT_STOCK_SERVICE), no Final QC. A replacement serial must be in TRT Stock
    (`trtStockSerialSet`, datalist autofill) and its App Type is derived from the unit (the server only claims the replacement job when it has
    one). "Outgoing unit goes to" Same/Different clinic (`destName` in update_status). `historyWhereNow` reads the unit's newest record, so a
    unit shipped as a replacement shows the clinic, not "In TRT Stock". Client History notes are two columns; My Work opens on a full Summary
    page (`setMwMode`, remembered per sign-in). Tests: `scratchpad/test_complete_service.js` (writes stubbed), `scratchpad/db_test_rts.js`
    (fake unit, cleans up). **Never run `sed -i` on index.html: the Windows sed strips the CRLF line endings.** Friday 2026-10-02: 32 jobs
    completed, 22 still in Final QC with no billing line (billing is created at the QC pass; migration 84 `billing_source=service` is the fix,
    unapplied), all 177 TRT_STOCK_SERVICE lines READY. Isaac's answers 2026-10-05: a replacement not in TRT Stock is BLOCKED (add it as a
    service / log it first); the returned unit just goes to TRT Stock ($0); the same Complete service treatment applies to **Sent to MTS**
    (button text, in-stock rule, outgoing clinic). NOT done, needs Amanda: renaming the 19 pile units that still carry a clinic name
    (2 of them, Acru Health La Mesa, were billed CUSTOMER_SERVICE under the clinic; 3 have no billing line) and the triage "sort to TRT
    Stock" path (`sortTriageRow` dest `RTS`), which still bills under the clinic name; renaming there would change billing.
    "Don't Have It Yet" on a clinic's RETURN TO STOCK / REPLACEMENT / REPAIR-REPLACEMENT unit with no replacement serial (Isaac 2026-10-05):
    pop-up "Being sent to TRT Stock. It will be replaced upon call or availability.", then the unit goes to TRT Stock with the note
    "Returned to TRT Stock from <clinic> · replacement pending"; NO new Waiting list (Alexa and Kevin track it in the Important Spreadsheet
    when the clinic calls). Sent to MTS keeps the old Waiting for Replacement behaviour. `stockPileClinicHtml` reads the note for "Came from".
    **Billing line of a returned unit** stays under the CLINIC (billing_entries.clinic_name/swid, replacement serial or "No replacement yet");
    the service record is TRT Stock. Export and Billing Log read `bill_clinic` (`returnedUnitBillClinic`). Line type kept TRT_STOCK_SERVICE ($0):
    whether the clinic is charged is an open question for Isaac/Amanda.
    **Electrical safety rule (Isaac 2026-10-05):** plain TRT Stock work (REFURB/REPAIR-REFURB too) is billed when the tech finishes and NEVER goes
    to Final QC (`complete_internal_stock`, `needsElecSafetyInternal = false`; the 2026-09-11 routing is retired; `scratchpad/test_internal_refurb.js`).
    ES is asked only when the unit goes out to a clinic as a replacement AND the work was a refurb AND the serial's recharge sheet has no ES
    readings (`replacementSnNeedsElecBackfill` + the replacement auto-pass check). The 7 TRT-stock-named refurbs already sitting in Final QC were
    not touched. Flow diagram for Isaac: Desktop\TechFlow flow diagram (`scratchpad/make_flow_diagram.js`).
    **Ledger UI hidden (2026-10-05 call):** `ledgerUiOn()` returns false, so the Replacements preview, the Lookup "Where this unit is now" box, the chips
    and the Client History strip never render, even in a browser with `?ledger=1` (the quiet recording is untouched). "Where it is now" comes from the
    unit's newest record: "Assigned to <clinic>". Client History VLOOKUP by clinic/doctor/SWID now searches the JOB records (the customers table has
    only a handful of clinics) and clinic/doctor match part of a name; App SN stays exact. Test: `scratchpad/test_call_fixes.js`.
    **Pending, needs Tobiloba:** moving 5 TRT-stock refurbs out of Final QC (SW-2504, 2654, 2806, 2944, 3112) was blocked for Claude; SQL was handed over.
    Not to move: SW-2545, 2977, 3005 (already shipped out as replacements) and SW-2553 (unit already in stock as SW-2941).

---

## 12. Docs map

`docs/DEPLOY.md` (deploy method; its claim that git-push deploys "aren't available" is
misleading, see section 4), `docs/TECHFLOW_HANDBOOK.md` (newest full handbook),
`docs/CLAUDE_CONTEXT.md` (**old, from June 2026, do not trust**), `GOLIVE_GUIDE.md`,
`QUICK_OPERATIONS_MANUAL.md`, `STAFF_FAQ.md`, `TECHNICIAN_WORK_DONE_GUIDE.md` (+ quick
reference), `WORK_DONE_FLOW_AUDIT.md`, `WORK_DONE_MIGRATION_PLAN.md`, `LIVE_ROOM_KPI_FORMULAS.md`,
`BILLING_SHEET_SYNC_GUIDE.md`, `PDF_GENERATION_GUIDE.md`, `RECHARGE_BRIEF.md` (**describes a
Recharge Sheet design that does not match the app; read the code**), and
`apps/techflow/supabase/migrations/README.md`.

**Complete service must still send the replacement to Final QC (found 2026-10-06, Lawson OP155003433).** The Complete service button on a clinic's RETURN TO STOCK job moves the
returned unit to TRT Stock with no Final QC, but the replacement going to the clinic still has to be passed and shipped by Leithan. `makeReplacementFinalQcEntry` (called from
`complete_return_to_stock`) now creates that record: Pending Final QC, "REPLACEMENT FOR APP NOT HERE", under the replacement serial, once only. Test: `scratchpad/test_rts_replacement_qc.js`.
NOT done on purpose: Sent to MTS with a replacement. That job is already billed as a customer service line when it is sent, so a replacement record that gets passed would bill the clinic a second
time (Thrive OP155S003202). Amanda decides first. 7 jobs sent to MTS or returned have a replacement with no Final QC pass and no tracking: ask Isaac which are still in the building.

**Replacement billing model (Isaac, final, 2026-10-07 evening; supersedes his earlier same-day message).** The ORIGINAL clinic service row is the billable row and carries both serials (App SN = the clinic's unit, Replacement SN = the unit we gave).
A replacement is fulfillment, not work performed: Final QC follows the outgoing Replacement SN (clinic first) and passing it must NOT create another clinic charge. A separate TRT Stock row exists only when real work was done on that stock serial.
Built: `complete_return_to_stock` bills the clinic's row as CUSTOMER_SERVICE; `makeReplacementFinalQcEntry` pre-inserts the fulfillment record's billing line as WAITING_FINAL_QC/PENDING (the pass trigger is ON CONFLICT DO NOTHING, so no READY charge appears; the line still carries tracking and the scan);
`mtsReplacementFulfillment` does the same for Sent to MTS jobs from now on. The 24 jobs already at MTS are NOT touched. NOT built: stopping the stock-unit claim from creating a stock row merely because a unit was selected as the replacement.
Tests: `scratchpad/test_rts_replacement_qc.js`, `test_mts_fulfillment.js`. "Where is the unit now" says where (e.g. "In Active Jobs"), never who (`openJobWhere`).

---

## 13. How it fits together, and why things changed (plain English, for Tobiloba)

Add an entry here for every change: what, why, how we know it works.

### The parts

| Part | What it does | Who uses it | Saves to |
|---|---|---|---|
| Sign-in | Workstation login, then your own name and password | Everyone | `users` |
| Intake and sorting | Logs a unit as it arrives | Taylor | `service_requests` (one row per visit) |
| Bench work | Claim a job, record the work | Technicians | the same row |
| Final QC | Pass or fail, electrical safety | Leithan | `qc_events` |
| Stock | Spare units, replacements | Techs, shipping | `stock_records` |
| Billing and shipping | Billing line, tracking number | Billing, shipping | `billing_entries` |
| Recharge sheets | Readings per serial | Techs, Final QC | `recharge_generations` |
| History and reports | Lookup, KPIs, Live Room, audit log | Office, admins | mostly reads; `audit_log` |

`service_requests` is the spine; most other parts point to its `request_id`. Statuses in the database also include `waiting_carts` and `out_of_order`, which section 5 does not list.

**Example (OP155S007802, Maui Spine & Pain):** checked in 12/10/2026, sorted, claimed and sent to Final QC 12/11/2026, passed at 4:07 PM, and the database created the billing line at the same moment.

### Why a clinic cannot be billed twice for one visit
`billing_entries` has `UNIQUE (request_id)` and `auto_create_billing` inserts with `ON CONFLICT (request_id) DO NOTHING` (checked in the live database 12/13/2026: no duplicates, although two jobs have two final-pass QC events). It is one line per **visit**: a unit that comes back gets a new row and can be billed again.

### Changes

**12/13/2026, stale-save guard (branch `fix/stale-save-guard`, NOT deployed).**
- **Problem:** saving a job checked only that it was not voided. A form opened before someone else moved the job could move it back. Found by reading the code; no confirmed real case (the audit log cannot tell an overwrite from a normal button).
- **Change:** each open form remembers the status it was drawn with (`SHOWN_STATUS`). `api('update_status')` compares it with the database before writing anything, and the write itself repeats the check. A refused save says "Not saved" and refreshes. Two buttons that claimed success after a refusal now stop.
- **Why not just compare with the app's cached copy:** live updates change that copy under an open form.
- **What it does not cover:** two people editing different fields while the status stays the same (that needs a version number per row). The other save actions have their own status checks or none; not reviewed here.
- **How we know:** `tools/tests/test_stale_save.js` runs the real save on a stand-in database: three out-of-date cases are refused and a normal save works; the old code fails the same test.

### Billing and shipping (checked 12/13/2026)
- **A line is created by the database**, when Final QC passes (`auto_create_billing`) or when a job moves to stock or MTS (`auto_create_billing_on_stock_or_mts`).
- **Shipping has two steps:** a tracking number is entered (written to the billing line, then the job is set to shipped, as two separate writes), then Scan to Ship confirms it physically left.
- **No-charge replacement lines:** the unit we send as a replacement gets its own line, kept as `WAITING_FINAL_QC`, so it can carry tracking and the scan without a second charge. The screen reads "Replacement, no charge".
- **Open question for Amanda:** the accounting export still shows those rows as `READY` (any shipped job does) and has no charge column, so 32 units appear on two READY rows. Example: 307 Chiropractic Health Center, OP155001883 and replacement OP15500731. Not changed: an export change needs sign-off (rule 5).

**12/14/2026, unit history inside Active Jobs (branch `feature/active-jobs-history`, NOT deployed).**
- **What:** each job card with a complete serial has a **History** button that opens the unit's history under the card's header (Isaac 12/10/2026). It only reads.
- **How:** `serialHistoryBodyHtml` builds the content for both the panel and the existing serial pop-up, so the two cannot differ. `toggleJobHistory` opens and closes it.
- **The part that could break:** Active Jobs redraws itself on every live update. An open panel is moved onto the new card as it is, the same way the half-typed form is preserved. A corrected serial starts closed.
- **How we know:** `tools/tests/test_active_job_history.js` draws the real screen on real rows with writes recorded (none happen).

**12/14/2026, filter styling (same branch, its own commit, NOT deployed).** KPI app types are one rounded track like the period control (the checkboxes are still there, hidden, so keyboard and screen readers work). Client History search is a plain magnifier until used and sits on the same line as the chips; the date range and part list match the chips. Styling and markup only. Release it separately from functional changes (rule 8).

**12/14/2026, correct a provider form link from Client History (same branch, NOT deployed).**
- **Why:** a wrong form link showed on a unit that had already shipped, and nothing let an admin fix it.
- **What:** admins (not view-only) have a pencil in the Provider Form column. Review, then confirm. Grid View is removed.
- **What is saved:** the job's `provider_form_link`, a `correction_records` row with the exact old and new value, and an audit line. No database change.
- **Safety:** the write happens only if the record still holds the link that was shown; if the correction record cannot be written the old link is put back. A link-only edit creates no billing line (checked the triggers).
- **Limit:** admin-only is enforced by the screen, not the database (same as the other admin actions).
- **How we know:** `tools/tests/test_provider_form_fix.js`.

**12/14/2026, provider form pencil no longer widens the column (release branch).**
- **Problem:** the wider admin column pushed the Recharge PDF column off the history sheet at 1600px. Found by comparing the live file and the release file on the same records.
- **Change:** the column keeps its old width; the pencil drops under the Form button if there is no room.
- **How we know:** 168 searches give the same screen text on live and the release file; the provider form test passes (pencil fully visible).

**12/14/2026, release 2026-12-14a deployed.** Live equals the tested file byte for byte. The export-fix commit was reverted on `release/2026-12-14` so billing export code is unchanged. Open for Amanda: Creative Wellness, replacement OP155S003072 shows as billable although the original job (OP155S003417, sent to MTS) is already billable.

**12/14/2026, West Texas Important List entry (one data fix, no code).**
- **Problem:** the entry had only "OP155S" for a serial, so it followed the clinic's newest job and jumped from the shipped replacement OP155S008635 to the new check-in OP155S006982.
- **Change:** serial on entry ALT-0131 set to OP155S008635 (was OP155S). Nothing else touched.
- **How we know:** the app's own matching code on the real rows followed 006982 before and the shipped 008635 job after.
- **Still open:** any entry with a partial serial can jump the same way; a code fix is not built.

**12/14/2026, a "not here" Important List entry no longer jumps to an arriving or older unit (deployed, release 2026-12-14b).**
- **Problem:** an entry with a partial serial followed the clinic's newest job, and claiming that unit could write its serial onto the entry. Found on West Texas; the same had happened on 8 more entries, and Harold Meinzer's was tied to a September unit.
- **Change:** importantJobFor / importantAlertFor skip, for not-here entries, ordinary arrivals and units already in the shop before the entry (unless something is sent on them, from stock, made from the list, or booked by the technician).
- **How we know:** old and new matching run over all 117 real entries: 9 change, each checked; test_important_clinic_job and test_important_link_job hold the rules and fail on the current live file.

**12/14/2026, Active Jobs history is a side panel (branch `feature/history-side-panel`, staging only, NOT on production).**
- **Why:** a mock-up of the layout wanted: last service, part replacement history, earlier service, beside the job form.
- **Change:** the History button opens the panel on the right (below on narrow screens). The current job is left out. System-written notes are hidden; technicians' words are not rewritten. Both electrode spellings count together. "Full history" opens the old pop-up.
- **How we know:** test_active_job_history recounts records and parts from the raw rows for every open and busy serial.

**12/14/2026, the history opens by itself; softer look (branch `feature/history-side-panel`, staging only, NOT on production).**
- **Change:** Active Jobs arrives with one job card open and its history beside it; the panel follows whichever card is open. A card someone closes stays closed; a hidden panel stays hidden (remembered per computer). A unit never seen before shows "No earlier record" instead of a panel. Narrow screens (1100px and under) wait for the History button. Each visit in the panel lists its own parts.
- **Look (whole site):** iPhone type (San Francisco on Apple devices, Inter elsewhere, serials and inputs no longer monospaced), rounder corners, softer shadows; the job form is tighter so the parts list is in view.
- **How we know:** `tools/tests/test_active_job_history.js` (open/close/hide rules, 43 real serials, redraw while typing), no undefined names, screenshots light, dark, 1280 and narrow plus other screens. Full suite and click audit NOT run.

**12/14/2026, history panel in iPhone list style (staging only).** Grouped cards under section headers, label and value rows, earlier visits in one list that opens in place (chevron right, then down), counts as grey text instead of blue pills. Also fixed gaps around hyphens across the site (fixed-width figures were switched on for all text). History test passes; full suite and click audit NOT run.

**12/14/2026, grouped look on every screen (staging only).** Flat white groups on soft grey, hairlines instead of shadows and tinted washes, white-thumb segmented tabs, rounded sign-in buttons. Gray theme keeps its contrast; dark is black with #1c1c1e groups. CSS only (the "grouped finish" block in design-v2). Checked: 27 screens in light, gray and dark with real rows. Click audit NOT run.

**12/15/2026, a voided billing line and a redone job.** The export fix (voided line is never billable) had a trap: the database never makes a second line for a job, so Restore Med (OP155005601), reversed on 11/07 and still open, could never have been billed once finished. The void now stops counting when the job is finished again after it. `tools/tests/test_export_voided_line.js`. Found on the way, NOT changed: 36 replacement fulfilment lines (WAITING_FINAL_QC, job shipped) export as READY, 30 of them with the clinic already billed on the original job. Needs Amanda.
