# Work Done / Applicator Flow — Audit

Written 2026-08-27. No production code changed by this doc — findings only, per Isaac's instruction. Every item below was confirmed by reading the actual live code/schema/data, not inferred from what the labels sound like they should do. Three items (the schema-split, TRT Stock/RETURN TO STOCK overlap, and the unevaluated-stock-as-replacement gap) were already found and designed against during the Work Done schema work — referenced here rather than re-explained; see `docs/WORK_DONE_MIGRATION_PLAN.md` for full detail. Everything else here is new, found specifically for this audit.

---

## 1. `work_done` conflates three unrelated axes

**Current behavior:** One column mixes what was physically done (REFURB/REPAIR/…), what happens to the unit (REPLACEMENT/RETURN TO STOCK/…), and why it failed (BAD CHIP).

**Why it could cause a problem:** Confirmed load-bearing across 91 references — every conditional field, routing rule, and KPI regex has to guess intent from a compound label instead of reading a real field.

**Recommended behavior:** The `work_performed`/`outcome`/`shipment_context`/`replacement_source` split, already designed and Phase 1 (schema + backfill) already live. See `docs/WORK_DONE_MIGRATION_PLAN.md`.

**Schema/code change required:** Yes (phases 2-4 not built yet)
**Priority:** High

---

## 2. BAD CHIP is a failure cause wearing a Work Done label

**Current behavior:** BAD CHIP sits in the same dropdown as REFURB/REPAIR, but `repair_parts` already has a real `faulty-chip` reason chip — confirmed live in that table.

**Why it could cause a problem:** A tech has to choose between two places to record the same fact, and BAD CHIP as selected gives no information about what was actually *done* to the unit (repaired? scrapped? sent to MTS?) — it's a cause, not a disposition.

**Recommended behavior:** Retire BAD CHIP as a Work Done value; the existing `faulty-chip` chip is the one real place for this fact. Already the plan for the schema split (§3 of the migration doc); the 1 historical BAD CHIP row is already flagged `unknown_legacy` rather than guessed.

**Schema/code change required:** Yes (already scoped, not yet built)
**Priority:** Medium

---

## 3. RETURN TO STOCK (Work Done) and the TRT Stock checkbox (Ad-Hoc) are two different paths to the same event

**Current behavior:** Selecting RETURN TO STOCK as Work Done logs it as completed work on a job. Checking the separate "TRT Stock" checkbox on Ad-Hoc Entry skips work-logging entirely and routes straight to stock. Both end with a unit sitting in TRT Stock, captured two structurally different ways.

**Why it could cause a problem:** Two technicians doing conceptually the same thing ("this unit is going into stock") produce differently-shaped records — one has a real work history, one doesn't. Reporting/KPIs built against one path silently miss the other.

**Recommended behavior:** Consolidate into one intake-shortcut + one real stock-refurb job, per the core-return design in the migration doc (§6, `stock_records` table already live and empty).

**Schema/code change required:** Yes (already scoped, not yet built)
**Priority:** High

---

## 4. Nothing stops a tech from pulling an unevaluated stock unit as a Replacement SN

**Current behavior:** `appSnLooksValid()` checks that a Replacement SN *looks like* a real serial (right prefix, digit format). It does not check whether that unit has actually been inspected/refurbished — a brand-new core return sitting in stock, never opened, can be typed into Replacement SN and shipped to a clinic today.

**Why it could cause a problem:** A customer could receive a unit that was never actually evaluated or refurbished — a real quality/compliance exposure, not just a data-cleanliness one.

**Recommended behavior:** The `quarantine → needs_work → ready → allocated → shipped` condition-state design (migration doc §6) — only `ready` units selectable as a replacement.

**Schema/code change required:** Yes (already scoped, not yet built)
**Priority:** Critical

---

## 5. Check-In has no duplicate-active-job guard (new finding)

