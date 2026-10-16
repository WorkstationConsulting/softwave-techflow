// Real Chromium: (1) the login screen of the PATCHED file is pixel-identical to what is LIVE today, in all three themes;
// (2) loading the patched file shows no console error that the live file does not already show.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const PNG = require('pngjs').PNG;
const LIVE = path.resolve(__dirname, 'live_now.html'), PAT = path.resolve(__dirname, 'patched.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
const url = (f) => 'file:///' + f.split(path.sep).join('/');
(async () => {
  const b = await chromium.launch({ executablePath: EXE });
  for (const theme of ['light', 'gray', 'dark']) {
    const shots = [];
    for (const f of [LIVE, PAT]) {
      const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
      await pg.addInitScript((t) => { try { localStorage.setItem('tf_theme', t); } catch (e) {} }, theme);
      await pg.goto(url(f), { waitUntil: 'load' }); await pg.waitForTimeout(2800);
      await pg.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await pg.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
      await pg.waitForTimeout(300);
      shots.push(await pg.screenshot()); await pg.close();
    }
    const a = PNG.sync.read(shots[0]), c = PNG.sync.read(shots[1]); let diff = 0;
    if (a.width !== c.width || a.height !== c.height) diff = -1; else for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) diff++;
    fs.writeFileSync(path.join(__dirname, 'login_live_' + theme + '.png'), shots[0]); fs.writeFileSync(path.join(__dirname, 'login_patched_' + theme + '.png'), shots[1]);
    ok(diff === 0, 'login screen: patched file is pixel-identical to what is live today (' + theme + ' theme)' + (diff ? '   differing pixels: ' + diff : ''));
  }
  const errsOf = async (f) => {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = [];
    pg.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)));
    pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
    await pg.goto(url(f), { waitUntil: 'load' }); await pg.waitForTimeout(3500); await pg.close();
    return [...new Set(errs)];
  };
  const le = await errsOf(LIVE), pe = await errsOf(PAT);
  const fresh = pe.filter(e => !le.includes(e));
  ok(fresh.length === 0, 'loading the patched file shows no console error that the live file does not show (live: ' + le.length + ' known, patched: ' + pe.length + ')' + (fresh.length ? '\n   NEW: ' + fresh.join('\n   NEW: ') : ''));
  await b.close(); console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL BROWSER CHECKS PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
