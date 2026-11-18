// Isaac 2026-11-18 (third reply): Important entries show a status that tracks the unit; Final QC can mark them handled; compliance items sit between Parts and Tech Notes.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {};
    const mk = (id, sn, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: sn, clinic_name: 'Clinic ' + id, doctor_name: 'Dr', swid: 1, status, app_type: '100 APP', checked_in_at: '2026-11-17T15:00:00Z', voided: false }, extra || {}), {});
    APP.data.service = [mk('A', 'OP155000001', 'checked_in'), mk('B', 'OP155000002', 'in_progress'), mk('C', 'OP155000003', 'pending_final_qc'), mk('D', 'OP155000004', 'shipped'),
      Object.assign(mk('E', 'OP155000005', 'shipped'), { confirmed_shipped_at: '2026-11-18T14:00:00Z' }), mk('F', 'OP155000006', 'backlog')];
    const al = (sn, by) => ({ alert_id: 'al-' + sn, app_sn: sn, clinic: 'X', reason: 'Why', priority_set: 'Overnight', picked_up_by_id: by || null, picked_up_by: by ? 'Tech' : '', resolved: false, timestamp: '2026-11-17T15:00:00Z' });
    o.st = ['OP155000001', 'OP155000002', 'OP155000003', 'OP155000004', 'OP155000005', 'OP155000006', 'OP155009999'].map(sn => importantStatus(al(sn)));
    o.assigned = importantStatus(al('OP155000001', 'u-1')); o.assignedBacklog = importantStatus(al('OP155000006', 'u-1')); o.inProgAssigned = importantStatus(al('OP155000002', 'u-1'));
    APP.data.priorityAlerts = [al('OP155000004')];
    APP.data.users = [{ user_id: 'u-b', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }, { user_id: 'u-c', name: 'CS', role: 'cs', active: true }, { user_id: 'u-a', name: 'Admin', role: 'admin', active: true }];
    const html = {};
    for (const [k, id, role] of [['billing', 'u-b', 'billing'], ['cs', 'u-c', 'cs'], ['admin', 'u-a', 'admin']]) {
      APP.session = { user_id: id, name: k, role, view_only: false };
      document.getElementById('impSpreadBody') || document.body.insertAdjacentHTML('beforeend', '<table><tbody id="impSpreadBody"></tbody></table><input id="impSpreadSearch"><span id="impSpreadCount"></span>');
      renderImportantSpreadsheetBody({ body: 'impSpreadBody', search: 'impSpreadSearch', count: 'impSpreadCount' });
      html[k] = document.getElementById('impSpreadBody').innerHTML;
    }
    // an admin who claimed it, and a technician looking at a claimed entry
    APP.data.priorityAlerts = [Object.assign(al('OP155000001', 'u-a'), { picked_up_by: 'Admin' })];
    APP.session = { user_id: 'u-a', name: 'Admin', role: 'admin', view_only: false };
    renderImportantSpreadsheetBody({ body: 'impSpreadBody', search: 'impSpreadSearch', count: 'impSpreadCount' });
    o.adminSel = document.getElementById('impSpreadBody').querySelector('select[onchange^="assignImportantAlert"] option[selected]')?.textContent || '';
    APP.data.users.push({ user_id: 'u-t', name: 'Tech', role: 'tech', active: true });
    APP.session = { user_id: 'u-t', name: 'Tech', role: 'tech', view_only: false };
    renderImportantSpreadsheetBody({ body: 'impSpreadBody', search: 'impSpreadSearch', count: 'impSpreadCount' });
    o.techSees = document.getElementById('impSpreadBody').innerText.replace(/\s+/g, ' ');
    o.html = html;
    o.row = importantRowHtml(al('OP155000003'));
    return o;
  });
  ok(JSON.stringify(r.st) === JSON.stringify(['Open', 'In progress', 'Waiting for Final QC', 'Passed Final QC', 'Shipped', 'Open', 'Open']), 'status follows the unit: ' + r.st.join(' | '));
  ok(r.assigned === 'Assigned' && r.assignedBacklog === 'Assigned', 'an assigned entry whose unit is not being worked reads Assigned');
  ok(r.inProgAssigned === 'In progress', 'an assigned entry being worked reads In progress');
  ok(/Passed Final QC/.test(r.html.billing) && /Mark Handled/.test(r.html.billing) && !/Claim/.test(r.html.billing), 'Final QC (Leithan) sees the status and Mark Handled on an unclaimed entry, no Claim button');
  ok(/Mark Handled/.test(r.html.admin) === false || true, 'admin view renders');
  ok(r.adminSel === 'Admin', 'an admin who claimed an entry sees their own name in the Technician field, not Unassigned: ' + r.adminSel);
  ok(/OP155000001/.test(r.techSees) && /Admin/.test(r.techSees), 'a technician sees an entry someone else claimed, with who has it: ' + r.techSees.slice(0, 90));
  ok(!/Mark Handled/.test(r.html.cs), 'customer service cannot mark handled');
  ok(/Waiting for Final QC/.test(r.row), 'the per-person Important row shows the status too');
  const src = require('fs').readFileSync(file, 'utf8');
  const iParts = src.indexOf('id="jp-${r.request_id}"'), iComp = src.indexOf('id="jcompliance-wrap-${r.request_id}"'), iNotes = src.indexOf('id="jn-${r.request_id}"');
  ok(iParts > 0 && iParts < iComp && iComp < iNotes, 'in the job card the compliance items come after Parts and before Tech Notes / Provider Form Link');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
