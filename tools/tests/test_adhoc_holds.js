// Isaac 2026-10-20, Ad-Hoc form. Rules:
//  (1) typing the serial of a unit that is sitting somewhere says WHERE and shows the click path (Held Units -> Credit Hold -> search SN / clinic -> add to Active Jobs, and the same for every other place);
//  (2) a unit on Credit Hold: Save/Create asks first. Continue adds it to the person's Active Jobs (status In Progress, technician = them). Cancel changes nothing and clears the form;
//  (3) a Refurb / Repair+Refurb shows an El_Pos box and cannot be sent to Final QC without it; a typed El_Pos is saved.
// Real page and real account flags; every server call is STUBBED and recorded (nothing is written). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async ({ users }) => {
    const out = {}; const calls = []; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.confirm = () => true;
    const tech = users.find(u => u.role === 'tech' && u.active), other = users.filter(u => u.role === 'tech' && u.active)[1];
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    APP.session = { user_id: tech.user_id, name: tech.name, initials: tech.initials, role: 'tech', colorIdx: 0 };
    const mk = (id, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: 'Northwestern Medicine', swid: 77001, status, work_done: '', app_type: '350 S APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, extra || {}), {});
    const statuses = { 'SW-H001': 'credit_hold', 'SW-H002': 'out_of_order', 'SW-H003': 'needs_sorting', 'SW-H004': 'pending_final_qc', 'SW-H005': 'waiting_carts', 'SW-H006': 'stocked' };
    APP.data.service = Object.keys(statuses).map(id => mk(id, statuses[id]));
    APP.data.service.push(mk('SW-H007', 'in_progress', { technician: other.user_id }));
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    // recording stubs: nothing leaves the page
    sb.from = () => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ id: 1, request_id: 'x' }], error: null }).then(res, rej); return () => ch; } }); return ch; };
    window.api = async (action, p) => { calls.push({ action, p }); return APP.data.service.find(x => x.request_id === (p && p.request_id)) || {}; };
    window.refreshServiceData = async () => {}; window.renderActiveJobs = () => {}; window.renderMyHistory = () => {};
    { const sel = document.getElementById('quWorkDone'); for (const v of ['REPAIR', 'REFURB', 'REPAIR-REFURB']) if (!Array.from(sel.options).some(o => o.value === v)) sel.add(new Option(v, v)); }   // the real list is loaded from the database at runtime
    const notice = async (sn) => { const e = document.getElementById('ahSn'); e.value = sn; doAhLookup(); return document.getElementById('ahLookupNotice').textContent.replace(/\s+/g, ' '); };
    out.notice = {};
    for (const [id, label] of [['SW-H001', 'Credit Hold'], ['SW-H002', 'Out of Order'], ['SW-H003', 'Needs Sorting'], ['SW-H004', 'Pending Final QC'], ['SW-H005', 'Waiting for Carts'], ['SW-H007', 'In Progress (other tech)']]) out.notice[label] = await notice(APP.data.service.find(x => x.request_id === id).app_sn);
    out.stockNotice = await notice(APP.data.service.find(x => x.request_id === 'SW-H006').app_sn);
    // ---- Credit Hold: prompt, Cancel
    await notice(APP.data.service.find(x => x.request_id === 'SW-H001').app_sn);
    document.getElementById('ahType').value = '350 S APP'; document.getElementById('quWorkDone').value = 'REPAIR';
    calls.length = 0; await saveQuickUpdate(false);
    out.promptShown = document.getElementById('creditHoldAdHocModal').classList.contains('show'); out.callsBeforeChoice = calls.length; out.promptText = document.getElementById('chAdHocText').textContent;
    creditHoldAdHocCancel();
    out.cancel = { modalClosed: !document.getElementById('creditHoldAdHocModal').classList.contains('show'), snCleared: document.getElementById('ahSn').value === '', calls: calls.length };
    // ---- Credit Hold: Continue
    await notice(APP.data.service.find(x => x.request_id === 'SW-H001').app_sn);
    document.getElementById('ahType').value = '350 S APP'; document.getElementById('quWorkDone').value = 'REPAIR';
    calls.length = 0; await saveQuickUpdate(false);
    creditHoldAdHocContinue(); await new Promise(r => setTimeout(r, 300));
    const upd = calls.find(c => c.action === 'update_status' && c.p.request_id === 'SW-H001');
    out.cont = upd ? { status: upd.p.status, technician: upd.p.technician, tid: upd.p.technician_id } : null; out.techName = tech.name; out.techId = tech.user_id;
    // ---- a unit that is NOT on credit hold (Out of Order): Save Update neither prompts nor claims (Isaac 2026-10-09 rule kept)
    await notice(APP.data.service.find(x => x.request_id === 'SW-H002').app_sn);
    document.getElementById('ahType').value = '350 S APP'; document.getElementById('quWorkDone').value = 'REPAIR';
    calls.length = 0; await saveQuickUpdate(false);
    const upd2 = calls.find(c => c.action === 'update_status' && c.p.request_id === 'SW-H002');
    out.ooo = { prompted: document.getElementById('creditHoldAdHocModal').classList.contains('show'), claimed: !!(upd2 && (upd2.p.technician || upd2.p.status === 'In Progress')) };
    // ---- El_Pos
    document.getElementById('quWorkDone').value = ''; toggleWorkFields(); out.elHiddenForNone = document.getElementById('quElPosWrap').style.display === 'none';
    document.getElementById('quWorkDone').value = 'REFURB'; toggleWorkFields(); out.elShownRefurb = document.getElementById('quElPosWrap').style.display !== 'none';
    document.getElementById('quWorkDone').value = 'REPAIR-REFURB'; toggleWorkFields(); out.elShownRR = document.getElementById('quElPosWrap').style.display !== 'none';
    document.getElementById('quWorkDone').value = 'REPAIR'; toggleWorkFields(); out.elHiddenRepair = document.getElementById('quElPosWrap').style.display === 'none';
    await notice(APP.data.service.find(x => x.request_id === 'SW-H003').app_sn);   // Needs Sorting: a plain matched job
    document.getElementById('ahType').value = '350 S APP'; document.getElementById('quWorkDone').value = 'REFURB'; toggleWorkFields(); document.getElementById('quElPos').value = '';
    calls.length = 0; toasts.length = 0; await saveQuickUpdate(true);
    out.elBlocked = { calls: calls.filter(c => c.action === 'update_status').length, toast: toasts.join(' | ') };
    document.getElementById('quElPos').value = '21 000x'; document.getElementById('quElPos').dispatchEvent(new Event('input')); out.elDigitsOnly = document.getElementById('quElPos').value;
    calls.length = 0; await saveQuickUpdate(false);
    const upd3 = calls.find(c => c.action === 'update_status');
    out.elSaved = upd3 ? upd3.p.el_pos : null;
    return out;
  }, { users });
  await b.close();
  const n = r.notice;
  ok(/Credit Hold/.test(n['Credit Hold']) && /Held Units → Credit Hold → search SN \/ clinic → add to Active Jobs/.test(n['Credit Hold']), 'Credit Hold says where it is and the path: "' + n['Credit Hold'].slice(0, 190) + '"');
  ok(/Out of Order/.test(n['Out of Order']) && /Held Units → Out of Order/.test(n['Out of Order']), 'Out of Order gets its path too');
  ok(/Needs Sorting/.test(n['Needs Sorting']) && /Held Units → Needs Sorting/.test(n['Needs Sorting']), 'Needs Sorting gets its path');
  ok(/Final QC/.test(n['Pending Final QC']) && /Leithan/.test(n['Pending Final QC']), 'a unit in Final QC says so');
  ok(/Waiting on Carts/.test(n['Waiting for Carts']) && /Active Jobs/.test(n['Waiting for Carts']), 'a unit waiting on carts says so, with the way back to Active Jobs');
  ok(/already open/.test(n['In Progress (other tech)']) && /Find it/.test(n['In Progress (other tech)']), 'another tech\'s open job says where and how to find it');
  ok(/TRT Stock/.test(r.stockNotice), 'a TRT Stock unit still gets the TRT Stock message: "' + r.stockNotice.slice(0, 110) + '"');
  ok(r.promptShown && r.callsBeforeChoice === 0 && /credit hold/i.test(r.promptText) && /Confirm before proceeding/.test(r.promptText), 'saving a Credit Hold unit asks first and writes nothing yet: "' + r.promptText + '"');
  ok(r.cancel.modalClosed && r.cancel.snCleared && r.cancel.calls === 0, 'Cancel closes the prompt, clears the form and changes nothing');
  ok(r.cont && r.cont.status === 'In Progress' && r.cont.technician === r.techName && r.cont.tid === r.techId, 'Continue adds it to my Active Jobs (status In Progress, technician me): ' + JSON.stringify(r.cont));
  ok(!r.ooo.prompted && !r.ooo.claimed, 'a unit that is not on Credit Hold is not prompted and Save Update still does not claim it');
  ok(r.elHiddenForNone && r.elShownRefurb && r.elShownRR && r.elHiddenRepair, 'the El_Pos box shows for Refurb and Repair+Refurb only');
  ok(r.elBlocked.calls === 0 && /El_Pos is required/.test(r.elBlocked.toast), 'a Refurb cannot be sent to Final QC without El_Pos: "' + r.elBlocked.toast + '"');
  ok(r.elDigitsOnly === '21000', 'El_Pos accepts digits only ("21 000x" becomes ' + r.elDigitsOnly + ')');
  ok(r.elSaved === '21000', 'a typed El_Pos is sent with the save: ' + r.elSaved);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
