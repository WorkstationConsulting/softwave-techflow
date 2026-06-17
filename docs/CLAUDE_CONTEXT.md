# TechFlow — Master Context
## SoftWave TRT · Workstation Consulting®
### Single reference file for Cursor / Claude / ChatGPT sessions

> **Upload this file as `docs/CLAUDE_CONTEXT.md`** in your repo. Safe to commit — no secrets.
> For credentials, see `SECRETS_REFERENCE.md` (separate file — NEVER commit that one).

---

## 1. CORE INSTRUCTION FOR CLAUDE / CURSOR

You are helping build a professional internal operations system for SoftWave TRT.

This is not a random dashboard, and it is not a full ERP replacement (yet).

**The guiding principle:**
> Separate interfaces, one shared operational data layer.

Provider Portal, Taylor/Admin Intake, TechFlow Technician Workflow, Recharge/DHR records, Billing handoff, Shipping, History, and Audit Logs must all connect to the same backend (Supabase/Postgres) source of truth.

**Do not create disconnected databases, duplicate record systems, or isolated data stores** unless explicitly marked as temporary demo data.

---

## 2. COMPANY CONTEXT

SoftWave TRT is a medical device refurbishment company based in Kennesaw, GA.

- ~300 units/month, ~$50M/year operation
- 9 technicians, growing
- ~5,000 historical service records, growing ~3,600/year
- Regulated medical device refurbishment — **FDA 21 CFR Part 820 / ISO 13485**
- Every refurbishment requires a **Device History Record (DHR)**

SoftWave refurbishes **OrthoWave shockwave therapy applicators** (handheld devices) for provider clinics nationwide.

---

## 3. THE PHYSICAL PRODUCT — APPLICATORS

Two series, **never interchangeable** (medical requirement — different device compatibility):

| Series | SN Format | Cartridges | Notes |
|--------|-----------|------------|-------|
| **S Series** (OW100S) | `OP155SXXXXXX` | 2 carts — black or clear, can be mixed | More expensive. Newer model. |
| **100 Series** (OW100) | `OP155XXXXXX` | 1 cart — blue only | Older model. |

Cartridges contain different medical solutions. **Mismatching series is never permitted** — hard constraint at the database level.

---

## 4. CORE CONCEPTS

### SWID
SoftWave Internal ID — 4–5 digit number assigned to every customer clinic. Canonical identifier across all systems.

### TRT Stock
SoftWave's internal applicator inventory. When a refurbished unit is kept by SoftWave (not returned to sending customer), it becomes TRT Stock — available as a replacement for future jobs. All RTS units = TRT Stock.

### MTS (Main Technical Support)
MTS Germany — the OrthoWave manufacturer. Units sent there for repairs beyond SoftWave's capability. Units at MTS are **NOT** TRT Stock. If a customer needs a replacement while their unit is at MTS, SoftWave pulls from TRT Stock. When the MTS unit returns, it usually goes to TRT Stock (unless customer wasn't yet replaced — then it returns to customer).

### RTS (Return to Stock)
The physical warehouse pile of TRT Stock units available for replacement. Must always match the customer's series type when pulled.

---

## 5. PEOPLE / ROLES (TechFlow — internal ops system)

| Name | Role | PIN | Primary Function |
|------|------|-----|-------------------|
| Taylor | Admin | 8888 | Check-in applicators, master spreadsheet, RTS intake decisions |
| Terence | Admin | 9999 | Room QC (optional/toggleable), oversight |
| Leithan | Billing/Final QC | 0000 | Final QC, makes shipping label, adds shipping rate |
| Perry | Tech (floating QC) | 1212 | Stages/ships after Leithan labels; can QC when assigned |
| Alex | Tech (floating QC) | 3434 | Can QC when assigned |
| Magen | Tech | 1111 | Refurb technician |
| Isaac | Tech | 2222 | Refurb technician |
| Terrance | Tech | 3333 | Refurb technician |
| Nick | Tech | 4444 | Refurb technician |
| Robert | Tech | 5555 | Refurb technician |
| Danny | Tech | 6666 | Refurb technician |
| Jeiden | Tech | 7777 | Refurb technician |
| Kevin | CS | 1122 | Customer service |
| Aiden | CS | 2233 | Customer service |
| Erica | CS | 3344 | Customer service |

