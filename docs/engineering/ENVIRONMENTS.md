# Environments: what is live, what is staging, what is only source

Verified 2026-11-01. If you are reading this much later, re-check the facts marked **(verify)** before relying on them. The commands that check each fact are given, so nothing here has to be taken on trust.

The short version: **three things are easy to confuse.** The code in this repository, the file that is live for the staff, and the file on the staging link are three different things. They share **one database**.

| | Production (live) | Staging | Source (this repository) |
|---|---|---|---|
| What it is | The file the staff use all day | A preview for the client to try changes first | The readable code |
| Where | `https://techflow.workstationconsulting.com` | `https://softwave-techflow-staging.vercel.app` | `apps/techflow/src/index.html` on GitHub |
| Built how | **Patched live bytes**, never a fresh build ([Deployment](DEPLOYMENT.md)) | A normal build of the working branch | n/a |
| Matches which commit | **None exactly.** The mirror of the live bytes is the `prod-snapshot` branch | The branch it was last deployed from | `main` (once caught up, see below) |
| Database | Supabase project `vqgdqjiobsxktkdalsgb` | **The same project** | n/a |

## The most important warning

**Staging and production use the same Supabase database.** Anything done on the staging link (a check-in, a void, a created account) is a real write in the live data. Test only with obviously fake serials and clinics. A separate staging database has been planned but does not exist yet; see [Separate staging database](#separate-staging-database-not-done-yet).

## Production

| Fact | Value | How to check it |
|---|---|---|
| Address | `https://techflow.workstationconsulting.com` | |
| Vercel project | `softwave-techflow` (`prj_xPYu3hlemwuumQ2TBn1aXO5Z5r9V`), team `team_LqzcFNo18i6Yx56ytg42feYA` | Vercel dashboard |
| Live file fingerprint (SHA-256) | `a5b3ef942250beaf8ec9d488330fddaacfe51605cca094443d73738ae1b59306` **(verify)** | `curl -s https://techflow.workstationconsulting.com/ \| sha256sum` |
| Live deployment | `dpl_CV66jw59GJS1n8AfTuseKvHxMd6U`, deployed 2026-11-03 (previous `dpl_GqsTmHTQJxLWgiFewqWRpReCd4qc`) **(verify)** | Vercel API, or the deploy script's guard |
| Previous deployment (rollback target) | `dpl_Fn32R5cDTHyu48h1Rb7cHWik7Gmn` | `tools/deploy/rollback_prod_20261102a.js` |
| Exact copy of the live bytes | branch `prod-snapshot`, tag `prod-2026-11-02b` | `git show prod-snapshot:apps/techflow/src/index.html` (line endings are normalised by git, so compare ignoring `\r`) |

**To find out what is live right now, never trust this page. Fetch the live file and compare its SHA-256 with the latest `prod-snapshot` commit.** If they differ, someone deployed without recording it.

Production history is in [RELEASES.md](../RELEASES.md). Only Tobiloba says when something goes live, per push ([Deployment](DEPLOYMENT.md)).

## Hazard: a push by the Vercel team owner would deploy `main` to production

Checked read-only against the Vercel project on 2026-11-01:

- The project is linked to GitHub `WorkstationConsulting/softwave-techflow` with **production branch `main`**, root directory `apps/techflow/src`, and **custom domains auto-assigned** to production deployments.
- All 64 git-triggered deployments so far are **BLOCKED**, 3 of them production attempts from `main`. Vercel's reason: "the commit author doesn't have permission to create deployments for this project". The commits were authored by the developer's GitHub account, which is not on the Vercel team. The team is on the Hobby plan with a single member, the owner, whose linked GitHub login is `WorkstationConsulting`.
- So the block is **an accident of who wrote the commit**, not a safeguard. A commit authored by the owner's account would not be blocked. That includes pushing to `main`, merging a pull request on github.com, or editing a file on github.com.
- What it would do: build `main`'s `index.html` and assign the production domain to it. The site would not go down, but it would be a fresh, unpatched build, not the live bytes: it would carry every staging-only change in [RELEASES.md](../RELEASES.md) and lose the hand-fixed differences that production has always carried. Today's `main` is also 45 commits behind, so a push before it is updated would deploy an older version than live.
- Undo: re-point the production domain at the previous deployment (`node tools/deploy/rollback_prod_<id>.js`; nothing is deleted). It takes under a minute, but the shop would see the wrong version until then.
- **Do not "fix" the block by adding the developer as a Vercel team member** (it would also mean a paid plan) until the production branch is changed. That would let the developer's own pushes deploy too.

**Recommended fix (Vercel project, Settings, Git):** set **Production Branch** to `prod-snapshot`. That branch always holds the exact live bytes, so an accidental production deploy from git redeploys what is already live, and pushes to `main` only create preview deployments on their own address. Stronger alternative: **Disconnect** the Git repository entirely; every real deploy here goes through the API and does not need the link. (An "Ignored Build Step" of `exit 0` is a third option; not verified whether it also affects API deploys.) Status of this fix as of 2026-11-01: **the Production Branch change is NOT done.** Vercel's API refuses to change it (tried: "should NOT have additional property"), so it has to be set by hand in the dashboard by someone with access to the team. A second layer is in the repository: `apps/techflow/src/vercel.json` carries `"git": { "deploymentEnabled": { "main": false } }`, which tells Vercel not to build `main` at all (from Vercel's documented setting; its exact behaviour on this project has not been tested). **Update this paragraph when the dashboard change is made.** The longer plan, including how to reach a normal "push and it deploys" flow, is [FUTURE_DEPLOYMENT.md](FUTURE_DEPLOYMENT.md).

