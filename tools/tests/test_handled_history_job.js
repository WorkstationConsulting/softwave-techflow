// Handled history (12/02/2026): a handled entry shows the job it belonged to even when the entry only has a serial prefix ("OP155S") or when the job carries the unit as its REPLACEMENT serial and has none of its own.
// It also shows which unit was sent. Made-up clinics and serials, nothing is written. Run: node tools/tests/test_handled_history_job.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false };
    const job = (id, extra) => Object.assign({ request_id: id, app_sn: '', replacement_sn: '', clinic: 'Zz One Clinic', status: 'Shipped', technician: 'Ann', created_at: '2026-12-01T15:00:00Z', checked_in_at: '2026-12-01T15:00:00Z', date: '2026-12-01', voided: false, tracking: '1ZTEST', confirmed_shipped_at: '2026-12-01T20:00:00Z', work_done: 'REPLACEMENT FOR APP NOT HERE' }, extra || {});
    const ent = (id, sn, clinic, extra) => Object.assign({ alert_id: id, timestamp: '2026-12-01T14:00:00Z', app_sn: sn, clinic, app_type: '500 S APP', reason: 'REPLACING APP NOT HERE', priority_set: 'Overnight', resolved: true, picked_up_by_id: 'u1' }, extra || {});
    APP.data.service = [
      job('SW-A', { replacement_sn: 'OP155S990011' }),                                              // prefix-only entry, job has no serial, the unit sent is the replacement
      job('SW-B', { replacement_sn: 'OP155990022', clinic: 'Zz Two Clinic' }),                       // entry names the full serial, carried as the replacement serial
      job('SW-B0', { app_sn: 'OP155990022', clinic: 'Zz Old Clinic', created_at: '2026-10-01T10:00:00Z', checked_in_at: '2026-10-01T10:00:00Z', work_done: 'REFURB', tracking: '1ZOLD', confirmed_shipped_at: '2026-10-02T10:00:00Z' }), // an older shipment of the same unit
      job('SW-C', { app_sn: 'OP155990033', clinic: 'Zz Three Clinic', work_done: 'REFURB' }),       // an ordinary job found by serial
      job('SW-D', { clinic: 'Zz Four Clinic', created_at: '2026-11-20T10:00:00Z', checked_in_at: '2026-11-20T10:00:00Z' }), // made BEFORE the entry: not this entry's job
    ];
    const cell = (e) => importantJobCell(e).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    o.a = cell(ent('a', 'OP155S', 'Zz One Clinic')); o.b = cell(ent('b', 'OP155990022', 'Zz Two Clinic')); o.c = cell(ent('c', 'OP155990033', 'Zz Three Clinic'));
    o.d = cell(ent('d', 'OP155', 'Zz Four Clinic')); o.none = cell(ent('e', 'OP155S', 'Zz Nobody Clinic'));
    o.oldSerialArg = cell({ app_sn: 'OP155990033' }); o.bare = importantJobCell('OP155990033').indexOf('imp-job') >= 0;
    o.openStatus = importantStatus(ent('a', 'OP155S', 'Zz One Clinic', { resolved: false }));
    return o;
  });
  ok(/Shipped/.test(r.a) && /Unit sent\s*OP155S990011/.test(r.a), 'a prefix-only entry shows its job and the unit that was sent: ' + r.a);
  ok(/Unit sent\s*OP155990022/.test(r.b) && /1ZTEST/.test(r.b) && !/1ZOLD/.test(r.b), 'an entry with a full serial shows the job that sent it, not an older shipment of the same unit: ' + r.b);
  ok(/Shipped/.test(r.c) && /1ZTEST/.test(r.c), 'an ordinary job is still found by its serial: ' + r.c);
  ok(/No job found/.test(r.d) && /No job found/.test(r.none), 'a job made before the entry, or no job at all, still says No job found');
  ok(/Shipped/.test(r.oldSerialArg) && r.bare, 'the card still works when only a serial is passed in');
  ok(r.openStatus === 'Shipped' || r.openStatus === 'Passed Final QC', 'the open list and the history agree on where it got to: ' + r.openStatus);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
