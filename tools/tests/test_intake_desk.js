// Isaac 2026-10-20: Taylor's role is a control, not her name. Rules:
//  (1) the page no longer checks anyone by the name 'Taylor' (renaming her cannot break her screens);
//  (2) TODAY nothing changes: for every real account, isIntakeDesk() equals the old rule (is it Taylor);
//  (3) switch the checkbox on for someone else and they become the intake desk; switch it off for Taylor and she is not;
//  (4) on a Ready Queue row the intake desk gets "Edit", everyone else keeps "Grab";
//  (5) the unit panel can move a unit (Needs Sorting / Ready Queue / TRT Stock / Credit Hold / Out of Order) through the existing sort function.
// Real page and real account flags; the server stubbed (nothing is written). Optional argv[2] = page to test.
const path = require('path'), fs = require('fs');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8');
  ok(!/name\s*[!=]==?\s*'Taylor'/.test(src) && !/name\s*[!=]==?\s*"Taylor"/.test(src), 'no check anywhere in the page asks for the name Taylor');
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users }) => {
    const out = {}; const writes = []; window.toast = () => {}; window.confirm = () => true;
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = [];
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    out.same = APP.data.users.filter(u => isIntakeDesk(u) !== (u.name === 'Taylor')).map(u => u.name);
    const taylor = APP.data.users.find(u => u.name === 'Taylor'), tech = APP.data.users.find(u => u.role === 'tech' && u.active);
    out.taylorOn = isIntakeDesk(taylor); out.techOff = isIntakeDesk(tech);
    tech.can_triage_ready_queue = true; out.techOnAfterToggle = isIntakeDesk(tech); tech.can_triage_ready_queue = false;
    const t0 = taylor.can_triage_ready_queue; taylor.can_triage_ready_queue = false; out.taylorOffAfterToggle = isIntakeDesk(taylor); taylor.can_triage_ready_queue = t0;
    // the Ready Queue row: Edit vs Grab
    sb.from = (table) => { const rec = { table }; const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'SW-I001' }], error: null }).then(res, rej); return (...a) => { if (['insert', 'update', 'upsert'].includes(k)) { rec.op = k; rec.payload = a[0]; writes.push(rec); } return ch; }; } }); return ch; };
    window.refreshServiceData = async () => {}; window.refreshCustomersData = async () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const row = mapServiceRow({ request_id: 'SW-I001', app_sn: 'OP155S99001', clinic_name: 'Test Clinic', swid: 77001, status: 'checked_in', work_done: '', app_type: '350 S APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {});
    APP.data.service = [row]; APP.data.customers = [];
    const rq = () => { readyQueueCache = [row]; setSub(document.getElementById('stabReady'), 'sub-ready'); renderReadyQueueBody(); const h = document.getElementById('readyList').innerHTML; return { edit: /Edit →/.test(h), grab: /Grab →/.test(h), sortBtns: /Needs Sorting/.test(h) }; };
    as(taylor); buildNav(); out.rqTaylor = rq();
    as(tech); out.rqTech = rq();
    const admin = APP.data.users.find(u => u.role === 'admin' && u.active && !u.can_triage_ready_queue); as(admin); out.rqAdmin = rq();
    // the panel: Move to
    as(taylor); openUnitEdit('SW-I001');
    out.moveOptions = Array.from(document.querySelectorAll('#ueMoveTo option')).map(o => o.value);
    document.getElementById('ueMoveTo').value = ''; writes.length = 0; await moveUnitFromPanel(); out.moveNone = writes.length;
    openUnitEdit('SW-I001'); document.getElementById('ueMoveTo').value = 'NEEDS_SORTING'; writes.length = 0; await moveUnitFromPanel();
    out.moveWrites = writes.filter(w => w.table === 'service_requests').map(w => JSON.stringify(w.payload));
    out.label = document.getElementById('editCanTriageReadyQueue').parentElement.textContent.replace(/\s+/g, ' ').trim();
    return out;
  }, { users });
  await b.close();
  ok(r.same.length === 0, 'TODAY nothing changes: for every real account isIntakeDesk() equals "is it Taylor" (differences: ' + JSON.stringify(r.same) + ')');
  ok(r.taylorOn && !r.techOff, 'Taylor is the intake desk, a tech is not');
  ok(r.techOnAfterToggle && !r.taylorOffAfterToggle, 'switching the checkbox on makes someone else the intake desk, and off removes it from Taylor');
  ok(r.rqTaylor.edit && !r.rqTaylor.grab && r.rqTaylor.sortBtns, 'Taylor\'s Ready Queue row shows "Edit" and the sort buttons, not Grab');
  ok(r.rqTech.grab && !r.rqTech.edit, 'a tech still sees Grab, no Edit');
  ok(r.rqAdmin.grab, 'an admin without the intake role still sees Grab');
  ok(JSON.stringify(r.moveOptions) === JSON.stringify(['', 'NEEDS_SORTING', 'READY', 'RTS', 'CREDIT_HOLD', 'OOO']), 'the panel offers Move to: Needs Sorting, Ready Queue, TRT Stock, Credit Hold, Out of Order');
  ok(r.moveNone === 0, 'choosing nothing moves nothing');
  ok(r.moveWrites.length === 1 && /"status":"needs_sorting"/.test(r.moveWrites[0]), 'Move to Needs Sorting writes only the status change: ' + r.moveWrites.join(' '));
  ok(/Intake desk/.test(r.label), 'the Team Management checkbox says what it controls: "' + r.label.slice(0, 70) + '..."');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