**Legacy tech codes (for data migration):**

| Code | Name |
|------|------|
| IN | Isaac |
| RA | Robert |
| DC | Danny |
| NL | Nick |
| JMS | Jeiden |
| TS | Terence |
| MS | Magen |
| SO | Unknown — needs verification |
| KH | Unknown — needs verification |
| SF | Unknown — needs verification |

> Note: These are **demo PINs for TechFlow's pilot UI** (4-digit, in-memory). They are NOT the same as the production Recharge Generator's technician password system (see SECRETS_REFERENCE.md, separate project).

---

## 6. THE COMPLETE WORKFLOW

```
1. CUSTOMER SHIPS UNIT TO SOFTWAVE
        ↓
2. TAYLOR — CHECK-IN
   - Scans/types app SN → auto-lookup SWID + clinic
   - Sets priority: Regular / 2-Day / Overnight / Early AM Overnight
   - Records customer-reported shock count
   - DECISION: Has this customer already been replaced?
       YES → Unit goes directly to TRT Stock warehouse pile
              (no work order, no tech assignment)
              Applicator.status = trt_stock
              Applicator.current_customer_swid = TRT Stock SWID
       NO  → Service request created, status = Checked In
              Unit appears in Ready Queue for techs
        ↓
3. TECH CLAIMS JOB (My Work screen)
   - Sees Ready Queue sorted by priority
   - Clicks "Claim" → technician = them, status = In Progress
        ↓
4. TECH PERFORMS WORK
   - Selects work type (see Section 7)
   - Records actual shock count, parts replaced, tech notes
   - If replacement needed: selects replacement SN from TRT Stock
     (type-lock: S→S, 100→100, hard constraint)
   - If REFURB/REPAIR-REFURB: completes 17-step Recharge Sheet (DHR)
     All 17 steps must be signed before advancing to QC
     Completed sheet auto-generates MTS-format PDF
   - Clicks "Transfer to QC" → status = Pending QC
        ↓
5. LEITHAN — FINAL QC
   - Inspects unit, reviews recharge sheet completeness
   - Enters: refurb cost, credit, cartridges sent
   
   PASS:
   - BillingEntry auto-created (one per service request, enforced unique)
   - status = Pending Shipping
   - Leithan makes UPS label, adds shipping rate
   - Unit goes in bin for Perry
   
   FAIL:
   - Fail reason required (permanent record)
   - Job returns to tech for rework
        ↓
6. PERRY — STAGE & SHIP
   - Picks up bin, boxes unit + cartridges, ships via UPS
   - Tracking number entered → status = Shipped
        ↓
7. COMPLETE
   - Applicator.current_customer_swid → receiving customer
   - Billing entry finalized
   - Audit chain complete
```

**Room QC (Terence):** toggleable, optional step between Tech and Leithan. Not in standard flow. Assignable via `can_room_qc` permission.

---

## 7. WORK TYPES

| Work Type | Recharge Sheet | Replacement SN | Original unit goes to |
|-----------|---------------|-----------------|------------------------|
| REFURB | Required (17 steps) | No | Returned to customer |
| REPAIR | Situational | No | Returned to customer |
| REPAIR-REFURB | Required (17 steps) | No | Returned to customer |
| REPAIR-REPLACEMENT | Situational | Required | TRT Stock / MTS / scrap |
| REPAIR-SENT TO MTS | No | Situational (gap) | at_mts |
| BAD CHIP | No | Required | Scrapped or MTS |
| REPLACEMENT | No | Required | TRT Stock or MTS |
| REPLACEMENT FOR APP NOT HERE | No | Required | N/A — never received |
| RETURN TO STOCK | Situational | Situational | Becomes TRT Stock |
| SCRAP | No | No | Retired permanently |
| NEW APP | No | No | N/A |
| CHECKED/CLEANED | No | No | Returned to customer |

**RETURN TO STOCK nuance:** the worked-on unit IS going to TRT Stock. If the customer still needs a unit, a separate REPLACEMENT work type dispatches a different unit from TRT Stock to them.

