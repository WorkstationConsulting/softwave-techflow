// Waiting on carts (Isaac 2026-10-05), in a real browser. Database writes are STUBBED (nothing is written).
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, process.env.CARTS_FILE || '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 700`);
  const b = await chromium.launch({ executablePath: EXE });
  const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2200);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  await pg.evaluate(() => { window.cartsSendOn = () => true; });   // these tests cover the Waiting on Carts button itself, which is switched off in the app for now (see test_carts_off.js)
  await pg.evaluate(([users, raw]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {})); buildNav();
    const fake = mapServiceRow({ request_id: 'SW-ZZ1', app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'in_progress', technician: me.user_id,
      work_done: 'CHECKED/CLEANED', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {});
    fake.technician = 'Isaac'; APP.data.service.unshift(fake);
    APP.data.workTypes = [...new Set(['REFURB','REPAIR','REPAIR-REFURB','RETURN TO STOCK','REPLACEMENT','CHECKED/CLEANED'])];
    window.__calls = []; window.__toasts = [];
    window.toast = (m) => window.__toasts.push(m);
    window.openNoProviderFormConfirm = (a, b2, cb) => cb();
    goTo('mywork');
  }, [users, raw]);

  // 1. the button is hidden until the migration is in, and shown below Transfer to Final QC after
  await pg.evaluate(() => { APP.cartsReady = false; renderActiveJobs(); });
  const hiddenBefore = await pg.evaluate(() => { const e = document.getElementById('jcarts-SW-ZZ1'); return !e || e.style.display === 'none'; });
  ok(hiddenBefore, 'before migration 85 the new button is not shown (nothing changes for staff)');
  await pg.evaluate(() => { APP.cartsReady = true; renderActiveJobs(); });
  const shown = await pg.evaluate(() => { const e = document.getElementById('jcarts-SW-ZZ1'), d = document.getElementById('jdone-SW-ZZ1'); return { vis: !!e && e.style.display !== 'none', txt: e && e.textContent.trim(), below: !!(e && d && (d.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)), above: !!(e && d && (e.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING)), done: d && d.textContent.trim() }; });
  ok(shown.vis && shown.txt === 'Service completed: waiting on carts', 'button reads "Service completed: waiting on carts" (got: ' + shown.txt + ', transfer button: ' + shown.done + ')');
  ok(shown.above && !shown.below, 'it sits ABOVE the Transfer to Final QC button (Isaac 2026-11-06: waiting on top in green, Final QC transfer below in red)');

  // 2. confirm modal: Cancel does nothing, OK saves with the new status
  const fill = () => pg.evaluate(() => { window.__calls.length = 0; window.__toasts.length = 0; window.api = async (name, p) => { window.__calls.push([name, JSON.parse(JSON.stringify(p || {}))]); return name === 'list_ready_queue' ? [] : { status: 'ok', request_id: p && p.request_id }; };
    document.getElementById('jw-SW-ZZ1').value = 'CHECKED/CLEANED'; const jt = document.getElementById('jt-SW-ZZ1'); jt.value = [...jt.options].map(o => o.value).find(v => v) || ''; });
  await fill();
  let confirmText = '';
  await pg.evaluate(() => { window.__confirmAnswer = false; window.confirm = (m) => { window.__confirmText = m; return window.__confirmAnswer; }; });
  await pg.evaluate(() => confirmWaitingOnCarts('SW-ZZ1')); await pg.waitForTimeout(300);
  confirmText = await pg.evaluate(() => window.__confirmText);
  ok(/waiting on carts/i.test(confirmText) && /Waiting on Carts tab when fulfilled/i.test(confirmText), 'confirm message: ' + JSON.stringify(confirmText));
  ok((await pg.evaluate(() => window.__calls.filter(c => c[0] === 'update_status').length)) === 0, 'Cancel saves nothing');
  await pg.evaluate(() => { window.__confirmAnswer = true; });
  await pg.evaluate(() => confirmWaitingOnCarts('SW-ZZ1')); await pg.waitForTimeout(500);
  const upd = await pg.evaluate(() => window.__calls.find(c => c[0] === 'update_status'));
  ok(upd && upd[1].status === 'Waiting for Carts', 'OK saves the job with status "Waiting for Carts" (got: ' + (upd && upd[1].status) + ' | toasts: ' + JSON.stringify(await pg.evaluate(() => window.__toasts)) + ')');
  // a normal Transfer still goes to Final QC
  await fill();
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(400);
  const upd2 = await pg.evaluate(() => window.__calls.find(c => c[0] === 'update_status'));
  ok(upd2 && upd2[1].status === 'Done', 'the normal Transfer to Final QC still sends status Done (got: ' + (upd2 && upd2[1].status) + ')');

  // 3. server side: what update_status and release_carts write (stubbed database)
  const writes = await pg.evaluate(async () => {
    const out = []; const orig = sb.from;
    sb.from = (tb) => { const o = { _tb: tb, _op: null, _payload: null, _f: [] };
      const chain = new Proxy({}, { get(_, k) { if (k === 'then') return (res) => Promise.resolve({ data: o._op ? [{ request_id: 'SW-ZZ1', app_sn: 'OP155S990001', waiting_carts_at: '2026-10-01T17:00:00Z' }] : [], error: null }).then(res);
        return (...a) => { if (['update', 'insert', 'upsert'].includes(k)) { o._op = k; o._payload = a[0]; } else o._f.push([k, a]); if (k === 'select' || k === 'update') { out.push(o); } return chain; }; } });
      return chain; };
    window.api = window.__realApi || window.api;
    return out;
  });
  void writes;
  // use the real api(): reload the page-level function from source
  await pg.reload({ waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const res = await pg.evaluate(async ([users, raw]) => {
    window.cartsSendOn = () => true;   // the page was reloaded: switch it on again to test the database call itself (the real app has it off, see test_nov19_carts_closed.js)
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    APP.data.service = raw.map(r => mapServiceRow(r, {}));
    const cap = []; window.toast = () => {};
    const row = (extra) => ({ request_id: 'SW-ZZ1', app_sn: 'OP155S990001', waiting_carts_at: '2026-10-01T17:00:00Z', ...extra });
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, f: [] }; cap.push(rec);
      const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: rec.op ? [row({})] : [], error: null }).then(res, rej);
        return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } else rec.f.push([k, a]); return chain; }; } });
      return chain; };
    window.refreshServiceData = async () => {};
    await api('update_status', { request_id: 'SW-ZZ1', status: 'Waiting for Carts', work_done: 'CHECKED/CLEANED' });
    const w = cap.find(c => c.tb === 'service_requests' && c.op === 'update');
    const waitPatch = w && w.payload;
    cap.length = 0;
    await api('release_carts', { request_ids: ['SW-ZZ1'] });
    const r = cap.find(c => c.tb === 'service_requests' && c.op === 'update');
    const audit = cap.find(c => c.tb === 'audit_log');
    return { waitPatch, rel: r && { payload: r.payload, f: r.f.map(x => x[0] + ':' + JSON.stringify(x[1])) }, audit: audit && audit.payload };
  }, [users, raw]);
  const wp = res.waitPatch || {};
  ok(wp.status === 'waiting_carts' && !!wp.waiting_carts_at && !!wp.work_completed_at && wp.waiting_carts_by, 'update_status writes waiting_carts + service-completed time + who (' + JSON.stringify(Object.keys(wp)) + ')');
  ok(wp.work_completed_at === wp.waiting_carts_at, 'service completed time = the moment the tech marked it');
  const rp = res.rel && res.rel.payload || {};
  ok(rp.status === 'pending_final_qc' && !!rp.carts_released_at && !!rp.carts_released_by && !('work_completed_at' in rp), 'release_carts moves to pending_final_qc, stamps the release time and person, leaves work_completed_at alone');
  ok(res.rel && res.rel.f.some(x => /status/.test(x) && /waiting_carts/.test(x)), 'release only touches units that are STILL waiting_carts (guard): ' + JSON.stringify(res.rel && res.rel.f));
  ok(res.audit && /from waiting on carts/.test(res.audit.action) && /Waited on carts/.test(res.audit.detail), 'audit log records it: ' + JSON.stringify(res.audit && [res.audit.action, res.audit.detail]));

  // 4. the tab, selection, KPI, and Final QC dating
  const ui = await pg.evaluate(() => {
    APP.cartsReady = true; APP.data.service = APP.data.service.filter(r => !r.carts_released_at && r.status !== 'Waiting for Carts'); window.api = async (n, p) => { if (n === "release_carts") window.__rel = [n, p]; return ((p && p.request_ids) || []).map(i => ({ request_id: i })); };
    const mk = (id, sn, clinic, wa, rel, extra) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status: rel ? 'pending_final_qc' : 'waiting_carts', technician: APP.session.user_id,
      work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-09-29T15:00:00Z', work_completed_at: wa, waiting_carts_at: wa, carts_released_at: rel || null, carts_released_by: APP.session.user_id, voided: false, priority: 'regular' }, {});
    const h = 3600e3, now = Date.now();
    const rows = [mk('SW-Z1', 'OP155S990001', 'ZZ ONE', new Date(now - 30 * h).toISOString(), null), mk('SW-Z2', 'OP155S990002', 'ZZ TWO', new Date(now - 5 * h).toISOString(), null),
      mk('SW-Z3', 'OP155S990003', 'ZZ THREE', new Date(now - 100 * h).toISOString(), new Date(now - 76 * h).toISOString()), mk('SW-Z4', 'OP155S990004', 'ZZ FOUR', new Date(now - 60 * h).toISOString(), new Date(now - 50 * h).toISOString())];
    APP.data.service.unshift(...rows);
    goTo('mywork'); renderCartsTab();
    const out = {};
    out.tabShown = document.getElementById('stabCarts').style.display !== 'none';
    out.badge = document.getElementById('cartsTabCount').textContent;
    out.rows = [...document.querySelectorAll('#cartsTabBody tr')].map(tr => tr.textContent.replace(/\s+/g, ' ').trim());
    out.btnDisabled0 = document.getElementById('cartsSendBtn').disabled;
    toggleCartRow('SW-Z1', true); toggleCartsAll(true);
    out.btnText = document.getElementById('cartsSendBtn').textContent; out.btnDisabled1 = document.getElementById('cartsSendBtn').disabled;
    out.kpis = document.getElementById('cartsKpis').textContent.replace(/\s+/g, ' ');
    out.avgMs = cartsAvgWaitMs();
    // Final QC: released unit is dated from the release, not from the service
    const fin = rows[2], fin2 = rows[3];
    out.sentAt = finalQcSentAt(fin) === fin.carts_released_at;
    out.line = finalQcSentLineHtml(fin).replace(/<[^>]+>/g, '');
    out.grouped = finalQcGroupedHtml([fin, fin2], r => '<i>' + r.request_id + '</i>').replace(/<(?!\/?i)[^>]+>/g, '|').replace(/\s+/g, ' ');
    out.plainLine = finalQcSentLineHtml(mapServiceRow({ request_id: 'SW-P', app_sn: 'X', clinic_name: 'Y', status: 'pending_final_qc', technician: APP.session.user_id, work_completed_at: '2026-10-01T17:50:45Z', voided: false, priority: 'regular', checked_in_at: '2026-09-29T15:00:00Z' }, {})).replace(/<[^>]+>/g, '');
    return out;
  });
  ok(ui.tabShown && ui.badge === '2', 'tab shows with the waiting count (' + ui.badge + ')');
  ok(ui.rows.length === 2 && /ZZ ONE/.test(ui.rows[0]) && /1\.3 days|30 h/.test(ui.rows[0]), 'oldest waiting first, with how long: ' + ui.rows[0]);
  ok(ui.btnDisabled0 === true && ui.btnDisabled1 === false && /Send 2 to Final QC/.test(ui.btnText), 'Send button enables once units are selected: ' + ui.btnText);
  ok(/^2Waiting now/.test(ui.kpis.trim()) && /Avg wait on carts/.test(ui.kpis) && ui.avgMs > 0, 'KPIs shown: ' + ui.kpis);
  const expectAvg = ((100 - 76) + (60 - 50)) / 2 * 3600e3; ok(Math.abs(ui.avgMs - expectAvg) < 2000, 'average wait on carts = mean of (released - service completed): ' + (ui.avgMs / 3600e3).toFixed(1) + ' h, expected ' + (expectAvg / 3600e3) + ' h');
  ok(ui.sentAt, 'Final QC dates a released unit from the release time');
  ok(/waited 24 h for carts/.test(ui.line) && /Service completed/.test(ui.line) && /sent to Final QC/.test(ui.line), 'Final QC row shows service completed, the wait and the send: ' + ui.line);
  ok(/Sent to Final QC/.test(ui.plainLine), 'a normal unit still shows the plain "Sent to Final QC" line: ' + ui.plainLine);
  console.log('   grouped:', ui.grouped);
  await pg.evaluate(() => releaseSelectedCarts()); await pg.waitForTimeout(300);
  const relCall = await pg.evaluate(() => window.__rel);
  ok(relCall && relCall[0] === 'release_carts' && relCall[1].request_ids.length === 2, 'Send to Final QC calls release_carts with the selected ids');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
