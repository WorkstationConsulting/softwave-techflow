// UNDO the production deploy: point the live domain back at the deployment that was serving it before (deletes nothing).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const TOKEN = require(path.resolve(__dirname, '../../tools/lib/env')).vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA';
const PREVIOUS_DEPLOYMENT = 'dpl_D1qLf6xVuKvzQAJSH4wBWunGj1Zm';
const DOMAIN_HOST = 'techflow.workstationconsulting.com';
const EXPECT_LIVE_SHA = 'b92fe432f772b4ff40cb4be485ea1ee4babb2f5be2b0c80bc25acc4d33e41650';
const H = { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  const r = await fetch(`https://api.vercel.com/v2/deployments/${PREVIOUS_DEPLOYMENT}/aliases?teamId=${TEAM}`, { method: 'POST', headers: H, body: JSON.stringify({ alias: DOMAIN_HOST }) });
  const j = await r.json();
  console.log('alias request:', r.status, JSON.stringify(j).slice(0, 200));
  if (!r.ok) { console.log('ROLLBACK FAILED. Tell Claude right away.'); process.exit(1); }
  let same = false;
  for (let i = 0; i < 15 && !same; i++) { await new Promise(s => setTimeout(s, 3000)); const b = Buffer.from(await (await fetch('https://' + DOMAIN_HOST + '/?x=' + Date.now(), { cache: 'no-store' })).arrayBuffer()); same = sha(b) === EXPECT_LIVE_SHA; console.log('  check', i + 1, same ? 'the old site is back, byte for byte' : 'not yet (' + b.length + ' bytes)'); }
  console.log(same ? '\nROLLED BACK. The live site is exactly what it was before.' : '\nAlias moved, but the old bytes are not showing yet. Wait a minute and open the site; tell Claude if it persists.');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