---

## 8. CARTRIDGE RULES

Every order ships with a cartridge count. **Zero is explicit and valid** — must always be documented.

| App Type | Max Carts | Valid Types | Medical note |
|----------|-----------|-------------|--------------|
| S Series (OP155S) | 2 | Black, Clear, or mixed | Different solution — medical requirement |
| 100 Series (OP155) | 1 | Blue only | Different solution — medical requirement |

- Cart cost = $0. Only shipping cost applies.
- Format in billing: `1 blue` / `2 clear` / `1 clear 1 black` / `2 black` / `0`
- Standalone cart shipments (no applicator): logged on Important Shipments by CS/accounting, NOT on billing spreadsheet. TechFlow captures as `CartridgeShipment` records — lightweight, separate from service requests.

---

## 9. MTS FLOW

**Reasons units go to MTS:** bad chip/logic board, motor wire short, pressure sensor short, leaking, HV-Error, motor tolerance, cracked reflector holder, corrosion in pressure sensor wires.

```
1. ServiceRequest created with work_done = REPAIR-SENT TO MTS
2. MtsEvent record created with formal fault description
3. Applicator.status = at_mts (NOT TRT Stock)
```

**Gap replacement (customer can't wait):**
- CS puts it on Important Shipments when customer calls in
- TRT Stock unit (type-matched) pulled and shipped
- When MTS unit returns:
  - Customer already replaced → unit goes to TRT Stock
  - Customer not replaced → new return service request, shipped back

---

## 10. RECHARGE SHEET (DHR) — 17 STEPS

Required for every REFURB and REPAIR-REFURB. Lives inside My Work as part of the tech's workflow. **All 17 steps must be individually signed before QC is permitted** — enforced at API level.

| Step | Captures |
|------|----------|
| 1 | Date incoming |
| 3 | Customer confirmed |
| 4 | Remaining shots (lvl 10, lvl 16) |
| 5e | New electrode SN installed |
| 7 | Cartridge SN |
| 8 | Defect found (Y/N + description) |
| 9 | Calibration values (levels 1, 8, 16) |
| 10 | Electrical safety test (4 measurements, device SN) |
| 12 | Reference drive values |
| 14 | Recharge counter + date (MTS label sticker) |
| 15c | Invoice type (Invoice / Warranty-Goodwill / MTS Demo Unit) |

Each step records: `signed_by`, `role_at_signing`, `signed_at`, `status = FINAL`. Completed sheet auto-generates a PDF matching `MTS_OW100_WIP_E_006 V.07` exactly, archived to Drive.

**See `PDF_GENERATION_GUIDE.md` for the exact 1:1 PDF fill algorithm — load template, reset stale state, fill AcroForm fields, flatten, overlay red counter, save. This is the canonical method; do not rebuild via HTML-to-PDF.**

---

## 11. KEY BUSINESS RULES (non-negotiable, schema-level)

1. **Type-lock:** S Series → S Series replacement only. 100 Series → 100 Series only. Hard constraint, medical incompatibility, enforced via DB trigger.
2. **Applicator reuse:** not permanently owned by one customer. `current_customer_swid` is a snapshot; service request history is authoritative.
3. **TRT Stock is a customer account:** all RTS units assigned to SWID = TRT Stock. Reassigned to receiving customer when pulled.
4. **MTS units are NOT TRT Stock:** `status = at_mts`, assigned to MTS Hold account. Only becomes TRT Stock if/when it returns AND customer was already replaced.
5. **No deletions — ever:** voids soft-delete (flag + preserve data). Corrections append new record with original + corrected values. Audit log insert-only at DB level.
6. **Billing entry = exactly once per service request:** auto-created on QC pass. Unique constraint enforced in DB.
7. **Recharge sheet must be 100% complete before QC:** all 17 steps signed. Enforced at API level.
8. **Cartridges part of every order:** zero is valid, must be documented. No separate charge.
9. **Replacement SN must be available TRT Stock of correct series:** query `status = trt_stock AND series = [required]` before allowing selection.
10. **Check-in auto-surfaces replacement history:** on app SN lookup, flag Taylor if a replacement was already sent to this SWID.

---

## 12. DATA SOURCES BEING REPLACED (Spreadsheets)

### Important Shipments (Google Sheets)
Managed by Taylor, Terence, Allexa, Erica, Kevin. Covers every unit + standalone cart shipment going out. **Problems:** no SWID, no tracking number, cart-only rows mixed with app rows, completed checkbox often unfilled.

### Billing Spreadsheet (Google Sheets)
Managed by Leithan. Every completed service job with cost/shipping. **Problems:** no SWID, no tracking number, tech abbreviations, inconsistent clinic name spelling.

### Master Applicator Tracking (Google Sheets)
Managed by Taylor, Allexa, Erica, Terence. Two sub-sheets: Repair/MTS Log + Refurb Log. Taylor uses this to check if a customer has already been replaced (drives check-in RTS decision). **Problems:** abbreviated SNs (`OP15500690` vs `OP155000690`), no SWID column, complaint Y/N with no detail, unknown tech codes (SO, KH, SF).

---

## 13. COMPLIANCE REQUIREMENTS

- **FDA 21 CFR Part 820** — Device History Record requirements
- **ISO 13485:2016 §8.3** — DHR documentation
- Every compliance action records: actor, role at time, timestamp, linked entity (request_id, app_sn, swid)
- Audit log: insert-only, never updated, never deleted, enforced at DB/RLS level
- Signed recharge sheet steps: immutable once signed (unsigning creates new audit entry, doesn't delete prior)
- QC fail reasons: required, stored permanently
- Deviation tickets: DHR-required, `compliance_impact` flag triggers archiving

---

## 14. ARCHITECTURE RULES FOR CURSOR

```
ARCHITECTURE RULE:
Separate interfaces, one shared operational data layer.
Provider Portal, Taylor Intake, TechFlow, DHR/recharge, billing, shipping, history, and
audit logs share one Supabase/Postgres backend.

SECURITY RULES:
- Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code
- Only VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY belong in the frontend
- All Supabase tables must have RLS enabled
- Never suggest removing audit logs, voids, or corrections
- Never suggest hard deletes

CHANGE DISCIPLINE:
1. Read relevant files first
2. Explain the proposed change
3. Make small, scoped edits only
4. List files changed
5. Identify risks
6. Suggest test steps

DO NOT:
- Rewrite large files without explaining why
- Add features outside pilot scope
- Skip RLS
- Bypass auth
- Create disconnected databases
- Commit secrets

PRIORITY ORDER:
correctness → security → auditability → workflow clarity → maintainability → UI polish
```

---

## 15. RELATED PROJECT — RECHARGE GENERATOR (separate, already in production)

There is a **separate, already-deployed** sibling project: the **Tech Recharge Generator** (`swrecharge.workstationconsulting.com`), built with Vite + React + Supabase + Netlify. It handles the same 17-step DHR / PDF generation as TechFlow's Recharge Sheet module, but as a standalone app.

**TechFlow's "Recharge Sheet" nav item links externally to this app** rather than duplicating its functionality (see Section 16).

**Key lessons from that build — apply these here too:**

1. **Always get a DevTools console screenshot before writing code** when diagnosing blank screens or runtime errors. A missing-env-var bug that looked architectural was diagnosed in 5 seconds from one console screenshot.

2. **Never do a large auth refactor under deadline pressure.** A comprehensive auth rewrite introduced a worse regression (permanent blank screen) than the original minor issue (occasional session loss). The fix that actually worked was small and isolated: hardcoded Supabase URL/key constants with env-var override, confined to one file.

3. **Vite env vars can silently fail to load** (TextEdit BOM/invisible character issues have caused this before). If `import.meta.env.VITE_SUPABASE_URL` comes back empty in production, the fallback pattern is:
   ```javascript
   const HARDCODED_URL = 'https://your-project.supabase.co';
   const HARDCODED_KEY = 'your-anon-key'; // anon key is public-safe
   const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || HARDCODED_URL;
   const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || HARDCODED_KEY;
   ```
   The anon/publishable key is safe to hardcode — RLS is the real security boundary, not key secrecy.

4. **Pre-flight stale token purge prevents "blank screen on long idle/refresh."** Expired Supabase JWTs in localStorage cause the SDK to attempt a doomed refresh on boot, hanging auth bootstrap for 8+ seconds. Fix: an IIFE runs *before* `createClient()`, scans `localStorage` for `sb-*` / `supabase.auth` keys, and removes any with expired `expires_at`, corrupted JSON, or sentinel values.

   ```javascript
   // Pre-flight purge — run BEFORE createClient()
   (function purgeStaleAuthTokens() {
     try {
       Object.keys(localStorage).forEach(key => {
         if (key.startsWith('sb-') || key.includes('supabase.auth')) {
           try {
             const parsed = JSON.parse(localStorage.getItem(key));
             const expiresAt = parsed?.expires_at || parsed?.currentSession?.expires_at;
             if (expiresAt && expiresAt * 1000 < Date.now()) {
               localStorage.removeItem(key);
             }
           } catch {
             // corrupted JSON — remove it
             localStorage.removeItem(key);
           }
         }
       });
     } catch {}
   })();
   ```

   **This directly answers the "session timeouts causing constant loading/broken page" concern** — apply this pattern to TechFlow once Supabase Auth is wired in (Step 6 of the go-live guide).

5. **SPA routing requires `_redirects`:** `/* /index.html 200` — needed once TechFlow has client-side routing (post Vite conversion).

---

## 16. RECHARGE SHEET → EXTERNAL LINK

TechFlow's sidebar "Recharge Sheet" item is an external link (opens in new tab):
```
https://swrecharge.workstationconsulting.com
```
This is intentional — do not rebuild the 17-step form inside TechFlow. The Recharge Generator is the canonical DHR tool. TechFlow's job is operations (check-in, queue, QC, billing, shipping, history, audit) — not DHR form-filling.

**Future integration (Phase 1 of the Asset Control spec):** the Recharge Generator's `recharge_logs` table should eventually link to TechFlow's `service_requests` via `request_id`, so a recharge sheet is traceable from both apps without duplicating records. Not yet built.

---

## 17. CURRENT STATE / FILES IN THIS REPO

- `apps/techflow/src/index.html` — TechFlow v5, single-file HTML/JS, demo PIN auth, in-memory data, animated character login screen with Workstation Consulting branding
- `docs/CLAUDE_CONTEXT.md` — this file
- `docs/GOLIVE_GUIDE.md` — full Supabase SQL schema, RLS policies, triggers (type-lock, auto-billing, SW-XXXX ID gen), seed users, Azure SSO setup, Netlify deploy
- `docs/RECHARGE_BRIEF.md` — original recharge sheet field-level spec
- `docs/PDF_GENERATION_GUIDE.md` — 1:1 PDF fill algorithm for the MTS form (pdf-lib, AcroForm)
- `docs/GAP_ANALYSIS.md` — ChatGPT-reviewed gap analysis from earlier session

---

## 18. OPEN QUESTIONS

1. **Perry's digital confirmation:** does Perry confirm shipment in TechFlow, or is "shipped" = tracking number entered by Leithan? Currently leaning toward the latter — Perry's action is physical only.
2. **SO, KH, SF tech codes:** unknown legacy codes in spreadsheets. Needs verification from Taylor, Terence, or Magen before migration.
3. **Box # field:** Master Applicator Tracking has a "Box #" column. TechFlow doesn't have this field yet — add as optional `box_reference` on ServiceRequest?
4. **Standalone cart shipment IDs:** should `CartridgeShipment` records get a display ID (e.g., `CART-XXX`)?

---

## 19. PHASE 2+ ASSET CONTROL SPEC (not yet started)

A 10-phase spec exists to evolve TechFlow into a full asset-control system: Asset Registry, Asset Profile, Movement Ledger (`asset_events`, append-only), Replacement validation against TRT Stock, MTS Cases lifecycle, Legacy Import/Reconciliation, physical count screen. ~20 additional tables. Build phase-by-phase, starting with the SQL migration as a standalone deliverable. Not started — sequence and priority to be decided.

---

*Workstation Consulting® · TechFlow · SoftWave TRT*
*This file is safe to commit to the repo. For credentials, see SECRETS_REFERENCE.md (never commit).*
