// The frozen Clinic column in Client History must have a solid background on every row (zebra and hover too). Real CSS, fake rows.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  for (const theme of ['light', 'dark']) {
    const r = await pg.evaluate(async (theme) => {
      document.documentElement.setAttribute('data-theme', theme);
      const mk = (id, sn) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ STICKY CLINIC', swid: 1, status: 'shipped', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-05T15:00:00Z', voided: false, priority: 'regular' }, {});
      const rows = [mk('S1', 'OP155S990501'), mk('S2', 'OP155S990502'), mk('S3', 'OP155S990503')]; APP.data.service = rows; APP.data.applicators = [];
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1300px;z-index:99999;background:#fff'; host.innerHTML = historyTimelineHtml(rows, 'zz'); document.body.appendChild(host);
      const alpha = (c) => { const m = /\/\s*([0-9.]+)\s*\)$/.exec(c); if (m) return Number(m[1]); const r = /^rgba\(([^)]+)\)$/.exec(c); if (r) return Number(r[1].split(',')[3]); return 1; };
      const tds = [...host.querySelectorAll('tbody tr')].map(tr => tr.querySelector('td:first-child'));
      const out = tds.map(td => { const cs = getComputedStyle(td); return { bg: cs.backgroundColor, a: alpha(cs.backgroundColor), img: cs.backgroundImage.slice(0, 40) }; });
      const hov = tds[1].parentElement; hov.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      host.remove(); return out;
    }, theme);
    ok(r.every(x => x.a === 1), theme + ': the frozen Clinic cell is fully solid on every row (' + r.map(x => x.bg).join(' | ') + ')');
  }
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
