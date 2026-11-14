# TechFlow security notes

Last reviewed: 2026-11-14 (full audit of the live page, the database and the hosting setup). Nothing here replaces a penetration test.

## How the system is protected

* **Who can read or write data.** Every table has row-level security. The rule that opens a table to staff is `is_softwavetrt_user()` (a signed-in company address). A signed-out visitor reads nothing; the public key in the page is meant to be public.
* **Two-stage sign-in.** The workstation signs in (email link, Microsoft or password); each person then picks their name and gives a personal password, checked on the server by `check_tech_pin`.
* **Outside viewers** (view-only accounts, migration 88) have read-only policies and no write policy anywhere.
* **The audit log** cannot be edited or deleted (database rules `audit_no_update` / `audit_no_delete`). Do not remove them. A wrong or unwanted entry stays; screens word the two known 2026-11-11 notes neutrally.
* **Libraries** loaded from outside are pinned to an exact version and checked against a fingerprint (SRI). The Supabase library has a second host with the same file.
* **Page.** The developer comments are removed from the markup before every deploy (`tools/deploy/scrub.js`, parse-checked). Security headers come from `apps/techflow/src/vercel.json` and ship with every production deploy.
* **Text typed into records** never runs as code on the screens (`tools/tests/test_xss_payloads.js`).

## The 2026-11-14 audit: what was found and what was done

| # | Finding | Fix | State |
|---|---|---|---|
| 1 | `admin_upsert_user` could be called by a signed-out caller or an outside viewer; neither copy checked a password | Migration 94 part A: staff-only guard, signed-out role loses the right, old copy dropped | **Applied 2026-11-14, verified live (30 checks, 146 sessions unchanged)** |
| 2 | Staff logins could read every colleague's password hash | Migration 94 part C: column-level rights, hash not readable | **Applied 2026-11-14** |
| 3 | No limit on wrong password tries (`check_tech_pin`) | Migration 94 part B: 10 wrong tries in 10 minutes pauses that person | **Applied 2026-11-14** |
| 4 | Plain-text billing-sync secret and sheet link (feature removed) | Migration 94 part D: blanked | **Applied 2026-11-14** |
| 5 | Stock view ran with the owner's rights; useless TRUNCATE/TRIGGER/REFERENCES and signed-out write rights | Migration 94 parts E, F | **Applied 2026-11-14** |
| 6 | 52 functions with no fixed search path | Migration 95 | **Applied 2026-11-14** |
| 7 | One personal address is allowed to read all data (database function and sign-in page list) | Migration 96 (optional) + remove `TEMP_TEST_EMAILS` from the page | **Waiting for a company address for the developer** |
| 8 | Developer comments, an AI-tool mention and a personal email in the page source; email printed to the console | Page hardening patch 2026-11-14b | Built, verified; deploy on go |
| 9 | Libraries unpinned / no fingerprints; one host failing broke the app ("supabase is not defined") | Page hardening patch | **Applied 2026-11-14** |
| 10 | Security headers missing on production (only the page was uploaded, not `vercel.json`) | `vercel.json` now ships with the production deploy | **Applied 2026-11-14** |
| 11 | Screens drawn after sign-out threw errors (error tracker) | Guards in four screens | in the page hardening patch |
| 12 | Weak password rules (6 characters, no leak check) | Auth setting: minimum 8, leaked-password check on | **Applied 2026-11-14** |
| 13 | Test runs reported to the real error tracker | Test browsers drop Sentry intake requests; 10 test issues set to ignored | Applied |

## Still open (decisions or cost)

* **Public sign-up is on** (`disable_signup=false`). Closing it blocks brand-new staff from signing in until an admin invites them. Decide with the client, then change it in the Supabase Auth settings.
* **Database SSL enforcement** is off. Turn it on in Supabase > Database > Settings (it was refused to the tooling). It does not affect the app.
* **Point-in-time recovery** is off: daily backups only (up to 24 hours of data could be lost). It is a paid add-on.
* **The audit trail's `actor` is chosen by the browser** (people share a workstation login). Fixing this needs a sign-in per person.
* **Anyone with staff access and an admin's user id** can still use the user-management functions, because the password they pass cannot be verified on the server (the app accepts either the account password or the personal password). Narrow it by moving the check server-side if a single credential is ever adopted.
* **CAPTCHA** on sign-in and **two-factor authentication** are available but not enabled.
* **Content-Security-Policy** is in report-only form for the full policy (the page needs inline scripts); the blocking part covers framing, base URL, objects and forms.
* **Old access token in git history.** A previous Supabase token was committed in the past (commit message `9155446` says so). Confirm it is revoked in Supabase > Account > Access Tokens. Keep the repository private.

## Running the proofs

* `node tools/tests/db_test_security_hardening.js` applies migrations 94 and 95 inside a transaction as a signed-in staff login, an outsider and a signed-out caller, checks 30 things, and **rolls back**. Nothing is changed. After the migrations are run, use `--after`.
* `node tools/tests/test_xss_payloads.js`, `test_cdn_integrity.js`, `test_resilience.js` check the page.
* After every production patch: `node tools/deploy/scrub.js <file>` shows the page has no developer comments and is the same page apart from comments.

## Rules for future work

* Never put a person's name, an AI tool's name or an internal note in anything a user or the client can see (screens, notes, audit text, page source).
* Never commit a token. Secrets live in `tools/.env.local` (git-ignored). Rotate any secret that has been pasted into a chat.
* Run the page hardening scripts before a deploy: comments are removed by `scrub.js`; production patches must keep `vercel.json` in the file list.
