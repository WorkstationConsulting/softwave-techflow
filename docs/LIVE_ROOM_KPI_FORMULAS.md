# Live Room — KPI Formulas

Exact calculation behind every number on the Live Room screen, pulled directly from the live code (`apps/techflow/src/index.html`, `renderLiveRoom()`), not summarized from memory. If anyone (a director, an investor, an auditor) asks how a number is calculated, this is the real answer.

All "today" figures use the browser's local clock, converted to a date string (`YYYY-MM-DD`) — not a fixed server cutoff.

## Main KPI row

| KPI | Formula |
|---|---|
| **In Progress** | Count of jobs with status = In Progress. |
| **Pending Final QC** | Count of jobs with status = Pending Final QC. |
| **Ready Queue** | Count of jobs with status = Checked In. |
| **To Be Shipped** | Of jobs QC-passed *today* (billing record's ship date = today), those Perry hasn't physically confirmed yet. |
| **Confirmed Shipped** | Same set as above, but the ones Perry *has* physically confirmed (scanned the box's UPS label). |

Note: both "To Be Shipped" and "Confirmed Shipped" are gated on the date a unit **passed Final QC**, not the date Perry scanned it. A unit that passed QC yesterday and gets scanned by Perry today shows in neither tile today — it already counted yesterday.

## Mini-stat strip

| KPI | Formula |
|---|---|
| **Oldest Waiting Applicator** | Of everything currently in the Ready Queue, the longest number of full days since it was checked in. Shows "—" if the queue is empty. |
| **Avg Wait Before Pickup** | Average, across every completed job that has a "first claimed" timestamp, of (claimed date − checked-in date), in days. This is all-time, not scoped to today. |
| **Avg Repair Time** | Average, across the same set of completed/claimed jobs, of (completed date − claimed date), in days. Also all-time. **This KPI was explicitly preserved as-is per client instruction — not modified in this round of changes.** |
| **Received Today** *(changed 2026-08-24)* | Count of units checked in today **specifically by Taylor** — was every check-in today regardless of who did it; now scoped to her check-ins only. |
| **Completed Today** | Count of jobs whose work was marked completed today. |
| **Current Backlog** *(redefined 2026-08-24)* | Count of jobs whose status is Backlog, Out of Order, or In Progress (unconditionally), **plus** anything with status Needs Sorting that Taylor specifically checked in (same Taylor-specific check Received Today uses). Checked In/TRT Stock/To MTS/Credit Hold are no longer counted at all — this replaces the 2026-08-16 definition in the row above. Kept identical between this screen, the KPI Dashboard, and the KPI History tab's daily snapshot. |
| **First Pass Yield** | Of every job that's either shipped or has ever failed a Final QC check, the percentage that shipped having *never* failed. This is all-time/cumulative, not scoped to today, despite sitting next to "Received Today"/"Completed Today" in the layout. |
| **Avg Turnaround Today** | Average, across jobs completed today, of (completed date − checked-in date), in days. |
| **Avg Turnaround This Week** | Same formula, scoped to jobs completed since Sunday 00:00 (local time) instead of just today. |

## Two things worth knowing before anyone cross-checks this against the KPI Dashboard

The KPI Dashboard shows two numbers that sound like the same thing as two of the figures above, but are calculated differently — flagging this now so nobody gets caught off guard by a mismatch later:

1. **"Average Turn Around Time Per Customer"** on KPI Dashboard is a different formula than Live Room's Avg Turnaround: it measures (ship date − checked-in date) over the last 90 days, not (work-completed date − checked-in date) scoped to today/this week. It also isn't actually broken out by customer despite the label — it's one shop-wide average. These two numbers will not match, on purpose (they're measuring genuinely different spans: dock-to-ship vs. dock-to-technician-done).
2. **First Pass Yield** on KPI Dashboard is computed differently too — it's a rolling, time-bucketed rate pulled directly from QC event history (day-by-day or week-by-week), independent of a job's current status. Live Room's version is a single all-time number keyed off which jobs are currently shipped vs. ever-failed. Same general idea, different math — the two numbers won't necessarily match either.

Current Backlog is the one figure confirmed identical between both screens.
