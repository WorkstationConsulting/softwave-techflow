-- Rollback for migration 88. Removes the viewer feature only; staff access is untouched.
-- Remove the view-only sign-ins first (they would otherwise stay in Supabase Auth with nothing behind them):
--   DELETE FROM auth.identities WHERE user_id IN (SELECT auth_user_id FROM public.external_viewers);
--   DELETE FROM auth.users WHERE id IN (SELECT auth_user_id FROM public.external_viewers);
--   DELETE FROM public.users WHERE user_id IN (SELECT user_id FROM public.external_viewers);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'announcements','applicators','audit_log','backlog_snapshots','cartridge_shipments','clinic_replaced_stock','complaints',
    'correction_records','customers','ledger_settings','location_kinds','mts_events','priority_alerts','qc_attempts','qc_cycles',
    'qc_events','recharge_applicator_counters','recharge_generations','recharge_sheet_steps','recharge_sheets','repair_forms',
    'repair_parts','replacement_assignments','replacement_obligations','serial_events','serial_service_versions','service_requests',
    'shipment_items','shipments','stock_episodes','stock_records','ticket_comments','tickets','user_tab_access','void_records','work_types'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS external_viewer_read ON public.%I', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS external_viewer_storage_read ON storage.objects;
DROP FUNCTION IF EXISTS public.admin_set_viewer_active(uuid, text, text, boolean);
DROP FUNCTION IF EXISTS public.admin_set_viewer_password(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.admin_create_viewer(uuid, text, text, text, text, text);
DROP FUNCTION IF EXISTS public._viewer_admin_check(uuid, text);
DROP FUNCTION IF EXISTS public.viewer_users();
DROP FUNCTION IF EXISTS public.is_external_viewer();
DROP TABLE IF EXISTS public.external_viewers;
