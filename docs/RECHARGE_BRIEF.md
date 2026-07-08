# TechFlow — Recharge Sheet Generator Brief

## What This Is

SoftWave TRT refurbishes OrthoWave applicators (medical shockwave therapy devices).
Every refurbishment requires a **Device History Record (DHR)** — a 17-step procedure
document that maps exactly to the official MTS form: `MTS_OW100_WIP_E_006 V.07`.

The recharge sheet generator lives **inside the technician's My Work screen**.
It is not a standalone form — it is part of the workflow.
When the tech finishes all 17 steps and signs off, the system auto-generates a
**1:1 filled PDF** matching the MTS paper form exactly (pages Seite 3–6/6).

---

## When a Recharge Sheet Is Required

| Work Type | Recharge Sheet Required |
|-----------|------------------------|
| REFURB | Yes — all 17 steps mandatory |
| REPAIR-REFURB | Yes — all 17 steps mandatory |
| REPAIR | Situational |
| All others | No |

The system must **block QC pass** if the recharge sheet is not complete
(all 17 steps signed) on REFURB and REPAIR-REFURB work orders.

---

## Two App Series — Different Calibration Values

| Series | SN Format | Example | Carts |
|--------|-----------|---------|-------|
| OW100S (S Series) | OP155S…… | OP155S006675 | 2 carts (black or clear, can be mixed) |
| OW100 (100 Series) | OP155…… | OP155001119 | 1 cart (blue only) |

The series determines which **set point values** appear in Step 9 (calibration table).
The sheet header must display the correct series.

---

## The 17 Steps

Each step has:
- A step number (1–17)
- A formal title
- Checkboxes (one or more)
- Optional input fields (measurements, serial numbers, dates)
- A sign-off block: **Signed by / Role / Timestamp / Status: FINAL**

Steps are **sections**, not cards. Completed steps show locked/signed state.
Active step is expanded. Incomplete future steps are collapsed.

---

### STEP 1 — Incoming Inspection

**Checkboxes:**
- [ ] Applicator received and logged in system
- [ ] Physical condition checked (no cracks, leaks, or visible damage)
- [ ] Applicator serial number verified against work order

**Input fields:**
- Date incoming: `date_incoming` (date)

---

### STEP 2 — Documentation Check

**Checkboxes:**
- [ ] Work order present and correct
- [ ] Customer reported shock count noted
- [ ] Provider sheet reviewed (notes, special instructions)

---

### STEP 3 — Customer Confirmation

**Checkboxes:**
- [ ] Customer SWID confirmed
- [ ] Clinic name confirmed against applicator record
- [ ] Applicator type confirmed (OW100 or OW100S)

**Input fields:**
- Customer confirmed: `customer_confirmed` (text)

---

### STEP 4 — Remaining Shot Count

**Checkboxes:**
- [ ] Remaining shots measured at Level 10
- [ ] Remaining shots measured at Level 16
- [ ] Values recorded

**Input fields:**
- Remaining shots Level 10: `remaining_shots_lvl10` (integer)
- Remaining shots Level 16: `remaining_shots_lvl16` (integer)

---

### STEP 5 — Disassembly and Component Inspection

**Checkboxes:**
- [ ] Applicator disassembled
- [ ] All internal components inspected
- [ ] Membrane removed and inspected
- [ ] Electrode removed and inspected
- [ ] New electrode installed

**Input fields:**
- New electrode SN: `electrode_sn` (text — format: serial number of new electrode)

---

### STEP 6 — Membrane Replacement

**Checkboxes:**
- [ ] Old membrane disposed of per protocol
- [ ] New membrane installed
- [ ] Membrane seated correctly — no air gaps
- [ ] Torque applied to spec

---

### STEP 7 — Cartridge Inspection and Installation

**Checkboxes:**
- [ ] Cartridge(s) received from customer (or noted as not received)
- [ ] Cartridge(s) cleaned and inspected
- [ ] Cartridge installed correctly

**Input fields:**
- Cartridge SN: `cartridge_sn` (text)

**Note for PDF:** Cart type must match series.
S Series = black or clear (up to 2, can be mixed).
100 Series = blue only (1 cart).

---

### STEP 8 — Defect Documentation

**Checkboxes:**
- [ ] Applicator inspected for defects beyond standard wear
- [ ] Defect finding documented

