# Work Done → work_performed / outcome / shipment_context — Migration Plan

Written 2026-08-27, updated same day once Isaac answered every open question. All 6 decisions below are final. **Phase 1 (migration 51) is live as of 2026-08-27** — the schema below is real, not proposed. Phases 2-4 (dual-write, new UI, cutover) are NOT built yet.

## Phase 1 status: DONE

`service_requests` has the four new columns (plus `work_performed_needs_review`) and CHECK constraints described in §2, live on the production database. `stock_records` and `current_stock_state` (§6) exist, empty (no app code writes to them yet). Every existing row backfilled per §3's mapping, verified row-by-row-group against live data:

- 187 rows backfilled cleanly (REFURB/REPAIR/REPAIR-REFURB/CHECKED-CLEANED/REPAIR-SENT TO MTS/SCRAP/REPAIR-REPLACEMENT/REPLACEMENT/REPLACEMENT FOR APP NOT HERE) — no ambiguity, no review flag.
- **7 rows flagged `work_performed_needs_review = true`**: the 4 real RETURN TO STOCK rows, the 1 real BAD CHIP row, and both real NEW APP rows — all `work_performed = 'unknown_legacy'`, nothing fabricated.
- **NEW APP's backfill deviated from this doc's original §3 entry** after actually reading the 2 live rows (SW-1879, SW-1905): both have `clinic_name = 'TRT Stock'`, not a real customer — these are stock-intake events, not customer exchanges. Backfilled as `outcome = 'to_stock'`, `shipment_context = NULL`, flagged for review — the "exchange with replacement_source=new" reading this doc originally proposed didn't match what the actual historical data showed once checked.
- `replacement_source` (new vs. stock) used a real, reliable signal instead of guessing: the exact `"Used to replace: <clinic> · Work done: <label>"` tech_notes prefix the 2026-08-24 TRT Stock replacement flow writes, present only when the outgoing unit genuinely came from stock. Found 1 real row with that marker among the REPLACEMENT-family rows; it's `stock`, everything else defaulted `new`.
- CHECK constraints verified to actually reject invalid values (tested live, not just assumed from the SQL).

28 rows with no `work_done` at all got no backfill — `work_performed` stays NULL there (nothing decided yet), not `'none'` (a real decision that no bench work happened).

This migration is purely additive — no app code (index.html) reads or writes these columns yet, so nothing about how the live app behaves changed. The database has the new schema; the UI/save logic doesn't know about it yet. That's phase 2+.

## 1. The problem, restated precisely

`service_requests.work_done` is a single text column doing three jobs at once:

- **What was physically done to the unit** — REFURB, REPAIR, REPAIR-REFURB, CHECKED/CLEANED
- **What happens to the unit / where it goes** — REPLACEMENT, REPAIR-REPLACEMENT, REPLACEMENT FOR APP NOT HERE, NEW APP, UPGRADE TO, RETURN TO STOCK
- **Why it failed** — BAD CHIP (this one is really a Parts Replaced/Reason chip that got promoted into the Work Done dropdown by mistake)

Confirmed this is a real, load-bearing column across the codebase — not a cosmetic label. `work_done` (or the `NEEDS_REPLACEMENT_SN`/`NEEDS_MTS`/`NEEDS_SCRAP` sets keyed off it) is referenced **91 times** across `index.html`. That number is the actual size of this project — every one of those needs to be looked at, not just the obviously work-flow-shaped ones.

Full current value set (from the live `work_types` table, admin-managed since migration 37):
`REFURB, REPAIR, REPAIR-REFURB, REPAIR-REPLACEMENT, REPAIR-SENT TO MTS, REPLACEMENT, REPLACEMENT FOR APP NOT HERE, NEW APP, UPGRADE TO, RETURN TO STOCK, SCRAP, BAD CHIP, CHECKED/CLEANED`

## 2. Proposed schema (final)

Four new columns on `service_requests`, additive (existing `work_done` stays through the phased rollout, see §5):

