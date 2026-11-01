# How the app works: the flow from sign-in to shipped

A plain-words tour for a new developer or an AI assistant. Function names are real (search for them in [`index.html`](../../apps/techflow/src/index.html); [CODE_MAP.md](CODE_MAP.md) says roughly where). Business meaning of each rule is in [`CLAUDE.md`](../../CLAUDE.md) section 8 and the [handbook](../TECHFLOW_HANDBOOK.md). For what is live versus staging see [Environments](ENVIRONMENTS.md).

## 1. Signing in (two stages)

1. The workstation signs in to Supabase (email link, Microsoft, or email + password). `sb.auth.onAuthStateChange` is the single place that reacts to a sign-in. This gives the browser the token that row-level security checks.
2. `loadUsersFromSupabase` loads the team, then `showTechPin` shows the name picker. The person types a personal password; `lsCheckPin` verifies it on the server through the `check_tech_pin` function (bcrypt, the hash never reaches the browser). `startSession` then sets `APP.session`. **Everything is attributed to that person, not to the device.**
3. **View-only outside accounts** skip stage 2: `loadUsersFromSupabase` detects them through the `viewer_users()` database function, and `showTechPin` goes straight in. They can only read (enforced in the database). See [Environments](ENVIRONMENTS.md#who-can-sign-in-and-how).

Permissions are flags on the `users` row (`can_final_qc`, `can_stage_ship`, `can_triage_ready_queue`, `view_only`, plus `role`). The screen hides what a person cannot use, but only the database rules are a real security boundary.

## 2. How data gets to the screen

- One global object, `APP`. `APP.data.service` is a cache of the working set of service requests; screens read it synchronously.
- `refreshServiceData` fetches it (service requests, plus QC events and billing lines in chunks). `mapServiceRow` turns a database row into the flat "legacy" shape every screen expects (status as a display string, technician as a name). It does **not** copy the database `voided` flag: use `historyIsLive(r)`.
- **Live updates between desks come from realtime, not reloading.** `subscribeServiceRealtime` opens one channel that pushes changed rows (service requests, QC events, billing lines, announcements) to every open desk. A full reload every 90 seconds is only a safety net.
- Writes go through the `api(action, params)` wrapper (`API LAYER` in the code map), which calls the database and records an audit entry. Rules that must never be skipped (billing, business ids) live in the database as triggers and functions, not in the page.
- Two silent database limits shape the code: it returns at most 1,000 rows per request (use `fetchAllRows`) and accepts roughly 3,000 ids in one list (use `fetchByIdChunks`).

## 3. The life of a unit

| Step | Where in the app | What happens in the data |
|---|---|---|
| **Check-in** (Taylor) | My Work, Check-In: `submitCheckIn` | A `service_requests` row is created. Business ids (`SW-####`, `SRV-…`) are minted by the database. Unclear units land in **Needs Sorting**; the rest go to the **Ready Queue** (`checked_in`). |
| **Triage** | Ready Queue / Needs Sorting / Backlog tabs; `sortTriageRow` | Units are sorted: out of order, credit hold, TRT Stock, to MTS (the manufacturer), and so on. |
| **Work** (technician) | Active Jobs; `grabOrder` takes a job, `saveQuickUpdate` and the Work Done form record the work (`in_progress`) | Technician, work done, parts, shock counts. Grabbing from the TRT Stock pile uses `grab_from_stock`. |
| **Final QC** (Leithan) | Final QC list: `renderFinalQcList` | A pass or fail is a `qc_events` row. The electrical-safety readings are captured here. **A final pass fires `auto_create_billing`** (database trigger), which creates the billing line. |
| **Ship** | Scan to Ship, Awaiting Confirmation, Confirmed Shipments | A tracking number or a Scan to Ship confirmation is what proves a unit left. Status `shipped` alone does not: the app also sets it for internal TRT Stock work. |
| **Billing** | Billing / Master Sheet export | One `billing_entries` row per request (`UNIQUE(request_id)`), typed by the database: customer service, replacement, upgrade, new app, or TRT Stock service ($0). Changes to the export need Isaac or Amanda's sign-off. |

**TRT Stock and replacements** are the hardest part. A stock unit worked for a clinic creates two records under the clinic's name; follow the link through `outgoing_service_job_id`, never by guessing serials (`replacementJobFor`, `isStockServiceJob`). Returning a unit to stock uses the `complete_return_to_stock` action. A job waiting on a replacement lives in **Waiting on Replacements** (`renderWaitingReplacement`); two records can be joined with `mergeTickets` (visible history, nothing voided). Never void to "make a number look right".

**Statuses** in `service_requests.status`: `needs_sorting`, `checked_in`, `in_progress`, `pending_final_qc`, `shipped`, `stocked` (shown as TRT Stock), `to_mts`, `merged`, `backlog`, `credit_hold`, `waiting_replacement`. `STATUS_TO_DB` and `STATUS_FROM_DB` translate to the screen names.

**Shop day:** the working day ends at 5 pm US Eastern and weekends roll to Monday (`shopDayFromTs`). Never use the UTC date for "today".

## 4. Where to look when a number looks wrong

1. Which screen, which `render...` function: [CODE_MAP.md](CODE_MAP.md).
2. Is the row live or voided (`historyIsLive`)? Is it capped at 1,000 rows? Is the id list too long?
3. The real rows, not a guess: the tests in [`tools/tests`](../../tools/tests/) recompute expected values from live data ([Testing](TESTING.md)).
4. The rule's business meaning: [`CLAUDE.md`](../../CLAUDE.md) section 8, then ask the client lead. If the docs and the code disagree, the code is right.
