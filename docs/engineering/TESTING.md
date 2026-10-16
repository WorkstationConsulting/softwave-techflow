# Testing

There is no unit-test framework and no build. Instead there are two kinds of check, both in [`tools/`](../../tools/), both run against **real production rows**:

1. **Rule tests** (`tools/tests/test_*.js`). Each one extracts real functions from `index.html` by name (or drives the page in a real headless Chromium), feeds them live rows read through the Supabase management API, and asserts a rule.
2. **Whole-site audits** (`tools/audit/`). They look for the class of bug a rule test would never think of.

## Principles

- **Assert rules, not snapshots.** "Exactly 6 jobs close" broke a week later when a seventh replacement shipped. Assert the invariant ("no job closes that did not ship") and recompute the expected value independently of the code under test.
- **A test that cannot fail is worse than none.** Make sure the data really exercises the rule (the cartridges test asserts that rows with cartridges exist in its sample before comparing them). Wait for a redraw before reading the screen, or an empty screen passes as "0 = 0".
- **Writes are stubbed.** Staging and production share one database, so tests never write to it. They record what the page *would* have sent and assert on that. Anything that must run against the real database uses an obviously fake unit and clinic and cleans up, or runs inside a transaction that always rolls back.
- **Test the file you will ship.** Every test accepts the page as its first argument: `node tests/test_x.js ../deploy/patched.html`. Before a deploy, run them against the patched production file, not only the source.

## Running

```
cd tools
npm install                                   # once
cp .env.example .env.local                    # once, then fill in the tokens

node tests/run_suite.js                       # every test against apps/techflow/src/index.html
node tests/run_suite.js path/to/page.html     # every test against another build
node tests/run_suite.js --only=putback,cart   # a subset
node tests/test_cartridges.js                 # one test
```

The ledger tests (`test_ledger_contract`) also need the database library used by the migration tests: run `npm install` once in `apps/techflow/supabase/tests/ledger`.

`run_suite.js` reports each test as pass, **known stale**, or **FAIL**. A new FAIL is yours to fix. Known stale tests were written for an older version of a screen and fail for that reason; they are listed in `KNOWN_STALE` in `run_suite.js`. Fix or delete a stale test rather than growing the list.

Some tests depend on a snapshot of an older build that is no longer kept (`test_sentry_filter`, `test_trt_usedfor_*`): supply it with `LIVE_HTML_SNAPSHOT` / `PATCH_BUILD_DIR` or accept that they are skipped as stale.

## The audits

| Command | What it does | Expected result |
|---|---|---|
| `node audit/audit_clicks.js [page.html]` | Opens the app as several roles and **clicks every inline button and link** (about 1,300), listing each that throws. This is the check that would have caught the Edit User panel crash. | Zero errors, or only errors that are already on the live file. |
| `node audit/audit_screens.js` | Opens all 18 screens as admin, tech, billing and customer service on real rows, writes blocked. | No page errors. |
| `node audit/audit_data.js` | Read-only database health: row limits, duplicate functions, functions callable by `anon`, duplicate open jobs, orphan billing lines. | Nothing new. |
| `node audit/audit_rules.js` | Business-rule invariants over all rows (39 rules). Writes `rules_report.json`. | Violations are data questions for Isaac or Amanda, not for the code, unless a rule is plainly broken. |
| `node audit/lint_now.js` then ESLint with `audit/eslintrc.json` | Undefined names and use-before-define in the main script. | **Zero `no-undef`.** Run before every deploy. |

## Before every deploy

Rule tests against the patched file, click audit against the patched file, `no-undef` lint, `deploy/verify_static.js`, `deploy/verify_browser.js`. Details in [Deployment](DEPLOYMENT.md).

## Known traps for test authors

- A comment containing the text `<style>` fools naive regexes over the HTML. Use the first `<style>` match only.
- Backslashes and backticks inside `node -e "..."` through a shell get mangled. Write a script file.
- The minifier writes a newline inside a template string as the two characters backslash and `n`; match that, not a real newline, when patching the live file.
- `mapServiceRow` does not copy the database `voided` flag. Use `historyIsLive(r)`.
- The server silently caps results at 1,000 rows. Use `fetchAllRows` / `fetchByIdChunks` in the app, and page your queries in tests.
