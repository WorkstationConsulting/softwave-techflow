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
    // claim button
    APP.data.service = [{ request_id: 'J', app_sn: 'OP155S990011', clinic: 'Zz Clinic', status: 'Pending Final QC', work_done: 'REFURB', technician: 'Cal', date: '2026-12-02', created_at: '2026-12-02T19:00:00+00:00', checked_in_at: '2026-12-02T19:00:00+00:00' }];
    const qc = { alert_id: 'q', timestamp: '2026-12-02T17:00:00+00:00', clinic: 'Zz Clinic', app_sn: 'OP155S990011', app_type: '500 S APP', reason: 'RETURN', priority_set: 'Overnight' };
    o.status = importantStatus(qc);
    o.toasts.length = 0; o.calls.length = 0; await pickUpPriorityAlert('q');
    APP.data.priorityAlerts = [qc]; o.toasts.length = 0; o.calls.length = 0; await pickUpPriorityAlert('q'); o.claimQc = { t: o.toasts.slice(), c: o.calls.slice() };
    return o;
  });
  ok(r.prefixHere.t.some(t => /not a full serial/.test(t)) && !r.prefixHere.c.includes('add_priority_alert'), 'a HERE entry with only OP155S is refused: ' + r.prefixHere.t);
  ok(r.prefixUnanswered.t.some(t => /not a full serial/.test(t)), 'an entry with HERE left blank and only OP155 is refused too');
  ok(!r.prefixNotHere.t.some(t => /not a full serial/.test(t)), 'a not-here entry may still carry a prefix: ' + r.prefixNotHere.t);
  ok(!r.cart.t.some(t => /not a full serial/.test(t)), 'a cart entry is untouched');
  ok(r.status === 'Waiting for Final QC', 'the entry reads Waiting for Final QC');
  ok(r.claimQc.t.some(t => /Already in Final QC/.test(t)) && !r.claimQc.c.includes('pick_up_priority_alert'), 'claiming a unit already in Final QC is refused and nothing is sent: ' + r.claimQc.t);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
