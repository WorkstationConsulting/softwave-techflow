# SoftWave TechFlow

The internal operations system for **SoftWave TRT**, a company that refurbishes and repairs shockwave-therapy applicators. A clinic sends a unit in; it is checked in, worked on by a technician, checked again before it goes out (Final QC), billed and shipped. About 15 people use it all day, so a broken release stops the shop.

Built and maintained by Workstation Consulting.

## What is in this repository

| Folder | What it is |
|---|---|
| [`apps/techflow/src/index.html`](apps/techflow/src/index.html) | **The whole front end.** One file of vanilla JavaScript, no framework, no build step. Line endings are CRLF and must stay that way. |
| [`apps/techflow/supabase/`](apps/techflow/supabase/) | The database: numbered SQL migrations (applied by hand) and the migration tests. |
| [`tools/`](tools/) | Developer and operations tooling that is **not shipped**: the real-data test suite, the whole-site audits, and the production patch pipeline. |
| [`docs/`](docs/) | Everything written down. Start at [`docs/README.md`](docs/README.md). |
| [`.github/`](.github/) | Pull request template. |
| [`CLAUDE.md`](CLAUDE.md) | The operating manual for AI-assisted work in this repo: hard rules, known traps, business rules. Worth reading by humans too. |

## Backend and hosting

- **Supabase** (Postgres, auth, storage, realtime). Project `vqgdqjiobsxktkdalsgb`. **Staging and production share this one database**, so a test write is a real write. Never test with a customer's unit.
- **Vercel** hosts the single file. Production is `https://techflow.workstationconsulting.com`.
- **Sentry** watches for errors in the browser.

## Live versus staging

Three things are easy to confuse: the **code in this repository**, the **file that is live** for the staff, and the **file on the staging link**. They are different, and staging and production share one database.

- **What is live right now, and what is built but not live:** [Releases](docs/RELEASES.md).
- **Addresses, the live file's fingerprint, which database migrations are applied, who can sign in:** [Environments](docs/engineering/ENVIRONMENTS.md).
- **Asking questions about the code (people or AI assistants such as Cursor):** start with [`AGENTS.md`](AGENTS.md).

## Get started

1. Clone the repository. To look at the app, open `apps/techflow/src/index.html` in a browser (or serve the folder with any static server). The Supabase address and public key are built into the page.
2. To run the tests and audits, set up [`tools/`](tools/README.md): `cd tools && npm install`, then copy `.env.example` to `.env.local` and fill in the access tokens.
3. Read [How we work](docs/engineering/BRANCHING_AND_RELEASES.md) before changing anything, and [Deployment](docs/engineering/DEPLOYMENT.md) before touching production.

## Two things that surprise people

- **Production is not built from this repository.** The live file is patched from its own bytes, because a fresh build of the source has always differed from what is live. Merging to `main` does **not** deploy anything. See [Deployment](docs/engineering/DEPLOYMENT.md).
- **Everything must be on GitHub.** Nothing may exist only on a laptop. See [Backups](docs/engineering/BACKUPS.md).

## Security

- Row-level security is on for every table; no hard deletes (voids and corrections only); the audit log is insert-only, enforced in the database.
- Secrets never go in git. See [Secrets and access](docs/engineering/SECRETS_AND_ACCESS.md).
- **Known open item:** a temporary developer test-login exception still exists (migration `20260701000004_TEMP_test_login_bypass.sql` and the matching `TEMP_TEST_EMAILS` block in the page). Decide whether to remove it; details in the secrets document.
