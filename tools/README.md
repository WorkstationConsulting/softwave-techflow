# tools/

Developer and operations tooling for TechFlow. **None of this ships to users.** It exists so that changes can be tested on real data and production can be patched safely.

```
tools/
  lib/
    env.js            where secrets and machine paths come from (the only place)
    sentry_api.js     small helper to read Sentry issues
  tests/              the real-data rule tests (test_*.js) and the runner (run_suite.js)
  audit/              whole-site audits: click every button, open every screen, database health, business rules, lint
  deploy/             the production patch pipeline: build, verify, deploy, rollback
    history/          every patch / deploy / rollback script ever used, kept as worked examples to copy from
  backup-check.js     is everything on GitHub?
  billing-export-diagnostic.js
                      read-only billing and service-record check (SELECT only)
  .env.example        the settings you need (copy to .env.local)
```

## Set up

```
cd tools
npm install
cp .env.example .env.local        # then fill in the tokens (ask for them; never commit .env.local)
```

The ledger tests need one more install: `cd apps/techflow/supabase/tests/ledger && npm install`.

Playwright finds its browser automatically in `%LOCALAPPDATA%\ms-playwright`; if it cannot, run `npx playwright install chromium-headless-shell` or set `CHROMIUM_EXE` in `.env.local`.

## Everyday commands

| I want to | Run |
|---|---|
| Run every test | `node tests/run_suite.js` |
| Run one test | `node tests/test_cartridges.js` |
| Test a different build of the page | `node tests/run_suite.js path/to/index.html` |
| Click every button as two roles | `node audit/audit_clicks.js` |
| Check the database is healthy (read only) | `node audit/audit_data.js` |
| Billing export and record diagnosis (SELECT only) | `node billing-export-diagnostic.js` |
| See whether everything is backed up | `node backup-check.js` |
| Push my branch safely | `node backup-check.js --push` |

How the pieces fit together: [Testing](../docs/engineering/TESTING.md), [Deployment](../docs/engineering/DEPLOYMENT.md), [Secrets](../docs/engineering/SECRETS_AND_ACCESS.md).

## Rules for adding a tool

- Take secrets from `lib/env.js`, never from a literal and never from another file's text.
- Never write to the shared database from a test. Record what would have been sent.
- Accept the page to test as the first argument, defaulting to `apps/techflow/src/index.html`.
- Use paths relative to the script (`__dirname`), never a path on your machine.
- Throwaway scripts (one-off queries, quick checks) stay in your own git-ignored `scratchpad/`. If you use one twice, clean it up and move it here.
