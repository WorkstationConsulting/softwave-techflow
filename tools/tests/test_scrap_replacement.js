// Scrap with an optional replacement + the Scrapped tab (Isaac 2026-11-02). Runs the REAL replacementSnApplies, scrapReplacementFulfillment, makeReplacementFinalQcEntry, scrappedRows and renderScrappedTab.
// Rules (not snapshots):
//  - the replacement box now shows for SCRAP on a clinic's unit and nowhere else new: every other work type and clinic answers exactly as the old function did (old source taken from git 796d13f)
//  - scrapping with a replacement serial sends ONE replacement record to Final QC as fulfillment with a no-charge line: never READY, never a second charge; no serial, a TRT Stock unit, or an existing record does nothing
//  - the Scrapped tab lists exactly the live SCRAP records (count checked against the database) and shows the replacement
const fs = require('fs'), cp = require('child_process'), path = require('path');
const env = require('../lib/env');
const root = path.resolve(__dirname, '../..');
const cur = fs.readFileSync(root + '/apps/techflow/src/index.html', 'utf8');
const old = cp.execSync('git show 796d13f:apps/techflow/src/index.html', { cwd: root, maxBuffer: 1 << 28 }).toString('utf8');
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (src, n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const setOf = (src, n) => new RegExp('const ' + n + ' = new Set\\(\\[[\\s\\S]*?\\]\\);').exec(src)[0];
async function q(sql) { const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); return JSON.parse(await r.text()); }
const clinicIsTrt = (c) => /^trt stock$/i.test(String(c || '').trim());
const buildApplies = (src) => new Function('clinicIsTrtStock', setOf(src, 'NEEDS_REPLACEMENT_SN') + '\n' + grab(src, 'replacementSnApplies') + '\nreturn replacementSnApplies;')(clinicIsTrt);
(async () => {
  const N = buildApplies(cur), O = buildApplies(old);
  const works = ['REFURB', 'REPAIR', 'REPAIR-REFURB', 'REPAIR-REPLACEMENT', 'REPAIR-SENT TO MTS', 'SCRAP', 'RETURN TO STOCK', 'NEW APP', 'BAD CHIP', 'REPLACEMENT', 'REPLACEMENT FOR APP NOT HERE', 'CHECKED/CLEANED', 'UPGRADE TO', '', 'scrap'];
  const clinics = ['Real Clinic', 'TRT Stock', 'trt stock', ''];
  let changed = [];
  for (const w of works) for (const c of clinics) if (N(w, c) !== O(w, c)) changed.push(w + '|' + c + ': ' + O(w, c) + '->' + N(w, c));
  ok('only SCRAP on a clinic changes the replacement-box rule', changed.length === 4 && changed.every(x => /^(SCRAP|scrap)\|(Real Clinic|):/.test(x)), changed.join('; '));
  ok('SCRAP on a clinic shows it, SCRAP on a TRT Stock unit does not', N('SCRAP', 'Real Clinic') === true && N('SCRAP', 'TRT Stock') === false);

  // ---- fulfilment
  const inserts = []; let selectRow = null, existing = [];
  global.clinicIsTrtStock = clinicIsTrt; global.toast = () => {}; global.friendlyError = (e, d) => d; global.withRetry = (fn) => fn(); global.cartsReady = () => false;
  global.seriesFromSn = (s) => 'S_series'; global.deriveWorkPerformedOutcome = () => ({}); global.APP = { session: { user_id: 'u1', role: 'tech', name: 'Tech' }, data: { service: [] } };
  global.findOutgoingServiceJobId = () => 'SW-9000';
  const chain = (table) => { const st = { table }; const c = { select() { return c; }, eq() { return c; }, maybeSingle() { return Promise.resolve({ data: table === 'service_requests' ? selectRow : { app_type: '500 S APP' }, error: null }); },
    insert(row) { inserts.push({ table, row }); const r = { select() { return r; }, single() { return Promise.resolve({ data: Object.assign({ request_id: 'SW-9001' }, row), error: null }); }, then(res) { res({ data: [row], error: null }); } }; return r; } }; return c; };
  global.sb = { from: (t) => chain(t) };
  eval(['makeReplacementFinalQcEntry', 'scrapReplacementFulfillment'].map(n => grab(cur, n)).join('\n') + ';global.scrapReplacementFulfillment=scrapReplacementFulfillment;');
  const run = async (row, svc) => { inserts.length = 0; selectRow = row; APP.data.service = svc || []; return scrapReplacementFulfillment('SW-8000'); };
  const base = { clinic_name: 'Fake Clinic', swid: 123, doctor_name: 'Dr Fake', priority: 'regular', checked_in_at: '2026-11-02T10:00:00Z', replacement_sn: 'OP155S900777', app_sn: 'OP155S900100' };
  await run(base);
  const sr = inserts.find(i => i.table === 'service_requests'), bl = inserts.find(i => i.table === 'billing_entries');
  ok('a scrap with a replacement sends one replacement record to Final QC', !!sr && sr.row.status === 'pending_final_qc' && sr.row.replacement_sn === 'OP155S900777' && sr.row.work_done === 'REPLACEMENT FOR APP NOT HERE' && sr.row.clinic_name === 'Fake Clinic');
  ok('its note says it came with the scrapped unit and carries no charge', /scrapped unit OP155S900100/.test(sr.row.tech_notes) && /fulfillment only/.test(sr.row.tech_notes));
  ok('its billing line is a no-charge placeholder: never READY', !!bl && bl.row.billing_status === 'WAITING_FINAL_QC' && bl.row.final_qc_status === 'PENDING' && bl.row.billing_status !== 'READY');
  ok('exactly one record and one billing line are written (plus the audit entry)', inserts.filter(i => i.table === 'service_requests').length === 1 && inserts.filter(i => i.table === 'billing_entries').length === 1 && inserts.every(i => ['service_requests', 'billing_entries', 'audit_log'].includes(i.table)));
  await run(Object.assign({}, base, { replacement_sn: '' }));
  ok('no replacement serial: nothing is written', inserts.filter(i => i.table !== 'audit_log').length === 0);
  await run(Object.assign({}, base, { clinic_name: 'TRT Stock' }));
  ok('a TRT Stock unit: nothing is written', inserts.filter(i => i.table !== 'audit_log').length === 0);
  await run(base, [{ request_id: 'SW-7777', voided: false, replacement_sn: 'OP155S900777', work_done: 'REPLACEMENT FOR APP NOT HERE', status: 'Pending Final QC', checked_in_at: '2026-11-02T10:05:00Z' }]);
  ok('a replacement record already exists: no duplicate', inserts.filter(i => i.table !== 'audit_log').length === 0);
  await run(Object.assign({}, base, { destination_clinic_name: 'Other Clinic', destination_swid: 55 }));
  ok('when the outgoing unit goes to a different clinic, the replacement is for that clinic', inserts.find(i => i.table === 'service_requests').row.clinic_name === 'Other Clinic');

  // ---- the tab, on real rows
  const pw = env.playwright, path2 = path.resolve(root, 'apps/techflow/src/index.html');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const users = await q('select user_id, name, role from users');
  const scrapSql = await q("select count(*) c from service_requests where coalesce(voided,false)=false and upper(work_done)='SCRAP'");
  const b = await pw.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + path2.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(({ raw, users }) => {
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    document.body.insertAdjacentHTML('afterbegin', '<span id="scrappedTabCount"></span><span id="scrappedCount"></span><input id="scrappedSearch" value=""><table><tbody id="scrappedBody"></tbody></table>');
    renderScrappedTab();
    const rows = document.querySelectorAll('#scrappedBody tr[onclick]').length;
    const withRepl = APP.data.service.filter(x => !x.voided && x.status !== 'Voided' && String(x.work_done || '').toUpperCase() === 'SCRAP' && (x.replacement_sn || '').trim()).length;
    const shown = [...document.querySelectorAll('#scrappedBody tr[onclick]')].filter(tr => tr.querySelectorAll('td')[5] && !/none/.test(tr.querySelectorAll('td')[5].textContent)).length;
    document.getElementById('scrappedSearch').value = 'zzzz no such'; renderScrappedTab();
    const none = /No scrapped unit matches/.test(document.getElementById('scrappedBody').textContent);
    return { badge: document.getElementById('scrappedTabCount').textContent, rows, withRepl, shown, none };
  }, { raw, users });
  await b.close();
  const want = Number(scrapSql[0].c);
  ok('the tab count equals the live SCRAP records in the database (' + want + ')', Number(r.badge) === want, 'badge ' + r.badge);
  ok('every one is listed (up to the 200 newest)', r.rows === Math.min(want, 200), r.rows + ' rows');
  ok('units with a replacement serial show it', want <= 200 ? r.shown === r.withRepl : r.shown <= r.withRepl, r.shown + ' shown, ' + r.withRepl + ' have one');
  ok('a search that matches nothing says so', r.none);
  ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
