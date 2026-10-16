// Swapping a replacement serial brings the MTS job that still points at the OLD unit in line, and touches nothing else. Server stubbed, writes recorded. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; window.confirm = () => true; window.refreshServiceData = async () => {};
    const u = users.find(x => x.name === 'Isaac'); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; APP.data.users = users; APP.data.applicators = [];
    const writes = []; sb.from = (tb) => { const rec = { tb, op: null, payload: null, eqs: [] }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'x', app_sn: 'OP155S990001' }], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: {}, error: null }); return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } if (k === 'eq') rec.eqs.push(a); return chain; }; } }); return chain; };
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 1, status: 'to_mts', work_done: 'REPAIR-SENT TO MTS', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular', replacement_sn: 'OP155S990011', outgoing_service_job_id: 'SW-OLDJOB' }, {}), o);
    const rows = () => [
      mk('SW-R', { status: 'In Progress', work_done: 'REPLACEMENT' }),
      mk('SW-SIB', {}),
      mk('SW-OTHERCLINIC', { clinic: 'ZZ OTHER' }),
      mk('SW-OTHEROUT', { outgoing_service_job_id: 'SW-ELSE' }),
      mk('SW-OTHERSN', { replacement_sn: 'OP155S990033' }),
      mk('SW-NOTMTS', { status: 'In Progress' }),
      mapServiceRow({ request_id: 'SW-VOID', app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 1, status: 'to_mts', work_done: 'REPAIR-SENT TO MTS', checked_in_at: '2026-10-09T15:00:00Z', voided: true, replacement_sn: 'OP155S990011', outgoing_service_job_id: 'SW-OLDJOB' }, {}),
    ];
    const idOf = (w) => ((w.eqs.find(e => e[0] === 'request_id') || [])[1]) || (w.payload && w.payload.request_id);
    const run = async (p) => { APP.data.service = rows(); writes.length = 0; await api('update_status', Object.assign({ request_id: 'SW-R' }, p)); return writes.filter(w => w.op && ['service_requests', 'billing_entries', 'audit_log'].includes(w.tb)).map(w => ({ tb: w.tb, p: w.payload, id: idOf(w) })); };
    return { swap: await run({ replacement_sn: 'OP155S990022', outgoing_service_job_id: 'SW-NEWJOB' }), noOut: await run({ replacement_sn: 'OP155S990022' }), same: await run({ replacement_sn: 'OP155S990011' }) };
  }, { users });
  await b.close();
  const on = (list, tb) => list.filter(w => w.tb === tb);
  const svcOthers = r.swap.filter(w => w.tb === 'service_requests' && w.id !== 'SW-R');
  ok(svcOthers.length === 1 && svcOthers[0].id === 'SW-SIB' && svcOthers[0].p.replacement_sn === 'OP155S990022' && svcOthers[0].p.outgoing_service_job_id === 'SW-NEWJOB', 'the MTS job pointing at the old unit now points at the new unit and the new outgoing job: ' + JSON.stringify(svcOthers));
  ok(on(r.swap, 'billing_entries').some(w => w.id === 'SW-SIB' && w.p.replacement_sn === 'OP155S990022'), 'its billing line follows (replacement serial only)');
  ok(on(r.swap, 'audit_log').some(w => w.id === 'SW-SIB' && /Replacement link updated/.test(w.p.action)), 'the change is written to the Audit Log');
  const touched = new Set(r.swap.map(w => w.id));
  ['SW-OTHERCLINIC', 'SW-OTHEROUT', 'SW-OTHERSN', 'SW-NOTMTS', 'SW-VOID'].forEach(id => ok(!touched.has(id), id + ' (does not match every condition) is left alone'));
  const noOutSib = r.noOut.filter(w => w.tb === 'service_requests' && w.id === 'SW-SIB');
  ok(noOutSib.length === 1 && !('outgoing_service_job_id' in noOutSib[0].p), 'no new outgoing job given: only the replacement serial is changed, the link is not cleared');
  ok(!r.same.some(w => w.id !== 'SW-R'), 'same serial: nothing else is touched');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
