// Scan to Ship bulk confirm, Final QC "Send back", and the Waiting on Carts side-menu entry. Database writes are STUBBED.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, process.env.OPS_FILE || '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 400`);
  const b = await chromium.launch({ executablePath: EXE });
  const pg = await b.newPage({ viewport: { width: 1440, height: 1100 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2200);
  const res = await pg.evaluate(async ([users, raw]) => {
    const out = {};
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {}));
    window.toast = () => {}; window.refreshServiceData = async () => {};
    // ---- nav: Waiting on Carts for every role
    out.nav = {};
    for (const role of ['admin', 'tech', 'billing', 'cs']) { APP.session.role = role; buildNav(); out.nav[role] = [...document.querySelectorAll('#sidebarNav .nav-item')].some(x => /Waiting on Carts/.test(x.textContent)); }
    APP.session.role = 'admin'; buildNav();
    const navBtn = [...document.querySelectorAll('#sidebarNav .nav-item')].find(x => /Waiting on Carts/.test(x.textContent));
    window.__went = []; const og = window.goTo; window.goTo = (v) => { window.__went.push(v); return og.apply(null, arguments); };
    window.goTo = (v, e) => { window.__went.push(v); };
    window.openMwTab = (a, bsub) => { window.__went.push('tab:' + a + '/' + bsub); };
    navBtn.click(); await new Promise(r => setTimeout(r, 150));
    out.navWent = window.__went.slice();
    // ---- scan to ship bulk
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ SHIP', swid: 99999, status: 'shipped', technician: me.user_id, work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-09-20T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const rows = [mk('SW-S001', { tracking: '1Z1V30A30100000001' }), mk('SW-S002', { tracking: '1Z1V30A30100000002' }), mk('SW-S003', { priority: 'Pickup', tracking: '' }), mk('SW-S004', { tracking: '' })];
    rows.forEach(r => { r.status = 'Shipped'; r.confirmed_shipped_at = ''; });
    APP.data.service.unshift(...rows);
    goTo = window.goTo; // restore not needed for the next calls
    renderScanShipQueue();
    const cb = (id) => [...document.querySelectorAll('#scanShipQueueBody tr')].find(tr => tr.textContent.includes(id.slice(-4)))?.querySelector('input[type=checkbox]');
    out.ship = { tracked: !cb('SW-S001').disabled, pickup: !cb('SW-S003').disabled, noTracking: cb('SW-S004').disabled };
    toggleShipAll(true);
    out.selected = [...shipSel].filter(i => i.startsWith('SW-S')).sort();
    // real api case with a stub database
    const cap = [];
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, f: [] }; cap.push(rec);
      const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res2, rej) => Promise.resolve({ data: rec.op ? (rec.tb === 'billing_entries' ? (rec.f.find(x => x[0] === 'in')?.[1][1] || []).map(i => ({ request_id: i })) : [{ request_id: 'x' }]) : [], error: null }).then(res2, rej);
        return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } else rec.f.push([k, a]); return chain; }; } });
      return chain; };
    window.confirm = () => true;
    await confirmSelectedShipments();
    const upd = cap.find(c => c.tb === 'billing_entries' && c.op === 'update');
    out.bulk = { payload: upd && Object.keys(upd.payload), ids: upd && upd.f.find(x => x[0] === 'in')[1][1].filter(i => i.startsWith('SW-S')).sort(), guard: upd && upd.f.some(x => x[0] === 'is' && x[1][0] === 'confirmed_shipped_at'), audit: cap.filter(c => c.tb === 'audit_log' && c.payload.request_id.startsWith('SW-S')).map(c => c.payload.action) };
    out.afterConfirm = rows.map(r => r.request_id + ':' + (r.confirmed_shipped_at ? 'confirmed' : 'waiting')).join(' ');
    // ---- send back
    const sbRow = mapServiceRow({ request_id: 'SW-B001', app_sn: 'OP155S990777', clinic_name: 'ZZ BACK', swid: 99999, status: 'pending_final_qc', technician: me.user_id, work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-10-05T15:00:00Z', work_completed_at: '2026-10-05T16:00:00Z', voided: false, priority: 'regular' }, {});
    sbRow.technician = 'Magen'; APP.data.service.unshift(sbRow);
    out.radio = !!document.querySelector('input[name="fqFailCategory"][value="sendback"]');
    cap.length = 0; let state = 'pending_final_qc';
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, f: [] }; cap.push(rec);
      const chain = new Proxy(function () {}, { get(_, k) { if (k === 'single') return () => Promise.resolve({ data: { status: state, tech_notes: 'old note', app_sn: 'OP155S990777' }, error: null });
        if (k === 'then') return (res2, rej) => Promise.resolve({ data: rec.op ? [{ request_id: 'SW-B001' }] : [], error: null }).then(res2, rej);
        return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } else rec.f.push([k, a]); return chain; }; } });
      return chain; };
    openFinalQcFail('SW-B001');
    document.querySelector('input[name="fqFailCategory"][value="sendback"]').checked = true; onFqFailCategoryChange();
    out.ui = { btn: document.getElementById('confirmFinalQcFailBtn').textContent, sum: document.getElementById('fqFailSummary').textContent };
    document.getElementById('fqFailReason').value = 'duplicate of SW-1234';
    window.renderAdmin = () => {};
    await confirmFinalQcFail();
    const u = cap.find(c => c.tb === 'service_requests' && c.op === 'update');
    out.back = { status: u && u.payload.status, notes: u && u.payload.tech_notes, onlyIfPending: u && u.f.some(x => x[0] === 'eq' && x[1][0] === 'status' && x[1][1] === 'pending_final_qc'), qcEvents: cap.some(c => c.tb === 'qc_events'), billing: cap.some(c => c.tb === 'billing_entries'), audit: cap.filter(c => c.tb === 'audit_log').map(c => c.payload.action) };
    // guard: already moved on
    cap.length = 0; state = 'shipped'; const r2 = await api('final_qc_send_back', { request_id: 'SW-B001', reason: 'x' });
    out.guard = { returned: r2, updated: cap.some(c => c.op === 'update') };
    return out;
  }, [users, raw]);
  ok(Object.values(res.nav).every(Boolean), 'Waiting on Carts is in the side menu for every role: ' + JSON.stringify(res.nav));
  ok(res.navWent.includes('mywork') && res.navWent.some(x => /tab:stabCarts\/sub-carts/.test(x)), 'clicking it opens My Work on the Waiting on Carts tab: ' + JSON.stringify(res.navWent));
  ok(res.ship.tracked && res.ship.pickup && res.ship.noTracking, 'rows with tracking and pickups can be ticked, a row with neither cannot: ' + JSON.stringify(res.ship));
  ok(JSON.stringify(res.selected) === JSON.stringify(['SW-S001', 'SW-S002', 'SW-S003']), 'select-all ticks only the rows that can be confirmed: ' + JSON.stringify(res.selected));
  ok(res.bulk.payload && res.bulk.payload.includes('confirmed_shipped_at') && res.bulk.payload.includes('confirmed_shipped_by') && res.bulk.payload.length === 2, 'confirming writes only confirmed_shipped_at / by: ' + JSON.stringify(res.bulk.payload));
  ok(JSON.stringify(res.bulk.ids) === JSON.stringify(['SW-S001', 'SW-S002', 'SW-S003']) && res.bulk.guard, 'it touches only the ticked ids and only rows not yet confirmed');
  ok(res.bulk.audit.length === 3 && res.bulk.audit.every(a => /manual, not scanned/.test(a)), 'each is logged as a manual confirmation, not a scan: ' + JSON.stringify(res.bulk.audit));
  ok(/SW-S004:waiting/.test(res.afterConfirm), 'the row with no tracking number stays waiting: ' + res.afterConfirm);
  ok(res.radio && /Send back to Technician/.test(res.ui.btn) && /NOT counted as a QC failure/.test(res.ui.sum), 'Final QC has a Send back choice that says it is not a failure: ' + res.ui.btn);
  ok(res.back.status === 'in_progress' && /^Sent back from Final QC by Isaac: duplicate of SW-1234 \| old note/.test(res.back.notes), 'it returns the unit to in_progress with the reason in front of the notes: ' + res.back.notes);
  ok(res.back.onlyIfPending && !res.back.qcEvents && !res.back.billing, 'it only acts on a unit still pending, writes NO qc_events row (so no failed QC) and does not touch billing');
  ok(res.back.audit.length === 1 && /not a QC fail/.test(res.back.audit[0]), 'it is logged: ' + JSON.stringify(res.back.audit));
  ok(res.guard.returned === null && !res.guard.updated, 'a unit that already moved on is refused and not changed');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
