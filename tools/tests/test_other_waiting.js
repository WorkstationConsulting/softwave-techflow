// "My Replacements" + a drop-down "Other Techs Waiting on Replacement" (Isaac, 2026-10-19). Everyone's waiting jobs are listed with the tech's name; any tech can pick one up (it moves into their Active Jobs
// so they add the replacement serial); the pick-up is written to the Audit Log; the drop-down shows even when you have nothing of your own. Real page and functions, server stubbed. Optional argv[2] = page to test.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + require('../lib/env').supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + require('../lib/env').supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const real = await q("select request_id from service_requests where status='waiting_replacement' and not voided");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, real }) => {
    window.toast = () => {}; window.renderActiveJobs = () => {}; window.confirm = () => true;
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const techs = users.filter(u => u.role === 'tech' && u.active); const [t1, t2, t3] = techs;
    APP.data.users = users; APP.data.applicators = [];
    const mk = (id, tech, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'waiting_replacement', technician: tech.user_id, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const out = {};
    out.heading = document.querySelector('#waitingReplacementSection .p-title').textContent.trim().replace(/\s+/g, ' ');
    APP.data.service = [mk('SW-O001', t1, {}), mk('SW-O002', t2, {}), mk('SW-O003', t3, {}), mk('SW-O004', t2, { status: 'in_progress' }),
      mapServiceRow({ request_id: 'SW-O005', app_sn: 'OP155S990005', clinic_name: 'ZZ', swid: 1, status: 'waiting_replacement', technician: t2.user_id, voided: true, work_done: 'REPAIR-SENT TO MTS', checked_in_at: '2026-10-10T15:00:00Z' }, {})];
    as(t1); renderWaitingReplacement();
    const sec = document.getElementById('otherWaitingSection');
    out.t1 = { shown: sec.style.display !== 'none', open: sec.open, count: document.getElementById('otherWaitingCount').textContent, names: [...document.querySelectorAll('#otherWaitingJobs .j-meta b')].map(x => x.textContent), mine: document.querySelectorAll('#waitingReplacementJobs .job-card').length };
    APP.data.service = [mk('SW-O002', t2, {})]; as(t1); renderWaitingReplacement();
    out.noneOfMine = { dropdown: document.getElementById('otherWaitingSection').style.display !== 'none', mineSection: document.getElementById('waitingReplacementSection').style.display, mineMsg: document.getElementById('waitingReplacementJobs').textContent.trim(), n: document.querySelectorAll('#otherWaitingJobs .job-card').length };
    APP.data.service = [mk('SW-O001', t1, {})]; renderWaitingReplacement(); out.alone = { shown: document.getElementById('otherWaitingSection').style.display !== 'none', msg: document.getElementById('otherWaitingJobs').textContent.trim(), tab: document.getElementById('replacementsTabCount').textContent };
    APP.data.service = [mk('SW-O002', t2, {})]; as(t1); renderWaitingReplacement();
    const calls = [], audits = []; window.api = async (n, p) => { calls.push({ n, p }); return { request_id: p.request_id }; };
    sb.from = (tb) => ({ insert: (p) => { if (tb === 'audit_log') audits.push(p); return Promise.resolve({ error: null }); } });
    document.querySelector('#otherWaitingJobs button').click(); await new Promise(r => setTimeout(r, 200));
    out.pick = { calls: calls.map(c => ({ n: c.n, status: c.p.status, techId: c.p.technician_id })), audit: audits.map(a => a.action + ' | ' + a.detail), me: t1.name, meId: t1.user_id, from: t2.name };
    window.confirm = () => false; calls.length = 0; audits.length = 0; await pickUpWaitingReplacement('SW-O002'); out.declined = calls.length + audits.length;
    window.confirm = () => true; APP.data.service = [mk('SW-O002', t2, { status: 'in_progress' })]; calls.length = 0; await pickUpWaitingReplacement('SW-O002'); out.stale = calls.length;
    return out;
  }, { users, real });
  await b.close();
  ok(/^My Replacements/.test(r.heading), 'the section is now called "' + r.heading + '"');
  ok(r.t1.shown && !r.t1.open && /2/.test(r.t1.count) && r.t1.mine === 1, 'the drop-down shows other techs waiting jobs (' + r.t1.count + '), is closed by default, and my own list still shows my one job');
  ok(r.t1.names.length === 2 && !r.t1.names.includes(r.pick.me) && r.t1.names.every(Boolean), 'each shows whose it is, never mine, and never a job that is not waiting or is voided: ' + JSON.stringify(r.t1.names));
  ok(r.noneOfMine.dropdown && r.noneOfMine.n === 1 && /Nothing of yours/.test(r.noneOfMine.mineMsg), 'someone with nothing of their own still gets the drop-down, and a plain line in their own list: "' + r.noneOfMine.mineMsg + '"');
  ok(r.alone.shown && /Nobody else/.test(r.alone.msg) && r.alone.tab === '1', 'when nobody else is waiting the drop-down says so, and the tab counts my own one job: "' + r.alone.msg + '", tab ' + r.alone.tab);
  ok(r.pick.calls.length === 1 && r.pick.calls[0].n === 'update_status' && r.pick.calls[0].status === 'In Progress' && r.pick.calls[0].techId === r.pick.meId, 'picking up moves the job to my Active Jobs under my name: ' + JSON.stringify(r.pick.calls));
  ok(r.pick.audit.length === 1 && /Picked up a waiting replacement/.test(r.pick.audit[0]) && r.pick.audit[0].includes(r.pick.from) && r.pick.audit[0].includes(r.pick.me), 'the pick-up is in the Audit Log, naming both people: ' + r.pick.audit[0]);
  ok(r.declined === 0, 'answering No changes nothing');
  ok(r.stale === 0, 'a job that is no longer waiting cannot be picked up');
  console.log('(for reference: ' + real.length + ' real jobs are waiting for a replacement right now)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
