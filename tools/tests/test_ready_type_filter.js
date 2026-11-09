// Isaac 2026-11-09: Ready Queue filter chips by App Type with counts; a scrap lists under TRT Stock > Scrap only after approval. Server stubbed. node tools/tests/test_ready_type_filter.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u-admin', name: 'Admin One', initials: 'AO', role: 'admin', active: true }]; APP.data.users = users; APP.deviceAuthed = false; window.toast = () => {};
    APP.session = { user_id: 'u-admin', name: 'Admin One', initials: 'AO', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav(); goTo('mywork');
    const mk = (id, sn, type, clinic) => ({ request_id: id, app_sn: sn, app_type: type, clinic: clinic || 'ZZ Clinic', priority: 'Regular', date: '2026-11-09', work_done: 'REPAIR', doctor: '' });
    readyQueueCache = [mk('R1', 'OP155000001', '100 APP'), mk('R2', 'OP155000002', '100 APP'), mk('R3', 'OP155S000003', '350 S APP'), mk('R4', 'OP155S000004', '350 S APP'), mk('R5', 'OP155S000005', '350 S APP'), mk('R6', 'OP155S000006', '200 S APP', 'Other Clinic'), mk('R7', 'OP155000007', '')];
    const out = {}; const chips = () => Array.from(document.querySelectorAll('#readyTypeChips button')).map(x => x.textContent.trim());
    const rows = () => document.querySelectorAll('#readyList .ready-row').length;
    readyTypeFilter = 'all'; renderReadyQueueBody(); out.chips = chips(); out.allRows = rows();
    readyTypeSet('350 S APP'); out.s350Rows = rows(); out.s350Text = document.getElementById('readyList').textContent.includes('OP155S000003') && !document.getElementById('readyList').textContent.includes('OP155000001');
    document.getElementById('readyQueueSearch').value = 'other clinic'; renderReadyQueueBody(); out.afterSearchChips = chips(); out.afterSearchRows = rows();
    document.getElementById('readyQueueSearch').value = ''; readyTypeFilter = 'all'; renderReadyQueueBody(); out.back = rows();
    // scrap shown under TRT Stock > Scrap only after approval
    const sc = (id, sn, done) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ Clinic', swid: 99999, status: 'out_of_order', technician: 'u-admin', work_done: 'SCRAP', app_type: 'OP155S', checked_in_at: done, work_completed_at: done, voided: false, tech_notes: 'worn' }, {});
    APP.data.service = [sc('SW-ZS01', 'OP155S990001', '2026-11-01T15:00:00Z'), sc('SW-ZS02', 'OP155S990002', '2026-11-12T15:00:00Z'), sc('SW-ZS03', 'OP155S990003', '2026-11-12T16:00:00Z')];
    APP.data.scrapApprovals = new Map([['SW-ZS03', { request_id: 'SW-ZS03', actor: 'u-admin' }]]);
    trtStockSubTab = 'scrap'; renderTrtStockTab(); const html = document.getElementById('trtStockList') ? document.getElementById('trtStockList').innerHTML : document.body.innerHTML;
    out.scrapListsOld = html.includes('OP155S990001'); out.scrapListsApproved = html.includes('OP155S990003'); out.scrapHidesPending = !html.includes('OP155S990002');
    return out;
  });
  await b.close();
  ok(JSON.stringify(r.chips) === JSON.stringify(['All · 7', '100 APP · 2', '200 S APP · 1', '350 S APP · 3', 'No type · 1']), 'chips list every app type waiting, in order, with counts: ' + JSON.stringify(r.chips));
  ok(r.allRows === 7 && r.s350Rows === 3 && r.s350Text, 'All shows 7; the 350 S APP chip narrows the list to exactly its 3 units');
  ok(JSON.stringify(r.afterSearchChips) === JSON.stringify(['All · 1', '200 S APP · 1']) && r.afterSearchRows === 1, 'counts follow the search box: ' + JSON.stringify(r.afterSearchChips));
  ok(r.back === 7, 'switching back to All shows everything again');
  ok(r.scrapListsOld && r.scrapListsApproved && r.scrapHidesPending, 'TRT Stock Scrap lists old scraps and approved ones, and hides a scrap still waiting for approval');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
