// Back from MTS panel on the Check-In tab (Isaac 2026-11-11): admins and Taylor see the tab; the units at MTS are listed and can be checked in with one click; a serial that is not at MTS gets a clear message. Server stubbed.
// node tools/tests/test_mts_checkin_tab.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1400, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(String(e.message)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const toasts = []; window.toast = (m) => toasts.push(m); const out = {};
    const users = [{ user_id: 'u-admin', name: 'Admin One', initials: 'A1', role: 'admin', active: true }, { user_id: 'u-taylor', name: 'Taylor X', initials: 'TX', role: 'admin', active: true, can_triage_ready_queue: true }, { user_id: 'u-tech', name: 'Tech One', initials: 'T1', role: 'tech', active: true }, { user_id: 'u-cs', name: 'CS One', initials: 'C1', role: 'cs', active: true }];
    APP.data.users = users;
    const vis = (u) => { try { startSession(u); } catch (e) {} const el = document.getElementById('stabCheckIn'); return el && el.style.display !== 'none'; };
    out.vis = { admin: vis(users[0]), taylor: vis(users[1]), tech: vis(users[2]), cs: vis(users[3]) };
    startSession(users[0]);
    const mk = (id, sn, clinic, status) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status, work_done: 'REPAIR-SENT TO MTS', app_type: 'OP155S', checked_in_at: '2026-11-02T10:00:00Z', voided: false }, {});
    APP.data.service = [mk('SW-M1', 'OP155S990001', 'Alpha Clinic', 'to_mts'), mk('SW-M2', 'OP155S990002', 'Beta Clinic', 'to_mts'), mk('SW-M3', 'OP155S990003', 'TRT Stock', 'to_mts'), mk('SW-S1', 'OP155S990004', 'Gamma Clinic', 'shipped')];
    const calls = []; window.api = async (n, p) => { calls.push([n, p]); if (n === 'update_status') { const row = APP.data.service.find(x => x.request_id === p.request_id); if (row) row.status = 'Returned from MTS'; return row; } return []; };
    window.logAudit = async () => {}; sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    renderMtsCheckInPanel(); const rows = () => Array.from(document.querySelectorAll('#mtsAtBody tr')).map(x => x.textContent.replace(/\s+/g, ' ').trim());
    out.listAll = rows(); out.count = document.getElementById('mtsAtCount').textContent;
    document.getElementById('mtsTabSn').value = 'beta'; renderMtsCheckInPanel(); out.listFiltered = rows(); out.countFiltered = document.getElementById('mtsAtCount').textContent;
    document.getElementById('mtsTabSn').value = ''; renderMtsCheckInPanel();
    const btn = Array.from(document.querySelectorAll('#mtsAtBody button')).find(x => x.dataset.sn === 'OP155S990002'); btn.click(); await new Promise(r => setTimeout(r, 300));
    out.checkInCall = calls.filter(c => c[0] === 'update_status').map(c => ({ id: c[1].request_id, status: c[1].status })); out.afterRows = rows(); out.afterToast = toasts[toasts.length - 1];
    toasts.length = 0; document.getElementById('mtsTabSn').value = 'op155s990004'; await checkInReturnedFromMts('', 'mtsTabSn'); out.shippedMsg = toasts[0];
    const before = calls.filter(c => c[0] === 'update_status').length; let asked = ''; window.confirm = (m) => { asked = m; return false; };
    APP.session = { user_id: 'u-taylor', name: 'Taylor X', initials: 'TX', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('mtsTabSn').value = 'op155s990004'; await checkInReturnedFromMts('', 'mtsTabSn'); out.declined = calls.filter(c => c[0] === 'update_status').length === before; out.asked = asked;
    window.confirm = () => true; document.getElementById('mtsTabSn').value = 'op155s990004'; await checkInReturnedFromMts('', 'mtsTabSn'); out.approved = calls.filter(c => c[0] === 'update_status').slice(before).map(c => c[1].request_id + ':' + c[1].status);
    toasts.length = 0; document.getElementById('mtsTabSn').value = 'OP155S777777'; await checkInReturnedFromMts('', 'mtsTabSn'); out.unknownMsg = toasts[0];
    toasts.length = 0; document.getElementById('mtsTabSn').value = 'OP155S990001'; await checkInReturnedFromMts('', 'mtsTabSn'); out.typed = calls.filter(c => c[0] === 'update_status').map(c => c[1].request_id);
    return out; });
  await b.close();
  ok(r.vis.admin && r.vis.taylor && !r.vis.tech && !r.vis.cs, 'the Check-In tab shows for admins and Taylor, not for technicians or CS: ' + JSON.stringify(r.vis));
  ok(r.listAll.length === 3 && r.count === '3 at MTS' && /OP155S990001/.test(r.listAll.join()) && !/990004/.test(r.listAll.join()), 'the panel lists exactly the units recorded at MTS (3), each with a Check in button: ' + r.count);
  ok(r.listFiltered.length === 1 && /Beta Clinic/.test(r.listFiltered[0]) && r.countFiltered === '1 of 3 at MTS', 'typing narrows the list by serial or clinic');
  ok(JSON.stringify(r.checkInCall) === JSON.stringify([{ id: 'SW-M2', status: 'Returned from MTS' }]) && r.afterRows.length === 2 && /Returned from MTS/.test(r.afterToast), 'clicking Check in moves that unit to Returned from MTS and it leaves the list: ' + r.afterToast);
  ok(/not recorded as sent to MTS/.test(r.shippedMsg) && /check-in desk/.test(r.shippedMsg), 'an admin who is not the check-in desk is told to ask the desk: ' + r.shippedMsg);
  ok(r.declined && /not recorded as sent to MTS/.test(r.asked) && /Approve/.test(r.asked), 'the check-in desk is asked to approve a unit that is not at MTS, and saying no changes nothing: ' + String(r.asked).slice(0, 60));
  ok(JSON.stringify(r.approved) === JSON.stringify(['SW-S1:Returned from MTS']), 'approving checks that unit in as Returned from MTS: ' + JSON.stringify(r.approved));
  ok(/has no record in TechFlow/.test(r.unknownMsg) && /new app/.test(r.unknownMsg), 'a serial with no record gets a clear message: ' + r.unknownMsg);
  ok(JSON.stringify(r.typed) === JSON.stringify(['SW-M2', 'SW-S1', 'SW-M1']), 'typing a serial and pressing the button works the same as the row button');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
