## What and why

<!-- One or two plain sentences: what changes for the people using TechFlow, and why. Link the call or message that asked for it. -->

## What is touched

- [ ] Front end (`apps/techflow/src/index.html`, CRLF kept)
- [ ] Database (new numbered migration **and** its `_ROLLBACK.sql`; the app still works before it is applied)
- [ ] Tools or docs only
- [ ] Billing, the accounting export or anyone else's records (needs sign-off, say from whom): 

## How it was checked

<!-- Name the real rows or the build you tested against, not just "works". -->

- [ ] A test that asserts the rule on real production rows (`tools/tests`), run against the **patched production file** if this will be shipped
- [ ] `node tools/audit/audit_clicks.js` shows nothing new
- [ ] No new `no-undef` from the lint pass
- [ ] Nothing here writes to the shared database from a test

## Safety

- [ ] No secrets, tokens or customer data in this diff
- [ ] Nothing here deploys by itself; production still needs an explicit go for this push
- [ ] Anything done by hand outside git (SQL run in Supabase, a setting changed) is written down here:

## Not done / still open

<!-- Say it plainly, including anything you could not verify. -->
