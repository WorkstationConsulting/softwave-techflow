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

If `test_concurrency.js` is interrupted it can leave a `postgres.exe` running on port 54329 and a `tfpg-*` folder in
your temp directory. Stop that process and delete the folder before running it again.

The browser-side tests (mirror, Replacements screen, read strips, and the check that every call the app makes matches a
real function signature) are in the git-ignored `scratchpad/` folder next to the other app tests because they use the
local Playwright install.
