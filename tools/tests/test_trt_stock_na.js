// Isaac 2026-11-09: every TRT Stock unit is auto set to N/A. Export shipping/priority says N/A for any unit in TRT Stock (even one still stored under a clinic's name);
// the check-in forms set Priority to N/A as soon as the clinic is TRT Stock and send N/A when saved. Server stubbed. node tools/tests/test_trt_stock_na.js [file]
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(() => {
    APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }];
    const mk = (id, clinic, status, bill, prio) => { const m = mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: clinic, swid: clinic === 'TRT Stock' ? 0 : 99999, status, work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: prio, requested_priority: prio }, {}); m.billing_type = bill; return m; };
    const out = {}; const sh = (m) => { const f = accountingRowFields(m); return [f.shipping_type, f.requested_priority]; };
    out.stockNamed = sh(mk('SW-ZZ01', 'TRT Stock', 'stocked', 'TRT_STOCK_SERVICE', '2_day'));
    out.pileUnderClinic = sh(mk('SW-ZZ02', 'Acru Health La Mesa', 'stocked', 'CUSTOMER_SERVICE', '2_day'));
    out.normalClinic = sh(mk('SW-ZZ03', 'Real Clinic', 'shipped', 'CUSTOMER_SERVICE', 'overnight'));
    out.stockUnitShippedToClinic = sh(mk('SW-ZZ06', 'Real Clinic', 'shipped', 'TRT_STOCK_SERVICE', '2_day'));
    // forms
    document.body.insertAdjacentHTML('beforeend', '<input id="zzClinic"><select id="zzPrio"><option>2-Day</option><option>Overnight</option><option>N/A</option></select>');
    document.getElementById('zzClinic').value = 'TRT Stock'; updateTrtStockFieldHints('zz'); out.formTrt = document.getElementById('zzPrio').value;
    document.getElementById('zzClinic').value = 'Real Clinic'; updateTrtStockFieldHints('zz'); out.formClinic = document.getElementById('zzPrio').value;
    document.getElementById('zzPrio').value = 'Overnight'; document.getElementById('zzClinic').value = 'TRT Stock'; updateTrtStockFieldHints('zz'); document.getElementById('zzClinic').value = 'Other Clinic'; updateTrtStockFieldHints('zz'); out.formSwitched = document.getElementById('zzPrio').value;
    out.ciHasNA = Array.from(document.getElementById('ciPrio').options).some(o => o.text === 'N/A'); out.mwHasNA = Array.from(document.getElementById('mwCiPrio').options).some(o => o.text === 'N/A');
    return out;
  });
  await b.close(); const src = fs.readFileSync(file, 'utf8');
  ok(JSON.stringify(r.stockNamed) === '["N/A","N/A"]', 'a TRT Stock unit exports N/A for shipping and priority');
  ok(JSON.stringify(r.pileUnderClinic) === '["N/A","N/A"]', 'a unit in the TRT Stock pile still stored under a clinic\'s name also exports N/A');
  ok(r.normalClinic[0] !== 'N/A' && r.normalClinic[1] !== 'N/A', 'a normal clinic job keeps its real shipping priority: ' + JSON.stringify(r.normalClinic));
  ok(r.formTrt === 'N/A' && r.formClinic !== 'N/A', 'typing TRT Stock sets Priority to N/A; a real clinic name does not force it (and the choice stays selectable)');
  ok(r.stockUnitShippedToClinic[0] === 'N/A' && r.stockUnitShippedToClinic[1] === 'N/A', 'every TRT Stock line is N/A, including a stock-service line that shipped to a clinic (Isaac: every TRT stock unit, automatically): ' + JSON.stringify(r.stockUnitShippedToClinic));
  ok(r.formSwitched === 'Overnight', 'switching the clinic from TRT Stock to a real clinic restores the priority that was chosen, N/A does not stick: ' + r.formSwitched);
  ok(r.ciHasNA && r.mwHasNA, 'both check-in forms have an N/A option');
  ok((src.match(/clinicIsTrtStock\(document\.getElementById\('(ciClinic|mwCiClinic|ahClinic)'\)\.value\) \? 'N\/A'/g) || []).length === 3 && /priority: isAhTrtStock \? 'N\/A'/.test(src), 'all four save paths (check-in, My Work check-in, both ad-hoc) send N/A for TRT Stock even if the dropdown was changed');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
