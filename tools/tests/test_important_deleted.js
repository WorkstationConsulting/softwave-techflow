// Important List (12/03/2026): nothing disappears without a trace. A delete writes a full record first and does not happen if that fails; the handled history
// lists what was deleted; the delete box warns when the unit was worked on; an entry with no job says why. Made-up names, all writes are stubbed.
// Run: node tools/tests/test_important_deleted.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}, toasts = [], steps = []; let logFails = false; const realApi = window.api;
    window.toast = (m) => toasts.push(String(m)); window.refreshPriorityAlerts = async () => {};
    window.techIdToName = (id) => ({ a1: 'Ada', t1: 'Cal' })[id] || '';
    APP.session = { user_id: 'a1', name: 'Ada', role: 'admin', view_only: false };
    sb.from = (tbl) => { let kind = ''; const q = new Proxy(function () {}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: [], error: (kind === 'insert' && logFails) ? { message: 'down' } : null }); if (k === 'insert' || k === 'delete') return (v) => { kind = k; steps.push({ tbl, kind: k, v }); return q; }; return () => q; }, apply: () => q }); return q; };
    const entry = { alert_id: 'e1', timestamp: '2026-12-01T14:00:00Z', created_by: 'Ada', clinic: 'Zz One Clinic', app_sn: 'OP155S990001', app_type: '500 S APP', reason: 'HERE · ship today\nplease', picked_up_by: 'Cal', picked_up_by_id: 't1', priority_set: 'Overnight' };
    const job = { request_id: 'SW-A', app_sn: 'OP155S990001', clinic: 'Zz One Clinic', status: 'Shipped', technician: 'Cal', created_at: '2026-12-01T15:00:00Z', checked_in_at: '2026-12-01T15:00:00Z', tracking: '1ZTEST' };
    APP.data.service = [job]; APP.data.priorityAlerts = [entry];
    await realApi('delete_priority_alert', { alert_id: 'e1' });
    o.order = steps.map(s => s.tbl + ':' + s.kind).join(','); o.detail = steps[0] && steps[0].v.detail;
    steps.length = 0; logFails = true; APP.data.priorityAlerts = [entry];
    const res = await realApi('delete_priority_alert', { alert_id: 'e1' });
    o.noDelete = res === null && !steps.some(s => s.kind === 'delete') && toasts.some(t => /Not deleted/.test(t));
    confirmDeleteImportantSpreadsheetAlert('e1'); o.warn = document.getElementById('deleteAlertConfirmDesc').textContent;
    APP.data.service = []; confirmDeleteImportantSpreadsheetAlert('e1'); o.noWarn = document.getElementById('deleteAlertConfirmDesc').textContent;
    const line = (action, detail, at, sn) => ({ action, detail, actor: 'a1', app_sn: sn || '', created_at: at });
    const lines = [
      line('Important Spreadsheet entry deleted', o.detail, '2026-12-02T10:00:01Z'), line('Important Spreadsheet entry deleted', o.detail, '2026-12-02T10:00:05Z'),
      line('Important Spreadsheet entry deleted', 'Zz Old Clinic · OP155S', '2026-11-02T10:00:00Z'),
      line('Active job removed (voided)', 'Zz One Clinic · 500 S APP -- removed from Active Jobs by the tech', '2026-12-02T11:00:00Z'),
      line('Active job removed (voided)', 'Zz Not Listed · 500 S APP -- removed from Active Jobs by the tech', '2026-12-02T11:00:00Z'),
    ];
    const del = importantDeletedRows(lines, [entry]); APP.data.importantDeleted = del;
    o.count = del.length; o.kinds = del.map(d => (d.job ? 'job ' : 'entry ') + d.clinic).join('|');
    APP.data.priorityAlertsHistory = []; renderImportantSpreadsheetHistoryTable();
    const body = document.getElementById('impSpreadHistoryBody');
    o.head = body.textContent.replace(/\s+/g, ' ');
    const btn = document.getElementById('impSpreadHistoryDeleted'); o.btn = !btn.hidden && btn.title;
    btn.click(); const pop = () => document.getElementById('importantDeletedBg');
    o.pop = pop().textContent.replace(/\s+/g, ' '); o.popRows = pop().querySelectorAll('#impDelBody tr').length;
    pop().querySelector('#impDelClose').click(); o.shut = !pop();
    document.getElementById('impSpreadHistorySearch').value = 'zz old'; renderImportantSpreadsheetHistoryTable();
    o.hint = body.textContent; btn.click(); o.found = pop().querySelectorAll('#impDelBody tr').length; pop().querySelector('#impDelClose').click();
    document.getElementById('impSpreadHistorySearch').value = ''; APP.data.importantDeleted = []; renderImportantSpreadsheetHistoryTable(); o.noBtn = btn.hidden && getComputedStyle(btn).display === 'none';
    APP.data.importantDeleted = del;
    const cell = (e) => importantJobCell(e).replace(/<[^>]+>/g, '');
    o.carts = cell({ app_sn: '', app_type: '100 CART', clinic: 'Zz Cart Clinic', timestamp: '2026-12-01T10:00:00Z' });
    APP.data.service = [Object.assign({}, job, { status: 'Voided', app_sn: '' })];
    o.removed = cell({ app_sn: 'OP155S', app_type: '500 S APP', clinic: 'Zz One Clinic', timestamp: '2026-12-01T10:00:00Z' });
    o.none = cell({ app_sn: 'OP155S', app_type: '500 S APP', clinic: 'Zz Nobody', timestamp: '2026-12-01T10:00:00Z' });
    return o;
  });
  ok(r.order === 'audit_log:insert,priority_alerts:delete', 'the record is written before the delete: ' + r.order);
  ok(/^Zz One Clinic · OP155S990001 · 500 S APP · HERE ship today please · added by Ada on 12\/01\/2026 · assigned to Cal · job when deleted: Passed Final QC$/.test(r.detail), 'the record says what, who and where it stood: ' + r.detail);
  ok(r.noDelete, 'if the record cannot be written, nothing is deleted and the admin is told');
  ok(/has been worked on/.test(r.warn) && /Mark Handled/.test(r.warn) && !/worked on/.test(r.noWarn), 'the delete box warns only when work was done');
  ok(r.count === 3 && /job Zz One Clinic/.test(r.kinds) && !/Not Listed/.test(r.kinds), 'deleted entries and removed jobs of listed customers show once each: ' + r.kinds);
  ok(r.btn === 'See deleted items' && !/Deleted|Removed by/.test(r.head) && r.popRows === 3 && /Removed by Ada/.test(r.pop) && r.shut, 'deleted items sit behind a trash button, not in the handled table, and open and close');
  ok(/1 deleted item matches/.test(r.hint) && r.found === 1 && r.noBtn, 'a search that only matches a deleted item says so; no button when nothing was deleted');
  ok(r.carts === 'Carts only, no unit to follow' && /job was removed/.test(r.removed) && r.none === 'No job found', 'an entry with no job says why: ' + [r.carts, r.removed, r.none].join(' / '));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
