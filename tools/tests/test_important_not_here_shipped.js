// Isaac 12/16/2026 (OP155S003025, Moss Chiropractic): REPLACING APP NOT HERE with the serial of a unit that already shipped read "Shipped" and hid "Add to active jobs".
// Rules: that entry can be added (a job with no serial of its own, marked with the serial), it then follows the new job and cannot be added twice; a serial with work still open,
// or work finished after the entry was written, is not offered; a HERE entry is unchanged.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; window.confirm = () => true;
    APP.session = { user_id: 'u1', name: 'Nick', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Nick', role: 'tech', active: true }];
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    ['renderActiveJobs', 'renderImportantSection', 'renderImportantSpreadsheetTable', 'renderLiveRoom', 'refreshHistoryCatalogIfLoaded'].forEach(k => window[k] = () => {}); window.refreshPriorityAlerts = async () => {};
    const sn = 'OP155S003025';
    const al = (reason) => ({ alert_id: 'a1', timestamp: '2026-12-16T16:51:40Z', clinic: 'Moss Chiropractic of Inverness', app_sn: sn, app_type: '350 S APP', priority_set: 'overnight', reason, resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Nick' });
    const job = (x) => Object.assign({ request_id: 'SW-OLD', app_sn: sn, clinic: 'Moss Chiropractic of Inverness', status: 'Shipped', technician: 'John', checked_in_at: '2026-11-24T15:00:00Z', created_at: '2026-11-24T15:00:00Z', work_completed_at: '2026-11-25T15:00:00Z', voided: false, replacement_sn: '' }, x || {});
    const set = (a, rows) => { APP.data.priorityAlerts = [a]; APP.data.service = rows; APP.data.stockState = {}; };
    const can = (x, reason) => { set(al(reason || 'REPLACING APP NOT HERE'), [job(x)]); return importantCanAddToActive(APP.data.priorityAlerts[0]); };
    o.status = (set(al('REPLACING APP NOT HERE'), [job()]), importantStatus(APP.data.priorityAlerts[0]));
    o.btn = /Add to active jobs/.test(importantRowHtml(APP.data.priorityAlerts[0]));
    let sent = null;
    window.api = async (a, p) => { if (a === 'check_in') { sent = p; const row = { request_id: 'SW-NEW', app_sn: '', clinic: p.clinic, status: 'Checked In', technician: '', checked_in_at: '2026-12-16T19:30:00Z', created_at: '2026-12-16T19:30:00Z', check_in_notes: p.notes, tech_notes: p.notes, voided: false }; APP.data.service.push(row); return row; } return {}; };
    window.claimNewAdHocEntry = async (c) => Object.assign(c, { status: 'In Progress', technician: 'Nick' });
    await importantAddToActive('a1');
    o.sent = sent; o.jobId = (importantUnitFor(APP.data.priorityAlerts[0]) || {}).request_id;
    o.after = importantStatus(APP.data.priorityAlerts[0]); o.again = importantCanAddToActive(APP.data.priorityAlerts[0]);
    o.mark = importantIsNotHereSnJob(APP.data.service[1]); o.noRecv = jobHasNoReceivedUnit(APP.data.service[1]);
    const nj = APP.data.service[1]; nj.status = 'Pending Final QC'; o.qc = importantStatus(APP.data.priorityAlerts[0]);
    o.open = can({ status: 'In Progress' }); o.finalQc = can({ status: 'Pending Final QC', replacement_sn: 'OP155S007050' });
    o.shippedAfter = can({ confirmed_shipped_at: '2026-12-17T15:00:00Z', replacement_sn: 'OP155S007050' });
    o.doneAfter = can({ work_completed_at: '2026-12-16T20:00:00Z' });
    o.replNoProof = can({ replacement_sn: 'OP155S007050' });
    o.here = can({}, 'REPLACING APP HERE');
    return o;
  });
  ok(r.btn && r.status === 'Assigned', 'serial that shipped before the entry: not shown as Shipped, Add to active jobs shows (' + r.status + ')');
  ok(r.sent && r.sent.app_sn === '' && r.sent.notes.includes('(unit not here: OP155S003025)'), 'the new job has no incoming serial and is marked with the serial that is out');
  ok(r.mark && r.noRecv, 'it is a Replacement For App Not Here job and cannot be sent as Return Same Unit');
  ok(r.jobId === 'SW-NEW' && r.after === 'In progress' && r.qc === 'Waiting for Final QC', 'the entry follows the new job (' + r.after + ' -> ' + r.qc + ')');
  ok(!r.again, 'it cannot be added twice');
  ok(!r.open && !r.finalQc, 'a serial with work open or in Final QC is not offered');
  ok(!r.shippedAfter && !r.doneAfter && !r.replNoProof, 'work finished after the entry, or a replacement with no proof it left, is not offered again');
  ok(!r.here, 'a HERE entry is unchanged');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
