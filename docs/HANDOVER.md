# Start here: handover for a new person or a new AI session

Last updated: 12/28/2026.

This page is for anyone who picks TechFlow up cold: a new developer, a new laptop, or an AI assistant (Claude Code or another) connected to this repository. Read it first, then the files it points to, in that order. If something here disagrees with an older document, this page and the header block of `CLAUDE.md` win.

## What TechFlow is, in four lines

- It is the internal operations system of SoftWave TRT, which repairs and refurbishes shockwave-therapy applicators. About 15 people use it all day, and there is no maintenance window.
- The whole website is one file, `apps/techflow/src/index.html` (vanilla JavaScript, no framework, CRLF line endings).
- Supabase holds the database, sign-in and file storage. Vercel serves the website.
- Production is **patched live bytes, never a fresh build of any branch** (see `docs/engineering/DEPLOYMENT.md`).

## Read in this order

1. **`CLAUDE.md`:** the rules. Its header block is the current state, and section 2 lists the hard rules. The most important: never deploy without Tobiloba's go for that specific push, never push to `main`, never change other people's records to make a number look better, and nothing that changes the billing export without Isaac or Amanda.
2. **`docs/RELEASES.md`:** every production release, and the list of what is built but **staging only**.
3. **`docs/engineering/ENVIRONMENTS.md`:** production vs staging (they share one database), migrations, sign-in.
4. **`docs/engineering/DEPLOYMENT.md`:** how a production patch is made, proven, gated, deployed and rolled back.
5. **`docs/engineering/TESTING.md`:** the real-data tests and the release gate (`node tools/release_gate.js`).
6. **`docs/engineering/BACKUPS.md`:** what is saved where, and how to start from a new laptop.
7. `docs/engineering/CODE_MAP.md`, `ARCHITECTURE.md`, `APP_FLOW.md`: where things are in the code.

## Where the truth lives

| What | Where |
|---|---|
| Newest working code and docs | GitHub, branch **`fix/rts-origin-from-notes`** (12/28/2026). Each new piece of work branches from the newest working branch, not from `main`. |
| `main` | **Out of date** (about 400 commits behind, and its `CLAUDE.md` is from 10/16/2026). Do not trust it and do not push to it. The live Vercel project is linked to `main` (see CLAUDE.md rule 3). |
| The exact file that is live | Branch `prod-snapshot` and the tags `prod-YYYY-MM-DD`. Also the live site: `https://techflow.workstationconsulting.com`. |
| Current production release | 2026-12-26a, file fingerprint `819278991e0c`. Rollback script: `tools/deploy/rollback_prod_20261226a.js`. |
| Database | Supabase project `vqgdqjiobsxktkdalsgb` ("techflow-softwave"). There is another project in the same account ("frontglow-payments-staging"); it is NOT TechFlow, so do not run SQL there. |
| Migrations | `apps/techflow/supabase/migrations/`. They are **applied by hand**, and there is no table saying which ran. Check in the database before assuming. Known on 12/28/2026: 83, 94, 100, 101, 102 and 103 are applied; 84, 96 and 97 are NOT (96 is not wanted: the developer address stays). |
| Errors from the live site | Sentry (configured at the top of the page; error-only). |

## Starting on a new laptop

Follow `docs/engineering/BACKUPS.md`, "Starting from nothing". In short:

1. Clone the repository and check out the newest working branch (above), not `main`.
2. Run `cd tools && npm install`.
3. Create `tools/.env.local` from `tools/.env.example`. The values are not in git. You need these from their owners:
   - a Supabase personal access token for an account in the TechFlow organisation;
   - a Vercel token re-authenticated for the `workstation-consulting` team (company single sign-on is enforced, and a plain personal token is refused);
   - the staging protection-bypass key (Vercel project settings, "Isaac staging preview access");
   - a read-only Sentry token.
4. Run `node tools/tests/run_suite.js` to prove the machine can run the real-data tests.
5. Run `node tools/backup-check.js` when you start and when you stop.

The Stop hook that enforces backups is in `.claude/settings.json` (in git, so it comes with the clone).

## What is deliberately NOT in GitHub

| Thing | Why | Where it is instead |
|---|---|---|
| Customer and job data | It must never be in git, and this repository is public. | Supabase, plus its daily backups. |
| Tokens and keys (`tools/.env.local`) | Secrets. | The company password manager. Whoever sets up a machine fills them in. |
| Client files (exports, lists, cross-checks, call notes with client details) | Client data in a public repository. | Private company storage, not this repository. |
| AI assistant session notes | Personal working notes. | The parts that matter are written into this file, `CLAUDE.md` and `docs/RELEASES.md`. |

## People and who decides

- **Tobiloba:** the developer, and the only person who can say "deploy". He relays the client and runs the SQL.
- **Isaac:** the client lead. He decides how the shop works.
- **Amanda:** billing and accounting. Anything that changes the billing export needs her or Isaac.
- **Staff roles** come from the `users` table and its capability flags (`can_final_qc`, `can_stage_ship`, `can_triage_ready_queue`, `view_only`, role). Never test a person's name in code.

## Open items on 12/28/2026

These are waiting on someone. Details, with serial numbers, go to the people involved and not into this public file.

**Waiting on Isaac or Amanda (billing and data)**
- Returns sorted from the check-in list before 12/26 that a technician then worked on still export without the clinic. Isaac has the list of 7 and is asked which clinic each belongs to.
- Older returns found on 12/16 that were never billed as returns: some can be billed, and some need Amanda to say whether the replacement already covered them (to avoid a double charge). Isaac has the lists.
- Recharge sheet column in Client History: Isaac's message could mean links are missing or showing wrongly. Waiting for his answer.
- Data issues found by `tools/audit/audit_rules.js` and `audit_data.js` (billing lines under the wrong clinic, serials open twice, units shipped with no tracking, recharge sheets waiting on electrical safety, and others). Hand the lists over; do not fix other people's records ourselves.
- The accounting client-ID matching: TechFlow stores no client IDs and no addresses. A cross-check of TechFlow's clinic names against Isaac's list was produced on 12/28/2026 and kept outside git.
- Held back from production on purpose: the voided-billing-line export fix (commit `a449cce`, needs Isaac or Amanda) and the Client History part filter.

**Built but not live (see the staging-only list in `docs/RELEASES.md`)**
- Duties instead of names (migration 97 and its page change). The live page still checks three people's names for the check-in desk, the export reminder and the recharge generator.
- The KPI pill and calendar filters, and other UI work that must not ride along with a functional release (CLAUDE.md rule 8).
- Migration 84 flow switches (billing source, service gate, proof of identity). It needs a decision before any switch is flipped.

**Infrastructure**
- `main` should be brought up to date through a pull request, and Vercel's production branch changed, before anyone with the Vercel team owner's GitHub account merges anything (CLAUDE.md rule 3).
- A separate staging database exists but is not connected. Staging still writes to the live database.
- Password-reset emails need the email (SMTP) setup.
- A security review was done on 12/28/2026 and its findings were handed over privately. The fixes are being made one at a time, each with its own migration, test and go-ahead.

## How to work here (for an AI assistant)

- Read `CLAUDE.md` before touching anything. Follow its rules exactly. They were all learned from real incidents.
- Explain in plain words, say what is and is not live, and say what you have not verified.
- Test new logic against real production rows (read-only) before it ships, and write the test so it checks a rule, not a fixed number.
- SQL for Tobiloba goes in the chat, in a code block, with its rollback (rule 14).
- Commit and push on a feature branch before you finish (`node tools/backup-check.js --push`), and say whether the work is backed up.
