# Contributing

Short version: **one change, one branch, one pull request, pushed early.** Full detail in [How we work](docs/engineering/BRANCHING_AND_RELEASES.md).

1. Branch from an up-to-date `main`: `feature/...`, `fix/...`, `chore/...` or `docs/...`.
2. Keep each branch to one change. Unrelated work gets its own branch.
3. Read [`CLAUDE.md`](CLAUDE.md) first: the hard rules and the known traps are there, and each one has already caused a real bug.
4. **Check against real data**, not only by reading the code. Write or update a test in [`tools/tests`](tools/tests) that asserts the rule on real rows; test the patched production file before it ships ([Testing](docs/engineering/TESTING.md)).
5. `apps/techflow/src/index.html` has CRLF line endings. Edit it with tools that keep them (never `sed -i`).
6. Push early (`node tools/backup-check.js --push`) and open a pull request using the template.
7. Never commit a secret. Never commit customer data. Never change the accounting or billing export without sign-off from the people who own it.
8. Merging to `main` does not deploy. Production goes out only when the product owner says so for that push ([Deployment](docs/engineering/DEPLOYMENT.md)).
