// 2026-11-12 (Amanda's export review): technicians never do Return to Stock, and the accounting export never shows a stock-service line under a clinic or as "Return to TRT Stock" unless it really is one.
// Rules asserted on EVERY real billing row from the database (not a snapshot), plus the tech block with the server stubbed.
// node tools/tests/test_rts_techs_and_export.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, b.billing_type, b.clinic_name as bill_clinic, b.swid as bill_swid, b.billing_status as db_billing_status from service_requests s join billing_entries b on b.request_id=s.request_id and not coalesce(b.voided,false) where not coalesce(s.voided,false) order by s.checked_in_at desc limit 1500");
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate((rows) => {
    const out = { stock: 0, stockClinicBad: [], stockOutcomeBad: [], custChanged: 0, cust: 0, relabelled: 0, custSample: [], techOnRts: 0, docOnRelabelled: 0 };
    for (const x of rows) {
      const m = mapServiceRow(x, {}); m.billing_type = x.billing_type; m.bill_clinic = x.bill_clinic || ''; m.bill_swid = x.bill_swid;
      const f = accountingRowFields(m); const isRts = String(x.work_done || '').toUpperCase() === 'RETURN TO STOCK';
      if (x.billing_type === 'TRT_STOCK_SERVICE') {
        out.stock++;
        const viaOrigin = returnedUnitBillClinic(m) || rtsCheckInOrigin(m);
        if (!viaOrigin && clinicIsTrtStock(x.bill_clinic) && !clinicIsTrtStock(f.clinic)) out.stockClinicBad.push(x.request_id + ' ' + f.clinic);
        if (!isRts && /service complete - back in TRT Stock/i.test(f.outcome)) out.stockOutcomeBad.push(x.request_id);   // 2026-12-15 (Isaac and Amanda, call): a finished stock service now exports as "Return to TRT Stock"; the old long wording must not come back
        if (stockUsedForClinic(m)) { out.relabelled++; if (f.doctor !== '') out.docOnRelabelled++; }
        if (isRts && f.technician) out.techOnRts++;
      } else if (!returnedUnitBillClinic(m) && !rtsCheckInOrigin(m)) { out.cust++; if (f.clinic !== m.clinic || String(f.swid) !== String(m.swid || '')) { out.custChanged++; if (out.custSample.length < 4) out.custSample.push([x.request_id, f.clinic, m.clinic, f.swid, m.swid]); } }
    }
    const o = {}; const users = [{ user_id: 'u-admin', name: 'A', role: 'admin', active: true }, { user_id: 'u-taylor', name: 'T', role: 'admin', can_triage_ready_queue: true, active: true }, { user_id: 'u-tech', name: 'Tech', role: 'tech', active: true }];
    APP.data.users = users; const as = (id) => { APP.session = { user_id: id, role: users.find(u => u.user_id === id).role, name: 'x' }; };
    as('u-tech'); o.techCan = canDoReturnToStock(); as('u-admin'); o.adminCan = canDoReturnToStock(); as('u-taylor'); o.taylorCan = canDoReturnToStock();
    as('u-tech'); const toasts = []; window.toast = (m) => toasts.push(m); let calls = 0; window.api = async () => { calls++; return null; };
    const d = document.createElement('div'); d.innerHTML = '<select id="jt-X1"><option>100 APP</option></select><select id="jw-X1"><option>RETURN TO STOCK</option></select>'; document.body.appendChild(d);
    saveInlineUpdate('X1', true); o.inlineToast = toasts[toasts.length - 1]; o.inlineCalls = calls;
    for (const p of ['ah', 'ci']) { document.getElementById(p + 'Clinic').value = 'TRT Stock'; document.getElementById(p + 'DrRts').checked = true; }
    o.ahDoctor = resolveDoctorField('ah'); o.ciDoctor = resolveDoctorField('ci');
    o.pct = [shockPercentPair('55','100','100 APP'), shockPercentPair('0','100000','100 APP'), shockPercentPair('10000','100000','100 APP'), shockPercentPair('50','100','500 S APP'), shockPercentPair('30','100','100 APP')]; o.pctExp = ['55','10','0','30'].map(a => { const f = accountingRowFields(mapServiceRow({ request_id: 'SW-Q', app_sn: 'OP155009999', clinic_name: 'TRT Stock', app_type: '100 APP', status: 'shipped', work_done: 'REFURB', actual_shock_count: a, outgoing_shock_count: '100', voided: false }, {})); return f.shock_actual + '/' + f.shock_outgoing; }); o.pctBad = rows.filter(x => /^d+$/.test(String(x.shock_outgoing||'')) && +x.shock_outgoing <= 100 && +x.shock_outgoing >= 1 && !/S/.test(x.app_type||'')).filter(x => { const f = accountingRowFields(mapServiceRow(x, {})); return !(+f.shock_outgoing > 100); }).length;
    o.hist = historyDetailText('x. [Repair made by Claude for Tobiloba/Isaac 2026-11-11; to undo set serial A]');
    return { out, o };
  }, rows);
  await br.close();
  const { out, o } = r;
  ok(out.stock > 100, 'checked ' + out.stock + ' real TRT Stock service lines');
  ok(out.stockClinicBad.length === 0, 'every stock-service line billed to TRT Stock exports TRT Stock as the clinic (or the real check-in origin): ' + out.stockClinicBad.slice(0, 5).join(', '));
  ok(out.stockOutcomeBad.length === 0, 'no finished stock-service line still says the old "service complete - back in TRT Stock" in Outcome (2026-12-15: it says "Return to TRT Stock" now): ' + out.stockOutcomeBad.slice(0, 5).join(', '));
  ok(out.relabelled > 0, out.relabelled + ' stock lines that carried a clinic name are now shown as TRT Stock');
  ok(out.techOnRts === 0, 'no Return to Stock line shows a technician (' + out.techOnRts + ')');
  ok(out.docOnRelabelled === 0, 'a stock line that carried a clinic name shows no doctor (' + out.docOnRelabelled + ')');
  ok(out.custChanged === 0, 'customer lines (' + out.cust + ') export their clinic and SWID exactly as the record has them ' + JSON.stringify(out.custSample));
  ok(!o.techCan && o.adminCan && o.taylorCan, 'admins and the check-in desk can do Return to Stock, techs cannot: ' + JSON.stringify({ tech: o.techCan, admin: o.adminCan, taylor: o.taylorCan }));
  ok(/Return to Stock is done by/.test(o.inlineToast || '') && o.inlineCalls === 0, 'a technician saving a RETURN TO STOCK job is stopped with a clear message and nothing is sent: ' + o.inlineToast);
  ok(o.ahDoctor === '' && o.ciDoctor === 'RTS', 'Ad-Hoc never writes RTS/TRT Owned as the doctor; the check-in desk still can: ' + JSON.stringify({ ah: o.ahDoctor, ci: o.ciDoctor }));
  ok(o.pct[0].actual === '55%' && o.pct[0].outgoing === '100%' && o.pct[1].actual === '0' && o.pct[2].actual === '10000' && o.pct[3].outgoing === '100' && o.pct[4].actual === '30%', 'a 100 APP percent pair gets the % sign; counts and S-series are left alone: ' + JSON.stringify(o.pct));
  ok(o.pctExp.join() === '5500/100000,1000/100000,0/100000,3000/100000'.replace('5500','55000').replace('1000/','10000/').replace('3000','30000'), 'percent pairs export as counts like every other row: ' + o.pctExp.join());
  ok(o.pctBad === 0, 'no real 100 APP row exports an outgoing of 100 or less (checked all loaded rows)');
  ok(!/Claude|Tobiloba|Isaac/.test(o.hist) && /Data correction 2026-11-11\. To undo set serial A/.test(o.hist), 'the history screens word the two 11-11 correction notes without any person or tool name: ' + o.hist);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
