// Scrap approval (Isaac 2026-11-09 call). Run: node tools/tests/test_scrap_approval.js [file]. Server stubbed; nothing is written.
// Rules asserted: a scrap finished before the cut-over date is already approved; a new one waits; only an admin (not view-only) can approve;
// approving records one audit_log row naming the admin and the waiting list shrinks; the bell shows the waiting scraps to an admin only; the Scrapped tab shows the status.
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u-admin', name: 'Admin One', initials: 'AO', role: 'admin', active: true }, { user_id: 'u-tech', name: 'Tech One', initials: 'TO', role: 'tech', active: true }];
    APP.data.users = users; APP.deviceAuthed = false; window.toast = (m) => { (window.__toasts = window.__toasts || []).push(m); };
    const login = (u, view) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0, view_only: !!view }; document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); };
    const mk = (id, sn, done) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ Clinic', swid: 99999, status: 'out_of_order', technician: 'u-tech', work_done: 'SCRAP', app_type: 'OP155S', checked_in_at: done, work_completed_at: done, voided: false, tech_notes: 'worn out' }, {});
    APP.data.service = [mk('SW-ZS01', 'OP155S990001', '2026-11-01T15:00:00Z'), mk('SW-ZS02', 'OP155S990002', '2026-11-12T15:00:00Z'), mk('SW-ZS03', 'OP155S990003', '2026-11-12T16:00:00Z')];
    const inserted = []; const rowsOut = [];
    sb.from = () => { const q = { select: () => q, eq: () => q, order: () => q, range: () => q, limit: () => q, insert: async (x) => { inserted.push(x); rowsOut.push({ request_id: x.request_id, actor: x.actor, created_at: new Date().toISOString() }); return { error: null }; }, then: (res) => res({ data: rowsOut.slice(), error: null }) }; return q; };
    window.confirm = () => true;
    const out = {};
    login(users[0]); buildNav(); APP.data.scrapApprovals = new Map();
    out.waitingIds = scrapsAwaitingApproval().map(x => x.request_id);
    out.legacyApproved = !scrapNeedsApproval(APP.data.service[0]);
    out.adminCan = canApproveScrap();
    renderMoveFeed(); out.bellAdmin = (document.getElementById('moveFeedList') || {}).innerHTML.includes('Scrap waiting for your approval (2)');
    out.bellBadge = (document.getElementById('moveFeedBellBadge') || {}).textContent;
    renderScrappedTab(); const body = document.getElementById('scrappedBody').innerHTML; out.tabButtons = (body.match(/Approve scrap/g) || []).length;
    await approveScrap('SW-ZS02'); out.inserted = inserted.map(x => ({ action: x.action, request_id: x.request_id, actor: x.actor, detail: x.detail }));
    out.waitingAfter = scrapsAwaitingApproval().map(x => x.request_id);
    out.tabAfter = document.getElementById('scrappedBody').innerHTML.includes('Approved by Admin One');
    await approveScrap('SW-ZS02'); out.noDouble = inserted.length === 1;
    login(users[1]); renderMoveFeed(); out.bellTech = !(document.getElementById('moveFeedList') || {}).innerHTML.includes('Scrap waiting for your approval');
    out.techCan = canApproveScrap(); renderScrappedTab(); const tb = document.getElementById('scrappedBody').innerHTML; out.techSees = tb.includes('Waiting for approval') && !tb.includes('Approve scrap');
    const n0 = inserted.length; await approveScrap('SW-ZS03'); out.techBlocked = inserted.length === n0;
    login(users[0], true); out.viewOnlyCan = canApproveScrap();
    return out;
  });
  await b.close();
  ok(JSON.stringify([...r.waitingIds].sort()) === JSON.stringify(['SW-ZS02', 'SW-ZS03']) && r.legacyApproved, 'a scrap finished before the cut-over is already approved; the two new ones wait: ' + JSON.stringify(r.waitingIds));
  ok(r.adminCan && r.bellAdmin && r.bellBadge === '2', 'admin sees "Scrap waiting for your approval (2)" in the bell, badge ' + r.bellBadge);
  ok(r.tabButtons === 2, 'Scrapped tab shows an Approve scrap button for each waiting unit: ' + r.tabButtons);
  ok(r.inserted.length === 1 && r.inserted[0].action === 'Scrap approved' && r.inserted[0].request_id === 'SW-ZS02' && r.inserted[0].actor === 'u-admin' && /approved by Admin One/.test(r.inserted[0].detail), 'approving writes one audit_log row naming the admin: ' + JSON.stringify(r.inserted));
  ok(JSON.stringify(r.waitingAfter) === JSON.stringify(['SW-ZS03']) && r.tabAfter && r.noDouble, 'the approved unit leaves the waiting list, shows "Approved by Admin One", and cannot be approved twice');
  ok(r.bellTech && !r.techCan && r.techSees && r.techBlocked, 'a technician can see scraps waiting but has no Approve button, no bell block, and the action is refused');
  ok(!r.viewOnlyCan, 'a view-only admin cannot approve');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
