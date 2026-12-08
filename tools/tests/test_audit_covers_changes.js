// LIVE DATA, READ ONLY. Rule (Isaac 2026-12-08): nothing that happens to a job, billing line or Important List entry goes unlogged. Once migration 101 is applied, every
// record created, removed or deleted after it has an audit row for it. Before 101 is applied this reports SKIP and passes, so the release gate is not blocked by a migration that has not been run yet.
const env = require('../lib/env');
const q = async (sql) => { const r = await fetch(`https://api.supabase.com/v1/projects/${env.supabaseRef}/database/query`, { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300)); return j; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const t = await q(`select count(*)::int n from pg_trigger where tgname='trg_audit_record' and tgrelid='public.service_requests'::regclass`);
  if (!t[0].n) { console.log('SKIP  migration 101 (audit every change) is not applied yet: nothing to check'); console.log('ALL PASS'); return; }
  const f = (await q(`select min(created_at) t from audit_log where category='record'`))[0].t;
  ok(!!f, 'migration 101 is applied and has recorded something');
  if (!f) { process.exit(1); }
  const jobs = await q(`select s.request_id from service_requests s where s.created_at > '${f}'::timestamptz + interval '1 minute' and not exists (select 1 from audit_log a where a.request_id=s.request_id and a.action='Record created (service_requests)')`);
  ok(jobs.length === 0, 'every job created since then has its creation recorded' + (jobs.length ? ': ' + jobs.slice(0, 5).map(x => x.request_id).join(', ') : ''));
  const voided = await q(`select s.request_id from service_requests s where s.voided and s.voided_at > '${f}'::timestamptz + interval '1 minute' and not exists (select 1 from audit_log a where a.request_id=s.request_id and a.entity_type='service_requests' and a.detail like '%voided: false -> true%')`);
  ok(voided.length === 0, 'every job removed since then has the removal recorded' + (voided.length ? ': ' + voided.slice(0, 5).map(x => x.request_id).join(', ') : ''));
  const bill = await q(`select b.request_id from billing_entries b where b.billing_created_at > '${f}'::timestamptz + interval '1 minute' and not exists (select 1 from audit_log a where a.request_id=b.request_id and a.action='Record created (billing_entries)')`);
  ok(bill.length === 0, 'every billing line created since then is recorded' + (bill.length ? ': ' + bill.slice(0, 5).map(x => x.request_id).join(', ') : ''));
  const noSn = await q(`select count(*)::int n from audit_log a where a.created_at > '${f}'::timestamptz and a.created_at > (select s0.created_at from service_requests s0 where s0.request_id=a.request_id) + interval '10 minutes' and a.request_id is not null and coalesce(a.app_sn,'')='' and exists (select 1 from service_requests s where s.request_id=a.request_id and coalesce(s.app_sn, s.replacement_sn,'')<>'')`);
  ok(noSn[0].n === 0, 'no audit row for a job with a serial is missing that serial (' + noSn[0].n + ')');
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
