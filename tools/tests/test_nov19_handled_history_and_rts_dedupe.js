// Isaac 2026-11-18 (fourth reply): handled history shows the job; Awaiting Original Return and Return to Stock history no longer repeat each other.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {};
    const mk = (id, sn, status, extra) => Object.assign(mapServiceRow(Object.assign({ request_id: id, app_sn: sn, clinic_name: 'Clinic ' + id, doctor_name: 'Dr', swid: 1, status, app_type: '100 APP', checked_in_at: '2026-11-17T15:00:00Z', voided: false }, (extra && extra.db) || {}), {}), (extra && extra.row) || {});
    APP.data.service = [
      mk('S1', 'OP155000101', 'shipped', { row: { confirmed_shipped_at: '2026-11-18T14:00:00Z', tracking: '1Z999' } }),
      mk('S2', 'OP155000102', 'shipped'),
      mk('T1', 'OP155000201', 'stocked', { db: { clinic_name: 'TRT Stock', work_done: 'RETURN TO STOCK' } }),   // Taylor check-in, replaced by a serial
      mk('T2', 'OP155000202', 'stocked', { db: { clinic_name: 'TRT Stock', work_done: 'RETURN TO STOCK' } })    // Taylor check-in, no replacement recorded
    ];
    // handled history with job details
    APP.data.priorityAlertsHistory = [{ alert_id: 'h1', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Clinic S1', app_sn: 'OP155000101', app_type: '100 APP', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z' },
      { alert_id: 'h2', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Clinic S2', app_sn: 'OP155000102', app_type: '100 APP', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z' },
      { alert_id: 'h3', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Gone', app_sn: 'OP155999999', app_type: '100 APP', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z' }];
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="impSpreadHistoryBody"></tbody></table><input id="impSpreadHistorySearch"><span id="impSpreadHistoryCount"></span>');
    renderImportantSpreadsheetHistoryBody({ body: 'impSpreadHistoryBody', search: 'impSpreadHistorySearch', count: 'impSpreadHistoryCount' });
    o.hist = [...document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayrow')].map(t => t.innerText.replace(/\s+/g, ' '));
    // return to stock history / awaiting original return
    const rows = [
      { id: 1, request_id: 'T1', received_serial: 'OP155000201', received_from_clinic: 'Clinic D', replaced_by_serial: 'OP155000777', replaced_clinic: 'Clinic D', created_at: '2026-11-17T16:00:00Z' },  // same unit as T1 -> shown in RTS history only
      { id: 2, request_id: null, received_serial: null, received_from_clinic: 'Clinic E', replaced_by_serial: 'OP155000888', replaced_clinic: 'Clinic E', created_at: '2026-11-16T16:00:00Z' }       // nothing in RTS history -> stays in Awaiting
    ];
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: rows, error: null }) : () => q }); return q; };
    await renderRtsHistory();
    o.rts = document.getElementById('rtsHistBody').innerText.replace(/\s+/g, ' '); o.aw = document.getElementById('replacedStockBody').innerText.replace(/\s+/g, ' '); o.awCount = document.getElementById('replacedStockCount').textContent;
    return o;
  });
  ok(/Shipped/.test(r.hist[0]) && /scanned out\s*(\d\d\/\d\d\/\d{4}|\d{4}-\d\d-\d\d)/i.test(r.hist[0]) && /1Z999/.test(r.hist[0]), 'handled history shows the job: shipped, scanned out date and tracking: ' + r.hist[0]);
  ok(/Passed Final QC/.test(r.hist[1]), 'a handled unit that passed but was not scanned reads Passed Final QC: ' + r.hist[1]);
  ok(/No job found/.test(r.hist[2]), 'a handled entry with no job says so');
  ok(/OP155000201/.test(r.rts) && /OP155000777/.test(r.rts), 'Return to Stock history shows the unit and what replaced it');
  ok(/OP155000202/.test(r.rts), 'a returned unit with no replacement recorded is still listed');
  ok(!/OP155000201|OP155000777/.test(r.aw), 'Awaiting Original Return no longer repeats a unit already in Return to Stock history');
  ok(/OP155000888/.test(r.aw) || /Clinic E/.test(r.aw), 'a row that is not in the history stays in Awaiting Original Return: ' + r.aw.slice(0, 120));
  ok(r.awCount === '1', 'the Awaiting count matches what is listed: ' + r.awCount);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
