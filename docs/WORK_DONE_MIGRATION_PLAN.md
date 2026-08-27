# Work Done → work_performed / outcome / exchange_context — Migration Plan

Written 2026-08-27, in response to Isaac's architecture review of the same date (see items 1–2). This is a planning document only — nothing in this doc has been built. It exists so this can be reviewed (by Isaac, and by Moid) before any schema or code changes happen, per Isaac's own suggestion.

## 1. The problem, restated precisely

`service_requests.work_done` is a single text column doing three jobs at once:

- **What was physically done to the unit** — REFURB, REPAIR, REPAIR-REFURB, CHECKED/CLEANED
- **What happens to the unit / where it goes** — REPLACEMENT, REPAIR-REPLACEMENT, REPLACEMENT FOR APP NOT HERE, NEW APP, UPGRADE TO, RETURN TO STOCK
- **Why it failed** — BAD CHIP (this one is really a Parts Replaced/Reason chip that got promoted into the Work Done dropdown by mistake)

Confirmed this is a real, load-bearing column across the codebase — not a cosmetic label. As of this writing, `work_done` (or the `NEEDS_REPLACEMENT_SN`/`NEEDS_MTS`/`NEEDS_SCRAP` sets keyed off it) is referenced **91 times** across `index.html`. That number is the actual size of this project, not the headline framing — every one of those needs to be looked at, not just the obviously work-flow-shaped ones.

Full current value set (from the live `work_types` table, admin-managed since migration 37):
`REFURB, REPAIR, REPAIR-REFURB, REPAIR-REPLACEMENT, REPAIR-SENT TO MTS, REPLACEMENT, REPLACEMENT FOR APP NOT HERE, NEW APP, UPGRADE TO, RETURN TO STOCK, SCRAP, BAD CHIP, CHECKED/CLEANED`

## 2. Proposed schema

Three new columns on `service_requests`, additive (existing `work_done` stays, see §5):

```sql
work_performed  text  -- none | checked_cleaned | repair | refurb | repair_refurb | scrap_eval
outcome         text  -- return_to_customer | exchange | to_stock | to_mts | scrap_ooo | upgrade
exchange_context text -- original_here | original_not_here (only meaningful when outcome = exchange)
```

Isaac's message says `exchange_context`'s two values already match something named `HERE` / `REPLACING_APP_HERE` / `REPLACING_APP_NOT_HERE` in a "master context" document. **That hasn't been located in this codebase or repo as of this writing** — needs Isaac to point to where that lives before this gets built, so the naming actually lines up with whatever he's already standardized on elsewhere, instead of TechFlow inventing a fourth naming convention for the same concept.

## 3. Legacy → new mapping (every current value)

| Legacy `work_done` | `work_performed` | `outcome` | `exchange_context` | Notes |
|---|---|---|---|---|
| REFURB | refurb | return_to_customer | — | Isaac's own example |
| REPAIR | repair | return_to_customer | — | |
| REPAIR-REFURB | repair_refurb | return_to_customer | — | |
| CHECKED/CLEANED | checked_cleaned | return_to_customer | — | |
| REPLACEMENT | none | exchange | original_here | Original unit is present and going back with the tech's own repair record; only the outgoing side is a fresh unit |
| REPAIR-REPLACEMENT | repair | exchange | original_here | Isaac's own example — repair was attempted on the original before/alongside issuing a replacement |
| REPLACEMENT FOR APP NOT HERE | none | exchange | original_not_here | |
| REPAIR-SENT TO MTS | repair | to_mts | — | Isaac's own example |
| RETURN TO STOCK | *(ambiguous — see below)* | to_stock | — | Isaac's own example says "whatever was actually done" — historical rows don't reliably say what that was |
| NEW APP | none | exchange | — | Isaac's own example: "(none, exchange) with replacement type = new" — this is the one outcome value that doesn't cleanly fit `exchange_context`'s two options, since there's no "original" unit at all. Needs its own handling, not force-fit into original_here/not_here (see open questions, §7) |
| UPGRADE TO | none | upgrade | — | |
| SCRAP | scrap_eval | scrap_ooo | — | |
| BAD CHIP | *(moves out of Work Done)* | — | — | Isaac's own instruction: becomes a failure-cause chip (`repair_parts` already has `faulty-chip` — confirmed this already exists in the live `repair_parts` table, so BAD CHIP is genuinely redundant with something that already exists, not a gap). For historical rows, best-effort backfill: `work_performed = repair`, `outcome = return_to_customer`, and flag the row so `faulty-chip` can be retroactively added to `parts_replaced` where a human confirms it |

