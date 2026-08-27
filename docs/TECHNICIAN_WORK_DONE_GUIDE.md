# TechFlow — Work Done Technician Guide

Written 2026-08-27, verified against the real build (not assumed from what the terms normally mean). Every "Required fields," "Recharge Sheet," and "Final QC" line below was checked against the actual code, not the label's plain-English meaning. Where the code genuinely doesn't answer a question, that's said directly — not guessed. Full findings on gaps/inconsistencies live in `WORK_DONE_FLOW_AUDIT.md`.

**The exact 12 Work Done values in TechFlow today** (from the live `work_types` table): REFURB, REPAIR, REPAIR-REFURB, CHECKED/CLEANED, REPLACEMENT, REPAIR-REPLACEMENT, REPLACEMENT FOR APP NOT HERE, BAD CHIP, RETURN TO STOCK, UPGRADE TO, REPAIR-SENT TO MTS, SCRAP.

---

## Decision Tree — What happened to the applicator?

```
Did the applicator come in with a customer's unit, or is it a stock unit?
│
├─ Customer's unit is here, being worked on
│  │
│  ├─ Only cleaned/checked, nothing replaced      → CHECKED/CLEANED
│  ├─ Refurbished (electrode/membrane cycle)      → REFURB
│  ├─ A specific part repaired, no full refurb    → REPAIR
│  ├─ Both a repair AND a full refurb             → REPAIR-REFURB
│  ├─ Needs manufacturer-level repair (MTS)       → REPAIR-SENT TO MTS
│  └─ Permanently unusable, cannot be repaired    → SCRAP
│
├─ Customer is getting a DIFFERENT unit back (an exchange)
│  │
│  ├─ Their original unit is physically here      → REPLACEMENT
│  ├─ Their original needed repair work first     → REPAIR-REPLACEMENT
│  └─ Their original never arrived / isn't here   → REPLACEMENT FOR APP NOT HERE
│
├─ Unit is going into internal stock (not to a customer)
│  └─ → RETURN TO STOCK (see "Understanding TRT Stock" below --
│       this is the Work Done value; TRT Stock the checkbox/tab is
│       a separate, overlapping path -- see Audit item 3)
│
└─ Unit is being upgraded to a different model/series for the customer
   → UPGRADE TO
```

**BAD CHIP is not on this tree on purpose.** It's a chip/firmware failure *cause*, not a disposition — record it as a `faulty-chip` reason chip under whatever real Work Done type applies (usually REPAIR or REPAIR-REFURB), not as its own Work Done selection. See its own entry below for why it still exists in the dropdown.

---

## Understanding TRT Stock

TRT Stock is **internal applicator inventory** — it is not automatically the same thing as a Work Done type, and there are currently two different, overlapping ways a unit ends up there:

1. **The Ad-Hoc Entry "TRT Stock" checkbox** — an intake shortcut. Checking it skips Work Done logging entirely and routes the applicator straight to TRT Stock (`applicators.status = 'trt_stock'`).
2. **Selecting RETURN TO STOCK as Work Done** on an existing job — logs it as completed work, then also sets `applicators.status = 'trt_stock'`.

Both end with the same result (a unit sitting in TRT Stock), captured two structurally different ways — see Audit item 3 for why this is flagged as something to consolidate, not a feature.

**Using a TRT Stock unit as a replacement:** when Work Done is REPLACEMENT or REPLACEMENT FOR APP NOT HERE **and** the job's clinic is (or normalizes to) "TRT Stock," a second panel appears asking: what was done to this stock unit (Refurb / Repair + Refurb / Repair), and the real destination clinic. This logs "Used to replace: [clinic] · Work done: [label]" into that stock unit's own Client History.

**Important gap (Audit item 4):** TechFlow currently does **not** check whether a TRT Stock unit has actually been inspected/refurbished before it can be typed into a Replacement SN field — only that the serial *looks* correctly formatted. Until this is fixed, treat "is this unit actually ready" as a manual judgment call, not something the software will catch for you.

**If a TRT Stock unit itself needs Refurb/Repair/Repair+Refurb before going out:** there is currently no dedicated "stock-refurb job" type separate from a normal job — use RETURN TO STOCK's own work-logging (see its entry below) or the secondary work-choice inside the replacement flow above. This is exactly the consolidation Audit item 3 is about.

---

## Replacement Workflow — Diagram

