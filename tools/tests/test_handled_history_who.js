// Handled history (12/03/2026): each entry says who added it, who it was assigned to and by whom, who did the work, and who marked it handled.
// "Assigned by" comes from the audit line written with the assignment; it must never be taken from another entry's line. Made-up names, nothing is written.
// Run: node tools/tests/test_handled_history_who.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; APP.session = { user_id: 'a1', name: 'Ada', role: 'admin', view_only: false };
    APP.data.users = [['a1', 'Ada'], ['a2', 'Bea'], ['t1', 'Cal'], ['t2', 'Dee'], ['q1', 'Eve']].map(([user_id, name]) => ({ user_id, name, active: true, role: 'tech' }));
    window.techIdToName = (id) => (APP.data.users.find(u => u.user_id === id) || {}).name || '';
    const ent = (extra) => Object.assign({ alert_id: 'x', timestamp: '2026-12-01T14:00:00Z', created_by: 'Eve', app_sn: 'OP155S', clinic: 'Zz One Clinic', app_type: '500 S APP', reason: 'REPLACING APP NOT HERE', resolved: true, resolved_by: 'Eve', picked_up_by: 'Cal', picked_up_by_id: 't1', picked_up_at: '2026-12-01T15:01:13Z' }, extra || {});
    const line = (at, actor, detail, sn, action) => ({ created_at: '2026-12-01T' + at + 'Z', actor, detail, app_sn: sn === undefined ? 'OP155S' : sn, action: action || 'Important board entry assigned' });
    const lines = [
      line('15:00:00', 'a1', 'OP155S → Cal'),                       // this entry's assignment (the entry's clock is 73s ahead)
      line('15:00:10', 'a2', 'OP155S → Dee'),                       // somebody else's
      line('15:01:12', 'a2', 'OP155990001 → Cal', 'OP155990001'),   // another unit, closer in time
      line('11:00:00', 'a2', 'OP155S → Cal'),                       // hours earlier
    ];
    o.by = importantAssignedBy(ent(), lines);
    o.staging = importantAssignedBy(ent(), [line('15:00:00', 'a2', 'OP155S → Cal [staging]')]);
    o.linked = importantAssignedBy(ent({ app_sn: 'OP155S990009' }), lines);                       // the serial was filled in later: the prefix line still counts
    o.self = importantAssignedBy(ent(), [line('15:01:00', 't1', null, 'OP155S', 'Priority alert picked up')]);
    o.otherPickup = importantAssignedBy(ent(), [line('15:01:00', 't2', null, 'OP155S', 'Priority alert picked up')]);
    o.nothing = importantAssignedBy(ent(), []) + importantAssignedBy(ent({ picked_up_at: '', picked_up_by: '' }), lines);
    APP.data.service = [{ request_id: 'SW-A', app_sn: '', replacement_sn: 'OP155S990011', clinic: 'Zz One Clinic', status: 'Shipped', technician: 'Dee', created_at: '2026-12-01T15:00:00Z', checked_in_at: '2026-12-01T15:00:00Z', voided: false }];
    const text = (e) => importantWhoCell(e, '12/1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    o.cell = text(ent({ assigned_by: 'Ada' })); o.took = text(ent({ assigned_by: 'Cal' }));
    o.empty = text(ent({ clinic: 'Zz Nobody', created_by: '', picked_up_by: '', resolved_by: '' }));
    o.escaped = importantWhoCell(ent({ created_by: '<b>x</b>' }), '').indexOf('<b>x</b>') < 0;
    APP.data.priorityAlertsHistory = [ent({ assigned_by: 'Ada', resolved_at: '2026-12-01T20:00:00Z' })]; renderImportantSpreadsheetHistoryTable();
    o.table = [...document.querySelectorAll('#impSpreadHistoryBody tr.imp-dayrow td:last-child')].map(td => td.textContent.replace(/\s+/g, ' ')).join('|');
    return o;
  });
  ok(r.by === 'Ada' && r.staging === 'Bea', 'assigned by is the person whose assignment line matches the assignee, serial and time: ' + r.by + ', ' + r.staging);
  ok(r.linked === 'Ada', 'a serial filled in after assigning still finds it');
  ok(r.self === 'Cal' && r.otherPickup === '', 'taking an entry yourself counts, someone else picking another one does not');
  ok(r.nothing === '', 'no line, or never assigned, names nobody');
  ok(/Added by Eve/.test(r.cell) && /Assigned to Cal by Ada/.test(r.cell) && /Work by Dee/.test(r.cell) && /Handled by Eve/.test(r.cell), 'the history shows all four: ' + r.cell);
  ok(/Assigned to Cal \(took it\)/.test(r.took), 'taking it yourself reads "took it"');
  ok(/Added by —/.test(r.empty) && /Work by —/.test(r.empty) && !/undefined|null/.test(r.empty) && r.escaped, 'missing names show a dash and names are escaped: ' + r.empty);
  ok(/Assigned to Cal by Ada/.test(r.table), 'the history table uses it: ' + r.table);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
