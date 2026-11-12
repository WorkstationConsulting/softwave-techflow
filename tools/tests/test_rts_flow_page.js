// The whole Return to Stock flow in the REAL page (run it on the source or on the patched production file): press TRT Stock on the check-in form, answer "already replaced?", see the section under the form,
// add the counts and link, and bill. Every database call is a recording stub, so nothing is written. Usage: node tools/tests/test_rts_flow_page.js [path-to-index.html]
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m));
    const confirms = []; let confirmAnswer = true; window.confirm = (m) => { confirms.push(String(m)); return confirmAnswer; };
    const users = [{ user_id: 'u-tay', name: 'Taylor', initials: 'TA', role: 'tech', active: true, color_index: 0 }, { user_id: 'u-isaac', name: 'Isaac', initials: 'IS', role: 'admin', active: true, color_index: 1 }];
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true; APP.data.service = [];
    APP.session = { user_id: 'u-tay', name: 'Taylor', initials: 'TA', role: 'tech', colorIdx: 0 }; (APP.data.users.find(u => u.user_id === APP.session.user_id) || {}).can_triage_ready_queue = true; // Return to Stock is the check-in desk only: run as that account
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    // ---- recording database stub
    const rec = { inserts: [], updates: [], audits: [] }; const held = {}; const billing = []; const replaced = [];
    sb.from = (t) => { const st = { t, op: 'select', filters: [] }; const c = {
      select() { return c; }, insert(row) { st.op = 'insert'; st.row = row; return c; }, update(p) { st.op = 'update'; st.patch = p; return c; },
      eq(col, v) { st.filters.push([col, v]); return c; }, in(col, v) { st.filters.push([col, v, 'in']); return c; }, limit() { return c; }, range() { return c; }, order() { return c; }, maybeSingle() { return Promise.resolve({ data: null, error: null }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); } };
      function run() {
        if (st.op === 'insert') { rec.inserts.push({ t, row: st.row }); if (t === 'clinic_replaced_stock') replaced.push(st.row); if (t === 'audit_log') rec.audits.push(st.row); return { data: [st.row], error: null }; }
        if (st.op === 'update') { rec.updates.push({ t, patch: st.patch, filters: st.filters }); const id = (st.filters.find(f => f[0] === 'request_id') || [])[1]; const row = APP.data.service.find(r => r.request_id === id); if (row) { if ('billing_hold' in st.patch) row.billing_hold = st.patch.billing_hold; if ('provider_form_link' in st.patch) row.provider_form_link = st.patch.provider_form_link; if ('actual_shock_count' in st.patch) row.shock_actual = st.patch.actual_shock_count; if ('customer_reported_shock' in st.patch) row.shock_reported = st.patch.customer_reported_shock; if (st.patch.billing_hold === false) billing.push({ request_id: id }); return { data: [{ request_id: id }], error: null }; } return { data: [], error: null }; }
        if (t === 'billing_entries') { const f = st.filters.find(x => x[0] === 'request_id'); const ids = f ? (f[2] === 'in' ? f[1] : [f[1]]) : []; return { data: billing.filter(b => ids.includes(b.request_id)), error: null }; }
        if (t === 'clinic_replaced_stock') { const f = st.filters.find(x => x[0] === 'request_id'); const ids = f ? (f[2] === 'in' ? f[1] : [f[1]]) : []; return { data: replaced.filter(r => ids.includes(r.request_id)), error: null }; }
        if (t === 'service_requests') return { data: [], error: null };   // the hold probe: the column exists
        return { data: [], error: null, count: 0 };
      }
      return c; };
    sb.rpc = () => ({ then(res) { res({ data: [], error: null }); } });
    window.refreshOperationalData = async () => {}; window.refreshServiceData = async () => {};
    // ---- the check-in call: record it and hand back the row the real server would create
    let checkInParams = null;
    window.api = async (action, p) => {
      if (action !== 'check_in') return [];
      checkInParams = p;
      const row = mapServiceRow({ request_id: 'SW-9501', app_sn: p.app_sn, swid: 0, clinic_name: 'TRT Stock', doctor_name: p.doctor || null, app_type: p.app_type || '500 S APP', status: 'stocked', checked_in_at: new Date().toISOString(), checked_in_by: 'u-tay', work_done: 'RETURN TO STOCK', check_in_notes: 'Came from ' + p.clinic, tech_notes: 'Came from ' + p.clinic, customer_reported_shock: p.shock_reported || null, billing_hold: !!p.hold_billing, voided: false, created_at: new Date().toISOString() }, {});
      APP.data.service.unshift(row); return row;
    };
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    // ---- 1. the check-in form: TRT Stock button
    out.hasContainers = !!document.getElementById('rtsInlineAdmin') && !!document.getElementById('rtsInlineMw');
    out.hasPromptModal = !!document.getElementById('rtsReplacedModal');
    set('ciSn', 'OP155S999001'); set('ciClinic', 'ZZ TEST - DO NOT BILL'); set('ciDoctor', 'Dr Test'); set('ciShock', '170000');
    submitCheckIn('rts'); await new Promise(r => setTimeout(r, 200));
    out.promptOpen = document.getElementById('rtsReplacedModal').classList.contains('show');
    out.apiNotCalledYet = checkInParams === null;
    document.getElementById('rtsReplYes').checked = true; document.getElementById('rtsReplSnWrap').style.display = ''; set('rtsReplSn', 'OP155S999099');
    out.clinicPrefilled = document.getElementById('rtsReplClinic').value;
    rtsReplacedContinue(); await new Promise(r => setTimeout(r, 900));
    out.checkInParams = checkInParams && { dest: checkInParams.dest, hold: checkInParams.hold_billing, sn: checkInParams.app_sn, doctor: checkInParams.doctor };
    out.replacedRow = replaced[0] || null;
    // ---- 2. the section under the form
    const A = document.getElementById('rtsInlineAdmin').innerHTML;
    out.section = { shown: /Return to Stock/.test(A), serial: /OP155S999001/.test(A), clinic: /ZZ TEST - DO NOT BILL/.test(A), doctor: /Dr Test/.test(A), replacement: /OP155S999099/.test(A), reported: /id="rtsqA-SW-9501" value="170000"/.test(A), actualBox: /Actual shock count \*/.test(A), reportedLabel: /Reported shock count \(optional\)/.test(A), buttons: ['Bill later', 'Save link', 'Return to stock and bill'].every(x => A.includes('>' + x + '<')), dateSelect: /<select/.test(A), notModal: !document.getElementById('rtsBoxModal') };
    // ---- 3. billing needs the actual count; bill later asks first; then bill
    const q = (sel) => document.getElementById(sel);
    toasts.length = 0; confirms.length = 0;
    q('rtsiA-SW-9501').value = 'https://example.com/test-sheet';
    await rtsBill('SW-9501', 'rtsiA-SW-9501', 'rtssA-SW-9501', 'rtsqA-SW-9501');
    out.noActual = { toast: toasts.join(' '), asked: confirms.length, updates: rec.updates.length };
    confirmAnswer = false; confirms.length = 0; await rtsInlineLater('SW-9501');
    out.laterNo = { asked: confirms.length, text: confirms[0] || '', still: /OP155S999001/.test(document.getElementById('rtsInlineAdmin').innerHTML) };
    confirmAnswer = true; confirms.length = 0; await rtsInlineLater('SW-9501');
    out.laterYes = { hidden: !/OP155S999001/.test(document.getElementById('rtsInlineAdmin').innerHTML), updates: rec.updates.length };
    await openRtsBillBox('SW-9501');
    q('rtssA-SW-9501').value = '168500'; q('rtsiA-SW-9501').value = 'https://example.com/test-sheet'; confirmAnswer = false; confirms.length = 0;
    await rtsBill('SW-9501', 'rtsiA-SW-9501', 'rtssA-SW-9501', 'rtsqA-SW-9501');
    out.billNo = { asked: confirms.length, text: confirms[0] || '', updates: rec.updates.length };
    confirmAnswer = true; confirms.length = 0;
    await rtsBill('SW-9501', 'rtsiA-SW-9501', 'rtssA-SW-9501', 'rtsqA-SW-9501');
    const u = rec.updates[rec.updates.length - 1];
    out.billYes = { patch: u && u.patch, once: billing.length, empty: /Nothing is waiting/.test(document.getElementById('rtsInlineAdmin').innerHTML), audit: rec.audits.some(a => a.action === 'Returned to stock and billed') };
    // ---- 4. the Outcome list and the lookup helpers
    const sel = document.getElementById('quOutcome'); out.outcomeStatic = sel ? [...sel.options].map(o => o.value) : [];
    out.outcomeFn = outcomeOptionsHtml('', false).match(/value="([^"]*)"/g).map(x => x.slice(7, -1));
    out.exportClinic = accountingRowFields(mapServiceRow({ request_id: 'SW-9501', app_sn: 'OP155S999001', swid: 0, clinic_name: 'TRT Stock', doctor_name: 'Dr Test', app_type: '500 S APP', status: 'stocked', work_done: 'RETURN TO STOCK', check_in_notes: 'Came from ZZ TEST - DO NOT BILL', checked_in_at: '2026-11-02T10:00:00Z', created_at: '2026-11-02T10:00:00Z', voided: false, customer_reported_shock: '170000', actual_shock_count: '168500' }, {}));
    // ---- 5. the other check-in buttons are untouched: no prompt, no billing hold
    checkInParams = null; document.getElementById('rtsReplacedModal').classList.remove('show');
    set('ciSn', 'OP155S999002'); set('ciClinic', 'ZZ TEST - DO NOT BILL'); set('ciDoctor', 'Dr Test'); set('ciEmail', 'test@example.com'); set('ciType', '500 S APP');
    await submitCheckIn('ready'); await new Promise(r => setTimeout(r, 300));
    out.ready = { promptOpen: document.getElementById('rtsReplacedModal').classList.contains('show'), params: checkInParams && { dest: checkInParams.dest, hold: checkInParams.hold_billing } };
    return out;
  });
  await b.close();
  ok(R.hasContainers && R.hasPromptModal, 'the page has the two check-in containers and the "already replaced?" window');
  ok(R.promptOpen && R.apiNotCalledYet, 'pressing TRT Stock opens the "Has it already been replaced?" window first and checks nothing in yet');
  ok(R.clinicPrefilled === 'ZZ TEST - DO NOT BILL', 'the window\'s Clinic name starts as the clinic typed on the form (' + R.clinicPrefilled + ')');
  ok(R.checkInParams && R.checkInParams.dest === 'rts' && R.checkInParams.hold === true && R.checkInParams.sn === 'OP155S999001' && R.checkInParams.doctor === 'Dr Test', 'Continue checks the unit in as TRT Stock and asks for the billing hold: ' + JSON.stringify(R.checkInParams));
  ok(R.replacedRow && R.replacedRow.replaced_by_serial === 'OP155S999099' && R.replacedRow.request_id === 'SW-9501', 'the "already replaced" answer is saved against the unit: ' + JSON.stringify(R.replacedRow));
  const S = R.section; ok(S.shown && S.serial && S.clinic && S.doctor && S.replacement, 'the section appears under the form with the serial, clinic name, doctor and the replacement answer: ' + JSON.stringify(S));
  ok(S.reported && S.reportedLabel && S.actualBox, 'it has "Reported shock count (optional)" filled with the check-in value, and "Actual shock count *"');
  ok(S.buttons && S.dateSelect && S.notModal, 'it has the three buttons and the date drop-down, and it is not a pop-up');
  ok(/actual shock count first/.test(R.noActual.toast) && R.noActual.asked === 0 && R.noActual.updates === 0, 'the blue button refuses without the actual shock count and asks nothing: ' + JSON.stringify(R.noActual));
  ok(R.laterNo.asked === 1 && /Bill later\?/.test(R.laterNo.text) && R.laterNo.still, 'Bill later asks first, and answering No leaves the unit in place');
  ok(R.laterYes.hidden && R.laterYes.updates === 0, 'answering Yes hides it from the section and changes nothing in the database');
  ok(R.billNo.asked === 1 && /link is attached/.test(R.billNo.text) && /Actual shock count: 168500/.test(R.billNo.text) && R.billNo.updates === 0, 'the blue button asks before billing and says what is attached; answering No bills nothing: ' + R.billNo.text.replace(/\n/g, ' / '));
  const P = R.billYes.patch || {}; ok(P.billing_hold === false && P.actual_shock_count === '168500' && P.provider_form_link === 'https://example.com/test-sheet' && R.billYes.once === 1 && R.billYes.audit, 'answering Yes releases the hold once, in one update with the actual count and the link, and records it: ' + JSON.stringify(P));
  ok(R.billYes.empty, 'the section is empty again afterwards');
  ok(!R.outcomeStatic.includes('to_stock|HERE') && !R.outcomeStatic.includes('to_mts|HERE') && !R.outcomeFn.includes('to_stock|HERE') && !R.outcomeFn.includes('to_mts|HERE') && R.outcomeFn.includes('scrap_ooo|HERE'), 'the Outcome list no longer offers Return to TRT Stock or Send to MTS and keeps the rest: ' + R.outcomeFn.join(', '));
  ok(R.exportClinic.clinic === 'ZZ TEST - DO NOT BILL' && R.exportClinic.doctor === 'Dr Test', 'the accounting export row shows the clinic it came from and the doctor: ' + R.exportClinic.clinic + ' / ' + R.exportClinic.doctor);
  ok(R.ready.params && R.ready.params.dest === 'ready' && R.ready.params.hold === false && !R.ready.promptOpen, 'the ordinary "Check In + Mark Ready" button is unchanged: it asks nothing and does not hold billing: ' + JSON.stringify(R.ready));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
