// Isaac, 2026-10-01: a unit grabbed from the TRT Stock pile can still carry a clinic's name,
// so the green button sends it to Final QC. Grabbing from the pile now makes it TRT Stock.
// Runs the REAL grab_from_stock code in a real browser with the database stubbed out.
const fs = require('fs');
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage();
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3500);

  const run = (clinic, rows) => pg.evaluate(async ({ clinic, rows }) => {
    const calls = { updates: [], audits: [], eqs: [] };
    // stub the database: record what the real code asks for, write nothing
    const chain = (tbl) => {
      const o = {
        update(p) { calls.updates.push({ tbl, p }); return o; },
        insert(p) { calls.audits.push({ tbl, p }); return { then: (f) => { f && f(); return o; } }; },
        eq(k, v) { calls.eqs.push([k, v]); return o; },
        is() { return o; },
        select() { return Promise.resolve({ data: [{ request_id: 'SW-T', app_sn: 'OP155TEST', status: 'in_progress' }], error: null }); },
        then(f) { return Promise.resolve({ data: null, error: null }).then(f); },
      };
      return o;
    };
    sb.from = (tbl) => chain(tbl);
    window.refreshServiceData = async () => {};
    APP.session = { user_id: 'u1', role: 'admin', name: 'Isaac' };
    APP.data.users = [{ user_id: 'u1', name: 'Isaac' }];
    APP.data.service = rows.concat([{ request_id: 'SW-T', clinic: clinic, status: 'TRT Stock' }]);
    await api('grab_from_stock', { request_id: 'SW-T', technician: 'Isaac' });
    return calls;
  }, { clinic, rows });

  console.log('[1] a unit parked under a clinic\'s name');
  let c = await run('Revive 03', []);
  const u = c.updates.find(x => x.tbl === 'service_requests');
  ok('the grab renames it TRT Stock', u && u.p.clinic_name === 'TRT Stock', JSON.stringify(u && u.p.clinic_name));
  ok('...and points it at the TRT Stock customer (swid 0), as every other path into the pile does', u && u.p.swid === 0);
  ok('...while still doing everything it did before (claim it, mark in progress, remember it came from stock)',
    u && u.p.status === 'in_progress' && u.p.pre_grab_status === 'stocked' && !!u.p.technician && !!u.p.grabbed_at);
  ok('the claim is still guarded: it only succeeds while the unit is still in the pile', c.eqs.some(e => e[0] === 'status' && e[1] === 'stocked'));
  const a = c.audits.find(x => x.p.action === 'Claimed from TRT Stock');
  ok('the old clinic name is kept in the audit log, so nothing is lost', a && a.p.detail === 'Name was "Revive 03", set to TRT Stock', a && a.p.detail);

  console.log('\n[2] names that are stored escaped in the app');
  c = await run('Everybody&#39;s Chiropractic &amp; Wellness', []);
  const a2 = c.audits.find(x => x.p.action === 'Claimed from TRT Stock');
  ok('an apostrophe and an ampersand are written to the log as typed, not as HTML codes', a2 && a2.p.detail === 'Name was "Everybody\'s Chiropractic & Wellness", set to TRT Stock', a2 && a2.p.detail);

  console.log('\n[3] a unit that is already TRT Stock');
  for (const nm of ['TRT Stock', 'TRT STOCK', ' trt  stock ']) {
    c = await run(nm, []);
    const ax = c.audits.find(x => x.p.action === 'Claimed from TRT Stock');
    ok('"' + nm + '": no rename is logged (nothing was renamed)', ax && ax.p.detail === null);
  }

  console.log('\n[3b] a variant the app does not recognise as TRT Stock is tidied to the real name');
  c = await run('trt-stock', []);
  const uh = c.updates.find(x => x.tbl === 'service_requests'), ah = c.audits.find(x => x.p.action === 'Claimed from TRT Stock');
  ok('"trt-stock" is renamed TRT Stock and the change is logged', uh && uh.p.clinic_name === 'TRT Stock' && ah && ah.p.detail === 'Name was "trt-stock", set to TRT Stock');

  console.log('\n[4] nothing else moved');
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  const src = fs.readFileSync(file, 'utf8');
  if (process.argv[3] === 'patched') {
    console.log('        (source-text checks skipped for the minified production file)');
    await browser.close();
    console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
    process.exit(bad === 0 ? 0 : 1);
  }
  ok('grab_order (the Ready Queue claim) is untouched: it does not rename anything',
    !/case 'grab_order'[\s\S]{0,900}clinic_name:'TRT Stock'/.test(src));
  ok('the stock-records bookkeeping on claim is still there', /case 'grab_from_stock'[\s\S]{0,3500}stock_records'\)\.update\(\{exited_at/.test(src));

  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
