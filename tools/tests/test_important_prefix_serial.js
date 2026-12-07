// A prefix such as OP155S is not a serial: a HERE entry needs the full serial, prefixes stay out of the serial list, and Claim is greyed once the unit is in Final QC (12/07/2026).
// Made-up data; every database call is blocked. Run: node tools/tests/test_important_prefix_serial.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = { toasts: [], calls: [] };
    window.toast = m => o.toasts.push(String(m)); window.api = async (n) => { o.calls.push(n); return null; };
    APP.session = { user_id: 'u', name: 'Ada', role: 'admin' };
    const set = (id, v) => { document.getElementById(id).value = v; };
    const run = async (sn, here, reason, type) => { o.toasts.length = 0; o.calls.length = 0; set('prClinic', 'Zz Clinic'); set('prSn', sn); set('prType', type || '500 S APP'); set('prReasonType', reason); set('prHere', here); await submitPriority(); return { t: o.toasts.slice(), c: o.calls.slice() }; };
    o.prefixHere = await run('OP155S', 'yes', 'HERE');
    o.prefixUnanswered = await run('OP155', '', 'HERE');
    o.prefixNotHere = await run('OP155S', 'no', 'REPLACING APP NOT HERE');
    o.cart = await run('', '', 'CARTS', 'S CART');
    // an entry whose unit is in Final QC can still be claimed (Isaac 12/07)
    const base = { request_id: 'J', app_sn: 'OP155S990011', clinic: 'Zz Clinic', status: 'Pending Final QC', work_done: 'REFURB', technician: 'Cal', date: '2026-12-02', created_at: '2026-12-02T19:00:00+00:00', checked_in_at: '2026-12-02T19:00:00+00:00' };
    APP.data.service = [base];
    const qc = { alert_id: 'q', timestamp: '2026-12-02T17:00:00+00:00', clinic: 'Zz Clinic', app_sn: 'OP155S990011', app_type: '500 S APP', reason: 'HERE', priority_set: 'Overnight' };
    APP.data.priorityAlerts = [qc]; o.status = importantStatus(qc);
    o.toasts.length = 0; o.calls.length = 0; await pickUpPriorityAlert('q'); o.claimQc = o.calls.slice();
    // auto-assign to whoever completed the job
    APP.data.users = [{ user_id: 'u-cal', name: 'Cal', role: 'tech' }];
    const written = []; const wr = window.withRetry, rf = window.refreshPriorityAlerts;
    window.withRetry = async (fn) => { try { fn(); } catch (e) {} written.push('write'); return { error: null }; }; window.refreshPriorityAlerts = async () => {};
    await importantAutoAssignFinalQc(qc); o.autoWrites = written.length;
    await importantAutoAssignFinalQc(Object.assign({}, qc, { picked_up_by_id: 'x' })); o.autoWritesAssigned = written.length;
    APP.data.service = [Object.assign({}, base, { status: 'In Progress' })]; await importantAutoAssignFinalQc(qc); o.autoWritesNotQc = written.length;
    window.withRetry = wr; window.refreshPriorityAlerts = rf;
    // HERE entry with a prefix and no job under that exact clinic name: the Ready Queue pick opens, no blank job is made
    const rq = (id, sn, clinic, at) => Object.assign({}, base, { request_id: id, app_sn: sn, clinic, status: 'Checked In', work_done: '', technician: '', checked_in_at: at });
    APP.data.service = [rq('R1', 'OP155S990021', 'Other Place', '2026-12-05T15:00:00+00:00'), rq('R2', 'OP155S990022', 'In Motion Chiro', '2026-12-01T15:00:00+00:00')];
    const here = { alert_id: 'h', timestamp: '2026-12-07T15:00:00+00:00', clinic: 'In Motion Chiropractic', app_sn: 'OP155S', app_type: '500 S APP', reason: 'HERE', priority_set: 'Overnight' };
    APP.data.priorityAlerts = [here]; o.calls.length = 0;
    o.isHere = importantIsHereEntry(here); o.isHereNot = importantIsHereEntry(Object.assign({}, here, { reason: 'REPLACING APP NOT HERE' }));
    await importantAddToActive('h', false);
    o.pickerOpen = !!document.getElementById('importantPickBg'); o.noCheckIn = !o.calls.includes('check_in');
    o.pickerFirst = (document.querySelector('#impPickBody tr .mono') || {}).textContent; o.pickerRows = document.querySelectorAll('#impPickBody tr').length;
    const linked = []; const lj = window.importantLinkJob, go = window.grabOrder;
    window.grabOrder = async (id) => { const r = APP.data.service.find(x => x.request_id === id); r.status = 'In Progress'; r.technician = APP.session.name; };
    window.importantLinkJob = async (row, ent) => { linked.push([row.request_id, ent && ent.alert_id]); };
    await importantPickReady('h', 'R2'); o.linked = linked[0]; window.importantLinkJob = lj; window.grabOrder = go;
    o.pickerClosed = !document.getElementById('importantPickBg');
    // a not-here entry still makes its job (nothing changes for it)
    APP.data.priorityAlerts = [Object.assign({}, here, { reason: 'NEW APPLICATOR' })]; document.getElementById('importantPickBg')?.remove();
    o.calls.length = 0; APP.data.service = []; window.confirm = () => false; await importantAddToActive('h', false); o.notHerePicker = !!document.getElementById('importantPickBg');
    return o;
  });
  ok(r.prefixHere.t.some(t => /not a full serial/.test(t)) && !r.prefixHere.c.includes('add_priority_alert'), 'a HERE entry with only OP155S is refused: ' + r.prefixHere.t);
  ok(r.prefixUnanswered.t.some(t => /not a full serial/.test(t)), 'an entry with HERE left blank and only OP155 is refused too');
  ok(!r.prefixNotHere.t.some(t => /not a full serial/.test(t)), 'a not-here entry may still carry a prefix: ' + r.prefixNotHere.t);
  ok(!r.cart.t.some(t => /not a full serial/.test(t)), 'a cart entry is untouched');
  ok(r.status === 'Waiting for Final QC', 'the entry reads Waiting for Final QC');
  ok(r.claimQc.includes('pick_up_priority_alert'), 'an entry for a unit in Final QC can still be claimed: ' + r.claimQc);
  ok(r.autoWrites === 1 && r.autoWritesAssigned === 1 && r.autoWritesNotQc === 1, 'a Final QC entry with no assignee goes to the tech who did the job; already-assigned and not-in-Final-QC entries are left alone: ' + [r.autoWrites, r.autoWritesAssigned, r.autoWritesNotQc]);
  ok(r.isHere === true && r.isHereNot === false, 'only a HERE entry needs the Ready Queue pick');
  ok(r.pickerOpen && r.noCheckIn, 'a HERE entry with a prefix opens the Ready Queue pick and makes no blank job');
  ok(r.pickerFirst === 'OP155S990022' && r.pickerRows === 2, 'the unit whose clinic name is similar is listed first: ' + r.pickerFirst);
  ok(r.linked && r.linked[0] === 'R2' && r.linked[1] === 'h' && r.pickerClosed, 'picking grabs that unit and links it to THIS entry: ' + r.linked);
  ok(r.notHerePicker === false, 'a not-here entry does not get the pick (it still makes its job)');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
