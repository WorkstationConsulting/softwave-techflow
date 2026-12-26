// Isaac 2026-12-23 (Avalanche): sorting a clinic's unit to TRT Stock from the check-in list ("already replaced" = yes) must keep the clinic where the export looks first: "Came from X" in the check-in note.
// Rules, on the real shape of the Avalanche record (SW-5093 read from the database, put back to its state before the sort, then sorted by the page's own rtsSortStockName):
//  1. the sort writes "Came from <clinic>" into the check-in note, keeps what was there, and a second sort adds nothing;
//  2. the plain return then exports under the clinic; after a tech works it (work done REPAIR, notes mixed with the tech's text) its Return to Stock line still prints under the clinic;
//  3. a record with no real clinic, or "no, same clinic" (keeps its name), gets no check-in note change.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, to_jsonb(b) as _b from service_requests s join billing_entries b on b.request_id=s.request_id where s.request_id='SW-5093'");
  if (!Array.isArray(rows) || !rows.length) { console.log('ERR no SW-5093', JSON.stringify(rows).slice(0, 200)); process.exit(1); }
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate((src) => {
    const b = src._b; const raw = Object.assign({}, src); delete raw._b;
    const pre = Object.assign({}, raw, { clinic_name: 'Avalanche Recovery and wellness', status: 'credit_hold', work_done: null, outcome: null, tech_notes: null, check_in_notes: 'customer did not fill out form' });
    const upd = rtsSortStockName(mapServiceRow(pre, {}), true);
    const post = Object.assign({}, pre, upd, { status: 'stocked', work_done: 'RETURN TO STOCK' });
    const exportOf = (x) => { const m = mapServiceRow(x, {}); applyBillingFields(m, Object.assign({}, b, { billing_type: 'TRT_STOCK_SERVICE', clinic_name: 'TRT Stock', work_done: 'RETURN TO STOCK' })); return { f: accountingRowFields(m), m }; };
    const again = rtsSortStockName(mapServiceRow(post, {}), true);
    const plain = exportOf(post);
    const worked = exportOf(Object.assign({}, post, { work_done: 'REPAIR', status: 'shipped', tech_notes: (post.tech_notes || '') + ' Replaced pressure sensor, added oil - NL 12.18.2026' }));
    const line = rtsOriginLine(worked.m);
    const noClinic = rtsSortStockName(mapServiceRow(Object.assign({}, pre, { clinic_name: 'Unknown' }), {}), true);
    const sameClinic = rtsSortStockName(mapServiceRow(pre, {}), false);
    return { upd, again, plainClinic: exportCellText(plain.f.clinic), lineClinic: line ? exportCellText(line.clinic) : null, noClinic, sameClinic };
  }, rows[0]);
  await br.close();
  ok(r.upd.clinic_name === 'TRT Stock' && /Came from Avalanche Recovery and wellness/.test(r.upd.check_in_notes || '') && /customer did not fill out form/.test(r.upd.check_in_notes || ''), 'the sort writes "Came from Avalanche Recovery and wellness" into the check-in note and keeps the old note: ' + JSON.stringify(r.upd.check_in_notes));
  ok(!('check_in_notes' in r.again), 'sorting a second time adds nothing');
  ok(r.plainClinic === 'Avalanche Recovery and wellness', 'the plain return exports under the clinic (got "' + r.plainClinic + '")');
  ok(r.lineClinic === 'Avalanche Recovery and wellness', 'after a tech has worked it, its Return to Stock line still prints under the clinic (got ' + JSON.stringify(r.lineClinic) + ')');
  ok(!('check_in_notes' in r.noClinic), 'a record with no real clinic gets no check-in note change');
  ok(Object.keys(r.sameClinic).length === 0, 'answering "no, same clinic" changes nothing');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
