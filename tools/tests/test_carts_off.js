// Sending a job to Waiting on Carts is switched off for now; Transfer to Final QC is the one green button (Isaac 2026-11-14). The Waiting on Carts tab and anything already waiting are untouched.
// node tools/tests/test_carts_off.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none'; window.toast = () => {}; window.api = async () => ({}); sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    const users = [{ user_id: 'u-t', name: 'Tech A', role: 'tech', active: true }, { user_id: 'u-l', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }]; APP.data.users = users;
    APP.session = { user_id: 'u-t', name: 'Tech A', initials: 'TA', role: 'tech', colorIdx: 0, view_only: false }; APP.cartsReady = true; APP.importantOk = false;
    const mk = (id, sn, clinic, status, tech) => { const m = mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status, work_done: 'CHECKED/CLEANED', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {}); m.technician = tech; return m; };
    APP.data.service = [mk('SW-C1', 'OP155990801', 'Some Clinic', 'in_progress', 'Tech A'), mk('SW-C2', 'OP155990802', 'Other Clinic', 'pending_final_qc', 'Tech A')];
    APP.data.service[0].status = 'In Progress'; APP.data.service[1].status = 'Pending Final QC';
    const host = document.createElement('div'); host.innerHTML = '<div id="activeJobs"></div><span id="activeCount"></span><div id="myStats"></div><div id="importantSection"></div>'; document.body.appendChild(host);
    const out = {}; out.switch = cartsSendOn();
    try { await renderActiveJobs(); } catch (e) { out.renderErr = e.message; }
    const cb = document.getElementById('jcarts-SW-C1'), db = document.getElementById('jdone-SW-C1');
    out.cartsBtnHidden = !cb || getComputedStyle(cb).display === 'none' || cb.style.display === 'none';
    out.doneText = db && db.textContent.trim(); out.doneStyle = db && db.getAttribute('style') || '';
    // existing waiting jobs and the tab still work
    out.tabFns = typeof cartsWaitingRows === 'function';
    return out; });
  await br.close();
  ok(r.switch === false, 'the switch for sending to Waiting on Carts is off');
  ok(r.cartsBtnHidden === true, 'the "waiting on carts" button is not offered on a job going to Final QC');
  ok(/Transfer to Final QC/.test(r.doneText || '') && /1f8a4c/i.test(r.doneStyle), 'Transfer to Final QC is the one button and it is green: ' + r.doneText + ' | ' + r.doneStyle);
  const src = require('fs').readFileSync(file, 'utf8');
  ok(/cartsSendOn\(\) && cartsReady\(\)\) \? `<button class="qc-btn" onclick="sendFinalQcToCarts/.test(src) || /cartsSendOn\(\)&&cartsReady\(\)\?`<button class="qc-btn"/.test(src.replace(/\s+/g, '')), 'the Final QC list gates its "send to carts" button on the same switch');
  ok(r.tabFns, 'the Waiting on Carts tab code is still there for jobs already waiting');
  ok(!r.renderErr && errs.length === 0, 'no errors ' + (r.renderErr || '') + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
