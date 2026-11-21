// Isaac 2026-11-09: (1) "Don't Have It Yet" adds the job to Waiting on Replacement showing the clinic's own serial, and the unit does NOT go into TRT Stock yet;
// (2) Complete service on a clinic's Return to Stock job needs a replacement serial; (3) the tab is "Awaiting Original Return" with its description. Server stubbed.
// node tools/tests/test_dont_have_yet_awaiting.js [file]
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u-1', name: 'Tech One', initials: 'T1', role: 'admin', active: true }]; APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: 'u-1', name: 'Tech One', initials: 'T1', role: 'admin', colorIdx: 0, view_only: false }; (APP.data.users.find(u => u.user_id === APP.session.user_id) || {}).can_triage_ready_queue = true; // Return to Stock is the check-in desk only: run as that account
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const mk = mapServiceRow({ request_id: 'SW-ZZ1', app_sn: 'OP155S990001', clinic_name: 'ZZ Clinic', swid: 99999, status: 'in_progress', technician: 'u-1', work_done: 'RETURN TO STOCK', app_type: '350 S APP', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {});
    mk.technician = 'Tech One'; APP.data.service = [mk]; APP.data.workTypes = ['RETURN TO STOCK', 'REPLACEMENT']; buildNav();
    const calls = []; const toasts = []; window.api = async (n, p) => { calls.push([n, JSON.parse(JSON.stringify(p || {}))]); return n === 'list_ready_queue' ? [] : { status: 'ok', request_id: p && p.request_id }; };
    window.toast = (m) => toasts.push(m); window.confirm = () => true; window.openNoProviderFormConfirm = (a, b2, cb) => cb();
    goTo('mywork'); renderActiveJobs();
    const out = {}; const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    set('jt-SW-ZZ1', '350 S APP'); set('jw-SW-ZZ1', 'RETURN TO STOCK'); set('jrsn-SW-ZZ1', '');
    await sendJobToBacklogWaitingReplacement('SW-ZZ1');
    out.dhyCalls = calls.map(c => c[0]); const up = calls.find(c => c[0] === 'update_status'); out.dhyStatus = up && up[1].status;
    calls.length = 0; toasts.length = 0;
    await saveInlineUpdate('SW-ZZ1', true);
    out.gateCalls = calls.map(c => c[0]); out.gateToast = toasts.join(' | ');
    // waiting card shows the clinic's own serial
    const w = mapServiceRow({ request_id: 'SW-ZZ2', app_sn: 'OP155S990002', clinic_name: 'ZZ Clinic', swid: 99999, status: 'waiting_replacement', technician: 'u-1', work_done: 'RETURN TO STOCK', app_type: '350 S APP', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {});
    w.technician = 'Tech One'; APP.data.service.push(w); renderWaitingReplacement();
    out.waitCard = (document.getElementById('waitingReplacementList') || document.body).innerHTML.includes('OP155S990002') && document.body.innerHTML.includes("clinic's unit");
    out.tabLabel = document.getElementById('stabReplacedStock') ? document.getElementById('stabReplacedStock').textContent.trim() : (document.querySelector('#replacedStockPanel .p-title') || {}).textContent.trim(); out.panel = document.body.innerHTML;
    return out;
  });
  await b.close();
  const src = fs.readFileSync(file, 'utf8');
  ok(r.dhyStatus === 'Waiting for Replacement' && !r.dhyCalls.includes('complete_return_to_stock'), 'Don\'t Have It Yet sends the job to Waiting for Replacement and does NOT put the unit into TRT Stock: ' + JSON.stringify(r.dhyCalls));
  ok(r.gateCalls.length === 0 && /replacement serial/i.test(r.gateToast), 'Complete service with no replacement serial is refused and nothing is saved: ' + r.gateToast);
  ok(r.waitCard, 'the waiting-on-replacement card shows the clinic\'s own serial, labelled "clinic\'s unit"');
  ok(/^Waiting Return/.test(r.tabLabel) && /We sent a replacement and the clinic's original unit has not come in yet/.test(r.panel) && !/Clinic Replaced TRT Stock/.test(src), 'the tab is Waiting Return (Isaac 2026-11-21) with its description; the old name is gone everywhere: ' + r.tabLabel);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
