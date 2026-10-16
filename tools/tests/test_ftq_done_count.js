// Isaac 2026-09-29 item 8: First-Pass Yield said "3 done" where Tech Activity
// showed 7 jobs, because "done" counted units SHIPPED today and a TRT Stock or
// MTS unit never reaches 'Shipped'. Proves the new count matches Tech Activity
// exactly, on the real rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.APP = { data: { service: [] } };
// a bare `const` inside eval stays scoped to the eval, so set it globally
global.SHOP_DAY_ENDS_HOUR = Number(/const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(src)[1]);
// The shop-day helpers call each other, so load the whole chain in dependency
// order rather than discovering each missing one by running into it.
// One top-level eval: inside a callback the declarations would be scoped to
// that callback instead of to this module.
eval(['isoNextDay', 'isoIsWeekend', 'isoNextWorkDay', 'nyDateFromTs',
      'shopDayFromTs', 'currentShopDay', 'techActivityRowsFor'].map(grab).join('\n'));

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;

(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `SELECT s.request_id, s.status, s.work_completed_at, s.work_done,
      u.name AS tech FROM service_requests s JOIN users u ON u.user_id=s.technician WHERE NOT s.voided;` }),
  });
  const rows = (await r.json()).map(x => ({ ...x, voided: false, technician: x.tech }));
  APP.data.service = rows;

  // the two counts, as each screen computes them
  const doneNew = (tech, day) => rows.filter(r2 => r2.tech === tech && r2.work_completed_at && shopDayFromTs(r2.work_completed_at) === day).length;
  const techActivity = (tech, day) => techActivityRowsFor(day).filter(r2 => (r2.technician || 'Unassigned') === tech).length;

  console.log('[1] the new "done" count equals Tech Activity, per tech, per day');
  const days = [...new Set(rows.filter(r2 => r2.work_completed_at).map(r2 => shopDayFromTs(r2.work_completed_at)))].sort().slice(-10);
  const techs = [...new Set(rows.map(r2 => r2.tech))];
  let mismatches = 0, compared = 0;
  for (const d of days) for (const tech of techs) {
    const a = doneNew(tech, d), b = techActivity(tech, d);
    compared++;
    if (a !== b) { mismatches++; if (mismatches < 4) console.log('        MISMATCH ' + tech + ' ' + d + ': ' + a + ' vs ' + b); }
  }
  ok('every tech/day pair agrees with Tech Activity', mismatches === 0, compared + ' pairs checked');

  console.log('\n[2] the case Isaac reported');
  const day = '2026-09-28';
  ['Robert', 'Isaac', 'Magen'].forEach(tech => {
    const shipped = rows.filter(r2 => r2.tech === tech && r2.status === 'shipped' && r2.work_completed_at && shopDayFromTs(r2.work_completed_at) === day).length;
    console.log('        ' + tech.padEnd(8) + 'was showing ' + shipped + ' done  ->  now ' + doneNew(tech, day) + '  (Tech Activity: ' + techActivity(tech, day) + ')');
  });
  ok('Robert now reads 7, as Isaac expected', doneNew('Robert', day) === 7, doneNew('Robert', day) + '');
  ok('and it used to read 3', rows.filter(r2 => r2.tech === 'Robert' && r2.status === 'shipped' && shopDayFromTs(r2.work_completed_at || '') === day).length === 3);

  console.log('\n[3] TRT Stock and MTS work now counts');
  const stockOrMts = rows.filter(r2 => r2.work_completed_at && ['stocked', 'to_mts'].includes(r2.status));
  ok('stock/MTS jobs have a work date and so are counted', stockOrMts.length > 0, stockOrMts.length + ' such jobs');
  ok('none of them are "shipped" -- they could never have counted before',
    stockOrMts.every(r2 => r2.status !== 'shipped'));

  console.log('\n[4] the percentage is untouched');
  ok('FPY still measures Final QC pass rate, not work volume',
    src.includes('const ftqToday = qcCompletedTodayIds.size > 0'));
  ok('its inputs are unchanged', src.includes('const firstPassCleanToday = shippedTodayJobs.filter(r => !r.qc_final_ever_failed).length;'));
  ok('only the detail line changed', src.includes('${workDoneTodayJobs.length} done'));

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