```sql
work_performed    text  -- none | checked_cleaned | repair | refurb | repair_refurb | scrap_eval | unknown_legacy
outcome           text  -- return_to_customer | exchange | to_stock | to_mts | scrap_ooo | upgrade | new_unit_out
shipment_context  text  -- HERE | REPLACING_APP_HERE | REPLACING_APP_NOT_HERE  (only meaningful when outcome = exchange)
replacement_source text -- new | stock  (only meaningful when outcome = exchange; separate axis from shipment_context)
```

**`shipment_context` replaces the originally-proposed `exchange_context`.** Isaac's `HERE`/`REPLACING_APP_HERE`/`REPLACING_APP_NOT_HERE` enum is a **three**-value field, not the two-value `original_here`/`original_not_here` pair first proposed here — `HERE` covers plain non-exchange service (the original unit was physically at SoftWave and goes back as itself), so this field alone captures "normal service" too, not just the two replacement sub-cases. Use his three values verbatim, not a fourth naming convention invented by TechFlow.

**Where this enum was supposed to live:** Isaac attributed it to a `MASTER_CONTEXT.md` "committed into the softwave-techflow repo," section 4.5. **Checked before writing any of this down: no file by that name exists anywhere in this repo's git history** — not currently, not previously, not under any other name (`git log --all --full-history` on every filename containing "context" turns up only `docs/CLAUDE_CONTEXT.md`, which doesn't contain this content). Isaac's own message anticipated this ("verify the path... if Moid can't find it, the section 4.5 content above is verbatim and safe to work from") — so this doesn't block anything, but it's worth someone finding where that file actually is (a different repo? never committed? a local draft?) since other sections of it may be referenced again later and won't be verifiable from this repo alone.

## 3. Legacy → new mapping (every current value, final)

| Legacy `work_done` | `work_performed` | `outcome` | `shipment_context` | `replacement_source` | Notes |
|---|---|---|---|---|---|
| REFURB | refurb | return_to_customer | HERE | — | |
| REPAIR | repair | return_to_customer | HERE | — | |
| REPAIR-REFURB | repair_refurb | return_to_customer | HERE | — | |
| CHECKED/CLEANED | checked_cleaned | return_to_customer | HERE | — | |
| REPLACEMENT | none | exchange | REPLACING_APP_HERE | new or stock (per record) | Original was at SoftWave; the outgoing unit's origin is a separate axis now, not folded into this label |
| REPAIR-REPLACEMENT | repair | exchange | REPLACING_APP_HERE | new or stock | Repair was attempted on the original before/alongside issuing a replacement |
| REPLACEMENT FOR APP NOT HERE | none | exchange | REPLACING_APP_NOT_HERE | new or stock | |
| REPAIR-SENT TO MTS | repair | to_mts | — | — | |
| RETURN TO STOCK | **`unknown_legacy`** | to_stock | — | — | See below — deliberately not backfilled as `refurb` |
| NEW APP | **depends on the transaction** — see below | exchange **or** new_unit_out | per case | new (when exchange) | Split into two real cases, not one mapping |
| UPGRADE TO | none | upgrade | — | — | |
| SCRAP | scrap_eval | scrap_ooo | — | — | |
| BAD CHIP | *(moves out of Work Done)* | — | — | — | Becomes a failure-cause chip — `repair_parts` already has `faulty-chip`, confirmed live, so this is genuinely redundant with something that already exists. Historical rows: `work_performed = unknown_legacy` (see below), flagged, `faulty-chip` added to `parts_replaced` only where a human confirms it actually happened |

