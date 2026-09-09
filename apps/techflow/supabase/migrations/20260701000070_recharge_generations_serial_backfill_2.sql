-- Client-requested (2026-09-10, real report): "the ones that are there
-- already should show the proper 00s ... old ones should show properly
-- everywhere do not remove anything." Follow-up to migration 69 --
-- confirmed that fix (going forward, in rcParseAppSn) did not close the
-- whole gap: the recharge sheet's Applicator Serial field is free text a
-- human can retype short, and a Leithan sign-off can restore an old
-- pre-fix saved draft snapshot, both bypassing rcParseAppSn entirely
-- (now fixed at the client level too, see rcNormalizeSerial). This
-- migration is the same mechanical backfill as 69, re-run to catch every
-- row still wrong right now -- 14 real rows, 10 from before the original
-- fix and 4 generated after it.
--
-- Same safety guarantee as migration 69, reconfirmed directly before
-- writing this: 0 rows have a null app_sn, 0 rows have an app_sn that
-- doesn't start with their own applicator_type -- every affected row's
-- own app_sn (never hand-edited, a separate write from applicator_serial)
-- already contains the correct full serial with the type prefix
-- stripped off, so this is purely mechanical, no guessing, no ambiguous
-- rows to skip. Only touches the applicator_serial column -- filename/
-- pdf_path/pdf_url are deliberately left untouched (they must stay
-- consistent with the actual PDF file already stored under that exact
-- name in Supabase Storage; renaming those would break the download
-- link, not fix anything), and no row is deleted, per direct request.

BEGIN;

UPDATE recharge_generations
SET applicator_serial = right(app_sn, length(app_sn) - length(applicator_type))
WHERE app_sn IS NOT NULL
  AND app_sn LIKE applicator_type || '%'
  AND applicator_serial <> right(app_sn, length(app_sn) - length(applicator_type));

COMMIT;
