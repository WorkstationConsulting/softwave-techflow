// READ-ONLY: which deployment serves the production domain, and which files it carries.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const TOKEN = require('../lib/env').vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA';
const H = { Authorization: 'Bearer ' + TOKEN };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
(async () => {
  const d = await (await fetch(`https://api.vercel.com/v13/deployments/techflow.workstationconsulting.com?teamId=${TEAM}`, { headers: H })).json();
  console.log('production domain is served by deployment:', d.id, '| url', d.url, '| target', d.target, '| state', d.readyState, '| created', d.createdAt ? new Date(d.createdAt).toISOString() : '?');
  console.log('project', d.projectId || (d.project && d.project.id));
  const tree = await (await fetch(`https://api.vercel.com/v6/deployments/${d.id}/files?teamId=${TEAM}`, { headers: H })).json();
  const flat = []; (function walk(n, p) { (n || []).forEach(x => { if (x.type === 'directory') walk(x.children, p + x.name + '/'); else flat.push({ path: p + x.name, uid: x.uid }); }); })(Array.isArray(tree) ? tree : [], '');
  console.log('files in that deployment:', flat.length); flat.slice(0, 20).forEach(f => console.log('  ', f.path, f.uid));
  fs.writeFileSync(path.resolve(__dirname, 'prod_facts.json'), JSON.stringify({ id: d.id, url: d.url, files: flat }, null, 1));
  // the static assets: do the repo's copies equal what the live domain serves?
  const SRC = path.resolve(__dirname, '../../apps/techflow/src');
  for (const f of ['favicon.ico', 'logo.png', 'recharge_template.pdf']) {
    const r = await fetch('https://techflow.workstationconsulting.com/' + f + '?x=' + Date.now()); const b = Buffer.from(await r.arrayBuffer());
    const mine = fs.existsSync(path.join(SRC, f)) ? fs.readFileSync(path.join(SRC, f)) : null;
    console.log(f, '| live', r.status, b.length, 'bytes', sha(b), '| repo', mine ? mine.length + ' bytes ' + sha(mine) : 'missing', '| same:', mine ? sha(b) === sha(mine) : false);
  }
  const vj = fs.existsSync(path.join(SRC, 'vercel.json')) ? fs.readFileSync(path.join(SRC, 'vercel.json'), 'utf8') : null;
  console.log('vercel.json in repo:', vj ? vj.replace(/\s+/g, ' ').slice(0, 200) : 'missing');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
