// RULE (Isaac 2026-10-06): a replacement serial that is put on a clinic's job must end up as a record Leithan can pass and ship (Pending Final QC, or already shipped with
// tracking). Read-only, real production rows. The seven that were missed before the fix are listed for Isaac; the test FAILS if a return to stock COMPLETED AFTER the fix has none.
const fs = require('fs'); const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const CUTOFF = process.env.FIX_LIVE_AT || '2026-10-07 00:00:00+00';   // set to the minute the fix goes live
(async () => {
  const rows = await q(`
    select c.request_id, c.app_sn, c.clinic_name, c.replacement_sn, c.status, c.work_done, c.work_completed_at,
      (select max(a.created_at) from audit_log a where a.request_id = c.request_id and a.action = 'Sent to MTS Germany') as last_sent_to_mts,
      exists (select 1 from service_requests r where not r.voided
              and upper(trim(r.replacement_sn)) = upper(trim(c.replacement_sn))
              and r.checked_in_at >= c.checked_in_at - interval '1 minute'
              and (r.status = 'pending_final_qc'
                   or exists (select 1 from qc_events q where q.request_id = r.request_id and q.is_final_pass)
                   or (r.status = 'shipped' and exists (select 1 from billing_entries b where b.request_id = r.request_id and (coalesce(b.tracking_number,'') <> '' or b.confirmed_shipped_at is not null))))) as reaches_final_qc
    from service_requests c
    where not c.voided and coalesce(trim(c.replacement_sn),'') <> '' and c.status in ('stocked','to_mts')
      and upper(c.work_done) in ('RETURN TO STOCK','REPAIR-SENT TO MTS') and c.checked_in_at > now() - interval '60 days'`);
  const miss = rows.filter(r => !r.reaches_final_qc);
  const after = miss.filter(r => r.work_completed_at && r.work_completed_at >= CUTOFF && r.status === 'stocked');
  console.log('returns to stock with a replacement serial completed since the fix:', rows.filter(r => r.status === 'stocked' && r.work_completed_at && r.work_completed_at >= CUTOFF).length, '(older jobs are not judged here: before the fix the replacement shipped on a different record, so this rule cannot tell them apart)');
  console.log(after.length ? 'FAIL  ' + after.length + ' return(s) to stock completed after the fix still have no replacement record' : 'PASS  every return to stock completed after ' + CUTOFF + ' has its replacement record');
  // Sent to MTS (added 2026-10-08, after OP155S003202 slipped): the last send, minus the moment the MTS fix went live (2026-10-07 21:39:57 UTC, deployment dpl_GxWastjU).
  const MTS_CUTOFF = process.env.MTS_FIX_LIVE_AT || '2026-10-07 21:39:57+00';
  const mtsAfter = rows.filter(r => r.status === 'to_mts' && r.last_sent_to_mts && r.last_sent_to_mts >= MTS_CUTOFF);
  const mtsMiss = mtsAfter.filter(r => !r.reaches_final_qc);
  console.log('sent to MTS with a replacement serial since the MTS fix went live:', mtsAfter.length);
  console.log(mtsMiss.length ? 'FAIL  ' + mtsMiss.length + ' job(s) sent to MTS after the fix have no replacement record: ' + mtsMiss.map(r => r.app_sn + ' -> ' + r.replacement_sn).join(', ') : 'PASS  every job sent to MTS after the fix has its replacement record');
  process.exit(after.length || mtsMiss.length ? 1 : 0);
})();
