# Backups: what is saved where

**The rule: nothing worth keeping exists only on one laptop.** If a laptop is lost, stolen or dies, the company must lose nothing but time.

## What is backed up and where

| Thing | Where the copy is | How it gets there |
|---|---|---|
| Source code (`apps/`), docs, tools, SQL migrations | **GitHub** (`WorkstationConsulting/softwave-techflow`) | Commit and push. `node tools/backup-check.js` tells you if anything is missing; `--push` pushes the current branch. |
| What is live on production | GitHub branch `prod-snapshot` + a `prod-YYYY-MM-DD` tag per deploy, and Vercel keeps every previous deployment | After every deploy, see [Deployment](DEPLOYMENT.md). |
| The database (customers, jobs, billing, audit log) | **Supabase**, not GitHub. Customer data must never go into git. | Supabase's own backups (Dashboard, Database, Backups). Check the retention for the plan the project is on, and consider a periodic export kept somewhere private. |
| Secrets (`tools/.env.local`) | Deliberately **not** in git. Keep them in the company password manager. | Whoever sets up a machine fills in `.env.local` from there. |
| Claude Code's working notes | On the laptop only. Nothing in them is required to run the system. | Anything that matters must be written into `docs/` or `CLAUDE.md`. |

## Starting from nothing (new laptop)

1. `git clone https://github.com/WorkstationConsulting/softwave-techflow.git`
2. `cd tools && npm install`, copy `.env.example` to `.env.local`, fill in the tokens from the password manager.
3. `node tests/run_suite.js` to confirm the machine can run the real-data tests.
4. Everything needed to patch and deploy production is in `tools/deploy` and described in [Deployment](DEPLOYMENT.md).

## The habit

- Work on a branch, **commit often, push at least at the end of every working session** and before and after every deploy.
- Run `node tools/backup-check.js` when you sit down and when you stop. It lists uncommitted work, commits GitHub does not have, branches that were never pushed, and stashes (stashes are never pushed; commit to a branch instead).
- Never rely on a file being git-ignored to keep it safe: ignored means **not backed up**. `scratchpad/`, `node_modules/`, `.env.local` and generated build files are ignored on purpose.
- For Claude Code sessions, a Stop hook runs `backup-check.js --hook` and asks the assistant to commit and push before it finishes whenever something is not on GitHub.

## How to check right now

```
node tools/backup-check.js
```

`BACKED UP` means everything git can see is on GitHub. Anything else lists exactly what is missing.
