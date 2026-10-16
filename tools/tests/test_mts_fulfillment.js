// Sent to MTS with a replacement serial (Isaac 2026-10-07): the clinic's own billing line stays billable and names the replacement; the replacement goes to Final QC under the clinic with NO new charge;
// a job with no replacement serial changes nothing; never twice. The jobs already at MTS are not touched (nothing here reads them). Writes are STUBBED. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(m);
    APP.session = { user_id: 'u1', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990011', clinic_name: 'ZZ MTS CLINIC', swid: 99999, status: 'to_mts', technician: 'u1', work_done: 'REPAIR-SENT TO MTS', app_type: '100 S APP', checked_in_at: '2026-10-07T15:00:00Z', voided: false, priority: 'overnight' }, {}), o);
    const stock = mk('SW-STK2', { app_sn: 'OP155S990012', status: 'Shipped', work_done: 'CHECKED/CLEANED', clinic_name: 'TRT Stock' });
    const run = async (rawRepl, extraRows) => {
      const cap = []; APP.data.service = [mk('SW-MTS1'), stock].concat(extraRows || []); toasts.length = 0;
      sb.from = (tb) => { const rec = { tb, op: null, payload: null, f: [] }; cap.push(rec);
        const chain = new Proxy(function () {}, { get(_, k) {
          if (k === 'maybeSingle') return () => Promise.resolve({ data: tb === 'applicators' ? { app_type: '100 S APP' } : { clinic_name: 'ZZ MTS CLINIC', swid: 99999, doctor_name: 'Dr M', priority: 'overnight', checked_in_at: '2026-10-07T15:00:00Z', replacement_sn: rawRepl, app_sn: 'OP155S990011', destination_clinic_name: null, destination_swid: null, destination_doctor: null }, error: null });
          if (k === 'single') return () => Promise.resolve({ data: Object.assign({ request_id: 'SW-NEWM' }, rec.payload), error: null });
          if (k === 'then') return (res2, rej) => Promise.resolve({ data: [], error: null }).then(res2, rej);
          return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } else rec.f.push([k, a]); return chain; }; } });
        return chain; };
      await mtsReplacementFulfillment('SW-MTS1');
      return { rec: cap.filter(c => c.tb === 'service_requests' && c.op === 'insert').map(c => c.payload), bill: cap.filter(c => c.tb === 'billing_entries').map(c => ({ op: c.op, p: c.payload, f: c.f })), toasts: toasts.slice() };
    };
    out.withRepl = await run('OP155S990012');
    out.noRepl = await run(null);
    out.already = await run('OP155S990012', [mk('SW-HAND2', { app_sn: '', replacement_sn: 'OP155S990012', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Pending Final QC', checked_in_at: '2026-10-07T16:00:00Z' })]);
    return out;
  });
  const w = r.withRepl, rec = w.rec[0] || {}, ins = (w.bill.find(x => x.op === 'insert') || {}).p || {}, upd = (w.bill.find(x => x.op === 'update') || {});
  ok(w.rec.length === 1 && rec.status === 'pending_final_qc' && rec.replacement_sn === 'OP155S990012' && rec.clinic_name === 'ZZ MTS CLINIC' && rec.work_done === 'REPLACEMENT FOR APP NOT HERE', 'a job sent to MTS with a replacement serial gets exactly one Final QC record, under the clinic, under the replacement serial');
  ok(/fulfillment only/.test(rec.tech_notes || '') && /MTS unit OP155S990011/.test(rec.tech_notes || ''), 'its note says it is fulfillment only and names the clinic unit at MTS: ' + (rec.tech_notes || ''));
  ok(ins.billing_status === 'WAITING_FINAL_QC' && ins.billing_status !== 'READY' && ins.final_qc_status === 'PENDING', 'it gets a no-charge billing line (waiting, never READY), so passing Final QC cannot add a charge');
  ok(upd.p && upd.p.replacement_sn === 'OP155S990012' && upd.f.some(x => x[0] === 'is' && x[1][0] === 'replacement_sn'), "the clinic's own billing line is given the Replacement SN, only if it had none");
  ok(!w.bill.some(x => x.p && x.p.billing_type === 'CUSTOMER_SERVICE' && x.op === 'insert'), 'no new customer service charge is made');
  ok(w.toasts.some(m => /OP155S990012 sent to Final QC for ZZ MTS CLINIC/.test(m)), 'it tells the person: ' + JSON.stringify(w.toasts));
  ok(r.noRepl.rec.length === 0 && r.noRepl.bill.length === 0, 'a job sent to MTS with no replacement serial: nothing is created or changed');
  ok(r.already.rec.length === 0, 'a Final QC record already made by hand for that serial is not duplicated');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
