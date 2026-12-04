# Releases: what is live, and what is staging only

Verified 2026-11-02 against the live file (fingerprint `a5b3ef942250`, tag `prod-2026-11-02b`). How production and staging relate, and how to re-check any of this, is in [Environments](engineering/ENVIRONMENTS.md).

**Merging to `main` is not a release.** A release is a verified patch deployed to production, recorded as a commit on `prod-snapshot` with a `prod-YYYY-MM-DD` tag. Only Tobiloba says when that happens, per push.

## Production releases

Newest first. Each row is one deploy. The tag points at the `prod-snapshot` commit holding the exact live bytes after that deploy; `git show <tag>` shows the commit message. The scripts that made each one are in [`tools/deploy/history/`](../tools/deploy/history/) (the newest, `*_20261028a`, are in [`tools/deploy/`](../tools/deploy/)).

| Tag | Date | What went live |
|---|---|---|
| `prod-2026-11-02b` | 2026-11-03 | **Return to Stock bundle** (Isaac): Return to Stock section under the check-in form (Admin Panel and Taylor's My Work) with provider link, Reported and Actual shock counts, date drop-down, Bill later (asks first), blue Return to stock and bill (always asks); Return to TRT Stock removed from the Outcome list; Clinic name prompt prefilled; movement history newest first; shock counts in the Billing Log and export; Client History popup provider-link row and completed-in-stock fix; new tabs follow the intake-desk role (`can_triage_ready_queue`) plus admins. Needs migration 89 (applied); migration 90 not applied (app falls back). Not shipped: speed fixes, scrap, Scrapped tab, bell filter, part filter, design polish, the TRT Stock row details window. Click audit could not run (browser crashed on load, live too). |
| `prod-2026-11-02` | 2026-11-02 | **Where it is + how to find it** (Isaac: "push that live"): when a serial typed in Ad-Hoc Entry is already an open unit, the message now also gives the click path to it (for example Held Units, Credit Hold, search, add to Active Job). One statement changed (`doAhLookup`) and one helper added (`openJobPath`); nothing else. Checked on 470 real serials against the previous live file: 217 messages identical, 214 gained a path, none lost wording. Click audit identical to the previous live file (the same 3 existing Recharge button errors). Rollback: `tools/deploy/rollback_prod_20261102a.js` (previous deployment `dpl_Fn32R5cDTHyu48h1Rb7cHWik7Gmn`) |
| `prod-2026-10-28` | 2026-10-28 | **View-only accounts** for people outside the company (database migration 88): admin adds them under Team, they sign in with their own email and a password, read-only enforced in the database |
| `prod-2026-10-21` | 2026-10-21 | Tech Activity names the clinic's original unit for a replacement |
| `prod-2026-10-20c` | 2026-10-20 | Confirmed Shipments says "Picked up" |
| `prod-2026-10-20b` | 2026-10-20 | TRT Stock units show which clinic they "Came from" |
| `prod-2026-10-20` | 2026-10-20 | Scan to Ship shows the date the tracking number was added |
| `prod-2026-10-19d` | 2026-10-19 | Waiting on Replacements (search, My / Other Techs, sidebar, bell and feed, move to Ready Queue) |
| `prod-2026-10-19c` | 2026-10-19 | Accounting export writes real characters instead of HTML entities |
| `prod-2026-10-19b` | 2026-10-19 | Billing export shock-count fix |
| `prod-2026-10-19` | 2026-10-19 | Waiting on Carts: move a job back to Active Jobs |
| `prod-2026-10-16c` | 2026-10-16 | Cartridges in and out in the detail views |
| `prod-2026-10-16b` | 2026-10-16 | Cartridges Out column |
| `prod-2026-10-16` | 2026-10-16 | First deploy that day (see the tag's commit) |
| `prod-2026-09-26` | 2026-09-26/27 | Earlier baseline: merge, auto-merge, clean stock and MTS billing, Tech Activity, shock-field rules, doctor-name visibility, error monitoring |

## Staging only: built, tested, **not live**

These are in the source and on the staging link but **not** on production. Derived on 2026-11-01 by comparing the live file with a fresh build of the current source: 49 changed and 48 added top-level functions, and nothing that exists on live but not in the source. The grouping below is by function name; confirm in the code before relying on a detail.

| Change | Main functions |
|---|---|
| Intake desk role (Taylor's duties as a permission) and the unit edit panel (pencil, "Move to") | `isIntakeDesk`, `canEditUnitDetails`, `unitEditPencil`, `openUnitEdit`, `saveUnitEdit`, `moveUnitFromPanel` |
| Ad-Hoc Credit Hold prompt, "where it is sitting" message, El_Pos field | `creditHoldAdHoc*`, `syncQuElPos` |
| Check-in lists and "checked in by"; Provider Form link; recharge and provider links in popups | `checkedInByText`, `addRechargeLinkToDetails`, `openJobPath`, `renderMyCheckIns`, `renderCheckedInTriage` |
| "Shipped (replacement <tracking>)" shown instead of a stuck Final QC status; Final QC disclaimer removed | `finalQcShippedVia`, `finalQcShippedLabel`, `renderFinalQcList` |
| Export and Tech Activity wording for replacements (units here / not here, MTS terms) | `exportKeptReplacedLabels`, `techActivityStatusBadge`, `stockJobReplacementShipped` |
| TRT Stock check-in asks "already replaced?" and a new Clinic Replaced Stock tab (table exists from migration 87, still empty) | `rtsReplaced*`, `renderReplacedStockTab`, `logClinicReplacedStock` |
| **2026-11-02 (Isaac call).** Movement history for every serial (Lookup and the Client History popup, read from the audit log); the My Work bell lists only the signed-in person's moves (admins can switch to everyone's); Send to MTS removed from the Outcome list for new jobs (old MTS jobs keep it); provider link always shown in the Client History popup; **Return to Stock** tab: a TRT Stock check-in waits for its provider sheet and a blue button bills it (needs migration 89, not applied: until then check-in bills at once as before) | `serialMoveHistHtml`, `loadMovementHistory`, `renderMoveFeed`, `outcomeOptionsHtml`, `renderRtsBillTab`, `rtsBill`, `rtsSaveLink`, `billingHoldReady` |
| **2026-11-02 evening (Isaac's answers).** No more Send to MTS on new jobs (old MTS jobs keep it); a unit Taylor checks in to TRT Stock now saves the doctor when one is typed, and the billing export and billing screen show the clinic it came from (`rtsCheckInOrigin`) and the doctor, **an export change Isaac approved**; Return to Stock history; "clinic that got the replacement" box (migration 90, not applied); "Sent to Final QC" no longer shown for stock work that skips Final QC. **Speed:** date helpers build their formatter once and remember results (Live Room draw 6 s to 0.3 s on real data); a menu click reuses the working set while live updates are connected and it was refreshed in the last 5 minutes | `rtsCheckInOrigin`, `nyDateFromTs`, `etDateAndSecs`, `shopDayFromTs`, `refreshServiceDataForNav` |
| **2026-11-02 night: scrap like a replacement.** Scrapping a clinic's unit can name an optional replacement (same box as Replacement; a TRT Stock unit is unchanged). After the scrap saves, the replacement goes to Final QC as fulfillment only with a no-charge line (nothing new is billed); a new **Scrapped** tab next to Held Units lists scrapped units and their replacement. Open billing question for Amanda: a scrapped unit has no billing line of its own, so the clinic is not charged for the scrap or the replacement | `replacementSnApplies`, `scrapReplacementFulfillment`, `renderScrappedTab`, `makeReplacementFinalQcEntry` |
| **2026-11-02 late (Isaac's review of staging).** "Return to TRT Stock" removed from the Outcome list too (kept only on a job that already carries it); after Taylor checks a unit in to TRT Stock a **Return to Stock section** appears directly under the check-in form (Admin Panel and Taylor's My Work Check-In; a section on the page, not a pop-up) with the unit, clinic name, doctor, check-in date, replacement answer, the provider link field and three buttons: **Bill later** (hides it from the section; it stays in the Return to Stock tab), **Save link**, and the blue **Return to stock and bill**, which **always asks before billing** (with or without a link); the replacement prompt's field is simply **Clinic name**, filled in with the clinic typed at check-in; movement history shows the **newest step first**. Checked on the real database inside a rolled-back transaction: held unit not billed, link alone does not bill, bill creates exactly one line | `openRtsBillBox`, `rtsBill`, `outcomeOptionsHtml`, `loadMovementHistory`, `openRtsReplacedAsk` |
| **2026-11-02 later (Isaac's second review).** The Return to Stock section under the check-in form stays on the screen (an empty one says nothing is waiting) and has a **drop-down by check-in day**; **Bill later asks for confirmation** before it hides a unit (it only hides it from that section; it stays in the Return to Stock tab); next to the provider link there are two shock boxes, **Reported shock count (optional)** and **Actual shock count (required to bill)**, in the section and in the tab. Both are saved in the same update that releases the hold, so the billing line carries them (checked on the real database in a rolled-back transaction: actual and reported both arrive on the billing line), and the **Billing Log shows "Reported shock" and "Actual shock" columns**; the accounting export already has both columns | `renderRtsInline`, `rtsInlineLater`, `rtsBill`, `rtsSaveLink`, `renderBillingTable` |
| Waiting-for-Replacement: delete box offers "Link to the replacement" (merges, voids nothing) | `openWaitDelete`, `waitLinkToReplacement`, `waitDeleteChoose` |
| Voids and Corrections screen shows notes and clinic | `renderVoids` |
| Client History column, density and fit preferences | `historyCols`, `historyPrefGet`, `toggleHistory*` |
| Recharge sheet shot counts filled from the shock count; compliance button fixes | `rcShotsFromJob`, `rcSetAllCompliance`, `rcApplyPreset` |
| Staging banner and trace (staging only by design) | `STAGING_TAG`, `isStagingHost`, `installStagingTrace` |

Also staging-only: `feature/ui-redesign-v2` (the visual redesign) and the separate-staging-database tooling ([Environments](engineering/ENVIRONMENTS.md#separate-staging-database-not-done-yet)).

To put any of these on production: build it as its own small patch on the current live bytes, verify the patched file, ask for the go-ahead, deploy ([Deployment](engineering/DEPLOYMENT.md)).

## Infrastructure changes

| Date | Change |
|---|---|
| 2026-10-29 | Database compute raised from Nano to Micro (free on the Pro plan). Working days were draining the disk IO budget (about 25 to 40% most days, falling to 14% by midweek, refilling to 100% over weekends). Watch the Disk IO balance at the end of each working day; if it keeps ending under about 30%, move to Small. |
| 2026-10-28 | Migration 88 applied (external viewers) and deployed to production |
| 2026-10-22 | Migration 87 applied (clinic replaced stock) |

Known load drivers found while investigating (cumulative since the stats reset 115 days earlier, not a single day): the full working-set reload every 90 seconds on every visible desk; the Replacements view query (about 0.3 s, 58,000 calls); the Audit Log screen's paged reads (every 8 seconds while open); and the realtime change feed. The live push between desks is what keeps every desk current instantly; the 90-second reload is only a safety net.

## 2026-11-15a
TRT Stock select and move to Needs Work/Review (admins only). Deployment dpl_G9tQNpK38ehnVjxTwYuKTJXEMncb, file sha ea7ae705eb66; previous (rollback) dpl_7L3sZENJ3an9UVgS731463YAdMxj. Scripts: tools/deploy/make_trt_select.js, deploy_prod_20261115a.js, rollback_prod_20261115a.js.

## 2026-11-16a
Unit edit pencil and panel on Ready Queue and TRT Stock rows (admins and Ready Queue triagers). Deployment dpl_HQARMqXasfz5EZXjhK3sBSr2YDig, file sha 9b30da1cb8e4; previous (rollback) dpl_G9tQNpK38ehnVjxTwYuKTJXEMncb. Scripts: tools/deploy/make_unit_edit.js, deploy_prod_20261116a.js, rollback_prod_20261116a.js. Test: tools/tests/test_unit_edit_live.js.

## 2026-11-17a
Visual package: top navigation with a More menu, Stats tiles, Active Jobs card layout, stylesheet layer, Important List name and tab position, "Live" labels removed, Return to Stock tab last. No database call, billing or export code added. Deployment dpl_D2KfStHCEWFzjMcZ7G2XTzhKnE7b, file sha 52a2499a2960; previous (rollback) dpl_HQARMqXasfz5EZXjhK3sBSr2YDig. Scripts: tools/deploy/make_ui_package.js, deploy_prod_20261117a.js, rollback_prod_20261117a.js.

## 2026-11-17b
Functional package from Isaac's calls (billing behaviour unchanged): Important List reason-first intake, assign and priority change, Awaiting Original Return, recharge sheet rules, KPI range, audit clinic, accounting export writes an Audit Log line, record summary before Transfer to Final QC, check-in desk and duties fallback. Ad-Hoc Return to Stock guard (canDoReturnToStock) included. Deployment dpl_4YbrgDn4EWi3h2cF4JqksaTqBvQ8, file sha 955c1887c922; previous (rollback) dpl_D2KfStHCEWFzjMcZ7G2XTzhKnE7b. verify_static: no database writes or RPCs added. Scripts: tools/deploy/make_functional_package.js, hunk_patch.js, deploy_prod_20261117b.js, rollback_prod_20261117b.js.
Deliberately NOT shipped (staging only): compact Client History, update watcher, staging trace, serial-type prompt, tech-note author tagging, wait-delete choice, Taylor "Edit replaces Grab", carts switch and green Transfer button, the Edit link on saved Awaiting rows, unknown-replacement logging changes. Migration 97 (duties) still not applied.

## 2026-11-25c

Pushed with Tobiloba's go (2026-11-25, "push live"). Deployment dpl_C2xVtkAKnoZi3QmH8mZF1MBnLX6f, file sha 96f2f7d5932e; previous (rollback) dpl_D1qLf6xVuKvzQAJSH4wBWunGj1Zm (file b92fe432f772). Scripts: tools/deploy/make_prod_20261125a.js (OLD_FILE / NEW_FILE env), deploy_prod_20261125c.js, rollback_prod_20261125c.js. Contents: Important List Add to active jobs (and claiming an entry) grabs the stock unit for a REPLACING entry whose serial is in the TRT Stock pile (OP155003978); the pile rule no longer counts the unit that came in on a job that shipped a replacement as having left (OP155003905). First release through tools/release_gate.js (0 new failures). Held back: the email-link redirect. Checks: proof byte-for-byte, static, browser, lint 0 no-undef, click audit only the 3 old Recharge compliance errors.

## 2026-11-25b

Pushed with Tobiloba's go (2026-11-25, "push live"). Deployment dpl_D1qLf6xVuKvzQAJSH4wBWunGj1Zm, file sha b92fe432f772; previous (rollback) dpl_8jaKLpyvG8H8EH7kXhkizm5wqN5v (file 03056b926a59). Scripts: tools/deploy/make_prod_20261125a.js (OLD_FILE / NEW_FILE env), deploy_prod_20261125b.js, rollback_prod_20261125b.js. Contents: the ? FAQ rewritten by job type to match the real buttons; Important List shows the cartridge count on the table row and on the job card; the red highlight in My Active Jobs returns for jobs with no serial of their own; Add to active jobs (and assigning) builds the job even when the entry has no app type. Held back: the email-link redirect. Checks: proof byte-for-byte, static, browser, lint 0 no-undef, click audit only the 3 old Recharge compliance errors per account.

## 2026-11-25a

Pushed with Tobiloba's go (2026-11-25, "push the changes live"). Deployment dpl_8jaKLpyvG8H8EH7kXhkizm5wqN5v, file sha 03056b926a59; previous (rollback) dpl_4cLNXD92cNAujB3BreE1UKLCGuyS (file d2d521d87f8f). Scripts: tools/deploy/make_prod_20261125a.js (OLD_FILE / NEW_FILE env), deploy_prod_20261125a.js, rollback_prod_20261125a.js. Contents: TRT Stock pile only holds a unit's newest stock record and drops units that already left (clinic job names it as replacement, or it shipped under its own serial with tracking/scan; display only); a unit that left is not offered as a replacement; Used App / New App job from USED / NEW APPLICATOR Important List entries (no serial, Work Performed None and Outcome locked, Used/New App wording, same stored values as Replacement For App Not Here); claiming or assigning such an entry (and REPLACING APP NOT HERE) builds the job in the tech's Active Jobs; Audit Log serial search also finds replacement records; every date on screen reads MM/DD/YYYY (data and exports stay ISO); pile shows the day the record was made when the check-in date is over a week earlier. Held back: the email-link redirect (dc94217). Checks: proof byte-for-byte, static, browser, lint 0 new no-undef, click audit only the 3 old Recharge compliance errors. Still to run by Tobiloba (not applied): tools/sql/close_stale_stock_records_2026-11-25.sql.

## 2026-11-24a

Pushed with Tobiloba's go (2026-11-24, "push the changes live"). Deployment dpl_4cLNXD92cNAujB3BreE1UKLCGuyS, file sha d2d521d87f8f; previous (rollback) dpl_5ugiBq2zior2RZdHSc7cLnYrxDb3 (file ae2d826e4fb9). Contents: Important List entries with only a prefix serial follow the clinic's open job (status, where it is, Final QC highlight); cartridges on any entry (bold, admin-editable); Picked up status for handed-over pickups; the job's tech under the assignee; Added by column; Add to active jobs builds the job for new/used/not-here entries; Waiting on Replacements is its own tab with search; an assigned entry waiting with another tech reads Assigned and the assigned tech gets Pick up & add SN; the Final QC Queue view shows the Important List instead of Return to Stock. Held out: the email sign-in redirect (commit dc94217, staging only). Checks: proof byte for byte, static, browser, lint same as live; the click audit's only 3 errors per account (Recharge compliance Select All / Deselect All / Restore Default) are unchanged code that also throws on live. Scripts: tools/deploy/make_prod_20261124a.js, deploy_prod_20261124a.js, rollback_prod_20261124a.js.

## 2026-11-23b

Pushed with Tobiloba's go (2026-11-24). Deployment dpl_5ugiBq2zior2RZdHSc7cLnYrxDb3, file sha ae2d826e4fb9; previous (rollback) dpl_4r3gEUFPpHR3jEyWWDkEhLBKJ8tW (file db9c98dcecc9). Contents: the Important List status keeps showing Failed QC after the unit goes back to the tech and names the waiting/hold/MTS place (John's 3084); the orange 'units not listed here' box on Final QC removed. Scripts: tools/deploy/make_prod_20261123b.js, deploy_prod_20261123b.js, rollback_prod_20261123b.js. The email-link redirect change (dc94217) is staging only and is NOT in this release.

## 2026-11-23a

Pushed with Tobiloba's go ("push all of them together"). Deployment dpl_4r3gEUFPpHR3jEyWWDkEhLBKJ8tW, file sha db9c98dcecc9; previous (rollback) dpl_B9Zs1yankXcnh9UJBpKBqQfyTnn5 (file 54811644739b). Scripts: tools/deploy/make_prod_20261123a.js (base commit 9b8b24c), deploy_prod_20261123a.js, rollback_prod_20261123a.js.

What changed: Lookup shows details first with the step by step below, a replacement record says "Sent out <serial>" and "Their unit <serial>", and "Right now" reads "Status". Job pop-up names both units. Steps say "sorted to X from Y", where Taylor sent a unit at check-in, and show Important List add and assign steps in red. Important List: one shared search for the side tab and My Work (a leftover search says so and can be cleared), a job for a listed clinic links to its entry, and an Add to active jobs button that only shows before work starts. From MTS check-in asks only New App (Held Units > Returned from MTS) or Repair from MTS (TRT Stock > Needs Work > From MTS); no billing. MTS-return units with no clinic read TRT Stock with "Repaired app from MTS". Removing a replacement job puts its stock unit back in the TRT Stock pile. No change to the accounting export or to any database write kind.

Checked before deploy: proof (edit list reproduces the new build byte for byte), verify_static, verify_browser (login pixel-identical in 3 themes), click audit identical to live (2041 vs 2038 buttons; the same 3 existing Recharge button errors), lint identical to live, new tests pass on the patched file and on the live file after deploy.

## 2026-11-22a

Pushed with Tobiloba's go ("push the updates live, all of them"). Deployment dpl_B9Zs1yankXcnh9UJBpKBqQfyTnn5, file sha 54811644739b; previous (rollback) dpl_B5hBD4bGtWLEqMqcovWNK5u9aisg (file b457f237b924). Scripts: tools/deploy/make_prod_20261122a.js (base commit bcc0512), deploy_prod_20261122a.js, rollback_prod_20261122a.js.

What changed: every staging-only item of 21-22 Nov. TRT Stock units cannot go to the Ready Queue; no automatic % on shock counts and Outgoing follows Actual; tab order and clean-up; Waiting Return own drop-down tab; Return to Stock history under Return to Stock; stats Today / 7 days / All time; dark-mode typed text; From MTS check-in and TRT Stock Needs Work > From MTS; Final QC loses the TRT Stock button; Team All Users drop-down with Parts Replaced under it, Work Done Types card removed; designed pop-ups and styled drop-down lists; Billing Log highlight pencil (needs migration 99, applied); serial click opens its service history; Lookup history as cards with a plain-words numbered Step by step list (newest first, check-in reads Checked in by <name>); clinic search results as cards with a Right now line. Accounting export code unchanged.

Checked before deploy: proof (edit list reproduces the new build byte for byte), verify_static, verify_browser (login pixel-identical in 3 themes), click audit identical to live (3 existing Recharge button errors), lint identical to live, new tests on the patched file. Live is byte-identical to the verified file.

## 2026-11-21a

Pushed with Tobiloba's go ("push live"). Deployment dpl_B5hBD4bGtWLEqMqcovWNK5u9aisg, file sha b457f237b924; previous (rollback) dpl_8nH8nwgk4c2gBqmyhjJowwciB8v3 (file 3b440675739e). Scripts: tools/deploy/make_prod_20261121a.js (base commit c7188ce), deploy_prod_20261121a.js, rollback_prod_20261121a.js.

What changed (Isaac 2026-11-21 call: every Return to Stock Taylor bills has its own line): two statements. `rtsOriginLine` also finds the clinic from the billing line when the note has no "Came from" (from 2026-11-05 on, so older exports do not change); `renderBillingTable` lists Taylor's Return to Stock line above the service line on the Billing Log screen. Nothing stored changes; re-exporting any range from 2026-11-05 adds the lines.

Checks: edit list proved on the old build; verify_static and verify_browser pass; click audit only the three Recharge compliance buttons that already fail on live; on all 2,443 real export lines the patched file adds exactly 4 lines (OP155S006930 Katie Andrew PT, OP155S003058 McCowan, OP155S005714 and OP155S005022 Elite Care) and removes none.

Still not in the export, on purpose or open: the 9 MTS returns (Isaac 2026-11-20 decision), OP155003991 (no clinic recorded). The Billing Log screen still shows only the newest 100 records.

## 2026-11-20b

Pushed with Tobiloba's go ("deploy it now"). Deployment dpl_8nH8nwgk4c2gBqmyhjJowwciB8v3, file sha 3b440675739e; previous (rollback) dpl_hWTbqprUJ4cRqMv7PgtyipRu3S1G (file 75c57d5b90cf). Scripts: tools/deploy/make_prod_20261120b.js (base commit b461955), deploy_prod_20261120b.js, rollback_prod_20261120b.js.

What changed (Isaac 2026-11-20 call and review): the Return to Stock history keeps every return Taylor logged (also under the Billing Log, status shows only Billed on <date> or the other status); Awaiting Original Return is one list titled Replacement for App Not Here; the export gives Taylor's Return to Stock check-in its own line under the clinic the unit came from (no technician, no doctor on stock lines) and a unit still being worked exports only that line; stock service lines say only TRT Stock in Outcome; units logged as returned from MTS (plain Return to Stock) are left out of the export and the Billing Log; a Return to Stock check-in with no clinic asks if it is back from MTS; moving a record to TRT Stock names it TRT Stock when it has no real clinic or is back from MTS, and asks whether the clinic was already replaced when it has a real clinic; a plain REFURB cannot be saved with the pressure sensor with oil part.

Not shipped: the 10-21 kept / replaced MTS wording (exportKeptReplacedLabels; Isaac has not answered), serial-type prompt, tech-note author tagging, update watcher, staging trace, Client History part filter and grouped Service History, Waiting list delete choice, Edit link on Awaiting rows. No billing amounts or billing types were changed by the release; the database corrections made the same day (migration 80 column, pressure sensor install backfill of 91 serials, 9 MTS-return billing lines to TRT Stock service, 7 records renamed TRT Stock, 2 clinic names restored) were run by hand as SQL.

Checks on the patched file: edit list proved on the old build; verify_static and verify_browser pass; ESLint identical to live; click audit only the three Recharge compliance buttons that already fail on live; 19 related tests pass on the patched file and the new tests pass on the live file after the deploy; export lines compared with live on real data for 11-12 to 11-20 (228 against 247 lines).


## 2026-11-20a

Pushed with Tobiloba's go ("push it live, you have my go ahead"). Deployment dpl_hWTbqprUJ4cRqMv7PgtyipRu3S1G, file sha 75c57d5b90cf; previous (rollback) dpl_DZxd3GyvUJxaXiee3spDBiUEuJis (file 274144e61ede). Scripts: tools/deploy/make_prod_20261120a.js (base commit ef29b05), deploy_prod_20261120a.js, rollback_prod_20261120a.js.

What changed: sending an app to Waiting on Carts is switched off everywhere (Isaac 2026-11-14 and 2026-11-19). The Final QC "Waiting on carts" button and the job card button are gone (the job card one is not in the page at all), the Outcome guide no longer mentions it, and the functions and the two database calls behind them refuse and write nothing. The Waiting on Carts tab and menu item now show only to admins and Final QC, and only while something is waiting, so the tab disappears by itself once Leithan clears the list; units already waiting are untouched (move back and send to Final QC still work). Transfer to Final QC is green (Isaac 2026-11-14). Production had none of the switch before: cartsSendOn was added, and its gates were put into renderActiveJobs, onInlineWorkChange, renderFinalQcList and saveInlineUpdate as literal replacements because those statements carry other held-back features on live.

Not shipped (still staging only): update watcher, staging trace, part filter, grouped Service History, Add to Important in Client History, serial-type prompt, tech-note author tagging, Waiting list delete choice, Edit link on Awaiting rows.

Checks on the patched file: edit list proved on the old build; verify_static and verify_browser pass; ESLint identical to live; click audit only the three Recharge compliance buttons that already fail on live; carts tests pass on the patched file and on the live file after the deploy. No database write added or removed.


## 2026-11-19b

Pushed with Tobiloba's go ("i give you the go ahead to push live"). Deployment dpl_DZxd3GyvUJxaXiee3spDBiUEuJis, file sha 274144e61ede; previous (rollback) dpl_72s5s55aQfBRdvxDbTHnixQFiZNL (file 32e1164b0d34). Scripts: tools/deploy/make_prod_20261119b.js (base commit 69a7c5f), deploy_prod_20261119b.js, rollback_prod_20261119b.js.

What changed: Final QC asks for Electrical Safety on a replacement made from a TRT Stock refurb and writes it to the stock unit's own recharge sheet (backfilled onto an existing sheet, or a new one under TRT Stock with the refurbing technician's initials); Recharge/DHR Required reads Yes for it; Important List handled history has a drop-down per day; My History hides an old replacement serial on a unit's own stock job; check-in warns when a unit passed Final QC but was never confirmed shipped (confirm to carry on, note added to the check-in, audit entry); every accounting export now keeps an exact copy (audit line "Accounting export snapshot", left out of the Audit Log screen and its exports) and the "Amanda export" section of the Billing Log shows and downloads them, for one person only.

Amanda export is switched on per person by a hidden entry in user_tab_access.extra_tabs ("amanda_exports"). It is not a column in Who sees which tabs, not in that screen's download and not in its change-log line. It is NOT switched on for anyone yet: run the UPDATE in the reply to Tobiloba to give it to Isaac.

Not shipped (still staging only): carts switch and green Transfer, Waiting list delete choice, Edit link on Awaiting rows, update watcher, staging trace, part filter, grouped Service History, Add to Important in Client History, serial-type prompt, tech-note author tagging.

Checks on the patched file: edit list proved byte for byte on the old build; verify_static and verify_browser pass; ESLint identical to live (no-undef zero); click audit only the three Recharge compliance buttons that already fail on live; new tests pass on the patched file and on the live file after the deploy. New database writes use tables and calls the app already used: an audit line per export (copy of the file), and recharge_generations insert/update for the TRT Stock unit at Final QC.


## 2026-11-19a

Pushed with Tobiloba's go ("push these changes"). Deployment dpl_72s5s55aQfBRdvxDbTHnixQFiZNL, file sha 32e1164b0d34; previous (rollback) dpl_o4TejyYte54VkUQPWQTDZysR8mgm (file 63a5f56aecfa). Scripts: tools/deploy/make_prod_20261119a.js (base commit 1b7be33), deploy_prod_20261119a.js, rollback_prod_20261119a.js.

What changed: Important List (stacked cells, buttons side by side, wider search box, count with room), Billing Log (table full width, side panels below), Return to Stock (link box and buttons flex) with no sideways scrolling; compact Client History (Compact, Fit to screen, Columns menu, always-visible scrollbars, full screen above the top bar); My History App SN beside the clinic plus a Replacement SN column; Client History status reads Passed Final QC until the shipment is confirmed. Database writes and billing code unchanged (verify_static: no write or RPC added or removed).

Compact Client History was taken from the new build as new statements plus the small hunks of three statements (toggleHistorySheetFull, historyMoreRowHtml, historyTimelineHtml) and 14 stylesheet lines; each of the three became the new build's statement exactly. Not shipped (still staging only): part filter, grouped Service History, Add to Important in Client History, carts switch and green Transfer, Waiting list delete choice, Edit link on Awaiting rows, update watcher, staging trace.

Checks on the patched file: edit list proved byte for byte on the old build (Part 1); verify_static and verify_browser pass; ESLint errors identical to live (no-undef zero); click audit only the three Recharge compliance buttons that already fail on live; new and updated tests pass on the patched file; live fetched after the deploy was byte-identical.


## 2026-11-18a
Isaac's review changes of 11-17 and 11-18, pushed with Tobiloba's go. Deployment dpl_o4TejyYte54VkUQPWQTDZysR8mgm, file sha 63a5f56aecfa; previous (rollback) dpl_4YbrgDn4EWi3h2cF4JqksaTqBvQ8 (file 955c1887c922). Scripts: tools/deploy/make_prod_20261118a.js (edit list proved byte for byte against the old build, then replayed on the live bytes), deploy_prod_20261118a.js, rollback_prod_20261118a.js. Billing and the accounting export are unchanged; no database change.
What changed: Parts Replaced as the grouped list with a check box on every part; job card layout (Parts full width, compliance items below Parts and shown on every job, Tech Notes and Provider Form Link, compact actions); darker field titles; record summary wording; "Outgoing unit goes to" removed; shock 100% follows # / % and the 100% buttons read 100k; PASSED QC tag until scanned out; Live Room Passed Final QC and Confirmed Shipped; Flag Priority accepts a Ready Queue unit and has a CARTS reason; Waiting list: "Ready Queue (urgent)" removed; Important List moved under Operations, status tracker (Open, Assigned, In progress, Waiting for Final QC, Passed Final QC, Shipped), Final QC and admins can claim, Final QC marks handled, everyone sees every open entry and who has it, admin edit of serial and app type, handled history shows the job and a tracking box for carts (saved as an audit line), "On Important List" wording; Return to Stock tab moved up, "Replacements for apps not here" as its own section, Awaiting Original Return no longer repeats Return to Stock history (which gains "Replaced by"); work-sent-on chart tooltip readable in dark mode; side menu toggle tinted.
Deliberately NOT shipped (staging only): carts switch and green Transfer, Waiting list delete choice, Edit link on Awaiting rows, compact Client History, update watcher, staging trace.
Checks run on the patched file: verify_static, verify_browser (login screen pixel-identical in all three themes), click audit (only the three Recharge compliance buttons that already fail on live), ESLint no-undef zero, whole test suite compared with the same suite on the live file (no test fails on the patched file that passes on live; 64 against 74). Also: tools/deploy/prod-snapshot was not updated for the releases since 2026-11-02b.

## Staging only since 2026-11-30 (not live)

From the 11/30 call. Commit 9177726. New and Used App follow the job (fixes a gap in 2026-11-25a: an entry with a full serial left its job unlocked); a job with no received unit cannot be sent as Return Same Unit; New App and Used App outcomes for None and Checked/Cleaned (stored like Replacement For App Not Here, with a [New App] or [Used App] tag in technician notes, which also appears in the export notes column); Mark Handled needs tracking, pickup or cart tracking; Most Used Parts on the Live Room and KPI Dashboard with a period filter and top three per technician (electrode left out); numbers on the work type chart; full shot count follows App Type; Client History newest activity first; Send Feedback; Avg Wait On Carts tile removed. Tests: `tools/tests/test_nov30_batch.js`.

Added the same day (commit c8d1ebd), also staging only: one period filter for the whole KPI Dashboard (Current, Last month, Last quarter, Past 12 months, Year to date; past periods are worked out in the page and were checked against the database for three periods, voided jobs left out); the old part-drivers bar chart removed and the electrode left out of the parts trend; developer wording rewritten across the app; Track a part on the Team screen, hidden until migration 100 (`20261130000100_track_parts.sql`, not applied) is run. Test: `tools/tests/test_nov30_kpi_period.js`.

Third batch, same day, staging only (commits 41b69d1, 3f097d2). Speed: jobs, billing lines, QC results and stock load side by side (11 requests instead of 25 at current sizes; about half the time against a pretend server with equal delay per request, not timed on the live network); overlapping reloads share downloads and a caller never gets data fetched before its request; full reload every 5 minutes while the live channel is connected (90 seconds if not), TRT Stock still every 90 seconds; live billing updates copy every field; the accounting export downloads fresh data first. Important List entries and the History job are raised cards. Sent to Final QC per technician on the KPI Dashboard. Floating QC Note removed. Migration 100 (track parts) was found applied on 2026-11-30. Test: `tools/tests/test_nov30_speed.js`. Full suite, name scan and click audit passed on this code.

Staging only, 12/01: assigning an Important List entry only assigns (the technician presses Add to active jobs; reassigning moves a job the first technician has not started work on). One-card stock replacement decisions recorded in `docs/design/ONE_CARD_STOCK_REPLACEMENT.md`; not built.

Source only, 12/03 (not in the prepared release 2026-12-02a, not on staging: the Vercel token expired on 12/02): the Important List handled history shows who added each entry, who it was assigned to and by whom, who did the work and who marked it handled. "Assigned by" is read from the audit line written with the assignment. Test: `tools/tests/test_handled_history_who.js`.

Source only, 12/03 (not in 2026-12-02a, not on staging): deleting an Important List entry writes a full record first and is refused if the record cannot be written; the handled history has a Deleted drop-down (deleted entries, and jobs removed from Active Jobs for listed customers); the delete box warns when the unit has been worked on; an entry with no job says why. Tests: `test_important_deleted.js`, and `test_important_history_live.js` (read only, live rows), which the release gate now runs: 20 failures on the live file, 0 on the prepared release and the source.

## Production 2026-12-03a (deployed 12/03/2026)
Fingerprint `784ae597e045`, deployment `dpl_Hbk6eFxopBpV8Uh8sMpDHs58dgQp`; rollback: `node tools/deploy/rollback_prod_20261203a.js` (back to `dpl_C2xVtkAKnoZi3QmH8mZF1MBnLX6f`). 2026-12-02a was prepared and never deployed on its own; it is included here with the 12/03 Important List changes (who did what, Deleted list, delete record and warning, no-job reasons). Held out: the email sign-in redirect and the faster-loading block. Gate: 0 new failures (61 pass, 20 known stale); static and browser checks passed; click audit: only the three errors already on the previous live file. After deploy: live file byte-identical, live-data history rule passes. The 2026-12-02a "source only / staging only" notes above are superseded by this entry. Not yet done: exact live bytes committed to `prod-snapshot`; staging not updated.

## Production 2026-12-04a (deployed 12/04/2026, about 4:50 AM Eastern)
Fingerprint `cb75240fc237`, deployment `dpl_7SZd69AkYYDcHrUmznmBKzqC1d34`; rollback: `node tools/deploy/rollback_prod_20261204a.js` (back to `dpl_Hbk6eFxopBpV8Uh8sMpDHs58dgQp`). Contents: handled history search finds the job's serial and the unit sent, and reloads after Mark Handled and Delete; deleted items behind a trash button with their own pop-up; an entry with a partial serial follows the clinic's own job, not the stock work on the unit sent; a replacement for an app that is not here no longer shows the clinic's unit as shipped or warns about it at check-in; one-card stock replacement and unit swap, switched off unless the page is opened with `?onecard=1` (its billing lines have not been checked by Amanda). Held out: the email sign-in redirect and the faster-loading block. Gate: 0 new failures (67 pass, 20 known stale); static and browser checks passed; click audit: only the three errors already on the previous live file. After deploy: live file byte-identical, live-data history rule passes. Release build note: OLD must be the build input of the last release (commit d4a7cff for this one, 0828e54 for the next), with the held-out blocks taken out. Not yet done: exact live bytes committed to `prod-snapshot`.
