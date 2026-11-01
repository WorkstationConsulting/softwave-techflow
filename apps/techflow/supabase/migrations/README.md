# TechFlow database migrations

Rebuilds the full production schema on a fresh Supabase project — for disaster
recovery or standing up a new environment. Reflects the live database as of
2026-07-07, not the original draft in `docs/GOLIVE_GUIDE.md` (several gaps in
that draft were found and fixed once real data/workflows were tested against
it — see comments inline in `20260701000001_initial_schema.sql`).

## How to run

**Option A — Supabase CLI** (from `apps/techflow/`):
```
supabase link --project-ref <your-project-ref>
supabase db push
```

**Option B — manual**: open the target project's SQL Editor on supabase.com
and run each file in filename order (they're numbered for exactly this).

## Files, in order

1. `20260701000001_initial_schema.sql` — all tables, triggers, indexes, RLS
2. `20260701000002_seed_users.sql` — the real 15-person staff roster with
   bcrypt-hashed PINs (see note below)
3. `20260701000003_check_tech_pin_rpc.sql` — server-side PIN verification
4. `20260701000004_TEMP_test_login_bypass.sql` — **temporary**, allows two
   personal gmail addresses past the `@softwavetrt.com` restriction for
   testing. Delete this file and revert `is_softwavetrt_user()` to the
   version in file 1 before a real launch — remove the matching
   `TEMP_TEST_EMAILS` block in `apps/techflow/src/index.html` at the same time.
5. `20260701000005_repair_forms_and_user_admin.sql` — the Repair/MTS log
   table, and a server-side PIN-hashing RPC for Team Management (add/edit
   staff — that screen was local-only until this was added and never
   actually touched the real `users` table).
6. `20260701000006_security_hardening.sql` — closes 4 verified holes found in
   a full security audit before real company use: `check_tech_pin` and
   `admin_set_user_pin` were callable by the unauthenticated public internet
   (`anon`) due to a Supabase-specific default-privileges gotcha (`REVOKE
   FROM PUBLIC` doesn't touch it — `anon` needs its own explicit revoke);
   `users` table RLS let any signed-in device write anything, including
   granting itself admin; and `billing_write`'s role check depended on a
   manual account-linking step that was never done, silently breaking Final
   QC → billing creation for every real user (only ever worked in testing
   because testing used service-role access, which bypasses RLS). Full
   writeup of this audit and the reasoning behind each fix is in the git
   commit message.
7. `20260701000007_sheet_sync_and_triage.sql` — Google Sheet sync + Taylor's
   triage workflow: widens the status enum (`needs_sorting`, `out_of_order`,
   `stocked`), adds `sheet_sync_config` (the connected sheet URL), and a
   dedup key (`sheet_row_key`) so re-running "Sync Now" against a growing
   sheet doesn't re-import rows already pulled in.
8. `20260701000008_recharge_generation.sql` — backs the real 1:1 Recharge
   Sheet PDF feature (fills the actual MTS AcroForm template client-side via
   pdf-lib, see `docs/PDF_GENERATION_GUIDE.md`): `recharge_applicator_counters`
   (the printed refurb counter, atomically incremented via
   `increment_refurb_count` so it's consistent across shared workstations —
   keyed on the recharge-specific `{type}-{serial}` pair, not
   `applicators.app_sn`, since it's a different, shorter MTS-side numbering)
   and `recharge_generations` (a full generation log with a JSONB snapshot of
   every field for DHR/audit purposes).
9. `20260701000009_sheet_column_mapping.sql` — adds `column_mapping` to
   `sheet_sync_config`: a one-time, admin-confirmed column mapping for the
   connected sheet, saved and reused on every sync instead of re-guessing
   column names (and potentially re-failing) every time.
10. `20260701000010_recharge_count_history.sql` — rebuilds
    `recharge_applicator_counters` on a composite `(applicator_type,
    applicator_serial)` key instead of a concatenated string key, and makes
    `increment_refurb_count` seed the count/anchor date from a real query
    against `recharge_generations` (`COUNT` + `MIN(generated_at)`) the first
    time a given applicator is seen, rather than a hardcoded placeholder
    date — the printed "Recharge Count: #N since &lt;date&gt;" is now backed by
    actual generation history, strictly matched on both type and serial.
11. `20260701000011_manufacturing_date.sql` — adds `manufacturing_date` to
    `applicators` (not `service_requests` — it's a fixed fact about the
    physical unit, not something that should be re-entered per service
    event). Entered via the Check-In form or Quick Update panel, both of
    which also auto-fill it (and, for Check-In, SWID/Clinic too — fixing a
    real pre-existing bug where the Check-In form's SWID/Clinic auto-lookup
    called a function that didn't exist anywhere in the codebase) via a live
    lookup against `applicators`/`customers` by app_sn.

12. `20260701000012_kpi_dashboard.sql` — backs the KPI Dashboard (Admin →
    KPI Dashboard): weekly throughput, First Pass Yield, top repair drivers,
    backlog, and a daily production calendar, all real Supabase aggregation
    (no mock data). Three real gaps found and fixed along the way:
    `service_requests.work_completed_at` (stamped when a tech marks a job
    Done — `updated_at` looked like it could serve this but is never actually
    written by any trigger or app code, confirmed by checking real rows), a
    `fail_category` ('functional'/'cosmetic') column on `qc_events` (the
    dashboard's Fail Categorization cards need a real structured field, not
    text-parsing of the free-text notes), and a new `backlog_snapshots` table
    (backlog is a point-in-time count that can't be reconstructed after the
    fact — real snapshots start accumulating from `kpi_capture_backlog_snapshot()`,
    called once per app load; the trend chart will only ever show genuine
    history, never a backfilled guess). Nine `kpi_*` RPC functions do the
    aggregation server-side (same locked-down pattern as
    `increment_refurb_count`: `SECURITY DEFINER`, pinned `search_path`,
    revoked from `PUBLIC`/`anon`, granted to `authenticated` only) so large
    tables don't get scanned client-side as real usage grows. First Pass
    Yield (`kpi_fpy`) only counts each job's *first* Final QC event — a job
    can legitimately have more than one now that a Final QC fail routes the
    job back to the technician for another attempt — counting every event
    would understate FPY.

13. `20260701000013_priority_na.sql` — widens `service_requests.priority`'s
    CHECK constraint to allow `'n_a'`, for units that genuinely don't have a
    shipping priority yet (or ever) at intake. Added to the Check-In form's
    Priority dropdown alongside Regular/2-Day/Overnight/Early AM Overnight.
14. `20260701000014_billing_sync_config.sql` — single-row config holding a
    Google Apps Script Web App URL + shared secret for the outbound
    accounting/billing sheet. Mirrors `sheet_sync_config`'s exact pattern
    (that one is inbound, for the master tracking sheet; this one is
    outbound — the app POSTs a row to it automatically every time Final QC
    Pass creates a billing entry). The Apps Script itself lives outside this
    repo (deployed by the client on script.google.com) since Google Sheets
    doesn't accept direct writes from a browser without either a full OAuth
    flow or exactly this kind of lightweight webhook.
15. `20260701000015_outgoing_shock_count.sql` — adds
    `service_requests.outgoing_shock_count` (same shape as
    `actual_shock_count`): the shock count measured on a unit at the time
    it ships back out, filled in by techs alongside Actual Shock Count.
    Needed once the accounting-sheet push (file 14) was corrected to match
    the real 15-column billing spreadsheet, which has separate Actual and
    Outgoing Shock Count columns.
16. `20260701000016_recharge_storage_link.sql` — adds `app_sn`, `pdf_path`,
    `pdf_url` to `recharge_generations`. The Recharge Sheet PDF generator is
    a standalone tool keyed only on a short 4-digit MTS serial (a different
    identifier namespace than the app's own `app_sn`, e.g. `OP155S009002`
    — see the comment in file 8); `app_sn` is an optional tag a tech can
    add so a generated PDF can later be found by job, and `pdf_path`/
    `pdf_url` record where the file landed once Storage upload was added
    (file 17). Used by the billing sheet push's "Backup Sheets" column.
17. `20260701000017_recharge_sheets_storage_bucket.sql` — creates the
    private `recharge-sheets` Storage bucket, plus SELECT/INSERT policies
    on `storage.objects` gated by the same `is_softwavetrt_user()` check
    every other table uses. Recharge Sheet PDFs previously only ever
    existed as a one-time local browser download; this gives every
    generation a real, permanent, re-downloadable URL (private + signed,
    not public, since these are FDA-adjacent device service records).
18. `20260701000018_backlog_credit_hold.sql` — widens the status enum with
    `backlog` and `credit_hold`, mirroring the exact pattern file 7 already
    used for `needs_sorting`/`out_of_order`/`stocked`. `backlog` is where
    Taylor's "Grab" click now diverts a Ready Queue unit instead of
    claiming it under her own name (her job is check-in/triage, not
    hands-on repair — see the comment in `startSession`); it holds until
    manually re-sorted back into the Ready Queue, same as `out_of_order`
    already works. `credit_hold` is a 5th triage disposition alongside
    Refurb/Repair/RTS/OOO on the Needs Sorting grid.
19. `20260701000019_provider_form_link.sql` — adds
    `service_requests.provider_form_link` (same shape as `tech_notes`): a
    link a tech pastes in during work, filled from Quick Update or the
    Active Jobs inline editor. Feeds the billing sheet push's "Backup
    Sheets" column directly, replacing the Recharge-Sheet-PDF-based lookup
    added in files 16/17 — the real mechanism turned out to be simpler than
    guessed: a link the tech already has, not something auto-derived from a
    different tool.
20. `20260701000020_cartridges_received.sql` — adds
    `service_requests.cartridges_received`, captured on the Check-In form.
    Distinct from the pre-existing `cartridges_sent` (set later, at Final
    QC/ship-out time) — this is what came in with the unit at intake, not
    what goes back out with it.
21. `20260701000021_priority_alert_app_type.sql` — adds
    `priority_alerts.app_type`. Flag Priority's App SN field is optional
    (a priority call can come in before staff know which unit is involved),
    so App Type is only required client-side when a SN is actually entered
    — consistent with Check-In's requirement without breaking the
    "SN if known" flexibility this form depends on.
22. `20260701000022_drop_sheet_sync.sql` — drops `sheet_sync_config`. The
    inbound Google Sheet Sync feature (added in file 7, column mapping added
    in file 9) was removed entirely — Check-In is the only intake path now.
    The outbound accounting/billing sheet push (`billing_sync_config`, file
    14) is a separate feature and was not touched. `service_requests.
    sheet_row_key` is left in place (inert, historical) since it isn't
    referenced by this table.
23. `20260701000023_priority_alert_cart_count.sql` — adds
    `priority_alerts.cart_count`. Shown on Flag Priority only when App Type
    is a cartridge type (100 CART / S CART) — same free-text shape as
    cartridges_received/cartridges_sent elsewhere.
24. `20260701000024_billing_shipped_by.sql` — adds `billing_entries.
    shipped_by`. Perry's whole job is packing/shipping, not hands-on repair,
    so he never appears as a job's `technician` — his My History needed a
    real way to show what he's shipped instead of always being empty.
25. `20260701000025_universal_9521_pin.sql` — resets every active user's
    bcrypt-hashed PIN to `9521`, the one PIN used across the whole shared-
    device roster. Supabase Auth + RLS remains the actual security
    boundary; PINs are attribution-only on this shared-workstation model.
26. `20260701000026_perry_no_final_qc.sql` — sets `can_final_qc = FALSE`
    for Perry specifically. His workflow is Stage + Ship only (Awaiting
    Shipping / Box & Ship); Leithan owns Final QC.
27. `20260701000027_upgrade_to_work_done.sql` — widens the `service_requests.
    work_done` CHECK constraint to allow `'UPGRADE TO'`. The client-side UI
    for this (Work Done option, Replacement App Type relabeling to "Upgrade
    To", badge rendering) was already fully built, but every save silently
    failed because the database never actually allowed the value.
28. `20260701000028_restore_per_user_pins.sql` — reverses file 25's
    universal PIN: each worker gets their own distinct 4-digit PIN again
    (real per-person attribution), reusing the original seed values from
    `docs/GOLIVE_GUIDE.md` Step 4 where the name still matches. Paired with
    an `index.html` change: the login PIN check now calls `check_tech_pin`
    (server-side, real per-user verification) instead of a hardcoded
    `'9521'` string comparison.
29. `20260701000029_per_user_passwords.sql` — widens each worker's login
    secret from a bare 4-digit PIN to a real alphanumeric password
    (lowercase first name + their old PIN digits), closing the collision-
    math gap a 4-digit-only scheme has once the roster grows past ~20-30
    people. Paired with an `index.html` change: the login screen's number
    pad + dot indicators are replaced with a real password input field.
30. `20260701000030_real_emails_passwords_new_hire.sql` — adds a `email`
    column to `public.users` (contact/reference only, unrelated to
    `auth_user_id`/SSO) and replaces the interim passwords from migration
    29 with the client-provided `Sw@Word##`-style passwords for the 12
    matched staff. Also adds Shaun (`cs` role) as a new hire. Terence,
    Alex, and the already-inactive Aiden/Erica were not in the client's
    list and were left untouched.
31. `20260701000031_shaun_is_tech.sql` — correction: Shaun is a tech, not
    CS. Flag defaults already matched, so only `role` changes.
32. `20260701000032_remove_duplicate_terrance.sql` — Terence (admin) and
    Terrance (tech) were seeded as two separate people on day one, but the
    client confirmed they're the same person. Deletes the tech-role
    "Terrance" duplicate (verified zero FK references first) and carries
    its real email/password from migration 30 onto the surviving Terence
    record so that data isn't lost.
33. `20260701000033_restore_sentinel_customers.sql` — URGENT FIX for a
    regression from the go-live data wipe (see "Note on the go-live data
    wipe" below): restores 3 hardcoded-in-code sentinel rows in
    `customers` (swid 0 "TRT Stock", 1 "(Unlogged — no SWID on check-in)",
    9999 "MTS Hold") that the wipe deleted along with everything else.
    Their absence broke check-in for any request without a real SWID —
    `service_requests.swid`'s FK to `customers(swid)` failed on the
    `swid || 1` fallback used throughout `check_in`.
34. `20260701000034_priority_alert_pickup.sql` — adds `picked_up_by`/
    `picked_up_at` to `priority_alerts` so a tech can claim an open alert
    and everyone watching Live Room (Leithan included) can see who's on
    it. Paired with `index.html` changes: a "Pick Up" button, plus (same
    session) Ad-Hoc Entry now claims straight into the creating tech's
    Active Jobs instead of parking in the Ready Queue, and a pencil icon
    on Active Jobs cards lets a tech correct a mistyped Serial Number or
    Clinic Name after check-in (new `edit_check_in` action).

## After running these

Auth still needs configuring on the target project (these migrations only
create the schema, they don't configure Supabase Auth):
- Enable Email (magic link) provider, restrict allowed domains to
  `softwavetrt.com`
- Set up Azure App Registration + configure the Azure provider for Microsoft
  SSO (see `docs/GOLIVE_GUIDE.md` Step 2)
- Update `SUPABASE_URL` / `SUPABASE_ANON_KEY` constants in
  `apps/techflow/src/index.html` to point at the new project

## Note on committing real PINs

`20260701000002_seed_users.sql` contains bcrypt hashes of real staff PINs.
Bcrypt normally makes committing hashes safe, but a 4-digit PIN only has
10,000 possible values — the hash doesn't meaningfully resist brute force at
that keyspace size. This was a deliberate call: PINs are documented as
attribution-only on the shared-workstation model, not the actual security
boundary (Supabase Auth + RLS is), so the risk was judged acceptable for a
private repo. Revisit if that threat model changes.

## Note on the go-live data wipe

The 2026-07-29 go-live reset (not a numbered migration -- run as an
ad-hoc TRUNCATE across every operational table, `users` and
`billing_sync_config` excluded) missed that `customers` wasn't pure
transactional data: 3 of its rows are sentinel fixtures the app code
depends on via hardcoded literals (`swid || 1` in `check_in`, `swid:0`
in `sortTriageRow`'s RTS path, `9999` for MTS hold). Truncating them
broke check-in for any request without a real SWID on day one --
fixed by migration 33, restored from the pre-wipe backup. If this
table (or any other holding sentinel/reference rows alongside real
data) ever needs wiping again, back up first and restore fixture rows
immediately rather than assuming a small row count means "test data."

## Which migrations are applied

Migrations are applied by hand and there is no tracking table, so the files alone do not say what is in the live database. The checked status (by whether each migration's objects exist) is kept in [`docs/engineering/ENVIRONMENTS.md`](../../../../docs/engineering/ENVIRONMENTS.md#which-migrations-are-applied). Numbers 83 to 88 on 2026-11-01: 84 is not applied; the rest are.
