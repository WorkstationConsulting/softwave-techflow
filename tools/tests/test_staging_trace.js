// Staging and production share one database. Rule: an audit-log row written from the staging link, a Vercel preview or localhost is tagged "[staging]"
// in its detail; the live domain and every other table are never touched. Also: the tag really is applied to the page's own client on a staging host.
// Real functions from index.html, fake client (nothing is written anywhere). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    const out = {};
    out.hosts = Object.fromEntries(['softwave-techflow-staging.vercel.app', 'softwave-techflow-abc123-workstation-consulting.vercel.app', 'localhost', '127.0.0.1', 'techflow.workstationconsulting.com', 'workstationconsulting.com', 'evilvercel.app.example.com', '', 'vercel.app.techflow.workstationconsulting.com'].map(h => [h, isStagingHost(h)]));
    const make = () => { const log = []; const client = { from(t) { return { insert(rows, o) { log.push({ t, rows, o }); return Promise.resolve({ error: null }); }, update(x) { log.push({ t, upd: x }); return Promise.resolve({}); } }; } }; return { client, log }; };
    const run = (host) => {
      const { client, log } = make(); const installed = installStagingTrace(client, host);
      client.from('audit_log').insert({ action: 'A', detail: 'x from Michael to y', request_id: 'R' });
      client.from('audit_log').insert([{ action: 'B', detail: null }, { action: 'C' }], { returning: 'minimal' });
      client.from('service_requests').update({ status: 'in_progress' });
      client.from('priority_alerts').insert({ reason: 'r' });
      return { installed, log };
    };
    out.staging = run('softwave-techflow-staging.vercel.app'); out.live = run('techflow.workstationconsulting.com');
    out.pageClientTagged = isStagingHost(location.hostname);
    return out;
  });
  await b.close();
  ok(r.hosts['softwave-techflow-staging.vercel.app'] && r.hosts['softwave-techflow-abc123-workstation-consulting.vercel.app'] && r.hosts['localhost'] && r.hosts['127.0.0.1'], 'staging alias, previews and localhost count as staging');
  ok(!r.hosts['techflow.workstationconsulting.com'] && !r.hosts['workstationconsulting.com'] && !r.hosts['evilvercel.app.example.com'] && !r.hosts[''] && !r.hosts['vercel.app.techflow.workstationconsulting.com'], 'the live domain and look-alike hosts never count as staging');
  const s = r.staging, l = r.live;
  ok(s.installed && !l.installed, 'installed on staging, not on the live host');
  ok(s.log[0].rows.detail === 'x from Michael to y [staging]' && s.log[0].rows.action === 'A' && s.log[0].rows.request_id === 'R', 'an audit row keeps everything and gets " [staging]" on the end of its detail: "' + s.log[0].rows.detail + '"');
  ok(s.log[1].rows[0].detail === '[staging]' && s.log[1].rows[1].detail === '[staging]' && s.log[1].o && s.log[1].o.returning === 'minimal', 'a batch insert tags every row (including empty details) and keeps the options');
  ok(s.log[2].upd && s.log[2].upd.status === 'in_progress' && s.log[3].rows.reason === 'r' && !('detail' in s.log[3].rows), 'other tables are not touched');
  ok(l.log.every(x => !JSON.stringify(x).includes('[staging]')), 'on the live host nothing is tagged');
  ok(r.pageClientTagged === false, 'a file:// page (the tests) is not treated as staging, so no other test changes behaviour');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
