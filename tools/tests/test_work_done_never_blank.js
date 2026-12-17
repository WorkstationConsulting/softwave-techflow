// Release gate on LIVE data (read only). Rule: a job that has been sent on from a tech (Final QC, shipped, stock, MTS) and every billing line must say what work was done.
// 12/17/2026 (OP155S003358): Outcome was picked and Work Performed left empty, so the job passed Final QC and went on the export with no work done.
// Cut-off 11/10/2026: two older jobs from early November (InnerSun OP155S7020, McCowan OP155S005599) were never filled in and are with Isaac to decide.
const env = require('../lib/env');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r).slice(0, 300)); return r; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const jobs = await q("select app_sn, clinic_name, status from service_requests where voided is not true and work_completed_at >= '2026-11-10' and status in ('pending_final_qc','shipped','stocked','to_mts','pending_tracking') and coalesce(trim(work_done),'') = ''");
  ok(jobs.length === 0, 'no job sent on since 11/10 has a blank work done' + (jobs.length ? ': ' + jobs.map(j => j.app_sn + ' ' + j.clinic_name + ' (' + j.status + ')').join(', ') : ''));
  const lines = await q("select app_sn, clinic_name from billing_entries where voided is not true and billing_created_at >= '2026-11-10' and coalesce(trim(work_done),'') = ''");
  ok(lines.length === 0, 'no billing line created since 11/10 has a blank work done' + (lines.length ? ': ' + lines.map(j => j.app_sn + ' ' + j.clinic_name).join(', ') : ''));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
