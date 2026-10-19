// Points the STAGING alias at a given preview deployment host. Refuses a production deployment, and never touches the production domain.
//   node point_staging_alias.js <deployment-host>        e.g. softwave-techflow-abc123-workstation-consulting.vercel.app
const crypto = require('crypto');
const TOKEN = require('../lib/env').vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA';
const host = process.argv[2];
const ALIAS = 'softwave-techflow-staging.vercel.app';
const H = { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);
(async () => {
  if (!host) throw new Error('give the deployment host as the first argument');
  const before = await (await fetch('https://techflow.workstationconsulting.com/?x=' + Date.now())).text();
  const d = await (await fetch(`https://api.vercel.com/v13/deployments/${host}?teamId=${TEAM}`, { headers: H })).json();
  if (!d.id) throw new Error('lookup failed: ' + JSON.stringify(d).slice(0, 200));
  if (d.target === 'production') throw new Error('refusing: that is a production deployment');
  const r = await (await fetch(`https://api.vercel.com/v2/deployments/${d.id}/aliases?teamId=${TEAM}`, { method: 'POST', headers: H, body: JSON.stringify({ alias: ALIAS }) })).json();
  console.log('deployment', d.id, d.target || 'preview', '->', JSON.stringify(r).slice(0, 160));
  const after = await (await fetch('https://techflow.workstationconsulting.com/?x=' + Date.now())).text();
  console.log('production before', sha(before), '| after', sha(after), '|', before === after ? 'UNTOUCHED' : 'CHANGED (investigate at once)');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
