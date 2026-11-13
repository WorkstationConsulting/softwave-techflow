// A technician (or anyone) cannot send a job on without an Outcome. Active Jobs is driven for real with the server stubbed; the Ad-Hoc guard is checked in the code.
// Rule: Outcome box present and empty + sending on  => refused with "Select an Outcome", no server call.
//       Outcome chosen                                  => the Outcome rule does not refuse it.
//       A stock return (RETURN TO STOCK, check-in desk) has no Outcome choice and is exempt.
// node tools/tests/test_outcome_required.js [file]
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u-tech', name: 'Tech A', initials: 'TA', role: 'tech', active: true }, { user_id: 'u-admin', name: 'Admin A', initials: 'AA', role: 'admin', active: true }, { user_id: 'u-desk', name: 'Desk A', initials: 'DA', role: 'admin', active: true, can_triage_ready_queue: true }];
    APP.data.users = users; const out = {}; const toasts = []; const calls = []; window.toast = (m) => toasts.push(String(m)); window.api = async (n) => { calls.push(n); return null; };
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    APP.data.service = [mapServiceRow({ request_id: 'SW-O1', app_sn: 'OP155009901', clinic_name: 'Some Clinic', swid: 99999, status: 'in_progress', work_done: 'CHECKED/CLEANED', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {})];
    const mk = (id, work, outcomeValue) => { const d = document.createElement('div'); d.id = 'host-' + id; d.innerHTML = '<select id="jt-' + id + '"><option>100 APP</option></select><select id="jw-' + id + '"><option>' + work + '</option></select><input id="jpl-' + id + '" value="https://example.com/form"><select id="jout-' + id + '"><option value="">Select...</option><option value="return_to_customer|HERE">Return Same Unit</option></select>'; document.body.appendChild(d); document.getElementById('jt-' + id).value = '100 APP'; document.getElementById('jw-' + id).value = work; document.getElementById('jout-' + id).value = outcomeValue; };
    const run = async (uid, work, outcomeValue) => { const u = users.find(x => x.user_id === uid); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0, view_only: false };
      const id = 'SW-O1'; document.getElementById('host-' + id)?.remove(); mk(id, work, outcomeValue); toasts.length = 0; calls.length = 0; await saveInlineUpdate(id, true); return { toast: toasts.join(' || '), calls: calls.length }; };
    for (const uid of ['u-tech', 'u-admin', 'u-desk']) { out[uid + ':empty'] = await run(uid, 'CHECKED/CLEANED', ''); out[uid + ':chosen'] = await run(uid, 'CHECKED/CLEANED', 'return_to_customer|HERE'); }
    out.rtsDesk = await run('u-desk', 'RETURN TO STOCK', '');
    return out; });
  for (const uid of ['u-tech', 'u-admin', 'u-desk']) {
    ok(/Select an Outcome/.test(r[uid + ':empty'].toast) && r[uid + ':empty'].calls === 0, uid + ': sending on with no Outcome is refused and nothing is sent');
    ok(!/Select an Outcome/.test(r[uid + ':chosen'].toast), uid + ': with an Outcome chosen the Outcome rule does not refuse it (' + (r[uid + ':chosen'].toast || 'no message').slice(0, 60) + ')');
  }
  ok(!/Select an Outcome/.test(r.rtsDesk.toast), 'a stock return by the check-in desk is exempt from the Outcome rule');
  const src = fs.readFileSync(file, 'utf8');
  ok(/quOutcome"\)&&!document\.getElementById\("quOutcome"\)\.value&&w!=="RETURN TO STOCK"|document\.getElementById\('quOutcome'\) && !document\.getElementById\('quOutcome'\)\.value && w !== 'RETURN TO STOCK'/.test(src), 'the Ad-Hoc / Quick Update save carries the same Outcome rule');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
