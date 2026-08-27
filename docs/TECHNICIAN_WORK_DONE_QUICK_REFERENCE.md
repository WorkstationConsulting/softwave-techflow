# Work Done — Quick Reference

One page. Full explanations, examples, and "avoid this" notes: `TECHNICIAN_WORK_DONE_GUIDE.md`.

## Which one do I choose?

- Customer's unit, worked on, goes back to them → **cleaned only:** CHECKED/CLEANED · **recharge only:** REFURB · **a specific fix, no recharge:** REPAIR · **both:** REPAIR-REFURB
- Customer gets a *different* unit back → original here: **REPLACEMENT** (or **REPAIR-REPLACEMENT** if repair work happened on the original too) · original never arrived: **REPLACEMENT FOR APP NOT HERE**
- Needs the manufacturer → **REPAIR-SENT TO MTS**
- Permanently unusable → **SCRAP**
- Going into internal stock, not to a customer → **RETURN TO STOCK**
- Model/series upgrade for the customer → **UPGRADE TO**
- Chip/firmware was the actual problem → **not a Work Done value** — use the `faulty-chip` reason chip under whatever real type applies (see BAD CHIP note below)

## The matrix

| Work Done | When to Use | Replacement Fields? | Recharge Sheet | Final QC | Next Status |
|---|---|---|---|---|---|
| CHECKED/CLEANED | Inspected/cleaned, nothing replaced | No | No | Yes | Pending Final QC |
| REFURB | Full recharge cycle, same unit back | No | Conditional* | Yes | Pending Final QC |
| REPAIR | Specific fix, no recharge | No | No | Yes | Pending Final QC |
| REPAIR-REFURB | Both a repair and a recharge | No | Conditional* | Yes | Pending Final QC |
| REPLACEMENT | Original here, different unit goes out | Yes (SN required) | No | Yes | Pending Final QC |
| REPAIR-REPLACEMENT | Original here + repaired, still replaced | Yes (SN required) | No | Yes | Pending Final QC |
| REPLACEMENT FOR APP NOT HERE | Original never arrived | Yes (SN optional) | No | Yes, once resolved | Backlog if SN unknown, else Pending Final QC |
| RETURN TO STOCK | Unit becomes internal stock | Shown but unclear** | No | **No** | TRT Stock (applicator status) |
| UPGRADE TO | Model/series upgrade | Yes (relabeled fields) | No | Yes | Pending Final QC |
| REPAIR-SENT TO MTS | Needs manufacturer repair | Shown but unclear** | No | **No** | To MTS |
| SCRAP | Permanently unusable | No | No | **No** | Out of Order |
| BAD CHIP | *(avoid — see note)* | Shown but unclear** | No | Yes | Pending Final QC |

\* Operationally expected for REFURB/REPAIR-REFURB, but TechFlow does **not** technically block Final QC without one — treat as mandatory by process, not software enforcement.
\*\* TechFlow shows the Replacement App Type/SN fields for this value, but no clear operational reason for them was found in the code — flagged, not a confirmed workflow.

## Before sending to Final QC — checklist

- [ ] Is this the right Work Done type? (Check "Which one do I choose?" above if unsure — especially REFURB vs. REPAIR vs. REPAIR-REFURB, and REPLACEMENT vs. REPLACEMENT FOR APP NOT HERE.)
- [ ] If a replacement is involved: is the Replacement SN actually the **outgoing** unit's serial, not the customer's original?
- [ ] Actual Shock Count and Outgoing Shock Count both entered, same unit (they now share one # / % toggle)
- [ ] Parts Replaced/Reason reflects what actually happened — "no-problem-found" should never be checked alongside a real part replacement
- [ ] If REFURB or REPAIR-REFURB: Recharge Sheet generated for this unit — **TechFlow will let you skip this**, it will not stop you
- [ ] Tech Notes describe anything a future person (or an auditor) would need to understand this job
- [ ] Provider Form Link attached if one exists for this job

## Understanding TRT Stock, in one line

TRT Stock is inventory status, not a Work Done type — a unit can get there via the Ad-Hoc "TRT Stock" checkbox (intake shortcut, no work logged) or via selecting RETURN TO STOCK as Work Done (work logged first) — these are two different paths to the same place today, see the full guide for why that's flagged as something to fix, not a feature to rely on.
