// Work follows the position, not the name (Isaac 2026-11-15). Server stubbed.
//  * before migration 97 the previous holders keep their duties (nothing changes);
//  * after it, the duties list decides: renaming a person changes nothing, giving the duty to someone else moves it;
//  * the check-in desk, Final QC and recharge limits follow the Team settings and role, never a name.
// node tools/tests/test_duties.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; window.toast = () => {};
    APP.data.users = [{ user_id: 'u1', name: 'Amanda', role: 'admin', active: true }, { user_id: 'u2', name: 'Pat', role: 'admin', active: true }, { user_id: 'u3', name: 'Terrance', role: 'admin', active: true }, { user_id: 'u4', name: 'Riley', role: 'admin', active: true }];
    APP.dutiesReady = false;
    out.before = [hasDuty(APP.data.users[0], 'audit_export'), hasDuty(APP.data.users[1], 'audit_export'), dutyHolders('ticket_owner').map(u => u.name)];
    // migration 97 run: Pat now does the exports, Riley owns tickets; the names no longer matter
    sb.from = () => ({ select: () => Promise.resolve({ data: [{ user_id: 'u1', duties: [] }, { user_id: 'u2', duties: ['audit_export'] }, { user_id: 'u3', duties: [] }, { user_id: 'u4', duties: ['ticket_owner'] }], error: null }) });
    await loadUserDuties();
    out.after = [hasDuty(APP.data.users[0], 'audit_export'), hasDuty(APP.data.users[1], 'audit_export'), dutyHolders('ticket_owner').map(u => u.name)];
    APP.data.users[1].name = 'Someone Else';   // renaming does not move it
    out.renamed = hasDuty(APP.data.users[1], 'audit_export');
    APP.session = { user_id: 'u2', name: 'Someone Else', role: 'admin' }; out.session = sessionHasDuty('audit_export');
    // a column that is not there yet is a quiet failure, never an error
    sb.from = () => ({ select: () => Promise.resolve({ data: null, error: { message: 'column does not exist' } }) });
    APP.dutiesReady = true; await loadUserDuties(); out.missingColumn = APP.dutiesReady === false;
    return out; });
  await br.close();
  ok(r.before[0] === true && r.before[1] === false && JSON.stringify(r.before[2]) === JSON.stringify(['Terrance']), 'before migration 97 the previous holders keep their duties: ' + JSON.stringify(r.before));
  ok(r.after[0] === false && r.after[1] === true && JSON.stringify(r.after[2]) === JSON.stringify(['Riley']), 'after it the duties list decides, whatever the names are: ' + JSON.stringify(r.after));
  ok(r.renamed === true && r.session === true, 'renaming the person does not move the duty');
  ok(r.missingColumn === true, 'a missing column is a quiet fallback, not an error');
  const src = require('fs').readFileSync(file, 'utf8').split(/\r?\n/).filter(l => !/^\s*(\/\/|\*|<!--)/.test(l)).join('\n');
  ok(!/name\s*===\s*'(Amanda|Leithan|Taylor|Terrance|Terence)'/.test(src) && !/techNameToId\('(Amanda|Leithan|Taylor|Terrance|Terence)'\)/.test(src), 'no check left in the page that tests for one of those names');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
