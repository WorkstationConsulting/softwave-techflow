const fs = require('fs'), path = require('path'), crypto = require('crypto');
const TOKEN = require(path.resolve(__dirname, '../../tools/lib/env')).vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA', PROJECT = 'prj_xPYu3hlemwuumQ2TBn1aXO5Z5r9V';
const HOST = 'techflow.workstationconsulting.com';
const EXPECT_LIVE = '1654c5c21eab40d2b99252fd18dc1a4c19352e1a8ff0693b542d09e14b768f75';
const EXPECT_PATCH = 'dd583f0aa1deefd1e00fe90053b60ff5bdaa8ee96fe4894d7b3d865561e26bf0';
const PREVIOUS = 'dpl_3ZyeKxhfPBNYVFdEufyCyw3PEnrJ';
const DRY = process.argv.includes('--dry');
const H = { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const live = async () => Buffer.from(await (await fetch('https://' + HOST + '/?x=' + Date.now(), { cache: 'no-store' })).arrayBuffer());
(async () => {
  const patch = fs.readFileSync(path.resolve(__dirname, 'patched.html'));
  if (sha(patch) !== EXPECT_PATCH) { console.log('ABORT: patched.html is not the verified file'); process.exit(1); }
  if (sha(await live()) !== EXPECT_LIVE) { console.log('ABORT: live site has changed since it was checked'); process.exit(1); }
  const d = await (await fetch(`https://api.vercel.com/v13/deployments/${HOST}?teamId=${TEAM}`, { headers: H })).json();
  if (d.id !== PREVIOUS) { console.log('ABORT: live deployment is ' + d.id + ', not ' + PREVIOUS); process.exit(1); }
  console.log('Guards passed. Live is untouched and matches what was checked.');
  if (DRY) { console.log('DRY RUN: nothing deployed.'); return; }
  const body = { name: 'softwave-techflow', project: PROJECT, target: 'production',
    files: [{ file: 'apps/techflow/src/index.html', data: patch.toString('base64'), encoding: 'base64' }],
    projectSettings: { framework: null, buildCommand: null, installCommand: null, outputDirectory: null, devCommand: null },
    meta: { note: 'production patch 2026-11-10a Needs Work/Review, scrap approval, parts groups, FAQ, N/A, Return to Stock search and the rest of the staged update' } };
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
  console.log(ok ? '\nLIVE and byte-identical to the verified file.' : '\nNOT matching yet. If the site looks wrong run: node rollback_prod_20261110a.js');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
