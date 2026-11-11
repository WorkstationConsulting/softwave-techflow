// Wrong replacement serial correction (Isaac 2026-11-11, 8228 typed instead of 5729 for Grasshopper). Runs the REAL applyReplacementCorrection / restoreWronglyUsedUnit against an in-memory copy of the tables. Nothing real is touched.
// node tools/tests/test_wrong_replacement.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(String(e.message)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    window.toast = () => {}; APP.session = { user_id: 'u1', name: 'T', initials: 'T', role: 'admin', colorIdx: 0, view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }];
    const GH = 'Grasshopper Chiropractic and Wellness';
    const fresh = (withLater, stockedNew) => ({
      service_requests: [
        { request_id: 'SW-4086', app_sn: 'OP155S008228', replacement_sn: null, clinic_name: GH, swid: 1, status: 'shipped', work_done: 'REFURB', checked_in_at: '2026-11-09T18:26:00Z', voided: false, outgoing_service_job_id: null },
        { request_id: 'SW-4108', app_sn: null, replacement_sn: 'OP155S008228', clinic_name: GH, swid: 1, status: 'shipped', work_done: 'REPLACEMENT FOR APP NOT HERE', checked_in_at: '2026-11-10T19:00:00Z', voided: false, outgoing_service_job_id: 'SW-4086' },
        { request_id: 'SW-4059', app_sn: 'OP155S005729', replacement_sn: null, clinic_name: stockedNew ? 'TRT Stock' : GH, swid: stockedNew ? 0 : 1, status: stockedNew ? 'stocked' : 'shipped', work_done: 'CHECKED/CLEANED', checked_in_at: '2026-11-06T10:00:00Z', voided: false, outgoing_service_job_id: null },
      ].concat(withLater ? [{ request_id: 'SW-4146', app_sn: 'OP155S008228', replacement_sn: null, clinic_name: 'Larger Than life Chiropractic', swid: 1, status: 'shipped', work_done: 'CHECKED/CLEANED', checked_in_at: '2026-11-11T18:52:00Z', voided: false, outgoing_service_job_id: null }] : []),
      billing_entries: [{ request_id: 'SW-4108', replacement_sn: 'OP155S008228' }], stock_records: [], correction_records: [], audit_log: [],
    });
    const install = (db) => {
      sb.from = (t) => { const st = { op: 'select', f: [], patch: null, row: null, ord: null, lim: null, sel: false };
        const clone = (x) => JSON.parse(JSON.stringify(x));
        const run = async () => { let rows = (db[t] || []).filter(r => st.f.every(fn => fn(r)));
          if (st.ord) rows = rows.slice().sort((a, c) => (String(a[st.ord[0]]) < String(c[st.ord[0]]) ? -1 : 1) * (st.ord[1] ? -1 : 1)); if (st.lim) rows = rows.slice(0, st.lim);
          if (st.op === 'update') { rows.forEach(r => Object.assign(r, st.patch)); return { data: st.sel ? rows.map(clone) : null, error: null }; }
          if (st.op === 'insert') { (db[t] = db[t] || []).push(clone(st.row)); return { data: null, error: null }; }
          return { data: rows.map(clone), error: null }; };
        const o = { select() { st.sel = true; return o; }, eq(c, v) { st.f.push(r => r[c] === v); return o; }, is(c, v) { st.f.push(r => (r[c] == null) === (v === null)); return o; }, order(c, op) { st.ord = [c, op && op.ascending === false]; return o; }, limit(n) { st.lim = n; return o; },
          update(p) { st.op = 'update'; st.patch = p; return o; }, insert(x) { st.op = 'insert'; st.row = x; return o; }, maybeSingle() { return run().then(x => ({ data: x.data[0] || null, error: null })); }, then(a, c) { return run().then(a, c); } };
        return o; }; };
    const out = {}; const snap = (db, id) => db.service_requests.find(x => x.request_id === id);
    // A: the Grasshopper case without the later job
    let db = fresh(false, false); install(db); const a = await applyReplacementCorrection('SW-4108', 'OP155S008228', 'OP155S005729');
    out.A = { ok: a.ok, msg: a.message, clinicRow: snap(db, 'SW-4108'), billing: db.billing_entries[0].replacement_sn, wrongJob: snap(db, 'SW-4086'), stock: db.stock_records.map(x => x.app_sn + ':' + x.condition + ':' + (x.exited_at ? 'closed' : 'open')) };
    // B: the real situation: 8228 was used again afterwards (SW-4146)
    db = fresh(true, false); install(db); const bb = await applyReplacementCorrection('SW-4108', 'OP155S008228', 'OP155S005729');
    out.B = { ok: bb.ok, msg: bb.message, clinicRow: snap(db, 'SW-4108'), wrongJob: snap(db, 'SW-4086'), stock: db.stock_records.length };
    // C: the right unit is still in TRT Stock -> refused, nothing written
    db = fresh(false, true); install(db); const c = await applyReplacementCorrection('SW-4108', 'OP155S008228', 'OP155S005729'); out.C = { ok: c.ok, msg: c.message, clinicRow: snap(db, 'SW-4108') };
    // D: the Original value does not match -> refused; E: bad serial -> refused
    db = fresh(false, false); install(db); const d = await applyReplacementCorrection('SW-4108', 'OP155S000001', 'OP155S005729'); const e = await applyReplacementCorrection('SW-4108', 'OP155S008228', 'XYZ'); out.D = { ok: d.ok, msg: d.message, e: e.ok, replacement: snap(db, 'SW-4108').replacement_sn };
    // F: voiding a replacement order lets its unit go back (same helper)
    db = fresh(false, false); install(db); const f = await restoreWronglyUsedUnit('OP155S008228', GH); out.F = { restored: f.restored, wrongJob: snap(db, 'SW-4086') };
    out.formOption = Array.from(document.getElementById('corrField').options).map(o => o.text).includes('replacement_sn');
    return out; });
  await b.close();
  ok(r.A.ok && r.A.clinicRow.replacement_sn === 'OP155S005729' && r.A.clinicRow.outgoing_service_job_id === 'SW-4059' && r.A.billing === 'OP155S005729', 'the clinic\'s replacement record, its link (SW-4108 -> SW-4059) and its billing line now carry the right unit: ' + r.A.clinicRow.replacement_sn);
  ok(r.A.wrongJob.status === 'stocked' && r.A.wrongJob.clinic_name === 'TRT Stock' && r.A.wrongJob.swid === 0 && r.A.stock.includes('OP155S008228:ready:open'), 'the wrong unit (8228) goes back into TRT Stock as Ready: ' + JSON.stringify(r.A.stock));
  ok(r.B.ok && r.B.clinicRow.replacement_sn === 'OP155S005729' && r.B.wrongJob.clinic_name === 'Grasshopper Chiropractic and Wellness' && r.B.stock === 0 && /used again since \(SW-4146\)/.test(r.B.msg), 'when 8228 was already used again (SW-4146) it is NOT pulled back; the clinic record is still fixed and the message says why: ' + r.B.msg);
  ok(!r.C.ok && r.C.clinicRow.replacement_sn === 'OP155S008228' && /still in TRT Stock/.test(r.C.msg), 'if the right unit is still in TRT Stock the correction is refused and nothing changes');
  ok(!r.D.ok && !r.D.e && r.D.replacement === 'OP155S008228', 'a wrong Original value or a bad serial is refused and nothing changes: ' + r.D.msg);
  ok(r.F.restored && r.F.wrongJob.status === 'stocked', 'voiding a replacement order releases its unit the same way');
  ok(r.formOption, 'the Add Correction form has a replacement_sn field');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