**Input fields:**
- Defect found: `defect_found` (boolean — Yes / No)
- If yes — Defect description: `defect_description` (text, required if defect_found = true)

---

### STEP 9 — Calibration / Performance Test

**Checkboxes:**
- [ ] Calibration performed per MTS procedure
- [ ] All levels within spec
- [ ] Results recorded

**Input fields — Calibration table (actual values vs set points):**

| Level | Set Point (OW100) | Set Point (OW100S) | Actual Value Field |
|-------|-------------------|--------------------|--------------------|
| Level 1 | [per MTS spec] | [per MTS spec] | `test_lvl1_actual` |
| Level 8 | [per MTS spec] | [per MTS spec] | `test_lvl8_actual` |
| Level 16 | [per MTS spec] | [per MTS spec] | `test_lvl16_actual` |

Set point values differ by series. The PDF must show the correct set points for the series being serviced. Obtain exact set point values from the MTS form — these are fixed specification values not stored in TechFlow's database, they are constants in the PDF template.

---

### STEP 10 — Electrical Safety Test

**Checkboxes:**
- [ ] Electrical safety test performed
- [ ] All measurements within spec
- [ ] Secutest device ID recorded

**Input fields:**
- Device SN tested on: `device_sn` (text — the applicator SN being tested, confirmation field)
- Measurement device ID: `measurement_device_id` (text — Secutest unit identifier)
- PE-resistance actual: `elec_test_1` (text)
- AC patient leakage NC operation: `elec_test_2` (text)
- AC patient leakage SFC open SL: `elec_test_3` (text)
- AC patient leakage SFC open N: `elec_test_4` (text)

---

### STEP 11 — Reassembly

**Checkboxes:**
- [ ] Applicator fully reassembled
- [ ] All fasteners torqued to spec
- [ ] No loose components
- [ ] External surfaces cleaned

---

### STEP 12 — Reference Drive Test

**Checkboxes:**
- [ ] Reference drive test completed
- [ ] Values within acceptable range
- [ ] Results recorded

**Input fields:**
- Reference drive actual Levels 1–10: `ref_drive_1_10` (text)
- Reference drive actual Levels 11–16: `ref_drive_11_16` (text)

---

### STEP 13 — Final Function Check

**Checkboxes:**
- [ ] Full function test performed on device
- [ ] All levels tested
- [ ] No errors or anomalies
- [ ] Shock delivery confirmed at all levels

---

### STEP 14 — Recharge Label

**Checkboxes:**
- [ ] Recharge counter updated
- [ ] Recharge date label applied
- [ ] Label legible and correctly placed

**Input fields:**
- Recharge counter value: `recharge_counter` (integer — number of recharges including this one)
- Recharge date: `recharge_date` (date — date of this refurbishment)

---

### STEP 15 — Billing and Invoice Type

**Checkboxes:**
- [ ] Work order reviewed for billing accuracy
- [ ] Invoice type confirmed with billing

**Input fields:**
- Invoice type: `invoice_type` (enum)
  - `Invoice`
  - `Warranty / Goodwill`
  - `MTS Demo Unit`

---

### STEP 16 — Packaging

**Checkboxes:**
- [ ] Applicator placed in appropriate packaging
- [ ] Cartridge(s) included per order
- [ ] Packing list verified
- [ ] Box sealed and labeled

---

### STEP 17 — Final Sign-Off

**Checkboxes:**
- [ ] All 17 steps completed and verified
- [ ] Recharge sheet complete and accurate
- [ ] Unit ready for QC handoff

**This is the final step. When signed, the PDF is generated automatically.**

---

## Sign-Off Block (Every Step)

Every step, when completed, shows a locked sign-off block:

```
STEP SIGN-OFF
Signed by:  [User Full Name]
Role:       [Role at time of signing]
Timestamp:  [ISO datetime — server generated]
Status:     FINAL
```

Once a step is signed:
- The checkbox and input fields are locked (opacity 0.65, pointer-events none)
- The sign-off block is displayed and immutable
- The step can be "unsigned" (reversal) but only by the signing tech or an admin
- Unsigned action is logged in the audit trail — it does not delete the prior sign event

---

## Data Schema

### RechargeSheet

