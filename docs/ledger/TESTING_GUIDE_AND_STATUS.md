# Replacement ledger: everything built, how to test each part, and what is still open

For Tobiloba. Updated 2026-10-04. Everything is on **staging**. Nothing is on the live site. Both database changes have a rollback.

**Read this first: staging and the live site share one database.** So:
- Use made-up units only: serial like `ZZTEST001`, clinic `ZZ Test Clinic`.
- A switch flipped in the database changes behaviour for the live site as well. Part C says which switches are safe to flip now and which must wait until the new app is on the live site (a production deploy only you can approve).

## What exists now

| Piece | What it is | Where |
|---|---|---|
| Migration 83 | The ledger: where each unit is, who it is assigned to, where it came from, replacement cases, tests tied to the exact unit, shipments, accounting records, retry safety, permissions | `migrations/20260701000083_...sql` and `_ROLLBACK.sql` |
| Migration 84 | The switches for everything that changes how the shop runs, plus the remaining items of the brief: billing at service completion, the server-side REPAIR/REFURB check, the electrical safety rule table, clinic numbers, reviewing doubtful serials, sign-in proof, the old-versus-new comparison | `migrations/20260701000084_...sql` and `_ROLLBACK.sql` |
| The mirror | After each real action in the app (check-in, grab, stock, MTS, work done, Final QC, tracking, scan to ship) the app also records it in the ledger. Never blocks or changes the real action | in `index.html` |
| Replacements screen | Admin only. Buttons for every step of a replacement, the old-versus-new differences, serials waiting for review, a clinic's ledger, one serial's story | in `index.html` |
| Lines on the old screens | A small grey line under rows in Held Units, Active Jobs, TRT Stock and Final QC saying what the ledger knows | in `index.html` |
| Strips | Lookup (where the unit is now and its story), Client History (the clinic's position), both Waiting for Replacement lists (one shared total) | in `index.html` |

The new screens and lines appear only with `?ledger=1` in your own browser, or when the database switch `mirror` is `on`.

## Part A: put the database in place (you run these)

Supabase dashboard > SQL Editor > New query for each. Paste the whole file, Run.

1. **Migration 83.** Expect Success.
2. `docs/ledger/verify_after_apply.sql`. Expect every row **OK**.
3. `docs/ledger/smoke_test_rolls_back.sql`. Expect a red box **"SMOKE TEST PASSED - everything was rolled back"**. That is the good result. It cancels itself.
4. **Migration 84.** Expect Success. (It refuses to run if 83 is missing.)
5. `docs/ledger/verify_after_84.sql`. Expect every row **OK**. The first row proves every switch is at today's behaviour.
6. `docs/ledger/smoke_test_84_rolls_back.sql`. Expect **"SMOKE 84 PASSED - everything was rolled back"**. This one actually turns on the new billing timing and the server check inside itself, with made-up records, checks they work, and cancels. It is the safe way to test those two switches on the real database.
7. Dry runs (report only, change nothing):
```sql
select * from rep_backfill_obligations('check1', false);
select * from legacy_scan('check1', false);
select * from serial_backfill_from_stock(false);
select * from shadow_summary();
```
What I measured on the real data, read-only: **1** owed replacement (the 16 "Waiting for Replacement" jobs and 2 backlog ones are all waiting on MTS, so they are not owed replacements); about **5 malformed** and **16 near-duplicate** serials; **2** units in the stock pile that are also an open job; **89** stock units of which only **17** can name where they came from.
8. **Baseline, once, before the mirror is on for everyone:**
```sql
select * from serial_backfill_from_stock(true);
select * from rep_backfill_obligations('check1', true);
select * from legacy_scan('check1', true);      -- puts the doubtful serials in the review list; changes no record
select * from legacy_map_build('check1', true); -- maps only the clean serials
```

## Part B: test each thing in the app (staging, `?ledger=1`)

Open `softwave-techflow-staging.vercel.app` as an admin and add `?ledger=1` to the address once. Under **PREVIEW**, open **Replacements**.

**B1. The ledger follows the real app.**
Check in `ZZTEST001` for `ZZ Test Clinic`. Go to **Lookup**, search `ZZTEST001`: under the record, *Where this unit is now* says Receiving. Sort it to TRT Stock: refresh Lookup, it says TRT Stock shelf. Replacements > TRT Stock lists it with *Came from ZZ Test Clinic*. Grab it from stock: Lookup says On a bench. Send it to Final QC and pass it: it says At shipping, ready to ship.

**B2. New case.** Replacements > **New case**: clinic `ZZ Test Clinic`, no serial, reason `test`, "Not yet / will not be sent". It appears under Replacements owed. Making the same case again does not make a second one.

**B3. Assign a unit.** On the case click **Assign unit**, pick a stock unit. The case becomes *RESERVED* or *QC PENDING* depending on the unit's condition, and **never** goes straight to ready. The unit does not move.

**B4. Swap and release.** **Swap unit** chooses a different one; the first is freed. **Release** needs a reason and puts the case back to waiting.

**B5. Original to stock.** On a case whose original is here, **Original to stock**. It refuses until you tick "physically here" if the ledger does not know where the unit is. Afterwards the case is still open and still waiting for a replacement.

**B6. Record the test.** **Record test** with the unit's serial. Rules to try: a different serial is refused; a pass with no electrical safety result and no reason is refused; a pass with a named person and reason is accepted and kept. The form has no "electrical safety not required" choice, because the rule decides (Part C4).

**B7. Ship.** **Ship** with the scanned serial. The wrong serial is refused. A carrier shipment with no tracking is refused. On success the case is *sent*, the unit shows *on its way*, and it appears under **Sent, delivery not confirmed**.

**B8. Confirm delivery.** **Confirm delivered**. Only then does the unit count as at the clinic. Client History for that clinic now counts it.

**B9. Cancel.** **Cancel case** with a reason. A case that was already sent cannot be cancelled.

**B10. Retry safety.** Open Cancel on a case, press Confirm twice quickly. It acts once.

**B11. Two people at once.** In two browsers open **Assign unit** for the same free unit on two different cases and press Confirm together. One wins; the other sees *"This changed while you were looking at it"* and refreshes.

**B12. Lookup.** Any unit with history shows the strip. A unit with none shows nothing extra.

**B13. Client History.** Search a clinic. If exactly one clinic is in the results, five counts appear above the sheet: confirmed at the clinic, sent not confirmed, delivered, still owed, waiting for a unit.

**B14. Waiting lists.** Held Units and Active Jobs > Waiting for Replacement each end with *"N replacements owed in total (movement ledger)"*, the same number in both, and each waiting job shows a grey line with its ledger case and next step.

**B15. TRT Stock rows.** Each shows condition, who it is reserved for, and where it came from, or *origin not recorded*.

**B16. Final QC rows.** Each shows the outgoing unit's place and condition, who it is for, and whether electrical safety is required.

**B17. Old screens versus the ledger.** Replacements > *Old screens versus the ledger*. It lists every disagreement with both answers. After the baseline and some days of the mirror running, this list should shrink to nothing. That is the evidence for retiring the old lists.

**B18. Serials waiting for a person.** The list of doubtful serials. **Same unit as...** needs the correct serial and how you know; afterwards looking up either spelling shows both stories together. **Different units** and **Dismiss** just record the decision. No service record is changed by any of these.

**B19. A clinic's ledger** and **One serial's full story**: type a clinic or serial, see every event by the date it happened.

**B20. Switches.** The *Switches* box shows each setting in plain words. It is read-only.

## Part C: the switches (each changes how the shop runs)

Change one with `update public.ledger_settings set value = '<new>' where key = '<name>';` and put it back the same way.

| Switch | Today | Other values | Safe to flip now? |
|---|---|---|---|
| `mirror` | off | on | Yes. It only records. |
| `service_gate` | off | `log`, `enforce` | `log` is safe. `enforce` is safe in practice (the form already enforces the same rules) but test `log` first. |
| `verify_identity` | off | on | Flip it only after the new app is on the live site, or nothing but the new screens is affected. People may need to sign in again once. |
| `billing_source` | qc | service | **No. Wait until the new app is on the live site.** The live site's export treats any billing line as ready. Early lines would count as billable before QC. The new app fixes that. Test it now with `smoke_test_84_rolls_back.sql`, which flips it only inside a self-cancelling test. |

**C1. service_gate = log.** Send an incomplete REFURB to Final QC (leave out El_Pos). It goes through. Then `select * from service_gate_log;` shows what would have been refused, by name. Set to `enforce` and the same save is refused with a plain reason. Set back to `off`.
**C2. billing_source.** Use the smoke test. When the new app is live and you and Amanda agree, switch it, send a test job to Final QC and see a line marked WAITING_FINAL_QC in the Billing table, then pass it and see it become READY.
**C3. verify_identity.** With it on, a command from a person who has not signed in through the new app is refused with *"please sign in again"*. Signing in fixes it for 12 hours.
**C4. Electrical safety rule.** `select * from qc_requirements;` shows one row, `*` = REQUIRED. To exempt a model: `insert into qc_requirements(model_prefix, electrical_safety, note) values ('OW100','NOT_REQUIRED','Isaac, 2026-10-04');`. The next test requested for a unit of that model follows it.

## Part D: undo

Run `..._0084_..._ROLLBACK.sql` first, then `..._0083_..._ROLLBACK.sql`. Rolling back 84 puts the original billing function back **exactly** as it was live, which the tests verify character for character. Rolling back 83 removes the ledger and its data. The old tables are not touched by either.

## Automated tests (all on throwaway copies, never your database)

Run all three database suites with `npm install && npm test` in `apps/techflow/supabase/tests/ledger`.

| What | Result |
|---|---|
| Scenarios T01 to T32, permissions, observe commands, apply / re-apply / rollback | all pass. T26 (the server-side service check) lives in migration 84 and is tested in the next row, so this suite lists it as a skip with that reason |
| Real simultaneous transactions on PostgreSQL 18, 8 connections | all pass, three runs in a row. Found and fixed two real races |
| Migration 84 on a replica of the real schema built from the repo's own migrations: default switches give identical billing to the original; billing at service completion; the server check; electrical safety; clinic numbers; review; sign-in proof; old-versus-new; both hand-run scripts; rollback restores the billing function exactly | **65 checks pass** |
| Browser: mirror, Replacements buttons, strips, the grey lines, call-vs-signature contract | all pass |
| Whole older suite | the same 6 old failures as before, nothing new |

## What is still open, honestly

- **Nothing here is on the live site.** The new app, the screens and the grey lines need a production deploy, which only you can approve and run.
- **The old lists still draw from the old data.** The ledger information sits beside it (grey lines, one shared count, the Replacements screen). I did not delete or rewrite the old lists, because the comparison in B17 is what shows when it is safe to. The cutover is: run the mirror for a while, watch B17 reach zero, then retire the old lists.
- **Billing timing and the server check are built but off.** They need your and Amanda's decision to switch.
- **Electrical safety** follows the one row that matches today's behaviour. Isaac still has to say which models, if any, are exempt.
- **Clinics** now resolve to their customer number by exact match or a reviewed alias. Names that are only similar are left unresolved on purpose.
- **Applicators:** the existing applicators table is the applicator record; I did not add a duplicate. Serial spellings are linked by reviewed aliases only.
- **Identity** is verified by the database only when `verify_identity` is on.
- **Doubtful serials** (about 5 malformed, 16 near-duplicates, 2 in the pile and in an open job) wait for a person.
- **Fulfilled means sent.** If Isaac wants it to mean delivered, that is a small change.

## Real-data findings worth remembering

- 19 records have a replacement serial equal to the unit serial. That is the normal REPLACEMENT FOR APP NOT HERE shape, not an error.
- `OE050` is a real serial prefix next to `OP155`, `OW100`, `OE035`. `OP155000000` and `OP155S000000` look like placeholders.
- "Not here clinic" and "Tradeshow - ALEX" are not clinics a unit "came from".
- The repo's migrations rebuild the live schema faithfully (every non-rollback migration applies), which is what makes the replica tests meaningful.
