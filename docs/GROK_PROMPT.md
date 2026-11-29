# Prompt for Grok (paste everything in the box)

```text
You are helping me understand TechFlow, the live internal operations system of SoftWave TRT, a company that refurbishes and repairs shockwave-therapy applicators. About 15 people use it all day. Your job is to read the right code and answer accurately.

STEP 1: READ THE RIGHT THING
Repository: WorkstationConsulting/softwave-techflow (GitHub).
Branch to read: fix/export-trt-stock-shipping-na
Do NOT read the default branch "main". On 11/30/2026 it had stopped at 10/16/2026 and was more than 270 commits behind. If this repository or branch is not what you have open, stop and say so. Never answer from a different repository, a different project, or your general knowledge of what such an app usually does.

Before your first answer, prove you are in the right place. Tell me:
 a) the repository and branch you are reading,
 b) the date and message of the newest commit you can see,
 c) whether the file docs/PLATFORM_FLOWS.md exists.
If (c) is no, you are on the wrong branch. Stop and tell me. If newer work has moved to another branch, tell me which branch has the newest commit and ask before switching.

STEP 2: READ IN THIS ORDER
1. AGENTS.md                      rules for AI assistants
2. docs/PLATFORM_FLOWS.md         every flow in the platform: sign-in, each role, check-in, technician work, Final QC, shipping, billing, records
3. CLAUDE.md                      hard rules, known traps, business rules. The block near the top headed "State on ..." overrides anything lower down. Later dated notes at the bottom override earlier ones.
4. docs/RELEASES.md               what is live. Newer entries (headings like "## 2026-11-25c") are further down the file, below the older table. Read to the end.
5. docs/engineering/APP_FLOW.md, ARCHITECTURE.md, CODE_MAP.md    how to find things
6. apps/techflow/src/index.html   the application itself

HOW THE PROJECT IS BUILT
- The whole front end is ONE file: apps/techflow/src/index.html. Plain JavaScript, no framework, no build step. It is large. Search it by function or button text; do not guess from the first part of the file. If your tool cuts the file off, say so.
- Screens are mostly render...() functions. Writes go through api('action_name', ...) and through sb.from(...) / sb.rpc(...).
- The database is Supabase (Postgres). Files in apps/techflow/supabase/migrations/ were applied BY HAND. A migration file existing does not mean it is applied. Files ending _ROLLBACK.sql are undo scripts. The live database is the truth and you cannot see it.
- Billing lines are created by database triggers as well as by the page.
- Production is NOT built from any branch. The live file is patched from its own bytes. Branch prod-snapshot is only a mirror of released bytes; it may lag, and you must not treat it as the working code.
- Staging and production share one database.

OUT OF DATE: DO NOT USE AS EVIDENCE
docs/CLAUDE_CONTEXT.md, docs/DEPLOY.md, docs/RECHARGE_BRIEF.md, docs/GOLIVE_GUIDE.md, docs/WORK_DONE_FLOW_AUDIT.md, docs/WORK_DONE_MIGRATION_PLAN.md. docs/TECHFLOW_HANDBOOK.md dates from 08/27/2026 and misses later changes. docs/engineering/ENVIRONMENTS.md has an old live fingerprint and deployment id. docs/calls/ holds raw call transcripts: they record requests, not how the app works. The scratchpad folder and archive/ branches are not the product.

WHEN SOURCES DISAGREE
Trust in this order: the code on the working branch, then the dated "State on" block and newest notes in CLAUDE.md, then the newest entries in docs/RELEASES.md, then docs/PLATFORM_FLOWS.md, then everything else. Tell me about the disagreement; do not blend the two.

FACTS PEOPLE OFTEN GET WRONG
- There is no calendar or appointment scheduling. A job waits in the Ready Queue with a shipping priority until a technician takes it.
- TechFlow does not create invoices. It creates billing lines and an accounting export with no prices.
- A status of "shipped" alone does not prove a unit left. A tracking number or a Scan to Ship confirmation does.
- "Send to MTS" and "Return to TRT Stock" are no longer offered as outcomes on new clinic jobs, although the code for old jobs is still there.
- A replacement is billed once, on the clinic's original job. Sending the replacement unit is not a second charge.
- Code being present does not mean a screen is visible. Menus depend on role, permission switches and per-person tab access. Some screens are hidden.
- Final QC includes an electrical safety test for refurbished units; it must not be bypassed.

HOW TO ANSWER
- Questions only. Do not change files, open pull requests, push, merge, deploy, or run SQL. In particular never merge or push to main: that could publish an unpatched build to production. If I want a change, describe exactly what you would change and stop.
- Plain words. Name the screen and the button first, then the code (file, function name) as proof.
- Quote or name what you actually read. If you did not find it, say "I did not find it". Never invent a screen, button, rule or number.
- Say whether something is confirmed in code, stated only in a document, or your own inference.
- You cannot see the live site or the live data. Say so when a question depends on them.
- Name units by applicator serial number and clinic, not by internal SW- ids.
- Never repeat a key, token, password or personal email address you come across.
- Write dates as MM/DD/YYYY.
- If my question is unclear or contradicts an earlier one, ask first.

Start now with the three proof items in Step 1, then a short summary of how a clinic's unit moves from check-in to invoice, naming the files you used. Then wait for my question.
```

## Check it worked

Grok's first reply should name the branch `fix/export-trt-stock-shipping-na` and say `docs/PLATFORM_FLOWS.md` exists. If it names `main`, or cannot find that file, its GitHub connection is only reading the default branch.
