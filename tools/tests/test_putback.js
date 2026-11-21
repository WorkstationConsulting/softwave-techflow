// Put Back on a TRT Stock unit: the "ready" stock entry is reopened, the technician who finished the service is kept (Lookup shows them), a unit with no finished work still clears, and nothing is invented. Server stubbed, writes recorded. Optional argv[2] = file.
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
    window.toast = () => {}; window.refreshServiceData = async () => {}; ['renderActiveJobs', 'renderReadyQueue', 'renderOutOfOrder', 'renderRtsPanel', 'renderCreditHoldTab', 'renderBacklogTab', 'renderHeldTab', 'logAudit'].forEach(n => { window[n] = async () => {}; });
    const isaac = users.find(x => x.name === 'Isaac'), cornelia = users.find(x => x.name === 'Cornelia');
    APP.session = { user_id: isaac.user_id, name: isaac.name, initials: isaac.initials, role: isaac.role, colorIdx: 0 }; APP.data.users = users; APP.data.applicators = [];
    let world = {};   // what the stubbed database holds
    const writes = [];
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, flags: {} }; writes.push(rec);
      const answer = () => { if (rec.op) return { data: [{ request_id: 'x' }], error: null };
        if (tb === 'audit_log' && rec.flags.gte) return { data: world.workAfter ? [{ action: 'Work saved' }] : [], error: null };
        if (tb === 'audit_log') return { data: world.auditActor ? [{ actor: world.auditActor }] : [], error: null };
        if (tb === 'stock_records') return { data: rec.flags.is ? (world.openStint ? [{ stock_record_id: 'S1' }] : []) : (world.lastCondition ? [{ condition: world.lastCondition }] : []), error: null };
        return { data: [], error: null }; };
      const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve(answer()).then(res, rej);
        return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } if (k === 'is') rec.flags.is = true; if (k === 'gte') rec.flags.gte = true; return chain; }; } }); return chain; };
    const mk = (o) => Object.assign(mapServiceRow({ request_id: 'SW-PB', app_sn: 'OP155S990001', clinic_name: 'TRT Stock', swid: 0, status: 'in_progress', work_done: 'CHECKED/CLEANED', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular', pre_grab_status: 'stocked', grabbed_at: '2026-10-15T19:55:00Z', technician: isaac.user_id }, {}), o);
    const run = async (row, w) => { world = w; APP.data.service = [row]; writes.length = 0; await putBackActiveJob('SW-PB'); return writes.filter(x => x.op).map(x => ({ tb: x.tb, op: x.op, p: x.payload })); };
    const finished = { work_completed_at: '2026-10-15T18:10:00Z' };
    return {
      finished: await run(mk(finished), { auditActor: cornelia.user_id, lastCondition: 'ready', openStint: false }),
      finishedOpen: await run(mk(finished), { auditActor: cornelia.user_id, lastCondition: 'ready', openStint: true }),
      noHistory: await run(mk(finished), { auditActor: null, lastCondition: null, openStint: false }),
      notDone: await run(mk({}), { auditActor: cornelia.user_id, lastCondition: 'ready', openStint: false }),
      toQueue: await run(mk(Object.assign({ pre_grab_status: '' }, {})), { lastCondition: 'ready', openStint: false }),
      workedOn: await run(mk(finished), { auditActor: cornelia.user_id, lastCondition: 'ready', openStint: false, workAfter: true }),
      noGrabTime: await run(mk(Object.assign({}, finished, { grabbed_at: '' })), { auditActor: cornelia.user_id, lastCondition: 'ready', openStint: false }),
      corneliaId: cornelia.user_id,
    };
  }, { users });
  await b.close();
  const svc = (l) => (l.find(w => w.tb === 'service_requests') || {}).p || null;
  const stockIns = (l) => l.filter(w => w.tb === 'stock_records' && w.op === 'insert');
  ok(svc(r.finished) && svc(r.finished).status === 'stocked' && svc(r.finished).technician === r.corneliaId && svc(r.finished).grabbed_at === null, 'finished service: back to stock with the technician who finished it (Cornelia), not blank');
  ok(stockIns(r.finished).length === 1 && stockIns(r.finished)[0].p.condition === 'ready' && stockIns(r.finished)[0].p.app_sn === 'OP155S990001', 'finished service: the unit\'s "ready" stock entry is reopened with the condition it had');
  ok(stockIns(r.finishedOpen).length === 0, 'a stock entry is already open: nothing is added (no duplicates)');
  ok(svc(r.noHistory).technician === null && stockIns(r.noHistory).length === 0, 'nothing known about the unit: technician stays blank and no stock entry is invented');
  ok(svc(r.notDone).technician === null, 'a unit with no finished service is cleared exactly as before');
  ok(stockIns(r.notDone).length === 1, 'put back to stock always restores the entry it had (condition from before the grab)');
  ok(stockIns(r.workedOn).length === 0 && svc(r.workedOn).status === 'stocked', 'work was saved on the unit after the grab: the old "ready" condition does NOT come back');
  ok(stockIns(r.noGrabTime).length === 0, 'grab time unknown: nothing is restored (cannot tell whether it was touched)');
  ok(stockIns(r.toQueue).length === 0 && svc(r.toQueue) === null, 'a TRT Stock unit cannot be put back to the Ready Queue (Isaac 2026-11-21): nothing is written');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
