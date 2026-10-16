// Isaac 2026-10-04: Scan to Ship for billing / Final QC people (same as the shipping person), and a faster confirm scan.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage();
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3000);

  console.log('[1] who sees Scan to Ship');
  const nav = (u) => pg.evaluate((u) => {
    APP.data.users = [u]; APP.session = Object.assign({}, APP.session, { user_id: u.user_id, name: u.name, role: u.role });
    buildNav(); return document.getElementById('sidebarNav').innerText;
  }, u);
  const U = (name, role, extra) => Object.assign({ user_id: 'u-' + name, name, role, active: true, can_final_qc: false, can_stage_ship: false, can_room_qc: false, view_only: false }, extra || {});
  const ghamal = await nav(U('Ghamal', 'billing', { can_stage_ship: true }));
  ok('the shipping person (Ghamal) still has it', /Scan to Ship/.test(ghamal));
  ok('...and still has no Recharge Sheet, as before', !/Recharge Sheet/.test(ghamal));
  const leithan = await nav(U('Leithan', 'billing', { can_final_qc: true }));
  ok('a billing / Final QC person (Leithan) now has Scan to Ship', /Scan to Ship/.test(leithan));
  ok('...and keeps his Recharge Sheet', /Recharge Sheet/.test(leithan));
  ok('...and it is listed once', (leithan.match(/Scan to Ship/g) || []).length === 1);
  ok('a billing user with no special flag has it too (billing role)', /Scan to Ship/.test(await nav(U('Alex', 'billing'))));
  ok('an admin has it (admins can pass Final QC)', /Scan to Ship/.test(await nav(U('Isaac', 'admin'))));
  ok('a technician granted Final QC has it', /Scan to Ship/.test(await nav(U('Tech1', 'tech', { can_final_qc: true }))));
  ok('an ordinary technician does NOT', !/Scan to Ship/.test(await nav(U('Tech2', 'tech'))));
  ok('customer support does NOT', !/Scan to Ship/.test(await nav(U('Kevin', 'cs'))));

  console.log('\n[2] the screen works for them');
  await pg.evaluate(() => { APP.data.users = [{ user_id: 'u-Leithan', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }]; APP.session = Object.assign({}, APP.session, { user_id: 'u-Leithan', name: 'Leithan', role: 'billing' }); });
  ok('Scan to Ship opens for him', await pg.evaluate(() => { goTo('scanship'); return document.getElementById('view-scanship').classList.contains('on') && !!document.getElementById('scanShipInput'); }));

  console.log('\n[3] confirm scan speed');
  await pg.evaluate(() => {
    APP.session = Object.assign({}, APP.session, { user_id: 'u-Leithan', name: 'Leithan', role: 'billing' });
    window.__reloads = 0;
    window.refreshServiceData = () => { window.__reloads++; return new Promise(r => setTimeout(r, 3000)); }; // a slow full reload
    window.withRetry = async (fn) => fn();
    const stamp = '2026-10-04T15:00:00Z';
    sb.from = () => { const q = { update: () => q, in: () => q, is: () => q, select: () => Promise.resolve({ data: [{ request_id: 'SW-1', confirmed_shipped_at: stamp }], error: null }), insert: () => ({ then: () => {} }) }; return q; };
    APP.data.service = [{ request_id: 'SW-1', app_sn: 'OP155000111', clinic: 'Acme', tracking: '1ZABCDEFGHIJKLMNOP', status: 'Shipped', confirmed_shipped_at: '' }];
  });
  const t0 = Date.now();
  const res = await pg.evaluate(() => demoApi('scan_ship', { tracking: '1ZABCDEFGHIJKLMNOP' }));
  const took = Date.now() - t0;
  ok('the scan answers without waiting for the 3-second full reload', res && res.ok === true && took < 1500, took + ' ms');
  ok('the reload still happens, in the background', await pg.evaluate(() => window.__reloads === 1));
  const row = await pg.evaluate(() => APP.data.service[0]);
  ok('the unit shows as confirmed immediately, by whoever scanned it', row.confirmed_shipped_at === '2026-10-04T15:00:00Z' && row.confirmed_shipped_by === 'Leithan');
  const again = await pg.evaluate(() => demoApi('scan_ship', { tracking: '1ZABCDEFGHIJKLMNOP' }));
  ok('scanning the same label again says it is already verified (not an error)', again && again.ok === false && again.alreadyConfirmed === true);
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
