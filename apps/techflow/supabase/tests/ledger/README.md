# Ledger database tests (migration 83)

These test `20260701000083_serial_ledger_and_replacement_obligations.sql` and its `_ROLLBACK.sql`.
They run on throwaway local copies of PostgreSQL. **They never touch the real Supabase database.**

```
cd apps/techflow/supabase/tests/ledger
npm install
npm test
```

- `test_ledger.js` runs the scenarios T01 to T32 from the implementation brief, plus permissions (who may do what),
  the "observe" commands the live screens use, and apply / re-apply / rollback. It uses PGlite (in-memory Postgres).
  It has one deliberate skip, T26, with the reason printed.
- `test_concurrency.js` starts a real PostgreSQL server (the `embedded-postgres` package downloads one) and fires
  simultaneous transactions from eight connections: two cases wanting one unit, two units for one case, six identical
  retries, six different-key dispatches, duplicate case creation, duplicate service records, and parallel movements.
  PGlite cannot do this because it has a single connection.

- `test_flow_switches.js` (migration 84) builds a replica of the REAL schema by applying every repo migration to a throwaway PostgreSQL server, runs the same
  real-world events on an "original" copy and a "new" copy and requires identical billing, then exercises each switch (billing at service completion, the
  server-side REPAIR/REFURB gate, the electrical safety rule, clinic identity, quarantine review, sign-in proof, old-versus-new comparison), the two hand-run
  SQL scripts, and rolls 84 back, requiring the live billing function to come back character for character.
  `replica.js` is the shared replica builder; `live_auto_create_billing.sql` is the live definition used for that comparison.

If `test_concurrency.js` is interrupted it can leave a `postgres.exe` running on port 54329 and a `tfpg-*` folder in
your temp directory. Stop that process and delete the folder before running it again.

The browser-side tests (mirror, Replacements screen, read strips, and the check that every call the app makes matches a
real function signature) are in the git-ignored `scratchpad/` folder next to the other app tests because they use the
local Playwright install.
