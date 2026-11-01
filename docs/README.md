# Documentation map

## Engineering (start here if you are a developer)

| Document | What it answers |
|---|---|
| [Environments: live, staging, source](engineering/ENVIRONMENTS.md) | **What is live, what is staging, which migrations are applied, who can sign in.** Start here to tell live from staging |
| [App flow](engineering/APP_FLOW.md) | How the app works: sign-in, data loading, and the life of a unit from check-in to shipped |
| [Code map](engineering/CODE_MAP.md) | Index of the one big `index.html`: sections and screens (generated) |
| [Future deployment](engineering/FUTURE_DEPLOYMENT.md) | The plan for "push to GitHub and it goes live", and for handing the system over |
| [Releases](RELEASES.md) | Every production release with its tag, and the list of built-but-not-live changes |
| [`../AGENTS.md`](../AGENTS.md) | Orientation for AI assistants (Cursor, Claude Code) and for a new developer asking questions |
| [How we work: branches and releases](engineering/BRANCHING_AND_RELEASES.md) | Which branches exist, how a change gets from an idea to `main`, what merging does and does not do |
| [Deployment](engineering/DEPLOYMENT.md) | How production is patched, the guards, the rollback. **Read before touching production.** |
| [Testing](engineering/TESTING.md) | The real-data test suite and the whole-site audits |
| [Architecture in one page](engineering/ARCHITECTURE.md) | Shape of the system and where things live |
| [Secrets and access](engineering/SECRETS_AND_ACCESS.md) | What is secret, where it lives, what to do if it leaks |
| [Backups](engineering/BACKUPS.md) | What is saved where, and how to start from a new laptop |
| [`../CLAUDE.md`](../CLAUDE.md) | Hard rules, known traps (each one caused a real bug) and business rules |
| [`../tools/README.md`](../tools/README.md) | The tooling folder |
| [`../apps/techflow/supabase/migrations/README.md`](../apps/techflow/supabase/migrations/README.md) | The database migrations |

## Product and staff guides

| Document | For |
|---|---|
| [TECHFLOW_HANDBOOK.md](TECHFLOW_HANDBOOK.md) | The newest full handbook of what each screen does |
| [QUICK_OPERATIONS_MANUAL.md](QUICK_OPERATIONS_MANUAL.md), [STAFF_FAQ.md](STAFF_FAQ.md) | Staff, day to day |
| [TECHNICIAN_WORK_DONE_GUIDE.md](TECHNICIAN_WORK_DONE_GUIDE.md), [TECHNICIAN_WORK_DONE_QUICK_REFERENCE.md](TECHNICIAN_WORK_DONE_QUICK_REFERENCE.md) | Technicians filling in Work Done |
| [LIVE_ROOM_KPI_FORMULAS.md](LIVE_ROOM_KPI_FORMULAS.md) | How each Live Room number is computed |
| [BILLING_SHEET_SYNC_GUIDE.md](BILLING_SHEET_SYNC_GUIDE.md), [PDF_GENERATION_GUIDE.md](PDF_GENERATION_GUIDE.md) | Billing sheet sync; the recharge-sheet PDF fill |

## Records of decisions and calls

| Folder | Contains |
|---|---|
| [`calls/`](calls/) | Raw transcripts of client calls that drove a change |
| [`ledger/`](ledger/) | The serial-ledger work (migrations 83 and 84): guide, test status, hand-run SQL |
| [`design/`](design/) | Design notes |

## Out of date: read the code instead

| Document | Why |
|---|---|
| [DEPLOY.md](DEPLOY.md) | Superseded by [engineering/DEPLOYMENT.md](engineering/DEPLOYMENT.md) |
| [CLAUDE_CONTEXT.md](CLAUDE_CONTEXT.md) | June 2026; do not trust |
| [RECHARGE_BRIEF.md](RECHARGE_BRIEF.md) | Describes a Recharge Sheet design that does not match the app |
| [GOLIVE_GUIDE.md](GOLIVE_GUIDE.md), [WORK_DONE_FLOW_AUDIT.md](WORK_DONE_FLOW_AUDIT.md), [WORK_DONE_MIGRATION_PLAN.md](WORK_DONE_MIGRATION_PLAN.md) | Historical planning documents |
