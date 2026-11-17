// Flagging a priority with "Here: Yes" must accept any unit that has an open record (Ready Queue included), and still refuse one that is not in the building (Isaac 2026-11-17).
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    const mk = (id, sn, status) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'Test Clinic', status, work_done: null, checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {});
    const st = { checked_in: 'OP155T000001', needs_sorting: 'OP155T000002', in_progress: 'OP155T000003', backlog: 'OP155T000004', pending_final_qc: 'OP155T000005', stocked: 'OP155T000006', waiting_replacement: 'OP155T000007', shipped: 'OP155T000008', merged: 'OP155T000009' };
    APP.data.service = Object.entries(st).map(([s, sn], i) => mk('SW-T' + i, sn, s));
    const o = {}; for (const [s, sn] of Object.entries(st)) o[s] = unitIsInBuilding(sn); o.lower = unitIsInBuilding('op155t000001'); o.unknown = unitIsInBuilding('OP155T999999'); o.blank = unitIsInBuilding('');
    return o;
  });
  for (const s of ['checked_in', 'needs_sorting', 'in_progress', 'backlog', 'pending_final_qc', 'stocked', 'waiting_replacement']) ok(r[s] === true, s + ' counts as in the system');
  ok(r.lower, 'case does not matter');
  ok(r.shipped === false && r.merged === false, 'shipped and merged units do not count as here');
  ok(r.unknown === false && r.blank === false, 'an unknown or blank serial is still refused');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
