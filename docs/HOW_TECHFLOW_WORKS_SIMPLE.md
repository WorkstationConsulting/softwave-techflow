# How TechFlow works, in plain words

Written for Tobiloba, 2026-12-09. No database knowledge needed. Read it top to bottom once; after that, use section 10 as a cheat sheet when someone calls.

## 1. What the company does

SoftWave TRT fixes shockwave-therapy handpieces. A handpiece is called an **applicator**. Every applicator has a serial number like `OP155S003467`. The serial is its name. Everything in TechFlow is tracked by serial.

A clinic's applicator goes through this, in order:

1. **Check-in.** Taylor receives it and writes it down. A **job** is born.
2. **Work.** A technician (Nick, Magen, Danny, Robert, John...) takes the job from the Ready Queue into **Active Jobs** and fixes it.
3. **Final QC.** Leithan checks it before it goes out. He also does the electrical safety test.
4. **Billing.** A billing line is made so Amanda can charge the clinic.
5. **Ship.** Perry scans it in Scan to Ship, and it leaves with a tracking number.

Think of it like a garage: the car arrives, a mechanic fixes it, the manager inspects it, the front desk makes the invoice, the car leaves.

## 2. The most important idea: several notebooks, not one

TechFlow does not keep one record per unit. It keeps several "notebooks", and each screen reads a different one:

| Notebook | What it holds |
|---|---|
| **Jobs** (`service_requests`) | One row per visit of one unit. Status, technician, work done, serials, tracking. |
| **Billing lines** (`billing_entries`) | One row per job that can be charged. Type, status, date, tracking. |
| **TRT Stock pile** (`stock_records`) | Which units are on our shelf, and whether they are Ready or Needs Work. |
| **QC events** (`qc_events`) | Every Final QC pass or fail. |
| **Audit log** (`audit_log`) | A diary of who did what. It can never be edited. |

**Almost every bug we found this week is the same story:** two notebooks disagree, and nothing noticed. Examples: 1904 was on the clinic's job but never in the stock pile. Sozo and the Chargers job were marked shipped in the Jobs notebook but had no line in the Billing notebook. When someone asks "why did this happen", the honest first question is: *which two notebooks disagree?*

## 3. The statuses of a job

`needs_sorting` (Taylor still has to decide where it goes), `checked_in` (waiting for a tech), `in_progress` (a tech has it), `pending_final_qc` (waiting for Leithan), `shipped`, `stocked` (shown as **TRT Stock**), `to_mts` (sent to the manufacturer), `merged` (duplicate folded into another), `backlog`, `credit_hold`, `waiting_replacement`.

**"Shipped" does not always mean it left.** For TRT Stock units, the app marks them shipped by itself when internal work finishes. Real proof a unit left is a **tracking number** or a **Scan to Ship confirmation**.

## 4. People and what they can do

- **Taylor:** checks units in and sorts them.
- **Techs:** do the repair or refurb work.
- **Leithan:** Final QC and electrical safety. He can pass or fail a unit.
- **Perry:** shipping scan.
- **Alexa:** looks clinics up.
- **Amanda:** billing and accounting. She pulls the export and invoices from it.
- **Isaac:** client lead. He decides how things behave.
- **You:** the developer. You carry Isaac's requests to the code.

Permissions are flags on each user (`can_final_qc`, `can_stage_ship`, and so on), never someone's name.

## 5. TRT Stock, in simple words

**TRT Stock is our own shelf of spare applicators.** When a clinic needs a replacement, we send one from the shelf.

- A shelf unit is **Ready** (clean, tested) or **Needs Work** (came back from a clinic, not checked yet).
- **Complete service** is the button a tech presses on a job whose Work Done is **RETURN TO STOCK**. The unit moves to the shelf as Needs Work, and the clinic's row stays the billable one.
- TRT Stock work (our own units) is billed at **$0**. That line exists only so we can trace what was done.

## 6. Replacements, the part that confuses everyone

There are two cases:

**A. The clinic's unit is here** (Work Done = REPLACEMENT or REPAIR-REPLACEMENT). We take their unit and send a replacement from the shelf. The original clinic row is the billable row. The unit that came in should go back to the shelf as Needs Work. *Before today nothing did that. It does now (release 12-09a). That was Gunderman / 1904.*

