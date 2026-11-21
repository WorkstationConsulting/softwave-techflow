// Isaac's call 2026-10-21/22. Rules (real page; real accounts and rows; every server call STUBBED and recorded, nothing is written; optional argv[2] = page to test):
//  A  a Pending Final QC record that Final QC is not waiting on (a stock unit's own record whose replacement shipped, or one the board itself lists as "replacement already shipped") reads SHIPPED (replacement <tracking>) in the badge, the Client History label and the KPI tiles; every other Pending Final QC record still reads FINAL QC;
//  B  the row popup has the Provider Form link (https only) and, when a recharge sheet exists, the Recharge Record-PDF link; C the Move button is the blue primary button; D Needs Sorting rows show a bigger clinic name and who checked it in; "Checked in at intake (Name)";
//  E  notifications: older ones fold into "Older messages", unread ones never hide; F the Client History scroll bar is always visible;
//  G  Taylor's TRT Stock check-in asks "Has it already been replaced?" (Yes + serial, or No / N/A), logs it in its own list, never blocks the check-in, and no other button asks.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 5000");
  const bill = await q("select request_id, tracking_number from billing_entries where coalesce(voided,false)=false and tracking_number is not null");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, raw, bill }) => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.confirm = () => true;
    const taylor = users.find(u => u.name === 'Taylor');
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true;
    APP.session = { user_id: taylor.user_id, name: taylor.name, initials: taylor.initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const trk = Object.fromEntries(bill.map(x => [x.request_id, x.tracking_number]));
    APP.data.service = raw.map(x => { const m = mapServiceRow(x, {}); m.tracking = trk[x.request_id] || ''; return m; });   // the app merges billing tracking onto rows when it loads
    const rawBy = Object.fromEntries(raw.map(x => [x.request_id, x]));
    // ---- A
    const linkedShipped = new Set(raw.filter(o => o.outgoing_service_job_id && o.status === 'shipped' && rawBy[o.outgoing_service_job_id]).map(o => o.outgoing_service_job_id));
    const hidden = new Set(finalQcHiddenList(APP.data.service).map(h => h.r.request_id));
    out.A = { shipped: 0, finalQc: 0, bad: [] };
    for (const m of APP.data.service.filter(x => x.status === 'Pending Final QC')) {
      const expect = linkedShipped.has(m.request_id) || hidden.has(m.request_id);
      const badge = statusBadge(m.status, m).replace(/<[^>]+>/g, '').trim();
      if (expect) { out.A.shipped++; if (!/^SHIPPED \(REPLACEMENT /.test(badge)) out.A.bad.push([m.request_id, 'should read shipped', badge]); }
      else { out.A.finalQc++; if (badge !== 'FINAL QC') out.A.bad.push([m.request_id, 'must still read FINAL QC', badge]); }
    }
    const sw = APP.data.service.find(x => x.request_id === 'SW-3592');
    out.A.berner = sw ? statusBadge(sw.status, sw).replace(/<[^>]+>/g, '').trim() : '(SW-3592 not found)';
    out.A.label = sw ? finalQcShippedLabel(sw) : '';
    const days = [...new Set(APP.data.service.filter(x => !x.voided && x.work_completed_at).map(x => shopDayFromTs(x.work_completed_at)))].sort().slice(-8); out.A.kpiBad = [];
    for (const day of days) {
      document.getElementById('techActivityDate').value = day; renderTechActivity();
      const tiles = Object.fromEntries(Array.from(document.querySelectorAll('#techActivityTotals .kpi-mini')).map(t => [t.querySelector('.kpi-mini-l').textContent.trim(), Number(t.querySelector('.kpi-mini-v').textContent)]));
      const rows = APP.data.service.filter(x => !x.voided && x.work_completed_at && shopDayFromTs(x.work_completed_at) === day);
      const via = rows.filter(x => x.status === 'Pending Final QC' && finalQcShippedVia(x)).length;
      const through = rows.filter(x => x.status === 'Shipped').length + via, still = rows.filter(x => x.status === 'Pending Final QC').length - via;
      if (tiles['Through Final QC'] !== through || tiles['Still at Final QC'] !== still) out.A.kpiBad.push([day, tiles, { through, still }]);
    }
    let histLabel = null; try { if (sw) histLabel = historyFields(sw, APP.data.service).statusLabel; } catch (e) { histLabel = 'ERR ' + e.message; } out.A.histLabel = histLabel;
    // ---- B popup links
    const withLink = Object.assign({}, APP.data.service.find(x => x.request_id === 'SW-3592') || APP.data.service[0], { provider_form_link: 'https://softwavetrt.egnyte.com/navigate/file/abc' });
    const badLink = Object.assign({}, withLink, { provider_form_link: 'javascript:alert(1)' });
    out.B = { provider: /Provider Form[\s\S]*egnyte/.test(buildWorkDoneHtml(withLink)), noBadLink: !/javascript:/.test(buildWorkDoneHtml(badLink)) };
    const realFrom = sb.from;
    sb.from = (t) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: t === 'recharge_generations' ? [{ generated_at: '2026-10-21T15:00:00Z', pdf_url: 'https://example.test/sheet.pdf' }] : [], error: null }).then(res, rej); return () => ch; } }); return ch; };
    APP.data.service.push(Object.assign({}, withLink, { request_id: 'SW-B001' })); showWorkDoneDetails('SW-B001'); await new Promise(r => setTimeout(r, 300));
    out.B.pdf = !!document.getElementById('wdRechargeLink') && /sheet\.pdf/.test(document.getElementById('wdRechargeLink').innerHTML);
    document.getElementById('jobIntakeModal').classList.remove('show');
    // ---- C, D
    out.C = /btn-p/.test(document.querySelector('#unitEditModal button[onclick="moveUnitFromPanel()"]').className);
    const ns = mapServiceRow({ request_id: 'SW-N001', app_sn: 'OP155S99001', clinic_name: 'Northwestern Medicine', swid: 7, status: 'needs_sorting', work_done: '', app_type: '350 S APP', checked_in_at: new Date().toISOString(), voided: false, priority: '2-Day', checked_in_by: taylor.user_id, entry_source: 'check_in' }, {});
    APP.data.service = [ns]; renderCheckedInTriage(); const nsRow = document.querySelector('#triageBody .cascade-row'); const nameEl = nsRow && Array.from(nsRow.querySelectorAll('span')).find(x => x.textContent.trim() === 'Northwestern Medicine');
    out.D = { size: nameEl ? getComputedStyle(nameEl).fontSize : null, who: nsRow ? nsRow.textContent.includes('Checked in at intake (Taylor)') : false };
    // ---- E notifications
    const mine = (i, h) => ({ created_at: new Date(Date.now() - i * 3600e3).toISOString(), actor: users[1].user_id, action: 'Picked up a waiting replacement', detail: 'OP155S9' + i + ': from ' + taylor.name + ' to ' + users[1].name });
    APP.data.movementFeed = Array.from({ length: 12 }, (_, i) => mine(i + 1));
    try { localStorage.setItem('tf_movefeed_seen_' + taylor.user_id, new Date(Date.now() + 1000).toISOString()); } catch (e) {}
    renderMoveFeed(); const det = document.querySelector('#moveFeedList details'); out.E = { folded: !!det, olderText: det ? det.querySelector('summary').textContent.trim() : '', shownOutside: Array.from(document.querySelectorAll('#moveFeedList > div')).filter(d => !d.querySelector('[onclick*="toggleMoveFeedAll"]')).length };
    try { localStorage.removeItem('tf_movefeed_seen_' + taylor.user_id); } catch (e) {}
    renderMoveFeed(); out.E.allUnreadVisible = Array.from(document.querySelectorAll('#moveFeedList > div')).filter(d => !d.querySelector('[onclick*="toggleMoveFeedAll"]')).length;
    // ---- F
    const box = document.createElement('div'); box.className = 'hs-scroll'; document.body.appendChild(box); out.F = getComputedStyle(box).overflowX; box.remove();
    // ---- G
    const calls = [], inserts = []; let tableMissing = false;
    sb.from = (t) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: (t === 'clinic_replaced_stock' && tableMissing) ? { message: 'relation does not exist' } : null }).then(res, rej); return (...a) => { if (k === 'insert' && t === 'clinic_replaced_stock') inserts.push(a[0]); return ch; }; } }); return ch; };
    window.api = async (action, p) => { calls.push({ action, p }); return { request_id: 'SW-NEW1' }; }; window.refreshHistoryCatalogIfLoaded = () => {}; window.renderAdmin = () => {};
    const fill = () => { document.getElementById('ciSn').value = 'OP155S99111'; document.getElementById('ciType').value = '350 S APP'; document.getElementById('ciClinic').value = 'Acru Health'; };
    out.G = {};
    fill(); await submitCheckIn('rts'); out.G.askShown = document.getElementById('rtsReplacedModal').classList.contains('show'); out.G.callsBeforeAnswer = calls.length;
    rtsReplacedContinue(); out.G.needsPick = /Pick Yes/.test(toasts[toasts.length - 1] || '');
    document.getElementById('rtsReplYes').checked = true; document.getElementById('rtsReplSn').value = 'zz'; rtsReplacedContinue(); out.G.badSerialRefused = calls.length === 0 && /real serial/.test(toasts[toasts.length - 1] || '');
    document.getElementById('rtsReplSn').value = 'op155s99777'; rtsReplacedContinue(); await new Promise(r => setTimeout(r, 300));
    out.G.yes = { checkIn: calls.filter(c => c.action === 'check_in').length, insert: inserts[0] || null };
    calls.length = 0; inserts.length = 0; fill(); await submitCheckIn('rts'); document.getElementById('rtsReplNo').checked = true; rtsReplacedContinue(); await new Promise(r => setTimeout(r, 300));
    out.G.no = inserts[0] || null;
    calls.length = 0; inserts.length = 0; fill(); await submitCheckIn('rts'); rtsReplacedCancel(); out.G.cancel = { calls: calls.length, inserts: inserts.length };
    calls.length = 0; inserts.length = 0; fill(); document.getElementById('ciProviderLink').value = ''; await submitCheckIn('ready', true); out.G.other = { asked: document.getElementById('rtsReplacedModal').classList.contains('show'), inserts: inserts.length };
    tableMissing = true; toasts.length = 0; calls.length = 0; fill(); await submitCheckIn('rts'); document.getElementById('rtsReplNo').checked = true; rtsReplacedContinue(); await new Promise(r => setTimeout(r, 300));
    out.G.missing = { checkInStillDone: calls.some(c => c.action === 'check_in'), toast: toasts.find(t => /migration 87/.test(t)) || null };
    await renderReplacedStockTab(); out.G.tabMissing = document.getElementById('replacedStockBody').textContent.replace(/\s+/g, ' ').trim();
    tableMissing = false; sb.from = (t) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ received_from_clinic: 'Acru Health', received_serial: 'OP155S99111', replaced_by_serial: 'OP155S99777', created_by: taylor.user_id, created_at: new Date().toISOString() }], error: null }).then(res, rej); return () => ch; } }); return ch; };
    await renderReplacedStockTab(); out.G.tab = document.getElementById('replacedStockBody').textContent.replace(/\s+/g, ' ').trim();
    return out;
  }, { users, raw, bill });
  await b.close();
  ok(r.A.shipped > 30 && r.A.bad.length === 0, 'A: ' + r.A.shipped + ' Pending Final QC records whose replacement shipped read SHIPPED (replacement …); ' + r.A.finalQc + ' others still read FINAL QC ' + JSON.stringify(r.A.bad.slice(0, 3)));
  ok(/^SHIPPED \(REPLACEMENT 1Z1V30A30229973995\)/.test(r.A.berner), 'A: John\'s Berner record shows the replacement\'s tracking: "' + r.A.berner + '"');
  ok(/^Shipped \(replacement 1Z/.test(r.A.histLabel || ''), 'A: Client History status label: "' + r.A.histLabel + '"');
  ok(r.A.kpiBad.length === 0, 'A: Through / Still at Final QC tiles match on 8 shop days ' + JSON.stringify(r.A.kpiBad.slice(0, 1)));
  ok(r.B.provider && r.B.noBadLink && r.B.pdf, 'B: the popup shows the Provider Form link (https only) and the Recharge Record-PDF link ' + JSON.stringify(r.B));
  ok(r.C, 'C: the Move button is the blue primary button');
  ok(r.D.size === '13px' && r.D.who, 'D: Needs Sorting shows a bigger clinic name (' + r.D.size + ') and "Checked in at intake (Taylor)"');
  ok(r.E.folded && /Older messages \(6\)/.test(r.E.olderText) && r.E.shownOutside === 6 && r.E.allUnreadVisible === 12, 'E: 12 messages: 6 shown + "' + r.E.olderText + '"; with all unread, none are hidden (' + r.E.allUnreadVisible + ')');
  ok(r.F === 'scroll', 'F: the Client History scroll bar is always visible (overflow-x: ' + r.F + ')');
  ok(r.G.askShown && r.G.callsBeforeAnswer === 0 && r.G.needsPick && r.G.badSerialRefused, 'G: the TRT Stock button asks first, writes nothing until answered, needs a choice and a real serial');
  ok(r.G.yes.checkIn === 1 && r.G.yes.insert && r.G.yes.insert.replaced_by_serial === 'OP155S99777' && r.G.yes.insert.received_from_clinic === 'Acru Health' && r.G.yes.insert.received_serial === 'OP155S99111', 'G: Yes + serial: the check-in happens and the list gets the row ' + JSON.stringify(r.G.yes.insert));
  ok(r.G.no && r.G.no.replaced_by_serial === 'N/A', 'G: No / N/A is logged as N/A');
  ok(r.G.cancel.calls === 0 && r.G.cancel.inserts === 0, 'G: Cancel does nothing');
  ok(!r.G.other.asked && r.G.other.inserts === 0, 'G: the other check-in buttons never ask');
  ok(r.G.missing.checkInStillDone && !!r.G.missing.toast, 'G: if the list table is not set up, the check-in still happens and says why: "' + (r.G.missing.toast || '') + '"');
  ok(/migration 87/.test(r.G.tabMissing) && !/OP155S99111/.test(r.G.tab), 'G: the tab explains a missing table, and (Isaac 2026-11-21) lists only units still waiting, not one whose original serial is already received');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
