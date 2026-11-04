// Isaac 2026-11-04 call: "put back by", the provider-link box on the return-to-stock list, the TRT Stock sub-tabs, and the check-in note no longer filling the tech notes.
// Runs the REAL functions from index.html against stubs and asserts the rules (not yesterday's numbers).
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
global.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
global.jsAttr = (s) => String(s).replace(/'/g, "\\'");
global.nyDateFromTs = (t) => String(t).slice(0, 10);
global.techIdToName = (id) => ({ u1: 'Leithan', u2: 'Taylor' }[id] || '');
let rowsFromDb = [];
global.sb = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({}) }) }) }) };
global.fetchByIdChunks = async () => ({ data: rowsFromDb });
eval('var putBackByMap = {};\n' + grab('loadPutBackBy') + '\n' + grab('putBackByText') + '\n' + grab('rtsHistLinkCell') + '\nglobal.loadPutBackBy=loadPutBackBy;global.putBackByText=putBackByText;global.rtsHistLinkCell=rtsHistLinkCell;global.getMap=()=>putBackByMap;');

(async () => {
  // put back by: the latest "to checked_in" entry wins; entries that sent a unit somewhere else do not count
  rowsFromDb = [
    { request_id: 'A', actor: 'u1', created_at: '2026-11-01T10:00:00Z', detail: 'to checked_in' },
    { request_id: 'A', actor: 'u2', created_at: '2026-11-03T10:00:00Z', detail: 'to checked_in' },
    { request_id: 'B', actor: 'u1', created_at: '2026-11-03T10:00:00Z', detail: 'to stocked' },
  ];
  await loadPutBackBy(['A', 'B', 'C']);
  ok('the latest put-back wins', /Taylor/.test(putBackByText('A')) && !/Leithan/.test(putBackByText('A')), putBackByText('A'));
  ok('a put-back to somewhere other than the Ready Queue is not shown', putBackByText('B') === '');
  ok('a unit that was never put back shows nothing', putBackByText('C') === '');
  ok('the text carries the date', /2026-11-03/.test(putBackByText('A')));
  rowsFromDb = [{ request_id: 'A', actor: 'unknown-id', created_at: '2026-11-03T10:00:00Z', detail: 'to checked_in' }];
  await loadPutBackBy(['A']);
  ok('an actor with no name shows nothing instead of "undefined"', putBackByText('A') === '');
  const failing = global.fetchByIdChunks; global.fetchByIdChunks = async () => { throw new Error('boom'); };
  await loadPutBackBy(['A']); ok('a failed lookup never breaks the Ready Queue (map is just empty)', Object.keys(getMap()).length === 0); global.fetchByIdChunks = failing;
  await loadPutBackBy([]); ok('an empty list is fine', Object.keys(getMap()).length === 0);

  // link cell on the return-to-stock list
  const withLink = rtsHistLinkCell({ request_id: 'SW-1', provider_form_link: 'https://softwavetrt.egnyte.com/navigate/file/abc' });
  ok('a unit with a link shows Open sheet, no input', /Open sheet/.test(withLink) && !/<input/.test(withLink) && /rel="noopener"/.test(withLink));
  const noLink = rtsHistLinkCell({ request_id: 'SW-2', provider_form_link: null });
  ok('a unit with no link shows a box and Save link wired to that unit', /<input/.test(noLink) && /rtsSaveLink\('SW-2','rtsLH-SW-2'\)/.test(noLink));
  const evil = rtsHistLinkCell({ request_id: 'SW-3', provider_form_link: 'javascript:alert(1)' });
  ok('a link that is not http(s) is never made clickable', !/href=/.test(evil) && /<input/.test(evil));
  ok('the box id does not collide with the waiting-list link box', !/id="rtsl-/.test(noLink));

  // sub-tabs
  let rendered = 0; global.renderTrtStockTab = () => { rendered++; };
  eval('var trtStockSubTab = "all";\n' + grab('trtStockSetSub') + '\nglobal.setSub=trtStockSetSub;global.getSub=()=>trtStockSubTab;');
  setSub('needs'); ok('Needs Work tab', getSub() === 'needs'); setSub('ready'); ok('Ready tab', getSub() === 'ready');
  setSub('garbage'); ok('anything unknown falls back to All', getSub() === 'all'); ok('each click re-draws the list', rendered === 3);

  // the check-in note no longer fills tech notes (source rule)
  ok('Taylor\'s check-in no longer copies the note into tech_notes (Ad-Hoc keeps it)', /tech_notes: p\.ad_hoc \? intakeNotes : null, check_in_notes: intakeNotes/.test(src));
  ok('the outcome is still derived from the note text', /deriveWorkPerformedOutcome\('RETURN TO STOCK', intakeNotes\)/.test(src));

  console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();
