// Deploy the current source to STAGING (preview target) via the Vercel API --
// the same path every successful deploy on this account has used. Production
// is a separate target and is not touched by this.
const fs = require('fs');
const path = require('path');

const TOKEN = require('../lib/env').vercelToken;
const TEAM = 'team_LqzcFNo18i6Yx56ytg42feYA';
const PROJECT = 'prj_xPYu3hlemwuumQ2TBn1aXO5Z5r9V'; // softwave-techflow
const SRC = path.join(__dirname, '..', '..', 'apps', 'techflow', 'src');

const FILES = ['index.html', 'vercel.json', 'favicon.ico', 'logo.png', 'recharge_template.pdf'];

(async () => {
  // The project's Root Directory is apps/techflow/src, so uploaded paths must
  // carry that prefix -- Vercel resolves the root inside what it is given.
  const ROOT = 'apps/techflow/src/';
  const files = FILES.map(f => {
    const buf = fs.readFileSync(path.join(SRC, f));
    return { file: ROOT + f, data: buf.toString('base64'), encoding: 'base64' };
  });
  console.log('shipping ' + files.length + ' files, index.html = '
    + fs.statSync(path.join(SRC, 'index.html')).size + ' bytes');

  const body = {
    name: 'softwave-techflow',
    project: PROJECT,
    // No "target" key at all = a PREVIEW deployment. Setting it to
    // 'production' is what would touch the live site; deliberately absent.
    files,
    projectSettings: {
      framework: null, buildCommand: null, installCommand: null,
      outputDirectory: null, devCommand: null,
    },
    meta: { note: 'staging: everything built from the 2026-10-16 and 2026-10-19 calls' },
  };

  const r = await fetch(`https://api.vercel.com/v13/deployments?teamId=${TEAM}&forceNew=1&skipAutoDetectionConfirmation=1`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) { console.log('FAILED ' + r.status + ': ' + JSON.stringify(j).slice(0, 600)); process.exit(1); }

  console.log('created   : https://' + j.url);
  console.log('target    : ' + (j.target || 'preview'));
  console.log('state     : ' + (j.readyState || j.status));

  // Wait for it to finish.
  const id = j.id;
  for (let i = 0; i < 60; i++) {
    await new Promise(s => setTimeout(s, 3000));
    const d = await (await fetch(`https://api.vercel.com/v13/deployments/${id}?teamId=${TEAM}`, {
      headers: { Authorization: 'Bearer ' + TOKEN },
    })).json();
    const st = d.readyState || d.status;
    process.stdout.write('  ' + st + '\n');
    if (st === 'READY') { console.log('\nSTAGING URL: https://' + d.url); return; }
    if (st === 'ERROR' || st === 'CANCELED' || st === 'BLOCKED') {
      console.log('\nstopped in state ' + st + ': ' + (d.errorMessage || '(no message)'));
      return;
    }
  }
  console.log('\nstill building after 3 minutes');
})();
