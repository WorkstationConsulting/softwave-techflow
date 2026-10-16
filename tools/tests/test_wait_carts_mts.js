// Sent to MTS with a replacement serial and Waiting on Carts chosen: the replacement record is made in Waiting on Carts (not Final QC); not chosen = Final QC as before. Writes stubbed. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const toasts = []; window.toast = (m) => toasts.push(m); APP.cartsReady = true;
    APP.session = { user_id: 'u-1', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 }; APP.data.users = []; APP.data.applicators = [];
    APP.data.service = [mapServiceRow({ request_id: 'SW-STK1', app_sn: 'OP155S990002', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-10-05T16:00:00Z', voided: false }, {})];
    const run = async (wait) => {
      const cap = []; toasts.length = 0;
      sb.from = (tb) => { const rec = { tb, op: null, payload: null }; cap.push(rec);
        const chain = new Proxy(function () {}, { get(_, k) {
          if (k === 'maybeSingle') return () => Promise.resolve({ data: tb === 'applicators' ? { app_type: '100 APP' } : { clinic_name: 'ZZ TEST CLINIC', swid: 99999, doctor_name: 'Dr T', priority: 'overnight', checked_in_at: '2026-10-05T15:00:00Z', replacement_sn: 'OP155S990002', app_sn: 'OP155S990001', destination_clinic_name: null }, error: null });
          if (k === 'single') return () => Promise.resolve({ data: Object.assign({ request_id: 'SW-NEW1' }, rec.payload), error: null });
          if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej);
          return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } });
        return chain; };
      APP.data.service = APP.data.service.slice(0, 1);
      await mtsReplacementFulfillment('SW-MTS1', wait);
      return { ins: cap.filter(c => c.tb === 'service_requests' && c.op === 'insert').map(c => c.payload), bill: cap.filter(c => c.tb === 'billing_entries' && c.op === 'insert').map(c => c.payload), toasts: toasts.slice() };
    };
    return { normal: await run(false), waiting: await run(true) };
  });
  await b.close();
  ok(r.normal.ins.length === 1 && r.normal.ins[0].status === 'pending_final_qc', 'MTS, nothing chosen: replacement goes to Final QC as before');
  ok(r.waiting.ins.length === 1 && r.waiting.ins[0].status === 'waiting_carts' && !!r.waiting.ins[0].waiting_carts_at && r.waiting.ins[0].replacement_sn === 'OP155S990002', 'MTS, Waiting on Carts chosen: replacement is created in Waiting on Carts with the wait start');
  ok(r.waiting.bill.length === 1 && r.waiting.bill[0].billing_status === 'WAITING_FINAL_QC', 'its line is still the no-charge waiting line');
  ok(r.waiting.toasts.some(m => /is waiting on carts for ZZ TEST CLINIC/.test(m)), 'it says so in plain words: ' + JSON.stringify(r.waiting.toasts));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
