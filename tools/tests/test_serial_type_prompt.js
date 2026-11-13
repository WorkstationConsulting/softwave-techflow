// App type vs serial (Isaac 2026-11-12): a 100 series serial (OP155 + digits) with an S app type, or an S series serial (OP155S + digits) with a 100 app type, asks before it goes on.
// Rules asserted: the check on every real unit equals an independent recomputation; Active Jobs asks before sending on (declining sends nothing, a matching type never asks).
// node tools/tests/test_serial_type_prompt.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select request_id, app_sn, app_type from service_requests where not coalesce(voided,false) and app_sn ~ '^OP155' and app_type is not null");
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async (rows) => {
    const out = {}; const m = (a, b) => serialTypeMismatchMessage(a, b);
    out.cases = [m('OP155003703', '500 S APP'), m('OP155003703', '100 APP'), m('OP155S008228', '350 S APP'), m('OP155S008228', '100 APP'), m('OP155S008228', '1 MIL S APP'), m('OP155001061', '100 CART'), m('', '100 APP'), m('OE035S00147', '100 APP'), m('OP155003703', '')];
    // independent recomputation on every real unit
    let disagree = 0, flagged = 0; const flaggedList = [];
    for (const x of rows) { const sIsS = /^OP155S/.test(x.app_sn), tIsS = /S APP$/.test(x.app_type), sIs100 = /^OP155[0-9]/.test(x.app_sn); const realType = /APP$/.test(x.app_type); const expected = realType && ((sIsS && !tIsS) || (sIs100 && tIsS)); const got = !!m(x.app_sn, x.app_type); if (expected !== got) disagree++; if (got) { flagged++; if (flaggedList.length < 12) flaggedList.push(x.app_sn + ' ' + x.app_type); } }
    out.disagree = disagree; out.flagged = flagged; out.flaggedList = flaggedList; out.n = rows.length;
    // Active Jobs: ask before sending on
    const toasts = []; window.toast = (s) => toasts.push(String(s)); const calls = []; window.api = async (n) => { calls.push(n); return null; };
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    APP.session = { user_id: 'u-t', name: 'Tech', initials: 'T', role: 'tech', colorIdx: 0, view_only: false }; APP.data.users = [{ user_id: 'u-t', name: 'Tech', role: 'tech', active: true }];
    APP.data.service = [mapServiceRow({ request_id: 'SW-T1', app_sn: 'OP155009901', clinic_name: 'Some Clinic', swid: 99999, status: 'in_progress', work_done: 'CHECKED/CLEANED', app_type: '500 S APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {})];
    const run = async (type, conf) => { document.getElementById('host-T1')?.remove(); const d = document.createElement('div'); d.id = 'host-T1'; d.innerHTML = '<select id="jt-SW-T1"><option>100 APP</option><option>500 S APP</option></select><select id="jw-SW-T1"><option>CHECKED/CLEANED</option></select><input id="jpl-SW-T1" value="https://example.com/f"><select id="jout-SW-T1"><option value="">-</option><option value="return_to_customer|HERE">Return Same Unit</option></select>'; document.body.appendChild(d);
      document.getElementById('jt-SW-T1').value = type; document.getElementById('jw-SW-T1').value = 'CHECKED/CLEANED'; document.getElementById('jout-SW-T1').value = 'return_to_customer|HERE'; let asked = ''; window.confirm = (s) => { asked = String(s); return conf; }; calls.length = 0; toasts.length = 0;
      APP.data.service[0].app_sn = 'OP155003703'; await saveInlineUpdate('SW-T1', true); return { asked, calls: calls.length, toast: toasts[toasts.length - 1] || '' }; };
    out.mismatchNo = await run('500 S APP', false); out.mismatchYes = await run('500 S APP', true); out.match = await run('100 APP', false);
    return out;
  }, rows);
  await br.close();
  ok(/is a 100 series serial/.test(r.cases[0]) && r.cases[1] === '' && r.cases[2] === '' && /is an S series serial/.test(r.cases[3]) && r.cases[4] === '' && r.cases[5] === '' && r.cases[6] === '' && r.cases[7] === '' && r.cases[8] === '', 'the check reads each serial and type pair correctly: ' + JSON.stringify(r.cases.map(x => x ? x.slice(0, 40) : '')));
  ok(r.n > 500 && r.disagree === 0, 'on all ' + r.n + ' real units the check agrees with an independent recomputation (disagreements: ' + r.disagree + '); ' + r.flagged + ' units currently carry a mismatch: ' + r.flaggedList.join(', '));
  ok(/is a 100 series serial/.test(r.mismatchNo.asked) && r.mismatchNo.calls === 0, 'Active Jobs asks before sending on a mismatched unit, and declining sends nothing: ' + r.mismatchNo.asked.slice(0, 70));
  ok(/is a 100 series serial/.test(r.mismatchYes.asked), 'accepting lets it continue to the normal save');
  ok(r.match.asked === '', 'a matching type never asks');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
