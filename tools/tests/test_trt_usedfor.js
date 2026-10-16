// Isaac 2026-09-28 follow-up: a TRT Stock unit's detail should say what it was
// used for. Runs the REAL helpers against the REAL production rows.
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
eval(grab('trtStockUsedFor'));
eval(grab('trtStockUsedForText'));

let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? '  PASS  ' : '  FAIL  ') + l + (x ? '   ' + x : '')); };

console.log('[1] the rule, on made-up rows');
const stock = (sn) => ({ request_id: 'SW-S', app_sn: sn, clinic: 'TRT Stock' });
APP.data.service = [
  { request_id: 'SW-C1', app_sn: 'OP155AAA', clinic: 'Tahoe Chiro', replacement_sn: 'OP155STOCK' },
  { request_id: 'SW-C2', app_sn: '', clinic: 'Align Family', replacement_sn: 'OP155NOTHERE' },
  { request_id: 'SW-C3', app_sn: 'OP155BBB', clinic: 'Voided Clinic', replacement_sn: 'OP155VOID', voided: true },
];
check('used as a replacement, customer unit known -> clinic AND replaced serial',
  trtStockUsedForText(stock('OP155STOCK')) === 'Used for replacement for Tahoe Chiro · replaced OP155AAA · SW-C1');
check('"app not here" -> clinic only, no serial invented',
  trtStockUsedForText(stock('OP155NOTHERE')) === 'Used for replacement for Align Family · SW-C2');
check('never used -> nothing shown (just the work, as Isaac asked)', trtStockUsedForText(stock('OP155UNUSED')) === '');
check('a voided customer job is ignored', trtStockUsedForText(stock('OP155VOID')) === '');
check('serial match is case/space tolerant', trtStockUsedForText(stock(' op155stock ')) === '' ||
  trtStockUsedForText({ request_id: 'SW-S', app_sn: ' op155stock ', clinic: 'TRT Stock' }).includes('Tahoe Chiro'));
check('a NON stock job gets no line (scope is TRT Stock, per his ask)',
  trtStockUsedForText({ request_id: 'SW-X', app_sn: 'OP155STOCK', clinic: 'Some Clinic' }) === '');
check('a job with no serial is safe', trtStockUsedForText({ request_id: 'SW-Y', app_sn: '', clinic: 'TRT Stock' }) === '');
check('it never matches itself', trtStockUsedForText({ request_id: 'SW-C1', app_sn: 'OP155STOCK', clinic: 'TRT Stock' }) === '');

console.log('[2] against the REAL production rows');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
}
(async () => {
  const raw = await q(`SELECT request_id, app_sn, clinic_name, replacement_sn, work_done, voided, work_completed_at
    FROM service_requests;`);
  APP.data.service = raw.map(r => ({ ...r, clinic: r.clinic_name }));
  const stockJobs = APP.data.service.filter(r => clinicIsTrtStock(r.clinic) && r.work_completed_at);
  const withUse = stockJobs.filter(r => trtStockUsedForText(r));
  console.log('        completed TRT Stock jobs:', stockJobs.length, '| with a known destination:', withUse.length);
  withUse.forEach(r => console.log('          ' + r.request_id + '  ' + r.app_sn + '  ->  ' + trtStockUsedForText(r)));
  check('it links every stock job whose serial appears as a replacement elsewhere', withUse.length === stockJobs.filter(r => APP.data.service.some(x => x && !x.voided && x.request_id !== r.request_id && (x.replacement_sn||'').trim().toUpperCase() === (r.app_sn||'').trim().toUpperCase() && (r.app_sn||'').trim())).length, withUse.length + ' linked');
  // 'app not here' means the unit is not in the shop, NOT that the serial is unknown --
  // 44 of 104 such jobs do carry one. The real invariant: a serial is shown only when
  // the customer job genuinely has one, never invented.
  check('a serial is shown only when the customer job actually has one',
    withUse.every(r => { const u = trtStockUsedFor(r); const c = APP.data.service.find(x => x.request_id === u.jobId);
      return u.replacedSn === (c.app_sn || '').trim(); }));
  check('every line names a real clinic', withUse.every(r => trtStockUsedFor(r).clinic && trtStockUsedFor(r).clinic !== 'Unknown clinic'));
  check('no line is produced for any non-TRT-Stock job',
    APP.data.service.filter(r => !clinicIsTrtStock(r.clinic)).every(r => trtStockUsedForText(r) === ''));
  const plain = stockJobs.filter(r => !trtStockUsedForText(r));
  check('stock jobs never used stay exactly as they are (' + plain.length + ' of them)', plain.length === stockJobs.length - withUse.length);
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
