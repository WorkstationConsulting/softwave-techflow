// Rule: with the ledger off, signing in sends nothing to the ledger (in particular never the person's password). Optional argv[2] = file to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE });
  for (const flag of ['unset', '0', '1']) {
    const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    if (flag !== 'unset') await ctx.addInitScript((v) => { try { localStorage.setItem('tf_feature_ledger', v); } catch (e) {} }, flag);
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1800);
    const calls = await pg.evaluate(async () => { const seen = []; const real = sb.rpc; sb.rpc = (n, a) => { seen.push([n, Object.keys(a || {})]); return Promise.resolve({ data: null, error: null }); }; await ledgerStartSession('u1', 'secret-password'); sb.rpc = real; return seen; });
    if (flag === '1') ok(calls.length === 1 && calls[0][0] === 'ledger_session_start', 'ledger switched ON in this browser: the sign-in proof is sent (' + JSON.stringify(calls) + ')');
    else ok(calls.length === 0, 'ledger ' + (flag === 'unset' ? 'never switched on' : 'switched off') + ': nothing is sent at sign-in, so no password goes anywhere');
    ok(errs.length === 0, '  no page errors (flag ' + flag + ')');
    await ctx.close();
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
