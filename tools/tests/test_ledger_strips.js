// 2026-10-03: the read-only ledger strips on Lookup, Client History and the two waiting lists. Database faked.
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
    window.__calls = [];
    window.__mode = 'data';
    const EV = [{ occurred_at: '2026-09-30T10:00:00Z', event_type: 'DISPATCHED', to_location: 'IN_TRANSIT', assigned_clinic: 'Acme Chiro', reason_code: 'DISPATCHED', is_corrected: false },
                { occurred_at: '2026-09-01T10:00:00Z', event_type: 'STOCK_ENTERED', to_location: null, source_clinic: 'Gamma', reason_code: 'RETURN_TO_STOCK', is_corrected: false, legacy_source: 'current_stock_state' }];
    sb.rpc = (fn, args) => { window.__calls.push(fn); if (window.__mode === 'missing') return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
      if (fn === 'serial_timeline') return Promise.resolve({ data: window.__mode === 'empty' ? [] : EV, error: null });
      if (fn === 'client_summary') return Promise.resolve({ data: [{ open_obligations: 2, awaiting_assignment: 1, in_transit_to_clinic: 1, delivered_units: 3, at_clinic: 4 }], error: null });
      return Promise.resolve({ data: null, error: null }); };
    sb.from = (t) => { const q = { select: () => q, eq: () => q, limit: () => Promise.resolve(window.__mode === 'missing' ? { data: null, error: { message: 'does not exist' } } : { data: [{ app_sn: 'OP155000111', location: 'IN_TRANSIT', assignment_type: 'CLINIC', assigned_clinic: 'Acme Chiro', readiness: 'READY' }], error: null }),
        then: (res) => res(window.__mode === 'missing' ? { error: { message: 'does not exist' }, count: null } : { error: null, count: 7 }) }; return q; };
    APP.session = Object.assign({}, APP.session, { user_id: '00000000-0000-0000-0000-0000000000a1', role: 'admin' });
    APP.data.service = [{ request_id: 'SW-1', app_sn: 'OP155000111', clinic: 'Acme Chiro', status: 'Shipped', date: '2026-09-01', work_done: 'REFURB', replacement_sn: '', voided: false, tracking: '1Z' }];
  });
  const lookup = async () => { await pg.evaluate(() => { document.getElementById('serialLookupResult').innerHTML = '<div class="panel pp">record</div>'; const i = document.getElementById('serialLookupInput'); if (i) i.value = 'OP155000111'; renderSerialLookupResultFor('OP155000111'); }); await pg.waitForTimeout(400); };

  console.log('[1] Lookup: the unit\'s story from the ledger');
  await pg.evaluate(() => localStorage.removeItem('tf_feature_ledger'));
  await lookup();
  ok('flag off: nothing is added and the database is not asked', !(await pg.evaluate(() => !!document.getElementById('ledgerLookupStrip'))) && (await pg.evaluate(() => window.__calls.length)) === 0);
  await pg.evaluate(() => localStorage.setItem('tf_feature_ledger', '1'));
  await lookup();
  const strip = await pg.evaluate(() => (document.getElementById('ledgerLookupStrip') || {}).innerText || '');
  ok('flag on: shows where it is, who it is assigned to, its condition', /On its way/.test(strip) && /Acme Chiro/.test(strip) && /Ready to ship/.test(strip), strip.slice(0, 160));
  ok('...and its events, including imported ones marked as imported', /dispatched/i.test(strip) && /stock entered \(imported\)/i.test(strip));
  ok('the original record is still there above it', /record/.test(await pg.evaluate(() => document.getElementById('serialLookupResult').innerText)));
  ok('only one strip even if rendered twice', await (async () => { await lookup(); return (await pg.evaluate(() => document.querySelectorAll('#ledgerLookupStrip').length)) === 1; })());
  await pg.evaluate(() => { window.__mode = 'data'; document.getElementById('serialLookupResult').innerHTML = '<div class="panel pp">No serial or clinic found for OP155000111</div>'; const i = document.getElementById('serialLookupInput'); if (i) i.value = 'OP155000111'; return ledgerLookupStrip('OP155000111'); });
  await pg.waitForTimeout(300);
  ok('a unit the old records do not know but the ledger does: the "not found" notice is replaced by the ledger story', await pg.evaluate(() => !!document.getElementById('ledgerLookupStrip') && !/No serial or clinic found/.test(document.getElementById('serialLookupResult').innerText)));
  await pg.evaluate(() => { window.__mode = 'empty'; }); await lookup();
  ok('a unit with no ledger history shows nothing extra (no empty box)', !(await pg.evaluate(() => !!document.getElementById('ledgerLookupStrip'))));
  await pg.evaluate(() => { window.__mode = 'missing'; }); await lookup();
  ok('database change not applied: nothing extra and no error', !(await pg.evaluate(() => !!document.getElementById('ledgerLookupStrip'))));

  console.log('\n[2] Client History: the clinic\'s position');
  await pg.evaluate(() => { window.__mode = 'data'; const h = document.getElementById('historySheet'); h.innerHTML = '<div id="inner">sheet</div>'; });
  await pg.evaluate(() => ledgerHistoryStrip([{ clinic: 'Acme Chiro' }, { clinic: 'Acme Chiro' }], 'acme'));
  const hs = await pg.evaluate(() => (document.getElementById('ledgerHistoryStrip') || {}).innerText || '');
  ok('one clinic in the results: five separate counts appear above the sheet', /4\s*confirmed at the clinic/.test(hs) && /1\s*sent, delivery not confirmed/.test(hs) && /3\s*delivered/.test(hs) && /2\s*replacements still owed/.test(hs) && /1\s*waiting for a unit/.test(hs), hs);
  ok('...placed first, with the sheet intact beneath', await pg.evaluate(() => document.getElementById('historySheet').firstChild.id === 'ledgerHistoryStrip' && !!document.getElementById('inner')));
  await pg.evaluate(() => { document.getElementById('historySheet').innerHTML = 'x'; return ledgerHistoryStrip([{ clinic: 'A' }, { clinic: 'B' }], 'a'); });
  ok('several clinics in the results: no summary (it would be a guess which one)', !(await pg.evaluate(() => !!document.getElementById('ledgerHistoryStrip'))));
  await pg.evaluate(() => { document.getElementById('historySheet').innerHTML = 'x'; window.__mode = 'missing'; return ledgerHistoryStrip([{ clinic: 'A' }], 'a'); });
  ok('database change not applied: nothing and no error', !(await pg.evaluate(() => !!document.getElementById('ledgerHistoryStrip'))));

  console.log('\n[3] the two waiting lists share one count');
  await pg.evaluate(() => { window.__mode = 'data'; LEDGER_OWED = { at: 0, n: null }; document.getElementById('backlogPanelCounts').textContent = 'x'; document.getElementById('waitingReplacementCounts').textContent = 'y'; return ledgerOwedCount(); });
  const both = await pg.evaluate(() => [document.getElementById('backlogPanelCounts').innerText, document.getElementById('waitingReplacementCounts').innerText]);
  ok('both lists show the same number from the same source', both.every(t => /7 replacements owed in total/.test(t)), both.join(' || '));
  await pg.evaluate(() => ledgerOwedCount());
  ok('...added once, not stacked on a refresh', await pg.evaluate(() => document.querySelectorAll('#backlogPanelCounts .ledger-owed').length === 1));
  await pg.evaluate(() => { window.__mode = 'missing'; LEDGER_OWED = { at: 0, n: null }; document.getElementById('backlogPanelCounts').textContent = 'x'; return ledgerOwedCount(); });
  ok('database change not applied: the list text is left exactly as it was', await pg.evaluate(() => document.getElementById('backlogPanelCounts').textContent === 'x'));
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
