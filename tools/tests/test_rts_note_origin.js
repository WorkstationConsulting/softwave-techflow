// Isaac 2026-12-23 (Avalanche): a return sent to TRT Stock from the check-in list ("already replaced" = yes) keeps its clinic only in the tech note "Returned to TRT Stock from X".
// Rule on EVERY real row: a record that is still a plain RETURN TO STOCK, named TRT Stock, billed as a TRT Stock line, with that note naming a real clinic, exports under that clinic.
// Also prints the export clinic of every row as JSON when given --dump <file>, so an old and a new build can be compared row by row (only these returns may differ).
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const args = process.argv.slice(2); const di = args.indexOf('--dump'); const dump = di >= 0 ? args.splice(di, 2)[1] : '';
const file = args[0] ? path.resolve(args[0]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, to_jsonb(b) as _b from service_requests s join billing_entries b on b.request_id=s.request_id and not coalesce(b.voided,false) where not coalesce(s.voided,false) order by s.checked_in_at");
  if (!Array.isArray(rows)) { console.log('ERR', JSON.stringify(rows).slice(0, 200)); process.exit(1); }
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate((rows) => {
    const out = {}, hits = [];
    for (const x of rows) { const b = x._b; delete x._b; const m = mapServiceRow(x, {}); applyBillingFields(m, b); const f = accountingRowFields(m); out[x.request_id] = exportCellText(f.clinic);
      const mm = /Returned to TRT Stock from ([^|\u00b7\r\n]+)/.exec(x.tech_notes || ''); const c = mm ? mm[1].trim() : '';
      if (String(x.work_done || '').toUpperCase() === 'RETURN TO STOCK' && /^trt stock$/i.test(x.clinic_name || '') && b.billing_type === 'TRT_STOCK_SERVICE' && /^trt stock$/i.test(b.clinic_name || '') && c && !/^(mts|unknown|n\/a|none|trt stock)\b/i.test(c) && !/Came from/i.test(x.check_in_notes || ''))
        hits.push({ sn: x.app_sn, want: c, got: out[x.request_id] }); }
    return { out, hits }; }, rows);
  await br.close();
  if (dump) fs.writeFileSync(dump, JSON.stringify(r.out));
  const bad = r.hits.filter(h => h.got !== h.want);
  ok(r.hits.length >= 8, r.hits.length + ' real returns have the clinic only in the tech note');
  ok(bad.length === 0, 'every one of them exports under its clinic (wrong: ' + bad.map(h => h.sn + ' got "' + h.got + '"').join('; ') + ')');
  ok(r.hits.some(h => h.sn === 'OP155001824' && h.got === 'Avalanche Recovery and wellness'), 'Avalanche OP155001824 exports under Avalanche Recovery and wellness');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
