// Isaac 2026-11-20: a Return to Stock check-in with no clinic typed asks if the unit is back from MTS and records "MTS" as where it came from (not Unknown). Writes stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u-t', name: 'Taylor', role: 'admin', view_only: false }; APP.data.service = [];
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    const fill = (sn, clinic) => { set('ciSn', sn); set('ciType', '100 APP'); set('ciDoctor', ''); set('ciEmail', ''); set('ciClinic', clinic); set('ciNotes', ''); };
    const calls = []; let asks = []; let answer = true;
    window.confirm = (m) => { asks.push(m); return answer; };
    window.api = async (a, p) => { calls.push({ a, p }); return { request_id: 'SW-NEW', ok: true }; };
    window.logAudit = async () => true; window.logClinicReplacedStock = async () => {}; window.renderAdmin = () => {}; window.refreshHistoryCatalogIfLoaded = () => {}; window.billingHoldReady = async () => false;
    window.checkInClinicConflict = () => null; window.confirmSerialType = () => true; window.appSnLooksValid = () => true; window.openRtsBillBox = () => {};
    rtsReplacedAnswered = true; fill('OP155000555', ''); await submitCheckIn('rts', true); o.blankYes = { asks: asks.length, clinic: calls[0] && calls[0].p.clinic, dest: calls[0] && calls[0].p.dest };
    calls.length = 0; asks = []; answer = false; rtsReplacedAnswered = true; fill('OP155000556', ''); await submitCheckIn('rts', true); o.blankNo = { asks: asks.length, clinic: calls[0] && calls[0].p.clinic };
    calls.length = 0; asks = []; rtsReplacedAnswered = true; fill('OP155000557', 'Some Clinic'); await submitCheckIn('rts', true); o.typed = { asks: asks.length, clinic: calls[0] && calls[0].p.clinic };
    calls.length = 0; asks = []; set('ciPrio', 'Regular'); fill('OP155000558', ''); set('ciDoctor', 'Dr X'); set('ciEmail', 'x@y.com'); await submitCheckIn('needs_sorting', true); o.other = { asks: asks.length, clinic: calls[0] && calls[0].p.clinic };
    return o;
  });
  ok(r.blankYes.asks === 1 && r.blankYes.clinic === 'MTS' && r.blankYes.dest === 'rts', 'Return to Stock with no clinic asks once, and Yes records the origin as MTS: ' + JSON.stringify(r.blankYes));
  ok(r.blankNo.asks === 1 && r.blankNo.clinic === '', 'No leaves the origin blank, as before');
  ok(r.typed.asks === 0 && r.typed.clinic === 'Some Clinic', 'a clinic that was typed is used as typed, with no question');
  ok(r.other.asks === 0 && r.other.clinic !== 'MTS', 'other destinations are never asked and never get MTS');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
