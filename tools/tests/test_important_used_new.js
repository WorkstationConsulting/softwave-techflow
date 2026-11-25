// Isaac 2026-11-25 call: a USED APPLICATOR / NEW APPLICATOR Important List entry makes a "Used App" / "New App" job, not a replacement. Add to active jobs builds the job without a serial,
// the job opens with Work Performed = None and Outcome = Used App / New App (locked), the outgoing fields say "Used App" / "New App", and claiming an entry whose unit is not here builds the job.
// Stored values are the same as Replacement For App Not Here (billing, Final QC and shipping untouched). Writes are stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; window.confirm = () => { o.confirmed = true; return true; };
    APP.session = { user_id: 'u1', name: 'Megan', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Megan', role: 'tech', active: true }];
    const al = (id, reason, extra) => Object.assign({ alert_id: id, timestamp: '2026-11-25T15:00:00Z', created_by: 'Taylor', clinic: 'Baker Family Chiro', app_sn: '', app_type: '500 S APP', priority_set: 'Overnight', reason, resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Megan', cart_count: '' }, extra || {});
    const job = (id, clinic) => ({ request_id: id, app_sn: '', clinic, status: 'In Progress', technician: 'Megan', checked_in_at: '2026-11-25T14:00:00Z', date: '2026-11-25', voided: false, app_type: '500 S APP', work_done: '', priority: 'Overnight', tech_notes: '', swid: '1' });
    APP.data.workTypes = ['CHECKED/CLEANED', 'REFURB', 'REPAIR', 'REPAIR-REFURB', 'REPLACEMENT', 'REPLACEMENT FOR APP NOT HERE', 'RETURN TO STOCK', 'SCRAP', 'UPGRADE TO'];
    APP.data.priorityAlerts = [al('u', 'USED APPLICATOR', { clinic: 'Baker Family Chiro' }), al('n', 'NEW APPLICATOR', { clinic: 'Circle Chiro' }), al('x', 'REPLACING APP NOT HERE', { clinic: 'Barrington Back and Body' })];
    APP.data.service = [job('SW-U', 'Baker Family Chiro'), job('SW-N', 'Circle Chiro'), Object.assign(job('SW-X', 'Barrington Back and Body'), { work_done: 'REPLACEMENT FOR APP NOT HERE', work_performed: 'none', outcome: 'exchange', shipment_context: 'REPLACING_APP_NOT_HERE' })];
    try { await renderActiveJobs(); } catch (e) { o.renderErr = e.message; }
    const g = id => document.getElementById(id);
    const sel = (id) => { const s = g(id); return s ? { value: s.value, disabled: s.disabled, text: s.options[s.selectedIndex] ? s.options[s.selectedIndex].text : '' } : null; };
    ['U', 'N', 'X'].forEach(k => { o['wp' + k] = sel('jwp-SW-' + k); o['out' + k] = sel('jout-SW-' + k); o['hid' + k] = g('jw-SW-' + k) && g('jw-SW-' + k).value; });
    const card = k => g('ju-SW-' + k) ? g('ju-SW-' + k).innerText : '';
    o.labU = /Used App Type/.test(card('U')) && !/Replacement App Type/.test(card('U')); o.labN = /New App Type/.test(card('N')); o.labX = /Replacement App Type/.test(card('X'));
    // Add to active jobs: no serial, even when the entry carries a stock serial; claiming builds it without a second click
    APP.data.service = []; APP.data.priorityAlerts = [al('u2', 'USED APPLICATOR', { app_sn: 'OP155S005855', picked_up_by_id: null, picked_up_by: '' })];
    const calls = []; window.api = async (a, p) => { calls.push({ a, p }); if (a === 'check_in') { const row = { request_id: 'SW-NEW', app_sn: p.app_sn, clinic: p.clinic, status: 'Checked In' }; APP.data.service.push(Object.assign({}, row, { technician: '', checked_in_at: new Date().toISOString(), voided: false })); return row; } if (a === 'grab_order') { const s = APP.data.service.find(x => x.request_id === p.request_id); s.status = 'In Progress'; s.technician = p.technician; return s; } if (a === 'pick_up_priority_alert') { const e = APP.data.priorityAlerts.find(x => x.alert_id === p.alert_id); e.picked_up_by_id = 'u1'; e.picked_up_by = 'Megan'; return e; } return {}; };
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    window.renderActiveJobs = () => {}; window.refreshPriorityAlerts = async () => {}; window.renderLiveRoom = () => {};
    // the serial typed on a New App / Used App job follows the same TRT Stock rule as every replacement: it has to be in TRT Stock and Ready
    APP.data.stockState = { OP155S990002: { condition: 'ready', entered_at: '2026-11-20T10:00:00Z' } };
    APP.data.service = [{ request_id: 'SW-S1', app_sn: 'OP155S990001', clinic: 'TRT Stock', status: 'TRT Stock', created_at: '2026-11-20T10:00:00Z', checked_in_at: '2026-11-20T10:00:00Z', voided: false, work_completed_at: '2026-11-20T11:00:00Z' }, { request_id: 'SW-S3', app_sn: 'OP155S990003', clinic: 'TRT Stock', status: 'TRT Stock', created_at: '2026-11-01T10:00:00Z', checked_in_at: '2026-11-01T10:00:00Z', voided: false, work_completed_at: '2026-11-01T11:00:00Z' }, { request_id: 'SW-S4', app_sn: '', clinic: 'Some Clinic', status: 'Shipped', replacement_sn: 'OP155S990003', tracking: '1Z999', created_at: '2026-11-05T10:00:00Z', checked_in_at: '2026-11-05T10:00:00Z', sent_out_at_raw: '2026-11-06T10:00:00Z', voided: false }];
    o.msgNotInStock = replacementStockMessage('OP155S990999'); o.msgReady = replacementStockMessage('OP155S990001'); o.msgGone = replacementStockMessage('OP155S990003');
    APP.data.service = [];
    o.canAdd = importantCanAddToActive(APP.data.priorityAlerts[0]);
    o.confirmed = false; await pickUpPriorityAlert('u2');
    o.claim = calls.map(c => c.a + ':' + (c.p.app_sn === '' ? 'blank' : (c.p.app_sn || '')) + ':' + c.p.sn_unknown);
    o.claimConfirmed = o.confirmed;
    return o;
  });
  ok(!r.renderErr, 'Active Jobs renders ' + (r.renderErr || ''));
  ok(r.wpU && r.wpU.value === 'none' && r.wpU.disabled && r.outU && r.outU.value === 'exchange|REPLACING_APP_NOT_HERE' && r.outU.disabled && r.outU.text === 'Used App', 'a Used applicator job opens with Work Performed None and Outcome "Used App", both locked: ' + JSON.stringify([r.wpU, r.outU]));
  ok(r.outN && r.outN.text === 'New App' && r.outN.disabled && r.wpN.value === 'none', 'a New applicator job opens with Outcome "New App", locked: ' + JSON.stringify(r.outN));
  ok(r.hidU === 'REPLACEMENT FOR APP NOT HERE' && r.hidN === 'REPLACEMENT FOR APP NOT HERE', 'stored as the same work type as Replacement For App Not Here, so Final QC, shipping and billing are untouched: ' + r.hidU);
  ok(r.labU && r.labN, 'the outgoing field says Used App Type / New App Type, not Replacement App Type');
  ok(r.outX && r.outX.text === 'Replacement For App Not Here' && !r.outX.disabled && r.wpX.disabled === false && r.labX, 'an ordinary replacement-for-app-not-here job is unchanged (selectable, "Replacement App Type"): ' + JSON.stringify(r.outX));
  ok(/is not in TRT Stock/.test(r.msgNotInStock), 'a New App serial that is not in TRT Stock is refused with the "log it into TRT Stock first" message: ' + r.msgNotInStock.slice(0, 70));
  ok(r.msgReady === '', 'a serial that is in TRT Stock and Ready is accepted');
  ok(/is not in TRT Stock/.test(r.msgGone), 'a unit that already shipped out as a replacement is refused too');
  ok(r.canAdd, 'a Used applicator entry that carries a stock serial can still be added (the stock unit is not a job that moved on)');
  ok(r.claim[0] === 'pick_up_priority_alert:blank:undefined' || (r.claim[0] || '').startsWith('pick_up_priority_alert'), 'claiming calls the claim');
  ok(r.claim.some(x => x === 'check_in:blank:true') && r.claim.some(x => /^grab_order/.test(x)), 'claiming a Used applicator entry builds the job with no incoming serial and puts it in the claimer\'s Active Jobs: ' + JSON.stringify(r.claim));
  ok(!r.claimConfirmed, 'no confirmation pop-up on claim');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
