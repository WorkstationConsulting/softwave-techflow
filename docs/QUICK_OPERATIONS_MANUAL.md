# TechFlow — Quick Operations Manual

*Verified against the live application, 2026-08-27. If anything here doesn't match what's on your screen, the app is right and this page needs an update — flag it.*

---

## The Normal Flow

```
Taylor (Intake)          Technician              Leithan (Final QC)      Perry (Shipping)
Check-In        →        Claim from        →     Inspect, enter    →    Scan tracking →
routes the unit           Ready Queue,             shipping info,         confirm the
to Ready Queue,           documents work,          Pass / Fail /          physical box
Needs Sorting,            Recharge Sheet           TRT Stock              matches
TRT Stock, or             if required,
Out of Order              Transfer to QC
```

Admin (Isaac, and anyone with the Admin role) oversees all of it — exceptions, priority, tickets, audit trail, corrections, reporting. Not a step in the line, a layer over the whole thing.

**Exceptions you'll run into:** Backlog (waiting on a replacement), TRT Stock (internal inventory), Repair–Sent to MTS / Returned from MTS, Credit Hold, Out of Order / Scrap, QC Failure. See the Quick Exception Guide at the end of this document.

---

## Technician — Ready Queue to Final QC

**1. Ready Queue** — *My Work → Ready Queue*
Sorted by priority automatically (Overnight/Early AM first, Regular last). A red-tinted row means it's also flagged in Important Spreadsheet — handle those with real urgency. A day count shows how long a unit has been waiting; 3+ days shows in red. Search by serial if you're looking for something specific.

**2. Review before you claim**
Click anywhere on a row *except* the Grab button to open a read-only view of what Taylor entered at check-in — clinic, SWID, applicator serial and type, priority, customer-reported shock, check-in date, her notes, and whether this exact serial has been through the shop before. Close it or hit Grab from inside it. This is look-only — it doesn't claim the job.

**3. Claim** — click **Grab**
The job is now yours, under **My Active Jobs**. Someone else can't take it out from under you — if two people click at once, only one wins and the other gets told immediately.

**4. Do and document the work**
Open the job card. Fill in what applies:
- **Work Done** — this drives what else the form asks for (see below)
- **Actual Shock Count** / **Outgoing Shock Count** — one # / % toggle controls both, since they're the same measurement on the same unit
- **Parts Replaced / Reason** — grouped by subsystem (motor, push-button, pressure sensor, housing, electrode/other). Selecting "no problem found" clears any parts you'd picked, and picking a real part clears "no problem found" — the two can't both be true on one record
- **Replacement SN**, when Work Done calls for one (Replacement, Replacement For App Not Here, Return to Stock, Upgrade To, Repair–Sent to MTS, Bad Chip) — check the box if the serial genuinely isn't known yet instead of leaving it blank
- **El_Pos**, only on Refurb/Repair+Refurb
- **Tech Notes**, **Provider Form Link**

*Replacement/exchange jobs* show a second column — the outgoing unit's info (type, SN, and for a TRT Stock unit, what was done to it and which real clinic it's headed to) — right next to your own work on the unit in hand.

**5. Recharge Sheet — when it's needed**
Required for **Refurb** and **Repair + Refurb** work. Open it from *My Work → Recharge Drafts* or the Recharge Sheet screen — your finished Refurb/Repair-Refurb jobs land there automatically. Fill in the applicator identity, electrode/cartridge serials, shock counts, and — non-negotiable to generate — **Reference Drive (§12, both ranges) and El_Pos**. Generate produces the record and PDF. **Generating again for the same unit does not erase the old one** — every version stays on file, and the newest is marked as edited from whichever it replaced.

**6. Transfer to Final QC**
Have App Type and (if sending to QC) an Applicator Serial on file — the button will tell you if something required is still missing. This sends the job to Leithan's queue.