**B. The clinic's unit is NOT here yet** ("REPLACEMENT FOR APP NOT HERE"). We ship a replacement first and the broken one arrives later. These start as an entry on the **Important List**. The record has no serial of its own. Isaac says: this record is **not billable**; the original job is billable when the unit arrives. Right now 312 of these show as READY (billable) and 35 are held as "no charge". That mismatch is the open issue. Isaac's rule is decided; the fix for new records is next; the old 312 are for Amanda to review.

## 7. Billing, in simple words

A **billing line** says: "this job can be charged". It has a **type**:

- `CUSTOMER_SERVICE`: normal clinic work. Charged.
- `TRT_STOCK_SERVICE`: work on our own unit. $0.
- `CUSTOMER_REPLACEMENT`: a replacement we sent.
- `CUSTOMER_UPGRADE`, `CUSTOMER_NEW_APP`: as named.

And a **status**: `READY` (Amanda can charge it), `EXPORTED`, `WAITING_FINAL_QC` (a held line; for replacements this now simply means "no charge, ignore"). The line is normally created by the database itself when Final QC passes. Nobody types it.

**The export** is the sheet Amanda downloads. The app builds it by going through every job and attaching its billing line's date, status, type and tracking. So if a job and its line disagree, the export looks wrong. That is why her sheet has blank serials, a "0" for tracking, or rows still IN PROGRESS.

## 8. Final QC and shipping

Leithan sees units waiting in the Final QC queue. **Pass** makes the job `shipped`, creates the billing line, and records a QC event. **Fail** needs a reason and sends the job back to its tech. After a pass, Perry scans the box in Scan to Ship, and the tracking number is saved. Stock-only work (RETURN TO STOCK, CHECKED/CLEANED) does not go to a clinic, but passing it is how it gets billed.

## 9. How a change reaches the shop (releases)

The whole app is **one file**. Production is **patched**, not rebuilt: we compute the difference between the old and new version, apply only that difference to the live bytes, and prove the result equals the tested file. Before any release:

1. The **gate** (`node tools/release_gate.js`) runs about ninety real-data tests. It fails only on **new** problems.
2. **Static and browser checks**, lint, and a **click audit** (it clicks about 2,000 buttons).
3. A **dry run**, then the real deploy, then fetch the live file and confirm it is byte-identical.
4. A **rollback** script is always prepared first. It points the domain back at the previous deployment and deletes nothing.

Never deploy without being told, for that one push. Never push `main` (a fresh build of main would overwrite production). Everything must be on GitHub (`node tools/backup-check.js --push`). New this week: `node tools/daily_check.js` runs the live checks and shows only what is new.

## 10. Cheat sheet: what to say when someone calls

- **"Why wasn't this unit in stock?"** The replacement path never added the original unit to the shelf. Fixed on 12/09 (release 12-09a). 32 older units are on a list for someone to check on the shelf before we add them.
- **"Why was it not billed?"** Two causes. (1) A finished job removed from Active Jobs was marked shipped without a billing line (Sozo, Chargers): fixed 12/09. (2) Replacement lines held at "waiting" on purpose: replacements are not charged twice.
- **"Why is the export wrong?"** The export is built from jobs, then adds each billing line. If the two disagree you see blanks or odd values. The daily check now lists the disagreements.
- **"Is the 312 a bug?"** Per Isaac, replacement-for-app-not-here records should not be billable. The 312 are existing lines marked READY. Amanda decides what to do with any already invoiced. Not changed yet.
- **"Why does it say Shipped but there's no tracking?"** Internal stock work is marked shipped by the app on its own. Tracking or a scan is the proof it left.
- **"Is this a platform problem or a person problem?"** If the screen let someone do something that left two notebooks disagreeing, it is a platform problem. If the data was typed wrong, it is a person problem.

## 11. Rules you can always quote

Never change data to make a number look better; show Isaac the list. Anything that changes billing needs Isaac or Amanda to agree. Never invent electrical readings. Test with an obviously fake unit; staging and production share one database. All on-screen dates are MM/DD/YYYY.

## 12. Still open (decisions, not bugs)

- Make "replacement for app not here" records non-billable for new records (decided by Isaac, to be built); what to do with the existing 312 (Amanda).
- Whether the 32 units are physically on the shelf (Taylor or Leithan check, then a one-line move).
- Export display: "0" tracking, leading-zero shock counts, blank replacement clinic columns, and whether IN PROGRESS rows belong in the export (Amanda).
- Sozo, Chargers and Ford: billed somewhere else? (Isaac).
