// Isaac 2026-11-20: the Return to Stock history is also under the Billing Log (below All Billing Records); a TRT Stock unit still being worked is not exported as a finished service (only Taylor's Return to Stock line).
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Admin', role: 'admin', active: true }];
    const mk = (id, sn, status, clinic, work, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, work_done: work, app_type: '100 APP', checked_in_at: '2026-11-17T15:00:00Z', work_completed_at: status === 'in_progress' ? null : '2026-11-18T15:00:00Z', voided: false }, db || {}), {}), Object.assign({ billed_date: '2026-11-18', billing_status: 'READY', db_billing_status: 'READY', billing_type: 'TRT_STOCK_SERVICE', bill_clinic: 'TRT Stock', bill_work_done: 'RETURN TO STOCK' }, row || {}));
    // Orlando: Taylor returned it and billed it; Isaac has since claimed it and is still working it
    const working = mk('W', 'OP155002634', 'in_progress', 'TRT Stock', 'REFURB', { check_in_notes: 'Came from Orlando Resorts Spine and Body' });
    const finished = mk('F', 'OP155000777', 'stocked', 'TRT Stock', 'REFURB', { tech_notes: 'Returned to TRT Stock from Some Clinic' });
    const plainRts = mk('P', 'OP155000888', 'stocked', 'TRT Stock', 'RETURN TO STOCK', { tech_notes: 'Returned to TRT Stock from Other Clinic' }, { bill_work_done: 'RETURN TO STOCK' });
    const noOrigin = mk('N', 'OP155000999', 'in_progress', 'TRT Stock', 'REFURB', {}, {}); APP.data.service = [working, finished, plainRts, noOrigin];
    o.unfinished = [isUnfinishedStockWork(working), isUnfinishedStockWork(finished), isUnfinishedStockWork(plainRts)];
    const rows = getAccountingRows('', '', 'qc'); o.lines = rows.map(x => x.app_sn + '|' + x.work_done + '|' + x.clinic);
    // history under the Billing Log
    const hist = [{ id: 1, request_id: 'P', received_serial: 'OP155000888', received_from_clinic: 'Other Clinic', replaced_by_serial: 'N/A', created_at: '2026-11-17T16:00:00Z' }, { id: 2, request_id: 'F', received_serial: 'OP155000777', received_from_clinic: 'Some Clinic', replaced_by_serial: 'N/A', created_at: '2026-11-17T17:00:00Z' }];
    sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: t === 'clinic_replaced_stock' ? hist : [], error: null }) : () => q }); return q; };
    document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById('view-billing'); v.classList.add('on'); v.style.display = 'block'; for (let p = v.parentElement; p && p !== document.body; p = p.parentElement) { if (getComputedStyle(p).display === 'none') p.style.display = 'block'; } document.body.classList.add('app-on');
    APP.ui.rtsHistAt = 0; renderBillingTable(); await new Promise(r => setTimeout(r, 500));
    const panel = document.getElementById('rtsHistBillingPanel'), main = document.getElementById('billingTableBody').closest('.panel');
    o.panelAfterRecords = !!(panel && main && (main.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING));
    o.billingHist = document.getElementById('rtsHistBodyBilling').innerText.replace(/\s+/g, ' '); o.noSince = !/Since then/.test(document.body.innerText);
    return o;
  });
  ok(JSON.stringify(r.unfinished) === '[true,false,false]', 'only a stock unit still being worked on Taylor\'s Return to Stock line counts as unfinished: ' + JSON.stringify(r.unfinished));
  ok(!r.lines.some(l => /^OP155002634\|REFURB/.test(l)), 'the unit being worked (2634) is not exported as a REFURB service: ' + r.lines.join(' ; '));
  ok(r.lines.some(l => /^OP155002634\|RETURN TO STOCK\|Orlando Resorts Spine and Body/.test(l)), 'its Return to Stock line is exported under the clinic it came from');
  ok(r.lines.some(l => /^OP155000777\|REFURB/.test(l)), 'a finished stock service is exported as before');
  ok(r.panelAfterRecords, 'the Return to Stock history sits under All Billing Records in the Billing Log');
  ok(/OP155000888/.test(r.billingHist) && /OP155000777/.test(r.billingHist) && /Other Clinic/.test(r.billingHist), 'it lists the returns with where they came from: ' + r.billingHist.slice(0, 160));
  ok(r.noSince, 'no Since then text anywhere');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
