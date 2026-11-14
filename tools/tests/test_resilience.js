// Resilience (from the real errors in the error tracker, 2026-11-14):
//  1. "supabase is not defined": when the first library host does not deliver the Supabase library, the second host (same file, same fingerprint) is used and the page still starts.
//  2. Screens drawn a moment after sign-out ("Cannot read properties of null (reading 'name' / 'user_id')") do nothing instead of throwing.
// node tools/tests/test_resilience.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  // 1. first host down
  const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); await pg.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/i, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(3000);
  const a = await pg.evaluate(() => ({ lib: typeof supabase !== 'undefined' && typeof supabase.createClient === 'function', client: typeof sb !== 'undefined' && !!sb && typeof sb.from === 'function', login: !!document.getElementById('loginScreen') }));
  ok(a.lib && a.client, 'with the first library host blocked, the Supabase library still loads from the second host and the app starts (lib=' + a.lib + ', client=' + a.client + ')');
  ok(!errs.some(e => /supabase is not defined/i.test(e)), 'no "supabase is not defined" error: ' + errs.slice(0, 2).join(' | '));
  await pg.close();
  // 2. screens asked to draw with no signed-in person
  const p2 = await br.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await p2.waitForTimeout(1500);
  const b = await p2.evaluate(async () => { const o = {}; APP.session = null; for (const fn of ['renderMyWork', 'renderMyHistory', 'renderMyRechargeHistory', 'renderActiveJobs']) { try { await window[fn](); o[fn] = 'ok'; } catch (e) { o[fn] = 'THREW ' + e.message; } } return o; });
  ok(Object.values(b).every(v => v === 'ok'), 'with nobody signed in, the four screens from the error log draw nothing and do not throw: ' + JSON.stringify(b));
  ok(e2.filter(m => !/ready_queue/.test(m)).length === 0, 'no page errors ' + e2.slice(0, 2).join(' | '));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
