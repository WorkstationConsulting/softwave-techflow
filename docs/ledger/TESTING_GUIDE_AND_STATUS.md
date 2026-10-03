# Replacement ledger: how to test it, and what is and is not done

Written for Tobiloba, 2026-10-03. Staging only. Nothing here has been put on the live site.

## What was built

A new set of database tables and commands that keep three things apart that the app currently squashes into one
"clinic name" column: **where a unit is**, **who it is assigned to**, and **where it came from**. Plus a read-only
**Replacements** screen that shows them. Nothing existing was changed. The old app does not know the new tables
exist, so it cannot be affected by them.

Files:

| File | What it is |
|---|---|
| `apps/techflow/supabase/migrations/20260701000083_serial_ledger_and_replacement_obligations.sql` | The database change. Run once. |
| `..._ROLLBACK.sql` (same folder) | Undoes it completely. Safe to run any time. |
| `docs/ledger/verify_after_apply.sql` | Read-only check. Every row must say OK. |
| `docs/ledger/smoke_test_rolls_back.sql` | Runs a whole replacement with made-up serials, then cancels itself. |
| `apps/techflow/src/index.html` | Adds the read-only Replacements screen (hidden unless switched on). |

## Step-by-step test

You need: the Supabase dashboard for project `vqgdqjiobsxktkdalsgb` (SQL Editor), and an admin login on staging
(`softwave-techflow-staging.vercel.app`).

**Step 1. See that the screen is safe before the database change.**
1. Open staging as an admin. The sidebar has no "Replacements". Good: it is off by default.
2. Add `?ledger=1` to the address and reload. A **PREVIEW > Replacements** item appears. Click it.
3. Expected: a box saying *"Not switched on in the database yet."* No red error. (Add `?ledger=0` to hide it again.)

**Step 2. Apply the database change.**
1. Supabase > SQL Editor > New query. Open the migration file, copy all of it, paste, **Run**. Expected: "Success".
2. New query. Paste `verify_after_apply.sql`, Run. Expected: every row says **OK**.
3. New query. Paste `smoke_test_rolls_back.sql`, Run. Expected: a red error box reading
   **"SMOKE TEST PASSED - everything was rolled back"**. That red box is the good result; the script cancels itself so nothing is saved.
   Any other message names the step that failed. Send me that text.

**Step 3. The screen after the change.**
Reload staging with `?ledger=1`, open Replacements. Expected: no error; "No replacements are owed right now" and
"No units are recorded in TRT Stock in the new ledger yet" (the tables are empty).

**Step 4. Dry runs. These only report; they write nothing.** Paste each into the SQL Editor:
```sql
select * from rep_backfill_obligations('check1', false);
select * from legacy_scan('check1', false);
select * from serial_backfill_from_stock(false);
```
What I measured on the real data, read-only, so you can compare:
- `rep_backfill_obligations`: **1** open replacement (WOULD_CREATE). The 16 "Waiting for Replacement" jobs plus 2 backlog ones are all
  **REPAIR-SENT TO MTS**, which is waiting on MTS, not owed a replacement, so they are correctly not counted.
- `legacy_scan`: about **5 malformed serials** (e.g. `OP15500`, `OE05000220`), about **16 near-duplicate serials**
  (e.g. `OP1553944` vs `OP155003944`, `OP155000713` vs `OP15500713`), and **2** units that are in the stock pile and also an open job.
  These are for a person to look at. Nothing is changed or merged.
- `serial_backfill_from_stock`: **89** stock units (WOULD_IMPORT). Only **17** can say which clinic they came from; **72 say "origin not recorded"**.
  The 17 come from the unit's own stocked record. "Not here clinic" and "Tradeshow - ALEX" are deliberately not treated as a clinic.

**Step 5. Hold off on the real backfill for now (see "Important caveat").** If you want to see the screen populated anyway:
```sql
select * from serial_backfill_from_stock(true);
select * from rep_backfill_obligations('check1', true);
```
Then refresh Replacements: 89 units in TRT Stock, 1 case. Compare a few against the TRT Stock list in the real app.
This data is a snapshot from this moment; see the caveat.

**Step 6. Confirm nothing in the real app changed.** In staging, do the usual: open Final QC, Scan to Ship, Client History,
Lookup. They behave as before (they do not use the new tables).

**Step 7. Undo, if you want to.** Paste the ROLLBACK file, Run. Reload Replacements: back to "Not switched on".
The old tables are untouched by both the change and the rollback.

## Automated tests I ran (all on a throwaway in-memory copy of PostgreSQL, never your database)

- The migration applies, applies a second time harmlessly, rolls back to an identical empty state, applies again after rollback.
- Scenarios **T01 to T32** from the brief: **110 checks pass**, 2 scenarios not run here (listed below).
- The two SQL scripts above, proven against the real migration.
- The Replacements screen, in a real browser with the database faked: hidden unless switched on and admin; plain message
  when the database change is missing; real rows render and are escaped; the screen contains no write calls.
- Whole existing suite: no new failures. 6 tests fail, all among the 12 that already failed before today.

## What is NOT done, honestly

1. **Existing screens are not wired to the new data.** Held Units, Active Jobs, Final QC, Scan to Ship and Client History still read the
   old way. Only the new Replacements preview reads the ledger. So **nothing a tech does today writes to the ledger.**
2. **No buttons.** The Replacements screen is read-only. Assigning, releasing, testing and dispatching exist as database commands
   (tested) but no screen calls them.
3. **Final QC still triggers billing as it does now.** Separating QC from billing in the live flow changes accounting, so it needs
   Isaac's and Amanda's sign-off. The new `accounting_activity` table exists and enforces "one charge per service, one per fulfilment",
   but it is not connected to the live billing. It never invents an amount.
4. **Electrical safety rule is not decided.** SoftWave has not said which units need it. New tests default to "unresolved", and a
   pass then needs an authorised exemption with a reason. The database refuses to guess.
5. **Who is allowed to do each action is not enforced per command.** The tables use the same login rule as the rest of the app.
   Rules like "only Leithan records QC" need Isaac's list of who may do what.
6. **Two tests not run:** T25 "unauthorized user" (needs a real non-member login to try on staging) and T26 "service gate" (that logic lives
   in the app and was not touched).
7. **True simultaneous clicks (T10/T11) were not run.** The test database handles one connection at a time. What was proven is that the
   database itself refuses a second reservation of the same unit or case, which is the part that matters. A real two-person race
   should still be tried on staging once buttons exist.
8. **No "Applicator vs Client History" screen split and no per-clinic ledger screen.** The database functions `client_ledger` and
   `client_summary` exist and are tested; no screen uses them.
9. **No live "shadow run".** That needs the screens to write to the ledger first (item 1).

## Important caveat before running the real backfill

The backfill copies where units are *today*. Because no screen writes to the ledger yet, it goes out of date the moment a tech
moves a unit. Re-running does not refresh units that already have history. So: treat step 5 as a **preview only**, or wait until the
screens write to the ledger, then backfill once. Nothing reads the ledger except the preview screen, so a stale snapshot cannot hurt
anyone, but it should not be trusted as current.

## Things the real data told us (so they are not lost)

- 19 records have a replacement serial equal to the unit serial. That is the normal **REPLACEMENT FOR APP NOT HERE** shape (the clinic's own
  unit never came in), not an error. The scan deliberately does not flag it.
- There are `OE050` serials as well as `OP155`, `OW100`, `OE035`; the format check knows them.
- `OP155000000` and `OP155S000000` look like placeholder serials.
