# SoftWave TechFlow

Internal operations system for SoftWave TRT applicator refurbishment.

**Built by:** Workstation Consulting®
**Stack:** Single-file HTML/JS (no build step) + Supabase (Postgres, Auth, RLS)

## Setup

1. Clone repo
2. Open `apps/techflow/src/index.html` in a browser, or serve it with any static file server — no build step, no env files. Supabase connection details are hardcoded as constants near the top of the file (`SUPABASE_URL` / `SUPABASE_ANON_KEY` — the anon key is meant to be public; RLS is the real access boundary, not key secrecy).
3. To point at a different Supabase project, update those two constants and replay the migrations in `apps/techflow/supabase/migrations/` (see that folder's README for exact steps and what still needs manual setup — Auth providers, Azure SSO, etc.)

## Architecture

- `docs/CLAUDE_CONTEXT.md` — full system architecture, business rules, and AI working rules
- `docs/GOLIVE_GUIDE.md` — original Supabase schema draft (superseded in places — see migration file comments for what changed once real workflows were tested against it)
- `docs/PDF_GENERATION_GUIDE.md` — the DHR PDF fill algorithm
- `apps/techflow/supabase/migrations/` — tracked, replayable schema (disaster recovery / new environment setup)

## Security

- Supabase RLS enabled on every table
- No hard deletes — voids and corrections only, audit log is insert-only (enforced at the database level, not just application logic)
- Audit log on all critical actions
- ⚠️ A temporary test-login bypass is currently active (`apps/techflow/supabase/migrations/20260701000004_TEMP_test_login_bypass.sql` + matching `TEMP_TEST_EMAILS` block in `index.html`) — remove both before treating this as a real production launch

## Branches

- `main` — current working branch, deploys to production via Vercel
- `dev` — earlier pre-Supabase snapshot, superseded
- `feature/*` — scoped features, merge into `main` when ready
