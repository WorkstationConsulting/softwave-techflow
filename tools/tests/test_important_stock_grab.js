// Isaac 2026-11-25 (OP155003978, assigned by Terrence, "not letting me grab to work on it"): a REPLACING entry whose serial is a unit in the TRT Stock pile can be grabbed from the Important List.
// Add to active jobs shows, asks once, and grabs the unit from stock (the same call as Grab on the TRT Stock tab); claiming it does the same without asking. A HERE entry, a unit that already left, or a unit someone else has: no grab.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; let asked = 0; window.confirm = () => { asked++; return true; };
    APP.session = { user_id: 'u1', name: 'Isaac', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Isaac', role: 'admin', active: true }];
    const al = (id, reason, sn, extra) => Object.assign({ alert_id: id, timestamp: '2026-11-25T17:04:00Z', created_by: 'Terrence', clinic: 'Sasha Acupuncture', app_sn: sn, app_type: '100 APP', priority_set: 'Regular', reason, resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Isaac', cart_count: '' }, extra || {});
    const stock = (id, sn, created) => ({ request_id: id, app_sn: sn, clinic: 'TRT Stock', status: 'TRT Stock', technician: '', checked_in_at: created, created_at: created, date: created.slice(0, 10), voided: false });
    const setup = (alert, rows) => { APP.data.priorityAlerts = [alert]; APP.data.service = rows; APP.data.stockState = {}; };
    const calls = []; window.api = async (a, p) => { calls.push(a + ':' + (p.request_id || '')); if (a === 'grab_from_stock') { const s = APP.data.service.find(x => x.request_id === p.request_id); s.status = 'In Progress'; s.technician = p.technician; return s; } return {}; };
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    window.renderActiveJobs = () => {}; window.renderTrtStockTab = () => {}; window.refreshPriorityAlerts = async () => {}; window.showTrtLastActivityModal = () => {}; window.renderLiveRoom = () => {};
    // 1. the real case: REPLACING APP HERE, serial is in the pile
    setup(al('a1', 'REPLACING APP HERE — REPLACING APP 3978', 'OP155003978'), [stock('SW-4394', 'OP155003978', '2026-11-19T21:45:40Z')]);
    o.btn = /Add to active jobs/.test(importantRowHtml(APP.data.priorityAlerts[0])); o.can = importantCanAddToActive(APP.data.priorityAlerts[0]);
    calls.length = 0; asked = 0; await importantAddToActive('a1'); o.click = calls.slice(); o.asked = asked;
    // 2. claiming does the same with no question
    setup(al('a2', 'REPLACING APP HERE', 'OP155003978', { picked_up_by_id: null, picked_up_by: '' }), [stock('SW-4394', 'OP155003978', '2026-11-19T21:45:40Z')]);
    window.api = async (a, p) => { calls.push(a + ':' + (p.request_id || p.alert_id || '')); if (a === 'pick_up_priority_alert') { const e = APP.data.priorityAlerts[0]; e.picked_up_by_id = 'u1'; e.picked_up_by = 'Isaac'; return e; } if (a === 'grab_from_stock') { const s = APP.data.service.find(x => x.request_id === p.request_id); s.status = 'In Progress'; s.technician = p.technician; return s; } return {}; };
    calls.length = 0; asked = 0; await pickUpPriorityAlert('a2'); o.claim = calls.slice(); o.claimAsked = asked;
    // 3. no grab: HERE entry, a unit that already left, a unit that is not in the pile
    setup(al('a3', 'HERE', 'OP155003978'), [stock('SW-4394', 'OP155003978', '2026-11-19T21:45:40Z')]); o.hereBtn = importantCanAddToActive(APP.data.priorityAlerts[0]);
    setup(al('a4', 'REPLACING APP HERE', 'OP155003978'), [stock('SW-4394', 'OP155003978', '2026-11-19T21:45:40Z'), { request_id: 'SW-OUT', app_sn: '', replacement_sn: 'OP155003978', clinic: 'Other Clinic', status: 'Shipped', tracking: '1Z1', sent_out_at_raw: '2026-11-22T10:00:00Z', created_at: '2026-11-22T09:00:00Z', checked_in_at: '2026-11-22T09:00:00Z', voided: false }]); o.leftStock = !!importantStockUnitFor(APP.data.priorityAlerts[0]);
    setup(al('a5', 'REPLACING APP HERE', 'OP155003978'), []); o.noStock = !!importantStockUnitFor(APP.data.priorityAlerts[0]);
    return o;
  });
  ok(r.btn && r.can, 'the assigned entry shows Add to active jobs even though the unit is in the TRT Stock pile');
  ok(r.click[0] === 'grab_from_stock:SW-4394' && r.asked === 1, 'Add to active jobs asks once and grabs the unit from stock: ' + JSON.stringify(r.click) + ' asked ' + r.asked);
  ok(r.claim.some(x => x === 'grab_from_stock:SW-4394') && r.claimAsked === 0, 'claiming the entry grabs it with no question: ' + JSON.stringify(r.claim));
  ok(!r.hereBtn, 'a HERE entry does not grab a stock unit');
  ok(!r.leftStock && !r.noStock, 'a unit that already shipped as a replacement, or is not in the pile, is not grabbed');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
