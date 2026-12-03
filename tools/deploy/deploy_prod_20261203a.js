const fs = require('fs'), path = require('path'), crypto = require('crypto');
const TOKEN = require(path.resolve(__dirname, '../../tools/lib/env')).vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA', PROJECT = 'prj_xPYu3hlemwuumQ2TBn1aXO5Z5r9V';
const HOST = 'techflow.workstationconsulting.com';
const EXPECT_LIVE = '96f2f7d5932e0d5a9c044382b69e75bc490580919ef34979954ef5331bb99966';
const EXPECT_PATCH = '784ae597e0450713982faf5a6776e8bb5665771be3aadf632878169ab7231203';
const PREVIOUS = 'dpl_C2xVtkAKnoZi3QmH8mZF1MBnLX6f';
const DRY = process.argv.includes('--dry');
const H = { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const live = async () => Buffer.from(await (await fetch('https://' + HOST + '/?x=' + Date.now(), { cache: 'no-store' })).arrayBuffer());
(async () => {
  const patch = fs.readFileSync(path.resolve(__dirname, 'patched.html'));
  if (sha(patch) !== EXPECT_PATCH) { console.log('ABORT: patched.html is not the verified file'); process.exit(1); }
  { let gate = ''; try { gate = fs.readFileSync(path.resolve(__dirname, '.gate_ok'), 'utf8').trim(); } catch (e) {} if (gate !== EXPECT_PATCH) { console.log('ABORT: the release gate has not passed for this file. Run: node tools/release_gate.js'); process.exit(1); } }   // added 2026-11-25: copy this line into every new deploy script
  if (sha(await live()) !== EXPECT_LIVE) { console.log('ABORT: live site has changed since it was checked'); process.exit(1); }
  const d = await (await fetch(`https://api.vercel.com/v13/deployments/${HOST}?teamId=${TEAM}`, { headers: H })).json();
  if (d.id !== PREVIOUS) { console.log('ABORT: live deployment is ' + d.id + ', not ' + PREVIOUS); process.exit(1); }
  console.log('Guards passed. Live is untouched and matches what was checked.');
  if (DRY) { console.log('DRY RUN: nothing deployed.'); return; }
  const body = { name: 'softwave-techflow', project: PROJECT, target: 'production',
    files: [{ file: 'apps/techflow/src/index.html', data: patch.toString('base64'), encoding: 'base64' }, { file: 'apps/techflow/src/vercel.json', data: fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/vercel.json')).toString('base64'), encoding: 'base64' }],
    projectSettings: { framework: null, buildCommand: null, installCommand: null, outputDirectory: null, devCommand: null },
    meta: { note: 'production patch 2026-12-03a: Important List who did what, Deleted list, delete record, no-job reasons; plus KPI period filter and parts, Important List cards and handled history, New and Used App, Mark Handled rule, assigning only assigns, Send Feedback, plain wording' } };
  const r = await fetch(`https://api.vercel.com/v13/deployments?teamId=${TEAM}&forceNew=1&skipAutoDetectionConfirmation=1`, { method: 'POST', headers: H, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) { console.log('FAILED', r.status, JSON.stringify(j).slice(0, 500)); process.exit(1); }
  console.log('created', j.id, j.url);
  for (let i = 0; i < 60; i++) {
    await new Promise(s => setTimeout(s, 3000));
    const s = await (await fetch(`https://api.vercel.com/v13/deployments/${j.id}?teamId=${TEAM}`, { headers: H })).json();
    console.log(' ', s.readyState);
    if (s.readyState === 'READY') break;
    if (['ERROR', 'CANCELED', 'BLOCKED'].includes(s.readyState)) { console.log('STOPPED:', s.errorMessage); process.exit(1); }
  }
  let ok = false;
  for (let i = 0; i < 15 && !ok; i++) { await new Promise(s => setTimeout(s, 3000)); ok = sha(await live()) === EXPECT_PATCH; }
  { const h = await fetch('https://' + HOST + '/?x=' + Date.now(), { method: 'HEAD', cache: 'no-store' }); const want = ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'content-security-policy']; console.log('security headers now served: ' + want.map(k => k + '=' + (h.headers.get(k) ? 'yes' : 'NO')).join(' | ')); }
  console.log(ok ? '\nLIVE and byte-identical to the verified file.' : '\nNOT matching yet. If the site looks wrong run: node rollback_prod_20261203a.js');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
