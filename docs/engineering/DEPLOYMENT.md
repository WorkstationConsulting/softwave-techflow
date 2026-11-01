# Deployment

Read this before touching production. It replaces the older `docs/DEPLOY.md`, which described an earlier state of the branches.

## The rule

**Nothing goes to production unless Tobiloba says so, for that specific push.** Permission to build or test is not permission to ship, and approval for one deploy does not carry to the next. The site is used by about 15 people all day, there is no maintenance window, and a broken deploy stops the shop.

## Why production is patched, not built

A fresh build of `apps/techflow/src/index.html` has always differed from what is live: hand-fixed styling, features that exist only on staging, comments stripped from one place and not another. Shipping a fresh build could silently change things nobody asked to change. So production is **the live bytes plus a verified, minimal set of edits**.

What the live file actually is: the readable source with CSS comments stripped, and only the main inline script minified (`terser`, no renaming, no compression). Everything else, including HTML comments, is untouched.

Consequence: **never deploy a fresh build of `main`, and never rely on a merge to deploy.** Vercel's git link is **live**: production branch `main`, custom domain auto-assigned. Every git-triggered build so far has been BLOCKED with "the commit author doesn't have permission to create deployments" (64 of 64, checked 2026-11-01), because the commits are authored by a GitHub account that is not a member of the Vercel team (the team is Hobby, one member, the owner). **That block is an accident, not a safeguard: a commit authored by the owner's GitHub account (including merging a pull request on github.com, or editing a file there) would build `main` and replace the live site.** See [Environments](ENVIRONMENTS.md#hazard-a-push-by-the-vercel-team-owner-would-deploy-main-to-production).

## Environments

| | Address | Notes |
|---|---|---|
| Production | `https://techflow.workstationconsulting.com` | Vercel project `softwave-techflow`, root directory `apps/techflow/src`. |
| Staging | `https://softwave-techflow-staging.vercel.app` | A stable alias; re-point it at each new staging deployment. Behind Vercel SSO; use the protection-bypass key. |
| Database | Supabase project `vqgdqjiobsxktkdalsgb` | **Shared by staging and production.** A test write is a real write. |

Deploys go through the Vercel API (an upload of `index.html` with `target: 'production'`), not through git.

## Making a production patch

Work inside `tools/deploy/`. The scripts read and write files next to themselves (`live_now.html`, `patched.html`, and so on). Those are generated and git-ignored.

1. **Freeze the starting point.** Fetch the live file (`curl https://techflow.workstationconsulting.com/ -o live_now.html`) and confirm it is byte-identical to the file the previous deploy produced. If it is not, someone changed production; stop and find out why.
2. **Write the patch as exact edits on the live bytes.** Copy the newest `history/make_*.js` as a template. Every replacement must match **exactly once** or the script stops. Two kinds of edit:
   - a small string edit, when the change is a few characters; or
   - swapping a whole top-level statement for the new build's version, but only after `stm_diff.js` shows that statement differs from live by nothing except the intended change. `assemble2.js` produces the full new build (minus the held-back update watcher) to take those statements from.
3. **Prove what changed.** Compare statement by statement (see `history/make_five_items.js`): the patched file must differ from live in exactly the intended statements, and from the full new build only in things that are deliberately held back.
4. **Verify the patched file, not just the source.**
   - `node verify_static.js`: every script parses; Sentry, the Supabase key and the external script tags are unchanged; every `onclick` names a real function; any new database table, function or column it uses exists.
   - `node verify_browser.js`: real Chromium loads it; the login screen is pixel-identical to live in all three themes; no new console errors.
   - `node ../tests/run_suite.js <patched.html>`, and the click audit `node ../audit/audit_clicks.js <patched.html>` (every button and link as two roles; the only errors allowed are ones already on the live file).
   - Lint for undefined names (`../audit/lint_now.js` then ESLint `no-undef`: expected zero).
   - Confirm the file contains no personal name that must not appear on the site, and no secrets.
5. **Check new logic against real production rows before shipping**, not after a bug report. Tests assert rules on real rows through the Supabase management API (see [Testing](TESTING.md)).
6. **Prepare the rollback first.** Copy `history/rollback_prod_*.js` and set the deployment id that is live right now. Rolling back re-points the domain at that deployment and deletes nothing.
7. **Dry run, then deploy.** Copy `history/deploy_prod_*.js`, set `EXPECT_LIVE` (hash of live now), `EXPECT_PATCH` (hash of the verified file) and `PREVIOUS` (current live deployment id). Run it with `--dry`: it refuses to continue if production has moved since step 1. Then run it for real. It waits for the deployment to be ready and then requires the live site to be byte-identical to the verified file.
8. **After the deploy.** Fetch the live site and run the tests and `verify_browser.js` against it. Tell everyone to press Sync (or Ctrl+Shift+R): an open tab keeps running the old code until it reloads.
9. **Record it.** Commit the live bytes to `prod-snapshot`, tag `prod-YYYY-MM-DD`, push both. Write down anything done by hand.

## Database changes

Migrations are numbered SQL files in `apps/techflow/supabase/migrations/`, **applied by hand** in the Supabase SQL editor by Tobiloba, each with a `_ROLLBACK.sql`. The assistant prepares them and proves them first in a transaction that always ends in an exception, so nothing is saved. A migration is purely additive wherever possible, and the app must keep working until it is applied (the code checks whether the new table or column exists and quietly does nothing if not).

## If a deploy goes wrong

Run the rollback script you prepared. The previous deployment is live again within seconds; nothing is deleted. Then find out why before trying again.

## Not covered by the patch method (decided and held back)

Some work is deliberately **not** in production: the Compact Client History view (waiting for approval), and the hardening of the three Recharge compliance buttons. They live in the source on `main`, which is why the full build differs from live. Keep the held-back list in the pull request that adds each item, and remove it when it ships.
