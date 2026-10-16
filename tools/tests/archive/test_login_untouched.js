// The login screen must look exactly as it did before the redesign, in every theme. Pixel compare, old build vs new build.
const fs = require('fs'), path = require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
const OLD = path.resolve(__dirname, 'design/index_before_redesign.html'), NEW = path.resolve(__dirname, '../../../apps/techflow/src/index.html');
let PNG; try { PNG = require('pngjs').PNG; } catch (e) {}
(async () => {
  const b = await chromium.launch({ executablePath: EXE });
  let bad = 0;
  for (const theme of ['light', 'gray', 'dark']) {
    const shots = [];
    for (const f of [OLD, NEW]) {
      const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
      await pg.addInitScript((t) => { try { localStorage.setItem('tf_theme', t); } catch (e) {} }, theme);
      await pg.goto('file:///' + f.split(path.sep).join('/'), { waitUntil: 'load' });
      await pg.waitForTimeout(2600);
      await pg.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await pg.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
      await pg.waitForTimeout(300);
      shots.push(await pg.screenshot());
      await pg.close();
    }
    let diff = -1;
    if (PNG) { const a = PNG.sync.read(shots[0]), c = PNG.sync.read(shots[1]); diff = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) diff++; }
    else diff = shots[0].equals(shots[1]) ? 0 : 1;
    fs.writeFileSync(path.join(__dirname, 'design', `login_new_${theme}.png`), shots[1]);
    console.log((diff === 0 ? 'PASS  ' : 'FAIL  ') + 'login screen identical in ' + theme + ' theme' + (diff ? '   differing pixels: ' + diff : ''));
    if (diff) bad++;
  }
  await b.close();
  console.log(bad ? '\n' + bad + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
