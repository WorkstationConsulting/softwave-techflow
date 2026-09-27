# prod-live.html

This is a byte-for-byte snapshot of what production actually serves,
fetched from https://techflow.workstationconsulting.com/ right after the
2026-09-27 deploys. It is generated, not written — never edit it by hand.

## Why this exists

Production is not deployed by building `main` and pushing it to Vercel.
It's deployed by patching the live minified bytes directly, using scripts
that read `apps/techflow/src/index.html` (the real source, in `main`) and
apply a verified diff onto whatever is currently live. See
`docs/DEPLOY.md` for the full method.

Because of that, `main`'s source and live production can drift — right
now `main` still contains some UI-only work (sparklines/dashboard cards,
a modal animation rework, a chart layout change) that was meant for
staging and never went live. Building `main` today would NOT reproduce
this file. That gap is tracked and will be closed properly (see
`docs/DEPLOY.md`), not hand-patched in a rush.

This file exists so anyone -- another developer, or a future session --
can answer "what is ACTUALLY live right now" without needing prod access:
just read this file. It gets refreshed after every verified production
deploy.

## Branches

- `main` -- the real, readable source. This is where all functional work
  happens. It should match live production; see `docs/DEPLOY.md` for the
  current known gap and the plan to close it.
- `ui-redesign-2026-09` -- staging-only visual work. Never deployed to
  production directly; anything from here that's approved gets ported to
  `main` deliberately, not merged wholesale.
- `prod-snapshot` (this branch) -- a read-only mirror of what's actually
  live, refreshed after each deploy. Never branch work off this; it exists
  for reference only.
