// Isaac 2026-11-25 call: an admin assigns an Important List entry whose unit is not here (new applicator, used applicator, replacement for an app not here) to a technician:
// the job is made (checked in under the clinic, no serial) and put in THAT technician's Active Jobs. Writes are stubbed; the real assign code runs.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {};
    const realApi = window.api;
    APP.session = { user_id: 'admin1', name: 'Isaac', role: 'admin', view_only: false };
    APP.data.users = [{ user_id: 'admin1', name: 'Isaac', role: 'admin', active: true }, { user_id: 't1', name: 'Megan', role: 'tech', active: true }, { user_id: 'b1', name: 'Amanda', role: 'billing', active: true }];
    const al = (id, reason, extra) => Object.assign({ alert_id: id, timestamp: '2026-11-25T15:00:00Z', created_by: 'Taylor', clinic: 'Baker Family Chiro', app_sn: '', app_type: '500 S APP', priority_set: 'Overnight', reason, resolved: false, picked_up_by_id: null, picked_up_by: '' }, extra || {});
    const writes = []; const calls = [];
    window.api = async (a, p) => { calls.push({ a, p }); if (a === 'check_in') return { request_id: 'SW-NEW', app_sn: p.app_sn, clinic: p.clinic, status: 'Checked In' }; return realApi(a, p); };
    sb.from = (tbl) => { const q = new Proxy(function () {}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: tbl === 'service_requests' ? [{ request_id: 'SW-NEW' }] : [], error: null }); if (k === 'update') return (u) => { writes.push({ tbl, u }); return q; }; return () => q; }, apply: () => q }); return q; };
    window.refreshServiceData = async () => {}; window.refreshPriorityAlerts = async () => {};
    const run = async (reason, extra, to) => { calls.length = 0; writes.length = 0; APP.data.service = []; APP.data.priorityAlerts = [al('e1', reason, extra)]; const res = await realApi('assign_priority_alert', { alert_id: 'e1', user_id: to }); return { res, calls: calls.map(c => c.a + ':' + (c.p.app_sn === '' ? 'blank' : c.p.app_sn) + ':' + c.p.clinic + ':' + c.p.sn_unknown), tech: (writes.find(w => w.tbl === 'service_requests' && w.u.technician) || { u: {} }).u.technician, status: (writes.find(w => w.tbl === 'service_requests' && w.u.technician) || { u: {} }).u.status }; };
    o.used = await run('USED APPLICATOR', { app_sn: 'OP155S005855' }, 't1');
    o.newer = await run('NEW APPLICATOR', {}, 't1');
    o.notHere = await run('REPLACING APP NOT HERE', {}, 't1');
    o.here = await run('HERE', {}, 't1');
    o.toBilling = await run('NEW APPLICATOR', {}, 'b1');
    o.unassign = await run('NEW APPLICATOR', {}, null);
    // a clinic that already has an open job for the entry is not given a second one
    calls.length = 0; writes.length = 0; APP.data.service = [{ request_id: 'SW-OLD', app_sn: '', clinic: 'Baker Family Chiro', status: 'In Progress', technician: 'Megan', checked_in_at: '2026-11-25T14:00:00Z', voided: false }]; APP.data.priorityAlerts = [al('e1', 'NEW APPLICATOR', {})];
    await realApi('assign_priority_alert', { alert_id: 'e1', user_id: 't1' }); o.dup = calls.map(c => c.a);
    return o;
  });
  ok(r.used.calls.includes('check_in:blank:Baker Family Chiro:true') && r.used.tech === 't1' && r.used.status === 'in_progress', 'USED APPLICATOR (even with a stock serial on it): job made with no incoming serial and handed to the assigned tech: ' + JSON.stringify(r.used));
  ok(r.newer.calls.some(c => /^check_in:blank/.test(c)) && r.newer.tech === 't1', 'NEW APPLICATOR: job made for the assigned tech: ' + JSON.stringify(r.newer));
  ok(r.notHere.calls.some(c => /^check_in:blank/.test(c)) && r.notHere.tech === 't1', 'REPLACING APP NOT HERE: job made for the assigned tech: ' + JSON.stringify(r.notHere));
  ok(!r.here.calls.some(c => /^check_in/.test(c)), 'a HERE entry makes no job (Taylor checks the unit in): ' + JSON.stringify(r.here.calls));
  ok(!r.toBilling.calls.some(c => /^check_in/.test(c)) && !r.unassign.calls.some(c => /^check_in/.test(c)), 'no job for a billing user, and none when the assignment is removed');
  ok(!r.dup.includes('check_in'), 'a clinic that already has the job is not given a second one: ' + JSON.stringify(r.dup));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