**Current behavior:** Confirmed directly in `case 'check_in'` — the server-side handler inserts a new `service_requests` row unconditionally. There is no check for whether this exact `app_sn` already has an open/active job elsewhere in the pipeline. (Ad-Hoc Entry *does* have this protection — `doAhLookup()` checks for an open match and updates it instead of creating a duplicate — but that protection is Ad-Hoc-only, not shared with Check-In.)

**Why it could cause a problem:** The same physical applicator could be checked in twice while it's already mid-repair — two live `service_requests` rows for one serial, both able to move independently through Ready Queue → Active Jobs → Final QC → Shipped. Whichever one ships first "completes" the unit while the other keeps existing as an orphaned, confusing duplicate. This is the most concrete version of "situations that could create duplicate applicator records."

**Recommended behavior:** Before inserting, check for an existing non-terminal (`status NOT IN ('shipped','voided')`) row for the same `app_sn` and warn/redirect Taylor the same way Ad-Hoc already does, rather than silently creating a second one.

**Schema/code change required:** Yes (a real code fix, not schema)
**Priority:** High

---

## 6. Client History can't actually reconstruct a replacement chain today

**Current behavior:** Confirmed — `showAppHistory()`/`renderTimelineEvent()` render **only** from `service_requests.tech_notes`. `audit_log` and `correction_records` are both invisible on that screen. The entire "Clinic A → core return → refurb → pool → Clinic B" chain Isaac wants visible currently depends on a specific free-text prefix (`"Used to replace: <clinic> · Work done: <label>"`) staying intact in `tech_notes` forever, on the right record, worded consistently.

**Why it could cause a problem:** There's no structured link between an exchange job and the stock record/job it drew from — it's inferred from prose. If a tech edits or omits that note, or phrases it slightly differently, the chain silently breaks with no error, no orphan-detection, nothing to flag it.

**Recommended behavior:** Once `stock_records` (already live) is actually populated by app code, `core_return_of_order_id` gives a real foreign-key chain instead of a text convention. Client History should read from that link, not parse notes.

**Schema/code change required:** Yes (depends on the core-return workflow, §3 above)
**Priority:** High

---

## 7. NEW APP's real usage doesn't match what the label implies

**Current behavior:** Both real historical NEW APP rows have `clinic_name = 'TRT Stock'` — they're stock-intake events, not customer shipments, despite the label reading like "a customer received a new unit." Found while backfilling the schema split, not assumed.

**Why it could cause a problem:** A Work Done value whose real-world usage has drifted from its name is exactly what causes new techs to misuse it, and what makes historical reporting ("how many new units did we ship customers") wrong without anyone noticing.

**Recommended behavior:** Confirm with Isaac/floor staff whether NEW APP should be retired in favor of always being a stock-intake path (see item 3), or whether the 2 historical rows are themselves mis-logged and the label's intended meaning is correct going forward.

**Schema/code change required:** Depends on the answer — flagging for a decision, not proposing one
**Priority:** Medium

---

## 8. Recharge Sheet completion isn't actually enforced before Final QC

**Current behavior:** Checked directly in `rcValidate()` and the Final QC transfer path — there is **no code anywhere** that blocks Transfer to Final QC, or blocks a QC pass, based on whether a Recharge Sheet exists or is complete for that job. (An older doc, `RECHARGE_BRIEF.md`, claimed this block exists — it does not, and was not carried into the rebuilt handbook for that reason.)

**Why it could cause a problem:** A REFURB or REPAIR-REFURB unit can pass Final QC and ship with no DHR paperwork on file at all. For a device history record requirement, that's a real compliance gap, not just a process nicety.

**Recommended behavior:** Decide deliberately whether this should be hard-enforced (block Transfer/Pass without a completed sheet for REFURB/REPAIR-REFURB) or stay soft (a warning, not a block) — currently it's neither, it's simply not checked at all.

**Schema/code change required:** Yes, once a decision is made
**Priority:** Critical

---

## 9. `replacement_source` (stock vs. new) is inferred from a text-prefix match

