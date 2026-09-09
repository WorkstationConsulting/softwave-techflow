-- Client-reported (2026-09-09, real staging test): "the 0s are not
-- showing" on Leithan's Recharge History list. Confirmed real, not a
-- display bug -- recharge_generations.applicator_serial itself was
-- stored truncated (rcParseAppSn's old digits.slice(-4) bug, fixed
-- earlier this session in the client code, but that fix only applies
-- going forward; every row generated before the fix kept its truncated
-- value: e.g. app_sn 'OP155S003340' / applicator_type 'OP155S' but
-- applicator_serial '3340' instead of the real '003340').
--
-- Purely mechanical, not a guess: every affected row's OWN app_sn
-- column (never truncated -- a separate write, unaffected by the SN-
-- parsing bug) already has the correct full serial embedded in it --
-- app_sn with applicator_type stripped off the front IS the correct
-- applicator_serial. Confirmed before writing this: 0 rows have a null
-- app_sn, and 0 rows have an app_sn that doesn't start with their own
-- applicator_type, so this covers every truncated row with no
-- ambiguous cases to skip.

BEGIN;

UPDATE recharge_generations
SET applicator_serial = right(app_sn, length(app_sn) - length(applicator_type))
WHERE app_sn IS NOT NULL
  AND app_sn LIKE applicator_type || '%'
  AND applicator_serial <> right(app_sn, length(app_sn) - length(applicator_type));

COMMIT;
