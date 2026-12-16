// Rule (2026-12-16, OP155S007749): a Return to Stock can still be billed after a technician has taken the unit. It becomes its own export line under the clinic it came from, once, and nothing else on the export changes.
// Real rows, run in the page itself; every database write is captured and none is sent.
const path = require('path'), env = require('../lib/env');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const jobs = await q('select * from service_requests'), users = await q('select user_id,name,initials,role,active,can_triage_ready_queue from users');
  const lines = await q('select * from billing_entries');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const errs = []; let sent = 0;
  const pg = await br.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/supabase\.co/, r => { if (r.request().method() !== 'GET') sent++; r.abort(); });
  await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ jobs, users, lines }) => {
    const toasts = [], writes = [], asked = []; let answer = true, result = [{ request_id: 'x' }], dbRow = null, dbLine = null;
    window.toast = (m) => toasts.push(String(m)); window.confirm = (m) => { asked.push(String(m)); return answer; };
    window.logAudit = async () => {}; window.refreshServiceData = async () => {}; window.renderRtsBillTab = async () => {}; window.renderRtsInline = async () => {};
    sb.from = (t) => { const w = { table: t, filters: [] }; const c = {
      select: () => c, limit: () => Promise.resolve({ data: [], error: null }), maybeSingle: () => Promise.resolve({ data: t === 'service_requests' ? dbRow : dbLine, error: null }),
      update: (p) => { w.patch = p; writes.push(w); return c; },
      eq: (k, v) => { w.filters.push(['eq', k, v]); return c; }, is: (k, v) => { w.filters.push(['is', k, v]); return c; },
      then: (res) => res({ data: result, error: null }) }; return c; };
    APP.data.users = users;
    const byId = new Map(lines.map(b => [b.request_id, b]));
    APP.data.service = jobs.map(j => { const m = mapServiceRow(j, {}); const b = byId.get(j.request_id); if (b) applyBillingFields(m, b); return m; });
    const admin = users.find(u => u.role === 'admin' && u.active), desk = { user_id: '00000000-0000-0000-0000-000000000001', name: 'Desk', role: 'tech' };
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, role: u.role }; };
    const out = {}; as(admin);
    const u = APP.data.service.find(x => x.request_id === 'SW-4929'), keep = Object.assign({}, u);
    // the unit as it was stuck, whatever has been done to it since
    Object.assign(u, { billing_hold: true, return_billed_at: '' });
    dbRow = { status: 'shipped', billing_hold: true, return_billed_at: null, check_in_notes: 'RTS | Came from Katz Medical Group' }; dbLine = { work_done: 'REFURB' };
    out.late = rtsLateReturn(u);
    out.adminSees = rtsWaitingRows().some(x => x.request_id === u.request_id);
    out.note = rtsLateNoteHtml(u);
    if (desk) { as(desk); out.deskOld = rtsWaitingRows().some(x => x.request_id === u.request_id);
      u.checked_in_at = '2026-12-20T15:00:00Z'; out.deskNew = rtsWaitingRows().some(x => x.request_id === u.request_id); u.checked_in_at = keep.checked_in_at; }
    as(admin);
    const before = getAccountingRows('', '', 'qc').map(x => JSON.stringify(x));
    // click bill, say no
    const host = document.createElement('div'); host.innerHTML = '<input id="rtsl-SW-4929" value="https://example.com/form"><input id="rtsh-SW-4929" value="7100"><input id="rtsq-SW-4929" value="">'; document.body.appendChild(host);
    window.canDoReturnToStock = () => true; window.shockVal = (id) => (document.getElementById(id) || {}).value || '';
    answer = false; await rtsBill('SW-4929'); out.noWrites = writes.length; out.question = asked[0] || '';
    answer = true; await rtsBill('SW-4929'); out.writes = JSON.parse(JSON.stringify(writes));
    result = []; await rtsBill('SW-4929'); out.raceToast = toasts[toasts.length - 1];
    // as the database holds it afterwards
    const now = new Date().toISOString(), day = nyDateFromTs(now);
    Object.assign(u, { billing_hold: false, return_billed_at: now, return_actual_shock: '7100', return_reported_shock: '', return_form_link: 'https://example.com/form' });
    const after = getAccountingRows('', '', 'qc');
    const left = after.map(x => JSON.stringify(x)); before.forEach(b => { const i = left.indexOf(b); if (i >= 0) left.splice(i, 1); else out.changed = b; });
    out.added = left.map(x => JSON.parse(x)); out.nBefore = before.length; out.nAfter = after.length;
    out.day = day; out.today = getAccountingRows(day, day, 'qc').filter(x => x.app_sn === u.app_sn && x.work_done === 'RETURN TO STOCK').length;
    out.otherDay = getAccountingRows('2026-11-01', '2026-11-02', 'qc').filter(x => x.app_sn === u.app_sn && x.work_done === 'RETURN TO STOCK').length;
    const mine = after.filter(x => x.app_sn === u.app_sn);
    out.returnLink = mine.filter(x => x.work_done === 'RETURN TO STOCK' && x.date === day).map(x => x.backup_sheets);
    out.techLink = accountingRowFields(u).backup_sheets; out.formOnRecord = !!u.provider_form_link;
    out.techDoctor = accountingRowFields(Object.assign({}, u, { doctor: 'Dr Example' })).doctor;
    out.plainDoctor = accountingRowFields(Object.assign({}, u, { doctor: 'Dr Example', clinic: 'TRT Stock', check_in_notes: '', tech_notes: '', bill_work_done: 'REFURB', bill_clinic: 'TRT Stock' })).doctor;
    out.openSheet = /jpl-open/.test(renderActiveJobs.toString()) && /Open sheet/.test(renderActiveJobs.toString());
    out.plainLink = accountingRowFields(Object.assign({}, u, { check_in_notes: '', tech_notes: '', bill_work_done: 'REFURB', provider_form_link: 'https://example.com/own' })).backup_sheets;
    out.gone = !rtsWaitingRows().some(x => x.request_id === u.request_id);
    u.status = 'Voided'; out.voided = rtsLateLine(u); u.status = keep.status;
    // a record that already has its Return to Stock line never gets a second one
    const has = APP.data.service.find(x => rtsOriginLine(x));
    out.noSecond = has ? rtsLateLine(Object.assign({}, has, { return_billed_at: now })) : 'none found';
    // the screen is old: it still shows the unit sitting in stock with no line, but a technician has taken it
    const base = Object.assign({}, keep, { billing_hold: true, return_billed_at: '', status: 'TRT Stock', db_billing_status: '', bill_work_done: '' });
    const click = async (row, line) => { Object.assign(u, base); dbRow = row; dbLine = line; result = [{ request_id: 'x' }]; writes.length = 0; await rtsBill('SW-4929'); return JSON.parse(JSON.stringify(writes)); };
    const note = 'RTS | Came from Katz Medical Group';
    out.staleTaken = await click({ status: 'in_progress', billing_hold: true, return_billed_at: null, check_in_notes: note }, null);
    out.staleFinished = await click({ status: 'stocked', billing_hold: true, return_billed_at: null, check_in_notes: note }, { work_done: 'REPAIR' });
    out.untouched = await click({ status: 'stocked', billing_hold: true, return_billed_at: null, check_in_notes: note }, null);
    out.alreadyDone = await click({ status: 'shipped', billing_hold: false, return_billed_at: now, check_in_notes: note }, { work_done: 'REFURB' });
    window.prompt = () => '';
    out.noClinicCancel = await click({ status: 'shipped', billing_hold: true, return_billed_at: null, check_in_notes: 'RTS' }, { work_done: 'REFURB' });
    window.prompt = () => 'Test Clinic';
    out.noClinicTyped = await click({ status: 'shipped', billing_hold: true, return_billed_at: null, check_in_notes: 'RTS' }, { work_done: 'REFURB' });
    return out;
  }, { jobs, users, lines });
  await br.close();
  const late1 = (x) => x.length === 1 && !!x[0].patch.return_billed_at;
  ok(late1(r.staleTaken), 'old screen, a technician grabbed the unit a moment ago: the return is still billed as its own line');
  ok(late1(r.staleFinished), "old screen, a technician already finished the unit: the return is still billed as its own line");
  ok(r.untouched.length === 1 && !r.untouched[0].patch.return_billed_at && r.untouched[0].filters.some(f => f[1] === 'status' && f[2] === 'stocked'), 'a unit nobody touched bills the normal way, and only while it is still in stock');
  ok(r.alreadyDone.length === 0, 'a return someone else already billed is not billed again');
  ok(r.noClinicCancel.length === 0, 'no clinic name on the return: it asks, and bills nothing without one');
  ok(late1(r.noClinicTyped) && r.noClinicTyped[0].patch.check_in_notes === 'RTS | Came from Test Clinic', 'no clinic name on the return: the typed clinic is saved with it');
  ok(r.late && r.adminSees, 'a return whose unit was taken, worked on and sent out is still on the list for an admin');
  ok(/Return not billed yet/.test(r.note), 'its row says the return is not billed yet and where the unit went');
  ok(r.deskOld === true, 'a return that was stuck before the fix is on the check-in desk list too, so it can be gone back and billed');
  ok(r.deskNew === true, 'a new return taken by a technician stays on the check-in desk list');
  ok(r.noWrites === 0, 'saying no to the confirmation writes nothing');
  ok(/adds one Return to Stock line under Katz Medical Group/.test(r.question), 'the confirmation names the clinic and says what will happen');
  ok(r.writes.length === 1 && r.writes[0].table === 'service_requests', 'saying yes makes exactly one write');
  const w = r.writes[0] || { patch: {}, filters: [] };
  ok(!('actual_shock_count' in w.patch) && !('provider_form_link' in w.patch) && !('status' in w.patch), "the technician's shock count, the form link and the status are not overwritten");
  ok(w.filters.some(f => f[0] === 'is' && f[1] === 'return_billed_at' && f[2] === null) && w.filters.some(f => f[1] === 'billing_hold' && f[2] === true), 'the write only lands if the return is still unbilled');
  ok(/Already billed/.test(r.raceToast || ''), 'if someone else billed it first, the second person is told so');
  ok(!r.changed, 'no existing export row changes ' + (r.changed || ''));
  ok(r.nAfter === r.nBefore + 1 && r.added.length === 1, 'exactly one export row is added');
  const a = r.added[0] || {};
  ok(a.clinic === 'Katz Medical Group' && a.app_sn === 'OP155S007749', 'it is the unit, under the clinic it came from');
  ok(a.work_done === 'RETURN TO STOCK' && a.technician === '' && a.date === r.day, 'it says RETURN TO STOCK, names no technician and is dated the day it was billed');
  ok(JSON.stringify(a).includes('READY'), 'it is READY');
  ok(r.today === 1 && r.otherDay === 0, "it is in today's export and not in another day's");
  ok(JSON.stringify(r.returnLink) === JSON.stringify(['https://example.com/form']), 'the provider link is on the Return to Stock line');
  ok(r.formOnRecord && r.techLink === '', "the technician's line for a returned unit does not print the provider link");
  ok(r.techDoctor === '', "the technician's line for a returned unit does not print the doctor");
  ok(r.plainDoctor === 'Dr Example', 'a stock job that was never a return keeps its doctor');
  ok(r.openSheet, 'the technician has an Open sheet link on the active job');
  ok(r.plainLink === 'https://example.com/own', 'a stock job that was never a return keeps its own link');
  ok(r.gone, 'once billed it leaves the waiting list');
  ok(r.voided === null, 'a voided record prints no return line');
  ok(r.noSecond === null, 'a record that already has its Return to Stock line never gets a second');
  ok(sent === 0, 'nothing was sent to the database');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join('|'));
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PASS'); process.exitCode = fails ? 1 : 0;
})().catch(e => { console.log('ERR', e.stack || e.message); process.exitCode = 1; });