**Current behavior:** The only real signal separating "this replacement came from stock" vs. "this replacement was a fresh unit" is whether `tech_notes` starts with the exact string `"Used to replace:"` — the literal marker the 2026-08-24 TRT Stock flow writes. Confirmed this is what the Phase 1 backfill used, for lack of anything more structured.

**Why it could cause a problem:** Same fragility as item 6 — a prefix match on free text, not a real link. Any manual edit to that note, or a future code path that writes a similarly-worded note without going through the exact same flow, would misclassify silently.

**Recommended behavior:** Once exchange jobs link to `stock_records` directly (item 6), `replacement_source` can be derived from whether a real stock-record link exists, not from note text.

**Schema/code change required:** Yes (same dependency as item 6)
**Priority:** Medium

---

## 10. `RETURN TO STOCK` is a Work Done value AND a status transition at once

**Current behavior:** Selecting RETURN TO STOCK (a tech action) also directly drives `status = 'TRT Stock'` (a status). The same field selection is simultaneously "what did you do" and "where does this go" — the exact pattern Isaac flagged generally in item 1, confirmed here as one concrete instance of "statuses being used as actions."

**Why it could cause a problem:** It's the same root cause as item 1 (the three-axis conflation), called out separately here because it's the clearest single example of that specific failure mode — worth keeping in mind while designing the `outcome` field's exact semantics, since `outcome = to_stock` needs to cleanly separate "the tech's action" from "the resulting status" in a way the current single field doesn't.

**Schema/code change required:** Covered by item 1's fix
**Priority:** Low (informational — folds into item 1)

---

## 11. Replacement App Type/SN fields show for 3 types with no clear reason (new finding, found writing the technician guide)

**Current behavior:** `NEEDS_REPLACEMENT_SN` includes RETURN TO STOCK, REPAIR-SENT TO MTS, and BAD CHIP alongside the genuine exchange types (REPLACEMENT, REPAIR-REPLACEMENT, REPLACEMENT FOR APP NOT HERE, UPGRADE TO). For the exchange types this makes obvious sense. For these 3, nothing in the code, comments, or field labels explains why a "Replacement App Type/SN" would apply — RETURN TO STOCK and REPAIR-SENT TO MTS don't involve an outgoing unit in any workflow anyone described this session, and BAD CHIP shouldn't be a Work Done value at all (item 2).

**Why it could cause a problem:** A tech filling out one of these 3 types sees required-looking fields with no real operational meaning, and may enter something into them (a guess, or the unit's own serial) that gets stored as if it were a real replacement relationship — polluting whatever eventually reads `replacement_sn` for reporting.

**Recommended behavior:** Confirm with Isaac/floor staff whether these 3 belong in `NEEDS_REPLACEMENT_SN` at all, or whether this is simply legacy inclusion nobody has revisited. If there's no real reason, remove them from the set as part of the schema-split work (they'd naturally drop out anyway once BAD CHIP and RETURN TO STOCK's overlap with TRT Stock get resolved per items 2 and 3).

**Schema/code change required:** Small (a one-line Set change) once confirmed — not schema-level on its own
**Priority:** Medium

## Summary, by priority

| Priority | Items |
|---|---|
| Critical | 4 (unevaluated stock as replacement), 8 (Recharge Sheet not enforced) |
| High | 1 (three-axis conflation), 3 (RETURN TO STOCK/TRT Stock overlap), 5 (Check-In duplicate guard), 6 (Client History chain) |
| Medium | 2 (BAD CHIP), 7 (NEW APP mismatch), 9 (replacement_source inference), 11 (unclear Replacement fields on 3 types) |
| Low | 10 (folds into item 1) |

Item 5 is the only one here that's a small, standalone, low-risk fix on its own (a missing check, not a schema change) — worth doing independently of the larger schema work if useful. Everything else genuinely depends on the work/outcome split and the `stock_records` linkage landing first.
