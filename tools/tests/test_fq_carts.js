// Final QC "Waiting on carts" button: present on every row when the carts columns exist, asks first, moves ONLY a unit still pending, writes no QC row and no billing,
// and the unit shows in the Waiting on Carts list afterwards. Database writes are STUBBED. Optional argv[2] = file to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 2500`);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async ([users, raw]) => {
    const out = {}; const me = users.find(u => u.name === 'Leithan'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(x => mapServiceRow(x, {})); buildNav(); window.toast = () => {};
    // a fake unit in Final QC, so no real record is touched
    const fake = mapServiceRow({ request_id: 'SW-CART1', app_sn: 'OP155S990888', clinic_name: 'ZZ CARTS TEST', swid: 99999, status: 'pending_final_qc', technician: me.user_id, work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-10-05T15:00:00Z', work_completed_at: '2026-10-05T16:00:00Z', voided: false, priority: 'regular' }, {});
    APP.data.service.unshift(fake);
    const realApi = window.api;
    APP.cartsReady = true; finalQcCache = (await realApi('list_final_qc')).concat([fake]); finalQcCanFinalHere = true; renderFinalQcList();
    const rows = document.querySelectorAll('#finalQcList .qc-row').length;
    const btns = [...document.querySelectorAll('#finalQcList .qc-btn')].filter(x => /Waiting on carts/.test(x.textContent));
    out.withColumns = { rows, buttons: btns.length };
    APP.cartsReady = false; renderFinalQcList(); out.withoutColumns = [...document.querySelectorAll('#finalQcList .qc-btn')].filter(x => /Waiting on carts/.test(x.textContent)).length; APP.cartsReady = true;
    // confirm Cancel does nothing
    const cap = []; let state = 'pending_final_qc';
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, f: [] }; cap.push(rec);
      const chain = new Proxy(function () {}, { get(_, k) { if (k === 'single') return () => Promise.resolve({ data: { status: state, app_sn: 'OP155S990888', work_completed_at: '2026-10-05T16:00:00Z' }, error: null });
        if (k === 'then') return (res2, rej) => Promise.resolve({ data: rec.op ? [{ request_id: 'SW-CART1' }] : [], error: null }).then(res2, rej);
        return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } else rec.f.push([k, a]); return chain; }; } });
      return chain; };
    window.api = async (n, p) => (n === 'list_final_qc' ? [] : realApi(n, p));
    let msg = ''; window.confirm = (m) => { msg = m; return false; };
    await sendFinalQcToCarts('SW-CART1', 'OP155S990888'); out.cancelWrites = cap.some(c => c.op);
    window.confirm = (m) => { msg = m; return true; }; cap.length = 0;
    await sendFinalQcToCarts('SW-CART1', 'OP155S990888');
    const u = cap.find(c => c.tb === 'service_requests' && c.op === 'update');
    out.msg = msg; out.upd = u && { status: u.payload.status, keys: Object.keys(u.payload).sort(), at: u.payload.waiting_carts_at, onlyPending: u.f.some(x => x[0] === 'eq' && x[1][0] === 'status' && x[1][1] === 'pending_final_qc') };
    out.qc = cap.some(c => c.tb === 'qc_events'); out.billing = cap.some(c => c.tb === 'billing_entries'); out.audit = cap.filter(c => c.tb === 'audit_log').map(c => c.payload.action);
    cap.length = 0; state = 'shipped'; const r2 = await realApi('final_qc_to_carts', { request_id: 'SW-CART1' }); out.guard = { returned: r2, updated: cap.some(c => c.op === 'update') };
    // the carts tab lists a unit with that status
    const w = mapServiceRow({ request_id: 'SW-CART2', app_sn: 'OP155S990889', clinic_name: 'ZZ CARTS TEST', swid: 99999, status: 'waiting_carts', technician: me.user_id, work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-10-05T15:00:00Z', work_completed_at: '2026-10-05T16:00:00Z', waiting_carts_at: '2026-10-05T16:00:00Z', voided: false, priority: 'regular' }, {});
    APP.data.service.unshift(w); out.inCartsList = cartsWaitingRows().some(x => x.request_id === 'SW-CART2');
    return out;
  }, [users, raw]);
  ok(r.withColumns.buttons > 0 && r.withColumns.buttons === r.withColumns.rows, 'every Final QC row has a Waiting on carts button (' + r.withColumns.buttons + ' of ' + r.withColumns.rows + ')');
  ok(r.withoutColumns === 0, 'no button when the database does not have the carts columns yet');
  ok(r.cancelWrites === false, 'pressing Cancel writes nothing');
  ok(/Waiting on Carts/.test(r.msg) && /Nothing is billed or failed/.test(r.msg), 'it asks first, in plain words: ' + JSON.stringify((r.msg || '').split('\n')[0]));
  ok(r.upd && r.upd.status === 'waiting_carts' && r.upd.at === '2026-10-05T16:00:00Z' && r.upd.onlyPending, 'it moves a still-pending unit to waiting_carts, dated from when the service was finished: ' + JSON.stringify(r.upd));
  ok(r.upd && JSON.stringify(r.upd.keys) === JSON.stringify(['carts_released_at', 'carts_released_by', 'status', 'waiting_carts_at', 'waiting_carts_by']), 'it writes only those five fields: ' + (r.upd && r.upd.keys.join(',')));
  ok(!r.qc && !r.billing, 'no qc_events row (not a failure) and no billing change');
  ok(r.audit.length === 1 && /Waiting on Carts/.test(r.audit[0]), 'it is logged: ' + JSON.stringify(r.audit));
  ok(r.guard.returned === null && !r.guard.updated, 'a unit that already moved on is refused and not changed');
  ok(r.inCartsList, 'a waiting_carts unit shows in the Waiting on Carts list');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