## Staging

- Address `https://softwave-techflow-staging.vercel.app` is a stable alias that is re-pointed at each new staging deployment.
- Last staging deployment: built from branch `fix/shock-count-percent-sign` at commit `960f9f2` (2026-10-29) **(verify)**.
- It contains everything on the working branch, including work that is **not** live. [RELEASES.md](../RELEASES.md) lists what is staging-only.
- Deploy: `node tools/deploy/deploy_staging.js`, then `node tools/deploy/point_staging_alias.js <host>`. The script warns when it is using the shared live database.
- Staging is behind Vercel SSO; the bypass key is in the Vercel project settings, never in the repository.

## The database (one project, shared)

Project `techflow-softwave`, ref `vqgdqjiobsxktkdalsgb`, region us-east-1, organisation WorkstationConsulting (Pro plan). Compute size was raised from Nano to Micro on 2026-10-29 because the disk IO budget ran low on working days (see [RELEASES.md](../RELEASES.md#infrastructure-changes)).

### Which migrations are applied

Migrations are applied **by hand** (no tracking table), so "applied" below was verified on 2026-11-01 by checking that the objects each migration creates exist in the live database. The database is the truth, not the files.

| Migration | Applied? | Evidence |
|---|---|---|
| 83 serial ledger and replacement obligations | **Yes** | ledger tables (`serial_events`, `replacement_obligations`, ...) exist |
| 84 ledger flow switches | **No** | `qc_requirements`, `shadow_differences()`, `resolve_clinic()` are absent |
| 85 waiting on carts | Yes, by feature | the feature has been live since 2026-10-19; not separately checked |
| 86 user tab access | **Yes** | `user_tab_access` exists |
| 87 clinic replaced stock | **Yes** | `clinic_replaced_stock` exists (empty); its screen is staging-only |
| 88 external viewers | **Yes** (2026-10-28) | `external_viewers` exists; its screen is live |
| 89 Return to Stock billing hold | **Yes** (applied by hand 2026-11-02, checked afterwards: column, trigger rule and ON CONFLICT all present; 0 units held) | adds `service_requests.billing_hold` and changes the migration-79 trigger so a held ticket is not billed until released. Tested on a separate empty copy (`tools/tests/db_test_rts_hold.js`); rollback file included. Needs Amanda's sign-off on billing timing before it is used for real |
| 90 clinic that got the replacement | **No** (written 2026-11-02) | one optional text column `clinic_replaced_stock.replaced_clinic`. The app works without it (saves the row without the clinic and says so). Tested on a separate empty copy |

Earlier numbers (1 to 82) were applied as they were written; they were not re-checked here.

Things that are true in the live database and easy to miss:

- **The ledger mirror is switched on.** `ledger_settings` has `mirror = 'on'`, so each action is also recorded in the serial ledger. Older notes in this repository say no switch had been flipped; that is out of date. The repository does not record who switched it on or when. The mirror adds writes for every action, so it is a candidate when judging database load.
- **`admin_upsert_user` exists twice** (two overloads). The older 10-parameter version should be dropped; it is an open item.
- The ledger screens themselves stay hidden in the app (`ledgerUiOn()` returns false).

How to check any of this yourself: [`tools/audit/audit_data.js`](../../tools/audit/audit_data.js) and the read-only queries in [Testing](TESTING.md).

## Who can sign in, and how

Two stages, described in [Architecture](ARCHITECTURE.md): the workstation signs in to Supabase, then the person picks their name and enters a personal password.

**View-only accounts for people outside the company (live since 2026-10-28, migration 88).** An admin adds them under Team, "View-only access": a name, an outside email address, a screen type and a password. No email link is sent. They sign in on the normal password box and go straight in as read-only.

- Read-only is enforced **in the database**: viewers have `SELECT` rules only, on a fixed list of tables. Billing, accounting and configuration tables are not included, and viewers cannot read the `users` table (it holds password hashes); they use the `viewer_users()` function instead.
- Staff sign-in is untouched. The viewer path only runs when the signed-in email is on the `external_viewers` list.
- Known gap: two older functions (`check_tech_pin`, `increment_refurb_count`) can still be called by any signed-in account, including a viewer. A staff-only guard has been proposed and **not yet applied**.
- Tests: `tools/tests/test_external_viewer.js` (page, server stubbed) and `tools/tests/db_test_external_viewer.js` (real database, fake data, cleans up).

## Separate staging database (not done yet)

The plan: a second Supabase project for staging, empty plus fake test data, so tests stop landing in live data. It costs about $10 a month on a paid plan. `tools/deploy/make_staging_db.js` is written to build it (create the project, apply every migration, write the keys to `tools/.env.local`). It stopped at the first step: the access token is not allowed to create projects (the account needs the organisation Owner or Administrator role). Nothing was created. Once a project exists, `deploy_staging.js` points the staging page at it when `STAGING_SUPABASE_URL` and `STAGING_SUPABASE_ANON_KEY` are set in `tools/.env.local`.

## Repository branches, and how they relate to the above

| Branch | Relation to production / staging |
|---|---|
| `main` | The source of truth once merged. **Merging does not deploy.** |
| `prod-snapshot` | Read-only mirror of the live bytes (production) |
| `fix/shock-count-percent-sign` | Was the working branch for most of October 2026 (a historical name; it now holds dozens of unrelated changes). Staging is built from it. Being retired in favour of `main` plus short-lived branches |
| `feature/ui-redesign-v2` | Staging-only visual redesign. Never goes to production wholesale |
| `archive/*` | Frozen history |

See [How we work](BRANCHING_AND_RELEASES.md).
