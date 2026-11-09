// A unit used as a replacement leaves TRT Stock (Isaac 2026-11-09). App-side half; migration 91 is the database half. Server stubbed, nothing written.
// node tools/tests/test_close_stock_client.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const calls = []; const q = (t) => { const o = { update: (v) => { calls.push({ t, v }); return o; }, eq: (c, v) => { calls[calls.length - 1].eq = [c, v]; return o; }, is: (c, v) => { calls[calls.length - 1].is = [c, v]; return o; }, then: (res) => res({}) }; return o; };
    sb.from = (t) => q(t);
    closeStockRecordForReplacement('OP155004113'); closeStockRecordForReplacement('  '); closeStockRecordForReplacement(null);
    return calls;
  });
  await b.close();
  ok(r.length === 1 && r[0].t === 'stock_records' && r[0].eq[1] === 'OP155004113' && r[0].is[0] === 'exited_at' && r[0].is[1] === null && !!r[0].v.exited_at, 'naming a replacement serial closes only that unit\'s OPEN stock record; a blank serial does nothing: ' + JSON.stringify(r));
  const fs = require('fs'); const src = fs.readFileSync(file, 'utf8');
  ok(/closeStockRecordForReplacement\(p\.replacement_sn\)/.test(src) && /closeStockRecordForReplacement\(rn\)/.test(src), 'wired into both places a replacement is named (job save, and the fulfillment record for Return to Stock / MTS / Scrap)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
