// Isaac 2026-11-21: no "-> TRT Stock" button on Final QC rows; All Users on the Team page is a closed drop-down; the Work Done Types card is gone from the Admin Panel (the types still feed the pickers).
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; const html = document.documentElement.outerHTML;
    o.noWorkTypesCard = !document.getElementById('workTypesList') && !document.getElementById('newWorkTypeInput');
    o.listHidden = document.getElementById('userList').style.display === 'none';
    toggleUserList(); o.listOpens = document.getElementById('userList').style.display !== 'none' && document.getElementById('userListHd').getAttribute('aria-expanded') === 'true';
    toggleUserList(); o.listCloses = document.getElementById('userList').style.display === 'none';
    o.finalQcBtnInTemplate = /onclick="sendFinalQcToTrtStock\(/.test(html);
    APP.data.workTypes = ['REFURB', 'REPAIR']; try { renderWorkTypesAndPartsAdmin(); o.adminRenders = true; } catch (e) { o.adminRenders = String(e.message); }
    return o;
  });
  ok(r.noWorkTypesCard, 'the Work Done Types card is gone from the Admin Panel');
  ok(r.adminRenders === true, 'the Admin Panel still renders without it: ' + r.adminRenders);
  ok(r.listHidden && r.listOpens && r.listCloses, 'All Users is closed by default and opens / closes on click');
  ok(!r.finalQcBtnInTemplate, 'no "→ TRT Stock" button in the Final QC row template');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