```
sheet_id         UUID (PK)
request_id       FK → ServiceRequest
app_sn           text (denormalized)
clinic           text (denormalized)
series           enum: 'OW100' | 'OW100S'
tech             FK → User
started_at       timestamp
completed_at     timestamp (nullable — set when all 17 steps signed)
pdf_generated_at timestamp (nullable)
status           enum: 'in_progress' | 'complete' | 'voided'
```

### RechargeSheetStep (17 rows per sheet)

```
step_id          UUID (PK)
sheet_id         FK → RechargeSheet
step_num         integer 1–17
complete         boolean
signed_by        FK → User (nullable until signed)
role_at_signing  text snapshot (nullable until signed)
signed_at        timestamp (nullable until signed)
checks           JSONB array of booleans (one per checkbox in step)
input_values     JSONB {
  -- Step 1
  date_incoming,
  -- Step 3
  customer_confirmed,
  -- Step 4
  remaining_shots_lvl10, remaining_shots_lvl16,
  -- Step 5
  electrode_sn,
  -- Step 7
  cartridge_sn,
  -- Step 8
  defect_found, defect_description,
  -- Step 9
  test_lvl1_actual, test_lvl8_actual, test_lvl16_actual,
  -- Step 10
  device_sn, measurement_device_id,
  elec_test_1, elec_test_2, elec_test_3, elec_test_4,
  -- Step 12
  ref_drive_1_10, ref_drive_11_16,
  -- Step 14
  recharge_counter, recharge_date,
  -- Step 15
  invoice_type
}
```

---

## PDF Generation Requirements

The generated PDF must be a **1:1 match** of the MTS paper form `MTS_OW100_WIP_E_006 V.07`.

**Pages:** Seite 3–6 of 6 (the recharge procedure section only — not the full MTS complaint form)

**PDF header (each page):**
- MTS logo / header bar
- Form reference: `MTS_OW100_WIP_E_006 V.07`
- Applicator SN
- Series (OW100 or OW100S)
- Customer / Clinic name
- SWID

**PDF footer (each page):**
- `Vor Verwendung prüfen` warning bar (yellow)
- `Druckdatum:` [date generated]
- `Technician:` [signing tech name]
- `Seite X/6`

**Content:**
- Each step rendered in order
- Checkboxes shown as checked or unchecked
- Input field values populated inline
- Sign-off block per step: Name · Role · Timestamp · FINAL

**Generation trigger:**
- Manual button available once all 17 steps are complete: "Download MTS-Format PDF"
- Auto-generates in the background on completion for Drive archiving

---

## Context: Where This Lives in the Full System

```
Taylor checks unit in
        ↓
Appears in Ready Queue (My Work screen)
        ↓
Tech claims job
        ↓
Tech fills out work type, parts, shock count, notes
        ↓
If work type = REFURB or REPAIR-REFURB:
  → Recharge Sheet tab opens inside My Work
  → Tech works through Steps 1–17
  → Each step signed individually
  → Step 17 signed = PDF auto-generated
        ↓
Tech clicks "Transfer to QC"
  (system checks: recharge sheet complete? if not → blocked)
        ↓
Leithan performs Final QC
  → Enters refurb cost, cartridges sent, credit
  → Pass → billing entry created automatically
        ↓
Leithan makes shipping label, adds rate
Unit goes in bin
        ↓
Perry stages, boxes, ships via UPS
        ↓
Tracking number entered → status = Shipped
```

---

## What the Generator Must Produce

1. **In-app step-by-step UI** — rendered inside the My Work screen, not a separate page
2. **Step state management** — in_progress / complete / locked per step
3. **Sign-off persistence** — signed_by, role, timestamp stored per step
4. **Series-aware calibration table** — correct set points for OW100 vs OW100S
5. **Completion gate** — all 17 steps signed before QC handoff is permitted
6. **PDF output** — 4 pages, MTS format, all fields populated, downloadable

---

## Questions to Clarify Before Building

1. What are the exact calibration set point values for Level 1, 8, and 16 for both OW100 and OW100S? (These are fixed constants from the MTS spec — needed for Step 9 table.)
2. What are the acceptable ranges for the electrical safety test values in Step 10? (Pass/fail thresholds.)
3. What are the acceptable ranges for Reference Drive values in Step 12?
4. Is there a specific MTS form PDF template to match visually? If yes, share it. If no, the generator must reconstruct the layout from the paper form.
5. Does the recharge counter (Step 14) auto-populate from `Applicator.recharge_count + 1`, or is it always entered manually?

