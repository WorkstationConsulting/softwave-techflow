// Runs the REAL searchHistory() against a stubbed page, to check the wiring the
// string-matching tests cannot: where the table lands, and that it is still drawn
// when no applicator card matches (a doctor-name search).
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const grab = (n) => {
  const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};

global.SHOP_DAY_ENDS_HOUR = Number(/const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(src)[1]);
global.HISTORY_FIRST_CHUNK = Number(/const HISTORY_FIRST_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_NEXT_CHUNK = Number(/const HISTORY_NEXT_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_COL_WIDTHS = eval(/const HISTORY_COL_WIDTHS = (\[[^\]]*\])/.exec(src)[1]);
global.NEEDS_REPLACEMENT_SN = eval('new Set(' + /const NEEDS_REPLACEMENT_SN = new Set\((\[[\s\S]*?\])\)/.exec(src)[1] + ')');
global.APP = { data: { service: [], applicators: [{ app_sn: 'X' }], customers: [], stockState: {} }, ui: { historyFilter: 'all' } };
global.statusBadge = (s) => '<span>' + (s || '') + '</span>';
global.toast = () => {};
global.ledgerHistoryStrip = () => {}; // the read-only ledger strip lives in the page; not under test here
global.localDateStr = () => '2026-09-30';
global.highlightMatch = (t) => String(t == null ? '' : t);
global.unknownSnReasonFrom = () => '';

const els = {};
global.document = {
  getElementById: (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', value: '' }),
};
let nextResult = {};
global.api = async () => nextResult;

eval([
  'escapeHtml', 'jsAttr', 'isoNextDay', 'isoIsWeekend', 'isoNextWorkDay', 'nyDateFromTs', 'shopDayFromTs',
  'currentShopDay', 'historyPlain', 'historyShipDate', 'historyMtsCell', 'historyCols', 'historyPrefGet', 'historyPrefSet', 'historyViewState', 'historyBilled', 'historyRechargeKey', 'historyRechargeLink', 'loadHistoryRechargePdfs', 'billingLineReady', 'historyWhereNow', 'splitTicketNotes', 'noteHtml', 'clinicIsTrtStock', 'returnedFromInfo', 'stockUnitStatusNote', 'historyClinicEmail', 'historySheetHeight', 'historyIsLive', 'historyRealValue', 'historyDoctor', 'historySaneMfg', 'historyTodayNY', 'historyIndex', 'historyMoreRowHtml', 'historySheetMore', 'historySheetScroll', 'historyForm', 'historyWentOut', 'historyTrackingAlso', 'historyFields', 'mtsKindOf', 'mtsBlankClinic', 'stockFromMts', 'shockText',
  'historyRowMatchesFilter', 'historyRowHasPart', 'historyVisitHtml', 'historyTimelineHtml', 'historyNoServiceHtml', 'searchHistory',
].map(grab).join('\n'));

const row = (o) => Object.assign({ request_id: 'SW-1', clinic: 'Acme Chiro', app_sn: 'OP155S000001', date: '2026-09-29',
  work_done: 'REFURB', status: 'Shipped', swid: '1' }, o);
const card = { app_sn: 'OP155S000001', current_owner_clinic: 'Acme Chiro', service_count: '1', refurb_count: '1', repair_count: '0', at_mts: 'False' };

(async () => {
  console.log('[1] opening the screen with nothing typed');
  els.historySearch = { value: '' };
  nextResult = { applicators: [card], customers: [], unknownCheckins: [], clinicHistory: [row(), row({ request_id: 'SW-2', clinic: 'Other Clinic' })], isRecent: true };
  await searchHistory();
  const open = els.historySheet.innerHTML;
  ok('the table appears with nothing typed', open.includes('<table') && open.includes('All arrivals'));
  ok('both rows are in it', open.includes('Acme Chiro') && open.includes('Other Clinic'));
  ok('the list column no longer carries the table', !els.historyList.innerHTML.includes('<table'));
  ok('the list column still carries the applicator card', els.historyList.innerHTML.includes('OP155S000001'));

  console.log('\n[2] a search that matches arrivals but NO applicator card (e.g. a doctor name)');
  els.historySearch = { value: 'veronica' };
  nextResult = { applicators: [], customers: [], unknownCheckins: [], clinicHistory: [row({ doctor: 'Veronica' })] };
  await searchHistory();
  ok('the table is still drawn', els.historySheet.innerHTML.includes('<table') && els.historySheet.innerHTML.includes('Veronica'));
  ok('the list column says no matches', els.historyList.innerHTML.includes('No matches'));

  console.log('\n[3] nothing matches anywhere');
  els.historySearch = { value: 'zzzz' };
  nextResult = { applicators: [], customers: [], unknownCheckins: [], clinicHistory: [] };
  await searchHistory();
  ok('the sheet strip is cleared, not left showing the previous search', els.historySheet.innerHTML === '');
  ok('the list says no matches', els.historyList.innerHTML.includes('No matches'));

  console.log('\n[4] the filter chips act on the table');
  APP.ui.historyFilter = 'repair';
  els.historySearch = { value: '' };
  nextResult = { applicators: [card], customers: [], unknownCheckins: [],
    clinicHistory: [row({ request_id: 'SW-R', clinic: 'Repair Place', work_done: 'REPAIR' }), row({ request_id: 'SW-F', clinic: 'Refurb Place', work_done: 'REFURB' })] };
  await searchHistory();
  ok('Repair keeps the repair row', els.historySheet.innerHTML.includes('Repair Place'));
  ok('Repair drops the refurb row', !els.historySheet.innerHTML.includes('Refurb Place'));
  APP.ui.historyFilter = 'all';

  console.log('\n[5] the export follows what is on screen');
  els.historySearch = { value: '' };
  nextResult = { applicators: [card], customers: [], unknownCheckins: [], clinicHistory: [row(), row({ request_id: 'SW-2' })] };
  await searchHistory();
  ok('the export holds the rows currently shown', (APP.ui.lastClinicHistory || []).length === 2);

  console.log('\n[6] gridlines, full screen and the drag handle');
  // The shipped page's CSS, read from the source, so these fail if a rule is deleted.
  const css = (sel) => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(src); return m ? m[1] : ''; };
  ok('cells have borders on both sides', /border-right:\s*1px solid/.test(css('.hs-table th, .hs-table td')) && /border-bottom:\s*1px solid/.test(css('.hs-table th, .hs-table td')));
  ok('cell padding is tight enough to fit rows (was 14px 18px app-wide)', /padding:\s*6px 10px/.test(css('.hs-table th, .hs-table td')));
  ok('rows alternate shading so a row can be followed across', src.includes('.hs-table tbody tr:nth-child(even) td'));
  ok('the header stays put while scrolling down', /position:\s*sticky/.test(css('.hs-table thead th')));
  ok('the Clinic column stays put while scrolling across', src.includes('.hs-table th:first-child, .hs-table td:first-child { position: sticky; left: 0;'));
  ok('the styling is scoped to .hs-table, so no other table in the app changes',
    !/^table\s*\{[^}]*hs-/m.test(src) && src.includes('class="hs-table"'));

  els.historySearch = { value: '' };
  nextResult = { applicators: [card], customers: [], unknownCheckins: [], clinicHistory: [row(), row({ request_id: 'SW-2' })] };
  APP.ui.historySheetFull = false; APP.ui.historySheetH = 0;
  await searchHistory();
  let html = els.historySheet.innerHTML;
  ok('the panel has an id and a Full screen button', html.includes('id="historySheetPanel"') && html.includes('>Full screen<'));
  ok('the drag handle is there, focusable, and labelled', /class="hs-grip"[^>]*role="separator"[^>]*tabindex="0"/.test(html.replace(/\s+/g, ' ')));
  ok('the handle sits under the table, not inside the scroll area', html.indexOf('</table></div>') < html.indexOf('class="hs-grip"'));
  ok('with no saved height the table fills the window by default', !/class="hs-scroll" style/.test(html));

  APP.ui.historySheetH = 333;
  await searchHistory();
  html = els.historySheet.innerHTML;
  ok('a height she dragged to survives a re-render', html.includes('class="hs-scroll" style="height:333px"'));

  APP.ui.historySheetFull = true;
  await searchHistory();
  html = els.historySheet.innerHTML;
  ok('full screen survives a re-render too (a refresh does not kick her out)', html.includes('hs-panel hs-full') && html.includes('>Close full screen<'));
  ok('full screen overrides a dragged height', /\.hs-panel\.hs-full \.hs-scroll\s*\{[^}]*height:\s*auto !important/.test(src));
  ok('full screen stays below modals, so the row detail still opens on top',
    Number(/\.hs-panel\.hs-full\s*\{[^}]*z-index:\s*(\d+)/.exec(src)[1]) < Number(/\.modal-bg\s*\{[^}]*z-index:\s*(\d+)/.exec(src)[1]));
  ok('the handle is hidden in full screen', /\.hs-panel\.hs-full \.hs-grip\s*\{\s*display:\s*none/.test(src));
  APP.ui.historySheetFull = false; APP.ui.historySheetH = 0;

  // The height clamp and the drag maths, run for real against a fake box.
  eval(grab('historySheetSetHeight'));
  global.window = { innerHeight: 900 };
  const box = { style: {} };
  const realQS = document.querySelector;
  document.querySelector = () => box;
  historySheetSetHeight(10);
  ok('dragging far up stops at a few rows, not zero', box.style.height === '160px', box.style.height);
  historySheetSetHeight(99999);
  ok('dragging far down stops at the window height', box.style.height === '820px', box.style.height);
  historySheetSetHeight(512.6);
  ok('a normal drag is honoured exactly', box.style.height === '513px' && APP.ui.historySheetH === 513);
  ok('reading storage never throws where it does not exist (Node has no localStorage)', (() => { APP.ui.historySheetH = 0; try { return historySheetHeight() === 0; } catch (e) { return false; } })());
  document.querySelector = realQS;

  console.log('\n[7] the panel header');
  const hrow = (o) => row(Object.assign({ shipped_date: '2026-09-01', tracking: '1Z1V30A30000000001', status: 'Shipped' }, o));
  const sample = [hrow({ request_id: 'H1' }), hrow({ request_id: 'H2', tracking: '', shipped_date: '' }), hrow({ request_id: 'H3', sent_to_mts_at: '2026-09-02T12:00:00Z' })];
  const openH = historyTimelineHtml(sample, '');
  const stat = (html, label) => { const m = new RegExp('<span class="hs-stat[^"]*"><b>(\\d+)</b> ' + label + '</span>').exec(html); return m ? Number(m[1]) : null; };
  ok('it has a title and a plain-language subtitle', /class="hs-title">All arrivals</.test(openH) && /class="hs-sub">Every check-in across all clinics, newest first</.test(openH));
  ok('the counts are labelled pills, not a run-on monospace line', openH.includes('class="hs-stats"') && !openH.includes('p-meta mono'));
  ok('Arrivals count is the row count', stat(openH, 'Arrivals') === 3, String(stat(openH, 'Arrivals')));
  // Changed 2026-10-01 (Isaac: "there's been more than 42 shipped"): Shipped is the
  // record's STATUS. It used to count rows that happened to carry a ship date.
  const mixed = historyTimelineHtml([hrow({ request_id: 'S1' }), hrow({ request_id: 'S2', shipped_date: '' }),
    hrow({ request_id: 'S3', status: 'In Progress', shipped_date: '2026-09-01' })], '');
  ok('Shipped counts records whose status is Shipped, not rows that happen to have a ship date', stat(mixed, 'Shipped') === 2, String(stat(mixed, 'Shipped')));
  ok('Tracked counts rows with a tracking number', stat(openH, 'Tracked') === 2, String(stat(openH, 'Tracked')));
  ok('Sent to MTS counts rows with an MTS date', stat(openH, 'Sent to MTS') === 1, String(stat(openH, 'Sent to MTS')));
  ok('one arrival reads "1 Arrival", not "1 Arrivals"', stat(historyTimelineHtml([hrow()], ''), 'Arrival') === 1);
  ok('a count of zero stays visible but dimmed', /class="hs-stat zero"><b>0<\/b> Tracked/.test(historyTimelineHtml([hrow({ tracking: '' })], '')));
  const searched = historyTimelineHtml(sample, 'macsons');
  ok('a search is titled Service History and quotes what was searched', /class="hs-title">Service History</.test(searched) && searched.includes('matching “macsons”'));
  const evil = historyTimelineHtml(sample, '<img src=x onerror=alert(1)>');
  ok('what was searched is escaped in the subtitle', !evil.includes('<img src=x') && evil.includes('&lt;img src=x'));
  ok('both buttons are still there', openH.includes('>Full screen<') && openH.includes('>Export CSV<'));
  ok('the header styles use tokens that exist in the app',
    ['--r-pill', '--border2', '--muted', '--divider', '--panel', '--surface', '--text2'].every(v => src.includes(v + ':')));

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
