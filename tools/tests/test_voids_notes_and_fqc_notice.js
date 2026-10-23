// Isaac 2026-10-23: (1) the "in Final QC but not listed here" disclaimer is gone from the Final QC board; (2) a voided record's note is visible on Voids & Corrections (with the clinic).
// Real page; the server is stubbed with a void row and a Final QC list that includes a hidden (replacement-shipped) record; nothing is written. Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    window.toast = () => {}; document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.users = [{ user_id: 'u1', name: 'Isaac' }]; APP.session = { user_id: 'u1', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
    const mk = (id, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: "NY Disc Chiropractic", swid: 5, status, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, extra || {}), {});
    APP.data.service = [mk('SW-V001', 'waiting_replacement')];
    const voidRow = { void_id: 'v1', voided_at: '2026-10-23T18:27:13Z', voided_by: 'u1', entity_type: 'service_request', entity_id: 'SW-V001', reason_code: 'Other — see notes', notes: "already replaced <b>x</b>" };
    sb.from = (t) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: t === 'void_records' ? [voidRow] : [], error: null }).then(res, rej); return () => ch; } }); return ch; };
    await renderVoids();
    const head = Array.from(document.querySelectorAll('#voidTableBody')[0].closest('table').querySelectorAll('th')).map(x => x.textContent.trim());
    const cells = Array.from(document.querySelectorAll('#voidTableBody tr:first-child td')).map(x => x.textContent.trim());
    const html = document.querySelector('#voidTableBody').innerHTML;
    // the Final QC board: a pending record whose replacement already shipped used to trigger the disclaimer
    const hid = mk('SW-F001', 'pending_final_qc', { replacement_sn: 'OP155S99F99', work_done: 'REPLACEMENT' }); const shipped = mk('SW-F002', 'shipped', { app_sn: null, replacement_sn: 'OP155S99F99', outgoing_service_job_id: 'SW-F001', tracking_number: '1Z1' });
    APP.data.service = [hid, shipped]; finalQcCanFinalHere = true; finalQcCache = [mk('SW-F003', 'pending_final_qc')];
    renderFinalQcList();
    return { head, cells, escaped: !/<b>x<\/b>/.test(html), board: document.getElementById('finalQcList').textContent.replace(/\s+/g, ' ') };
  });
  await b.close();
  ok(r.head.includes('Notes') && r.head.includes('Clinic'), 'Voids table has Clinic and Notes columns: ' + r.head.join(' | '));
  ok(r.cells.some(c => /already replaced/.test(c)) && r.cells.includes('NY Disc Chiropractic'), 'the void note and clinic are shown: ' + JSON.stringify(r.cells));
  ok(r.escaped, 'the note is shown as plain text (no HTML injected)');
  ok(!/not listed here/.test(r.board), 'the Final QC board no longer shows the "not listed here" disclaimer');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
