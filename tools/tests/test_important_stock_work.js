// An Important List entry with only a prefix serial follows the clinic's own job, not the stock work on the unit being sent (12/04/2026).
// Made-up names and serials; every database call is blocked. Run: node tools/tests/test_important_stock_work.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const job = (id, x) => Object.assign({ request_id: id, app_sn: '', replacement_sn: '', clinic: 'Zz Clinic', status: 'Shipped', work_done: 'REPLACEMENT FOR APP NOT HERE', date: '2026-12-02', created_at: '2026-12-02T19:20:00+00:00', checked_in_at: '2026-12-02T19:20:00+00:00', tracking: '', outgoing_service_job_id: null, technician: 'Cal' }, x);
    const clinicJob = job('C', { replacement_sn: 'OP155S990001', tracking: '1ZCLINIC', confirmed_shipped_at: '2026-12-02T21:30:00+00:00', outgoing_service_job_id: 'S' });
    const stockJob = job('S', { app_sn: 'OP155S990001', work_done: 'CHECKED/CLEANED', created_at: '2026-12-02T20:30:00+00:00', checked_in_at: '2026-12-02T20:30:00+00:00' });
    const entry = { alert_id: 'a', timestamp: '2026-12-02T17:00:00+00:00', clinic: 'Zz Clinic', app_sn: 'OP155S', app_type: '500 S APP', reason: 'REPLACING APP NOT HERE', priority_set: 'Overnight', resolved_at: '2026-12-02T21:40:00+00:00' };
    const pick = (rows) => { APP.data.service = rows; const j = importantUnitFor(entry); return j ? j.request_id : null; };
    const o = {};
    o.both = pick([clinicJob, stockJob]); o.status = importantStatus(entry);
    o.stockOnly = pick([stockJob]);
    o.voidedClinic = pick([Object.assign({}, clinicJob, { status: 'Voided' }), stockJob]);
    o.unlinked = pick([Object.assign({}, clinicJob, { outgoing_service_job_id: null }), stockJob]);
    // a clinic's own job that was itself replaced is never treated as stock work
    o.ownReplaced = pick([job('A', { app_sn: 'OP155S990002', replacement_sn: 'OP155S990003', created_at: '2026-12-02T22:00:00+00:00', checked_in_at: '2026-12-02T22:00:00+00:00' }), job('B', { replacement_sn: 'OP155S990002', outgoing_service_job_id: 'A' })]);
    return o;
  });
  ok(r.both === 'C' && r.status === 'Shipped', 'the entry follows the clinic job and reads Shipped: ' + r.both + ' ' + r.status);
  ok(r.stockOnly === 'S', 'with no clinic job yet, the stock work is still followed');
  ok(r.voidedClinic === 'S', 'a removed clinic job does not hide the other record');
  ok(r.unlinked === 'S', 'only the exact link between the two records is used, never a serial guess');
  ok(r.ownReplaced === 'A', 'a clinic job that has its own replacement is never dropped');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
