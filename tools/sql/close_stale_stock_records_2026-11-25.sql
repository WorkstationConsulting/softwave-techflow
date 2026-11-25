-- Isaac 2026-11-25: units that already went out (named as a clinic's replacement, or shipped under their own serial with proof) still have an OPEN stock record.
-- The app already hides them (trtStockPileRows), so this only makes the stored data agree. It sets exited_at on open stock_records and nothing else:
-- no service request, no billing line, no history is touched. It is safe to run again any time (a second run closes only what is new).
-- LEFT = after the unit was last in stock (its newest stocked job, or when the open stock record opened), (a) a clinic's job names it as the replacement serial, or
-- (b) a job under its own serial, with NO replacement serial on it, shipped to a clinic WITH proof (tracking number or Scan to Ship confirmation). A job that has a replacement serial shipped the replacement: the unit that came in did not leave. Jobs booked under TRT Stock never count.

-- ===== STEP 1: the list (read-only). Look at it first. =====
with j as (
  select s.request_id, s.status, s.created_at, upper(trim(s.app_sn)) app_sn, upper(trim(s.replacement_sn)) rep_sn, s.clinic_name,
         (b.request_id is not null and (coalesce(b.tracking_number,'') <> '' or b.confirmed_shipped_at is not null)) proven,
         greatest(s.created_at, b.sent_out_at) proof_at
  from service_requests s left join billing_entries b on b.request_id = s.request_id and b.voided is not true
  where s.voided is not true and s.status not in ('merged')
), stocked as (
  select app_sn sn, max(created_at) stock_at from j where status = 'stocked' and app_sn <> '' group by app_sn
), departures as (
  select rep_sn sn, case when status = 'shipped' and proven then proof_at else created_at end left_at from j
   where status <> 'stocked' and clinic_name not ilike 'TRT Stock%' and coalesce(rep_sn,'') <> ''
  union all
  select app_sn, proof_at from j
   where status = 'shipped' and proven and clinic_name not ilike 'TRT Stock%' and coalesce(app_sn,'') <> '' and coalesce(rep_sn,'') = ''
), gone as (
  select sr.stock_record_id, sr.app_sn, sr.condition, sr.entered_at, st.stock_at, max(d.left_at) went_out
  from stock_records sr
  join departures d on d.sn = upper(trim(sr.app_sn))
  left join stocked st on st.sn = upper(trim(sr.app_sn))
  where sr.exited_at is null
  group by sr.stock_record_id, sr.app_sn, sr.condition, sr.entered_at, st.stock_at
  having max(d.left_at) > greatest(sr.entered_at, coalesce(st.stock_at, sr.entered_at))
)
select app_sn, condition, entered_at::date opened, stock_at::date last_stock_job, went_out::date went_out, stock_record_id from gone order by app_sn;

-- ===== STEP 2: close them (after you have looked at step 1) =====
with j as (
  select s.request_id, s.status, s.created_at, upper(trim(s.app_sn)) app_sn, upper(trim(s.replacement_sn)) rep_sn, s.clinic_name,
         (b.request_id is not null and (coalesce(b.tracking_number,'') <> '' or b.confirmed_shipped_at is not null)) proven,
         greatest(s.created_at, b.sent_out_at) proof_at
  from service_requests s left join billing_entries b on b.request_id = s.request_id and b.voided is not true
  where s.voided is not true and s.status not in ('merged')
), stocked as (
  select app_sn sn, max(created_at) stock_at from j where status = 'stocked' and app_sn <> '' group by app_sn
), departures as (
  select rep_sn sn, case when status = 'shipped' and proven then proof_at else created_at end left_at from j
   where status <> 'stocked' and clinic_name not ilike 'TRT Stock%' and coalesce(rep_sn,'') <> ''
  union all
  select app_sn, proof_at from j
   where status = 'shipped' and proven and clinic_name not ilike 'TRT Stock%' and coalesce(app_sn,'') <> '' and coalesce(rep_sn,'') = ''
), gone as (
  select sr.stock_record_id
  from stock_records sr
  join departures d on d.sn = upper(trim(sr.app_sn))
  left join stocked st on st.sn = upper(trim(sr.app_sn))
  where sr.exited_at is null
  group by sr.stock_record_id, sr.entered_at, st.stock_at
  having max(d.left_at) > greatest(sr.entered_at, coalesce(st.stock_at, sr.entered_at))
)
update stock_records set exited_at = now() where stock_record_id in (select stock_record_id from gone);
