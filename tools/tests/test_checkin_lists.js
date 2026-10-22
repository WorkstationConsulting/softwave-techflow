// Isaac 2026-10-21. Rules:
//  (1) the pencil on a Ready Queue row sits in the same group as Grab (right side), not alone under the text; the intake desk gets Edit instead;
//  (2) "Checked in" says how: "Checked in at intake", or "Checked in by technician (Name)" for an Ad-Hoc entry; asserted on real rows against the real account names;
//  (3) rows in Needs Sorting / Out of Order / Credit Hold / My Check-Ins / Held Units open the intake details when clicked, the pencil opens the edit panel instead (never both), and Needs Sorting rows have a pencil;
//  (4) a Provider Form Link (one per unit, https only) can be added at Check-In and in the edit panel; it reaches the saved row, and a panel save writes it only when it changed.
// Real page, real accounts and rows; every server call is STUBBED and recorded (nothing is written). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const real = await q("select * from service_requests where coalesce(voided,false)=false and checked_in_by is not null order by checked_in_at desc limit 300");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, real }) => {
    const out = {}; const calls = [], writes = []; window.toast = (m) => (out.lastToast = String(m)); window.confirm = () => true;
    const taylor = users.find(u => u.name === 'Taylor'), isaac = users.find(u => u.name === 'Isaac');
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true;
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const mk = (id, status, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: 'Test Clinic', doctor_name: 'Dr J', swid: 77001, status, work_done: 'REPAIR', app_type: '350 S APP', checked_in_at: new Date().toISOString(), voided: false, priority: '2-Day', checked_in_by: taylor.user_id }, extra || {}), {});
    APP.data.service = [mk('SW-L001', 'checked_in'), mk('SW-L002', 'needs_sorting'), mk('SW-L003', 'out_of_order'), mk('SW-L004', 'credit_hold'), mk('SW-L005', 'stocked', { clinic_name: 'TRT Stock' })];
    sb.from = (table) => { const rec = { table }; const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'SW-L002' }], error: null }).then(res, rej); return (...a) => { if (['insert', 'update', 'upsert'].includes(k)) { rec.op = k; rec.payload = a[0]; writes.push(rec); } return ch; }; } }); return ch; };
    window.refreshServiceData = async () => {}; window.refreshCustomersData = async () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    as(isaac); buildNav();
    // ---- (1) Ready Queue pencil placement
    const rq = () => { readyQueueCache = [APP.data.service[0]]; setSub(document.getElementById('stabReady'), 'sub-ready'); renderReadyQueueBody(); const row = document.querySelector('#readyList .ready-row'); const pen = row && row.querySelector('[aria-label="Edit unit details"]'); const grab = row && row.querySelector('.grab-btn'); return { pencil: !!pen, sameGroupAsGrab: !!(pen && grab && pen.parentElement === grab.parentElement), grabLabel: grab ? grab.textContent.trim() : '', pencilInBody: !!(pen && pen.closest('.rr-body')) }; };
    out.rqAdmin = rq(); as(taylor); out.rqTaylor = rq(); as(isaac);
    // ---- (2) checked in by
    out.checkedIn = {};
    out.checkedIn.intake = checkedInByText({ entry_source: 'check_in', checked_in_by: taylor.user_id });
    out.checkedIn.tech = checkedInByText({ entry_source: 'ad_hoc', checked_in_by: users.find(u => u.role === 'tech' && u.active).user_id });
    out.checkedIn.techName = users.find(u => u.role === 'tech' && u.active).name;
    out.checkedIn.bad = [];
    for (const row of real) {
      const m = mapServiceRow(row, {}); const t = checkedInByText(m); const name = (users.find(u => u.user_id === row.checked_in_by) || {}).name;
      const expect = row.entry_source === 'ad_hoc' ? 'Checked in by technician' + (name ? ' (' + name + ')' : '') : 'Checked in at intake' + (name ? ' (' + name + ')' : '');
      if (t.replace(/&#39;/g, "'") !== expect) out.checkedIn.bad.push([row.app_sn, t, expect]);
    }
    out.checkedIn.n = real.length;
    out.timeline = renderTimelineEvent(Object.assign({ _kind: 'checkin', status: 'Checked In' }, APP.data.service[0], { entry_source: 'ad_hoc', checked_in_by: users.find(u => u.role === 'tech' && u.active).user_id })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    out.intakeHtml = buildJobIntakeHtml(Object.assign({}, APP.data.service[0], { entry_source: 'check_in' })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    // ---- (3) clickable rows, pencils
    const modal = (id) => document.getElementById(id).classList.contains('show'), closeAll = () => ['jobIntakeModal', 'unitEditModal'].forEach(id => document.getElementById(id).classList.remove('show'));
    const check = (name, rowSel, render) => { render(); const row = document.querySelector(rowSel); const res = { rowFound: !!row }; if (!row) return res; closeAll(); row.click(); res.rowOpensDetails = modal('jobIntakeModal') && !modal('unitEditModal'); closeAll(); const pen = row.querySelector('[aria-label="Edit unit details"]'); res.hasPencil = !!pen; if (pen) { pen.click(); res.pencilOpensPanel = modal('unitEditModal') && !modal('jobIntakeModal'); } closeAll(); return res; };
    out.lists = {};
    out.lists.needsSorting = check('ns', '#triageBody .cascade-row', () => { APP.data.service = [mk('SW-L002', 'needs_sorting')]; renderCheckedInTriage(); });
    out.lists.outOfOrder = check('ooo', '#outOfOrderBody tr', () => { APP.data.service = [mk('SW-L003', 'out_of_order')]; renderOutOfOrder(); });
    out.lists.creditHold = check('ch', '#creditHoldBody tr', () => { APP.data.service = [mk('SW-L004', 'credit_hold')]; renderCreditHoldTab(); });
    out.lists.myCheckIns = check('mc', '#myCheckInsBody .ready-row', () => { APP.data.service = [mk('SW-L002', 'needs_sorting', { checked_in_by: isaac.user_id })]; document.getElementById('myCheckInsDate').value = nyDateFromTs(new Date().toISOString()); renderMyCheckIns(); });
    // ---- (4) provider link at Check-In
    APP.data.service = [mk('SW-L001', 'checked_in')];
    const realApi = window.api; const calls2 = []; window.api = async (action, p) => { calls2.push({ action, p }); return { request_id: 'SW-NEW' }; };
    window.refreshHistoryCatalogIfLoaded = () => {}; window.renderAdmin = () => {};
    const ciRts = async () => { await submitCheckIn('rts', true); if (document.getElementById('rtsReplacedModal').classList.contains('show')) { document.getElementById('rtsReplNo').checked = true; rtsReplacedContinue(); await new Promise(r => setTimeout(r, 250)); } };   // the TRT Stock button now asks first (Isaac 2026-10-22)
    const fill = (link) => { document.getElementById('ciSn').value = 'OP155S99111'; document.getElementById('ciType').value = '350 S APP'; document.getElementById('ciClinic').value = 'Acru Health'; document.getElementById('ciProviderLink').value = link; };
    fill('not a link'); calls2.length = 0; await ciRts(); out.badLinkCalls = calls2.length; out.badLinkToast = out.lastToast;
    fill('https://softwavetrt.egnyte.com/navigate/file/abc'); calls2.length = 0; await ciRts();
    const ci = calls2.find(c => c.action === 'check_in'); out.goodLink = ci ? ci.p.provider_form_link : null; out.cleared = document.getElementById('ciProviderLink').value === '';
    fill(''); calls2.length = 0; await ciRts(); out.noLink = (calls2.find(c => c.action === 'check_in') || { p: {} }).p.provider_form_link;
    window.api = realApi;   // back to the real api for the server insert
    writes.length = 0; await api('check_in', { app_sn: 'OP155S99222', swid: '', clinic: 'Acru Health', app_type: '350 S APP', doctor: '', email: '', priority: '2-Day', cartridges: '', shock_reported: '', notes: '', created_by: 'Taylor', dest: 'rts', provider_form_link: 'https://softwavetrt.egnyte.com/navigate/file/xyz' });
    const ins = writes.find(w => w.table === 'service_requests' && w.op === 'insert'); const row0 = ins ? (Array.isArray(ins.payload) ? ins.payload[0] : ins.payload) : null; out.serverLink = row0 ? row0.provider_form_link : 'no insert';
    writes.length = 0; await api('check_in', { app_sn: 'OP155S99223', swid: '', clinic: 'X', app_type: '350 S APP', doctor: '', email: '', priority: '2-Day', cartridges: '', shock_reported: '', notes: '', created_by: 'Taylor', dest: 'rts' });
    const ins2 = writes.find(w => w.table === 'service_requests' && w.op === 'insert'); const row1 = ins2 ? (Array.isArray(ins2.payload) ? ins2.payload[0] : ins2.payload) : null; out.serverNoLink = row1 ? row1.provider_form_link : 'no insert';
    // ---- the edit panel
    APP.data.service = [mk('SW-L002', 'needs_sorting', { provider_form_link: 'https://old.example/a' })]; as(taylor);
    openUnitEdit('SW-L002'); out.panelPrefill = document.getElementById('ueProvider').value;
    writes.length = 0; await saveUnitEdit(); out.panelUnchanged = (writes.find(w => w.table === 'service_requests') || { payload: {} }).payload;
    openUnitEdit('SW-L002'); document.getElementById('ueProvider').value = 'ftp://nope'; writes.length = 0; await saveUnitEdit(); out.panelBadWrites = writes.length;
    openUnitEdit('SW-L002'); document.getElementById('ueProvider').value = 'https://new.example/b'; writes.length = 0; await saveUnitEdit(); out.panelChanged = (writes.find(w => w.table === 'service_requests') || { payload: {} }).payload;
    return out;
  }, { users, real });
  await b.close();
  ok(r.rqAdmin.pencil && r.rqAdmin.sameGroupAsGrab && !r.rqAdmin.pencilInBody, 'Ready Queue: the pencil sits in the same group as Grab, not alone under the text ' + JSON.stringify(r.rqAdmin));
  ok(r.rqTaylor.grabLabel.startsWith('Edit') && !r.rqTaylor.pencil, 'the intake desk gets "Edit" and no loose pencil: ' + r.rqTaylor.grabLabel);
  ok(r.checkedIn.intake === 'Checked in at intake (Taylor)' && r.checkedIn.tech === 'Checked in by technician (' + r.checkedIn.techName + ')', 'wording: "' + r.checkedIn.intake + '" / "' + r.checkedIn.tech + '"');
  ok(r.checkedIn.n > 50 && r.checkedIn.bad.length === 0, 'checked ' + r.checkedIn.n + ' real units: intake vs technician and the right name every time ' + JSON.stringify(r.checkedIn.bad.slice(0, 3)));
  ok(/Checked in by technician \(/.test(r.timeline), 'the Client History timeline shows it on the check-in entry');
  ok(/Checked in at intake/.test(r.intakeHtml), 'the intake details show it');
  for (const [k, v] of Object.entries(r.lists)) ok(v.rowFound && v.rowOpensDetails && v.hasPencil && v.pencilOpensPanel, k + ': clicking the row opens the details, the pencil opens the edit panel (not both) ' + JSON.stringify(v));
  ok(r.badLinkCalls === 0 && /https:\/\//.test(r.badLinkToast || ''), 'a link that is not https:// is refused with no save: "' + r.badLinkToast + '"');
  ok(r.goodLink === 'https://softwavetrt.egnyte.com/navigate/file/abc' && r.cleared, 'a good link is sent with the check-in and the box clears');
  ok(r.noLink === '', 'no link typed: an empty value is sent');
  ok(r.serverLink === 'https://softwavetrt.egnyte.com/navigate/file/xyz' && r.serverNoLink === null, 'the saved row carries the link, and is null when none was given');
  ok(r.panelPrefill === 'https://old.example/a' && !('provider_form_link' in r.panelUnchanged), 'the edit panel shows the saved link and does not rewrite it when unchanged');
  ok(r.panelBadWrites === 0, 'the edit panel refuses a link that is not https://');
  ok(r.panelChanged.provider_form_link === 'https://new.example/b', 'a changed link is saved: ' + r.panelChanged.provider_form_link);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
