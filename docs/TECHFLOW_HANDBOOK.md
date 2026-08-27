# TechFlow — Full Handbook

*Written from the current application, 2026-08-27 — not from the previous handbook, which described some things (notably the Recharge Sheet) that no longer match what's actually built. Where the two conflicted, this document follows the live app. This is the detailed reference; for day-to-day training use the Quick Operations Manual instead.*

This handbook is organized by **role**, then **workflow step**, then **exceptions**. It describes what to do and what happens next — not how the app is built underneath.

---

## 1. The Overall Flow

```
Taylor / Intake
  → Check-In
  → routes to: Ready Queue · Needs Sorting · TRT Stock · Out of Order

Technician
  → Reviews intake details (optional, read-only)
  → Claims the job (Grab)
  → My Active Jobs
  → Performs and documents work
  → Recharge Sheet, if Refurb or Repair + Refurb
  → Transfer to Final QC

Leithan / Final QC
  → Inspects
  → Pass (ships immediately + billing record) · Fail (back to tech) · TRT Stock
  → Billing Log

Perry / Shipping Verification
  → Scans UPS tracking
  → Confirms the physical shipment matches

Admin
  → Oversight: exceptions, priority, tickets, audit, corrections, reporting
```

**Exceptions that branch off this main line:** Backlog, TRT Stock, Repair–Sent to MTS, Returned from MTS, Credit Hold, Out of Order / Scrap, QC Failure, Replacement/exchange jobs. Each is covered in its own section below.

---

## 2. Technician

### 2.1 Ready Queue

*My Work → Ready Queue*

Sorted automatically by priority — Overnight and Early AM Overnight first, then 2-Day/Saturday/other expedited, then Regular last. A day counter shows how long each unit has waited since check-in; 3+ days shows in red. A red-tinted row with a warning icon means this serial is also an open entry in Important Spreadsheet (Flag Priority) — treat those as genuinely urgent. Search by serial narrows the list; grabbing works the same either way.

### 2.2 Reviewing intake before you claim

Click anywhere on a Ready Queue row **except the Grab button** to open a read-only **Job Intake Details** view — everything Taylor recorded at check-in, without committing to the job yet. Sections only appear when there's something to show:

- **Customer** — clinic name, SWID, contact/doctor name if captured
- **Applicator** — serial, type, customer-reported shock count, and a history note if this exact serial has been through the shop before ("Serviced N times before · last on [date]")
- **Service Request** — work/service type if one's already on file, priority, check-in date/time, the request ID, and whether it's also flagged in Important Spreadsheet or on Credit Hold
- **Intake Notes** — Taylor's check-in notes (this covers customer-reported issue, special instructions, and replacement information together — there's one notes field, not three), any replacement SN already on file, shipping address if captured

Close the view or claim directly from its own Grab button — either way, nothing is committed until you actually claim it.

### 2.3 Claiming a job

Click **Grab**. The screen updates immediately — you don't wait on a round trip to see it move into **My Active Jobs**. If someone else's claim wins a genuine race (rare), your screen corrects itself and tells you.

**Taylor's Grab button behaves differently:** her role is intake/triage, not hands-on repair, so clicking Grab on a job sends it to Backlog instead of claiming it under her name.

### 2.4 Doing and documenting the work

Open a claimed job's card. What you'll see:

**Identity** — App Type, Applicator Serial (with an edit option if it needs correcting), Clinic.

**Work Done** — this single field decides what else the form asks for:

| Work Done | What it triggers |
|---|---|
| Replacement, Replacement For App Not Here, Repair-Replacement, Return to Stock, Upgrade To, Repair–Sent to MTS, Bad Chip | Replacement App Type/SN block appears (SN required except for "App Not Here," which only needs the type) |
| Repair–Sent to MTS | MTS Reason field appears |
| Scrap | Scrap Reason field appears |
| Refurb / Repair + Refurb | El_Pos field appears; Outgoing Shock auto-fills to 100% on non-S-series units if you haven't entered anything |

