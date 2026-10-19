// Isaac 2026-10-19 (after staging): search box (serial / clinic) over the waiting lists; "added by .. on .." on a flagged Ready Queue row;
// the bell is light blue like Grab; the notification panel stays inside a half-width window. Real page, computed styles, server stubbed.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  for (const width of [1500, 760]) {
    const pg = await b.newPage({ viewport: { width, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    const r = await pg.evaluate(async ({ users }) => {
      window.toast = () => {};
      const techs = users.filter(u => u.role === 'tech' && u.active), [t1, t2] = techs, admin = users.find(u => u.role === 'admin' && u.active);
      APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
      APP.session = { user_id: t1.user_id, name: t1.name, initials: t1.initials, role: 'tech', colorIdx: 0 };
      const mk = (id, tech, clinic, sn) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status: 'waiting_replacement', technician: tech.user_id, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {});
      APP.data.service = [mk('SW-S1', t1, 'Alpha Chiropractic', 'OP155S99A001'), mk('SW-S2', t2, 'Bravo Wellness', 'OP155S99B002'), mk('SW-S3', t2, 'Charlie Health', 'OP155S99C003')];
      sb.from = () => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return () => ch; } }); return ch; };
      document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
      buildNav(); goTo('mywork'); await new Promise(r => setTimeout(r, 300));
      setSub(document.getElementById('stabActive'), 'sub-active'); renderWaitingReplacement();
      const out = {}; const inp = document.getElementById('waitSearch');
      const count = () => ({ mine: document.querySelectorAll('#waitingReplacementJobs .job-card').length, other: document.querySelectorAll('#otherWaitingJobs .job-card').length });
      out.rowShown = getComputedStyle(document.getElementById('waitSearchRow')).display !== 'none';
      out.all = count();
      inp.value = 'bravo'; inp.dispatchEvent(new Event('input')); out.byClinic = count();
      inp.value = 'c003'; inp.dispatchEvent(new Event('input')); out.bySn = count();
      inp.value = 'zzz'; inp.dispatchEvent(new Event('input')); out.none = { c: count(), msg: /No match/.test(document.getElementById('otherWaitingJobs').textContent) };
      inp.value = ''; inp.dispatchEvent(new Event('input')); out.cleared = count();
      out.sidebar = [...document.querySelectorAll('#sidebarNav .nav-item')].map(n => n.textContent.trim().replace(/\s+/g, ' ')).filter(x => /Waiting on/.test(x));
      // bell colour matches Grab, panel fits (measured on the Active Jobs tab, where the bell is visible)
      const bell = document.getElementById('moveFeedBell'); const grab = document.createElement('button'); grab.className = 'grab-btn'; document.body.appendChild(grab);
      out.bellBg = getComputedStyle(bell).backgroundColor; out.grabBg = getComputedStyle(grab).backgroundColor;
      bell.click(); await new Promise(r => setTimeout(r, 200));
      const pr = document.getElementById('notifPanel').getBoundingClientRect(); out.panel = { left: pr.left, right: pr.right, vw: innerWidth, shown: pr.width > 0 };
      document.body.click(); await new Promise(r => setTimeout(r, 100));
      // Ready Queue: a flagged row names who added it and when
      APP.data.priorityAlerts = [{ alert_id: 'A1', timestamp: '2026-10-19T15:30:00Z', created_by: admin.name, clinic: 'Bravo Wellness', app_sn: 'OP155S99B002', swid: '99999', priority_set: '2-Day', reason: 'x' }];
      const rq = mapServiceRow({ request_id: 'SW-R1', app_sn: 'OP155S99B002', clinic_name: 'Bravo Wellness', swid: 99999, status: 'checked_in', work_done: '', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {});
      APP.data.service = [rq]; readyQueueCache = [rq]; setSub(document.getElementById('stabReady'), 'sub-ready'); renderReadyQueueBody();
      const row = document.querySelector('#readyList .ready-row');
      out.rq = { text: row ? row.textContent.replace(/\s+/g, ' ') : '', red: row ? row.style.borderLeft.includes('3px') : false, admin: admin.name };
      return out;
    }, { users });
    console.log('--- window width ' + width);
    ok(r.rowShown, 'the search box shows when something is waiting');
    ok(r.all.mine === 1 && r.all.other === 2, 'no search: all rows listed ' + JSON.stringify(r.all));
    ok(r.byClinic.mine === 0 && r.byClinic.other === 1, 'search by clinic ("bravo") narrows both lists ' + JSON.stringify(r.byClinic));
    ok(r.bySn.other === 1 && r.bySn.mine === 0, 'search by serial ("c003") finds it ' + JSON.stringify(r.bySn));
    ok(r.none.c.other === 0 && r.none.msg, 'no match says so');
    ok(r.cleared.mine === 1 && r.cleared.other === 2, 'clearing the search brings everything back');
    ok(r.sidebar.some(x => /^Waiting on Replacements/.test(x)), 'sidebar item reads "Waiting on Replacements"');
    ok(r.rq.red && r.rq.text.includes('added by ' + r.rq.admin + ' on Oct 19'), 'flagged Ready Queue row is red and reads: ' + (r.rq.text.match(/added by.*/) || [''])[0]);
    ok(r.bellBg === r.grabBg && r.bellBg !== 'rgba(0, 0, 0, 0)', 'bell background is the same light blue as the Grab button: ' + r.bellBg + ' vs ' + r.grabBg);
    ok(r.panel.shown && r.panel.left >= 0 && r.panel.right <= r.panel.vw, 'notification panel is fully inside the window: ' + JSON.stringify(r.panel));
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    await pg.close();
  }
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
