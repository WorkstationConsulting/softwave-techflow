// Isaac 2026-11-21: every Return to Stock Taylor bills has its own line (under the clinic it came from) on the export AND on the Billing Log screen; the service line stays.
// Rules asserted (not a snapshot): a unit whose note has no "Came from" still gets Taylor's line from the billing line's clinic; old Sept/Oct lines are not turned into new lines.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Admin', role: 'admin', active: true }];
    const mk = (id, sn, clinic, work, day, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status: 'shipped', work_done: work, app_type: '100 APP', checked_in_at: day + 'T15:00:00Z', work_completed_at: day + 'T16:00:00Z', voided: false }, db || {}), {}), Object.assign({ billed_date: day, billing_status: 'READY', db_billing_status: 'READY', billing_type: 'TRT_STOCK_SERVICE', bill_clinic: 'TRT Stock', bill_work_done: 'RETURN TO STOCK', bill_reported: '1000', bill_actual: '1200' }, row || {}));
    const withNote = mk('A', 'OP155000001', 'Ventura Spine', 'REFURB', '2026-11-18', { check_in_notes: 'RTS | Came from Pioneer Spine' });
    const oldLine = mk('B', 'OP155000002', 'Roots Recovery LLC', 'REFURB', '2026-11-12', { check_in_notes: 'please do not send back' }, { billing_type: 'CUSTOMER_SERVICE', bill_clinic: 'McCowan Chiropractic' });
    const sept = mk('C', 'OP155000003', 'Body Detox', 'REPAIR-REFURB', '2026-09-04', {}, { billing_type: 'CUSTOMER_SERVICE', bill_clinic: 'Chad May' });
    const sameClinic = mk('D', 'OP155000004', 'Same Clinic', 'REFURB', '2026-11-18', {}, { billing_type: 'CUSTOMER_SERVICE', bill_clinic: 'Same Clinic' });
    const plain = mk('E', 'OP155000005', 'TRT Stock', 'RETURN TO STOCK', '2026-11-18', { check_in_notes: 'Came from Elsewhere' });
    APP.data.service = [withNote, oldLine, sept, sameClinic, plain];
    const rows = getAccountingRows('', '', 'qc').map(x => x.app_sn + '|' + x.work_done + '|' + x.clinic); o.lines = rows;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById('view-billing'); v.classList.add('on'); v.style.display = 'block'; for (let p = v.parentElement; p && p !== document.body; p = p.parentElement) { if (getComputedStyle(p).display === 'none') p.style.display = 'block'; } document.body.classList.add('app-on');
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    APP.ui.rtsHistAt = Date.now(); renderBillingTable();
    o.tbl = document.getElementById('billingTableBody').innerText.replace(/\s+/g, ' '); o.count = document.getElementById('billingCount').textContent;
    return o;
  });
  const has = (s) => r.lines.some(l => l === s);
  ok(has('OP155000001|RETURN TO STOCK|Pioneer Spine') && r.lines.some(l => /^OP155000001\|REFURB\|/.test(l)), 'a note with "Came from" gives Taylor\'s line plus the service line: ' + r.lines.filter(l => /OP155000001/.test(l)).join(' ; '));
  ok(r.lines.some(l => /^OP155000002\|RETURN TO STOCK\|McCowan Chiropractic/.test(l)) && r.lines.some(l => /^OP155000002\|REFURB\|Roots/.test(l)), 'no "Came from" note: the billing line\'s clinic gives Taylor\'s line, the service line stays: ' + r.lines.filter(l => /OP155000002/.test(l)).join(' ; '));
  ok(!r.lines.some(l => /^OP155000003\|RETURN TO STOCK/.test(l)), 'a September line of the same shape is NOT turned into a new line (past exports do not change)');
  ok(!r.lines.some(l => /^OP155000004\|RETURN TO STOCK/.test(l)), 'a billing line under the record\'s own clinic is not a Return to Stock line');
  ok(r.lines.filter(l => /^OP155000005\|/.test(l)).length === 1, 'a record that is still just a Return to Stock stays one line');
  ok(/Pioneer Spine/.test(r.tbl) && /McCowan Chiropractic/.test(r.tbl) && /returned to TRT Stock/.test(r.tbl), 'the Billing Log screen lists Taylor\'s lines too: ' + r.tbl.slice(0, 220));
  ok(/Return to Stock lines/.test(r.count), 'the Billing Log count says how many Return to Stock lines: ' + r.count);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
