# AGENTS.md: orientation for AI assistants (Cursor, Claude Code, Copilot, and similar)

This repository is **TechFlow**, the live internal operations system for SoftWave TRT (refurbishing shockwave-therapy applicators). About 15 people use it all day. **A broken change stops the shop.** Read this file, then the documents it points to, before answering questions or changing anything.

## Answering questions about the code

**Read the current working branch, not `main`** (on 11/30/2026 `main` was more than 270 commits behind; the working branch was `fix/export-trt-stock-shipping-na`). For how every screen and flow works, read [`docs/PLATFORM_FLOWS.md`](docs/PLATFORM_FLOWS.md) first.

1. **Start here, in this order:** [`README.md`](README.md) (what is where), [`docs/engineering/ARCHITECTURE.md`](docs/engineering/ARCHITECTURE.md) (the shape of the system), [`CLAUDE.md`](CLAUDE.md) (hard rules, known traps, business rules; each trap caused a real bug), [`docs/README.md`](docs/README.md) (the full document map).
2. **The whole front end is one file:** [`apps/techflow/src/index.html`](apps/techflow/src/index.html) (vanilla JavaScript, no framework, no build step, about 1.8 MB, CRLF line endings). Search it by function name. Screens are `render*` functions; database calls go through `sb.from(...)` / `sb.rpc(...)` and the `api()` wrapper.
3. **The database** is Supabase (Postgres). Its structure is in [`apps/techflow/supabase/migrations/`](apps/techflow/supabase/migrations/), applied by hand. The migration files are a record, not the truth: **the live database is the truth.**
4. **"What do the staff actually see?"** Read [`docs/engineering/ENVIRONMENTS.md`](docs/engineering/ENVIRONMENTS.md) and [`docs/RELEASES.md`](docs/RELEASES.md). They list what is live and what is built but staging-only. Do not assume the code on `main` is what is live.
5. **Business questions** ("what does Final QC mean", "when is a unit billed"): [`CLAUDE.md`](CLAUDE.md) section 8 and [`docs/TECHFLOW_HANDBOOK.md`](docs/TECHFLOW_HANDBOOK.md). If the docs and the code disagree, say so and trust the code. Several older documents are marked out of date in [`docs/README.md`](docs/README.md).
6. **Maps for finding things:** [`docs/engineering/APP_FLOW.md`](docs/engineering/APP_FLOW.md) (sign-in, data loading, the life of a unit from check-in to shipped, which function does what) and [`docs/engineering/CODE_MAP.md`](docs/engineering/CODE_MAP.md) (an index of the one big file: sections and screens with line numbers; regenerate with `node tools/docs/gen_code_map.js`). Where this is heading (push to GitHub deploys automatically, handing the system over): [`docs/engineering/FUTURE_DEPLOYMENT.md`](docs/engineering/FUTURE_DEPLOYMENT.md).
7. **Say what you have not verified.** You cannot see the live database, the live site or Vercel from here unless the user gives you those tools. Do not guess; name the file and function you read.

## Three things that are not what they look like

- **Production is not built from this repository.** The live file is patched from its own bytes. `main` is the readable source, not a copy of what is live. Merging to `main` does **not** deploy.
- **Staging and production share one database.** A test on the staging link is a real write in live data. Use obviously fake serials and clinics.
- **`prod-snapshot` is a read-only mirror of the live bytes.** Never branch from it.

## Hard rules for making changes

- **Never deploy to production, push to `main`, or run a database migration** unless the product owner (Tobiloba) says so for that specific action. Permission to build or test is not permission to ship.
- **Do not change data to make a number look right**, and do not void, merge or edit other people's records. Report the problem and let the client decide.
- **Nothing that changes the accounting or billing export** without sign-off from Isaac or Amanda.
- **Never hard-code a person's name as a permission check**; use the capability flags on `users`.
- **Never commit a secret or customer data.** Secrets go in `tools/.env.local` (git-ignored); see [`docs/engineering/SECRETS_AND_ACCESS.md`](docs/engineering/SECRETS_AND_ACCESS.md).
- **Keep CRLF line endings in `index.html`.** Do not run `sed -i` on it; use an editor or a script that preserves `\r\n`.
- **Tests assert rules on real data, not snapshots.** Write or update a test in [`tools/tests/`](tools/tests/) and run the click audit and lint before anything ships ([`docs/engineering/TESTING.md`](docs/engineering/TESTING.md)).
- **One change, one branch, one pull request** ([`CONTRIBUTING.md`](CONTRIBUTING.md), [`docs/engineering/BRANCHING_AND_RELEASES.md`](docs/engineering/BRANCHING_AND_RELEASES.md)). Push early; nothing may exist only on a laptop.

## If the person asking is the client (not a programmer)

The client lead (Isaac) uses an AI assistant here to ask questions instead of calling the developer. For those chats:

- **Questions only.** Do not change a file, run a command that writes, push, deploy, or touch the database. If a change is wanted, write down exactly what you would change and stop; the developer will pick it up.
- **Plain words.** Name the screen and the button, not the function. Say what staff see, then (if useful) where it is in the code.
- **Say what is live.** Before answering "does the app do X", check [`docs/RELEASES.md`](docs/RELEASES.md): some things are built but staging-only. If you cannot tell, say that.
- **Name units by applicator serial number and clinic**, never by internal `SW-####` ids.
- **Never repeat a key, token or password** you come across; say which file it was in.
- **Ask first** when a question is unclear or contradicts an earlier one.

## Who decides what

The client lead (Isaac) decides how the software behaves; the client's accounting owner (Amanda) signs off anything touching billing; the developer (Tobiloba) decides what ships. When a request is ambiguous or contradicts an earlier one, ask before building.
