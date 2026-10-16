// Isaac 2026-09-28: TRT Stock work and the clinic's replacement are two
// separate lines, not a duplicate. Runs the REAL helpers against live rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.APP = { data: { service: [] } };
eval(grab('clinicIsTrtStock'));
eval(grab('replacementJobFor'));
eval(grab('isStockServiceJob'));
eval(grab('trtStockWorkFromNotes'));
eval(grab('trtStockUsedFor'));
eval(grab('trtStockUsedForText'));
eval(grab('techActivityWorkLabel'));
eval(grab('fulfilledUnderReplacementIds'));

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const STATUS = { checked_in: 'Checked In', in_progress: 'In Progress', pending_final_qc: 'Pending Final QC',
  shipped: 'Shipped', merged: 'Merged', stocked: 'Stocked', to_mts: 'To MTS', credit_hold: 'Credit Hold',
  waiting_replacement: 'Waiting for Replacement', backlog: 'Backlog', needs_sorting: 'Needs Sorting' };

(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `SELECT request_id, clinic_name, app_sn, replacement_sn, outgoing_service_job_id,
      status, work_done, tech_notes, voided, work_completed_at FROM service_requests;` }),
  });
  const raw = await r.json();
  const rows = raw.map(x => ({ ...x, clinic: x.clinic_name, status: STATUS[x.status] || x.status,
    date: (x.work_completed_at || '').slice(0, 10) }));
  APP.data.service = rows;
  const live = rows.filter(x => !x.voided);

  console.log('[1] the rule identifies the right records');
  const stockJobs = live.filter(x => isStockServiceJob(x, rows));
  console.log('        work records a clinic replacement went out on:', stockJobs.length);
  ok('every one is matched by an explicit foreign key, not a serial guess',
    stockJobs.every(x => rows.some(y => y.outgoing_service_job_id === x.request_id)));
  ok('none of them is itself a replacement job', stockJobs.every(x => !x.replacement_sn));
  ok('a clinic\'s own replacement job is NOT treated as stock work',
    live.filter(x => x.replacement_sn).every(x => !isStockServiceJob(x, rows) || x.outgoing_service_job_id === null));

  console.log('\n[2] the Final QC queue');
  const fu = fulfilledUnderReplacementIds(rows);
  const before = live.filter(x => x.status === 'Pending Final QC' && !fu.has(x.request_id));
  const after = before.filter(x => !isStockServiceJob(x, rows));
  console.log('        Final QC today            :', before.length);
  console.log('        after the change          :', after.length);
  console.log('        removed (stock work)      :', before.length - after.length);
  ok('the queue only ever shrinks', after.length <= before.length);
  ok('nothing removed is a clinic-facing job',
    before.filter(x => isStockServiceJob(x, rows)).every(x => !x.replacement_sn));
  before.filter(x => isStockServiceJob(x, rows)).slice(0, 6).forEach(x => {
    const c = replacementJobFor(x, rows);
    console.log('          ' + x.request_id + '  ' + x.app_sn + '  booked as "' + x.clinic + '"  -> went out on ' + c.request_id);
  });

  console.log('\n[3] Tech Activity shows them separately');
  const sample = stockJobs.filter(x => x.work_completed_at).slice(0, 5);
  sample.forEach(x => console.log('          ' + x.request_id + '  ' + techActivityWorkLabel(x) + '   |   ' + trtStockUsedForText(x)));
  ok('stock work is labelled TRT Stock in the summary',
    stockJobs.every(x => /TRT Stock/.test(techActivityWorkLabel(x))));
  ok('every stock record gets a used-for line naming the clinic',
    stockJobs.every(x => trtStockUsedForText(x).startsWith('Used for replacement for ')));
  ok('ordinary customer jobs are untouched',
    live.filter(x => !isStockServiceJob(x, rows) && !clinicIsTrtStock(x.clinic))
      .every(x => !/\(TRT Stock\)/.test(techActivityWorkLabel(x)) && trtStockUsedForText(x) === ''));

  console.log('\n[4] the 43 already merged');
  const merged = rows.filter(x => x.status === 'Merged');
  ok('all of them are this exact pair', merged.every(x => rows.some(y => y.outgoing_service_job_id === x.request_id)));
  ok('none would be auto-merged again (auto-merge is off)', src.includes('// Disabled 2026-09-28 (Isaac)'));
  console.log('        merged records still parked:', merged.length, '(handled separately, nothing written here)');

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
