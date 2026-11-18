// Isaac 2026-11-18 minor changes: shock 100% follows the unit, PASSED QC tag until scanned, Waiting list buttons, outgoing-unit field gone, admin edit of an Important entry.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {};
    document.body.insertAdjacentHTML('beforeend', '<div id="tt">' + shockUnitToggleHtml('sa,so') + '<input id="sa" value="340"><input id="so" value="100%"></div>');
    const [bn, bp] = document.querySelectorAll('#tt .ut-btn');
    setShockUnit(bn, '#', 'sa,so'); o.toHash = document.getElementById('so').value; o.typedKept = document.getElementById('sa').value;
    setShockUnit(bp, '%', 'sa,so'); o.back = document.getElementById('so').value;
    document.getElementById('so').value = '85'; setShockUnit(bn, '#', 'sa,so'); o.typedOut = document.getElementById('so').value;
    o.badgeNew = statusBadge('Shipped', { status: 'Shipped', priority: 'Regular', confirmed_shipped_at: '' });
    o.badgeDone = statusBadge('Shipped', { status: 'Shipped', priority: 'Regular', confirmed_shipped_at: '2026-11-17T20:00:00Z' });
    APP.session = { user_id: 'u', name: 'A', role: 'tech', view_only: false }; o.techBtns = waitDeleteButton('x');
    APP.session = { user_id: 'u', name: 'A', role: 'admin', view_only: false }; o.adminBtns = waitDeleteButton('x');
    APP.session = { user_id: 'u', name: 'A', role: 'cs', view_only: false }; o.csBtns = waitDeleteButton('x');
    return o;
  });
  ok(r.toHash === '100,000' && r.typedKept === '340', 'switching % to # turns the automatic 100% into 100,000 and leaves a typed number alone');
  ok(r.back === '100%', 'switching back to % restores 100%');
  ok(r.typedOut === '85', 'a number the person typed is never rewritten: ' + r.typedOut);
  ok(/PASSED QC/.test(r.badgeNew) && /title=/.test(r.badgeNew), 'a unit that passed Final QC but is not scanned reads PASSED QC with hover text');
  ok(/SHIPPED/.test(r.badgeDone) && !/PASSED/.test(r.badgeDone), 'once scanned it reads SHIPPED');
  ok(!/Delete/.test(r.techBtns), 'a technician no longer sees Delete on the Waiting list');
  ok(/Delete/.test(r.adminBtns), 'an admin still sees Delete');
  ok(/Move to Important/.test(r.csBtns) && /board-move/.test(r.csBtns), 'customer service sees Move to Important on the Waiting list');
  const src = require('fs').readFileSync(file, 'utf8');
  ok(!/Outgoing unit goes to/.test(src) && !/id="joutsel-/.test(src), 'the Outgoing unit goes to field is gone from the job card');
  ok(!/Ready Queue \(urgent\)/.test(src), 'the Ready Queue (urgent) button is gone from the Waiting lists');
  ok(/Passed Final QC<\/div>/.test(src) && /Scanned out on Scan to Ship/.test(src), 'the Live Room cards read Passed Final QC and Confirmed Shipped (scanned)');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
