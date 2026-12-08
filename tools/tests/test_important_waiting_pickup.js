// Isaac 2026-11-24 (OP155S003477): an Important List entry assigned to a tech, whose unit sits in Waiting for Replacement with ANOTHER tech, reads "Assigned"
// (not Failed QC), and the assigned tech gets "Pick up & add SN" on the entry. Waiting on Replacements (other techs) is its own tab.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {};
    const job = { request_id: 'J1', app_sn: 'OP155S003477', clinic: 'Vrana Chiropractic', status: 'Waiting for Replacement', technician: 'Magen', checked_in_at: '2026-10-27T15:00:00Z', date: '2026-10-27', voided: false, qc_final_ever_failed: true };
    APP.data.service = [job];
    const al = { alert_id: 'a1', timestamp: '2026-11-24T13:57:00Z', created_by: 'Taylor', clinic: 'Vrana Chiropractic', app_sn: 'OP155S003477', app_type: '100 APP', priority_set: '2-Day', reason: 'REPLACING APP NOT HERE', resolved: false, picked_up_by_id: 'u-john', picked_up_by: 'John' };
    APP.data.priorityAlerts = [al];
    APP.session = { user_id: 'u-john', name: 'John', role: 'tech', view_only: false };
    o.status = importantStatus(al); o.rowJohn = importantRowHtml(al);
    APP.session = { user_id: 'u-magen', name: 'Magen', role: 'tech', view_only: false }; o.rowMagen = importantRowHtml(Object.assign({}, al, { picked_up_by_id: 'u-magen' }));
    APP.session = { user_id: 'u-isaac', name: 'Isaac', role: 'admin', view_only: false }; o.rowOther = importantRowHtml(al);
    al.picked_up_by_id = null; al.picked_up_by = ''; o.unassigned = importantStatus(al);
    o.tab = !!document.getElementById('stabWaitOthers') && !!document.querySelector('#sub-waitothers #otherWaitingJobs') && !document.getElementById('otherWaitingSection');
    return o;
  });
  ok(r.status === 'Assigned', 'waiting with another tech and assigned: status is Assigned, not Failed QC: ' + r.status);
  ok(/Pick up &amp; add SN/.test(r.rowJohn) && /importantTakeWaiting\('a1','J1'\)/.test(r.rowJohn), 'the assigned tech gets "Pick up & add SN" on the entry');
  ok(!/Pick up &amp; add SN/.test(r.rowMagen), 'the tech who already has it does not');
  ok(!/Pick up &amp; add SN/.test(r.rowOther), 'someone it is not assigned to does not');
  ok(r.unassigned === 'Failed QC · waiting for replacement', 'an unassigned entry keeps saying where it is: ' + r.unassigned);
  ok(r.tab, 'Waiting on Replacements is its own tab, the old drop-down is gone');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
