// Renders the screens that used to scroll sideways with the real stylesheet and reports (and photographs) any horizontal overflow.
//   node tools/tests/shot_fit.js [file] [outDir]
const path = require('path'), fs = require('fs'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const out = process.argv[3] || 'c:/tmp/fit'; fs.mkdirSync(out, { recursive: true });
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const report = [];
  for (const W of [1280, 1440]) {
    const pg = await br.newPage({ viewport: { width: W, height: 900 } }); const errs = [];
    pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    await pg.evaluate(() => {
      const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none'; window.toast = () => {};
      APP.session = { user_id: 'u-a', name: 'Admin', role: 'admin', view_only: false, colorIdx: 0 };
      APP.data.users = [{ user_id: 'u-a', name: 'Admin', role: 'admin', active: true }, { user_id: 'u-b', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }, { user_id: 'u-t', name: 'Technician One', role: 'tech', active: true }];
      const mk = (id, sn, status, clinic, extra) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr Someone', swid: 12345, status, app_type: '100 S APP', checked_in_at: '2026-11-17T15:00:00Z', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S009999', voided: false }, {}), extra || {});
      APP.data.service = [mk('R1', 'OP155S000101', 'shipped', 'Restore Med Orthopedic and Sports Rehabilitation Center', { tracking: '1Z999AA10123456784', confirmed_shipped_at: '2026-11-18T14:00:00Z' }), mk('R2', 'OP155S000102', 'in_progress', 'Symmetry Chiropractic & Acupuncture of Greater Birmingham')];
      const al = (i, sn, type, by) => ({ alert_id: 'a' + i, app_sn: sn, app_type: type, clinic: 'Restore Med Orthopedic and Sports Rehabilitation Center', reason: 'REPLACING APP NOT HERE \u2014 clinic called, needs it before Friday', priority_set: 'Early AM Overnight', picked_up_by_id: by ? 'u-t' : null, picked_up_by: by ? 'Technician One' : '', resolved: false, timestamp: '2026-11-17T15:00:00Z', shipping_address: '1234 Long Street Name Boulevard, Suite 500, Birmingham, AL 35203', scheduled_date: '2026-11-19', cart_count: '' });
      APP.data.priorityAlerts = [al(1, 'OP155S000101', '100 S APP', false), al(2, 'OP155S000102', '100 S APP', true), al(3, '', '100 CART', false)];
      APP.data.priorityAlertsHistory = [{ alert_id: 'h1', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Symmetry Chiropractic & Acupuncture of Greater Birmingham', app_sn: 'OP155S000101', app_type: '100 S APP', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z' }, { alert_id: 'h2', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Clinic Cart', app_sn: '', app_type: '100 CART', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z', cart_tracking: '' }];
    });
    await pg.evaluate(() => {
      const base = { checked_in_at: '2026-11-17T15:00:00Z', doctor_name: 'Dr Someone Long Name', swid: 12345, app_type: '100 S APP', voided: false };
      const mk = (id, sn, status, clinic, extra) => Object.assign(mapServiceRow(Object.assign({}, base, { request_id: id, app_sn: sn, clinic_name: clinic, status }, (extra && extra.db) || {}), {}), (extra && extra.row) || {});
      APP.data.service = APP.data.service.concat([
        mk('B1', 'OP155S000201', 'shipped', 'Restore Med Orthopedic and Sports Rehabilitation Center', { db: { work_done: 'REFURB', replacement_sn: 'OP155S000299', qc_final: 'pass' }, row: { tracking: '1Z999AA10123456784', service_display_id: 'SW-2931', shock_reported: '340,000', shock_actual: '100%', technician: 'Technician One' } }),
        mk('B2', 'OP155S000202', 'shipped', 'Symmetry Chiropractic & Acupuncture of Greater Birmingham', { db: { work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S000298' }, row: { qc_final: 'pass', service_display_id: 'SW-2932', technician: 'Technician One' } }),
        mk('T1', 'OP155S000301', 'stocked', 'TRT Stock', { db: { work_done: 'RETURN TO STOCK', billing_hold: true } })
      ]);
      APP.data.service.forEach(r => { if (r.request_id === 'T1') { r.billing_hold = true; r.status = 'TRT Stock'; r.work_done = 'RETURN TO STOCK'; r.clinic = 'TRT Stock'; } });
      const rows = [{ id: 1, request_id: 'T1', received_serial: 'OP155S000301', received_from_clinic: 'Restore Med Orthopedic and Sports Rehabilitation Center', replaced_by_serial: 'OP155S000777', replaced_clinic: 'Restore Med Orthopedic and Sports Rehabilitation Center', created_at: '2026-11-17T16:00:00Z' }, { id: 2, request_id: null, received_serial: null, received_from_clinic: 'Symmetry Chiropractic & Acupuncture of Greater Birmingham', replaced_by_serial: 'OP155S000888', replaced_clinic: 'Symmetry Chiropractic & Acupuncture of Greater Birmingham', created_at: '2026-11-16T16:00:00Z' }];
      sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: rows, error: null }) : () => q }); return q; };
      window.api = async () => ({ rows: [] });
    });
    for (const [name, show, draw] of [
      ['rts', 'sub-rtsbill', async () => { document.querySelectorAll('.subview').forEach(v => v.classList.remove('on')); document.getElementById('sub-rtsbill').classList.add('on'); APP.session.role = 'admin'; await renderRtsBillTab(); }],
      ['history', 'view-history', () => { const rows = APP.data.service.filter(r => r.app_sn); APP.ui.hsRows = rows; APP.ui.hsShown = rows.length; APP.ui.hsIx = historyIndex(APP.data.service); const el = document.getElementById('historySheet'); if (el) el.innerHTML = historyTimelineHtml(rows, '', 0); }],
      ['billing', 'view-billing', () => { renderBillingTable(); }],
      ['important', 'view-cs', () => { renderImportantSpreadsheetTable(); renderImportantSpreadsheetHistoryTable(); }],
    ]) {
      await pg.evaluate(([show]) => { document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById(show); if (v) { v.classList.add('on'); v.style.display = 'block'; for (let p = v.parentElement; p && p !== document.body; p = p.parentElement) { if (getComputedStyle(p).display === 'none') p.style.display = 'block'; } document.body.classList.add('app-on'); } }, [show]);
      await pg.evaluate(draw); await pg.waitForTimeout(300);
      const m = await pg.evaluate((show) => [...document.querySelectorAll('#' + show + ' .tbl-wrap, #' + show + ' .hs-scroll')].map(w => ({ id: (w.querySelector('tbody') || {}).id || '', sw: w.scrollWidth, cw: w.clientWidth, over: w.scrollWidth > w.clientWidth + 1 })), show);
      report.push({ W, name, m });
      try { await pg.locator('#' + show).screenshot({ path: path.join(out, name + '_' + W + '.png') }); } catch (e) { report.push({ shotErr: e.message.slice(0, 100) }); }
    }
    if (errs.length) report.push({ W, errs });
    await pg.close();
  }
  console.log(JSON.stringify(report, null, 1)); await br.close();
})();
