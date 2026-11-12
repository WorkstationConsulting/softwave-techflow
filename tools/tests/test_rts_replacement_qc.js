// Complete service on a clinic's RETURN TO STOCK job with a replacement serial: the replacement gets its own Final QC record under that serial
// (the same shape as the by-hand ad-hoc record), exactly once; no replacement serial = no record; the returned unit still completes if the record cannot be made.
// Database writes are STUBBED (staging shares the live database). Optional argv[2] = file to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const t = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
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
      const res = await api('complete_return_to_stock', { request_id: 'SW-RTS1', user: 'Isaac' });
      return { res: !!res, inserts: cap.filter(c => c.tb === 'service_requests' && c.op === 'insert').map(c => c.payload), toasts: toasts.slice(), audit: cap.filter(c => c.tb === 'audit_log').map(c => c.payload.action), billingInserts: cap.filter(c => c.tb === 'billing_entries' && c.op === 'insert').length, billingInsert: (cap.find(c => c.tb === 'billing_entries' && c.op === 'insert') || {}).payload, billingUpdates: cap.filter(c => c.tb === 'billing_entries' && c.op === 'update').map(c => c.payload), qc: cap.some(c => c.tb === 'qc_events') };
    };
    out.withRepl = await run('op155s990002', false);
    out.noRepl = await run('', false);
    out.alreadyThere = await run('OP155S990002', false, [mk('SW-HAND1', { app_sn: '', replacement_sn: 'OP155S990002', clinic_name: 'ZZ LAWSON TEST', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Pending Final QC', checked_in_at: '2026-10-06T18:00:00Z' })]);
    out.oldSameSerial = await run('OP155S990002', false, [mk('SW-OLD1', { app_sn: '', replacement_sn: 'OP155S990002', clinic_name: 'ZZ OTHER', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Shipped', checked_in_at: '2026-01-01T18:00:00Z' })]);
    out.insertFails = await run('OP155S990002', true);
    out.differentClinic = await run('OP155S990002', false, [], { name: 'ZZ OTHER DEST', swid: 88888, doc: 'Dr Other' });
    out.differentClinicNoSwid = await run('OP155S990002', false, [], { name: 'ZZ NEW DEST', swid: null, doc: null });
    return out;
  }, users);
  const w = r.withRepl, ins = w.inserts[0] || {};
  ok(w.res && w.inserts.length === 1, 'with a replacement serial: the clinic job completes AND exactly one replacement record is made');
  ok(ins.status === 'pending_final_qc' && ins.work_done === 'REPLACEMENT FOR APP NOT HERE' && ins.replacement_sn === 'OP155S990002' && ins.app_sn === null, 'it is a Pending Final QC "Replacement for app not here" record under the replacement serial (upper-cased): ' + JSON.stringify({ s: ins.status, w: ins.work_done, r: ins.replacement_sn, a: ins.app_sn }));
  ok(ins.clinic_name === 'ZZ LAWSON TEST' && ins.swid === 99999 && ins.doctor_name === 'Dr Test' && ins.priority === 'overnight', 'it carries the clinic, SWID, doctor and priority of the returned unit\'s job');
  ok(ins.outgoing_service_job_id === 'SW-STK1' && ins.app_type === '100 APP', 'it links to the stock unit\'s own job and takes the unit\'s app type: ' + JSON.stringify({ o: ins.outgoing_service_job_id, t: ins.app_type }));
  ok(ins.outcome === 'exchange' && ins.shipment_context === 'REPLACING_APP_NOT_HERE' && ins.entry_source === 'ad_hoc' && ins.customer_fulfillment === 'NEW_APP', 'same outcome / context / source as the record staff make by hand');
  // Isaac 2026-10-07: the replacement is fulfillment, not a second charge. Its billing line is made now as "waiting" (never READY), so passing Final QC cannot add a charge;
  // the clinic's own row is the billable one (customer service, with both serials).
  ok(w.billingInserts === 1 && w.billingInsert && w.billingInsert.billing_status === 'WAITING_FINAL_QC' && w.billingInsert.final_qc_status === 'PENDING' && w.billingInsert.billing_status !== 'READY' && w.billingInsert.replacement_sn === 'OP155S990002', 'the replacement gets a no-charge billing line (waiting, never READY): ' + JSON.stringify(w.billingInsert && { s: w.billingInsert.billing_status, q: w.billingInsert.final_qc_status }));
  ok(w.billingUpdates.some(u => u.billing_type === 'CUSTOMER_SERVICE' && String(u.replacement_sn).toUpperCase() === 'OP155S990002'), "the clinic's own return-to-stock row is billable (customer service) and names the replacement: " + JSON.stringify(w.billingUpdates.map(u => u.billing_type)));
  ok(!w.qc, 'no QC row is written here');
  ok(w.toasts.some(m => /OP155S990002 sent to Final QC for ZZ LAWSON TEST/.test(m)), 'it tells the person: ' + JSON.stringify(w.toasts));
  ok(r.noRepl.res && r.noRepl.inserts.length === 0, 'no replacement serial: nothing extra is created');
  ok(r.alreadyThere.res && r.alreadyThere.inserts.length === 0, 'a record staff already made by hand for this serial is not duplicated');
  ok(r.oldSameSerial.inserts.length === 1, 'an old record for the same serial from months ago, for a different clinic, does not block it');
  ok(r.insertFails.res && r.insertFails.toasts.some(m => /Add it by hand/.test(m)), 'if the record cannot be made, the return to stock still completes and the person is told what to do by hand: ' + JSON.stringify(r.insertFails.toasts));
  const dc = r.differentClinic.inserts[0] || {}, dn = r.differentClinicNoSwid.inserts[0] || {};
  ok(dc.clinic_name === 'ZZ OTHER DEST' && dc.swid === 88888 && dc.doctor_name === 'Dr Other', 'Outgoing unit goes to a DIFFERENT clinic: the replacement record is for that clinic, with its SWID and doctor: ' + JSON.stringify({ c: dc.clinic_name, s: dc.swid, d: dc.doctor_name }));
  ok(dn.clinic_name === 'ZZ NEW DEST' && dn.swid === 1, 'a destination clinic with no SWID on file uses the unlogged placeholder (SWID 1), never the old clinic\'s SWID: ' + JSON.stringify({ c: dn.clinic_name, s: dn.swid }));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
