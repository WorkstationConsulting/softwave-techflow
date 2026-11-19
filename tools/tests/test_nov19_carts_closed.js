// Isaac 2026-11-19: nothing may send an app to Waiting on Carts any more (not only the buttons): the functions and the database calls refuse, and no write is made. Jobs already waiting are untouched.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.confirm = () => true;
    APP.session = { user_id: 'u-l', name: 'Leithan', role: 'admin', can_final_qc: true, view_only: false }; APP.cartsReady = true;
    APP.data.service = [Object.assign(mapServiceRow({ request_id: 'SW-1', app_sn: 'OP155000001', clinic_name: 'Clinic', status: 'pending_final_qc', work_done: 'REFURB', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, {}), {})];
    const calls = []; const realApi = window.api; let dbCalls = 0; sb.from = () => { dbCalls++; const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    o.switch = cartsSendOn();
    await sendFinalQcToCarts('SW-1', 'OP155000001'); o.sendToast = toasts.slice(-1)[0]; o.dbAfterSend = dbCalls;
    await confirmWaitingOnCarts('SW-1'); o.confirmToast = toasts.slice(-1)[0]; o.dbAfterConfirm = dbCalls;
    const a = await api('final_qc_to_carts', { request_id: 'SW-1' }); o.apiToCarts = a; o.dbAfterApi1 = dbCalls;
    const b = await api('update_status', { request_id: 'SW-1', status: 'Waiting for Carts', user: 'Leithan' }); o.apiStatus = b; o.dbAfterApi2 = dbCalls;
    return o;
  });
  ok(r.switch === false, 'the switch is off');
  ok(/switched off/.test(r.sendToast || '') && r.dbAfterSend === 0, 'the Final QC "Waiting on carts" action refuses and writes nothing: ' + r.sendToast);
  ok(/switched off/.test(r.confirmToast || '') && r.dbAfterConfirm === 0, 'confirming a job as waiting on carts refuses and writes nothing');
  ok(r.apiToCarts === null && r.dbAfterApi1 === 0, 'the database call that moves a Final QC unit to carts refuses');
  ok(r.apiStatus === null && r.dbAfterApi2 === 0, 'setting a job\'s status to Waiting for Carts refuses');
  const src = require('fs').readFileSync(file, 'utf8').replace(/\s+/g, '');
  const bad = (src.match(/waitCarts&&cartsReady\(\)/g) || []).length, good = (src.match(/waitCarts&&cartsSendOn\(\)&&cartsReady\(\)/g) || []).length;
  ok(bad === 0 && good >= 5, 'every place a job can be saved as waiting on carts also checks the switch (' + good + ' places, ' + bad + ' without)');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
