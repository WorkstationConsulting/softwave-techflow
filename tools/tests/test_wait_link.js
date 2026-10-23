// Isaac 2026-10-23: Delete on a Waiting-for-Replacement row also offers "Already replaced? Link it": the waiting record is merged into the clinic's replacement record (no void), the replacement record is untouched.
// Real page, server stubbed and recorded (nothing is written). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    const out = {}; const writes = []; window.toast = () => {}; window.refreshServiceData = async () => {}; window.logAudit = async () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.users = [{ user_id: 'u1', name: 'Isaac' }]; APP.session = { user_id: 'u1', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
    const mk = (id, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: 'NY Disc Chiropractic', swid: 5, status, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day', technician: 'u1' }, extra || {}), {});
    APP.data.service = [mk('SW-W001', 'waiting_replacement'), mk('SW-W002', 'shipped', { work_done: 'REPLACEMENT', checked_in_at: '2026-10-20T15:00:00Z' }), mk('SW-W003', 'shipped', { clinic_name: 'Other Clinic' })];
    sb.from = (t) => { const rec = { t }; const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'SW-W001' }], error: null }).then(res, rej); return (...a) => { if (['update', 'insert'].includes(k)) { rec.op = k; rec.p = a[0]; writes.push(rec); } return ch; }; } }); return ch; };
    openWaitDelete('SW-W001');
    out.options = Array.from(document.querySelectorAll('#wdLinkTo option')).map(o => o.value); out.boxShown = document.getElementById('wdLinkBox').style.display !== 'none';
    await waitLinkToReplacement();
    out.writes = writes.map(w => w.t + ':' + w.op + (w.p && w.p.status ? ':' + w.p.status + '->' + w.p.merged_into_request_id : ''));
    openWaitDelete('SW-W003'); out.noCands = document.getElementById('wdLinkBox').style.display === 'none';
    return out;
  });
  await b.close();
  ok(JSON.stringify(r.options) === JSON.stringify(['SW-W002']) && r.boxShown, 'only this clinic\'s other live record is offered (never another clinic\'s, never itself): ' + JSON.stringify(r.options));
  ok(r.writes.some(w => w === 'service_requests:update:merged->SW-W002') && !r.writes.some(w => /voided|void_records/.test(w)), 'linking merges the waiting record into the replacement and voids nothing: ' + r.writes.join(', '));
  ok(r.noCands, 'with no other record for the clinic the link box is hidden');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
