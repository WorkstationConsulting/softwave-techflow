// Leithan 2026-12-09: cartridge entries on the Important List were greyed out and could not be marked handled, because "Mark Handled" waited for a tracking number
// and a cartridge entry only gets its tracking number AFTER it is handled (history table). Rules: a cartridge entry can be handled; every other entry still needs tracking or Pickup.
const path = require('path');
const env = require('../lib/env');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const page = await b.newPage(); const errs = []; page.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file:///' + path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html')).split(String.fromCharCode(92)).join('/'), { waitUntil: 'load' }); await page.waitForTimeout(1300);
  const r = await page.evaluate(() => {
    APP.data.service = []; const o = {};
    o.cart = importantCanHandle({ alert_id: 'c1', app_type: 'CARTRIDGES', priority_set: 'Regular', cart_count: '2 black' });
    o.cartLower = importantCanHandle({ alert_id: 'c2', app_type: 'Carts only', priority_set: 'Overnight' });
    o.noTracking = importantCanHandle({ alert_id: 'a1', app_sn: 'OP155S003467', app_type: '100 S APP', priority_set: 'Regular' });
    o.pickup = importantCanHandle({ alert_id: 'a2', app_sn: 'OP155S003467', app_type: '100 S APP', priority_set: 'Pickup' });
    o.withTracking = importantCanHandle({ alert_id: 'a3', app_sn: 'OP155S003467', app_type: '100 S APP', priority_set: 'Regular', cart_tracking: '1Z999AA10123456784' });
    o.none = importantCanHandle(null);
    return o;
  });
  ok(r.cart && r.cartLower, 'a cartridge entry can be marked handled (not greyed out)');
  ok(!r.noTracking, 'a normal entry with no tracking and no Pickup still cannot');
  ok(r.pickup && r.withTracking, 'Pickup, or a tracking number, still allows it');
  ok(!r.none, 'no entry, no handling');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
