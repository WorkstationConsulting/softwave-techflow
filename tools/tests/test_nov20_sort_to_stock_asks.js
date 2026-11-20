// Isaac 2026-11-20: moving a record that has a real clinic name to TRT Stock asks whether that clinic was already replaced. Yes: it moves as TRT Stock (origin kept in the note). No: it keeps its name. Writes stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Taylor', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Taylor', role: 'admin', active: true }];
    const mk = (id, sn, clinic, notes) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status: 'needs_sorting', work_done: '', app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false, check_in_notes: notes || '' }, {});
    const run = async (row, answer) => { APP.data.service = [row]; let asked = 0, upd = null; window.confirm = () => { asked++; return answer; };
      sb.from = (t) => { const st = { t, payload: null }; const q = new Proxy({}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: [{ request_id: row.request_id, app_sn: row.app_sn }], error: null }); if (k === 'update') return (p) => { if (t === 'service_requests') upd = p; return q; }; return () => q; } }); return q; };
      window.refreshServiceData = async () => {}; for (const fn of ['renderCheckedInTriage', 'renderOutOfOrder', 'renderRtsPanel', 'renderCreditHoldTab', 'renderBacklogTab', 'renderHeldTab', 'renderAdmin', 'renderMyWork']) window[fn] = () => {};
      try { await sortTriageRow(row.request_id, 'RTS'); } catch (e) { o.err = e.message; } return { asked, upd }; };
    o.realYes = await run(mk('R1', 'OP155000031', 'Real Chiropractic'), true);
    o.realNo = await run(mk('R2', 'OP155000032', 'Real Chiropractic'), false);
    o.unknown = await run(mk('R3', 'OP155000033', 'Unknown'), false);
    o.stock = await run(mk('R4', 'OP155000034', 'TRT Stock'), false);
    return o;
  });
  ok(r.realYes.asked === 1 && r.realYes.upd && r.realYes.upd.clinic_name === 'TRT Stock' && /Returned to TRT Stock from Real Chiropractic/.test(r.realYes.upd.tech_notes || '') && r.realYes.upd.status === 'stocked', 'a real clinic, answered Yes (already replaced): asked once, moves as TRT Stock with the origin in the note');
  ok(r.realNo.asked === 1 && r.realNo.upd && r.realNo.upd.clinic_name === undefined && r.realNo.upd.status === 'stocked', 'answered No: asked once, it still moves to stock but keeps its clinic name');
  ok(r.unknown.asked === 0 && r.unknown.upd && r.unknown.upd.clinic_name === 'TRT Stock', 'an Unknown record is not asked and is named TRT Stock');
  ok(r.stock.asked === 0 && r.stock.upd && r.stock.upd.clinic_name === undefined, 'a record already named TRT Stock is not asked and not renamed');
  ok(!r.err && errs.length === 0, 'no errors ' + (r.err || '') + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
