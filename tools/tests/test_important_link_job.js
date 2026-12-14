// Terence/Isaac 2026-11-23: a job for a clinic on the Important List (even when the entry only has a serial prefix) links to the entry: it gets the real serial and the tech; the red box has an Add to active jobs button.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u-rob', name: 'Robert', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u-rob', name: 'Robert', role: 'tech', active: true }];
    const writes = []; sb.from = (tb) => { const q = new Proxy({}, { get: (_, k) => k === 'update' ? (u) => { writes.push({ tb, u }); return q; } : k === 'insert' ? () => ({ then: (f) => f && f() }) : k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    window.refreshPriorityAlerts = async () => {};
    const al = (id, sn, clinic, by) => ({ alert_id: id, timestamp: '2026-11-23T16:53:00Z', created_by: 'Terrance', clinic, app_sn: sn, app_type: '100 APP', priority_set: 'Next Day Air', reason: 'REPLACING APP NOT HERE', resolved: false, shipping_address: '', picked_up_by_id: by, picked_up_by: by ? 'Robert' : '', scheduled_date: '' });
    APP.data.priorityAlerts = [al('ALT-1', 'OP155S', 'Cloud Nine Chiropractic', null), al('ALT-2', 'OP155S', 'Renovation Chiropractic', 'u-x')];
    const job = mapServiceRow({ request_id: 'SW-5', service_display_id: 'SRV-5', app_sn: 'OP155S004321', clinic_name: 'Cloud Nine Chiropractic', doctor_name: 'Dr', swid: 1, status: 'in_progress', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-23T17:00:00Z', technician: 'u-rob', checked_in_by: 'u-rob', voided: false }, {});
    APP.data.service = [job];
    const came = mapServiceRow({ request_id: 'SW-7', app_sn: 'OP155S006982', clinic_name: 'Cloud Nine Chiropractic', status: 'in_progress', technician: 'u-rob', checked_in_by: 'u-desk', checked_in_at: '2026-11-23T18:00:00Z', voided: false }, {});
    writes.length = 0; await importantLinkJob(came); o.arrivalClaimed = writes.length; writes.length = 0;
    await importantLinkJob(job); o.w1 = writes.map(w => JSON.stringify(w.u));
    const other = Object.assign({}, job, { request_id: 'SW-6', app_sn: 'OP155S009999', clinic: 'Renovation Chiropractic' }); writes.length = 0; await importantLinkJob(other); o.stolen = writes.length;   // entry belongs to someone else: untouched
    APP.data.priorityAlerts = [Object.assign(al('ALT-1', 'OP155S004321', 'Cloud Nine Chiropractic', 'u-rob'))]; APP.data.service = [Object.assign({}, job, { status: 'Checked In', technician: '' })];
    o.btn = importantRowHtml(APP.data.priorityAlerts[0]).includes('Add to active jobs'); o.noBtnOthers = !importantRowHtml(Object.assign({}, APP.data.priorityAlerts[0], { picked_up_by_id: 'u-x' })).includes('Add to active jobs');
    let grabbed = null; window.grabOrder = async (id) => { grabbed = id; }; await importantAddToActive('ALT-1'); o.grabbed = grabbed; return o;
  });
  ok(r.w1.length === 1 && /"app_sn":"OP155S004321"/.test(r.w1[0]) && /"picked_up_by":"u-rob"/.test(r.w1[0]), 'ad-hoc job for Cloud Nine fills the entry serial and gives it to the tech: ' + r.w1.join(' '));
  ok(r.arrivalClaimed === 0, 'claiming a unit the front desk checked in does not take over a not-here entry: ' + r.arrivalClaimed);
  ok(r.stolen === 0, 'an entry already given to someone else is not taken');
  ok(r.btn && r.noBtnOthers, 'the red box has Add to active jobs for the tech it is assigned to, not for others');
  ok(r.grabbed === 'SW-5', 'Add to active jobs grabs the checked-in job: ' + r.grabbed);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
