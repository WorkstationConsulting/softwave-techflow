// The Important board (Isaac 2026-11-14), built on the existing Important Spreadsheet (priority_alerts). Server stubbed; nothing real is written.
// Rules asserted:
//  * only admins and customer service can add an entry; technicians and Final QC (billing) cannot; the reason is one of six and is required;
//  * a serial that is not here yet is allowed for the "not here" reasons;
//  * only an admin can assign an entry to a technician; assigning does not grab the job;
//  * a technician sees what is assigned to them under Active Jobs with where the unit is now, and nobody else's;
//  * a unit on the board is light red on its Active Jobs card;
//  * Final QC (billing) can open the board (read only: no Claim button) and sees the units on the board pinned green at the top of the Final QC queue.
// node tools/tests/test_important_board.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.logAudit = async () => {}; window.refreshServiceData = async () => {};
    const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    const users = [{ user_id: 'u-a', name: 'Tech A', role: 'tech', active: true }, { user_id: 'u-b', name: 'Tech B', role: 'tech', active: true }, { user_id: 'u-adm', name: 'Admin', role: 'admin', active: true }, { user_id: 'u-cs', name: 'Cs', role: 'cs', active: true }, { user_id: 'u-l', name: 'Leithan', role: 'billing', active: true, can_final_qc: true }];
    APP.data.users = users;
    const mk = (id, sn, clinic, status, tech) => { const m = mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status: 'checked_in', work_done: 'REPAIR', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {}); m.status = status; m.technician = tech; return m; };
    APP.data.service = [mk('SW-B1', 'OP155990601', 'Alpha Clinic', 'In Progress', 'Tech A'), mk('SW-B2', 'OP155990602', 'Beta Clinic', 'Pending Final QC', 'Tech B'), mk('SW-B3', 'OP155990603', 'Gamma Clinic', 'Pending Final QC', 'Tech B')];
    const db = [{ alert_id: 'a1', app_sn: 'OP155990601', clinic_name: 'Alpha Clinic', reason: 'HERE', priority_set: 'overnight', resolved: false, picked_up_by: 'u-a', created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' },
      { alert_id: 'a2', app_sn: 'OP155777001', clinic_name: 'Delta Clinic', reason: 'REPLACING APP NOT HERE', priority_set: 'overnight', resolved: false, picked_up_by: 'u-a', created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' },
      { alert_id: 'a3', app_sn: 'OP155990602', clinic_name: 'Beta Clinic', reason: 'USED APPLICATOR', priority_set: 'overnight', resolved: false, picked_up_by: null, created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' },
      { alert_id: 'a4', app_sn: 'OP155888001', clinic_name: 'Eps Clinic', reason: 'NEW APPLICATOR', priority_set: 'overnight', resolved: false, picked_up_by: 'u-b', created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' }];
    let nextId = 10; const inserted = []; window.__inserted = inserted;
    sb.from = (t) => { let filt = null, upd = null, ins = null, one = false; const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (res, rej) => { let data = null, error = null;
        if (t === 'priority_alerts') {
          if (ins) { ins.forEach(x => { const row = Object.assign({ alert_id: 'n' + (nextId++), resolved: false, picked_up_by: null, created_at: new Date().toISOString() }, x); db.push(row); inserted.push(row); }); }
          else if (upd) { db.forEach(x => { if (!filt || x[filt[0]] === filt[1]) Object.assign(x, upd); }); }
          else data = db.filter(x => !x.resolved);
        } else if (t === 'service_requests' && upd) { (window.__testSvcUpd = window.__testSvcUpd || []).push({ upd, filt }); data = [{ request_id: 'SW-B9' }]; } else if (t === 'applicators') data = null; else data = [];
        return Promise.resolve({ data: one ? inserted[inserted.length - 1] : (data || (ins ? ins : null)), error }).then(res, rej); };
      if (k === 'insert') return (o) => { ins = Array.isArray(o) ? o : [o]; return q; };
      if (k === 'update') return (o) => { upd = o; return q; };
      if (k === 'eq') return (c, v) => { filt = [c, v]; return q; };
      if (k === 'single') return () => { one = true; return q; };
      return () => q; } }); return q; };
    const host = document.createElement('div'); host.innerHTML = '<div id="activeJobs"></div><span id="activeCount"></span><div id="myStats"></div><div id="importantSection"></div><table><tbody id="bT"></tbody></table><input id="bS"><span id="bC"></span><button id="csAddBtn"></button><div id="finalQcList"></div><span id="finalQcCount"></span><input id="finalQcSearch">'; document.body.appendChild(host);
    const T = { body: 'bT', search: 'bS', count: 'bC' };
    const as = (id) => { const u = users.find(x => x.user_id === id); APP.session = { user_id: u.user_id, name: u.name, initials: u.name.slice(0, 2), role: u.role, colorIdx: 0, view_only: false, can_final_qc: !!u.can_final_qc }; };
    // 1. who can add
    await refreshPriorityAlerts();
    for (const id of ['u-a', 'u-l']) { as(id); document.getElementById('priorityModal').classList.remove('show'); toasts.length = 0; openPriority(); out['open_' + id] = document.getElementById('priorityModal').classList.contains('show'); out['toast_' + id] = toasts[0]; }
    for (const id of ['u-adm', 'u-cs']) { as(id); document.getElementById('priorityModal').classList.remove('show'); openPriority(); out['open_' + id] = document.getElementById('priorityModal').classList.contains('show'); }
    out.reasons = [...document.querySelectorAll('#prReasonType option')].map(o => o.value || o.textContent).filter(x => x && !/^Pick/.test(x));
    // add as customer service: a reason is required, a serial not here is allowed with the "not here" reasons
    as('u-cs'); document.getElementById('prClinic').value = 'Zeta Clinic'; document.getElementById('prSn').value = 'OP155666001'; document.getElementById('prType').value = '100 APP';
    toasts.length = 0; await submitPriority(); out.noReasonToast = toasts[toasts.length - 1]; out.insertedBefore = inserted.length;
    document.getElementById('prReasonType').value = 'REPLACING APP NOT HERE'; document.getElementById('prReason').value = 'lost in transit last week';
    toasts.length = 0; await submitPriority(); out.added = inserted.map(x => x.app_sn + '|' + x.reason); out.addToasts = toasts.slice();
    // 2. assign: admin only
    as('u-adm'); renderImportantSpreadsheetBody(T); out.adminSelect = !!document.querySelector('#bT select'); out.adminOptions = [...[...document.querySelectorAll('#bT select')].find(s => [...s.options].some(o => o.textContent === 'Unassigned')).options].map(o => o.textContent);
    out.reasonShownInTable = /USED APPLICATOR/.test(document.getElementById('bT').innerHTML);
    as('u-cs'); renderImportantSpreadsheetBody(T); out.csSelect = [...document.querySelectorAll('#bT select')].some(s => [...s.options].some(o => o.textContent === 'Unassigned')); out.csAddBtn = document.getElementById('csAddBtn').style.display !== 'none';
    as('u-cs'); await assignImportantAlert('a3', 'u-b'); out.csAssignedAnyway = db.find(x => x.alert_id === 'a3').picked_up_by;
    as('u-adm'); await assignImportantAlert('a3', 'u-b'); out.assigned = db.find(x => x.alert_id === 'a3').picked_up_by; out.jobStillTechB = APP.data.service[1].technician;
    await assignImportantAlert('a3', ''); out.unassigned = db.find(x => x.alert_id === 'a3').picked_up_by;
    // admins assign others, not themselves; a priority change; assigning a unit in the Ready Queue no longer grabs it (Isaac 2026-11-30)
    as('u-adm'); renderImportantSpreadsheetBody(T); out.selfInList = [...[...document.querySelectorAll('#bT select')].find(s => [...s.options].some(o => o.textContent === 'Unassigned')).options].some(o => o.value === 'u-adm');
    toasts.length = 0; await assignImportantAlert('a3', 'u-adm'); out.selfBlocked = db.find(x => x.alert_id === 'a3').picked_up_by === null && /Another admin/.test(toasts[0] || '');
    db.push({ alert_id: 'a7', app_sn: 'OP155990699', clinic_name: 'Q Clinic', reason: 'HERE', priority_set: 'overnight', resolved: false, picked_up_by: null, created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' }); await refreshPriorityAlerts();
    await assignImportantAlert('a7', 'u-a'); out.grabDbg = JSON.stringify(window.__testSvcUpd || null); out.grab = (window.__testSvcUpd || []).some(x => x && x.upd && x.upd.technician === 'u-a' && x.upd.status === 'in_progress' && x.filt && x.filt[1] === 'checked_in');
    await saveImportantPriority('a7', '2-Day'); out.prio = db.find(x => x.alert_id === 'a7').priority_set;
    db.splice(db.findIndex(x => x.alert_id === 'a7'), 1); await refreshPriorityAlerts();
    // the add window: suggestions and Move to Important
    as('u-cs'); openPriority(); out.restHidden = document.getElementById('prRest').style.display === 'none'; const pc = document.getElementById('prClinic'); document.getElementById('prReasonType').value = 'NEW APPLICATOR'; prReasonChanged(); pc.value = 'alp'; lkSuggestUpdate(pc); out.otherReasonItems = lkSuggestState.items.length; out.restShown = document.getElementById('prRest').style.display !== 'none'; document.getElementById('prReasonType').value = 'REPLACING APP HERE'; prReasonChanged(); lkSuggestUpdate(pc); out.suggest = lkSuggestState.items.map(x => x.value + ' | ' + x.sub); lkSuggestPick(0); out.picked = [pc.value, document.getElementById('prSn').value];
    closeModal('priorityModal'); out.moveBtn = /Move to Important/.test(boardMoveButton('SW-B1')); as('u-a'); out.moveBtnTech = boardMoveButton('SW-B1') === '';
    as('u-cs'); moveToImportant('SW-B2'); out.moved = [document.getElementById('prClinic').value, document.getElementById('prSn').value, document.getElementById('priorityModal').classList.contains('show')]; closeModal('priorityModal');
    // 3. Final QC (billing): sees the whole board, no Claim
    as('u-l'); renderImportantSpreadsheetBody(T); out.leithanRows = document.querySelectorAll('#bT tr').length; out.leithanClaim = /Claim/.test(document.getElementById('bT').innerHTML); out.leithanAdd = document.getElementById('csAddBtn').style.display !== 'none'; out.leithanNav = NAV_SECTIONS.billing.some(sec => sec.items.some(i => i.id === 'cs'));
    // 4. a technician sees only what is assigned to them, with where the unit is now
    as('u-a'); renderImportantSection(); const secA = document.getElementById('importantSection').innerHTML;
    out.techA = { alpha: /OP155990601/.test(secA) && /Alpha Clinic[^<]*In Progress/.test(secA), notHere: /OP155777001/.test(secA) && /Not received yet/.test(secA), reason: /REPLACING APP NOT HERE/.test(secA), other: /OP155888001/.test(secA) || /OP155990602/.test(secA) };
    out.adminView = /OP155888001/.test(importantAdminHtml('Tech B')) && !/OP155990601/.test(importantAdminHtml('Tech B'));
    // 5. Active Jobs: the unit on the board is light red
    as('u-a'); await renderActiveJobs(); const card = document.getElementById('jcard-SW-B1'); out.redCard = !!card && /flag-s/.test(card.getAttribute('style') || '');
    db.length = 0; await refreshPriorityAlerts(); await renderActiveJobs(); out.plainCard = !/flag-s/.test((document.getElementById('jcard-SW-B1') || { getAttribute: () => '' }).getAttribute('style') || '');
    db.push({ alert_id: 'a9', app_sn: 'OP155990602', clinic_name: 'Beta Clinic', reason: 'USED APPLICATOR', priority_set: 'overnight', resolved: false, picked_up_by: null, created_by: 'u-cs', created_at: '2026-11-14T10:00:00Z' }); await refreshPriorityAlerts();
    // 6. Final QC: the unit on the board is pinned at the top, green
    as('u-l'); finalQcCanFinalHere = true; finalQcCache = [APP.data.service[2], APP.data.service[1]];
    renderFinalQcList(); const fq = document.getElementById('finalQcList'); const rows = [...fq.querySelectorAll('.qc-row')];
    out.fq = { n: rows.length, firstSn: rows[0] && /OP155990602/.test(rows[0].innerHTML), firstGreen: rows[0] && /31,138,76/.test(rows[0].getAttribute('style') || ''), secondGreen: rows[1] && /31,138,76/.test(rows[1].getAttribute('style') || ''), block: /On the Important board/.test(fq.innerHTML) };
    return out; });
  await br.close();
  ok(r.open_ua === undefined && r['open_u-a'] === false && /customer service and admins/.test(r['toast_u-a'] || ''), 'a technician cannot add an entry and is told who can: ' + r['toast_u-a']);
  ok(r['open_u-l'] === false, 'Final QC (billing) cannot add an entry');
  ok(r['open_u-adm'] === true && r['open_u-cs'] === true, 'admins and customer service can open the add window');
  ok(JSON.stringify(r.reasons) === JSON.stringify(['HERE', 'REPLACING APP HERE', 'REPLACING APP NOT HERE', 'NEW APPLICATOR', 'USED APPLICATOR', 'REPLACING APPLICATOR LOST IN TRANSIT', 'CARTS']), 'the reasons, with CARTS last: ' + JSON.stringify(r.reasons));
  ok(/Pick a reason/.test(r.noReasonToast || '') && r.insertedBefore === 0, 'no reason, nothing saved: ' + r.noReasonToast);
  ok(r.added.length === 1 && r.added[0] === 'OP155666001|REPLACING APP NOT HERE — lost in transit last week', 'a serial that is not here yet is saved with its reason and note: ' + JSON.stringify(r.added) + JSON.stringify(r.addToasts));
  ok(r.adminSelect && r.adminOptions.includes('Tech A') && r.adminOptions.includes('Tech B') && r.adminOptions.includes('Leithan'), 'an admin gets an assign list of technicians and Final QC (Leithan): ' + JSON.stringify(r.adminOptions));
  ok(r.reasonShownInTable, 'the reason is shown in the board table');
  ok(!r.csSelect && r.csAddBtn, 'customer service sees the add button but no assign list');
  ok(r.csAssignedAnyway === null, 'customer service cannot assign even by calling it directly');
  ok(r.assigned === 'u-b' && r.jobStillTechB === 'Tech B' && r.unassigned === null, 'an admin can assign and take back; assigning does not touch the job');
  ok(r.leithanRows >= 3 && r.leithanClaim === true && r.leithanAdd === false && r.leithanNav === true, 'Final QC sees the whole board and the menu entry, can Claim, and has no add button: rows ' + r.leithanRows);
  ok(r.techA.alpha && r.techA.notHere && r.techA.reason && !r.techA.other, 'a technician sees only their own assigned entries with where the unit is now: ' + JSON.stringify(r.techA));
  ok(r.adminView, 'an admin sees each technician entries under their jobs');
  ok(r.redCard && r.plainCard, 'a unit on the board is light red on the Active Jobs card, and plain when it is not');
  ok(r.fq.n === 2 && r.fq.firstSn && r.fq.firstGreen && !r.fq.secondGreen && r.fq.block, 'Final QC pins the unit on the board at the top, in green: ' + JSON.stringify(r.fq));
  ok(r.selfInList === false && r.selfBlocked, 'an admin cannot assign an entry to themselves');
  ok(r.grab === false, 'assigning an entry whose unit is in the Ready Queue does not grab the job (Isaac 2026-11-30: the technician presses Add to active jobs)');
  ok(r.prio === '2_day', 'an admin can change the shipping priority: ' + r.prio);
  ok(r.suggest.length >= 1 && /Alpha Clinic | OP155990601 · In Progress/.test(r.suggest.join('~')) && r.picked[0] === 'Alpha Clinic' && r.picked[1] === 'OP155990601', 'typing a clinic suggests clinic, serial and where it is now; picking fills clinic and serial: ' + JSON.stringify(r.picked));
  ok(r.restHidden === true && r.restShown === true, 'the reason comes first: the rest of the window appears once a reason is picked');
  ok(r.otherReasonItems === 0, 'any reason other than replacing app here gets a plain clinic box, no list of apps here');
  ok(r.moveBtn && r.moveBtnTech && r.moved[0] === 'Beta Clinic' && r.moved[1] === 'OP155990602' && r.moved[2], 'Move to Important is offered to admins and customer service, not technicians, and fills the window');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
