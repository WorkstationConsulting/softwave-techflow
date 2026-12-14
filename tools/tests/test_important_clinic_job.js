// Isaac 2026-11-24 (Barrington Back and Body): an Important List entry with no full serial ("OP155", a replacement for an app that is not here)
// must follow the clinic's open job: status, where it is now, and the Final QC green block. Full-serial entries keep matching by serial.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    APP.session = { user_id: 'u1', name: 'Danny', role: 'tech', view_only: false };
    const mk = (id, sn, clinic, status, at, tech) => ({ request_id: id, app_sn: sn, clinic, status, checked_in_at: at, date: at, technician: tech || '', voided: false });
    const alert = (id, sn, clinic, picked) => ({ alert_id: id, timestamp: '2026-11-24T18:14:00Z', created_by: 'Taylor', clinic, app_sn: sn, app_type: '100 APP', priority_set: 'Overnight', reason: 'REPLACING APP NOT HERE', resolved: false, picked_up_by_id: picked || null, picked_up_by: picked ? 'Danny' : '' });
    const o = {};
    // job checked in BEFORE the entry was added, now in Danny's Active Jobs, no serial of its own
    APP.data.service = [mk('J1', '', 'Barrington Back and Body', 'In Progress', '2026-11-24T16:00:00Z', 'Danny'), mk('J0', 'OP155S000111', 'Barrington Back and Body', 'Shipped', '2026-11-10T16:00:00Z')];
    const a = alert('a1', 'OP155', 'Barrington Back and Body', 'u1'); APP.data.priorityAlerts = [a];
    o.status = importantStatus(a); o.job = (importantJobFor(a) || {}).request_id; o.row = importantRowHtml(a); o.board = boardHasClinicJob(APP.data.service[0]);
    // a finished old job of the same clinic is not mistaken for it
    APP.data.service = [mk('J0', 'OP155S000111', 'Barrington Back and Body', 'Shipped', '2026-11-10T16:00:00Z')]; o.oldOnly = importantStatus(a);
    // another clinic is not matched
    APP.data.service = [mk('J2', '', 'Other Clinic', 'In Progress', '2026-11-24T16:00:00Z', 'Danny')]; o.other = importantStatus(a); o.otherBoard = boardHasClinicJob(APP.data.service[0]);
    // a full serial still matches by serial, not clinic
    const f = alert('a2', 'OP155S000222', 'Barrington Back and Body', 'u1'); APP.data.priorityAlerts = [f];
    APP.data.service = [mk('J3', 'OP155S000222', 'Somewhere Else', 'Pending Final QC', '2026-11-24T16:00:00Z'), mk('J4', '', 'Barrington Back and Body', 'In Progress', '2026-11-24T16:00:00Z', 'Danny')];
    o.full = importantStatus(f); o.fullBoardClinic = boardHasClinicJob(APP.data.service[1]);
    // 12/14/2026 (West Texas): a unit that ARRIVES from the clinic is not the job of a "not here" entry, and claiming it must not take the entry over
    const w = alert("a3", "OP155S", "West Texas Wellness Center", "u1"); APP.data.priorityAlerts = [w];
    const sent = Object.assign(mk("S1", "", "West Texas Wellness Center", "Shipped", "2026-11-24T19:00:00Z", "Danny"), { replacement_sn: "OP155S008635", work_done: "REPLACEMENT FOR APP NOT HERE" });
    const came = mk("A1", "OP155S006982", "West Texas Wellness Center", "Checked In", "2026-11-24T20:00:00Z");
    APP.data.service = [sent, came]; o.wtJob = (importantJobFor(w) || {}).request_id;
    APP.data.service = [came]; o.wtOnlyArrival = (importantJobFor(w) || {}).request_id || "none";
    APP.data.service = [mk('H1', 'OP155S005167', 'West Texas Wellness Center', 'Pending Final QC', '2026-09-17T16:00:00Z', 'Danny')]; o.oldUnit = (importantJobFor(w) || {}).request_id || 'none';
    APP.data.service = [came];
    o.wtClaim = (importantAlertFor(came.clinic, came.app_sn, "u1", came) || {}).alert_id || "none";
    const here = Object.assign(alert("a4", "OP155S", "West Texas Wellness Center", "u1"), { reason: "REPAIR" }); APP.data.priorityAlerts = [here];
    o.hereJob = (importantJobFor(here) || {}).request_id; o.hereClaim = (importantAlertFor(came.clinic, came.app_sn, "u1", came) || {}).alert_id;
    return o;
  });
  ok(r.status === 'In progress' && r.job === 'J1', 'partial-serial entry follows the clinic job that was checked in before it: ' + r.status + ' ' + r.job);
  ok(/Barrington Back and Body/.test(r.row) && !/Not received yet/.test(r.row), 'row says where the job is, not "Not received yet"');
  ok(r.board === true, 'that job counts as on the board (Final QC green block / highlight)');
  ok(r.oldOnly === 'Assigned', 'an old finished job of the clinic is not mistaken for it: ' + r.oldOnly);
  ok(r.other === 'Assigned' && r.otherBoard === false, 'another clinic is not matched: ' + r.other);
  ok(r.full === 'Waiting for Final QC' && r.fullBoardClinic === false, 'a full-serial entry still follows its serial only: ' + r.full + ' ' + r.fullBoardClinic);
  ok(r.wtJob === "S1", "a later arrival does not take a not-here entry away from the unit we sent: " + r.wtJob);
  ok(r.wtOnlyArrival === "none" && r.wtClaim === "none", "a not-here entry neither follows nor claims a unit that arrived: " + r.wtOnlyArrival + " " + r.wtClaim);
  ok(r.oldUnit === 'none', 'a unit that was in the shop before a not-here entry is not its job: ' + r.oldUnit);
  ok(r.hereJob === "A1" && r.hereClaim === "a4", "an entry for a unit that IS here still follows the arrival: " + r.hereJob + " " + r.hereClaim);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
