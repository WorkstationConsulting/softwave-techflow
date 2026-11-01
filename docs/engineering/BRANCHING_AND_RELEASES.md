# How we work: branches, pull requests and releases

Last reviewed 2026-10-16. The model is **GitHub flow**: one long-lived branch (`main`), short-lived branches for every change, a pull request for each, and delete the branch when it is merged. It is the model current guidance recommends for small teams building a web app ([GitHub's own description](https://docs.github.com/en/get-started/using-github/github-flow); 2026 comparisons agree it fits teams of roughly 2 to 15, and that GitFlow is overkill unless you ship versioned software). We deliberately do not use GitFlow, long-lived `develop` branches, or one branch per client call.

## The branches

| Branch | Purpose | Rules |
|---|---|---|
| `main` | The readable source of truth. Everything merged here has passed the tests. The next production patch is built from it. | Protected. Changes arrive only by pull request. Never force-pushed, never deleted. |
| `prod-snapshot` | A **read-only mirror of the exact bytes that are live**, one commit per production deploy. Answers "what are users seeing right now?" without production access. | Never branch work from it. Updated only after a verified deploy. |
| `feature/<topic>` | New behaviour. | Short-lived. Branch from `main`, pull request back, delete after merging. |
| `fix/<topic>` | A bug fix. | Same. |
| `chore/<topic>`, `docs/<topic>` | Tooling, repository housekeeping, documentation. | Same. |
| `feature/ui-redesign-v2` | The one long-lived exception: staging-only visual redesign. Never goes to production wholesale; approved pieces are ported into `main` one at a time. | Rebase or merge `main` into it regularly so it does not drift. |
| `archive/<name>` | Frozen history that is kept but no longer worked on. | Read-only. |

Tags: every production deploy is tagged `prod-YYYY-MM-DD` (add `-b`, `-c` for a second deploy the same day) on the matching `prod-snapshot` commit.

## Naming

Lower case, hyphens, the topic in plain words: `fix/final-qc-replacement-lock`, `feature/tab-access`, `chore/repo-organization`. No dates, no person names, no ticket numbers unless there is an issue to link.

## Day to day

1. `git switch main && git pull`, then `git switch -c fix/short-topic`.
2. Make **one** change per branch. Unrelated work gets its own branch, so a delayed change does not hold up the others.
3. Commit with a message that says what changed and why, in plain words. One complete, revertible change per commit.
4. **Push early and often** (`node tools/backup-check.js --push`). A branch that exists only on your laptop is not backed up. See [Backups](BACKUPS.md).
5. Open a pull request using the template. Say what you tested and against what (real rows, the patched file, the click audit).
6. After review, **squash-merge** into `main` and delete the branch.

## What "merged to main" does and does not mean

Merging to `main` makes the source current. **It is not meant to deploy.** Production is patched live bytes and goes out only when Tobiloba says to, for that specific push (see [Deployment](DEPLOYMENT.md)). Vercel's git link is **live**: production branch `main`, custom domain auto-assigned. Every git-triggered build so far has been BLOCKED with "the commit author doesn't have permission to create deployments" (64 of 64, checked 2026-11-01), because the commits are authored by a GitHub account that is not a member of the Vercel team (the team is Hobby, one member, the owner). **That block is an accident, not a safeguard: a commit authored by the owner's GitHub account (including merging a pull request on github.com, or editing a file there) would build `main` and replace the live site.** See [Environments](ENVIRONMENTS.md#hazard-a-push-by-the-vercel-team-owner-would-deploy-main-to-production). Do not rely on the block, and never change the Vercel Git settings without reading the deployment guide.

## Protecting `main` (one-time GitHub settings)

Use **rulesets** (the current replacement for classic branch protection; they also cover tags). Suggested, staged rollout:

- Target the default branch. Require a pull request before merging. Block force pushes. Restrict deletion.
- Require status checks once CI exists (`.github/workflows` is not set up yet).
- Turn on **secret scanning and push protection** (Settings, Code security). Add the ruleset option "require secret scanning alerts to be resolved" if the plan offers it.
- Add a second ruleset for tags matching `prod-*`: no deletion, no updates.

## Releases in practice

1. Work lands on `main` through pull requests.
2. A production patch is built from `main` with the tools in [`tools/deploy`](../../tools/deploy/), verified, and deployed with a guard and a rollback ready.
3. The live bytes are committed to `prod-snapshot`, tagged `prod-YYYY-MM-DD`, and pushed.
4. Anything else that was done by hand (SQL run in the Supabase editor, a setting changed in Vercel) is written into the pull request or the relevant doc, so the repository is the record.

## History note (2026-10)

Until October 2026 there were many branches per topic and `main` on GitHub was weeks behind the real work, which lived on `ui-redesign-2026-10`. That branch contained all of `main`, `staging/client-history-master-sheet`, `supabase-integration` and `dev`, so the older branches were consolidated into `main` and the originals kept as `archive/*`.
