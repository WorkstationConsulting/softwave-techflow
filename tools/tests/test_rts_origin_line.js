// Taylor's Return to Stock check-in is its own line on the accounting export, under the clinic the unit came from (Isaac 2026-11-13).
// Rules asserted on EVERY real record: a unit whose billing line says RETURN TO STOCK but whose record has since been serviced gets exactly one extra line (clinic it came from, RETURN TO STOCK, no technician, no shipping or parts);
// a record still at RETURN TO STOCK, a customer line, or a record with no origin clinic gets none; the existing lines come out exactly as before.
// node tools/tests/test_rts_origin_line.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, b.billing_type, b.clinic_name as bill_clinic, b.swid as bill_swid, b.billing_status as db_billing_status, b.work_done as bill_work_done, b.customer_reported_shock as bill_reported, b.actual_shock_count as bill_actual from service_requests s join billing_entries b on b.request_id=s.request_id and not coalesce(b.voided,false) where not coalesce(s.voided,false) order by s.checked_in_at desc limit 1800");
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate((rows) => {
    const out = { n: rows.length, lines: [], badShape: [], dupForRts: 0, custLines: 0, noOriginLines: 0, changedExisting: 0 };
    const mapped = rows.map(x => { const m = mapServiceRow(x, {}); m.billing_type = x.billing_type; m.bill_clinic = x.bill_clinic || ''; m.bill_swid = x.bill_swid; m.bill_work_done = x.bill_work_done || ''; m.bill_reported = x.bill_reported; m.bill_actual = x.bill_actual; m.billed_date = '2026-11-01'; return m; });
    for (const m of mapped) {
      const line = rtsOriginLine(m); const billRts = String(m.bill_work_done).toUpperCase() === 'RETURN TO STOCK', svcRts = String(m.work_done).toUpperCase() === 'RETURN TO STOCK';
      const origin = (/Came from ([^|]+)/.exec(m.check_in_notes || m.tech_notes || '') || [])[1];
      if (line) {
        out.lines.push(m.request_id + ' ' + m.app_sn + ' <- ' + line.clinic);
        const f = accountingRowFields(m);
        if (line.work_done !== 'RETURN TO STOCK' || line.technician !== '' || line.outcome !== 'Return to TRT Stock' || line.tracking !== '' || line.replacement_sn !== '' || line.shipping_type !== 'N/A' || !line.clinic || /TRT Stock/i.test(line.clinic.replace(/\s+/g, '')) || line.parts_replaced !== '') out.badShape.push(m.request_id);
        if (f.work_done === 'RETURN TO STOCK') out.dupForRts++;
        if (m.billing_type !== 'TRT_STOCK_SERVICE' || !billRts || svcRts || !origin) out.noOriginLines++;
      } else if (billRts && !svcRts && m.billing_type === 'TRT_STOCK_SERVICE' && origin && !clinicIsTrtStock(origin.trim())) out.noOriginLines++;
      if (m.billing_type !== 'TRT_STOCK_SERVICE' && line) out.custLines++;
    }
    // the sheet itself: extra lines only, existing lines identical
    APP.data.service = mapped; const all = getAccountingRows('', '', 'qc'); const extras = mapped.filter(m => m.status !== 'Voided' && rtsOriginLine(m)).length;
    out.rowsTotal = all.length; out.expectedTotal = mapped.filter(m => m.status !== 'Voided').length + extras;
    const base = mapped.filter(m => m.status !== 'Voided').map(m => JSON.stringify(Object.assign(accountingRowFields(m), { date: m.billed_date })));
    const withoutLines = all.filter(rw => !(rw.work_done === 'RETURN TO STOCK' && !!rw.clinic && mapped.some(m => rtsOriginLine(m) && rtsOriginLine(m).service_display_id === rw.service_display_id && rw.technician === ''))).map(rw => JSON.stringify(rw));
    const baseSet = new Map(); base.forEach(b => baseSet.set(b, (baseSet.get(b) || 0) + 1));
    // every original row must still appear unchanged in the new output
    let missing = 0; baseSet.forEach((c, b) => { const have = all.filter(rw => JSON.stringify(rw) === b).length; if (have < c) missing += c - have; }); out.missingOriginal = missing;
    return out;
  }, rows);
  await br.close();
  console.log('      records that get a Return to Stock line (' + r.lines.length + '): ' + r.lines.slice(0, 12).join(' | '));
  ok(r.lines.length > 0, r.lines.length + ' real records carry a Taylor check-in line that the sheet used to lose');
  ok(r.badShape.length === 0, 'every such line is clinic-it-came-from + RETURN TO STOCK, no technician, no tracking/replacement/parts, shipping N/A, outcome Return to TRT Stock: ' + r.badShape.join(','));
  ok(r.dupForRts === 0, 'a record still at RETURN TO STOCK never gets a second line');
  ok(r.custLines === 0 && r.noOriginLines === 0, 'customer lines and records with no origin clinic get none');
  ok(r.rowsTotal === r.expectedTotal, 'the sheet has exactly one extra row per such record (' + r.rowsTotal + ' = ' + r.expectedTotal + ')');
  ok(r.missingOriginal === 0, 'every existing row still comes out exactly as before (missing: ' + r.missingOriginal + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
