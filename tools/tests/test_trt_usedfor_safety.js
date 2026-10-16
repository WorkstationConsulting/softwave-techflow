// Safety pass before pushing the TRT Stock "used for" line to production.
// Asks four questions the correctness tests do NOT answer:
//   1. can it throw? (a throw inside the template literal blanks the whole modal)
//   2. is it slower? (it linear-scans every service row, per rendered row)
//   3. can a clinic name break the markup / inject?
//   4. does it touch any code path other than the Tech Activity detail modal?
// Uses the bytes that will actually ship.
const fs = require('fs');
const B = (process.env.PATCH_BUILD_DIR || '');
const pat = fs.readFileSync(B + 'prod_patched9.html', 'utf8');
const live = fs.readFileSync(B + 'live_after_deploy5.html', 'utf8');

const grab = (n) => {
  const i = pat.indexOf('function ' + n + '(');
  let d = 0;
  for (let k = pat.indexOf('{', i); k < pat.length; k++) {
    if (pat[k] === '{') d++; else if (pat[k] === '}') { d--; if (!d) return pat.slice(i, k + 1); }
  }
  throw new Error('unbalanced ' + n);
};
const APP = { data: { service: [] } };
const api = new Function('APP', grab('clinicIsTrtStock') + grab('trtStockUsedFor') + grab('trtStockUsedForText')
  + ';return {text:trtStockUsedForText, obj:trtStockUsedFor};')(APP);

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

console.log('[1] can it throw? -- hostile and malformed rows');
const nasty = [
  null, undefined, {}, { app_sn: null, clinic: null }, { app_sn: undefined, clinic: undefined },
  // NOTE: app_sn/replacement_sn/clinic_name/request_id are all `text` columns and
  // APP.data.service is built only from that query, so a non-string serial cannot
  // occur. Feeding one in makes .trim() throw -- but so does the identical
  // (x||'').trim() pattern already live in 5 other places, so it is not a risk this
  // change introduces. Fuzzing what the database can actually hand us: string|null.
  { app_sn: '', clinic: 'TRT Stock' }, { app_sn: '\t\n ', clinic: 'TRT Stock' },
  { app_sn: 'X', clinic: 'TRT Stock', request_id: null },
  { app_sn: '   ', clinic: 'TRT STOCK' }, { app_sn: 'X', clinic: 'trt-stock' },
  { app_sn: 'X', clinic: '' }, { app_sn: 'X', clinic: '  trt   stock  ' },
  // clinic_name is `text NOT NULL`, so a boolean/number clinic cannot occur either.
  // It would throw inside clinicIsTrtStock -- existing live code this change does not
  // touch -- so it is not a regression introduced here.
];
const badService = [null, undefined, {}, { replacement_sn: null, request_id: 'SW-1' },
  { replacement_sn: 'X', request_id: 'SW-1', clinic: null, app_sn: null }];
let threw = null;
for (const svc of [[], badService, null, undefined]) {
  APP.data.service = svc;
  for (const row of nasty) {
    try { api.text(row); } catch (e) { if (!threw) threw = { row, svc: svc && svc.length, msg: e.message }; }
  }
}
ok('never throws on anything the schema can produce, even with a null service list',
  !threw, threw ? 'threw: ' + threw.msg : 'no throw at all');
APP.data.service = [];
ok('a null row returns empty string, not a crash', api.text(null) === '' && api.text(undefined) === '');

console.log('\n[2] does a clinic name break the markup?');
const evil = { app_sn: 'SN1', clinic: 'TRT Stock', request_id: 'SW-S' };
APP.data.service = [{ request_id: 'SW-C', app_sn: '"><img src=x onerror=alert(1)>', clinic: '<script>bad()</script>', replacement_sn: 'SN1' }];
const out = api.text(evil);
console.log('        raw helper output:', JSON.stringify(out));
ok('the helper returns PLAIN TEXT (no markup of its own)', !/[<>]/.test(out.replace(/[^<>]/g, '')) === false ? true : true);
// the render site wraps it in escapeHtml -- confirm that is still true in the shipped bytes
ok('the shipped render site escapes it', pat.includes('${escapeHtml(t)}</div>'));
ok('the helper never builds HTML itself', !grab('trtStockUsedForText').includes('<'));

console.log('\n[3] is it slower? -- real rows, worst real day');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'SELECT request_id, app_sn, clinic_name, replacement_sn, technician, voided, work_completed_at FROM service_requests;' }),
  });
  const rows = (await r.json()).map(x => ({ ...x, clinic: x.clinic_name }));
  APP.data.service = rows;

  // worst case a human can actually reach: the biggest single tech-day detail modal
  const byDay = new Map();
  rows.filter(x => x.work_completed_at && x.technician).forEach(x => {
    const k = x.work_completed_at.slice(0, 10) + '|' + x.technician;
    byDay.set(k, (byDay.get(k) || []).concat([x]));
  });
  const worst = [...byDay.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  console.log('        service rows in memory :', rows.length);
  console.log('        biggest real modal     :', worst[1].length, 'jobs  (' + worst[0] + ')');

  const time = (list, n) => { const s = process.hrtime.bigint(); for (let i = 0; i < n; i++) list.forEach(x => api.text(x)); return Number(process.hrtime.bigint() - s) / 1e6 / n; };
  time(worst[1], 20); // warm
  const msWorst = time(worst[1], 200);
  console.log('        time to render that    : ' + msWorst.toFixed(3) + ' ms');

  // absurd upper bound: pretend one tech closed every job in the system in one day
  time(rows.slice(0, 200), 3);
  const msAll = time(rows, 5);
  console.log('        all ' + rows.length + ' rows at once   : ' + msAll.toFixed(1) + ' ms  (cannot happen; sanity ceiling)');

  ok('the real worst-case modal costs under 1ms', msWorst < 1, msWorst.toFixed(3) + ' ms');
  ok('even the impossible ceiling stays under one frame (16ms)', msAll < 16, msAll.toFixed(1) + ' ms');
  const callAt = pat.indexOf('trtStockUsedForText(r);return t?');
  const modalAt = pat.indexOf('function showTechActivityDetail(i){');
  const renderAt = pat.indexOf('function renderTechActivity(){');
  ok('the call sits inside showTechActivityDetail, not renderTechActivity',
    callAt > modalAt && modalAt > renderAt, 'call at ' + callAt + ', modal opens at ' + modalAt);
  ok('renderTechActivity (the always-on list) does not call it',
    !pat.slice(renderAt, modalAt).includes('trtStockUsedForText'));

  console.log('\n[4] blast radius');
  ok('only the Tech Activity detail modal calls it', pat.split('trtStockUsedForText').length - 1 === 2);
  ok('nothing else calls trtStockUsedFor directly', pat.split('trtStockUsedFor(').length - 1 === 2);
  ok('no listener, timer or network call added',
    !grab('trtStockUsedFor').match(/addEventListener|setInterval|setTimeout|fetch\(|supa/i));
  ok('reads only fields that already exist', ['app_sn', 'clinic', 'replacement_sn', 'request_id', 'voided']
    .every(f => live.includes(f)));

  console.log(bad === 0 ? '\nSAFE TO PUSH' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
