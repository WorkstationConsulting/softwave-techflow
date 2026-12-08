// A unit whose only other record is merged, shipped or removed is NOT an open job: Ad-Hoc Entry must let it be added again (Isaac 2026-12-08, OP155S003548 read "already open").
// Made-up serials; the network is blocked. node tools/tests/test_adhoc_merged_not_open.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const row = (id, status) => ({ request_id: id, app_sn: 'OP155S990777', clinic: 'Zz Clinic', status, date: '2026-12-01', app_type: '500 S APP' });
    const run = (statuses) => { APP.data.service = statuses.map((s, i) => row('R' + i, s)); document.getElementById('ahSn').value = 'OP155S990777'; doAhLookup(); return document.getElementById('ahLookupNotice').innerHTML; };
    return { merged: run(['Merged']), shipped: run(['Shipped']), voided: run(['Voided']), mergedShipped: run(['Merged', 'Shipped']), inProgress: run(['In Progress']), finalQc: run(['Pending Final QC']) };
  });
  ok(!/already open/.test(r.merged) && !/Open job found/.test(r.merged), 'a merged record does not make the unit look open');
  ok(!/already open|Open job found/.test(r.shipped) && !/already open|Open job found/.test(r.voided) && !/already open|Open job found/.test(r.mergedShipped), 'shipped, removed, or merged-and-shipped records do not either');
  ok(/already open|Open job found/.test(r.inProgress) && /already open|Open job found/.test(r.finalQc), 'a job really in progress or in Final QC still does');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
