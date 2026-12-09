// Read-only. Units that came in and were replaced (REPLACEMENT / REPAIR-REPLACEMENT, unit here) since 2026-09-01 whose record shows no later fate.
// Tier A = the database shows nothing else happened to the unit. Tier B = something else is on record (later job, MTS, scrap, in the pile, shipped out
// again, used as someone's replacement, notes that say it went elsewhere). It cannot see the shelf: Tier A means "no record says otherwise".
// Usage: node tools/audit/originals_not_in_stock.js [--json]
const env = require('../lib/env');
const q = async (sql, tries = 4) => {
  for (let i = 0; i < tries; i++) {
    const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
    if (Array.isArray(r)) return r;
    if (/Throttler|Too Many/i.test(JSON.stringify(r)) && i < tries - 1) { await new Promise(res => setTimeout(res, 4000 * (i + 1))); continue; }
    throw new Error('query failed: ' + JSON.stringify(r).slice(0, 200));
  }
};
(async () => {
  const jobs = await q(`select request_id, app_sn, clinic_name, status, work_done, replacement_sn, created_at, created_at::date c, left(coalesce(tech_notes,''),120) tn
    from service_requests where created_at>='2026-09-01' and coalesce(voided,false)=false and status='shipped'
    and work_done in ('REPLACEMENT','REPAIR-REPLACEMENT') and clinic_name<>'TRT Stock' and app_sn ~* '^OP155[A-Z]?[0-9]{3,}$'
    and coalesce(replacement_sn,'')<>'' and upper(replacement_sn)<>upper(app_sn) order by created_at`);
  const list = [...new Set(jobs.map(j => "'" + j.app_sn.toUpperCase() + "'"))].join(',');
  const all = await q(`select request_id, upper(app_sn) sn, status, clinic_name, work_done, created_at from service_requests where upper(app_sn) in (${list}) and coalesce(voided,false)=false`);
  const pile = await q(`select upper(app_sn) sn, condition from current_stock_state where upper(app_sn) in (${list})`);
  const repl = await q(`select request_id, upper(replacement_sn) sn from service_requests where upper(replacement_sn) in (${list}) and coalesce(voided,false)=false`);
  const appl = await q(`select upper(app_sn) sn, status, retired_at from applicators where upper(app_sn) in (${list})`);
  const out = [];
  for (const j of jobs) {
    const sn = j.app_sn.toUpperCase(), why = [];
    const later = all.filter(x => x.sn === sn && x.request_id !== j.request_id && x.created_at > j.created_at);
    const mts = all.filter(x => x.sn === sn && (['to_mts', 'out_of_order'].includes(x.status) || /MTS|SCRAP/i.test(x.work_done || '')));
    const p = pile.filter(x => x.sn === sn), u = repl.filter(x => x.sn === sn), a = appl.find(x => x.sn === sn);
    if (later.length) why.push('later job ' + later.map(x => x.request_id + ' ' + x.status).join(','));
    if (p.length) why.push('already in pile (' + p[0].condition + ')');
    if (u.length) why.push('shipped as a replacement on ' + u.map(x => x.request_id).join(','));
    if (mts.length) why.push('MTS/scrap record ' + mts.map(x => x.request_id).join(','));
    if (a && (a.retired_at || ['retired', 'scrapped', 'at_mts', 'out_of_order'].includes(a.status))) why.push('applicator is ' + (a.retired_at ? 'retired' : a.status));
    if (/MTS|scrap|returned to (the )?clinic|sent back|return(ed)? to customer/i.test(j.tn)) why.push('notes: ' + j.tn.slice(0, 60));
    out.push(Object.assign({}, j, { tier: why.length ? 'B' : 'A', why: why.join('; '), appl: a ? a.status : 'no record' }));
  }
  if (process.argv.includes('--json')) { console.log(JSON.stringify(out, null, 1)); return; }
  const A = out.filter(x => x.tier === 'A'), B = out.filter(x => x.tier === 'B');
  console.log('shipped exchange jobs with the unit here since 2026-09-01:', out.length, '| Tier A (no record says otherwise):', A.length, '| Tier B (something else on record):', B.length);
  const byMonth = {}; A.forEach(x => { const m = String(x.c).slice(0, 7); byMonth[m] = (byMonth[m] || 0) + 1; }); console.log('Tier A by month', byMonth);
  console.log('applicator status in Tier A:', A.reduce((m, x) => (m[x.appl] = (m[x.appl] || 0) + 1, m), {}));
  console.log('\nTIER A'); A.forEach(x => console.log(' ', x.app_sn, '|', x.clinic_name, '|', x.request_id, x.c, '|', x.work_done, '| repl', x.replacement_sn));
  console.log('\nTIER B'); B.forEach(x => console.log(' ', x.app_sn, '|', x.clinic_name, '|', x.request_id, '|', x.why));
})();
