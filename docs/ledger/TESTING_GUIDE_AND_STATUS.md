# Replacement ledger: how to test it, and what is and is not done

Written for Tobiloba. Last updated 2026-10-04. Everything here is on **staging**. Nothing is on the live site.

## What was built

The brief asks for three things that the app squashes into one "clinic name" column to be kept apart: **where a unit is**,
**who it is assigned to**, and **where it came from**, plus a proper replacement case, tests tied to the exact unit,
real shipment records, and accounting kept separate from QC. That is now built in four layers:

1. **The database change** (`migrations/20260701000083_...sql`, with `_ROLLBACK.sql`). New tables and commands only. It adds no
   trigger to, and changes nothing in, any existing table, so the live app cannot be affected by it.
2. **A "mirror" in the app.** After each real action (check-in, grab, send to stock, send to MTS, work done, Final QC, tracking,
   scan to ship), the app also writes what happened into the ledger. It never delays, blocks or changes the real action, and it
   never shows an error. It is **off** until you switch it on.
3. **A Replacements screen** (admin only, behind `?ledger=1`) with buttons for every step of a replacement, each calling a
   database command that checks who you are, that nothing changed since you loaded it, and that a retry cannot act twice.
4. **Read-only ledger strips** on Lookup (where this unit is and its story), Client History (the clinic's position), and both
   Waiting for Replacement lists (one shared count).

## Step-by-step test

You need: Supabase dashboard for project `vqgdqjiobsxktkdalsgb` (SQL Editor), an admin login on
`softwave-techflow-staging.vercel.app`. **Use made-up units only** (serial like `ZZTEST001`, clinic `ZZ Test Clinic`): staging and
the live site share one database.

**Step 1. Before the database change (no risk).**
1. Open staging as admin. Add `?ledger=1` to the address and reload. **Replacements** appears under PREVIEW.
2. Open it. Expected: *"Not switched on in the database yet."* No red error. Lookup, Client History and the lists look exactly as before.

**Step 2. Apply the database change.**
1. SQL Editor > New query > paste the whole migration file > Run. Expected: Success.
2. New query > paste `verify_after_apply.sql` > Run. Expected: every row says **OK**.
3. New query > paste `smoke_test_rolls_back.sql` > Run. Expected: a red box **"SMOKE TEST PASSED - everything was rolled back"**. That is the
   good result; the script cancels itself and keeps nothing.

**Step 3. Dry runs (report only, change nothing).** Paste each:
```sql
select * from rep_backfill_obligations('check1', false);
select * from legacy_scan('check1', false);
select * from serial_backfill_from_stock(false);
```
What I measured on the real data (read-only) so you can compare: **1** open replacement case; the 16 "Waiting for Replacement" jobs plus
2 backlog ones are all waiting on MTS, so they are correctly **not** counted as owed replacements. About **5 malformed** and **16
near-duplicate** serials and **2** units that are in the pile and also an open job (all for a person to review, nothing is merged).
**89** stock units, of which only **17** can name the clinic they came from; **72 say "origin not recorded"**.

**Step 4. Baseline the stock, then turn the mirror on for yourself.**
```sql
select * from serial_backfill_from_stock(true);
select * from rep_backfill_obligations('check1', true);
```
(Do the baseline **before** switching the mirror on for everyone, so each unit starts from where it is today and the mirror keeps it current.)
Then in your browser open staging with `?ledger=1` (this turns the mirror on in your browser only).

**Step 5. Walk a fake unit through the real app and watch the ledger follow.**
1. Check in `ZZTEST001` for `ZZ Test Clinic`. Go to **Lookup**, search `ZZTEST001`. Under the record you now see *"Where this unit is now"*: Receiving.
2. Sort it to **TRT Stock**. Refresh Lookup: TRT Stock shelf. Replacements > TRT Stock: it is listed, **Came from: ZZ Test Clinic**.
3. Grab it from stock: Lookup says *On a bench*.
4. In Replacements click **New case**: clinic `ZZ Test Clinic`, no serial, reason `test`. It appears under "Replacements owed".
5. **Assign unit** > pick a stock unit > the case moves to *RESERVED* or *QC PENDING* (never silently ready).
6. **Record test** with the serial, a result and either the electrical safety tick or an authorised reason. A test for a different serial is refused.
7. When ready, **Ship** with the scanned serial and tracking. Then **Confirm delivered** under "Sent, delivery not confirmed".
8. Client History for `ZZ Test Clinic` shows the five counts (at the clinic, sent, delivered, still owed, waiting for a unit).
9. **Retry safety:** open **Cancel case** on a case, click Confirm twice fast. It acts once.
10. **Two people at once:** in two browsers open Assign for the same unit on two different cases and press Confirm together. Exactly one wins; the other
    sees *"This changed while you were looking at it"* and the list refreshes.
11. **Permissions:** log in as a technician and a front-desk user. They do not see Replacements. (The database also refuses them, proven in the smoke/automated tests.)

**Step 6. Switch it on for everyone, when you want to.** One line, reversible instantly:
```sql
update ledger_settings set value = 'on'  where key = 'mirror';
update ledger_settings set value = 'off' where key = 'mirror';
```
This only works for people running the new app. Production does **not** have the new app yet, so on the live site this does nothing until a production
deploy that you approve.

**Step 7. Undo everything.** Paste `..._ROLLBACK.sql` > Run. This removes the new tables and functions and the ledger data in them. The old tables
are untouched. (Test data you entered stays in the old tables; void it in the app as usual.)

## Automated tests (all on throwaway copies, never your database)

| What | Result |
|---|---|
| Scenarios T01-T32, permissions, observe commands, apply / re-apply / rollback (in-memory Postgres) | **149 checks pass**, 1 skipped (T26, reason below) |
| Real simultaneous transactions on a real PostgreSQL 18 server, 8 connections | **12 checks pass**: one winner per race (40 rounds), identical retries give one result, duplicate cases and services collapse to one, movement history has no gaps |
| Mirror in a real browser (database faked): every action, order of calls, can never affect the live action | **all pass** |
| Replacements screen: each button sends the right command, version, user and idempotency key; conflicts and refusals shown plainly | **all pass** |
| Read strips on Lookup / Client History / lists, including "database change not applied" | **all pass** |
| Contract: every call the app can make matches a real function and its argument names | **pass**, 12 functions |
| Whole existing suite | no new failures (the same 5 old ones fail as before today) |

Real simultaneous clicks found one genuine flaw that the single-connection tests could not: simultaneous identical retries all succeeded in
doing the work once, but the losers received a raw database error instead of the first result. That is fixed (retries now wait and receive the
saved answer) and has a test.

## Decisions I need from you, Isaac or Amanda

1. **Final QC still creates the billing line, exactly as today.** The brief wants QC to record QC only, and billing to come from service
   completion. That changes the accounting export, so I have not touched the live flow. The ledger records the service and the fulfilment in
   parallel (no amounts invented, one per service, one per fulfilment) so the two can be compared before anything is switched. Amanda or Isaac
   must say when to switch billing to service completion.
2. **Electrical safety.** Which units need it is still a SoftWave policy decision. Until it is decided, a new test is "unresolved", and a pass needs
   an authorised reason. The database will not guess.
3. **T26 service gate on the server.** The REPAIR/REFURB required-field rules are form checks in the app, untouched. A server-side version needs a
   trigger on `service_requests`, which I have deliberately not added (it would touch the live table). Say if you want it.
4. **Production.** None of the app changes are on the live site. Putting them there is a production deploy, which only you can approve (and run).

## What is still not done, honestly

- **The old screens still decide.** Held Units, Active Jobs, Final QC and Client History still read the old way; they gain the ledger strips and the
  shared count but are not rebuilt on the ledger. Final QC rows are not yet re-labelled around the outgoing serial. Switching them over (the "cutover")
  needs the mirror to run on real traffic for a while so the two can be compared; I cannot do that until the app is on production.
- **No shadow run on real traffic** for the same reason.
- **Clinics are still names, not IDs**, and there is no separate applicator table (serials stay text). The brief asks for both; they need a decision
  on which clinic list is authoritative (the audit itself asks whether SWID is).
- **Trust model.** The database checks what the named person is allowed to do (active, not view-only, admin / tech / billing, Final QC and shipping
  flags), but, like the rest of the app, it accepts the person's identity from the signed-in workstation. A fully server-verified identity would need the
  personal password to be sent with each command.
- **Quarantined serials** (about 5 malformed, 16 near-duplicates) are reported, not resolved. A person decides.
- **Partial coverage until the switch is on:** the mirror only records actions made in browsers that have it on. Turn on the shop-wide switch (Step 6)
  once the app is deployed so nothing is missed.

## Real-data findings worth remembering

- 19 records have a replacement serial equal to the unit serial. That is the normal **REPLACEMENT FOR APP NOT HERE** shape (the clinic's own unit never
  came in), not an error. The scan deliberately does not flag it.
- `OE050` is a real serial prefix alongside `OP155`, `OW100`, `OE035`.
- `OP155000000` and `OP155S000000` look like placeholder serials.
- "Not here clinic" and "Tradeshow - ALEX" are not clinics a unit "came from".
