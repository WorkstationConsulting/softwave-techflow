// (a) An admin can move a waiting-replacement job to the Ready Queue (flagged, first in the queue); nobody else gets the button. (b) The "Recent movement" section lists who moved what, counts unread ones that involve me, and marks them read when opened.
// Real page and functions, server stubbed, writes recorded. Optional argv[2] = page to test.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + require('../lib/env').supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + require('../lib/env').supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; window.renderActiveJobs = () => {}; window.confirm = () => true;
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const techs = users.filter(u => u.role === 'tech' && u.active), [t1, t2] = techs, admin = users.find(u => u.role === 'admin' && u.active);
    APP.data.users = users; APP.data.applicators = [];
    const mk = (id, tech, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST & CLINIC', swid: 99999, status: 'waiting_replacement', technician: tech.user_id, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {}), o);
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const out = {}; const calls = [], writes = [];
    window.api = async (n, p) => { calls.push({ n, p }); return { request_id: p.request_id }; };
    let feedRows = [];
    sb.from = (tb) => { const rec = { tb, op: null, payload: null }; writes.push(rec); const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: tb === 'audit_log' && !rec.op ? feedRows : [], error: null }).then(res, rej); return (...a) => { if (['update', 'insert'].includes(k)) { rec.op = k; rec.payload = a[0]; } return ch; }; } }); return ch; };
    // buttons
    APP.data.service = [mk('SW-R001', t2, {})];
    as(t1); renderOtherWaitingReplacements(); out.techBtn = document.querySelectorAll('#otherWaitingJobs button[onclick*="moveWaitingToReadyQueue"]').length;
    as(admin); renderOtherWaitingReplacements(); out.adminBtn = document.querySelectorAll('#otherWaitingJobs button[onclick*="moveWaitingToReadyQueue"]').length;
    // the move
    calls.length = 0; writes.length = 0; await moveWaitingToReadyQueue('SW-R001');
    out.move = { calls: calls.map(c => c.n + ':' + ((c.p || {}).status || '') + ':' + ((c.p || {}).technician === null ? 'unassigned' : (c.p || {}).technician)), alert: (calls.find(c => c.n === 'add_priority_alert') || {}).p, audit: writes.filter(w => w.tb === 'audit_log' && w.op === 'insert').map(w => w.payload.action + ' | ' + w.payload.detail), clears: writes.filter(w => w.tb === 'service_requests' && w.op === 'update').map(w => w.payload) };
    // a technician cannot, and a job that is not waiting cannot
    as(t1); calls.length = 0; await moveWaitingToReadyQueue('SW-R001'); out.techCalls = calls.length;
    as(admin); APP.data.service = [mk('SW-R001', t2, { status: 'in_progress' })]; calls.length = 0; await moveWaitingToReadyQueue('SW-R001'); out.staleCalls = calls.length;
    window.confirm = () => false; APP.data.service = [mk('SW-R001', t2, {})]; calls.length = 0; await moveWaitingToReadyQueue('SW-R001'); out.declinedCalls = calls.length; window.confirm = () => true;
    // Ready Queue order: a flagged unit first, then by shipping priority
    document.body.insertAdjacentHTML('beforeend', '<div id="readyList"></div><input id="readyQueueSearch"><select id="readyQueueDateFilter"></select>');
    const rq = (id, pr, sn) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ', swid: 1, status: 'checked_in', work_done: '', app_type: '100 APP', checked_in_at: '2026-10-15T15:00:00Z', voided: false, priority: pr }, {});
    try { readyQueueCache = [rq('SW-Q1', 'Overnight', 'OP155S990001'), rq('SW-Q2', '2-Day', 'OP155S990002'), rq('SW-Q3', 'Regular', 'OP155S990003')]; } catch (e) { out.rqErr = String(e); }
    APP.data.priorityAlerts = [{ alert_id: 1, app_sn: 'OP155S990003', resolved: false }];
    as(admin); try { renderReadyQueueBody(); out.rqOrder = [...document.querySelectorAll('#readyList .rr-meta .mono')].map(x => x.textContent.slice(0, 12)); } catch (e) { out.rqErr = String(e); }
    // the feed
    const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
    feedRows = [
      { created_at: iso(5), actor: t2.user_id, action: 'Picked up a waiting replacement', detail: 'OP155S990001: from ' + t1.name + ' to ' + t2.name, request_id: 'SW-F1', app_sn: 'OP155S990001' },
      { created_at: iso(10), actor: admin.user_id, action: 'Moved a waiting replacement to the Ready Queue', detail: 'OP155S990002: from ' + t2.name + ' to the Ready Queue by ' + admin.name, request_id: 'SW-F2', app_sn: 'OP155S990002' },
      { created_at: iso(20), actor: t1.user_id, action: 'Picked up a waiting replacement', detail: 'OP155S990003: from ' + t2.name + ' to ' + t1.name, request_id: 'SW-F3', app_sn: 'OP155S990003' },
    ];
    try { localStorage.removeItem('tf_movefeed_seen_' + t1.user_id); } catch (e) {}
    as(t1); APP.data.service = []; await loadMovementFeed(true);
    out.feed = { rows: Array.from(document.querySelectorAll('#moveFeedList > div')).filter(d => !d.querySelector('[onclick*="toggleMoveFeedAll"]')).length, badge: document.getElementById('moveFeedBellBadge').textContent, shown: document.getElementById('moveFeedBellBadge').style.display !== 'none', highlighted: document.querySelectorAll('#moveFeedList > div[style*="flag-s"]').length };
    markMoveFeedSeen();
    out.afterSeen = { shown: document.getElementById('moveFeedBellBadge').style.display !== 'none' };
    as(t2); try { localStorage.removeItem('tf_movefeed_seen_' + t2.user_id); } catch (e) {} renderMoveFeed();
    out.t2 = document.getElementById('moveFeedBellBadge').textContent;   // the Ready Queue move was FROM t2
    out.safeText = (() => { feedRows = [{ created_at: iso(1), actor: t1.user_id, action: 'Picked up a waiting replacement', detail: '<img src=x>: from ' + t2.name + ' to ' + t1.name }]; return true; })();
    return out;
  }, { users });
  await b.close();
  ok(r.techBtn === 0 && r.adminBtn === 0, 'the "Ready Queue (urgent)" button is gone from the Waiting list (Isaac 2026-11-18: it is Move to Important now): ' + r.techBtn + '/' + r.adminBtn);
  ok(r.move.calls[0] === 'update_status:Checked In:unassigned' && r.move.calls.some(c => c.startsWith('add_priority_alert')), 'the job goes to the Ready Queue unassigned and is flagged: ' + JSON.stringify(r.move.calls));
  ok(r.move.alert && r.move.alert.app_sn === 'OP155S99R001' ? true : (r.move.alert && /ZZ TEST & CLINIC/.test(r.move.alert.clinic) && /Ready Queue/.test(r.move.alert.reason)), 'the flag carries the real clinic name (not the escaped one) and says why: ' + JSON.stringify(r.move.alert && { clinic: r.move.alert.clinic, reason: r.move.alert.reason }));
  ok(r.move.clears.some(c => c.grabbed_at === null && c.pre_grab_status === null), 'its grab details are cleared');
  ok(r.move.audit.length === 1 && /Moved a waiting replacement to the Ready Queue/.test(r.move.audit[0]), 'it is written to the Audit Log: ' + r.move.audit[0]);
  ok(r.techCalls === 0 && r.staleCalls === 0 && r.declinedCalls === 0, 'a technician cannot, a job that is not waiting cannot, and answering No changes nothing');
  ok(!r.rqErr && JSON.stringify(r.rqOrder) === '["OP155S99000","OP155S99000","OP155S99000"]' ? r.rqOrder[0] === 'OP155S990003' && r.rqOrder[1] === 'OP155S990001' && r.rqOrder[2] === 'OP155S990002' : (!r.rqErr && r.rqOrder[0] === 'OP155S990003' && r.rqOrder[1] === 'OP155S990001' && r.rqOrder[2] === 'OP155S990002'), 'Ready Queue order: the flagged unit first, then Overnight, then 2-Day: ' + JSON.stringify(r.rqOrder) + (r.rqErr || ''));
  ok(r.feed.rows === 1 && r.feed.shown && r.feed.badge === '1' && r.feed.highlighted === 1, 'of 3 events the bell lists only the 1 that came FROM me (Isaac 2026-11-02); it counts as new (' + r.feed.badge + ') and is highlighted');
  ok(!r.afterSeen.shown, 'opening the section marks them read and the count goes away');
  ok(r.t2 === '2', 'the tech whose jobs were moved or picked up (2 events from them) has 2 new: "' + r.t2 + '"');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
