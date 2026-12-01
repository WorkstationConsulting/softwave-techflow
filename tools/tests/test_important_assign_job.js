// Isaac 2026-11-30: assigning an Important List entry only assigns. No job is made and none is moved by the assignment itself (the technician presses Add to active jobs),
// and reassigning moves a job that was already made for the first technician, but only while that technician has not started work on it. Writes are stubbed; the real assign code runs.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const toasts = []; window.toast = (m) => toasts.push(String(m));
    const realApi = window.api;
    APP.session = { user_id: 'admin1', name: 'Isaac', role: 'admin', view_only: false };
    APP.data.users = [{ user_id: 'admin1', name: 'Isaac', role: 'admin', active: true }, { user_id: 't1', name: 'Megan', role: 'tech', active: true }, { user_id: 't2', name: 'Robin', role: 'tech', active: true }, { user_id: 'b1', name: 'Amanda', role: 'billing', active: true }];
    const al = (id, reason, extra) => Object.assign({ alert_id: id, timestamp: '2026-11-25T15:00:00Z', created_by: 'Taylor', clinic: 'Baker Family Chiro', app_sn: '', app_type: '500 S APP', priority_set: 'Overnight', reason, resolved: false, picked_up_by_id: null, picked_up_by: '' }, extra || {});
    const writes = [], calls = []; let seenWork = false;
    window.api = async (a, p) => { calls.push(a); if (a === 'check_in') return { request_id: 'SW-NEW', status: 'Checked In' }; return realApi(a, p); };
    sb.from = (tbl) => { const q = new Proxy(function () {}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: tbl === 'audit_log' ? (seenWork ? [{ action: 'Work saved' }] : []) : (tbl === 'service_requests' ? [{ request_id: 'SW-OLD' }] : []), error: null }); if (k === 'update') return (u) => { writes.push({ tbl, u }); return q; }; return () => q; }, apply: () => q }); return q; };
    window.refreshServiceData = async () => {}; window.refreshPriorityAlerts = async () => {};
    const job = (extra) => Object.assign({ request_id: 'SW-OLD', app_sn: '', clinic: 'Baker Family Chiro', status: 'In Progress', technician: 'Megan', checked_in_at: '2026-11-25T16:00:00Z', created_at: '2026-11-25T16:00:00Z', date: '2026-11-25', voided: false, tech_notes: 'Added from the Important List: NEW APPLICATOR', app_type: '500 S APP' }, extra || {});
    const run = async (reason, extra, to, jobs, work) => { calls.length = 0; writes.length = 0; toasts.length = 0; seenWork = !!work; APP.data.service = jobs || []; APP.data.priorityAlerts = [al('e1', reason, extra)]; await realApi('assign_priority_alert', { alert_id: 'e1', user_id: to }); return { calls: calls.slice(), svcWrites: writes.filter(w => w.tbl === 'service_requests'), toasts: toasts.slice() }; };
    // 1. assigning creates nothing and moves nothing, for every kind of entry
    o.none = []; for (const [reason, extra] of [['NEW APPLICATOR', {}], ['USED APPLICATOR', { app_sn: 'OP155S005855' }], ['REPLACING APP NOT HERE', {}], ['HERE', { app_sn: 'OP155S005001' }]]) { const x = await run(reason, extra, 't1', reason === 'HERE' ? [{ request_id: 'SW-RQ', app_sn: 'OP155S005001', clinic: 'Baker Family Chiro', status: 'Checked In', checked_in_at: '2026-11-25T14:00:00Z', voided: false }] : []); o.none.push(!x.calls.includes('check_in') && x.svcWrites.length === 0); }
    // 2. the assigned technician is offered the button
    APP.data.service = []; APP.data.priorityAlerts = [al('e1', 'NEW APPLICATOR', { picked_up_by_id: 't1', picked_up_by: 'Megan' })]; APP.session = { user_id: 't1', name: 'Megan', role: 'tech', view_only: false };
    o.button = importantCanAddToActive(APP.data.priorityAlerts[0]) && /Add to active jobs/.test(importantRowHtml(APP.data.priorityAlerts[0])); APP.session = { user_id: 'admin1', name: 'Isaac', role: 'admin', view_only: false };
    // 3. reassigning
    const assigned = { picked_up_by_id: 't1', picked_up_by: 'Megan' };
    const moved = await run('NEW APPLICATOR', assigned, 't2', [job()], false); o.moved = moved.svcWrites.length === 1 && moved.svcWrites[0].u.technician === 't2';
    const started = await run('NEW APPLICATOR', assigned, 't2', [job()], true); o.started = started.svcWrites.length === 0 && started.toasts.some(t => /already started/.test(t));
    const done = await run('NEW APPLICATOR', assigned, 't2', [job({ work_completed_at: '2026-11-25T18:00:00Z' })], false); o.done = done.svcWrites.length === 0;
    const other = await run('NEW APPLICATOR', assigned, 't2', [job({ technician: 'Someone Else' })], false); o.other = other.svcWrites.length === 0;
    const toBilling = await run('NEW APPLICATOR', assigned, 'b1', [job()], false); o.billing = toBilling.svcWrites.length === 0;
    const unassign = await run('NEW APPLICATOR', assigned, null, [job()], false); o.unassign = unassign.svcWrites.length === 0;
    const first = await run('NEW APPLICATOR', {}, 't2', [job()], false); o.firstAssign = first.svcWrites.length === 0;
    return o;
  });
  ok(r.none.every(Boolean), 'assigning makes no job and moves none, for New, Used, not-here and a unit already in the Ready Queue: ' + JSON.stringify(r.none));
  ok(r.button, 'the assigned technician is offered Add to active jobs');
  ok(r.moved, 'reassigning moves the job that was made for the first technician to the new one');
  ok(r.started && r.done, 'a job the first technician has already worked on stays with them, and the admin is told');
  ok(r.other && r.billing && r.unassign && r.firstAssign, 'no move for another technician’s job, a billing user, removing the assignment or a first assignment');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
