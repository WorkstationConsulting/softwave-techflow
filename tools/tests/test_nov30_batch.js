// The 11/30/2026 call: New / Used App must follow the job, no "Return Same Unit" without a unit, Mark Handled needs proof, most used parts, full shot count by App Type,
// newest activity on top, feedback. Made-up clinics and serials only. All writes are stubbed. Run: node tools/tests/test_nov30_batch.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.confirm = () => true;
    APP.session = { user_id: 'u1', name: 'Tess', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Tess', role: 'tech', active: true }];
    APP.data.workTypes = ['CHECKED/CLEANED', 'REFURB', 'REPAIR', 'REPAIR-REFURB', 'REPLACEMENT', 'REPLACEMENT FOR APP NOT HERE', 'SCRAP', 'UPGRADE TO'];
    const job = (id, clinic, extra) => Object.assign({ request_id: id, app_sn: '', clinic, status: 'In Progress', technician: 'Tess', created_at: '2026-11-25T19:27:00Z', checked_in_at: '2026-11-25T19:27:00Z', date: '2026-11-25', voided: false, app_type: '200 S APP', tech_notes: '', check_in_notes: '', shock_outgoing: '', parts_replaced: '' }, extra || {});
    // the real shape: the entry names the serial to be sent, the job TechFlow made has none
    const entry = { alert_id: 'a1', timestamp: '2026-11-25T19:12:00Z', clinic: 'Zz Test Clinic', app_sn: 'OP155S990008', app_type: '200 S APP', priority_set: 'Overnight', reason: 'NEW APPLICATOR', resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Tess' };
    APP.data.priorityAlerts = [entry];
    APP.data.service = [job('SW-T1', 'Zz Test Clinic', { tech_notes: 'Added from the Important List: NEW APPLICATOR | Tech Marked As Unknown: Important List entry: NEW APPLICATOR.' }), job('SW-T2', 'Zz Other Clinic', { app_sn: 'OP155S990020', work_done: 'CHECKED/CLEANED', work_performed: 'checked_cleaned' })];
    await renderActiveJobs();
    const g = id => document.getElementById(id), opts = id => [...g(id).options].map(x => x.textContent);
    o.kind = importantAppKind(APP.data.service[0]); o.locked = g('jout-SW-T1').disabled; o.outText = g('jout-SW-T1').options[g('jout-SW-T1').selectedIndex].textContent;
    o.follows = (importantUnitFor(entry) || {}).request_id; o.canAdd = importantCanAddToActive(entry);
    // the kind survives even when the entry is gone
    APP.data.priorityAlerts = []; o.kindNoEntry = importantAppKind(APP.data.service[0]); APP.data.priorityAlerts = [entry];
    // any job: New App / Used App only for None or Checked/Cleaned
    o.optsClean = opts('jout-SW-T2').filter(t => /^(New|Used) App$/.test(t)).length;
    g('jwp-SW-T2').value = 'refurb'; onInlineWorkPartsChange('SW-T2'); o.optsRefurb = opts('jout-SW-T2').filter(t => /^(New|Used) App$/.test(t)).length;
    g('jwp-SW-T2').value = 'none'; onInlineWorkPartsChange('SW-T2'); o.optsNone = opts('jout-SW-T2').filter(t => /^(New|Used) App$/.test(t)).length;
    g('jout-SW-T2').value = 'exchange|REPLACING_APP_NOT_HERE|Used'; onInlineWorkPartsChange('SW-T2');
    o.legacy = g('jw-SW-T2').value; o.relabel = /Used App SN/.test(g('jcard-SW-T2').textContent) && !/Replacement App SN/.test(g('jcard-SW-T2').textContent);
    // no unit came in: Return Same Unit cannot go to Final QC
    const calls = []; window.api = async (a, p) => { calls.push(a); return null; };
    g('jw-SW-T1').value = 'CHECKED/CLEANED'; toasts.length = 0; await saveInlineUpdate('SW-T1', true); o.blocked = calls.length === 0 && /No unit came in/.test(toasts.join(' '));
    // Mark Handled
    const h = (extra, jobExtra) => { APP.data.service = jobExtra ? [job('SW-H', 'Zz Test Clinic', Object.assign({ app_sn: 'OP155S990031' }, jobExtra))] : []; return importantCanHandle(Object.assign({}, entry, { reason: 'HERE', app_sn: 'OP155S990031' }, extra)); };
    o.h = { working: h({}, { status: 'In Progress' }), qcNoTracking: h({}, { status: 'Shipped' }), tracked: h({}, { status: 'Shipped', tracking: '1ZTEST' }), pickup: h({ priority_set: 'Pickup' }, { status: 'In Progress' }), cart: h({ cart_tracking: 'CT1' }, null), nothing: h({}, null) };
    toasts.length = 0; calls.length = 0; APP.data.priorityAlerts = [Object.assign({}, entry, { reason: 'HERE' })]; APP.data.service = []; await resolveImportantSpreadsheetAlert('a1'); o.refused = calls.length === 0 && toasts.length === 1;
    // parts
    const now = new Date().toISOString();
    APP.data.service = [job('P1', 'c', { work_completed_at: now, parts_replaced: 'electode-replaced, electrode, motor, o-ring' }), job('P2', 'c', { work_completed_at: now, parts_replaced: 'motor, Electrode-Housing, no-problem-found' }), job('P3', 'c', { work_completed_at: now, parts_replaced: 'motor', voided: true })];
    o.parts = partCounts(partRows(APP.data.service, '2000-01-01', '2999-01-01')).map(x => x.name + ':' + x.n).join(',');
    renderLiveParts(); o.livePanel = document.getElementById('liveParts').textContent; renderKpiParts(); o.kpiPanel = document.getElementById('kpiPartsBody').textContent; o.periodTabs = document.querySelectorAll('#kpiPeriodTabs .ptab').length;
    o.periods = ['lastmonth', 'lastquarter', 'ytd', 'year', 'weeks12'].map(k => { const p = partPeriod(k, '2026-02-15'); return p.from + '..' + p.to; });
    // full shot count follows the App Type
    const sel = document.createElement('select'); sel.id = 'jt-Q'; sel.innerHTML = ['100 APP', '200 S APP', '350 S APP', '500 S APP', '1 MIL S APP'].map(x => '<option>' + x + '</option>').join(''); document.body.appendChild(sel);
    const mk = (id, v) => { const i = document.createElement('input'); i.id = id; i.value = v; i.dataset.unit = '#'; document.body.appendChild(i); return i; };
    const out = mk('jso-Q', ''), ref = mk('jref1116-Q', '');
    o.full = ['100 APP', '200 S APP', '350 S APP', '500 S APP', '1 MIL S APP'].map(t => { sel.value = t; return refFullValue('Q') + '/' + refFullLabel('Q'); });
    sel.value = '100 APP'; sel.dataset.prevType = '100 APP'; out.value = '100,000'; ref.value = '87,500'; sel.value = '200 S APP'; refFullRetype('Q', sel); o.retype = out.value + ' | ' + ref.value;
    // newest activity first; a shipped record above the stock record of the same day
    const hist = [{ id: 'stock', status: 'TRT Stock', created_at: '2026-11-20T15:00:00Z', work_completed_at: '2026-11-25T18:00:00Z' }, { id: 'shipped', status: 'Shipped', created_at: '2026-11-25T10:00:00Z', sent_out_at_raw: '2026-11-25T17:00:00Z' }, { id: 'old', status: 'Shipped', created_at: '2026-10-01T10:00:00Z', checked_in_at: '2026-10-01T10:00:00Z', confirmed_shipped_at: '2026-11-29T10:00:00Z' }];
    o.order = hist.sort(historyNewestFirst).map(x => x.id).join('>');
    // feedback
    let sent = null; sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : k === 'insert' ? (row) => { sent = row; return q; } : () => q }); return q; };
    await openFeedback(); document.getElementById('fbText').value = 'Test idea'; await submitFeedback(); o.fb = sent;
    buildNav(); o.fbNav = /Send Feedback/.test(document.getElementById('sidebarNav').textContent);
    return o;
  });
  const src = require('fs').readFileSync(file, 'utf8');
  ok(r.kind === 'New' && r.locked && r.outText === 'New App', 'a New Applicator job whose entry names a serial opens locked as New App (' + r.kind + ', ' + r.outText + ')');
  ok(r.follows === 'SW-T1' && !r.canAdd, 'the entry follows that job, so it is not offered again');
  ok(r.kindNoEntry === 'New', 'the job still knows it is New App without the entry');
  ok(r.optsClean === 2 && r.optsNone === 2 && r.optsRefurb === 0, 'New App and Used App are offered for None and Checked/Cleaned only');
  ok(r.legacy === 'REPLACEMENT FOR APP NOT HERE' && r.relabel, 'choosing one behaves as Replacement For App Not Here and renames the serial fields');
  ok(r.blocked, 'a job with no unit cannot be sent to Final QC as Return Same Unit');
  ok(!r.h.working && !r.h.qcNoTracking && !r.h.nothing && r.h.tracked && r.h.pickup && r.h.cart, 'Mark Handled needs tracking, a pickup or a cart tracking number ' + JSON.stringify(r.h));
  ok(r.refused, 'pressing it early changes nothing and says why');
  ok(r.parts === 'motor:2,o-ring:1', 'parts leave out electrode, no-problem-found and voided jobs: ' + r.parts);
  ok(/Most Used Parts/.test(r.livePanel) && /motor/.test(r.livePanel) && /Top 3 Parts per Technician/.test(r.kpiPanel) && /Tess/.test(r.kpiPanel) && r.periodTabs === 5, 'parts show on the Live Room and the KPI Dashboard with five periods');
  ok(JSON.stringify(r.periods.slice(0, 4)) === JSON.stringify(['2026-01-01..2026-01-31', '2025-10-01..2025-12-31', '2026-01-01..2026-02-15', '2025-02-16..2026-02-15']), 'last month, last quarter, year to date and past 12 months are right: ' + r.periods.join(' '));
  ok(r.full.join(' ') === '100,000/100k 200,000/200k 350,000/350k 500,000/500k 1,000,000/1000k', 'the full shot count follows the App Type: ' + r.full.join(' '));
  ok(r.retype === '200,000 | 87,500', 'changing App Type updates an automatic full value and leaves a typed one: ' + r.retype);
  ok(r.order === 'shipped>stock>old', 'newest activity is on top, shipped above the stock record: ' + r.order);
  ok(r.fb && r.fb.type === 'note' && r.fb.status === 'open' && /^Feedback: Test idea/.test(r.fb.title) && r.fbNav, 'feedback saves as a ticket and the menu has Send Feedback');
  ok(!/'Avg Wait On Carts'/.test(src), 'the Avg Wait On Carts tile is gone');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
