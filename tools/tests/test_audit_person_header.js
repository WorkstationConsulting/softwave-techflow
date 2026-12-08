// The page tells the database WHO is acting (so the database's own audit rows carry the person): the signed-in person's id rides on the X-Client-Info header
// the supabase client already sends, nothing else changes, and nothing is sent before sign-in. Made-up data; the network is blocked. node tools/tests/test_audit_person_header.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [], seen = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.route(/supabase\.co/, r => { seen.push({ url: r.request().url(), info: r.request().headers()['x-client-info'] || '' }); r.abort(); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  seen.length = 0;
  const uid = '0a67f7a7-abc1-4608-aabf-0d7070dab1c7';
  await pg.evaluate(async () => { APP.session = null; try { await sb.from('audit_log').select('log_id,detail').limit(1); } catch (e) {} });
  await pg.evaluate(async (u) => { APP.session = { user_id: u, name: 'Ada', role: 'admin' }; try { await sb.from('audit_log').select('log_id,app_sn').limit(1); } catch (e) {} try { await sb.rpc('check_tech_pin', {}); } catch (e) {} }, uid);
  await pg.waitForTimeout(500);
  const before = seen.find(x => /select=log_id%2Cdetail/.test(x.url)), after = seen.find(x => /select=log_id%2Capp_sn/.test(x.url)), rpc = seen.find(x => /rpc\/check_tech_pin/.test(x.url));
  ok(before && !/person\//.test(before.info) && /supabase-js/.test(before.info), 'before anyone is signed in, the header is unchanged: ' + (before && before.info));
  ok(after && after.info.includes('person/' + uid) && /supabase-js/.test(after.info), 'after sign-in the header carries the person: ' + (after && after.info));
  ok(rpc && rpc.info.includes('person/' + uid), 'function calls (RPC) carry it too');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
