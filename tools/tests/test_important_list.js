// The Important list (Isaac 2026-11-14), migration 93. Driven with the server stubbed, plus a real round trip on the new table (a fake serial, removed again).
// Rules: the six reasons; add / duplicate / remove; a serial not here is allowed and shows "Not in the building yet"; a serial picked up for a job links to it and follows its clinic; it closes when the job ships;
// an admin sees each tech's list under their jobs, read only; view-only accounts get no form; the database refuses a reason that is not one of the six.
// node tools/tests/test_important_list.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.logAudit = async () => {};
    const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    const host = document.createElement('div'); host.innerHTML = '<div id="importantSection"></div><div id="adminTechViewJobs"></div><select id="adminTechViewSelect"><option value="Tech B">Tech B</option></select>'; document.body.appendChild(host);
    const users = [{ user_id: 'u-a', name: 'Tech A', role: 'tech', active: true }, { user_id: 'u-b', name: 'Tech B', role: 'tech', active: true }, { user_id: 'u-adm', name: 'Admin', role: 'admin', active: true }]; APP.data.users = users;
    const mk = (id, sn, clinic, status, tech) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status, work_done: 'REPAIR', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, { });
    APP.data.service = [mk('SW-I1', 'OP155990501', 'Alpha Clinic', 'checked_in'), mk('SW-I2', 'OP155990502', 'Beta Clinic', 'checked_in')];
    const db = []; let nextId = 1; window.__db = db;
    sb.from = (t) => { let filt = null, upd = null, ins = null; const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (res, rej) => { let data = null, error = null;
        if (ins) { ins.forEach(x => db.push(Object.assign({ item_id: 'i' + (nextId++), created_at: new Date().toISOString(), status: 'open', request_id: null }, x))); }
        else if (upd) { db.forEach(x => { if (!filt || x[filt[0]] === filt[1]) Object.assign(x, upd); }); }
        else data = db.filter(x => x.status === 'open' || x.status === 'linked');
        return Promise.resolve({ data, error }).then(res, rej); };
      if (k === 'insert') return (o) => { ins = Array.isArray(o) ? o : [o]; return q; };
      if (k === 'update') return (o) => { upd = o; return q; };
      if (k === 'eq') return (c, v) => { filt = [c, v]; return q; };
      return () => q; } }); return q; };
    APP.session = { user_id: 'u-a', name: 'Tech A', initials: 'A', role: 'tech', colorIdx: 0, view_only: false };
    APP.importantOk = undefined; await importantRefresh(true);
    out.formShown = !!document.getElementById('impSn') && !!document.getElementById('impReason'); out.reasons = [...document.querySelectorAll('#impReason option')].map(o => o.value).filter(Boolean);
    // add: here serial, and a serial that is not here
    document.getElementById('impSn').value = 'op155990501'; document.getElementById('impReason').value = 'HERE'; document.getElementById('impNote').value = 'check the shock count'; await importantAdd();
    document.getElementById('impSn').value = 'OP155777001'; document.getElementById('impReason').value = 'REPLACING APP NOT HERE'; await importantAdd();
    out.afterAdd = db.map(x => x.app_sn + '|' + x.reason + '|' + x.for_user + '|' + x.added_by);
    document.getElementById('impSn').value = 'OP155990501'; document.getElementById('impReason').value = 'USED APPLICATOR'; toasts.length = 0; await importantAdd(); out.dupToast = toasts[toasts.length - 1]; out.dbCountAfterDup = db.length;
    document.getElementById('impSn').value = ''; document.getElementById('impReason').value = 'HERE'; toasts.length = 0; await importantAdd(); out.noSnToast = toasts[0];
    document.getElementById('impSn').value = 'OP155990502'; document.getElementById('impReason').value = ''; toasts.length = 0; await importantAdd(); out.noReasonToast = toasts[0];
    const html = document.getElementById('importantSection').innerHTML; out.shows = { here: /Alpha Clinic[^<]*Checked In/.test(html), notHere: /Not in the building yet/.test(html), note: /check the shock count/.test(html) };
    // picked up: the here serial becomes In Progress on a job
    APP.data.service[0].status = 'In Progress'; APP.data.service[0].technician = 'Tech A'; renderImportantSection();
    { const lk = db.find(x => x.app_sn === 'OP155990501'); out.linked = { status: lk.status, request_id: lk.request_id }; } out.linkedHtml = /On a job/.test(document.getElementById('importantSection').innerHTML);
    // the job ships: entry closes
    APP.data.service[0].status = 'Shipped'; renderImportantSection(); out.closedAfterShip = db.find(x => x.app_sn === 'OP155990501').status;
    // remove the other one
    window.confirm = () => true; const idNot = db.find(x => x.app_sn === 'OP155777001').item_id; await importantRemove(idNot); out.removed = db.find(x => x.app_sn === 'OP155777001').status;
    // admin sees Tech B's list read-only
    db.push({ item_id: 'iB', app_sn: 'OP155990502', reason: 'NEW APPLICATOR', note: null, added_by: 'u-b', for_user: 'u-b', status: 'open', created_at: new Date().toISOString() }); await loadImportantItems();
    APP.session = { user_id: 'u-adm', name: 'Admin', initials: 'AD', role: 'admin', colorIdx: 0, view_only: false };
    { const s = document.getElementById('adminTechViewSelect'); s.innerHTML = '<option value="Tech B">Tech B</option>'; s.value = 'Tech B'; }
    renderAdminTechViewJobs(); const adminHtml = document.getElementById('adminTechViewJobs').innerHTML; out.adminDebug = adminHtml.slice(0, 260); out.adminDebug = adminHtml.slice(0, 300) + ' | items=' + JSON.stringify((APP.data.important||[]).map(i=>i.app_sn+':'+i.status+':'+(i.for_user||i.added_by))); out.admin = { has: /NEW APPLICATOR/.test(adminHtml), noForm: !/importantAdd/.test(adminHtml), noRemove: !/importantRemove/.test(adminHtml) };
    // view-only: no form
    APP.session = { user_id: 'u-a', name: 'Tech A', initials: 'A', role: 'tech', colorIdx: 0, view_only: true }; document.getElementById('importantSection').innerHTML = ''; renderImportantSection(); out.viewOnlyForm = !!document.getElementById('impSn');
    // the Lookup button: a small window to pick the reason, then it saves
    APP.session = { user_id: 'u-a', name: 'Tech A', initials: 'A', role: 'tech', colorIdx: 0, view_only: false }; APP.importantOk = true; await loadImportantItems();
    importantQuickAdd('OP155990502'); out.quickOpen = !!document.getElementById('importantQuickBg') && /OP155990502/.test(document.getElementById('importantQuickBg').innerText);
    toasts.length = 0; document.getElementById('iqAdd').click(); await new Promise(r => setTimeout(r, 50)); out.quickNoReason = toasts[toasts.length - 1]; out.quickStillOpen = !!document.getElementById('importantQuickBg');
    document.getElementById('iqReason').value = 'USED APPLICATOR'; document.getElementById('iqNote').value = 'from lookup'; document.getElementById('iqAdd').click(); await new Promise(r => setTimeout(r, 80));
    out.quickSaved = db.filter(x => x.app_sn === 'OP155990502' && x.added_by === 'u-a').map(x => x.reason + '|' + x.note); out.quickClosed = !document.getElementById('importantQuickBg');
    APP.session.view_only = true; importantQuickAdd('OP155990503'); out.quickViewOnly = !document.getElementById('importantQuickBg'); APP.session.view_only = false;
    // table not readable: section stays empty
    APP.session = { user_id: 'u-a', name: 'Tech A', initials: 'A', role: 'tech', colorIdx: 0, view_only: false }; APP.importantOk = false; document.getElementById('importantSection').innerHTML = 'x'; renderImportantSection(); out.missingTable = document.getElementById('importantSection').innerHTML === '';
    return out; });
  await br.close();
  ok(r.formShown && JSON.stringify(r.reasons) === JSON.stringify(['HERE', 'REPLACING APP HERE', 'REPLACING APP NOT HERE', 'NEW APPLICATOR', 'USED APPLICATOR', 'REPLACING APPLICATOR LOST IN TRANSIT']), 'the form offers exactly the six reasons from the spreadsheet drop-down');
  ok(JSON.stringify(r.afterAdd) === JSON.stringify(['OP155990501|HERE|u-a|u-a', 'OP155777001|REPLACING APP NOT HERE|u-a|u-a']), 'adding saves the serial (upper-cased), reason, and the tech it sits under; a serial that is not here is allowed: ' + JSON.stringify(r.afterAdd));
  ok(/already on your Important list/.test(r.dupToast) && r.dbCountAfterDup === 2, 'the same serial twice is refused: ' + r.dupToast);
  ok(/Type or pick a serial/.test(r.noSnToast) && /Pick a reason/.test(r.noReasonToast), 'a missing serial or reason is refused with a clear message');
  ok(r.shows.here && r.shows.notHere && r.shows.note, 'each entry shows where the unit is now ("Alpha Clinic · Checked In" / "Not in the building yet") and its note');
  ok(r.linked && r.linked.status === 'linked' && r.linked.request_id === 'SW-I1' && r.linkedHtml, 'when the serial is picked up for a job the entry links to that job: ' + JSON.stringify(r.linked && [r.linked.status, r.linked.request_id]));
  ok(r.closedAfterShip === 'closed', 'when that job ships the entry closes: ' + r.closedAfterShip);
  ok(r.removed === 'closed', 'Remove (after asking) closes the entry');
  ok(r.admin.has && r.admin.noForm && r.admin.noRemove, 'an admin sees the tech\'s list under their jobs, read only: ' + JSON.stringify(r.admin) + ' ' + r.adminDebug);
  ok(!r.viewOnlyForm, 'a view-only account gets no add form');
  ok(r.quickOpen && /Pick a reason/.test(r.quickNoReason) && r.quickStillOpen, 'the Lookup button opens a small window for the serial; adding with no reason is refused and keeps it open');
  ok(JSON.stringify(r.quickSaved) === JSON.stringify(['USED APPLICATOR|from lookup']) && r.quickClosed, 'picking a reason saves it for that serial under the person, and closes the window: ' + JSON.stringify(r.quickSaved));
  ok(r.quickViewOnly, 'a view-only account cannot open it');
  ok(/importantQuickAdd/.test(require('fs').readFileSync(file, 'utf8').slice(require('fs').readFileSync(file, 'utf8').indexOf('async function showAppHistory'))), 'the Lookup result card carries the Add to Important button');
  ok(r.missingTable, 'if the table cannot be read the section stays empty and nothing breaks');
  // the real table: constraints
  const bad = await q("insert into important_items (app_sn, reason, added_by) select 'OP155TESTX', 'NOT A REASON', user_id from users limit 1");
  const good = await q("insert into important_items (app_sn, reason, added_by, for_user) select 'OP155TESTX', 'HERE', user_id, user_id from users where active limit 1 returning item_id, status");
  const cleanup = await q("delete from important_items where app_sn = 'OP155TESTX' returning item_id");
  ok(bad && /violates check constraint/.test(JSON.stringify(bad)), 'the database refuses a reason that is not one of the six: ' + JSON.stringify(bad).slice(0, 90));
  ok(Array.isArray(good) && good[0] && good[0].status === 'open' && Array.isArray(cleanup) && cleanup.length === 1, 'a real row saves with status open, and the test row was removed again');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
