// "Replacement for app not here" with the clinic's serial typed in (12/03/2026): that unit never left from here, so no screen says it shipped and checking it in does not warn that it did.
// Made-up names and serials; nothing is saved. Run: node tools/tests/test_original_not_received.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const own = 'OP155990001', sent = 'OP155990002';
    const job = (x) => Object.assign({ request_id: 'SW-A', app_sn: own, replacement_sn: sent, clinic: 'Zz One Clinic', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Shipped', priority: 'Regular',
      qc_final: 'pass', tracking: '1Z000', date: '2026-09-24', checked_in_at: '2026-09-24T15:00:00Z', confirmed_shipped_at: '2026-09-25T15:00:00Z', technician: 'Cal' }, x);
    const where = (rows, sn) => { APP.data.service = rows; return historyWhereNow({ app_sn: sn }); };
    const o = {};
    o.badge = statusBadge('Shipped', job());
    o.hereBadge = statusBadge('Shipped', job({ work_done: 'REPLACEMENT' }));
    o.sameSerialBadge = statusBadge('Shipped', job({ replacement_sn: own }));
    o.whereOwn = where([job()], own);
    o.whereSent = where([job()], sent);
    o.whereLater = where([job(), job({ request_id: 'SW-B', replacement_sn: '', clinic: 'TRT Stock', work_done: 'REPAIR-REFURB', status: 'In Progress', checked_in_at: '2026-12-03T15:00:00Z', confirmed_shipped_at: null, tracking: '' })], own);
    APP.data.service = [job({ confirmed_shipped_at: null })]; o.warnOwn = passedNotShippedInfo(own); o.warnSent = passedNotShippedInfo(sent);
    APP.data.service = [job()]; o.story = serialLifetimeHtml(own, APP.data.service, []);
    const w = waitingOriginalRows.call(null, []); o.before = w.length;
    APP.data.service = [job({ checked_in_at: '2026-11-20T15:00:00Z' })]; const x = waitingOriginalRows([])[0] || {}; o.known = x.known_serial; o.received = x.received_serial;
    return o;
  });
  ok(/REPLACEMENT SENT/.test(r.badge) && !/>SHIPPED</.test(r.badge), 'the job reads Replacement sent, not Shipped');
  ok(/>SHIPPED</.test(r.hereBadge) && />SHIPPED</.test(r.sameSerialBadge), 'a unit that was here, or was itself sent, still reads Shipped');
  ok(/Not logged back from Zz One Clinic/.test(r.whereOwn) && /OP155990002/.test(r.whereOwn), 'where the original is: ' + r.whereOwn);
  ok(/Out at the clinic/.test(r.whereSent), 'the unit that was sent is out at the clinic: ' + r.whereSent);
  ok(r.whereLater === 'In Active Jobs', 'once the original is logged, its newest record wins: ' + r.whereLater);
  ok(r.warnOwn === null && !!r.warnSent, 'checking in the original gives no "never went out" warning; the sent unit still gets it');
  ok(/Not here: Zz One Clinic was given OP155990002/.test(r.story) && !/In for service from/.test(r.story), 'the unit story says it was not here');
  ok(r.known === 'OP155990001' && r.received === null && r.before === 0, 'Awaiting Original Return shows the known serial and does not record it as received');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