```
CUSTOMER'S UNIT COMES IN
  Incoming applicator (their original unit)
  Clinic: [Clinic A]
        │
        ▼
Technician determines it needs replacing, not just repairing.
Work Done = REPLACEMENT (or REPAIR-REPLACEMENT, or
REPLACEMENT FOR APP NOT HERE if the original never arrived)
        │
        ▼
  Replacement App Type + Replacement App SN entered
  (the OUTGOING unit's identity -- NOT the incoming one's)
        │
        ├── If the job's clinic is "TRT Stock": a second panel appears --
        │   what work was done to this outgoing stock unit, and the real
        │   destination clinic (see "Understanding TRT Stock" above)
        │
        ▼
  Transfer to Final QC (on the SAME job record -- there is no
  automatically-created second job for the outgoing unit; the
  Replacement SN is a field on this one job, not a linked record)
        │
        ▼
  Final QC pass → status = Shipped, billing entry created,
  tracking number captured
        │
        ▼
  Clinic A receives the outgoing unit
        │
        ▼
Client History: the ORIGINAL job (Clinic A's record) shows the
Replacement SN as a field on it. If the outgoing unit came from TRT
Stock, that stock unit's OWN Client History separately shows the
"Used to replace: Clinic A" note. These are two different records --
there is currently no structured link between them, just the free-text
note (Audit items 6 and 9).
```

**What happens to the incoming (original) unit** depends on why it's being replaced — TechFlow doesn't have a separate field for this. Common real handling: the original stays with the job record's own history (its condition/fate is described in Tech Notes), or is separately checked in as its own new job if it's being repaired for stock. This is not something the software tracks structurally today.

---

# Per-Type Reference

Template for every entry: Use when / Do not use when / Physical unit / Required fields / Additional fields / Replacement unit involved / Recharge Sheet / Final QC / Next status / Incoming unit / Outgoing unit / Billing-Shipping / Client History / Correct Example / Avoid This / Workflow.

---

## REFURB

**Use when:** The applicator is being fully refurbished (electrode, membrane, calibration cycle) and goes back to the same customer — no separate outgoing unit involved.

**Do not use when:** Only a specific part failed and was fixed without a full refurb cycle (use REPAIR). A refurb AND a distinct repair both happened (use REPAIR-REFURB). The customer is getting a different physical unit back (use REPLACEMENT).

**Physical unit being documented:** The customer's own applicator, in hand, going back to them.

