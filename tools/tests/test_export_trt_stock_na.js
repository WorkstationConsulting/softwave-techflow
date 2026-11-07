// Isaac 2026-11-06: in the accounting export every TRT Stock line says N/A for shipping and requested priority; customer lines keep theirs.
// Rule asserted on EVERY real row loaded from the database: billing_type TRT_STOCK_SERVICE or a TRT Stock clinic => N/A, nothing else is touched.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, b.billing_type from service_requests s join billing_entries b on b.request_id=s.request_id and not coalesce(b.voided,false) where not coalesce(s.voided,false) order by s.checked_in_at desc limit 1500");
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate((rows) => { let stock = 0, stockBad = 0, cust = 0, custBad = 0;
    for (const x of rows) { const m = mapServiceRow(x, {}); m.billing_type = x.billing_type; const f = accountingRowFields(m); const isStock = x.billing_type === 'TRT_STOCK_SERVICE' || clinicIsTrtStock(m.clinic);
      if (isStock) { stock++; if (f.shipping_type !== 'N/A' || f.requested_priority !== 'N/A') stockBad++; } else { cust++; if (f.shipping_type !== (m.priority || '')) custBad++; } }
    return { stock, stockBad, cust, custBad }; }, rows);
  await br.close();
  ok(r.stock > 20 && r.stockBad === 0, 'all ' + r.stock + ' real TRT Stock lines say N/A for shipping and requested priority (bad: ' + r.stockBad + ')');
  ok(r.cust > 100 && r.custBad === 0, 'the ' + r.cust + ' customer lines keep their shipping type (bad: ' + r.custBad + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
