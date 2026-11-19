// Isaac 2026-11-19: the Important List handled history has one drop-down per day handled. Newest day open, others closed, a search opens every day with a match, the choice is kept.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u-a', name: 'Admin', role: 'admin', view_only: false }; APP.data.service = [];
    const h = (id, sn, clinic, at) => ({ alert_id: id, timestamp: '2026-11-10T15:00:00Z', created_by: 'x', clinic, app_sn: sn, app_type: '100 APP', resolved_by: 'Leithan', resolved_at: at });
    APP.data.priorityAlertsHistory = [h('a', 'OP155000001', 'Clinic A', '2026-11-18T15:00:00Z'), h('b', 'OP155000002', 'Clinic B', '2026-11-18T16:00:00Z'), h('c', 'OP155000003', 'Clinic C', '2026-11-17T15:00:00Z'), h('d', 'OP155000004', 'Clinic D', '2026-11-16T15:00:00Z')];
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="impSpreadHistoryBody"></tbody></table><input id="impSpreadHistorySearch"><span id="impSpreadHistoryCount"></span>');
    const T = { body: 'impSpreadHistoryBody', search: 'impSpreadHistorySearch', count: 'impSpreadHistoryCount' };
    const draw = () => renderImportantSpreadsheetHistoryBody(T);
    const heads = () => [...document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayhead')];
    const visible = () => [...document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayrow')].filter(x => !x.hidden).map(x => x.getAttribute('data-day'));
    draw(); o.heads = heads().map(x => x.innerText.replace(/\s+/g, ' ').trim()); o.open1 = visible(); o.count = document.getElementById('impSpreadHistoryCount').textContent;
    heads()[1].click(); o.open2 = visible(); o.aria = heads().map(x => x.getAttribute('aria-expanded'));
    draw(); o.keptAfterRedraw = visible();
    heads()[0].click(); o.afterClose = visible();
    document.getElementById('impSpreadHistorySearch').value = 'clinic d'; draw(); o.search = visible(); o.searchHeads = heads().length;
    document.getElementById('impSpreadHistorySearch').value = ''; APP.data.priorityAlertsHistory = []; draw(); o.empty = document.getElementById('impSpreadHistoryBody').innerText.trim();
    return o;
  });
  ok(r.heads.length === 3 && /Wednesday, November 18, 2026/.test(r.heads[0]) && /2 handled/.test(r.heads[0]) && /Tuesday, November 17, 2026/.test(r.heads[1]), 'one header per day, newest first, with the number handled: ' + r.heads.join(' | '));
  ok(r.open1.length === 2 && r.open1.every(d => d === '2026-11-18'), 'the newest day is open and the others closed: ' + r.open1.join(','));
  ok(r.open2.length === 3 && r.aria[1] === 'true', 'clicking a day opens it');
  ok(r.keptAfterRedraw.length === 3, 'the choice is kept when the list redraws');
  ok(r.afterClose.length === 1 && r.afterClose[0] === '2026-11-17', 'clicking an open day closes it');
  ok(r.search.length === 1 && r.search[0] === '2026-11-16' && r.searchHeads === 1, 'a search opens the day that has the match: ' + r.search.join(','));
  ok(/Nothing handled yet/.test(r.empty), 'empty state still reads Nothing handled yet');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
