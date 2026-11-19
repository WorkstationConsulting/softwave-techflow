// Isaac 2026-11-18 (fifth reply): CARTS reason, a claimed cart reads In progress, Final QC (Leithan) and admins on the claim list, cart tracking in handled history, "On Important List" wording.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = (m) => { (window.__t = window.__t || []).push(String(m)); };
    // Flag Priority: CARTS reason
    const rs = document.getElementById('prReasonType'); o.hasReason = [...rs.options].some(x => x.value === 'CARTS');
    rs.value = 'CARTS'; prReasonChanged(); o.type = document.getElementById('prType').value; o.cartVisible = document.getElementById('prCartCountWrap').style.display !== 'none';
    document.getElementById('prType').value = 'S CART'; prReasonChanged(); o.keepS = document.getElementById('prType').value;
    // statuses
    const al = (over) => Object.assign({ alert_id: 'c1', app_sn: '', app_type: '100 CART', clinic: 'Clinic', reason: 'CARTS', priority_set: 'Overnight', picked_up_by_id: null, picked_up_by: '', resolved: false, timestamp: '2026-11-17T15:00:00Z', cart_count: '3' }, over || {});
    o.open = importantStatus(al()); o.claimed = importantStatus(al({ picked_up_by_id: 'u-b', picked_up_by: 'Leithan' }));
    // rows by role
    APP.data.users = [{ user_id: 'u-b', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }, { user_id: 'u-a', name: 'Tobiloba', role: 'admin', active: true }, { user_id: 'u-a2', name: 'Other Admin', role: 'admin', active: true }, { user_id: 'u-t', name: 'Tech', role: 'tech', active: true }, { user_id: 'u-c', name: 'CS', role: 'cs', active: true }];
    APP.data.service = [];
    APP.data.priorityAlerts = [al()];
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="impSpreadBody"></tbody></table><input id="impSpreadSearch"><span id="impSpreadCount"></span>');
    const render = (id, role) => { APP.session = { user_id: id, name: role, role, view_only: false }; renderImportantSpreadsheetBody({ body: 'impSpreadBody', search: 'impSpreadSearch', count: 'impSpreadCount' }); return document.getElementById('impSpreadBody').innerHTML; };
    const billing = render('u-b', 'billing'); o.billingClaim = /Claim/.test(billing); o.billingHandled = /Mark Handled/.test(billing);
    const admin = render('u-a2', 'admin'); o.adminOpts = [...document.querySelectorAll('#impSpreadBody select[onchange^="assignImportantAlert"] option')].map(x => x.textContent);
    // a claimed cart stays on the open list for everyone, with In progress
    APP.data.priorityAlerts = [al({ picked_up_by_id: 'u-b', picked_up_by: 'Leithan' })];
    const tech = render('u-t', 'tech'); o.techSeesClaimed = /Leithan/.test(tech) && /In progress/.test(tech);
    const adm2 = render('u-a2', 'admin'); o.adminSel = document.querySelector('#impSpreadBody select[onchange^="assignImportantAlert"] option[selected]')?.textContent || '';
    // handled history: tracking cell
    APP.data.priorityAlertsHistory = [{ alert_id: 'h1', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Clinic', app_sn: '', app_type: '100 CART', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z', cart_tracking: '' },
      { alert_id: 'h2', timestamp: '2026-11-17T15:00:00Z', created_by: 'x', clinic: 'Clinic 2', app_sn: 'OP155000001', app_type: '100 APP', resolved_by: 'Leithan', resolved_at: '2026-11-18T15:00:00Z' }];
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="impSpreadHistoryBody"></tbody></table><input id="impSpreadHistorySearch"><span id="impSpreadHistoryCount"></span>');
    APP.session = { user_id: 'u-b', name: 'Leithan', role: 'billing', view_only: false };
    renderImportantSpreadsheetHistoryBody({ body: 'impSpreadHistoryBody', search: 'impSpreadHistorySearch', count: 'impSpreadHistoryCount' });
    const rows = [...document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayrow')]; o.cartRowInput = !!rows[0].querySelector('input[id^="ctk-"]'); o.appRowInput = !!rows[1].querySelector('input[id^="ctk-"]');
    // saving the tracking writes one audit line and shows it
    const inserted = []; sb.from = () => ({ insert: async (x) => { inserted.push(x); return { error: null }; } });
    document.getElementById('ctk-h1').value = '1z999aa10123456784'; await saveCartTracking('h1');
    o.audit = inserted[0] ? { action: inserted[0].action, detail: inserted[0].detail } : null; o.shown = document.getElementById('impSpreadHistoryBody').innerText.includes('1Z999AA10123456784');
    document.getElementById('ctk-h1').value = 'abc'; const n = inserted.length; await saveCartTracking('h1'); o.badRejected = inserted.length === n;
    APP.session = { user_id: 'u-c', name: 'CS', role: 'cs', view_only: false }; renderImportantSpreadsheetHistoryBody({ body: 'impSpreadHistoryBody', search: 'impSpreadHistorySearch', count: 'impSpreadHistoryCount' });
    o.csNoInput = !document.querySelector('#impSpreadHistoryBody input[id^="ctk-"]');
    return o;
  });
  ok(r.hasReason && r.type === '100 CART' && r.cartVisible && r.keepS === 'S CART', 'Flag Priority has a CARTS reason that sets a cart App Type, shows the cart count, and keeps S CART if chosen');
  ok(r.open === 'Open' && r.claimed === 'In progress', 'a cart reads Open until claimed, then In progress: ' + r.open + ' / ' + r.claimed);
  ok(r.billingClaim && r.billingHandled, 'Final QC (Leithan) sees Claim and Mark Handled on an open entry');
  ok(r.adminOpts.includes('Leithan') && r.adminOpts.includes('Tobiloba') && r.adminOpts.includes('Tech') && !r.adminOpts.includes('CS') && !r.adminOpts.includes('Other Admin'), 'the assign list has Leithan, the admins and the technicians (not customer service, not yourself): ' + r.adminOpts.join(', '));
  ok(r.techSeesClaimed, 'a claimed cart stays on the open list for a technician, with who has it and In progress');
  ok(r.adminSel === 'Leithan', 'the Technician field shows Leithan once he has claimed: ' + r.adminSel);
  ok(r.cartRowInput && !r.appRowInput, 'handled history gives a cart entry a tracking box, and not an applicator entry');
  ok(r.audit && r.audit.action === 'Important cart tracking' && /1Z999AA10123456784/.test(r.audit.detail) && r.shown, 'saving writes one audit line and the tracking shows: ' + JSON.stringify(r.audit));
  ok(r.badRejected && r.csNoInput, 'a short tracking number is refused, and customer service cannot add tracking');
  const src = require('fs').readFileSync(file, 'utf8');
  ok(/On Important List\$\{flagReason/.test(src) && !/Also flagged in Important List/.test(src), 'the strip reads "On Important List"');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
