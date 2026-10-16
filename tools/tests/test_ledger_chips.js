// 2026-10-04: the ledger chips on the existing Held Units / Active Jobs / Final QC rows. Real page, database faked.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage();
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3000);
  await pg.evaluate(() => {
    window.__tables = 0; window.__missing = false;
    const DATA = {
      replacements_workspace: [{ id: 'c1', clinic_name: 'Acme', origin_request_id: 'SW-10', original_sn: 'OP155000111', outgoing_sn: 'OP155S000222', status: 'QC_PENDING', blocker: 'x', next_action: 'Record the test for OP155S000222' },
                               { id: 'c2', clinic_name: 'Beta', origin_request_id: 'SW-11', original_sn: null, outgoing_sn: null, status: 'AWAITING_REPLACEMENT', next_action: 'Assign a replacement unit' }],
      stock_read_model: [{ app_sn: 'OP155000333', came_from: 'Gamma', readiness: 'NEEDS_WORK', reserved_for: null }, { app_sn: 'OP155000444', came_from: null, readiness: 'READY', reserved_for: 'Beta' }],
      serial_current_state: [{ app_sn: 'OP155S000222', location: 'QC_BENCH', assignment_type: 'TRT_STOCK', assigned_clinic: null, readiness: 'QC_REQUIRED' }],
      qc_requirements: [{ model_prefix: '*', electrical_safety: 'REQUIRED' }, { model_prefix: 'OW100', electrical_safety: 'NOT_REQUIRED' }],
    };
    sb.from = (t) => { window.__tables++; const q = { select: () => q, range: () => Promise.resolve(window.__missing ? { data: null, error: { message: 'does not exist' } } : { data: DATA[t] || [], error: null }) }; return q; };
    APP.session = Object.assign({}, APP.session, { user_id: '00000000-0000-0000-0000-0000000000a1', role: 'admin' });
    window.__host = document.createElement('div'); window.__host.id = 'chipHost'; document.body.appendChild(window.__host);
    window.__draw = async (html) => { document.getElementById('chipHost').innerHTML = html; await new Promise(r => setTimeout(r, 400)); return [...document.querySelectorAll('#chipHost .ledger-chip')].map(c => c.textContent); };
  });
  const draw = (kinds) => pg.evaluate(async (k) => window.__draw(k.map(([kind, r]) => '<div>' + ledgerChipSpan(kind, r) + '</div>').join('')), kinds);

  console.log('[1] flag off');
  await pg.evaluate(() => localStorage.removeItem('tf_feature_ledger'));
  const off = await draw([['waiting', { request_id: 'SW-10', app_sn: 'OP155000111' }]]);
  ok('nothing is drawn and the database is not asked', off.length === 0 && (await pg.evaluate(() => window.__tables)) === 0);

  console.log('\n[2] flag on, data present');
  await pg.evaluate(() => { localStorage.setItem('tf_feature_ledger', '1'); LEDGER_VIEW = { at: 0, busy: null, cases: {}, bySn: {}, stock: {}, state: {}, es: [] }; });
  const on = await draw([
    ['waiting', { request_id: 'SW-10', app_sn: 'OP155000111' }], ['waiting', { request_id: 'SW-11', app_sn: 'OP155000999' }], ['waiting', { request_id: 'SW-99', app_sn: 'X' }],
    ['stock', { request_id: 'S1', app_sn: 'OP155000333' }], ['stock', { request_id: 'S2', app_sn: 'OP155000444' }], ['stock', { request_id: 'S3', app_sn: 'NOPE' }],
    ['qc', { request_id: 'Q1', app_sn: 'OP155000111', replacement_sn: 'OP155S000222' }], ['qc', { request_id: 'Q2', app_sn: 'OW100000001', replacement_sn: '' }],
  ]);
  ok('a waiting job shows its ledger case, its unit and the next step', /waiting for its test/.test(on[0]) && /OP155S000222/.test(on[0]) && /Record the test/.test(on[0]), on[0]);
  ok('a case with no unit says it is waiting for one', /waiting for a unit/.test(on[1]) && /Assign a replacement unit/.test(on[1]), on[1]);
  ok('a waiting job the ledger has not seen says so plainly', /no case recorded/.test(on[2]));
  ok('a stock unit shows condition and where it came from', /needs work/.test(on[3]) && /came from Gamma/.test(on[3]), on[3]);
  ok('...a reserved unit shows who it is reserved for, and "origin not recorded" when unknown', /reserved for Beta/.test(on[4]) && /origin not recorded/.test(on[4]), on[4]);
  ok('...a unit not on the ledger shelf says so', /not on the shelf yet/.test(on[5]));
  ok('a Final QC row shows the OUTGOING unit\'s place and condition, who it is for, and the electrical safety rule', /at the QC bench/.test(on[6]) && /needs a test/.test(on[6]) && /for Acme/.test(on[6]) && /electrical safety required/.test(on[6]), on[6]);
  ok('...a more specific policy row is honoured on the row', /electrical safety not required/.test(on[7]), on[7]);
  const tables = await pg.evaluate(() => window.__tables);
  await draw([['stock', { request_id: 'S1', app_sn: 'OP155000333' }]]);
  ok('the four reads are shared and cached (a second draw asks nothing more)', (await pg.evaluate(() => window.__tables)) === tables && tables === 4, String(tables));

  console.log('\n[3] database change not applied');
  await pg.evaluate(() => { window.__missing = true; window.__tables = 0; LEDGER_VIEW = { at: 0, busy: null, cases: {}, bySn: {}, stock: {}, state: {}, es: [] }; });
  const miss = await draw([['waiting', { request_id: 'SW-10', app_sn: 'OP155000111' }]]);
  ok('the rows stay exactly as they were (empty chip, no error)', miss.length === 1 && miss[0] === '');
  const asked = await pg.evaluate(() => window.__tables);
  await draw([['stock', { request_id: 'S1', app_sn: 'OP155000333' }]]);
  ok('...and it is not asked again for ~10 minutes', (await pg.evaluate(() => window.__tables)) === asked);
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
