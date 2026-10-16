// Team Management: the Edit User / Add Team Member panel opens, and an admin can set a person's password (isaac 2026-10-12: "admin setup password for users not working").
// Real panel markup, the server stubbed. Writes nothing. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = { thrown: [] };
    APP.session = { user_id: 'u-admin', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
    APP.data.users = [{ user_id: 'u-admin', name: 'Isaac', role: 'admin', active: true, can_stage_ship: false }, { user_id: 'u-tech', name: 'Fake Tech', initials: 'FT', role: 'tech', active: true, can_final_qc: false, view_only: false, can_triage_ready_queue: false, can_stage_ship: true }];
    window.toast = (m) => { (out.toasts = out.toasts || []).push(String(m)); };
    const run = (label, fn) => { try { fn(); } catch (e) { out.thrown.push(label + ': ' + e.message); } };
    // 1. open for an existing person
    run('edit', () => openDrawer('u-tech'));
    out.edit = { open: document.getElementById('userDrawer').classList.contains('open'), name: document.getElementById('editName').value, role: document.getElementById('editRole').value, stage: document.getElementById('editCanStageShip') && document.getElementById('editCanStageShip').checked, title: document.getElementById('drawerTitle').textContent };
    closeDrawer();
    // 2. open for a new person
    run('add', () => openDrawer(null));
    out.add = { open: document.getElementById('userDrawer').classList.contains('open'), name: document.getElementById('editName').value, title: document.getElementById('drawerTitle').textContent, stage: document.getElementById('editCanStageShip') && document.getElementById('editCanStageShip').checked };
    closeDrawer();
    // 3. set an existing person's password: the admin confirms, then the two server calls go through with the new password
    const calls = []; sb.rpc = async (name, args) => { calls.push({ name, args: JSON.parse(JSON.stringify(args)) }); return { data: name === 'admin_upsert_user' ? args.p_target_id : null, error: null }; };
    window.confirmAdminPin = async () => 'admin-confirm-pw'; window.logAudit = async () => {}; window.renderUsers = async () => {};
    run('edit again', () => openDrawer('u-tech'));
    document.getElementById('editPin').value = 'new-secret-pw';
    await saveUserAction(); await new Promise(r => setTimeout(r, 100));
    out.saveCalls = calls.map(c => c.name); out.setPin = calls.find(c => c.name === 'admin_set_user_pin'); out.upsert = calls.find(c => c.name === 'admin_upsert_user');
    return out;
  });
  console.log(JSON.stringify({ thrown: r.thrown, edit: r.edit, add: r.add, saveCalls: r.saveCalls }));
  ok(r.thrown.length === 0, 'opening the Edit User and Add Team Member panels does not crash: ' + (r.thrown.join(' | ') || 'no errors'));
  ok(r.edit && r.edit.open && r.edit.name === 'Fake Tech' && /Edit User/.test(r.edit.title) && r.edit.stage === true, 'the Edit User panel opens filled with the person\'s details, including their Stage & Ship box');
  ok(r.add && r.add.open && r.add.name === '' && /Add Team Member/.test(r.add.title) && r.add.stage === false, 'the Add Team Member panel opens empty');
  ok(JSON.stringify(r.saveCalls) === JSON.stringify(['admin_upsert_user', 'admin_set_user_pin']), 'saving sends the person\'s details and then the new password: ' + JSON.stringify(r.saveCalls));
  ok(r.setPin && r.setPin.args.p_new_pin === 'new-secret-pw' && r.setPin.args.p_target_id === 'u-tech' && r.setPin.args.p_admin_id === 'u-admin', 'the new password goes to the right person, with the admin who confirmed it');
  ok(r.upsert && r.upsert.args.p_can_stage_ship === true && r.upsert.args.p_name === 'Fake Tech', 'their other details (Stage & Ship, name) are sent unchanged');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
