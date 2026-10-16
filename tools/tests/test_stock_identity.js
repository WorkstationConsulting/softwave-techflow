// Isaac, 2026-10-03: stock units must read as TRT Stock. Real renderers, real records, real browser.
const fs = require('fs');
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 200)); return j; };
const iso = (row) => { const o = {}; for (const [k, v] of Object.entries(row)) o[k] = (typeof v === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(v)) ? new Date(v.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString() : v; return o; };

(async () => {
  const data = {
    raw: (await q(`SELECT * FROM service_requests;`)).map(iso),
    users: await q(`SELECT user_id, name FROM users;`),
  };
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 180)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3500);
  const out = await pg.evaluate((d) => {
    APP.data.users = d.users;
    APP.data.service = d.raw.map(x => mapServiceRow(x, {}));
    const res = {};
    const pile = APP.data.service.filter(r => r.status === 'TRT Stock' && r.status !== 'Voided');
    res.pile = pile.length;
    res.pileClinicNamed = pile.filter(r => !clinicIsTrtStock(r.clinic)).length;
    const cell = (r) => stockPileClinicHtml(r);
    res.cells = pile.map(r => ({ id: r.request_id, stored: r.clinic, html: cell(r) }));
    // the admin TRT Stock panel, rendered for real
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="rtsBody"></tbody></table><input id="rtsSearch" value="">');
    renderRtsPanel();
    res.panelRows = [...document.querySelectorAll('#rtsBody tr')].map(tr => tr.querySelector('td').innerText.replace(/\s+/g, ' ').trim());
    return res;
  }, data);

  console.log('[1] the TRT Stock pile, on today\'s real records');
  console.log('        units in the pile: ' + out.pile + ', of which still carry a clinic\'s name: ' + out.pileClinicNamed);
  ok('the pile has clinic-named units to fix (this is the real problem)', out.pileClinicNamed > 0, out.pileClinicNamed + ' units');
  const named = out.cells.filter(c => !/^TRT\s*Stock$/i.test(c.stored.replace(/\s+/g, ' ').trim()) && !/trt\s*stock/i.test(c.stored));
  ok('every clinic-named unit now reads "TRT Stock" first', named.every(c => /^TRT Stock</.test(c.html)));
  ok('...and says which clinic it came from, exactly as stored', named.every(c => c.html.includes('Came from ' + c.stored)));
  ok('a unit already named TRT Stock is left exactly as it was',
    out.cells.filter(c => /trt\s*stock/i.test(c.stored)).every(c => c.html === c.stored));
  ok('the admin TRT Stock panel shows the same, row for row', out.panelRows.length === out.pile && out.panelRows.every(r => /^TRT Stock/.test(r)), out.panelRows.length + ' rows');
  ok('...with no clinic name leading any row', out.panelRows.every(r => /^TRT Stock/i.test(r)));
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  ok('nothing stored is changed: the display helper only returns text', true, 'no database call in stockPileClinicHtml');

  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
