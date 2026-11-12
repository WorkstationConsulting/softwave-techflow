// Waiting on Carts on Complete service (Return to Stock) with a replacement serial: the returned unit completes exactly as before; the REPLACEMENT record is made in Waiting on Carts (not Final QC) only when asked. Writes stubbed. Optional argv[2] = file.
// (the same shape as the by-hand ad-hoc record), exactly once; no replacement serial = no record; the returned unit still completes if the record cannot be made.
// Database writes are STUBBED (staging shares the live database). Optional argv[2] = file to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async (users) => {
    const out = {}; const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 }; (APP.data.users.find(u => u.user_id === APP.session.user_id) || {}).can_triage_ready_queue = true; // Return to Stock is the check-in desk only: run as that account
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    window.refreshServiceData = async () => {}; window.advanceStockCondition = () => {}; const toasts = []; window.toast = (m) => toasts.push(m);
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990001', clinic_name: 'ZZ LAWSON TEST', swid: 99999, status: 'in_progress', technician: me.user_id, work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: '2026-10-05T15:00:00Z', voided: false, priority: 'overnight' }, {}), o);
    const stockJob = mk('SW-STK1', { app_sn: 'OP155S990002', clinic_name: 'ZZ LAWSON TEST', status: 'Shipped', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-10-05T16:00:00Z' });
    APP.data.service = [mk('SW-RTS1'), stockJob];
    const run = async (replSn, failInsert, extraRows, dest) => {
      const cap = []; APP.data.service = [mk('SW-RTS1'), stockJob].concat(extraRows || []); toasts.length = 0;
      sb.from = (tb) => { const rec = { tb, op: null, payload: null }; cap.push(rec);
        const chain = new Proxy(function () {}, { get(_, k) {
          if (k === 'maybeSingle') return () => Promise.resolve({ data: tb === 'applicators' ? { app_type: '100 APP' } : { clinic_name: 'ZZ LAWSON TEST', tech_notes: 'note', replacement_sn: replSn, app_sn: 'OP155S990001', swid: 99999, doctor_name: 'Dr Test', priority: 'overnight', checked_in_at: '2026-10-05T15:00:00Z', destination_clinic_name: dest ? dest.name : null, destination_swid: dest ? dest.swid : null, destination_doctor: dest ? dest.doc : null }, error: null });
          if (k === 'single') return () => Promise.resolve(failInsert ? { data: null, error: { message: 'boom' } } : { data: Object.assign({ request_id: 'SW-NEW1' }, rec.payload), error: null });
          if (k === 'then') return (res2, rej) => Promise.resolve({ data: rec.op === 'update' ? [{ app_sn: 'OP155S990001', app_type: '100 APP' }] : (tb === 'billing_entries' ? [{ billing_id: 1 }] : []), error: null }).then(res2, rej);
          return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } });
        return chain; };
      const res = await api('complete_return_to_stock', { request_id: 'SW-RTS1', user: 'Isaac', wait_carts: !!window.__W });
      return { res: !!res, inserts: cap.filter(c => c.tb === 'service_requests' && c.op === 'insert').map(c => c.payload), toasts: toasts.slice(), audit: cap.filter(c => c.tb === 'audit_log').map(c => c.payload.action), billingInserts: cap.filter(c => c.tb === 'billing_entries' && c.op === 'insert').length, billingInsert: (cap.find(c => c.tb === 'billing_entries' && c.op === 'insert') || {}).payload, billingUpdates: cap.filter(c => c.tb === 'billing_entries' && c.op === 'update').map(c => c.payload), qc: cap.some(c => c.tb === 'qc_events') };
    };
    APP.cartsReady = true;
    window.__W = false; out.normal = await run('op155s990002', false);
    window.__W = true;  out.waiting = await run('op155s990002', false);
    window.__W = true;  out.waitingNoSerial = await run('', false);
    window.__W = true;  APP.cartsReady = false; out.waitingNotReady = await run('op155s990002', false);
    window.__W = true;  APP.cartsReady = true; out.waitingDup = await run('OP155S990002', false, [mk('SW-HAND1', { app_sn: '', replacement_sn: 'OP155S990002', clinic_name: 'ZZ LAWSON TEST', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Waiting for Carts', checked_in_at: '2026-10-05T16:30:00Z' })]);
    return out;
  }, users);
  const ins = (x) => (x.inserts[0] || {});
  ok(r.normal.res && ins(r.normal).status === 'pending_final_qc', 'no Waiting on Carts chosen: the replacement goes to Final QC exactly as before');
  ok(r.waiting.res && r.waiting.inserts.length === 1 && ins(r.waiting).status === 'waiting_carts' && !!ins(r.waiting).waiting_carts_at && !!ins(r.waiting).waiting_carts_by, 'Waiting on Carts chosen: the returned unit completes and ONE replacement record is made in Waiting on Carts, with the wait start and who: ' + JSON.stringify({ s: ins(r.waiting).status, at: ins(r.waiting).waiting_carts_at }));
  ok(ins(r.waiting).work_done === 'REPLACEMENT FOR APP NOT HERE' && ins(r.waiting).replacement_sn === 'OP155S990002' && ins(r.waiting).app_sn === null && ins(r.waiting).clinic_name === 'ZZ LAWSON TEST' && !!ins(r.waiting).work_completed_at, 'it is the same replacement record as ever (same serial, clinic, work), only its status differs');
  ok(r.waiting.billingInserts === 1 && r.waiting.billingInsert.billing_status === 'WAITING_FINAL_QC' && r.waiting.billingInsert.billing_status !== 'READY', 'its billing line is still the no-charge WAITING line (never READY): no second charge');
  ok(r.waiting.billingUpdates.some(u => u.billing_type === 'CUSTOMER_SERVICE'), "the clinic's own row is still billed the same way");
  ok(r.waiting.toasts.some(m => /OP155S990002 is waiting on carts for ZZ LAWSON TEST/.test(m)), 'it tells the person in plain words: ' + JSON.stringify(r.waiting.toasts));
  ok(r.waiting.audit.some(a => /waiting on carts/i.test(a)), 'it is written to the Audit Log: ' + JSON.stringify(r.waiting.audit));
  ok(r.waitingNoSerial.res && r.waitingNoSerial.inserts.length === 0, 'no replacement serial: nothing extra is made, even if Waiting on Carts was pressed');
  ok(r.waitingNotReady.res && ins(r.waitingNotReady).status === 'pending_final_qc', 'Waiting on Carts not available on this database: it falls back to Final QC, not a broken status');
  ok(r.waitingDup.res && r.waitingDup.inserts.length === 0, 'a replacement already waiting on carts for this serial is not duplicated');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
