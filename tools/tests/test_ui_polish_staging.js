// UI polish (staging-only branch): checks in the real page that the new styling reaches the movement history rows and the Return to Stock rows, and that nothing throws.
// It says nothing about how it looks to a person: look at the screenshot too.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1100, height: 700 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(async () => {
    const out = {};
    window.techIdToName = () => 'Michael';
    const rows = [1, 2, 3].map(i => ({ created_at: '2026-10-28T20:3' + i + ':00Z', actor: 'x', action: 'Work saved', detail: 'REPAIR-REFURB', request_id: 'SW-100' + i }));
    sb.from = () => { const c = { select() { return c; }, or() { return c; }, order() { return c; }, limit() { return Promise.resolve({ data: rows, error: null }); } }; return c; };
    document.getElementById('loginScreen').style.display = 'none';
    document.body.insertAdjacentHTML('afterbegin', '<div id="smhtest" style="position:relative;z-index:99999;background:#fff"></div>');
    await loadMovementHistory('smhtest', 'OP155S1', ['SW-1001']);
    const row = document.querySelector('#smhtest > div > div'); const cs = getComputedStyle(row);
    out.rule = { w: cs.borderLeftWidth, pad: cs.paddingLeft, col: cs.borderLeftColor, n: document.querySelectorAll('#smhtest > div > div').length };
    document.body.insertAdjacentHTML('beforeend', '<div id="sub-rtsbill" class="subview"><table><tbody><tr id="rr"><td>x</td></tr></tbody></table></div>');
    out.td = getComputedStyle(document.querySelector('#sub-rtsbill td')).verticalAlign;
    return out;
  });
  const box = await pg.locator('#smhtest > div > div').first().boundingBox(); await pg.mouse.move(box.x + 20, box.y + 8); await pg.waitForTimeout(400);
  const hov = await pg.evaluate(() => { const row = document.querySelector('#smhtest > div > div'); return row ? getComputedStyle(row).borderLeftColor : ''; });
  await pg.screenshot({ path: process.env.SHOT || require('os').tmpdir() + '/ui_polish_check.png', clip: { x: 0, y: 0, width: 1100, height: 300 } }).catch(() => {});
  await b.close();
  ok(r.rule.n === 3 && r.rule.w === '2px' && r.rule.pad === '12px', 'movement history rows get the left rule and padding (' + JSON.stringify(r.rule) + ')');
  ok(r.td === 'middle', 'Return to Stock cells are vertically centred');
  ok(hov !== r.rule.col, 'hovering a movement row changes its left rule to the accent colour (' + r.rule.col + ' -> ' + hov + ')');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
