// Isaac 2026-11-23 (OP155S003084): the Important List status keeps saying a unit failed Final QC after it goes back to its tech, and names where it is.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const a = { alert_id: 'A', app_sn: 'OP155S003084', app_type: '100 APP', picked_up_by_id: 'u1', picked_up_by: 'John' };
    const un = Object.assign({}, a, { picked_up_by_id: null, picked_up_by: '' });   // an entry nobody has yet; once assigned, a unit waiting with another tech reads Assigned (Isaac 2026-11-24)
    const st = (status, failed, alert) => { APP.data.service = [{ request_id: 'S', app_sn: 'OP155S003084', status, qc_final_ever_failed: !!failed, voided: false, checked_in_at: '2026-11-23' }]; return importantStatus(alert || a); };
    return { failedQc: st('Failed QC', true), back: st('In Progress', true), plainWip: st('In Progress', false), waitFailed: st('Waiting for Replacement', true, un), wait: st('Waiting for Replacement', false, un), waitAssigned: st('Waiting for Replacement', true), hold: st('Backlog'), mts: st('To MTS'), qc: st('Pending Final QC', true), badge: (APP.data.service = [{ request_id: 'S', app_sn: 'OP155S003084', status: 'Waiting for Replacement', qc_final_ever_failed: true, voided: false }], importantStatusBadge(Object.assign({}, a, { picked_up_by_id: null, picked_up_by: '' }))) };
  });
  ok(r.failedQc === 'Failed Final QC' && r.back === 'Failed QC · being fixed' && r.plainWip === 'In progress', 'failed, back with the tech, normal: ' + [r.failedQc, r.back, r.plainWip]);
  ok(r.waitFailed === 'Failed QC · waiting for replacement' && r.wait === 'Waiting for replacement' && r.hold === 'On hold' && r.mts === 'At MTS' && r.qc === 'Waiting for Final QC', 'other places read plainly: ' + [r.waitFailed, r.wait, r.hold, r.mts, r.qc]);
  ok(/b-fail/.test(r.badge), 'a failed unit shows in the failed colour');
  ok(r.waitAssigned === 'Assigned', 'assigned and waiting with another tech reads Assigned: ' + r.waitAssigned);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
