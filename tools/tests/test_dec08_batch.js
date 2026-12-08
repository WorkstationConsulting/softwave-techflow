// Isaac 2026-12-08: (1) no table or column names on screen for the database's audit rows, (2) an Important List entry finds its job in Waiting on Replacements,
// even when the clinic is spelled differently and the serial is half typed, (3) a billed stock unit that never left goes back to stock and is not called "Passed Final QC".
const path = require('path');
const env = require('../lib/env');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const page = await b.newPage(); const errs = []; page.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file:///' + path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html')).replace(/\\/g, '/'), { waitUntil: 'load' }); await page.waitForTimeout(1300);
  const r = await page.evaluate(async () => {
    const o = {};
    const uid = 'e5d61ae4-055a-426b-b10f-e98818103a37';
    APP.data.users = [{ user_id: uid, name: 'Leithan' }];
    o.ch = auditShown({ category: 'record', action: 'Record changed (stock_records)', detail: 'exited_at: (blank) -> 2026-12-08T21:36:02.446175+00:00 (back end)' });
    o.who = auditShown({ category: 'record', action: 'Record changed (billing_entries)', detail: 'Main Health Solutions | confirmed_shipped_at: (blank) -> 2026-12-08T21:38:30.605+00:00; confirmed_shipped_by: (blank) -> ' + uid });
    o.made = auditShown({ category: 'record', action: 'Record created (qc_events)', detail: 'result: pass; qc_stage: final; request_id: SW-4811; qc_event_id: 484f46a2-b3a5-4e24-8c0d-100fd278b460; performed_by: ' + uid + '; is_final_pass: true' });
    o.other = auditShown({ category: 'work', action: 'Work saved', detail: 'REPAIR' });

    const wait = { request_id: 'W1', app_sn: 'OP155S003079', clinic: 'Wellbrook Family Chiropractic', status: 'Waiting for Replacement', technician: 'Magen', checked_in_at: '2026-11-12T19:00:00Z', voided: false };
    const al = { alert_id: 'a1', timestamp: '2026-12-08T18:36:00Z', clinic: 'Wellbrook Family Chiro', app_sn: 'OP155S00', app_type: '1 MIL S APP', reason: 'REPLACING APP HERE', resolved: false, picked_up_by_id: 'u-nick', picked_up_by: 'Nick' };
    APP.data.service = [wait]; APP.data.priorityAlerts = [al];
    APP.session = { user_id: 'u-nick', name: 'Nick', role: 'tech', view_only: false };
    o.match = importantWaitingMatches(al).map(x => x.request_id);
    o.row = importantRowHtml(al);
    await importantAddToActive('a1');
    o.picker = (document.getElementById('impPickBody') || {}).textContent || '';
    o.noNew = !document.getElementById('impPickNew');
    document.getElementById('importantPickBg')?.remove();
    const took = []; window.importantTakeWaiting = async (a, id) => { took.push(a + ':' + id); };
    al.app_sn = 'OP155S003079'; await importantAddToActive('a1'); o.took = took;

    const sr = { request_id: 'S1', app_sn: 'OP155002818', clinic: 'TRT Stock', status: 'In Progress', pre_grab_status: 'stocked', db_billing_status: 'READY', replacement_sn: '', tracking: '', checked_in_at: '2026-10-05T10:00:00Z', voided: false };
    APP.data.service = [sr];
    o.back = backToStockOnRemove(sr);
    o.noBill = backToStockOnRemove(Object.assign({}, sr, { db_billing_status: '' }));
    o.shippedOut = backToStockOnRemove(Object.assign({}, sr, { tracking: '1Z' }));
    o.clinicJob = backToStockOnRemove(Object.assign({}, sr, { pre_grab_status: 'checked_in' }));
    APP.data.service = [sr, { request_id: 'S2', replacement_sn: 'OP155002818', created_at: '2026-10-09T10:00:00Z', status: 'Shipped', voided: false }];
    o.usedAsRepl = backToStockOnRemove(sr);
    const e = { alert_id: 'a2', timestamp: '2026-12-08T10:00:00Z', clinic: 'TRT Stock', app_sn: 'OP155002818', app_type: '100 APP', reason: 'HERE', resolved: false };
    APP.data.service = [Object.assign({}, sr, { status: 'Shipped' })]; o.closed = importantStatus(e);
    APP.data.service = [Object.assign({}, sr, { status: 'Shipped', qc_final: 'pass' })]; o.passed = importantStatus(e);
    return o;
  });
  const flat = x => x.action + ' | ' + x.detail;
  ok(!/_|[0-9a-f]{8}-/.test(flat(r.ch) + flat(r.who) + flat(r.made)), 'no table names, column names or ids on screen');
  ok(r.ch.action === 'TRT Stock entry changed' && /Left stock: blank → 12\/08\/2026/.test(r.ch.detail) && !/back end/.test(r.ch.detail), 'a stock change reads in plain words: ' + flat(r.ch));
  ok(/Scanned out by: blank → Leithan/.test(r.who.detail) && /Main Health Solutions/.test(r.who.detail), 'people show by name: ' + r.who.detail);
  ok(r.made.action === 'QC result created' && /Done by: Leithan/.test(r.made.detail), 'a created row: ' + flat(r.made));
  ok(r.other.action === 'Work saved' && r.other.detail === 'REPAIR', 'ordinary audit rows are unchanged');
  ok(r.match.join() === 'W1', 'Wellbrook: half serial and a shorter clinic name still find the waiting job');
  ok((r.row.match(/<button/g) || []).length === 1 && /Add to active jobs/.test(r.row), 'the entry offers one button, Add to active jobs');
  ok(/Waiting on replacement/.test(r.picker) && /OP155S003079/.test(r.picker) && r.noNew, 'the picker lists the waiting job: ' + r.picker.slice(0, 80));
  ok(r.took.join() === 'a1:W1', 'with the full serial it picks that job straight away: ' + r.took.join());
  ok(r.back === true, 'a billed, never-shipped stock unit goes back to stock');
  ok(!r.noBill && !r.shippedOut && !r.clinicJob && !r.usedAsRepl, 'not when unbilled (would add a charge), shipped, a clinic job, or sent out as a replacement');
  ok(r.closed === 'In TRT Stock', 'a closed stock record is not called Passed Final QC: ' + r.closed);
  ok(r.passed === 'Passed Final QC', 'a real Final QC pass still says so: ' + r.passed);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
