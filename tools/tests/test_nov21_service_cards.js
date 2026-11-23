// Isaac 2026-11-21: a serial's history is one card per service event, newest first, the newest open; each card says what happened, who did it and the replacement details; the audit trail is a closed drop-down.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Admin', role: 'admin', active: true }];
    APP.data.users = [{ user_id: 'u-t', name: 'Taylor', role: 'admin', active: true }, { user_id: 'u-i', name: 'Isaac', role: 'admin', active: true }, { user_id: 'u-l', name: 'Leithan', role: 'tech', active: true }];
    const audit = [{ created_at: '2026-11-20T16:30:00Z', actor: 'u-i', action: 'Job claimed', detail: null, request_id: 'SW-3' }, { created_at: '2026-11-20T16:26:00Z', actor: 'u-t', action: 'Unit checked in', detail: null, request_id: 'SW-3' }, { created_at: '2026-11-20T17:10:00Z', actor: 'u-i', action: 'Sent to Final QC', detail: null, request_id: 'SW-3' }, { created_at: '2026-11-20T18:00:00Z', actor: 'u-l', action: 'Final QC passed', detail: null, request_id: 'SW-3' }];
    sb.from = (tb) => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: tb === 'audit_log' ? audit : [], error: null }) : () => q }); return q; };
    const mk = (id, clinic, status, work, day, db, extra) => Object.assign(mapServiceRow(Object.assign({ request_id: id, service_display_id: 'SRV-' + id, app_sn: 'OP155S002554', clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, work_done: work, app_type: '100 APP', checked_in_at: day + 'T15:00:00Z', work_completed_at: day + 'T16:00:00Z', technician_name: 'Danny', actual_shock_count: '98648', customer_reported_shock: '40', voided: false }, db || {}), {}), extra || {});
    const rts = mk('SW-1', 'TRT Stock', 'stocked', 'RETURN TO STOCK', '2026-11-16', { check_in_notes: 'Came from Pioneer Spine', tech_notes: 'Returned to TRT Stock from Pioneer Spine' }, { technician: 'Taylor', db_billing_status: 'READY', billing_type: 'TRT_STOCK_SERVICE', billed_date: '2026-11-16' });
    const svc = mk('SW-2', 'TRT Stock', 'stocked', 'REFURB', '2026-11-17', {}, { technician: 'Danny', outgoing_service_job_id: '' });
    const rep = mk('SW-3', 'Dr. Messer', 'shipped', 'REPLACEMENT FOR APP NOT HERE', '2026-11-18', {}, { technician: 'Leithan', replacement_sn: 'OP155S002554', outgoing_service_job_id: 'SW-2', tracking: '1Z999', shipped_date: '2026-11-18', db_billing_status: 'READY', billing_type: 'CUSTOMER_REPLACEMENT' });
    APP.data.service = [rts, svc, rep]; APP.data.applicators = [];
    const html = serialLifetimeHtml('OP155S002554', [rts, svc], [rep]); const box = document.createElement('div'); box.innerHTML = html; document.body.appendChild(box);
    const cards = [...box.querySelectorAll('details.mv-card')]; o.n = cards.length; o.firstOpen = cards[0] && cards[0].open; o.othersClosed = cards.slice(1).every(c => !c.open);
    o.order = cards.map(c => c.querySelector('.mv-when').textContent); o.text = cards.map(c => c.textContent.replace(/\s+/g, ' '));
    o.trailClosed = !!box.querySelector('details.mv-trail') && !box.querySelector('details.mv-trail').open;
    o.repDetails = cards[0] ? /1Z999/.test(cards[0].textContent) && /OP155S002554/.test(cards[0].textContent) : false;
    o.button = cards.every(c => /Open the full record/.test(c.textContent));
    return new Promise(res => setTimeout(() => { const fl = box.querySelector('.mv-flow[data-rid="SW-3"]'); o.flow = fl ? fl.innerText.replace(/\s+/g, ' ') : ''; o.noRaw = !/Job claimed|Unit checked in|Sent to Final QC/.test(o.flow); o.noEscape = !/\\25/.test(box.textContent); res(o); }, 300));
  });
  ok(r.n >= 3, 'one card per event: ' + r.n);
  ok(r.firstOpen && r.othersClosed, 'the newest card is open and the others are closed');
  ok(r.order.every((d, k, a) => k === 0 || d <= a[k - 1]), 'newest first: ' + JSON.stringify(r.order));
  ok(r.repDetails, 'the replacement card shows the replacement serial and tracking');
  ok(r.button, 'every card has an Open the full record button');
  ok(r.trailClosed, 'the audit trail underneath is a closed drop-down');
  ok(/Leithan passed it in Final QC.*Isaac sent it to Final QC.*Isaac grabbed the job.*Checked in by Taylor/.test(r.flow) && !/checked the unit in at the desk/.test(r.flow), 'the steps read as plain sentences, newest first, check-in says Checked in by <name>: ' + r.flow);
  ok(r.noRaw && r.noEscape, 'no raw system wording and no stray escape text in the cards');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  console.log(r.text.join('\n  ')); await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
