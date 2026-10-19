// Waiting on Carts page: a button moves a job back to Active Jobs (Isaac, 2026-10-19). Only the person who worked it, or an admin, sees it; never on a replacement record waiting for Final QC;
// the wait is cleared and the move is written to the Audit Log. Real page and real functions, server stubbed, writes recorded. Optional argv[2] = page to test.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + require('../lib/env').supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + require('../lib/env').supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; window.refreshServiceData = async () => {}; window.renderMyHistory = () => {}; window.renderActiveJobs = () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const tech = users.find(u => u.role === 'tech' && u.active), tech2 = users.filter(u => u.role === 'tech' && u.active)[1], admin = users.find(u => u.role === 'admin' && u.active);
    APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'waiting_carts', technician: tech.user_id, work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-10-15T15:00:00Z', work_completed_at: '2026-10-16T15:00:00Z', waiting_carts_at: '2026-10-16T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const rowsFor = () => [mk('SW-W001', {}), mk('SW-W002', { technician: tech2.name }), mk('SW-W003', { app_sn: '', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S990003', tech_notes: 'Tech Marked As Unknown: replacement sent with the returned unit OP155S990009 (fulfillment only)' })];
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const buttons = () => [...document.querySelectorAll('#cartsTabBody button')].map(x => (x.getAttribute('onclick') || '').match(/'(SW-W\d+)'/)[1]);
    const out = {};
    APP.data.service = rowsFor(); as(tech); renderCartsTab(); out.techSees = buttons();
    as(admin); renderCartsTab(); out.adminSees = buttons();
    out.cols = document.querySelectorAll('#cartsTabBody tr:first-child td').length;
    // do the move as the tech who owns SW-W001
    as(tech); APP.data.service = rowsFor(); window.confirm = () => true;
    const calls = [], writes = []; const realApi = window.api; window.api = async (n, p) => { calls.push({ n, p }); return { request_id: p.request_id }; };
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, eqs: [] }; writes.push(rec); const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return (...a) => { if (['update', 'insert'].includes(k)) { rec.op = k; rec.payload = a[0]; } if (k === 'eq') rec.eqs.push(a); return ch; }; } }); return ch; };
    await moveBackToActive('SW-W001');
    out.moved = { calls: calls.map(c => c.n + ':' + (c.p.status || '')), clears: writes.filter(w => w.tb === 'service_requests' && w.op === 'update').map(w => w.payload), audit: writes.filter(w => w.tb === 'audit_log' && w.op === 'insert').map(w => w.payload.action) };
    // refused cases
    calls.length = 0; writes.length = 0; APP.data.service = rowsFor();
    await moveBackToActive('SW-W002'); out.otherTechCalls = calls.length;      // someone else's job
    await moveBackToActive('SW-W003'); out.fulfilCalls = calls.length;         // a replacement record
    // declining the question changes nothing
    window.confirm = () => false; calls.length = 0; await moveBackToActive('SW-W001'); out.declinedCalls = calls.length;
    return out;
  }, { users });
  await b.close();
  ok(JSON.stringify(r.techSees) === '["SW-W001"]', 'a technician sees the button only on their own job: ' + JSON.stringify(r.techSees));
  ok(JSON.stringify(r.adminSees) === '["SW-W001","SW-W002"]', 'an admin sees it on every ordinary job, but never on a replacement record waiting for Final QC: ' + JSON.stringify(r.adminSees));
  ok(r.cols === 8, 'the table has its extra column and the empty state spans it (' + r.cols + ' cells in a row)');
  ok(r.moved.calls.length === 1 && r.moved.calls[0] === 'update_status:In Progress', 'moving back sends the job to In Progress: ' + JSON.stringify(r.moved.calls));
  ok(r.moved.clears.some(c => c.waiting_carts_at === null && c.waiting_carts_by === null), 'the wait is cleared so it does not look like it is still waiting');
  ok(r.moved.audit.includes('Moved back from waiting on carts'), 'the move is written to the Audit Log');
  ok(r.otherTechCalls === 0, 'someone else\'s job cannot be moved back by a technician');
  ok(r.fulfilCalls === 0, 'a replacement record waiting for Final QC cannot be moved back');
  ok(r.declinedCalls === 0, 'answering No to the question changes nothing');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