**The Replacement block, when it applies**, sits in its own **Outgoing Unit** column next to your own **This Unit** work — shock counts and parts on the left (what you did to the unit in hand), replacement type/SN and (if you don't have the new unit yet) a "Send to Backlog" escape hatch on the right. If the clinic on the job is **TRT Stock**, two more fields appear in that same column: what was actually done to the stock unit (Refurb / Repair + Refurb / Repair) and which real clinic it's going out to — with the same clinic autocomplete Check-In uses, so it doesn't end up as a free-text spelling variant that breaks Client History later.

**Shock counts** — Actual and Outgoing share one # / % toggle; they're the same measurement on the same unit, so they're always recorded in the same unit. If you know one as a percent and read the other as a raw count off the machine, convert before entering it.

**Parts Replaced / Reason** — grouped by subsystem (Motor · Push-Button · Pressure Sensor · Housing/Structural · Electrode/Other) for faster scanning. "No problem found" is mutually exclusive with every real part — picking one clears the other automatically, so a record can't claim both "something was fixed" and "nothing was wrong" at once.

**Tech Notes, Provider Form Link** — free text; a job can go to Final QC without a Provider Form Link, but you'll be asked to confirm that's intentional.

### 2.5 Recharge Sheet

Required for **Refurb** and **Repair + Refurb** work — not enforced as a hard block on sending to Final QC, but it's the DHR record for the unit and needs to exist for compliance.

Access it from *My Work → Recharge Drafts* (your finished Refurb/Repair-Refurb jobs land there automatically, ready to fill out) or the Recharge Sheet screen directly.

Fields: SWID, Customer Name, Applicator Serial/Type, Electrode Serial, remaining shots (both count/percent), Cartridge Serial, Forwarder, Defect Notes, Device Serial, Measurement Device, electrical safety readings, and — **required to enable Generate** — **Reference Drive (§12, both the 1–10 and 11–16 ranges) and El_Pos**. Nothing generates until those, plus Applicator Serial/Type and the date, are filled in.

**Generating another sheet for the same unit never overwrites the original.** Every generation stays on file permanently; a new one is marked "✎ Edited" with a pointer back to which generation it replaced. Both are always available in Recent Generations.

### 2.6 Transfer to Final QC

The button is disabled until App Type is set; if you're sending it on (not just saving progress), an Applicator Serial has to be on file too. Submitting moves the job into Leithan's Final QC queue and off your Active Jobs list (it's still visible under My History with a way back if Leithan hasn't gotten to it).

### 2.7 QC Failure

A failed job returns to **your** Active Jobs, not a generic queue — with the failure category (Functional or Cosmetic) and Leithan's written reason shown directly on the card so it can't be missed. Fix what's described, update your documentation (parts, notes, whatever the failure reason points to), and send it back to Final QC through the same Transfer button.

---

## 3. Taylor — Intake

### 3.1 The intake flow

**Unit arrives → scan the applicator → verify clinic/SWID → document intake → review any warnings/history → choose where it goes.**

**Check-In** auto-looks-up a known serial: App Type fills in automatically, and if the serial ties to a customer record, so do SWID, clinic name, and doctor. Fields you enter: Priority, customer-reported shock %, cartridges received, notes, manufacturing date if relevant. A **Credit Hold** warning appears automatically if that clinic has one on file. If the serial has real history in the system, that shows too — so you're not checking in something for the fifth time without knowing it.

### 3.2 The four routing decisions

| Button | Destination | What it means |
|---|---|---|
| **Check In + Mark Ready** | Ready Queue | Straightforward — ready for a technician to grab |
| **Needs Sorting** | Checked-In Triage | Needs a decision (which triage bucket, what work applies) before it's tech-ready |
| **TRT Stock** | Internal inventory | Not a customer job — becomes pool stock |
| **Out of Order** | OOO | Not currently workable |

### 3.3 Checked-In Triage

A holding area for anything routed to Needs Sorting — sorted from there into Refurb/Repair/Repair+Refurb (moves to active work), TRT Stock, Out of Order, or Credit Hold, using the same quick-sort buttons available on the Backlog/Held screens.

---

## 4. Leithan — Final QC & Billing

### 4.1 The Final QC flow

**Job arrives in Final QC → inspect the physical unit → check it against the technician's record → enter required shipping information → Pass / Fail / TRT Stock.**

### 4.2 Pass

Requires **Priority**, **Cartridges**, and a **UPS tracking number** — unless Priority is Pickup (no tracking needed) or you check **Other carrier** (bypasses the strict UPS 1Z-format check for a real non-UPS tracking number).

Confirming Pass does three things automatically:
1. Marks the unit **Shipped** immediately — this is the actual moment a unit becomes Shipped, not something that waits for Perry
2. Creates its billing record
3. Captures the tracking number that Perry will later scan to verify

### 4.3 Fail

Requires a **category** (Functional or Cosmetic) and a **written reason**. Confirming sends the job back to whichever technician worked it, with both attached to the record — no separate step needed to notify them, it shows directly on their card.

### 4.4 TRT Stock

Routes the unit into internal inventory instead of back to a customer — same TRT Stock pool everything else in that status shares.

### 4.5 Billing Log

Shows records that have passed Final QC or already shipped, and flags anything still missing a tracking number. This is a daily check against what's already been created automatically by Final QC Pass — not a place to manually re-enter cost fields; those aren't part of the current workflow.

---

## 5. Perry — Shipping Verification

**Scan to Ship does not create a shipment.** By the time a unit reaches this screen, Final QC has already marked it Shipped and recorded the tracking number — this step exists to physically confirm the box on the dock actually matches what the system says shipped.

**1.** Receive the boxed, labeled unit.
**2.** Scan (or type) the UPS tracking number off the physical label — not the applicator's own serial, which may not even be visible once it's boxed.
**3.** TechFlow looks up every unit riding on that tracking number and marks all of them **Shipment Verified** in one action.

**If tracking doesn't match:** a clear "incorrect tracking number" message appears — recheck the label rather than forcing a partial match.
**If tracking is missing on a record:** the queue shows that row with a warning instead of silently hiding it. That's a real gap (an older record from before tracking became mandatory) needing a manual fix, not something to route around.
**If multiple applicators share one tracking number:** normal for real UPS labels ("2 of 2" style). One scan confirms every unit on that tracking number together, and the confirmation lists all of them.

---

## 6. Admin

Each of these gets its own top-level screen. None of them need a deep walkthrough for daily use — this is what each one is actually for.

**Live Room** — real-time floor status: units in progress, pending Final QC, ready queue count, oldest waiting applicator, average wait/repair time, today's received/completed counts, current backlog, first-pass yield, this week's work-type distribution, priority alerts needing pickup, and a live service order feed.

**KPI Dashboard** — trend reporting over weeks/months: throughput, top repair drivers, first-pass yield, fail categories, daily units tested, backlog vs. throughput.

**KPI History** — the same core KPIs by week/month/quarter, with drill-down (a quarter expands into its months, a month into its weeks).

**Team Management** — add, deactivate, and edit staff; set role (tech/admin/billing/cs) and permissions (Room QC, Final QC, Stage/Ship); reset a technician's login password.

**Tickets** — internal issues/requests tracked to resolution, with comments and due dates.

**Important Spreadsheet / Flag Priority** — expedited shipments and customer-requested replacements that need to jump the normal queue. Admin and Customer Service can create these; only Admin can remove or downgrade one.

**Complaints** — customer-reported issues, tracked separately from Tickets.

**Audit Log** — a read-only record of meaningful actions across the system: who did what, when. Nothing here can be edited or deleted.

**Voids & Corrections** — how a mistake gets fixed. **Nothing in this system is silently erased or overwritten.** A wrong entry gets voided (with a reason, staying visible but marked void) or corrected (a new, attributed entry pointing back at what it fixes) — the original record never disappears. This is a compliance requirement under FDA 21 CFR 820, not a style choice, and it applies everywhere in the app, not just this screen.

**Client History** — the full service record for one applicator or clinic, searchable by serial. Every check-in, work event, QC result, and shipment for that unit's whole life, in order.

---

## 7. Exceptions, in Detail

### Backlog — waiting on a replacement
A job routes here when Work Done needs a replacement SN that isn't available yet ("Don't have it yet? Send to Backlog"). It sits until someone comes back with the replacement type and serial, at which point it re-enters Active Jobs claimed under whoever resumed it.

### TRT Stock — internal replacement inventory
Units here aren't tied to a customer. They can be grabbed to fulfill a replacement (the TRT Stock replacement flow above), triaged from the Held/Backlog screen's TRT Stock filter (Refurb/Repair/Repair+Refurb/OOO/Credit Hold — real work-sorting actions, distinct from just browsing the list on the My Work TRT Stock tab), or returned to active service.

### Repair–Sent to MTS / Returned from MTS
A unit needing manufacturer-level repair goes **To MTS** (Work Done = Repair–Sent to MTS, with an MTS Reason). It leaves TechFlow's physical custody until it's scanned back in under **Returned from MTS**, which flips it back to an in-service applicator ready for normal work.

### Credit Hold
A clinic-level flag, not a per-unit one — shown as a warning at Check-In and blocks normal progress for that clinic's units until Admin/Billing clears it.

### Out of Order / Scrap
OOO means not currently workable (from Check-In, Triage, or a technician's own quick-sort). Scrap is a Work Done value for a unit being permanently written off, with a required reason.

### QC Failure
Covered in full under §2.7 and §4.3 — fails return to the assigned technician with a category and reason, and get resubmitted through the normal Transfer to Final QC button once corrected.

### Replacement / exchange workflows
Covered in full under §2.4. The short version: Work Done drives whether a Replacement block appears, that block becomes its own "Outgoing Unit" column when applicable, and a TRT-Stock-clinic replacement adds two more fields (what was done to the stock unit, and the real clinic it's replacing for) — logged into Client History as a note on the stock unit's own record so the chain is visible later.

---

## A note on scope

This handbook deliberately leaves out: database/schema details, exact internal field names, and anything still in planning (the Work Done data-model split and core-return/exchange workflow described in `docs/WORK_DONE_MIGRATION_PLAN.md` are schema-level changes as of this writing — not yet reflected in the screens or workflow described above, and this handbook will need a real update once that phase of work actually ships to the UI, not before).
