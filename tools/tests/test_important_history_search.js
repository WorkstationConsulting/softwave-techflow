// Handled history (12/03/2026): a handled entry can be found by the serial on its job or the unit that was sent, even when the entry only says "OP155S",
// and it appears in the history as soon as it is marked handled. Made-up names, all writes are stubbed. Run: node tools/tests/test_important_history_search.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const realApi = window.api; window.toast = () => {};
    APP.session = { user_id: 'a1', name: 'Ada', role: 'admin', view_only: false };
    const entry = { alert_id: 'e1', timestamp: '2026-12-01T14:00:00Z', clinic: 'Zz One Clinic', app_sn: 'OP155S', app_type: '500 S APP', reason: 'REPLACING APP NOT HERE', resolved: true, resolved_at: '2026-12-01T20:00:00Z' };
    APP.data.service = [{ request_id: 'SW-A', app_sn: '', replacement_sn: 'OP155S990011', clinic: 'Zz One Clinic', status: 'Shipped', technician: 'Cal', created_at: '2026-12-01T15:00:00Z', checked_in_at: '2026-12-01T15:00:00Z' }];
    APP.data.priorityAlertsHistory = [entry];
    const shown = (q) => { document.getElementById('impSpreadHistorySearch').value = q; renderImportantSpreadsheetHistoryTable(); return document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayrow').length; };
    o.bySent = shown('990011'); o.byClinic = shown('zz one'); o.byOther = shown('777777'); shown('');
    let reloaded = 0; window.refreshPriorityAlerts = async () => {}; window.refreshPriorityAlertsHistory = async () => { reloaded++; };
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [{ app_sn: 'OP155S' }], error: null }) : () => q, apply: () => q }); return q; };
    APP.data.priorityAlerts = [Object.assign({}, entry, { resolved: false })];
    await realApi('resolve_priority_alert', { alert_id: 'e1' }); o.afterHandled = reloaded;
    APP.data.priorityAlerts = [Object.assign({}, entry, { resolved: false })];
    await realApi('delete_priority_alert', { alert_id: 'e1' }); o.afterDelete = reloaded - o.afterHandled;
    return o;
  });
  ok(r.bySent === 1 && r.byClinic === 1 && r.byOther === 0, 'found by the unit that was sent and by customer, not by an unrelated serial: ' + [r.bySent, r.byClinic, r.byOther].join('/'));
  ok(r.afterHandled === 1 && r.afterDelete === 1, 'the history reloads after Mark Handled and after Delete: ' + r.afterHandled + '/' + r.afterDelete);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
