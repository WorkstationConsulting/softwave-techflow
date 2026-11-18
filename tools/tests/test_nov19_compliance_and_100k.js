// Isaac 2026-11-18 (second reply): compliance items show on every job; the 100% shortcut buttons follow # / %.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = require('fs').readFileSync(file, 'utf8');
  ok(/id="jcompliance-wrap-\$\{r\.request_id\}" style="display:block;margin-bottom:14px">/.test(src), 'the Compliance Items block is always displayed on a job card (not only Refurb)');
  ok(!/complianceWrap\.style\.display = needsElPosNow/.test(src), 'changing Work Performed or Outcome no longer hides the compliance items');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {};
    const id = 'SW-T1';
    document.body.insertAdjacentHTML('beforeend', '<div id="tt">' + shockUnitToggleHtml('js-' + id + ',jso-' + id) + '<input id="js-' + id + '"><input id="jso-' + id + '" value="100%"><input id="jref1116-' + id + '">'
      + '<button class="ref-full-btn" data-rid="' + id + '" onclick="document.getElementById(\'jref1116-' + id + '\').value=refFullValue(\'' + id + '\')">100%</button>'
      + '<button id="b110" data-rid="' + id + '">100%</button></div>');
    const [bn, bp] = document.querySelectorAll('#tt .ut-btn'); const btns = () => [...document.querySelectorAll('#tt button[data-rid]')].map(b => b.textContent);
    initShockUnit('js-' + id + ',jso-' + id, '100 APP'); o.init = btns();
    setShockUnit(bn, '#', 'js-' + id + ',jso-' + id); o.hash = btns();
    document.querySelector('#tt .ref-full-btn').click(); o.hashFill = document.getElementById('jref1116-' + id).value;
    setShockUnit(bp, '%', 'js-' + id + ',jso-' + id); o.pct = btns();
    document.querySelector('#tt .ref-full-btn').click(); o.pctFill = document.getElementById('jref1116-' + id).value;
    return o;
  });
  ok(r.init.every(t => t === '100%'), 'in % mode both buttons read 100%');
  ok(r.hash.every(t => t === '100k'), 'switching to # makes both buttons read 100k: ' + r.hash);
  ok(r.hashFill === '100,000', 'clicking the button in # mode fills 100,000: ' + r.hashFill);
  ok(r.pct.every(t => t === '100%') && r.pctFill === '100%', 'back in % mode they read 100% and fill 100%');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
