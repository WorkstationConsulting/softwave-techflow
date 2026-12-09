// Isaac 2026-12-09: a "REPLACEMENT FOR APP NOT HERE" record with its replacement serial filled in is not billable; only the original job is, when the unit arrives.
// Rules asserted: (1) the Final QC pass holds that line (WAITING_FINAL_QC, no READY) in the same write that attaches the tracking, and only for that kind of job;
// (2) a held line is never READY in the export (it reads NO CHARGE); (3) every other row keeps exactly the status it had.
const path = require('path');
const env = require('../lib/env');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const page = await b.newPage(); const errs = []; page.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file:///' + path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html')).replace(/\\/g, '/'), { waitUntil: 'load' }); await page.waitForTimeout(1300);
  const r = await page.evaluate(async () => {
    const o = {};
    o.pred = {
      notHere: replacementNotHereNoCharge({ work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S003467' }),
      noSerial: replacementNotHereNoCharge({ work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: '' }),
      here: replacementNotHereNoCharge({ work_done: 'REPLACEMENT', replacement_sn: 'OP155S003467' }),
      service: replacementNotHereNoCharge({ work_done: 'REPAIR-REFURB', replacement_sn: '' }),
    };
    // the export row of a held line, a billable line, and a job still in progress
    const mk = (id, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: null, clinic_name: 'ZZ CLINIC', swid: 1, status: 'shipped', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S003467', app_type: '100 APP', checked_in_at: '2026-12-02T15:00:00Z', voided: false, priority: 'regular' }, extra || {}), {});
    const row = (sr, line) => accountingRowFields(Object.assign(sr, line));
    o.held = row(mk('H1'), { db_billing_status: 'WAITING_FINAL_QC', final_qc_status: 'PASSED', billing_type: 'CUSTOMER_REPLACEMENT' }).billing_status;
    o.heldShippedOnly = row(mk('H2'), { db_billing_status: 'WAITING_FINAL_QC', final_qc_status: 'PENDING', billing_type: 'CUSTOMER_REPLACEMENT' }).billing_status;
    o.ready = row(mk('R1'), { db_billing_status: 'READY', final_qc_status: 'PASSED', billing_type: 'CUSTOMER_REPLACEMENT' }).billing_status;
    o.service = row(mk('S1', { work_done: 'REPAIR-REFURB', app_sn: 'OP155S003468', replacement_sn: '' }), { db_billing_status: 'READY', billing_type: 'CUSTOMER_SERVICE' }).billing_status;
    o.wip = row(mk('W1', { status: 'in_progress', work_done: 'REPAIR', app_sn: 'OP155S003469', replacement_sn: '' }), { db_billing_status: '' }).billing_status;
    o.heldHereReplacement = row(mk('H3', { work_done: 'REPLACEMENT', app_sn: 'OP155S003470' }), { db_billing_status: 'WAITING_FINAL_QC', final_qc_status: 'PASSED', billing_type: 'CUSTOMER_REPLACEMENT' }).billing_status;
    // the Final QC pass, database stubbed: what is written to the billing line
    const writes = []; const rows = { 'N1': { request_id: 'N1', app_sn: null, clinic_name: 'ZZ CLINIC', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S003467', status: 'pending_final_qc', priority: 'regular', entry_source: 'ad_hoc', tech_notes: '' },
      'N2': { request_id: 'N2', app_sn: 'OP155S003468', clinic_name: 'ZZ CLINIC', work_done: 'REPAIR-REFURB', replacement_sn: null, status: 'pending_final_qc', priority: 'regular', entry_source: 'check_in', tech_notes: '' } };
    let cur = null;
    sb.from = (tb) => { const rec = { tb, op: null, payload: null }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve({ data: [cur], error: null }).then(res, rej);
      if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: cur, error: null });
      return (...a) => { if (['update', 'insert', 'delete', 'upsert'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } }); return chain; };
    window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Leithan', role: 'tech', view_only: false, can_final_qc: true };
    const pass = async (id) => { cur = rows[id]; APP.data.service = [mapServiceRow(Object.assign({ checked_in_at: '2026-12-02T15:00:00Z', swid: 1, voided: false, app_type: '100 APP' }, rows[id]), {})]; writes.length = 0; try { await api('final_qc', { request_id: id, result: 'pass', tracking: '1Z999', cartridges: '1 blue' }); } catch (e) { return { err: String(e) }; } return writes.filter(w => w.tb === 'billing_entries' && w.op === 'update').map(w => w.payload); };
    o.passNotHere = await pass('N1'); o.passService = await pass('N2');
    return o;
  });
  ok(r.pred.notHere && !r.pred.noSerial && !r.pred.here && !r.pred.service, 'only a replacement for an app not here WITH its replacement serial filled in qualifies');
  ok(r.held === 'NO CHARGE', 'a held line on a passed replacement-for-app-not-here exports as NO CHARGE, not READY');
  ok(r.heldShippedOnly === 'NO CHARGE', 'also when the job is shipped and the line is still pending');
  ok(r.ready === 'READY', 'a replacement line that is already READY is left exactly as it was (the 312 existing lines are not touched)');
  ok(r.service === 'READY' && r.wip === 'IN PROGRESS', 'normal service rows keep READY / IN PROGRESS');
  ok(r.heldHereReplacement !== 'NO CHARGE', 'a held line on a plain REPLACEMENT (unit here) is not changed by this rule');
  ok(Array.isArray(r.passNotHere) && r.passNotHere.some(p => p.billing_status === 'WAITING_FINAL_QC' && p.final_qc_status === 'PASSED' && p.tracking_number === '1Z999'), 'the pass holds the line and attaches the tracking in the same write: ' + JSON.stringify(r.passNotHere));
  ok(Array.isArray(r.passService) && r.passService.length && r.passService.every(p => p.billing_status === undefined), 'a normal job\'s pass never touches the billing status: ' + JSON.stringify(r.passService));
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
