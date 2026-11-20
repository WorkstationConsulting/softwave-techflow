// Isaac 2026-11-20: a unit returned to stock stays in the Return to Stock history even after the same record was worked or sent out. Server stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'T', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'T', role: 'admin', active: true }];
    const mk = (id, sn, status, clinic, work, extra) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 1, status, work_done: work, app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, {}), extra || {});
    APP.data.service = [mk('SW-A', 'OP155000001', 'stocked', 'TRT Stock', 'RETURN TO STOCK'), mk('SW-B', 'OP155000002', 'shipped', 'Advanced Therapy and Performance', 'REPAIR-REFURB'), mk('SW-C', 'OP155000003', 'in_progress', 'TRT Stock', 'REFURB')];
    const rows = [{ id: 1, request_id: 'SW-A', received_serial: 'OP155000001', received_from_clinic: 'Clinic One', replaced_by_serial: 'N/A', created_at: '2026-11-18T16:00:00Z' }, { id: 2, request_id: 'SW-B', received_serial: 'OP155000002', received_from_clinic: 'Live Free Chiro', replaced_by_serial: 'OP155000900', replaced_clinic: 'Live Free Chiro', created_at: '2026-11-18T17:00:00Z' }, { id: 3, request_id: 'SW-C', received_serial: 'OP155000003', received_from_clinic: 'Orlando Spine', replaced_by_serial: 'N/A', created_at: '2026-11-17T17:00:00Z' }];
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: rows, error: null }) : () => q }); return q; };
    await renderRtsHistory(); o.hist = [...document.querySelectorAll('#rtsHistBody tr')].map(t => t.innerText.replace(/\s+/g, ' ').trim()); o.rest = document.getElementById('replacedStockBody').innerText.replace(/\s+/g, ' ');
    return o;
  });
  ok(r.hist.length === 3, 'all three returns are in the history, including the two whose record was worked or sent out: ' + r.hist.length);
  ok(r.hist.some(x => /OP155000002/.test(x) && /Live Free Chiro/.test(x) && /Since then: sent out to Advanced Therapy and Performance/.test(x)), 'a returned unit later sent out says so and still names the clinic it came from');
  ok(r.hist.some(x => /OP155000003/.test(x) && /Orlando Spine/.test(x) && /Since then: worked as REFURB/.test(x)), 'a returned unit later worked says what it became');
  ok(r.hist.some(x => /OP155000001/.test(x) && !/Since then/.test(x)), 'a unit still listed as Return to Stock reads as before');
  ok(/OP155000002/.test(r.rest) && /OP155000003/.test(r.rest) && !/OP155000001/.test(r.rest), 'Awaiting Original Return still repeats nothing that is plainly in the history, and still lists the ones that moved on');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