**RETURN TO STOCK is the one row that can't be backfilled mechanically.** Confirmed via a live sample this session: a real RETURN TO STOCK row had `tech_notes: "Used for replacement of OP155S006424"` — the actual work performed isn't recoverable from `work_done` alone for historical rows, only (sometimes) from free-text notes. Migration should default these to `work_performed = refurb` (the most common real case per Isaac's own description of the stock-refurb job) and flag every backfilled RETURN TO STOCK row for a human spot-check rather than silently guessing.

## 4. Where this touches real code (grounded, not estimated)

Confirmed via search — these are the actual mechanisms that read/write `work_done` today and will need a parallel `outcome`/`work_performed`-based version:

- **`NEEDS_REPLACEMENT_SN` / `REPLACEMENT_SN_OPTIONAL` / `NEEDS_MTS` / `NEEDS_SCRAP`** (`index.html:8467-8483`) — these `Set`s gate which conditional fields render (Replacement block, MTS Reason, Scrap Reason). Isaac's plan replaces this with "one rule per outcome" — `NEEDS_MTS` becomes `outcome === 'to_mts'`, `NEEDS_SCRAP` becomes `outcome === 'scrap_ooo'`, the Replacement block becomes `outcome === 'exchange'`. This is a real simplification (4 sets + per-label exceptions → checking one field), confirmed genuinely simpler once the split exists — but every call site of these four `Set`s needs updating, not just their definitions.
- **`workBadge()`** (renders the compound label as a colored pill in every list/card/timeline) — Isaac's plan keeps a derived display string, so this becomes `deriveWorkDoneLabel(work_performed, outcome, exchange_context)` feeding the same badge function, not a rewrite of the badge system itself.
- **KPI/reporting code that pattern-matches on `work_done` text** — e.g. `/REFURB/.test(r.work_done)` and `/REPAIR/.test(r.work_done)` (used in applicator service-history stats) would need to become `work_performed === 'refurb'` / `work_performed.includes('repair')` — a real correctness improvement, since the current regex approach already has to guess intent from a compound label.
- **The TRT Stock replacement flow** (built 2026-08-24, see the `client-call-2026-08-24-meeting` memory) — this is Isaac's item 2 in miniature already: it added a *second* work-choice dropdown ("What was done to this unit?") specifically because Work Done's single field couldn't represent both "this is an exchange" and "what was done to the stock unit" at once. That flow becomes redundant once the real split exists — its secondary dropdown IS `work_performed`, hardcoded into one specific corner of the app instead of being the general rule everywhere. This is exactly the "tell" Isaac's message points at.
- **Admin's Work Types list** (Team Management, backed by the `work_types` table) — currently a flat admin-editable list of compound labels. Under the new model, admins would instead manage two shorter, more stable lists (`work_performed` options, `outcome` options) rather than an open-ended compound-label list that's already grown organically to 13 entries.

## 5. Migration strategy — additive, not a cutover

Given the size (91 references) and that this is a live, actively-used compliance-tracked system, this should NOT be a single migration + single deploy. Proposed phases:

1. **Add the columns** (`work_performed`, `outcome`, `exchange_context`), nullable, no behavior change yet. Backfill every existing row per the §3 mapping table (flagging RETURN TO STOCK and BAD CHIP rows for human review as noted above).
2. **Dual-write period**: every place that currently writes `work_done` also writes the derived `work_performed`/`outcome`/`exchange_context`, computed from the same legacy mapping table. `work_done` itself keeps being written and read exactly as today — zero behavior change, purely additive. This is the phase where the mapping table gets proven correct against real new data, not just historical backfill.
3. **New UI, old data path**: build the new conditional-render rules (§4) and the sectioned form (Isaac's item 4) reading from the new columns, side by side with the option to fall back to the old `work_done`-driven rendering if something's wrong — a feature-flaggable cutover, not a hard swap.
4. **Cut over reads**: once the new columns are proven correct across a real production cycle, switch every read path (KPIs, badges, conditional rendering) to the new columns. `work_done` becomes a derived/display-only column at this point, or gets dropped entirely — that decision can wait until this phase.

Each phase is independently shippable and reversible. Nothing in phases 1–2 is user-visible at all — that's deliberate, so the riskiest part (does the mapping actually hold for every real edge case) gets proven before any UI changes ship.

## 6. Core-return / exchange workflow (Isaac's item 2)

This builds on top of §1–5, not instead of it — `outcome = exchange` and `work_performed = refurb` are the fields the core-return lifecycle is described in terms of.

Proposed pieces, in Isaac's own words condensed:
- **Check-In detects a completed exchange order** for the serial/clinic and offers Taylor a 5th button, "Check In → Core Return," alongside the existing four (Ready/OOO/RTS/Needs Sorting). Creates a TRT Stock record in `quarantine` condition with `core_return_of_order_id` pointing at the original exchange order. Never touches Ready Queue — it isn't a customer job.
- **Stock condition states**: `quarantine → needs_work → ready → allocated → shipped`. Only `ready` units selectable as a Replacement SN. Confirmed this closes a real, currently-open gap: nothing today stops a tech from pulling an unevaluated TRT Stock unit as a replacement SN — the Replacement SN field validation (`appSnLooksValid`, added 2026-08-24/25) checks *format*, not *whether this unit has actually been evaluated yet*.
- **Consolidating two overlapping paths**: the Ad-Hoc TRT Stock checkbox (intake-only, skips work logging) and the RETURN TO STOCK work_done value (a real work-logging path) capture different data today for what's conceptually the same "this unit is going into stock" event. Proposed: the checkbox/button becomes purely the intake shortcut (lands the unit at `quarantine`), and a separate stock-refurb job is where `work_performed = refurb, outcome = to_stock` actually gets logged with full DHR paperwork — flaggable "Internal — no clinic" to skip Provider Form/billing prompts while still requiring a QC gate.
- **Chain of custody in Client History**: Clinic A → core return → refurb job → pool → Clinic B, using the sibling-job-claims-the-stock-record mechanism that already exists (per the FAQ) for auto-created replacement jobs.

This is a genuinely new state machine (`quarantine`/`needs_work`/`ready`/`allocated`/`shipped` on `applicators`, or a new table if that's cleaner) layered on top of the existing `applicators.status` column (`in_service`/`trt_stock`/`at_mts` today) — needs its own schema design pass once §1–5 is settled, not designed in parallel with it.

## 7. Open questions for Isaac before this gets built

1. Where does the `HERE`/`REPLACING_APP_HERE`/`REPLACING_APP_NOT_HERE` naming he referenced actually live? Needs to be found (or shared) so `exchange_context`'s values match it exactly rather than TechFlow guessing a fourth name for the same two states.
2. NEW APP doesn't fit `exchange_context`'s two values (there's no "original" unit at all) — confirm whether NEW APP should get a third `exchange_context` value, or whether it's better modeled as its own `outcome` value distinct from `exchange` entirely, since it's conceptually a plain shipment, not a swap.
3. For historical RETURN TO STOCK rows where `work_performed` can't be mechanically recovered — is a best-effort default (`refurb`) with a human-review flag acceptable, or does this need someone to manually go through old records first?
4. Does the new `quarantine`/`needs_work`/`ready`/`allocated`/`shipped` state machine live on the existing `applicators` table (extending its current `status` column) or as a new dedicated table? Affects how much of the existing TRT Stock/Backlog/applicator-history code needs to change vs. stay as-is.
5. Confirm the phased rollout (§5) is acceptable timeline-wise, given it's deliberately NOT a single big-bang change — the size of this (91 references, a new workflow with new condition states) is the actual reason it's being proposed this way rather than as one migration.
