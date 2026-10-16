// Rule (Isaac 2026-10-05): plain TRT Stock work never goes to Final QC and is billed when the tech finishes it. Real api('complete_internal_stock'), stand-in database.
const fs = require('fs'), path = require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
const file = path.resolve(__dirname, 'design/index_head_internal.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1200, height: 800 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1800);
  const results = await pg.evaluate(async () => {
    APP.session = { user_id: 'u1', name: 'Isaac', role: 'admin' };
    const out = {};
    for (const work of ['REFURB', 'REPAIR-REFURB', 'REPAIR', 'CHECKED/CLEANED']) {
      const writes = [], toasts = [];
      const row = { request_id: 'SW-ZI1', app_sn: 'OP155S990011', clinic: 'TRT Stock', status: 'In Progress', work_done: work, voided: false };
      APP.data.service = [row];
      window.toast = (m) => toasts.push(m);
      window.refreshServiceData = async () => {}; window.advanceStockCondition = () => {};
      sb.from = (table) => {
        const st = { table, op: null, payload: null };
        const o = { update(p) { st.op = 'update'; st.payload = p; return o; }, insert(p) { st.op = 'insert'; st.payload = p; return o; }, select() { return o; }, eq() { return o; }, is() { return o; }, upsert(p) { st.op = 'upsert'; return o; },
          then(res, rej) { writes.push(JSON.parse(JSON.stringify(st)));
            // the billing line already exists (the stock trigger made it): a second insert is a duplicate
            if (table === 'billing_entries' && st.op === 'insert') return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }).then(res, rej);
            return Promise.resolve({ data: st.op === 'update' ? [Object.assign({ request_id: 'SW-ZI1', app_sn: 'OP155S990011' }, st.payload || {})] : [], error: null }).then(res, rej); } };
        return o;
      };
      await api('complete_internal_stock', { request_id: 'SW-ZI1', work_done: work, app_type: '500 S APP', shock_actual: '50%', shock_outgoing: '100%', el_pos: '1', electrode_serial: 'N/A', ref_drive_110: '1', ref_drive_1116: '1', parts_replaced: '', tech_notes: 'test' });
      const upd = writes.find(w => w.table === 'service_requests' && w.op === 'update');
      out[work] = { status: upd && upd.payload.status, clinic: upd && upd.payload.clinic_name, billingTried: writes.some(w => w.table === 'billing_entries' && w.op === 'insert'), toasts };
    }
    return out;
  });
  for (const [work, r] of Object.entries(results)) {
    ok(r.status === 'stocked' && r.clinic === 'TRT Stock', work + ': goes straight into TRT Stock (status ' + r.status + '), not to Final QC');
    ok(r.billingTried, work + ': the billing line is written when the tech finishes');
    ok(!r.toasts.some(m => /billing entry failed/i.test(m)), work + ': an already-existing line (made by the stock trigger) is not shown as an error');
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
