# Architecture in one page

Fuller detail, the business rules and the list of known traps are in [`CLAUDE.md`](../../CLAUDE.md) (sections 5, 7 and 8). The product handbook is [`docs/TECHFLOW_HANDBOOK.md`](../TECHFLOW_HANDBOOK.md).

## Shape

- **Front end:** one file, `apps/techflow/src/index.html` (about 1.5 MB), vanilla JavaScript, no framework, no build step. CRLF line endings.
- **Back end:** Supabase (Postgres, auth, storage, realtime). Hosting: Vercel (static file).
- **State:** one global `APP` object. `APP.data.service` is a live cache of the working set of service requests, kept fresh by one realtime channel. Screens read the cache synchronously.
- **Legacy shape adapter:** screens expect a flat "legacy" row (status as a display string, technician as a name). `mapServiceRow` converts database rows into it. It does **not** copy the database `voided` flag: use `historyIsLive(r)`.

## Sign-in is two steps

1. The workstation signs in to Supabase (email link, Microsoft, or password). That gives the token row-level security checks.
2. The person picks their name and enters a personal password, verified on the server by `check_tech_pin` (bcrypt). Everything is attributed to the person from step 2, not the device.

## Data

- Every table has row-level security. Most carry one `ALL` policy on `is_softwavetrt_user()` (an email ending `@softwavetrt.com`, plus one developer exception).
- `service_requests` is the spine: one row per visit of one unit (70+ columns). `billing_entries` is a denormalised ledger with `UNIQUE(request_id)`, created by triggers. `qc_events`, `audit_log` (insert-only), `users`, `customers`, `stock_records`, `recharge_generations`, `void_records` complete the picture.
- Business ids (`SW-####`, `SRV-...`) are minted by the database, never by the client.
- Statuses: `needs_sorting`, `checked_in`, `in_progress`, `pending_final_qc`, `waiting_carts`, `shipped`, `stocked` (shown as TRT Stock), `to_mts`, `merged`, `backlog`, `credit_hold`, `waiting_replacement`. `STATUS_TO_DB` and `STATUS_FROM_DB` translate.
- "Shipped" does not prove a unit left: the app sets it by itself when a TRT Stock unit's internal service completes. Proof is a tracking number or a Scan to Ship confirmation.
- Shop day: 5 pm US Eastern cut-off, weekends roll to Monday. Never use `toISOString().slice(0,10)` for "today".

## Things the server does not tell you

- It returns at most 1,000 rows per request, silently. Use `fetchAllRows` or `fetchByIdChunks`.
- It accepts roughly 3,000 ids in one URL and fails at 4,000.

## Where each thing is

| You want to change | Look at |
|---|---|
| A screen or a button | `apps/techflow/src/index.html`; search for the function named in the `onclick` |
| The menu per role | `NAV_SECTIONS` and `buildNav` (and the per-person overrides in `applyTabAccess`) |
| A billing rule | the `auto_create_billing` trigger in `apps/techflow/supabase/migrations/`, plus billing code in `demoApi` |
| Who may do what | capability flags on `users` (`can_final_qc`, `can_stage_ship`, ...), never a person's name |
| The database | a new numbered migration with a `_ROLLBACK.sql` |