**7. If it comes back failed**
A failed job returns to you with a category (Functional/Cosmetic) and a written reason, shown right on the card. Fix what's described, update your documentation, and send it back to Final QC the same way.

---

## Taylor — Intake

**Unit arrives → scan → verify → document → decide where it goes.**

Scanning or typing a known serial auto-fills type, and — if it's tied to a customer record — clinic, doctor, and SWID. Enter Priority, the customer-reported shock %, cartridges received, and any notes. A Credit Hold warning shows automatically if that clinic has one. If this exact serial has a history in the system, that shows too.

**Four buttons, four destinations:**

| Button | Where it goes |
|---|---|
| **Check In + Mark Ready** | Ready Queue — a technician can grab it |
| **Needs Sorting** | Checked-In Triage — needs a decision before it's ready for a tech |
| **TRT Stock** | Internal inventory, not a customer job |
| **Out of Order** | OOO — not currently workable |

---

## Leithan — Final QC & Billing

**Job reaches Final QC → inspect the physical unit → check it against what the technician recorded → enter shipping info → Pass / Fail / TRT Stock.**

**Pass** requires Priority, Cartridges, and a UPS tracking number (unless the priority is Pickup, or you check "Other carrier" for a non-UPS tracking format). Confirming Pass **ships the unit immediately** and creates its billing record automatically — Final QC is the actual moment a unit goes to Shipped status, not Perry's later step.

**Fail** sends it back to the technician who worked it, with a category and your written reason attached to the record.

**TRT Stock** routes the unit into internal inventory instead of back to a customer.

Billing Log shows what's already been billed and what's still missing a tracking number — mainly a check, not something you build from scratch.

---

## Perry — Shipping Verification

Scan to Ship does **not** create the shipment — by the time a unit reaches you, Final QC has already marked it Shipped and captured the tracking number. Your job is confirming the physical box matches.

**1.** Receive the boxed, labeled unit
**2.** Scan the UPS tracking number off the label
**3.** TechFlow finds every unit riding on that tracking number (sometimes more than one) and marks them all **Shipment Verified**

**If it doesn't match:** you'll get a clear "incorrect tracking number" message — recheck the label, don't force it through.
**If tracking is missing:** the queue shows it with a warning instead of hiding it — that's a real gap needing a manual fix, not something to work around.
**Multiple applicators, one tracking number:** normal — confirming once verifies all of them together.

---

## Admin — What Each Screen Is For

| Screen | What it's for |
|---|---|
| **Live Room** | The floor's real-time pulse — what's in progress, waiting, shipped today, and any priority alerts needing a pickup |
| **KPI Dashboard** | Trends over time — throughput, first-pass yield, turnaround, backlog |
| **Team Management** | Add/deactivate staff, set roles and permissions |
| **Tickets** | Internal issues/requests that need tracking to resolution |
| **Important Spreadsheet / Flag Priority** | Expedited shipments and customer-requested replacements that need to jump the line |
| **Complaints** | Customer-reported issues |
| **Audit Log** | Every meaningful action, who did it, when — read-only history |
| **Voids & Corrections** | Fixing a mistake without ever deleting what actually happened — see below |
| **Client History** | Full service record for one applicator/clinic, searchable by serial |

**On Voids & Corrections specifically:** nothing in this system gets silently erased or overwritten. A mistake gets voided or corrected as a new, attributed entry — the original stays on file. This is a compliance requirement (FDA 21 CFR 820), not a preference.

---

## Quick Exception Guide

| Situation | Status |
|---|---|
| Unit waiting on a replacement before it can move | **Backlog** |
| Internal replacement inventory (not a customer job) | **TRT Stock** |
| Sent to the manufacturer | **To MTS** |
| Came back from the manufacturer | **Returned from MTS** |
| Billing/account issue on the clinic | **Credit Hold** |
| Unusable / being scrapped | **Out of Order** |
| Failed Final QC | **Returns to the technician**, with category + reason |