**NEW APP is two different things wearing one label (Isaac's answer 1):** the newness of the outgoing unit and whether an exchange is happening at all are different axes.
- A **brand-new unit shipped to fulfill a real exchange** (the customer's broken unit exists somewhere) → stays `outcome = exchange` with the right `shipment_context`, and `replacement_source = new` captures that the outgoing unit itself was fresh stock, not a refurbished one.
- A **straight new-unit sale/shipment with no original unit anywhere** → not an exchange at all. Gets its own outcome, `new_unit_out`, with `shipment_context` left `null` — don't stretch the shipment-context enum with a fourth "no original" value; that muddies what the field means.

**RETURN TO STOCK backfill (Isaac's answer 2) — do NOT default to `refurb`.** This is DHR territory: writing `refurb` onto a record where the real work can't be determined fabricates service history, inflates recharge counts, and could show an electrode replacement that never happened. Instead:
- Add `unknown_legacy` as a real `work_performed` value.
- Backfill every ambiguous historical row (RETURN TO STOCK, BAD CHIP, anything else the mapping can't determine mechanically) with `unknown_legacy` plus a review flag.
- Make `unknown_legacy` **unselectable in the UI going forward** — it only ever exists on backfilled historical rows, never chosen by a tech.
- Go-live doesn't block on manually reviewing every flagged row first — the review queue is explicit and can work through it over time.
- If a flagged record later gets clarified, the correction goes through the **normal Corrections flow**, so the fix is attributed like every other compliance-relevant change in this system, not a silent backfill update.

## 4. Where this touches real code (grounded, not estimated)

Confirmed via search — these are the actual mechanisms that read/write `work_done` today and will need a parallel `outcome`/`work_performed`-based version:

- **`NEEDS_REPLACEMENT_SN` / `REPLACEMENT_SN_OPTIONAL` / `NEEDS_MTS` / `NEEDS_SCRAP`** (`index.html:8467-8483`) — these `Set`s gate which conditional fields render (Replacement block, MTS Reason, Scrap Reason). Becomes "one rule per outcome" — `NEEDS_MTS` → `outcome === 'to_mts'`, `NEEDS_SCRAP` → `outcome === 'scrap_ooo'`, the Replacement block → `outcome === 'exchange'`. Every call site of these four `Set`s needs updating, not just their definitions.
- **`workBadge()`** (renders the compound label as a colored pill in every list/card/timeline) — keeps a derived display string, so this becomes `deriveWorkDoneLabel(work_performed, outcome, shipment_context)` feeding the same badge function, not a rewrite of the badge system. Per §5's dual-write phase, this derived label also gets *stored*, not just computed for display.
- **KPI/reporting code that pattern-matches on `work_done` text** — e.g. `/REFURB/.test(r.work_done)` becomes `work_performed === 'refurb'` — a real correctness improvement, since the current regex approach already has to guess intent from a compound label.
- **The TRT Stock replacement flow** (built 2026-08-24) — this is item 2 in miniature already: it added a *second* work-choice dropdown ("What was done to this unit?") specifically because Work Done's single field couldn't represent both "this is an exchange" and "what was done to the stock unit" at once. That flow's secondary dropdown IS `work_performed`, hardcoded into one corner of the app instead of being the general rule everywhere — the same "tell" that started this whole review.
- **Admin's Work Types list** (Team Management, backed by `work_types`) — currently one flat admin-editable list of compound labels. Under the new model, admins manage two shorter, more stable lists (`work_performed` options, `outcome` options) instead.

## 5. Migration strategy — additive, not a cutover (Isaac's answer 4: confirmed, plus dual-write)

Given the size (91 references) and that this is a live, actively-used compliance-tracked system, this is NOT a single migration + single deploy:

1. **Add the columns** (`work_performed`, `outcome`, `shipment_context`, `replacement_source`), nullable, no behavior change yet. Backfill every existing row per §3 (flagging `unknown_legacy` rows for review, never guessing `refurb`).
2. **Dual-write period**: every save that writes `work_done` also writes the derived new-column values, computed from the same mapping logic used for backfill — **and** derives and stores the legacy `work_done` label back from the new `(work_performed, outcome)` pair on every save (Isaac's addition). This keeps old queries, KPI panels, and the accounting sync working completely untouched through the whole transition, and gives a concrete verification step before cutover: diff the derived label against the actually-stored `work_done` on every row — any mismatch means the mapping logic has a real bug, found before it matters.
3. **New UI, old data path**: build the new conditional-render rules (§4) and the sectioned form reading from the new columns, with a fallback to the old `work_done`-driven rendering if something's wrong — a feature-flaggable cutover, not a hard swap.
4. **Cut over reads**: once the new columns are proven correct across a real production cycle (the §5.2 diff step showing zero mismatches for a real stretch of time), switch every read path to the new columns. `work_done` becomes derived/display-only at that point, or gets dropped — that decision can wait.

Each phase is independently shippable and reversible. Nothing in phases 1–2 is user-visible — the riskiest part (does the mapping actually hold for every real edge case) gets proven before any UI changes ship.

## 6. Core-return / exchange workflow (item 2, final design)

Builds on top of §1–5 — `outcome = exchange` and `work_performed = refurb` are the fields the core-return lifecycle is described in terms of.

- **Check-In detects a completed exchange order** for the serial/clinic (ties to the already-planned "⚠ Replacement already sent to this clinic on [date]" banner). Offers Taylor a 5th button, "Check In → Core Return," alongside the existing four. Creates a stock record in `quarantine` condition with `core_return_of_order_id` pointing at the original exchange order. Never touches Ready Queue — it isn't a customer job.
- **Own table, not a column (Isaac's answer 3): `stock_records`**, FK to the applicator, with `condition`, `core_return_of_order_id`, entered/exited timestamps, and `source`. Not a column on `applicators` — a unit can enter and leave the stock pool multiple times over its life, and a column only ever holds *current* state, losing each stint's history. That history is exactly what the Clinic A → core return → refurb job → pool → Clinic B chain needs, and an insert-only table (never updated in place, new row per stint) fits this app's existing insert-only compliance posture (audit log, correction records) rather than fighting it.
  - **To limit blast radius on existing TRT Stock/Backlog code**: expose a `current_stock_state` view (or a denormalized current-condition column maintained by trigger) so the existing "is this applicator in TRT Stock right now" reads keep working with minimal changes, rather than rewriting every current TRT Stock/Backlog query against the new table directly.
- **Stock condition states**: `quarantine → needs_work → ready → allocated → shipped`, tracked per stint in `stock_records`. Only `ready` units selectable as a Replacement SN — closes a real, currently-open gap: nothing today stops a tech from pulling an unevaluated TRT Stock unit as a replacement (`appSnLooksValid` checks *format*, not *whether this unit has actually been evaluated yet*).
- **Consolidating two overlapping paths**: the Ad-Hoc TRT Stock checkbox (intake-only today) becomes purely the intake shortcut, landing the unit at `quarantine` in `stock_records`. A separate stock-refurb job is where `work_performed = refurb, outcome = to_stock` gets logged with full DHR paperwork, flaggable "Internal — no clinic" to skip Provider Form/billing prompts while still requiring a QC gate.
- **Chain of custody in Client History**: Clinic A → core return → refurb job → pool → Clinic B, using the sibling-job-claims-the-stock-record mechanism that already exists for auto-created replacement jobs — now backed by real per-stint rows in `stock_records` instead of inferred from status changes alone.

This state machine's own schema (the exact `stock_records` columns/indexes, the `current_stock_state` view definition) needs its own design pass once §1–5 is settled, not designed in parallel with it — same sequencing logic as the rest of this plan.

## 7. Smaller decisions, also final

**Arrival Condition (Isaac's answer 5): build it for real, don't remove it.** Found while doing the Ad-Hoc redundancy cuts (2026-08-27) that this field currently saves nowhere at all — decorative since before any of this session's changes. Isaac: it has real operational value (evidence for UPS damage claims, defense on "it arrived broken" complaints) — presumably why the field exists even though nothing was ever wired up. Home is **Check-In**; Ad-Hoc only shows it on the never-checked-in walk-in branch (already-built conditional logic from the 2026-08-27 redundancy cuts, just needs the field to actually persist). Not blocking — can ship in the phase after the schema work if the timeline's tight.

**Shock unit — shared toggle, one stored unit per job (Isaac's answer 6, deliberate data-model change).** Actual and Outgoing Shock measure the same quantity on the same unit; recording them in different units (one as a raw count, one as a percent) makes the before/after delta and any fleet-level shock KPIs unreliable. Store a single `shock_unit` column on the job (not per-field), two numeric values, one toggle in the UI that flips both fields together. A tech who reads incoming as a percent but outgoing as a raw count off the machine converts at entry — that friction is smaller than the analysis mess of mixed units on one row. This changes today's behavior (each field can currently be toggled independently) — deliberate, not an oversight. **Built 2026-08-27** — see the same-day commit; this one didn't need to wait for the rest of the schema work since it's fully self-contained.
