// Isaac 2026-10-20: (1) one edit panel (clinic, doctor, email, SWID, serial, notes) behind a pencil on Needs Sorting / Ready Queue / TRT Stock rows, for admins and Ready Queue triagers;
// (2) Delete on a Waiting on Replacements row (admin) asks which of two things; both void through the existing Void flow, the second also clears the serial's open Important Spreadsheet entries.
// Real page, real user flags from the database, every write STUBBED and recorded (nothing reaches the database). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users }) => {
    const out = {}; const writes = []; window.toast = () => {}; window.confirm = () => true;
    const taylor = users.find(u => u.name === 'Taylor'), admin = users.find(u => u.role === 'admin' && u.active), plain = users.find(u => u.role === 'tech' && u.active && !u.can_triage_ready_queue);
    APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const mk = (id, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: "O'Dell & Sons Chiropractic", doctor_name: 'Dr. Jane', swid: 77001, status, work_done: status === 'waiting_replacement' ? 'REPAIR-SENT TO MTS' : 'REPAIR', app_type: '350 S APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day', check_in_notes: "it doesn't stop", tech_notes: "it doesn't stop", technician: status === 'waiting_replacement' ? users.find(u => u.role === 'tech' && u.active).user_id : null }, extra || {}), {});
    APP.data.service = [mk('SW-T001', 'checked_in'), mk('SW-T002', 'stocked'), mk('SW-T003', 'waiting_replacement'), mk('SW-T004', 'needs_sorting')];
    APP.data.customers = [{ swid: '77001', clinic: 'x', primary_doctor: 'Dr. Jane', email: 'old@clinic.com' }];
    APP.data.priorityAlerts = [{ alert_id: 'ALT-1', app_sn: 'OP155S99003', resolved: false, timestamp: '2026-10-20T10:00:00Z', created_by: 'Isaac' }, { alert_id: 'ALT-2', app_sn: 'OP155S99OTHER', resolved: false }];
    // recording stub: every write is logged, nothing is sent
    sb.from = (table) => { const rec = { table }; const ch = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve({ data: rec.single ? { swid: 77001 } : [{ request_id: 'SW-T001', alert_id: 'ALT-1', app_sn: 'OP155S99003', resolved: true }], error: null }).then(res, rej);
      return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; writes.push(rec); } if (k === 'maybeSingle') rec.single = true; if (k === 'eq') (rec.eq = rec.eq || []).push(a); return ch; };
    } }); return ch; };
    sb.rpc = () => Promise.resolve({ data: null, error: null });
    window.refreshServiceData = async () => {}; window.refreshCustomersData = async () => {}; window.refreshVoidsData = async () => {}; window.refreshPriorityAlerts = async () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    as(taylor); buildNav();
    // ---- pencils by person
    const pencils = () => ({
      ready: (() => { readyQueueCache = [APP.data.service[0]]; setSub(document.getElementById('stabReady'), 'sub-ready'); renderReadyQueueBody(); return document.querySelectorAll('#readyList [aria-label="Edit unit details"], #readyList button[onclick^="event.stopPropagation();openUnitEdit"]').length; })(),
      trt: (() => { try { renderTrtStockTab(); } catch (e) { return -1; } return document.querySelectorAll('#trtStockList [aria-label="Edit unit details"], [aria-label="Edit unit details"]').length; })(),
      waiting: (() => { renderWaitingReplacement(); return document.querySelectorAll('#otherWaitingJobs [aria-label="Edit unit details"], #waitingReplacementJobs [aria-label="Edit unit details"]').length; })(),
    });
    as(taylor); out.taylor = Object.assign(pencils(), { canEdit: canEditUnitDetails() });
    as(plain); out.plain = Object.assign(pencils(), { canEdit: canEditUnitDetails() }); out.plainDelete = (renderWaitingReplacement(), document.querySelectorAll('#otherWaitingJobs button[onclick^="openWaitDelete"], #waitingReplacementJobs button[onclick^="openWaitDelete"]').length);
    as(admin); out.adminDelete = (renderWaitingReplacement(), document.querySelectorAll('#otherWaitingJobs button[onclick^="openWaitDelete"], #waitingReplacementJobs button[onclick^="openWaitDelete"]').length);
    out.taylorDelete = (as(taylor), renderWaitingReplacement(), document.querySelectorAll('#otherWaitingJobs button[onclick^="openWaitDelete"], #waitingReplacementJobs button[onclick^="openWaitDelete"]').length);
    // ---- the panel prefill (decoded, email from the clinic record)
    as(taylor); openUnitEdit('SW-T001');
    out.pre = { clinic: document.getElementById('ueClinic').value, doctor: document.getElementById('ueDoctor').value, email: document.getElementById('ueEmail').value, swid: document.getElementById('ueSwid').value, sn: document.getElementById('ueSn').value, notes: document.getElementById('ueNotes').value, shown: document.getElementById('unitEditModal').classList.contains('show') };
    // ---- blocked inputs
    writes.length = 0; document.getElementById('ueEmail').value = 'not an email'; await saveUnitEdit(); out.badEmailWrites = writes.length;
    document.getElementById('ueEmail').value = 'new@clinic.com'; document.getElementById('ueSn').value = 'xyz'; await saveUnitEdit(); out.badSnWrites = writes.length;
    document.getElementById('ueSn').value = 'OP155S99001'; document.getElementById('ueClinic').value = ''; await saveUnitEdit(); out.noClinicWrites = writes.length;
    // ---- a real save
    document.getElementById('ueClinic').value = "Dr. Vance's Family Chiro"; document.getElementById('ueDoctor').value = 'Dr. Vance'; document.getElementById('ueEmail').value = 'new@clinic.com';
    document.getElementById('ueNotes').value = 'fixed note'; document.getElementById('ueSn').value = 'OP155S99777';
    writes.length = 0; await saveUnitEdit();
    out.save = writes.map(w => ({ t: w.table, op: w.op, p: w.payload }));
    // ---- a second unit: only the notes change -> no customer / billing / applicator writes
    openUnitEdit('SW-T004'); document.getElementById('ueNotes').value = 'only the note'; writes.length = 0; await saveUnitEdit();
    out.notesOnly = writes.map(w => w.table + ':' + w.op);
    // ---- delete choice
    as(admin); renderWaitingReplacement(); document.getElementById('ueRequestId').value = '';
    openWaitDelete('SW-T003'); out.wdShown = document.getElementById('waitDeleteModal').classList.contains('show');
    const voidFlow = async (alsoAlert) => {
      writes.length = 0; openWaitDelete('SW-T003'); waitDeleteChoose(alsoAlert);
      const res = { voidModalShown: document.getElementById('voidModal').classList.contains('show'), choiceModalClosed: !document.getElementById('waitDeleteModal').classList.contains('show') };
      document.getElementById('voidReason').value = document.getElementById('voidReason').options[1] ? document.getElementById('voidReason').options[1].value : 'duplicate'; document.getElementById('voidNotes').value = 'already replaced';
      document.getElementById('voidType').value = 'void'; await confirmVoid();
      res.writes = writes.map(w => w.table + ':' + w.op + (w.table === 'priority_alerts' ? ':' + JSON.stringify(w.eq || []) : ''));
      return res;
    };
    out.optA = await voidFlow(false); out.optB = await voidFlow(true);
    return out;
  }, { users });
  await b.close();
  ok(r.taylor.canEdit && r.taylor.ready >= 1 && r.taylor.waiting >= 1, 'Taylor can open the edit panel from Ready Queue rows (pencil or the Edit button) (' + r.taylor.ready + ') and Waiting rows (' + r.taylor.waiting + ')');
  ok(r.taylor.trt >= 1, 'Taylor sees the pencil on TRT Stock rows (' + r.taylor.trt + ')');
  ok(!r.plain.canEdit && r.plain.ready === 0 && r.plain.waiting === 0, 'a plain tech (no admin, no triage) sees no pencil');
  ok(r.adminDelete >= 1 && r.plainDelete === 0 && r.taylorDelete >= 1, 'Delete shows for admins (Taylor is an admin) and not for a plain tech');
  ok(r.pre.shown && r.pre.clinic === "O'Dell & Sons Chiropractic" && r.pre.doctor === 'Dr. Jane' && r.pre.email === 'old@clinic.com' && r.pre.swid === '77001' && r.pre.sn === 'OP155S99001' && r.pre.notes === "it doesn't stop", 'the panel opens filled in with real characters (no codes): ' + JSON.stringify(r.pre));
  ok(r.badEmailWrites === 0 && r.badSnWrites === 0 && r.noClinicWrites === 0, 'a bad email, a bad serial or an empty clinic is refused with no write');
  const sr = r.save.find(w => w.t === 'service_requests'), cu = r.save.find(w => w.t === 'customers'), bi = r.save.find(w => w.t === 'billing_entries'), ap = r.save.find(w => w.t === 'applicators');
  ok(sr && sr.op === 'update' && sr.p.clinic_name === "Dr. Vance's Family Chiro" && sr.p.doctor_name === 'Dr. Vance' && sr.p.app_sn === 'OP155S99777' && sr.p.check_in_notes === 'fixed note' && sr.p.tech_notes === 'fixed note' && !('swid' in sr.p), 'the unit is updated with exactly the edited fields (SWID untouched): ' + JSON.stringify(sr && sr.p));
  ok(cu && cu.op === 'update' && cu.p.email === 'new@clinic.com' && cu.p.doctor_name === 'Dr. Vance', 'doctor and email go to the clinic record: ' + JSON.stringify(cu && cu.p));
  ok(bi && bi.p.app_sn === 'OP155S99777' && Object.keys(bi.p).length === 1, 'a corrected serial also corrects the billing line serial, and nothing else on billing');
  ok(ap && ap.op === 'upsert', 'a new serial gets its applicator row (ignore-duplicates upsert)');
  ok(r.save.some(w => w.t === 'audit_log'), 'the change is written to the Audit Log');
  ok(!r.notesOnly.some(x => x.startsWith('customers') || x.startsWith('billing_entries') || x.startsWith('applicators')), 'editing only the note touches no clinic record, billing line or applicator: ' + r.notesOnly.join(', '));
  ok(r.wdShown, 'Delete opens a choice with two options');
  ok(r.optA.voidModalShown && r.optA.choiceModalClosed && r.optA.writes.some(w => w.startsWith('service_requests:update')) && !r.optA.writes.some(w => w.startsWith('priority_alerts')), '"Waiting list only": the record is voided, the Important Spreadsheet is NOT touched: ' + r.optA.writes.join(', '));
  ok(r.optB.writes.some(w => w.startsWith('service_requests:update')) && r.optB.writes.filter(w => w.startsWith('priority_alerts')).length >= 1 && !r.optB.writes.some(w => w.includes('OTHER')), '"Also Important Spreadsheet": voided AND that serial\'s open entry is cleared, and no other serial\'s: ' + r.optB.writes.join(', '));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
