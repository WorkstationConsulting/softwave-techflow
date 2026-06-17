# SoftWave TechFlow

Internal operations pilot for SoftWave TRT applicator refurbishment.

**Built by:** Workstation Consulting®
**Status:** Active development
**Stack:** HTML/JS (current) → Vite + React + TypeScript (planned), Supabase, Netlify

## Setup

1. Clone repo
2. Copy `.env.example` to `.env.local` and fill in values (once Supabase is connected)
3. Open `apps/techflow/src/index.html` in a browser to run locally

## Architecture

See `docs/CLAUDE_CONTEXT.md` for full system architecture and AI working rules.
See `docs/GOLIVE_GUIDE.md` for Supabase schema and deployment.
See `docs/PDF_GENERATION_GUIDE.md` for the DHR PDF fill algorithm.

## Security

- All secrets in `.env.local` (never committed) — see SECRETS_REFERENCE outside this repo
- Supabase RLS required on all tables
- No hard deletes — voids and corrections only
- Audit log on all critical actions

## Branches

- `main` — stable, demo-ready
- `dev` — active development
- `feature/*` — scoped features