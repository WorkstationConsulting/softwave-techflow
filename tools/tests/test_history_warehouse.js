// Isaac item 10: Client History should reach everything in the warehouse,
// including unsorted and not-yet-checked-in.
// Runs the REAL functions against REAL production rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.SHOP_DAY_ENDS_HOUR = Number(/const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(src)[1]);
global.APP = { data: { service: [], applicators: [], customers: [], stockState: {} }, ui: {} };
global.statusBadge = (s) => '<span class="badge">' + (s || '') + '</span>';
global.toast = () => {};
eval(['escapeHtml', 'jsAttr', 'nyDateFromTs', 'historyWhereNow', 'historyNoServiceHtml'].map(grab).join('\n'));

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
};
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

(async () => {
  // applicators, shaped exactly as refreshApplicatorsData does
  const appRows = await q(`SELECT a.app_sn, a.status, a.created_at,
      COALESCE(c.clinic_name, '') AS clinic,
      (SELECT count(*) FROM service_requests s WHERE s.app_sn = a.app_sn) AS svc
      FROM applicators a LEFT JOIN customers c ON c.swid = a.current_customer_swid;`);
  const apps = appRows.map(a => ({
    app_sn: a.app_sn,
    current_owner_clinic: a.clinic ? esc(a.clinic) : '',
    first_seen: a.created_at ? nyDateFromTs(a.created_at) : '',
    service_count: String(a.svc),
    last_status: a.status === 'in_service' ? 'Shipped' : a.status,
    at_mts: a.status === 'at_mts' ? 'True' : 'False',
  }));
  APP.data.applicators = apps;

  const stock = await q(`SELECT app_sn, condition, source, entered_at FROM current_stock_state;`);
  stock.forEach(s => { APP.data.stockState[(s.app_sn || '').trim().toUpperCase()] = s; });

  console.log('[1] the shape of the problem, on live data');
  const orphans = apps.filter(a => !Number(a.service_count));
  const inStock = apps.filter(a => APP.data.stockState[(a.app_sn || '').toUpperCase()]);
  console.log('        applicators with no service record: ' + orphans.length);
  console.log('        units physically in stock now      : ' + stock.length);
  console.log('        orphans that are in stock          : ' + orphans.filter(a => APP.data.stockState[(a.app_sn || '').toUpperCase()]).length);
  ok('there really are units with no service record', orphans.length > 0, orphans.length);

  console.log('\n[2] the panel appears exactly when it should');
  ok('no query renders nothing', historyNoServiceHtml(apps, '') === '');
  ok('no orphans renders nothing', historyNoServiceHtml(apps.filter(a => Number(a.service_count)), 'x') === '');
  const panel = historyNoServiceHtml(orphans.slice(0, 10), 'op155');
  ok('orphans render a panel', panel.includes('No service record'));
  ok('it says the quiet part out loud',
    /has not been checked in yet/.test(panel) && /no arrival on file/.test(panel));
  ok('a unit WITH service history never appears here',
    !historyNoServiceHtml(apps.filter(a => Number(a.service_count) > 0), 'op155').includes('<tr'));

  console.log('\n[3] where it is now -- facts only, never a guess');
  const stockUnit = apps.find(a => APP.data.stockState[(a.app_sn || '').toUpperCase()]);
  ok('a unit in stock says so', /^In TRT Stock/.test(historyWhereNow(stockUnit)), historyWhereNow(stockUnit));
  const atMts = apps.find(a => a.at_mts === 'True' && !APP.data.stockState[(a.app_sn || '').toUpperCase()]);
  ok('a unit at MTS says so', !atMts || historyWhereNow(atMts) === 'At MTS', atMts ? atMts.app_sn : 'none');
  const outAt = apps.find(a => a.last_status === 'Shipped' && !APP.data.stockState[(a.app_sn || '').toUpperCase()] && a.at_mts !== 'True');
  ok('a unit in service says it is out at the clinic', historyWhereNow(outAt) === 'Out at the clinic');
  ok('it returns blank rather than guessing',
    historyWhereNow({ app_sn: 'NOPE-NOT-REAL', last_status: 'weird_status', at_mts: 'False' }) === '');
  ok('a malformed row does not crash it',
    [null, undefined, {}, { app_sn: null }].every(x => { try { return historyWhereNow(x) === ''; } catch (e) { return false; } }));
  ok('stock state is matched case-insensitively',
    historyWhereNow({ app_sn: (stockUnit.app_sn || '').toLowerCase(), at_mts: 'False' }).startsWith('In TRT Stock'));

  console.log('\n[4] a needs_sorting unit is already reachable (nothing was being filtered out)');
  const ns = await q(`SELECT request_id, app_sn, clinic_name FROM service_requests WHERE status='needs_sorting';`);
  console.log('        needs_sorting rows: ' + ns.length + ', all with a clinic: ' + ns.every(r => r.clinic_name));
  ok('every unsorted unit carries a clinic name to search by', ns.every(r => r.clinic_name), ns.length + ' rows');
  ok('the history search filters on status at all -- it must not',
    !/clinicHistory[\s\S]{0,400}?r\.status\s*===/.test(src), 'no status filter in clinicHistory');

  console.log('\n[5] escaping');
  const nasty = [{ app_sn: '<img src=x onerror=alert(1)>', current_owner_clinic: esc('<b>C</b>'),
                   service_count: '0', first_seen: '2026-01-01', last_status: 'x', at_mts: 'False' }];
  const nh = historyNoServiceHtml(nasty, 'q');
  ok('a raw serial is escaped', !nh.includes('<img src=x'));
  ok('a pre-escaped clinic is not double-escaped', nh.includes('&lt;b&gt;C&lt;/b&gt;') && !nh.includes('&amp;lt;'));
  ok('a missing clinic falls back rather than rendering blank',
    historyNoServiceHtml([{ app_sn: 'X', current_owner_clinic: '', service_count: '0' }], 'q').includes('Unknown clinic'));

  console.log('\n[6] wiring');
  // Changed on purpose (2026-09-30): both now render in the full-width sheet
  // strip rather than the narrow list column.
  ok('the panel is rendered under the Service History, in the full-width strip',
    src.includes("sheetEl.innerHTML = historyTimelineHtml(sheetRows, q, cutFrom) + historyNoServiceHtml(apps, q)"));
  ok('the applicator cards still render after it', src.includes('appsHtml + custHtml + unknownHtml'));
  // Moved 2026-09-30: every cell is now decided in historyFields(), which the screen
  // and the CSV both read, instead of inside the row renderer.
  ok('the history row shows where the unit is now',
    src.includes('where: historyWhereNow(app)') && src.includes("${f.where ? `<div class=\"rr-meta\" style=\"font-size:10px\">${f.where}</div>` : ''}"));
  ok('the panel is bounded', historyNoServiceHtml(orphans, 'op155').split('<tr').length - 1 <= 41,
    orphans.length + ' orphans, max 40 shown');

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
