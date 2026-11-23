// Terence 2026-11-23: the side-tab Important List and the My Work Important List must show the same rows. One search box drives both.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [];
    const mk = (id, sn, clinic) => ({ alert_id: id, timestamp: '2026-11-23T15:00:00Z', created_by: 'X', clinic, app_sn: sn, app_type: '100 APP', priority_set: 'Next Day Air', reason: 'HERE', resolved: false, shipping_address: '', picked_up_by_id: null, picked_up_by: '', scheduled_date: '' });
    APP.data.priorityAlerts = [mk('a1', 'OP155S000001', 'Alpha Clinic'), mk('a2', 'OP155S000002', 'Beta Clinic'), mk('a3', 'OP155S000003', 'Gamma Clinic')];
    const rows = id => document.getElementById(id) ? document.getElementById(id).querySelectorAll('tr').length : -1;
    const o = {}; renderImportantSpreadsheetTable(); o.side = rows('impSpreadBody'); o.mw = rows('mwImpSpreadBody');
    const side = document.getElementById('impSpreadSearch'); side.value = 'beta'; impSearchInput(side);
    o.sideF = rows('impSpreadBody'); o.mwF = rows('mwImpSpreadBody'); o.mwBox = document.getElementById('mwImpSpreadSearch').value;
    const mw = document.getElementById('mwImpSpreadSearch'); mw.value = ''; impSearchInput(mw);
    side.value = 'vitale'; impSearchInput(side); o.hint = document.getElementById('impSpreadBody').innerText + '|' + document.getElementById('impSpreadCount').innerText;
    impClearSearch(); o.afterClear = rows('impSpreadBody') + '/' + rows('mwImpSpreadBody');
    side.value = 'vitale'; impSearchInput(side); impClearSearch(); o.clearedBoth = side.value + '|' + document.getElementById('mwImpSpreadSearch').value;
    o.sideAll = rows('impSpreadBody'); o.mwAll = rows('mwImpSpreadBody'); o.sideBox = side.value; return o;
  });
  ok(r.side === 3 && r.mw === 3, 'both lists show all 3 entries: ' + JSON.stringify([r.side, r.mw]));
  ok(r.sideF === 1 && r.mwF === 1 && r.mwBox === 'beta', 'one search filters both lists: ' + JSON.stringify(r));
  ok(r.sideAll === 3 && r.mwAll === 3 && r.sideBox === '', 'clearing it in one clears both: ' + JSON.stringify(r));
  ok(/vitale/i.test(r.hint) && /3 open in total/.test(r.hint) && /search on/.test(r.hint), 'a leftover search says so and offers to clear it: ' + r.hint);
  ok(r.afterClear === '3/3' && r.clearedBoth === '|', 'clearing brings every entry back in both lists: ' + r.afterClear + ' ' + r.clearedBoth);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