**Required fields:** App Type (if the serial wasn't recognized at intake), Actual Shock Count, Outgoing Shock Count.

**Additional fields:** Parts Replaced/Reason chips, El_Pos (shown for REFURB specifically — the electrode-position field), Tech Notes, Provider Form Link.

**Replacement unit involved:** No.

**Recharge Sheet:** **Conditional, not enforced.** Operationally required for REFURB — but TechFlow does **not** block Transfer to Final QC or a QC pass if one is missing or incomplete (Audit item 8). Treat it as mandatory by process, not because the software will stop you.

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming unit:** It IS the outgoing unit — same physical applicator, same job, goes to Final QC then ships back to the customer.

**What happens to the outgoing unit:** N/A — same unit.

**Billing/Shipping result:** Final QC Pass creates a billing entry automatically and sets status to Shipped (tracking # required at that point, unless Pickup). Appears in Billing Log. Perry later scans the UPS tracking # to confirm physical shipment (Scan to Ship) — this does not create the shipment, it verifies one that already happened.

**Client History result:** Shows on the applicator's timeline as a REFURB work event with parts/shock counts, from this job's own record.

**Correct Example:** Unit checked in with worn electrode, full recharge cycle performed, goes back to the same clinic. Work Done = REFURB.

**Avoid This:** Selecting REFURB when a real repair (not just recharge) was also done — that's REPAIR-REFURB, and choosing REFURB alone under-records the work for parts-driver KPIs.

**Workflow:** Ready Queue → Claim → My Active Jobs → REFURB fields + Recharge Sheet → Transfer to Final QC → Final QC Pass → Shipped → Perry verifies.

---

## REPAIR

**Use when:** A specific part or fault was fixed without a full refurbishment cycle.

**Do not use when:** A full refurb cycle also happened (REPAIR-REFURB). Nothing was actually replaced/fixed, just cleaned (CHECKED/CLEANED).

**Physical unit being documented:** The customer's own applicator, in hand.

**Required fields:** App Type (if unrecognized), Actual Shock Count, Outgoing Shock Count.

**Additional fields:** Parts Replaced/Reason, Tech Notes, Provider Form Link. El_Pos does **not** appear for plain REPAIR — confirmed the El_Pos field is scoped to REFURB and REPAIR-REFURB only.

**Replacement unit involved:** No.

**Recharge Sheet:** Situational/conditional in practice — the software applies no different enforcement than any other type (i.e., none — see Audit item 8). If real refurb work is part of it, treat it the same as REFURB's guidance.

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming unit:** Same as REFURB — it is the outgoing unit.

**What happens to the outgoing unit:** N/A.

**Billing/Shipping result:** Same as REFURB — billing entry on Final QC Pass, ships, Perry verifies.

**Client History result:** REPAIR work event with whatever parts/notes were entered.

**Correct Example:** Push-button disconnected, reconnected/replaced, no full recharge performed. Work Done = REPAIR.

**Avoid This:** Using REPAIR when the part failure was actually a chip/firmware issue that should be logged as a `faulty-chip` reason chip, not confused with BAD CHIP as a Work Done selection.

**Workflow:** Ready Queue → Claim → My Active Jobs → REPAIR fields → Transfer to Final QC → Pass → Shipped.

---

## REPAIR-REFURB

**Use when:** Both a specific repair AND a full refurbishment cycle happened on the same unit.

**Do not use when:** Only one of the two actually happened (use REPAIR or REFURB alone).

**Physical unit being documented:** The customer's own applicator, in hand.

**Required fields:** Same as REFURB/REPAIR — App Type (if unrecognized), Actual/Outgoing Shock Count.

**Additional fields:** Parts Replaced/Reason, El_Pos (appears here same as REFURB), Tech Notes, Provider Form Link.

**Replacement unit involved:** No.

**Recharge Sheet:** Conditional, not enforced (same caveat as REFURB — Audit item 8).

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming unit:** It is the outgoing unit.

**What happens to the outgoing unit:** N/A.

**Billing/Shipping result:** Same pattern as REFURB.

**Client History result:** REPAIR-REFURB work event, badged distinctly (RPR+RFB) from either alone.

**Correct Example:** Motor replaced (repair) AND a full electrode/membrane recharge performed (refurb) in the same visit.

**Avoid This:** Selecting "no-problem-found" as a parts chip alongside a real part replacement on the same job — TechFlow enforces these as mutually exclusive now (selecting one clears the other), but double-check the chip selection makes sense for what actually happened.

**Workflow:** Ready Queue → Claim → My Active Jobs → REPAIR-REFURB fields → Transfer to Final QC → Pass → Shipped.

---

## CHECKED/CLEANED

**Use when:** The unit was inspected and cleaned, nothing was replaced or refurbished.

**Do not use when:** Any real part was replaced or a recharge cycle happened.

**Physical unit being documented:** The customer's own applicator.

**Required fields:** App Type (if unrecognized), Actual/Outgoing Shock Count.

**Additional fields:** Parts Replaced/Reason (typically "no-problem-found"), Tech Notes, Provider Form Link. No El_Pos.

**Replacement unit involved:** No.

**Recharge Sheet:** No — not applicable, no refurb work occurred.

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming/outgoing unit:** Same unit throughout, ships back to the customer.

**Billing/Shipping result:** Same billing/shipping pattern as any completed job.

**Client History result:** CHECKED/CLEANED event, badged distinctly (CHK/CLN).

**Correct Example:** Unit came in for a routine check, tested fine, cleaned, sent back.

**Avoid This:** Using this as a catch-all when you're unsure what else to select — if any real work happened, log it under the type that actually describes it.

**Workflow:** Ready Queue → Claim → My Active Jobs → CHECKED/CLEANED → Transfer to Final QC → Pass → Shipped.

---

## REPLACEMENT

**Use when:** The customer's original applicator IS physically here, and they're getting a different unit back instead of their own repaired one.

**Do not use when:** Their original needed repair work as part of this exchange (REPAIR-REPLACEMENT). Their original never actually arrived (REPLACEMENT FOR APP NOT HERE).

**Physical unit being documented:** Two units are involved — the customer's original (in hand, being replaced) and the outgoing replacement (entered in the Replacement fields). The App Type/Serial at the top of the form is the **original** unit's identity; Replacement App Type/SN is the **outgoing** unit's identity. Do not swap these.

**Required fields:** Replacement App Type, Replacement App SN (both required — REPLACEMENT is not in the SN-optional list).

**Additional fields:** Actual/Outgoing Shock Count, Parts Replaced/Reason, Tech Notes, Provider Form Link. If the outgoing unit is coming from TRT Stock (job's clinic normalizes to "TRT Stock"): a second panel for what work was done to the stock unit + the real destination clinic.

**Replacement unit involved:** Yes.

**Recharge Sheet:** No, unless real refurb/repair work also happened on the original unit as part of processing this job — not automatic for REPLACEMENT itself.

**Final QC:** Yes — on this same job record (there is no automatically-created second job specifically for the outgoing unit's own QC; see the Replacement Workflow diagram above).

**Next status:** Pending Final QC.

**What happens to the incoming unit:** Not tracked structurally by this Work Done type — its fate depends on what actually happens to it operationally (see the diagram's note above). Document it in Tech Notes.

**What happens to the outgoing unit:** Its serial is on this job's Replacement SN field. If sourced from TRT Stock, that stock unit's own record gets a "Used to replace: [clinic]" Client History note (Audit item 9: this link is currently a text convention, not a structured one).

**Billing/Shipping result:** Same as any completed job — billing entry on Final QC Pass, Shipped, Perry verifies.

**Client History result:** This job (the customer's original record) shows the Replacement SN. If TRT-Stock-sourced, the stock unit's own separate timeline shows the "Used to replace" note — two records, not one connected chain (Audit item 6).

**Correct Example:** Customer's unit arrives with unrepairable damage; a refurbished stock unit is sent instead.

**Avoid This:** Entering the original unit's serial into the Replacement SN field, or vice versa — these are two different physical units and TechFlow does not stop you from mixing them up.

**Workflow:** Ready Queue → Claim → My Active Jobs → REPLACEMENT + Replacement App Type/SN → (TRT Stock panel if applicable) → Transfer to Final QC → Pass → Shipped.

---

## REPAIR-REPLACEMENT

**Use when:** The customer's original unit needed real repair work, AND they're still getting a replacement (not their own unit back) — e.g., repair was attempted first, or the repair is being logged even though a replacement is what actually ships.

**Do not use when:** No repair work happened on the original at all (plain REPLACEMENT).

**Physical unit being documented:** Same two-unit situation as REPLACEMENT — original in hand (repair logged against it) and outgoing replacement in the Replacement fields.

**Required fields:** Replacement App Type, Replacement App SN.

**Additional fields:** Same as REPLACEMENT — Actual/Outgoing Shock, Parts Replaced/Reason, Tech Notes, Provider Form Link, TRT Stock panel if applicable.

**Replacement unit involved:** Yes.

**Recharge Sheet:** No, unless the repair work itself was extensive enough to warrant one operationally — not automatically triggered.

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming unit:** Repair work is logged against it via Parts Replaced/Reason and Tech Notes, but as with REPLACEMENT, its physical disposition afterward isn't structurally tracked.

**What happens to the outgoing unit:** Same as REPLACEMENT.

**Billing/Shipping result:** Same pattern.

**Client History result:** Same two-record situation as REPLACEMENT, badged distinctly (RPR+REPL).

**Correct Example:** Original unit's motor was repaired but still deemed not viable to send back; a different unit ships instead, with the repair attempt on the original documented.

**Avoid This:** Using REPLACEMENT instead of this when repair work genuinely happened first — under-documents what was actually done to the original, which affects parts/repair KPIs.

**Workflow:** Ready Queue → Claim → My Active Jobs → REPAIR-REPLACEMENT + repair fields + Replacement App Type/SN → Transfer to Final QC → Pass → Shipped.

---

## REPLACEMENT FOR APP NOT HERE

**Use when:** The customer needs a replacement, but their original applicator never actually arrived/isn't physically here.

**Do not use when:** The original IS here (use REPLACEMENT or REPAIR-REPLACEMENT).

**Physical unit being documented:** Only the outgoing replacement — there is no original in hand for this job.

**Required fields:** Replacement App Type is still required. **Replacement App SN is NOT required** — this is the one Work Done type where TechFlow explicitly makes the SN optional (confirmed: `REPLACEMENT_SN_OPTIONAL` set), since the specific outgoing unit may not be picked yet.

**Additional fields:** Actual/Outgoing Shock Count, Parts Replaced/Reason, Tech Notes, Provider Form Link, TRT Stock panel if the destination is a stock unit. There's also a separate "App SN unknown" checkbox that, when checked, logs a yellow-flagged "Client SN marked as unknown" note to Client History instead of blocking the save.

**Replacement unit involved:** Yes (though its SN may not be known yet).

**Recharge Sheet:** No — no original unit was serviced.

**Final QC:** Yes, once the outgoing unit and its details are finalized.

**Next status:** If marked done with no Replacement SN yet, the job routes to **Backlog** instead of Final QC (confirmed: `if (markDone && ... clinic === 'TRT Stock' && !replSn) params.status = 'Backlog'` pattern) — waiting on a real outgoing unit to be identified. Otherwise, Pending Final QC same as REPLACEMENT.

**What happens to the incoming unit:** N/A — never arrived.

**What happens to the outgoing unit:** Same as REPLACEMENT once identified.

**Billing/Shipping result:** Same as REPLACEMENT, once it actually ships.

**Client History result:** Same as REPLACEMENT; may additionally show the "SN marked as unknown" flag if that checkbox was used.

**Correct Example:** Clinic reports their unit is lost/damaged beyond return; a replacement is being arranged without the original ever coming through TechFlow.

**Avoid This:** Using plain REPLACEMENT for this case just because it feels similar — it changes whether the SN is required and how the job routes if unresolved (Backlog vs. blocked).

**Workflow:** Ready Queue → Claim → My Active Jobs → REPLACEMENT FOR APP NOT HERE (+ SN if known, or Backlog if not) → Transfer to Final QC once resolved → Pass → Shipped.

---

## BAD CHIP

**Use when:** Currently still selectable, but functionally this is a failure *cause* (a chip/firmware defect), not a disposition — see "Do not use when."

**Do not use when:** Almost always. If a chip/firmware issue was the actual problem, log it as the `faulty-chip` Parts Replaced/Reason chip under whichever real disposition applies (usually REPAIR or REPAIR-REFURB), not as the Work Done value itself. See Audit item 2 — this value is flagged for retirement.

**Physical unit being documented:** The customer's own applicator (same as REPAIR).

**Required fields:** TechFlow currently shows Replacement App Type/SN for BAD CHIP (it's in `NEEDS_REPLACEMENT_SN`) — **this doesn't correspond to a clear operational meaning that could be confirmed in the code**, flagged rather than explained away. Don't assume it means the same thing as a real exchange.

**Additional fields:** Same base fields as REPAIR.

**Replacement unit involved:** Technically shown by the software, but not a real, confirmed workflow — flagged.

**Recharge Sheet:** No specific trigger tied to this value.

**Final QC:** Yes, same as any other completed job.

**Next status:** Pending Final QC.

**What happens to the incoming/outgoing unit:** Same as REPAIR — no separate outgoing unit in normal use.

**Billing/Shipping result:** Same as REPAIR.

**Client History result:** BAD CHIP work event.

**Correct Example:** N/A by design — see "Do not use when."

**Avoid This:** Selecting BAD CHIP instead of REPAIR/REPAIR-REFURB with a `faulty-chip` reason chip — the chip is fine, this Work Done value is what to avoid.

**Workflow:** Same shape as REPAIR, if used at all.

---

## RETURN TO STOCK

**Use when:** A unit is going into internal TRT Stock inventory rather than back to a customer, and work is being logged as part of that.

**Do not use when:** You just need to intake a unit into stock with no work logging — that's the Ad-Hoc TRT Stock checkbox instead (see "Understanding TRT Stock" — these two paths currently overlap, Audit item 3).

**Physical unit being documented:** The unit itself, now becoming stock inventory rather than going to a customer.

**Required fields:** TechFlow shows Replacement App Type/SN for this value too (same flagged situation as BAD CHIP — no clear operational meaning found in the code for why RETURN TO STOCK needs a "Replacement" field). Don't assume it's meaningful without checking with Isaac/floor lead first.

**Additional fields:** Actual/Outgoing Shock Count, Parts Replaced/Reason, Tech Notes.

**Replacement unit involved:** Flagged as unclear (see above), not a confirmed real workflow.

**Recharge Sheet:** No specific trigger.

**Final QC:** **No.** RETURN TO STOCK bypasses the normal Final QC pipeline entirely.

**Next status:** **Out of Order is NOT what this sets** — confirmed the job's status routes based on this being a stock-bound unit; the applicator's own inventory status becomes `trt_stock` directly, skipping Pending Final QC.

**What happens to the incoming unit:** Becomes TRT Stock inventory (`applicators.status = 'trt_stock'`), available for future use as a replacement.

**What happens to the outgoing unit:** N/A at this point — it only becomes an "outgoing" unit later, when someone selects it as a Replacement SN on a different job.

**Billing/Shipping result:** No billing entry, no shipment — this is an internal inventory movement, not a customer transaction.

**Client History result:** RETURN TO STOCK work event on this unit's own timeline.

**Correct Example:** A refurbished unit with no current customer assignment is being placed into the stock pool for future replacements.

**Avoid This:** Using RETURN TO STOCK when the unit should actually go Out of Order (unusable) or be Scrapped (permanently disposed) — these are different outcomes; see the Out of Order vs. Scrap distinction below.

**Workflow:** Ready Queue → Claim → My Active Jobs → RETURN TO STOCK fields → Save (no Final QC) → TRT Stock tab.

---

## UPGRADE TO

**Use when:** The customer is being upgraded to a different applicator model/series.

**Do not use when:** This is a same-series replacement (REPLACEMENT) rather than a model/series change.

**Physical unit being documented:** The customer's original (App Type/Serial at the top) and the new upgraded unit (in the Replacement-labeled fields, which relabel for this case).

**Required fields:** The "Replacement App Type" field relabels to **"Upgrade To"** and the "Replacement App SN" field relabels to **"Work Done"** (free text, not a serial format check) — confirmed this is the one case where these fields' meaning genuinely changes, not just their label. Available replacement-type options also narrow to S-series/cartridge options only for this case.

**Additional fields:** Actual/Outgoing Shock Count, Parts Replaced/Reason, Tech Notes.

**Replacement unit involved:** Yes, conceptually — but captured differently than REPLACEMENT (see above).

**Recharge Sheet:** No specific trigger.

**Final QC:** Yes.

**Next status:** Pending Final QC.

**What happens to the incoming unit:** Same ambiguity as REPLACEMENT — not structurally tracked beyond Tech Notes.

**What happens to the outgoing unit:** Described via the free-text "Work Done" field for this case, not a real serial-validated field.

**Billing/Shipping result:** Same as a completed job — billing, Shipped, Perry verifies.

**Client History result:** UPGRADE TO event (badged UPG).

**Correct Example:** Customer on an older 100-series unit is being moved to an S-series applicator.

**Avoid This:** Typing a real serial number into the "Work Done" field expecting it to be validated as one — it isn't, for this specific case, it's free text.

**Workflow:** Ready Queue → Claim → My Active Jobs → UPGRADE TO + Upgrade To/Work Done fields → Transfer to Final QC → Pass → Shipped.

---

## REPAIR-SENT TO MTS

**Use when:** The unit needs manufacturer-level repair beyond what TechFlow's own repair process covers.

**Do not use when:** A normal in-house repair is sufficient (use REPAIR).

**Physical unit being documented:** The unit being sent out to MTS Germany.

**Required fields:** An MTS Reason field (separate from Replacement fields — a short free-text reason, e.g. "Short in motor wires"). TechFlow also shows Replacement App Type/SN for this value (same flagged, unclear situation as BAD CHIP/RETURN TO STOCK above) — the MTS Reason field is the one that's actually meaningful here.

**Additional fields:** Actual/Outgoing Shock Count, Parts Replaced/Reason, Tech Notes.

**Replacement unit involved:** Flagged as unclear (see above).

**Recharge Sheet:** No.

**Final QC:** **No** — this routes directly out of the normal pipeline.

**Next status:** **To MTS.** The job/applicator status becomes "To MTS," logged to Audit Log ("Sent to MTS Germany").

**What happens to the incoming unit:** Physically leaves for MTS Germany. It is not shippable to a customer until it comes back.

**What happens to the outgoing unit:** N/A — this is the same unit, just now off-site.

**Billing/Shipping result:** No billing entry created at this point — not a customer shipment.

**Client History result:** Logs the MTS send event with the reason given.

**Correct Example:** A motor fault beyond in-house repair capability, sent to the manufacturer.

**Avoid This:** Using this for something in-house REPAIR could actually handle — MTS turnaround is a separate, longer lifecycle.

**Workflow:** Ready Queue → Claim → My Active Jobs → REPAIR-SENT TO MTS + reason → Save → To MTS status. Later: **Returned from MTS** is a separate scan-based check-in (Held tab) that flips the applicator back to `in_service` and re-triages it — a different action from this Work Done value, not automatic.

---

## SCRAP

**Use when:** The unit is permanently unusable and cannot be returned to service.

**Do not use when:** The unit is temporarily unworkable but could still be repaired later — that's Out of Order, a status a tech can set directly without going through Work Done/SCRAP at all (see the distinction below).

**Physical unit being documented:** The unit being permanently disposed of.

**Required fields:** A Scrap Reason (free text, required — confirmed the save is blocked without one, both in Active Jobs and Ad-Hoc).

**Additional fields:** None beyond the base identity fields.

**Replacement unit involved:** No.

**Recharge Sheet:** No.

**Final QC:** **No** — bypasses the normal pipeline entirely.

**Next status:** **Out of Order.** Confirmed: SCRAP sets the job's status to Out of Order (not a separate "Scrapped" status) — the Scrap Reason is what actually distinguishes a scrapped record from an ordinary Out of Order one, logged as a prefixed Tech Notes entry ("SCRAP: [reason]").

**What happens to the incoming unit:** Marked Out of Order with the scrap reason on file — permanently out of the active pipeline.

**What happens to the outgoing unit:** N/A.

**Billing/Shipping result:** No billing entry, no shipment.

**Client History result:** Shows the SCRAP reason via the Out of Order status and the prefixed Tech Notes entry.

**Correct Example:** Housing cracked beyond repair, unit cannot be safely returned to service.

**Avoid This:** Using SCRAP for something that just needs to sit Out of Order temporarily while parts are sourced — SCRAP implies permanent disposal, and there's currently no separate status distinguishing the two beyond the Scrap Reason text (Audit-adjacent: Out of Order and Scrap share one status value with no structural "temporary vs. permanent" flag).

**Workflow:** Ready Queue → Claim → My Active Jobs → SCRAP + reason → Save (no Final QC) → Out of Order.

---

# Special Attention — Types That Get Confused

**REFURB vs. REPAIR vs. REPAIR-REFURB:** REFURB = full recharge cycle only. REPAIR = a specific fix, no recharge cycle. REPAIR-REFURB = both happened. El_Pos only appears for REFURB and REPAIR-REFURB — if you don't see an El_Pos field, you're not in a refurb-involving type.

**REPLACEMENT vs. REPAIR-REPLACEMENT:** Both involve the customer getting back a different unit. The difference is purely whether repair work also happened on their original — REPAIR-REPLACEMENT logs that work; plain REPLACEMENT doesn't claim any was done.

**REPLACEMENT vs. REPLACEMENT FOR APP NOT HERE:** Changes two real things in the software, not just the label: the Replacement SN becomes optional, and an unresolved job (no SN yet, done clicked) routes to Backlog instead of blocking.

**RETURN TO STOCK vs. TRT Stock:** RETURN TO STOCK is a Work Done value (an action/disposition a tech selects on a job). TRT Stock is inventory status and a checkbox/tab — not the same thing, though they currently overlap in what they produce (Audit item 3). Treat "TRT Stock" as the *place a unit ends up*, and RETURN TO STOCK as *one way of getting it there while logging work*.

**Out of Order vs. Scrap:** Both currently result in the same `status = 'Out of Order'` — the only real distinction TechFlow makes is the Scrap Reason text on SCRAP records. There is no separate "permanently scrapped" status. Be deliberate about the reason text since it's the only thing that later tells the two apart.

**REPAIR-SENT TO MTS vs. Returned from MTS:** Outbound (this Work Done value) and inbound (a separate scan-based check-in on the Held tab) are two different actions — selecting REPAIR-SENT TO MTS does not create the "returned" event; that only happens when the unit is physically scanned back in later.

**BAD CHIP:** Not a repair category, not a replacement workflow, not a real disposition — it's a failure cause that got a Work Done slot it shouldn't have. Use the `faulty-chip` reason chip instead, under whatever real disposition applies.

**UPGRADE TO:** The only type where the "Replacement" fields change *meaning*, not just label — Upgrade To (a type) and Work Done (free text describing the upgrade), not a serial-validated Replacement SN.
