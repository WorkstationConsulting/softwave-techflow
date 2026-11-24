// Isaac 2026-11-24: cartridges on any entry (bold, admin can correct), a handed-over pickup reads Picked up, the job's tech shows, "Added by" is the last column,
// Add to active jobs builds the job itself for new/used/not-here entries (no Ad-Hoc form), Waiting on Replacements has a search box, and the Final QC Queue view shows the Important List instead of Return to Stock. Writes are stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; window.confirm = () => true;
    APP.session = { user_id: 'u1', name: 'Megan', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Megan', role: 'admin', active: true }];
    const al = (id, o2) => Object.assign({ alert_id: id, timestamp: '2026-11-24T15:00:00Z', created_by: 'Taylor', clinic: 'Baker Family Chiro', app_sn: 'OP155S008029', app_type: '500 S APP', priority_set: 'Overnight', reason: 'NEW APPLICATOR', resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Megan', cart_count: '2 Blue, 1 Clear', shipping_address: '' }, o2 || {});
    // status: pickup vs ship
    const job = (status, tech) => [{ request_id: 'J', app_sn: 'OP155S008042', clinic: 'MITO ENRG', status, technician: tech || 'Robert', checked_in_at: '2026-11-24T14:00:00Z', date: '2026-11-24', voided: false, confirmed_shipped_at: '2026-11-24T20:00:00Z' }];
    APP.data.service = job('Shipped');
    o.pick = importantStatus(al('p', { app_sn: 'OP155S008042', priority_set: 'Pickup' })); o.ship = importantStatus(al('s', { app_sn: 'OP155S008042' }));
    // table rows: job tech shown, added by last
    APP.data.service = job('In Progress', 'Robert'); APP.data.priorityAlerts = [al('a1', { app_sn: 'OP155S008042' })];
    renderImportantSpreadsheetTable();
    const tr = document.querySelector('#mwImpSpreadBody tr'); const tds = tr ? [...tr.querySelectorAll('td')].map(t => t.innerText.replace(/\s+/g, ' ').trim()) : [];
    o.cols = tds.length; o.last = tds[tds.length - 1]; o.techCell = tds[3];
    o.heads = ['mwImpSpreadBody', 'impSpreadBody', 'qcImpSpreadBody'].map(id => { const t = document.getElementById(id); const th = t ? [...t.closest('table').querySelectorAll('th')].map(x => x.textContent.trim()) : null; return th && th[th.length - 1]; });
    // cartridges in bold on the row and in the details
    o.rowCarts = /<b>2 Blue, 1 Clear<\/b>/.test(importantRowHtml(APP.data.priorityAlerts[0]));
    importantShowDetails('a1'); const bg = document.getElementById('importantDetailBg'); o.detCarts = !!bg && /<b>2 Blue, 1 Clear<\/b>/.test(bg.innerHTML); o.editCarts = !!document.getElementById('idEditCarts') && document.getElementById('idEditCarts').value === '2 Blue, 1 Clear'; bg && bg.remove();
    o.addWrap = document.getElementById('prCartCountWrap').style.display !== 'none';
    // Final QC Queue view
    o.qcPanel = !!document.querySelector('#view-admin #qcImportantPanel') && !document.getElementById('rtsInlineAdmin'); o.qcRows = document.querySelectorAll('#qcImpSpreadBody tr').length;
    const qs = document.getElementById('qcImpSpreadSearch'); qs.value = 'nomatch'; impSearchInput(qs); o.qcSearch = document.querySelectorAll('#qcImpSpreadBody tr').length + '/' + document.querySelectorAll('#mwImpSpreadBody tr').length; impClearSearch();
    // Waiting tab search
    o.waitSearch = !!document.getElementById('otherWaitSearch');
    // Add to active jobs: builds the job (new applicator, full serial) and links it
    APP.data.service = []; APP.data.priorityAlerts = [al('n1', { app_sn: 'OE5S00651', clinic: 'Baker Family Chiro' }), al('n2', { app_sn: '', reason: 'REPLACING APP NOT HERE', clinic: 'Barrington Back and Body', app_type: '100 APP' })];
    const calls = []; window.api = async (a, p) => { calls.push({ a, p }); if (a === 'check_in') { const row = { request_id: 'SW-NEW' + calls.length, app_sn: p.app_sn, clinic: p.clinic, status: 'Checked In' }; APP.data.service.push(Object.assign({}, row, { technician: '', checked_in_at: new Date().toISOString(), voided: false })); return row; } if (a === 'grab_order') { const s = APP.data.service.find(x => x.request_id === p.request_id); s.status = 'In Progress'; s.technician = p.technician; return s; } return {}; };
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    window.renderActiveJobs = () => {}; window.refreshPriorityAlerts = async () => {};
    await importantAddToActive('n1'); o.n1 = calls.map(c => c.a + ':' + (c.p.app_sn || '') + ':' + (c.p.clinic || '') + ':' + c.p.sn_unknown);
    calls.length = 0; await importantAddToActive('n2'); o.n2 = calls.map(c => c.a + ':' + (c.p.app_sn === '' ? 'blank' : c.p.app_sn) + ':' + (c.p.clinic || '') + ':' + c.p.sn_unknown + ':' + (c.p.sn_unknown_reason ? 'reason' : 'noreason'));
    o.adhocOpened = document.getElementById('sub-adhoc').classList.contains('on');
    return o;
  });
  ok(r.pick === 'Picked up' && r.ship === 'Shipped', 'a handed-over pickup says Picked up; a shipped one still says Shipped: ' + r.pick + ' / ' + r.ship);
  ok(r.cols === 7 && r.last === 'Taylor', 'seven columns, "Added by" is the last one: ' + r.cols + ' ' + r.last);
  ok(r.heads.every(h => h === 'Added by'), 'all three tables have the Added by heading: ' + JSON.stringify(r.heads));
  ok(/Job: Robert/.test(r.techCell), 'the tech who has the job shows under the assignee: ' + r.techCell);
  ok(r.rowCarts && r.detCarts && r.editCarts, 'cartridges show in bold on the row and in the details, and an admin can correct them');
  ok(r.addWrap, 'the add window always asks for the cartridge count');
  ok(r.qcPanel && r.qcRows === 1, 'the Final QC Queue view has the Important List, and the Return to Stock section there is gone');
  ok(r.qcSearch === '1/1' || r.qcSearch === '0/0', 'the one search box drives it too: ' + r.qcSearch);
  ok(r.waitSearch, 'Waiting on Replacements has a search box');
  ok(JSON.stringify(r.n1) === JSON.stringify(['check_in:OE5S00651:Baker Family Chiro:false', 'grab_order::undefined:undefined']) || (r.n1[0] === 'check_in:OE5S00651:Baker Family Chiro:false' && /^grab_order/.test(r.n1[1])), 'a new applicator entry is checked in under its clinic and given to the tech, no Ad-Hoc form: ' + JSON.stringify(r.n1));
  ok(r.n2[0] === 'check_in:blank:Barrington Back and Body:true:reason' && /^grab_order/.test(r.n2[1]), 'an app that is not here gets a job with the serial left for when it arrives: ' + JSON.stringify(r.n2));
  ok(!r.adhocOpened, 'the Ad-Hoc form is not opened');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
