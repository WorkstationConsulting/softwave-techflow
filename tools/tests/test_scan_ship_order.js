// Scan to Ship > Awaiting Confirmation lists the newest tracking entry first (1293 / SW-2996 sat 140 rows down). Server stubbed. node tools/tests/test_scan_ship_order.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(() => {
    APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }]; APP.session = { user_id: 'u1', name: 'T', initials: 'T', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const mk = (id, at) => { const m = mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ', swid: 99999, status: 'shipped', work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: '2026-09-30T10:00:00Z', voided: false, priority: 'regular' }, {}); m.tracking = '1Z' + id; m.sent_out_at_raw = at; return m; };
    APP.data.service = [mk('SW-ZZ01', '2026-11-01T10:00:00Z'), mk('SW-ZZ02', '2026-11-09T21:35:00Z'), mk('SW-ZZ03', ''), mk('SW-ZZ04', '2026-11-05T10:00:00Z')];
    renderScanShipQueue(); return Array.from(document.querySelectorAll('#scanShipQueueBody tr')).map(tr => (tr.textContent.match(/1ZSW-ZZ\d+/) || [''])[0]);
  });
  await b.close(); const want = ['OP155S99ZZ02', 'OP155S99ZZ04', 'OP155S99ZZ01', 'OP155S99ZZ03'].map(x => x.replace('ZZ', 'ZZ'));
  const ok = r.length === 4 && r[0].endsWith('ZZ02') && r[1].endsWith('ZZ04') && r[3].endsWith('ZZ03') && errs.length === 0;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + 'newest tracking entry first, rows with no time last: ' + JSON.stringify(r) + (errs.length ? ' ERR ' + errs.join('|') : '')); console.log(ok ? 'ALL PASS' : '1 FAILED'); process.exit(ok ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
