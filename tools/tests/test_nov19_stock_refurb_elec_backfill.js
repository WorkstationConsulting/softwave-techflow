// Isaac 2026-11-19: a TRT Stock unit refurbed and then sent out as a replacement needs its Electrical Safety asked at Final QC (Leithan), the details say Recharge/DHR required: Yes,
// and what he enters is written to the stock unit's recharge sheet (backfilled onto an existing one, or a new one). Writes are stubbed; nothing touches the database.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = (m) => { (window.__t = window.__t || []).push(String(m)); }; window.logAudit = async () => {};
    APP.session = { user_id: 'u-l', name: 'Leithan', role: 'billing', can_final_qc: true, view_only: false, initials: 'LL' };
    APP.data.users = [{ user_id: 'u-l', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }, { user_id: 'u-i', name: 'Isaac', role: 'admin', active: true, initials: 'IS' }];
    const mk = (id, sn, status, clinic, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, app_type: '100 APP', checked_in_at: '2026-11-17T15:00:00Z', voided: false }, db || {}), {}), row || {});
    const job = mk('S1', 'OP155002046', 'shipped', 'TRT Stock', { work_done: 'REFURB' }, { shock_actual: '100%', el_pos: '5', parts_replaced: 'lock nipple', technician: 'Isaac', work_completed_at: '2026-11-19T15:43:00Z' });
    const out = mk('F1', '', 'pending_final_qc', 'Active Life Chiropractic', { work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155002046', outgoing_service_job_id: 'S1' });
    const plain = mk('F2', '', 'pending_final_qc', 'Other Clinic', { work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155009999' });
    const own = mk('O1', 'OP155006451', 'pending_final_qc', 'MUV', { work_done: 'REFURB' });
    APP.data.service = [job, out, plain, own];
    o.link = !!out.outgoing_service_job_id;
    o.stockJob = !!finalQcStockRefurbJob(out); o.plainNo = !finalQcStockRefurbJob(plain); o.ownNo = !finalQcStockRefurbJob(own);
    o.needsBefore = finalQcNeedsElec(out); o.needsPlain = finalQcNeedsElec(plain); o.needsOwn = finalQcNeedsElec(own);
    finalQcElecHave['OP155002046'] = true; o.needsWhenHave = finalQcNeedsElec(out); finalQcElecHave['OP155002046'] = false;
    const sr = finalQcSheetRow(out); o.sheet = [sr.app_sn, sr.clinic, sr.shock_actual, sr.parts_replaced].join('|');
    // details panel
    o.dhr = buildFinalQcDetailHtml ? (buildFinalQcDetailHtml(out).match(/Recharge\/DHR Required\?[\s\S]{0,200}/) || [''])[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '';
    // generate: stub everything heavy, record writes
    const calls = []; const mkQ = (table) => { const st = { table, op: 'select', payload: null, filters: [] }; const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (res) => res(resolve(st));
      if (['select', 'insert', 'update'].includes(k)) return (p) => { if (k !== 'select' || st.op === 'select') st.op = st.op === 'select' && k !== 'select' ? k : st.op; if (k !== 'select') { st.op = k; st.payload = p; } return q; };
      return (...a) => { st.filters.push([k, a]); return q; }; } }); return q; };
    let existing = null; const resolve = (st) => { calls.push({ table: st.table, op: st.op, payload: st.payload, f: st.filters.map(x => x[0] + ':' + x[1].join('=')) });
      if (st.table === 'recharge_generations' && st.op === 'select') { const status = (st.filters.find(x => x[0] === 'eq' && x[1][0] === 'status') || [0, []])[1][1]; return { data: status === 'complete' && existing ? [existing] : [], error: null }; }
      return { data: [], error: null }; };
    sb.from = (t) => mkQ(t); let counter = 0; sb.rpc = async () => { counter++; return { data: { count: 7, since: '2026-01-01' }, error: null }; };
    sb.storage = { from: () => ({ upload: async () => ({ data: { path: 'p.pdf' }, error: null }), createSignedUrl: async () => ({ data: { signedUrl: 'u' } }) }) };
    window.ensurePDFLib = async () => {}; window.rcTemplateBytes = async () => new Uint8Array(); window.rcFillPdf = async () => ({ save: async () => new Uint8Array([1]) }); window.rcFilenameFor = async () => 'OP155S-2046.pdf';
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}; HTMLAnchorElement.prototype.click = () => {};
    finalQcCache = [out]; renderFinalQcList = () => {};
    // the form fields
    document.body.insertAdjacentHTML('beforeend', ['led', 'lem', 'le29', 'le30', 'le100', 'le31', 'le32'].map(p => '<input id="' + p + '-F1" value="' + (p === 'led' ? 'DEV1' : p === 'lem' ? 'MEAS' : '1') + '">').join('') + '<button id="legen-F1"></button>');
    leithanElecSigned['F1'] = { at: new Date().toISOString(), by: 'u-l', byName: 'Leithan' };
    // (a) no sheet yet: a new sheet for the stock unit under TRT Stock, counter moves
    await leithanElecGenerate('F1');
    const w1 = calls.filter(c => c.table === 'recharge_generations' && c.op !== 'select'); o.a = { n: w1.length, op: w1[0] && w1[0].op, sn: w1[0] && w1[0].payload && w1[0].payload.app_sn, cust: w1[0] && w1[0].payload && w1[0].payload.form_snapshot.customerName, stamp: w1[0] && w1[0].payload.form_snapshot.techStampInitials, elec: w1[0] && w1[0].payload.form_snapshot.elecTest.join(','), counter, done: leithanElecComplete.has('F1') };
    // (b) a finished sheet without Electrical Safety exists: it is updated in place, counter does not move
    leithanElecComplete.delete('F1'); calls.length = 0; counter = 0;
    existing = { id: 'row-9', app_sn: 'OP155002046', status: 'complete', refurb_count: 4, form_snapshot: { applicatorType: 'OP155', applicatorSerial: '2046', appSn: 'OP155002046', customerName: 'TRT Stock', elecTest: ['', '', '', '', ''], technicianDate: '2026-11-19', technicianInitials: 'IS' } };
    await leithanElecGenerate('F1');
    const w2 = calls.filter(c => c.table === 'recharge_generations' && c.op !== 'select'); o.b = { n: w2.length, op: w2[0] && w2[0].op, id: w2[0] && w2[0].f.join(';'), refurb: w2[0] && w2[0].payload.refurb_count, elec: w2[0] && w2[0].payload.form_snapshot.elecTest.join(','), counter, techInit: w2[0] && w2[0].payload.form_snapshot.techStampInitials };
    return o;
  });
  ok(r.link, 'the outgoing replacement row carries the link to the stock unit\'s job');
  ok(r.stockJob && r.plainNo && r.ownNo, 'only a replacement built from a stock refurb is treated as needing the stock unit\'s sheet');
  ok(r.needsBefore === true && r.needsPlain === false && r.needsOwn === true, 'Final QC asks for Electrical Safety on that replacement (and on a normal refurb), not on a plain replacement');
  ok(r.needsWhenHave === false, 'it stops asking once the stock unit has Electrical Safety on file');
  ok(r.sheet === 'OP155002046|TRT Stock|100%|lock nipple', 'the sheet is built for the stock unit under TRT Stock: ' + r.sheet);
  ok(/Yes \(the TRT Stock unit.s refurb sheet\)/.test(r.dhr), 'Recharge/DHR Required reads Yes for the TRT Stock unit sheet: ' + r.dhr.slice(0, 120));
  ok(r.a.n === 1 && r.a.op === 'insert' && r.a.sn === 'OP155002046' && r.a.cust === 'TRT Stock' && r.a.stamp === 'IS' && r.a.elec === '1,1,1,1,1' && r.a.counter === 1 && r.a.done, 'no sheet yet: one new sheet for the stock unit with Leithan\'s readings: ' + JSON.stringify(r.a));
  ok(r.b.n === 1 && r.b.op === 'update' && /row-9/.test(r.b.id) && r.b.refurb === 4 && r.b.elec === '1,1,1,1,1' && r.b.counter === 0 && r.b.techInit === 'IS', 'a finished sheet without readings is backfilled in place (same refurb count, tech stamp kept): ' + JSON.stringify(r.b));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
