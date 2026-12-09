// Isaac 2026-12-09 (OP155001904 Gunderman): the unit that came in goes back to TRT Stock (Needs Work) when its replacement ships.
// Rules asserted: only REPLACEMENT / REPAIR-REPLACEMENT with a real serial and a different replacement serial; never a TRT Stock job; never a
// "replacement for app not here" (no serial); a unit already in the pile or on another open job is left alone; only stock_records is written
// (no service record, no billing line), so the export cannot change.
const path = require('path');
const env = require('../lib/env');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const page = await b.newPage(); const errs = []; page.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file:///' + path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html')).replace(/\\/g, '/'), { waitUntil: 'load' }); await page.waitForTimeout(1300);
  const r = await page.evaluate(async () => {
    const o = {};
    APP.session = { user_id: 'u1', name: 'Leithan', role: 'tech', view_only: false };
    const base = { request_id: 'SW-4570', app_sn: 'OP155001904', clinic_name: 'Gunderman Chiropractic and Wellness', work_done: 'REPAIR-REPLACEMENT', replacement_sn: 'OP155002073' };
    o.pred = {
      repairRepl: originalUnitComesBack(base), repl: originalUnitComesBack(Object.assign({}, base, { work_done: 'REPLACEMENT' })),
      notHere: originalUnitComesBack(Object.assign({}, base, { work_done: 'REPLACEMENT FOR APP NOT HERE', app_sn: '' })),
      noSerial: originalUnitComesBack(Object.assign({}, base, { app_sn: '' })), junkSerial: originalUnitComesBack(Object.assign({}, base, { app_sn: 'N/A' })),
      sameSerial: originalUnitComesBack(Object.assign({}, base, { replacement_sn: 'op155001904' })), noRepl: originalUnitComesBack(Object.assign({}, base, { replacement_sn: '' })),
      stockJob: originalUnitComesBack(Object.assign({}, base, { clinic_name: 'TRT Stock' })), repair: originalUnitComesBack(Object.assign({}, base, { work_done: 'REPAIR-REFURB' })),
      rts: originalUnitComesBack(Object.assign({}, base, { work_done: 'RETURN TO STOCK' })), mapped: originalUnitComesBack({ work_done: 'REPLACEMENT', app_sn: 'OP155S003467', replacement_sn: 'OP155S006479', clinic: 'Ebenesel Clinic Inc' }),
    };
    const writes = []; let open = []; let insertErr = null;
    sb.from = (tb) => { const rec = { tb, op: null, payload: null }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve({ data: tb === 'stock_records' && rec.op === null ? open : [], error: rec.op === 'insert' && tb === 'stock_records' ? insertErr : null }).then(res, rej);
      return (...a) => { if (['update', 'insert', 'delete', 'upsert'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } }); return chain; };
    const run = async (sr, svc, opn, err) => { writes.length = 0; open = opn || []; insertErr = err || null; APP.data.service = svc || []; const res = await originalUnitToStock(sr); return { res, writes: writes.filter(w => w.op).map(w => w.tb + ':' + w.op), payload: (writes.find(w => w.tb === 'stock_records' && w.op === 'insert') || {}).payload }; };
    o.move = await run(base);
    o.inPile = await run(base, [], [{ stock_record_id: 's1' }]);
    o.busy = await run(base, [{ request_id: 'SW-9999', app_sn: 'OP155001904', status: 'In Progress', voided: false }]);
    o.shippedOther = await run(base, [{ request_id: 'SW-9998', app_sn: 'OP155001904', status: 'Shipped', voided: false }]);
    o.skip = await run(Object.assign({}, base, { clinic_name: 'TRT Stock' }));
    o.fail = await run(base, [], [], { message: 'x' });
    return o;
  });
  const p = r.pred;
  ok(p.repairRepl && p.repl && p.mapped, 'REPLACEMENT and REPAIR-REPLACEMENT with a real serial qualify (raw and mapped rows)');
  ok(!p.notHere && !p.noSerial && !p.junkSerial, 'replacement for an app that is not here, a blank serial, or N/A never qualify');
  ok(!p.sameSerial && !p.noRepl && !p.stockJob && !p.repair && !p.rts, 'same serial, no replacement serial, a TRT Stock job, plain repair, or RETURN TO STOCK (own path) never qualify');
  ok(r.move.res === 'moved' && r.move.payload && r.move.payload.condition === 'needs_work' && r.move.payload.app_sn === 'OP155001904', 'unit goes into the pile as Needs Work');
  ok(r.move.writes.every(w => /^(stock_records|applicators|audit_log):/.test(w)) && !r.move.writes.some(w => /service_requests|billing_entries/.test(w)), 'only the pile, the applicator and the audit log are written; no job, no billing line');
  ok(r.inPile.res === 'already' && !r.inPile.writes.length, 'a unit already in the pile is left alone');
  ok(r.busy.res === 'busy' && !r.busy.writes.length, 'a unit being worked on another open job is left alone');
  ok(r.shippedOther.res === 'moved', 'an older shipped job for the serial does not block it');
  ok(r.skip.res === 'skip' && !r.skip.writes.length, 'a TRT Stock job writes nothing');
  ok(r.fail.res === 'failed' && !r.fail.writes.some(w => /applicators|audit_log/.test(w)), 'a failed insert does not touch the applicator or claim success');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
