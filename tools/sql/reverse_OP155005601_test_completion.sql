-- Reverse Isaac's test completion of OP155005601 (Restore Med, job SRV-260928-1116 / SW-2846), 2026-11-07 call.
-- Puts the unit back in the Ready Queue exactly as "Put back" would, closes the wrong "ready" stock record, and cancels the billing line that was never exported.
-- Every UPDATE is guarded by the state it expects, so running it twice changes nothing the second time. Run in the Supabase SQL editor.
begin;
update billing_entries set voided = true, voided_at = now()
 where billing_id = '315fbc5c-84a3-4dce-b474-651a3c8a004a' and request_id = 'SW-2846' and billing_status = 'READY' and not coalesce(voided, false);
update stock_records set exited_at = now(), notes = 'Test completion reversed (Isaac 2026-11-07 call)'
 where stock_record_id = '4be946c5-ca34-4a5f-bb00-0ef380aee701' and app_sn = 'OP155005601' and exited_at is null;
update service_requests set status = 'checked_in', clinic_name = 'Restore Med', swid = 1, outcome = null, unit_disposition = null,
       work_completed_at = null, technician = null, grabbed_at = null, pre_grab_status = null, tech_notes = null
 where request_id = 'SW-2846' and status = 'stocked' and clinic_name = 'TRT Stock';
insert into audit_log (category, action, detail, request_id, app_sn, entity_type)
select 'system', 'Test completion reversed', 'Isaac 2026-11-07 call: back to checked_in, billing line cancelled, stock record closed', 'SW-2846', 'OP155005601', 'service_request'
 where exists (select 1 from service_requests where request_id = 'SW-2846' and status = 'checked_in');
select s.status, s.clinic_name, s.swid, (select count(*) from billing_entries where request_id = 'SW-2846' and not coalesce(voided, false)) live_billing_lines,
       (select count(*) from stock_records where app_sn = 'OP155005601' and exited_at is null) open_stock_records
  from service_requests s where s.request_id = 'SW-2846';
commit;
-- Expected result: checked_in | Restore Med | 1 | 0 live billing lines | 0 open stock records
-- Note: applicators.status for OP155005601 is still 'trt_stock' (the app does not reset it on Put back either); it is not used for the Ready Queue.
