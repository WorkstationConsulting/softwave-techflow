-- Rolls back 20260701000083. Drops ONLY the objects that migration created.
-- Nothing that existed before it is touched, so this is safe at any time.
-- NOTE: it deletes whatever has been recorded in the new tables since. If the ledger has been used
-- for real, export it first (COPY ... TO) because it cannot be rebuilt from the old tables.
DROP FUNCTION IF EXISTS public.serial_backfill_from_stock(uuid);
DROP FUNCTION IF EXISTS public.rep_backfill_report();
DROP FUNCTION IF EXISTS public.serial_correct(text, uuid, text, text, uuid);
DROP FUNCTION IF EXISTS public.rep_cancel(text, uuid, text, integer, uuid);
DROP FUNCTION IF EXISTS public.rep_dispatch(text, uuid, text, integer, text, uuid);
DROP FUNCTION IF EXISTS public.rep_record_qc(text, uuid, text, text, boolean, text, uuid);
DROP FUNCTION IF EXISTS public.rep_release(text, uuid, text, integer, uuid);
DROP FUNCTION IF EXISTS public.rep_assign(text, uuid, text, integer, boolean, text, uuid);
DROP FUNCTION IF EXISTS public.rep_return_original_to_stock(text, uuid, integer, boolean, text, text, uuid);
DROP FUNCTION IF EXISTS public.rep_receive_original(text, uuid, text, uuid, timestamptz);
DROP FUNCTION IF EXISTS public.rep_create_obligation(text, text, text, text, text, text, integer, text, text, uuid);
DROP FUNCTION IF EXISTS public.serial_move(text, text, text, text, integer, uuid, text, timestamptz);
DROP FUNCTION IF EXISTS public._append_event(text, text, uuid, text, text, text, text, text, text, uuid, text, text, text, text, timestamptz, uuid);
DROP FUNCTION IF EXISTS public._serial_lock(text);
DROP FUNCTION IF EXISTS public._receipt_save(text, text, text, jsonb, uuid);
DROP FUNCTION IF EXISTS public._receipt_replay(text, text, text);
DROP FUNCTION IF EXISTS public._rp_fail(text, text);
DROP FUNCTION IF EXISTS public._sn(text);
DROP VIEW IF EXISTS public.stock_episodes;
DROP VIEW IF EXISTS public.serial_current_state;
DROP TABLE IF EXISTS public.command_receipts;
DROP TABLE IF EXISTS public.replacement_assignments;
DROP TABLE IF EXISTS public.replacement_obligations;
DROP TRIGGER IF EXISTS trg_serial_events_immutable ON public.serial_events;
DROP TABLE IF EXISTS public.serial_events;
DROP FUNCTION IF EXISTS public.serial_events_immutable();
