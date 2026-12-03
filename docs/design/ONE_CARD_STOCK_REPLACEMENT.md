# One card for a TRT Stock replacement: decisions and design

Status 12/03/2026: **built, switched off, not live.** It shows only when the page is opened with `?onecard=1`. Built: the Send to Clinic outcome and the swap after Final QC. Different from the protections below: it runs the same two saves as by hand (no new database function), so if the second save fails the stock service stays saved and the person is told. Not built: creating a clinic job from the card (decision 4); admin undo is the existing Send back plus Use a different unit (decision 5 is not enforced as admin only). Test: `tools/tests/test_one_card_replacement.js`.

## What was asked (11/30 and 12/01)
Service a TRT Stock unit and send it to a clinic as its replacement from one job card, instead of finishing the stock job and then logging the clinic's replacement separately. Two billing records come out of it: the stock unit's service and the clinic's replacement. It must not bill wrongly or take wrong input.

## What the records show today (previous 60 days, read only)
- 179 replacements were sent to clinics. 160 had stock work recorded the day before or the same day, 145 of them by the same technician, so the two-step routine is the normal way.
- Of 161 same-day pairs: 132 had the expected pair (clinic CUSTOMER_REPLACEMENT plus TRT_STOCK_SERVICE), 12 had no stock line yet (11 were waiting in Final QC), 17 had a customer line on the sent unit.
- 5 units were named as the replacement on two different clinics' jobs.
- Five Return to Stock customer lines under the destination clinic carried the **same serial** as the unit later sent to that clinic. Isaac's rule is that the returned original keeps its own serial, so each of those needs a person to confirm whether it is the same physical unit or a replacement serial typed as the returned one.

## Decisions (Isaac, 12/01; Amanda to confirm the billing ones)
1. The TRT Stock line stays record only, with no charge.
2. The clinic's charge still starts when the replacement passes Final QC.
3. If the unit was already Ready and no new work is done, no new stock line: only the clinic line.
4. If the clinic has no waiting job, the card may create it: known clinic only, a required reason, a duplicate check.
5. Only an admin can undo a wrong send before Final QC, with a reason recorded.

## Outcomes on a TRT Stock card
Keep every existing one and add one:
Service complete - Back to Stock, **Service complete - Send to Clinic (new)**, Waiting on Parts from MTS - Back to Stock, Upgrade, Scrap.
Upgrade, Scrap and Waiting on Parts are not replacements, so they stay as they are. The Replacement choice on a clinic job also stays, and both entry points end in the same two records and run the same checks.

## Replacement fails Final QC and a different stock unit is wanted
Add **Use a different unit** to the returned job:
- the failed unit goes back to TRT Stock as Needs Work, with the failure note kept;
- the new unit is picked from Ready units only, with the same checks as any replacement;
- the clinic job's replacement serial and its billing line's replacement serial are updated together;
- the clinic is charged only when the new unit passes; the failed unit keeps the stock line it already has, and the new unit gets a stock line only if work is done on it now;
- the existing admin correction (Voids and Corrections, replacement serial) refuses a unit that is still in TRT Stock, so this button replaces it for the common case.

## Protections the build must have
- One database function does every write together or none of them, with a request key so a double press counts once.
- The unit must be in the signed-in person's Active Jobs and not already named on another open clinic job. A unit that came back since is allowed.
- The clinic job is picked from a list, is open, and has no replacement yet. App type series must match (the existing series trigger).
- A review screen shows both records before Confirm.
- The same record shapes as today, so the billing triggers and the accounting export are unchanged. Prove it by comparing the export for a test pair made both ways.
- Off by default behind a switch. Tested on a separate copy of the database first; SQL is run by Tobiloba.

## Related
Isaac's replacement billing rule of 10/07 (the original clinic row is the billable row; a replacement is fulfillment), `makeReplacementFinalQcEntry`, `applyReplacementCorrection`, `replacementJobFor` in `apps/techflow/src/index.html`.
