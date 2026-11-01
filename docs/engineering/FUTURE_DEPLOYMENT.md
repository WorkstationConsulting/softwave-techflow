# The road to "push to GitHub and it goes live" (and handing the system over)

Today every release is a deliberate patch sent through the Vercel API ([Deployment](DEPLOYMENT.md)). That is awkward for a new developer and cannot be handed to a buyer as is. This page is the plan for getting to the normal flow, in an order that never puts the live site at risk. Written 2026-11-01. Nothing below is done unless it says so.

## Why it cannot simply be switched on today

1. **Production is not built from any commit.** The live file is patched from its own bytes, because a fresh build of the source has always differed from it (hand-fixed differences, staging-only features that must not ship). A git deploy would build `main` and replace the live site with something else. See the hazard in [Environments](ENVIRONMENTS.md#hazard-a-push-by-the-vercel-team-owner-would-deploy-main-to-production).
2. **The Vercel team is on the Hobby plan** (checked 2026-11-01): one member, the owner. Git deploys are only allowed for commits authored by a team member, which is why every push from the developer's account is blocked. Adding a member needs a paid (Pro) plan, charged per seat (check the current price).
3. **Staging and production share one database**, so a normal "preview per branch" would write to live data.

## The order (do not skip steps)

| # | Step | Who | Status |
|---|---|---|---|
| 1 | **Make production safe from accidents:** set Vercel's Production Branch to `prod-snapshot`, protect `main` and `prod-snapshot` on GitHub, keep the repo-side guard in `apps/techflow/src/vercel.json` | Owner, in the Vercel and GitHub dashboards | **Not yet confirmed.** The API cannot change the production branch, so it must be done by hand |
| 2 | **Separate staging database** (empty plus fake data) so previews stop touching live data | Organisation owner creates the Supabase project, then run `tools/deploy/make_staging_db.js` | Not done; script ready |
| 3 | **Re-baseline: make production equal a build of `main`.** Build `main` with the same pipeline, list every difference from the live file (`tools/deploy/stm_diff.js`, `provenance*.js`), decide each one with the client (keep, drop, or hold back), then ship it **once** as a verified, rollback-ready cutover through the API, with the click audit, lint, browser check and real-data tests run on the exact file | Developer, with the client signing off | Not started. This is the real work |
| 4 | **Upgrade Vercel to Pro and add the developers as members** | Owner | Not done. Do this only after step 3 |
| 5 | **Switch the flow:** Production Branch back to `main`; protect `main` (pull request, review, tests must pass); every branch gets a preview built against the staging database; production only from a merged pull request; rollback is "promote the previous deployment" | Owner and developer | Not done |
| 6 | Retire the patch pipeline (`tools/deploy/` keeps the history) and `prod-snapshot` | Developer | Not done |

**Why step 4 waits for step 3:** once a developer's commits are allowed to deploy, a push to the production branch really deploys. If production is still "patched bytes" at that moment, the first push replaces it with a different build. That is the exact accident this plan avoids.

## When the flow is switched on

- `vercel.json` guard in `apps/techflow/src/` (it currently turns git deploys off for `main`): change or remove it in step 5, on purpose, in the same pull request that switches the production branch.
- The deploy and rollback scripts in `tools/deploy/` stop being the normal path. Keep them as the emergency path.
- Update [Environments](ENVIRONMENTS.md), [Deployment](DEPLOYMENT.md), [How we work](BRANCHING_AND_RELEASES.md), [`AGENTS.md`](../../AGENTS.md) and [`CLAUDE.md`](../../CLAUDE.md) in the same change, so no document still describes the old flow.

## Handing the system to a buyer

The software and the database go together, and the database holds real clinic and billing data. A handover needs:

- **A clean database baseline:** one schema-only snapshot plus a short setup guide, instead of 88 hand-applied migrations. Include the structure only, never the data, unless the sale includes it.
- **Tidy the known leftovers first:** the duplicate `admin_upsert_user` function; test rows (three test records still counted as shipped, one unvoided test billing line); clinic names stored with `&amp;`; the temporary developer test-login (`20260701000004_TEMP_test_login_bypass.sql` and `TEMP_TEST_EMAILS`); the unapplied migration 84 and the partly used ledger tables (decide: finish or remove).
- **Access and secrets:** every token and key rotated, ownership of the Supabase, Vercel, GitHub and Sentry accounts transferred, the staff roster reviewed. See [Secrets and access](SECRETS_AND_ACCESS.md).
- **The documents:** [Environments](ENVIRONMENTS.md), [Architecture](ARCHITECTURE.md), [App flow](APP_FLOW.md), [Testing](TESTING.md) and the staff guides are meant to stand alone. Remove or redact what should not travel: raw client-call transcripts in `docs/calls/`, names of client staff in commit messages and notes.
- **A data note:** the database contains clinic names, contacts and billing lines. Check the obligations (privacy law, the client's agreement) before any copy leaves the production project.
