// Who sees which tabs: with no table / no row every menu is EXACTLY what it was; hidden tabs go, extra tabs are added once, nobody is left with an empty menu;
// only an access manager can save (and only changed people are sent); the panel, save call and CSV behave. Real staff and roles from production. Writes stubbed. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; const out = {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.users = users; APP.data.applicators = []; APP.data.service = [];
    const as = (u) => { APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; };
    const menu = () => { buildNav(); return [...document.querySelectorAll('#sidebarNav .nav-item')].map(n => n.dataset.view || n.textContent.trim()); };
    const active = users.filter(u => u.active);
    // 1. no table / no rows: identical menus for every real person
    APP.data.tabAccess = undefined; APP.tabAccessReady = false;
    const base = {}; active.forEach(u => { as(u); base[u.user_id] = menu(); });
    APP.data.tabAccess = {}; APP.tabAccessReady = true;
    out.sameWhenEmpty = active.every(u => { as(u); return JSON.stringify(menu()) === JSON.stringify(base[u.user_id]); });
    out.people = active.length;
    // 2. hide + add
    const tech = active.find(u => u.role === 'tech' && base[u.user_id].length > 5), cs = active.find(u => u.role === 'cs'), admin = active.find(u => u.role === 'admin');
    as(tech); const techBase = base[tech.user_id];
    APP.data.tabAccess = { [tech.user_id]: { user_id: tech.user_id, hidden_tabs: ['history'], extra_tabs: ['seriallookup', 'seriallookup', 'nonsense', 'live'], can_manage: false } };
    const m1 = menu(); out.techBase = techBase; out.techHidden = m1;
    // 3. never empty
    const all = tabCatalog().map(c => c.id);
    APP.data.tabAccess = { [tech.user_id]: { user_id: tech.user_id, hidden_tabs: all, extra_tabs: [], can_manage: false } };
    out.techAllHidden = menu();
    // 4. loader
    sb.from = (tb) => ({ select: () => Promise.resolve({ data: null, error: { message: 'relation "user_tab_access" does not exist' } }) });
    APP.tabAccessReady = true; out.loadMissing = await tabAccessLoad(); out.readyAfterMissing = tabAccessReady();
    const row = { user_id: tech.user_id, hidden_tabs: ['history'], extra_tabs: [], can_manage: false };
    sb.from = (tb) => ({ select: () => Promise.resolve({ data: [row], error: null }) });
    APP.data.tabAccess = {}; out.loadChanged = await tabAccessLoad(); out.loadSame = await tabAccessLoad(); out.readyAfterLoad = tabAccessReady(); out.mapHasTech = !!tabAccessFor(tech.user_id);
    // 5. panel + save
    const generic = (rows) => (tb) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: rows, error: null }).then(res, rej); return () => ch; } }); return ch; };
    sb.from = generic(users); try { goTo('users'); } catch (e) {} await new Promise(r => setTimeout(r, 400));
    const calls = []; sb.rpc = async (name, params) => { calls.push({ name, params }); return { data: null, error: null }; };
    sb.from = (tb) => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ user_id: admin.user_id, hidden_tabs: ['audit'], extra_tabs: [], can_manage: true }], error: null }).then(res, rej); return () => ch; } }); return ch; };
    as(admin); APP.data.tabAccess = { [admin.user_id]: { user_id: admin.user_id, hidden_tabs: [], extra_tabs: [], can_manage: true } }; APP.tabAccessReady = true; APP.ui.tabDraft = {};
    document.getElementById('tabAccessPanel').style.display = ''; renderTabAccessPanel();
    const boxes = () => [...document.querySelectorAll('#tabAccessPanel input[type=checkbox]')];
    out.boxes = boxes().length; out.disabledAsManager = boxes().filter(x => x.disabled).length;
    const pu = APP.data.users.filter(u => u.active); out.panelPeople = pu.length; const adminRowIdx = pu.findIndex(u => u.user_id === admin.user_id);
    out.selfTeamLocked = (() => { const cat = tabCatalog(), i = cat.findIndex(c => c.id === 'users'); const b = boxes()[adminRowIdx * cat.length + i]; return b && b.disabled; })();
    // flip one box for the tech: tick Billing Log (an extra tab for a tech)
    const cat = tabCatalog(), techRow = pu.findIndex(u => u.user_id === tech.user_id), bi = cat.findIndex(c => c.id === 'seriallookup');
    const cb = boxes()[techRow * cat.length + bi]; out.techBillingBefore = cb.checked; cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    out.saveLabel = (document.getElementById('tabAccessSaveBtn') || {}).textContent;
    await saveTabAccess();
    out.calls = calls.map(c => ({ n: c.name, who: c.params.p_user === tech.user_id ? 'tech' : 'other', actor: c.params.p_actor === admin.user_id, h: c.params.p_hidden, e: c.params.p_extra }));
    // non-manager: read only, cannot save
    as(tech); APP.data.tabAccess = {}; APP.ui.tabDraft = {}; renderTabAccessPanel(); out.nonManagerEnabled = boxes().filter(x => !x.disabled).length; out.nonManagerSaveBtn = !!document.getElementById('tabAccessSaveBtn');
    calls.length = 0; await saveTabAccess(); out.nonManagerCalls = calls.length;
    // not switched on
    APP.tabAccessReady = false; renderTabAccessPanel(); out.notOn = document.getElementById('tabAccessPanel').innerText.trim().slice(0, 60);
    // csv
    APP.tabAccessReady = true; let csv = ''; const RB = window.Blob; window.Blob = function (p) { csv = p[0]; return new RB(p); }; exportTabAccessCsv(); window.Blob = RB;
    out.csvHead = csv.split('\r\n')[0]; out.csvRows = csv.split('\r\n').length - 1;
    out.techName = tech.name; out.dbg = { techBase, m1, billingIn: techBase.includes("billing") }; out.techBaseLen = techBase.length;
    return out;
  }, { users });
  await b.close(); 
  ok(r.sameWhenEmpty, 'with no table / no rows, EVERY menu is exactly what it was (' + r.people + ' real people checked)');
  const techBase = r.techBase, m1 = r.techHidden;
  ok(!m1.includes('history') && techBase.includes('history'), 'a hidden tab is removed from that person\'s menu');
  ok(m1.includes('seriallookup') && !techBase.includes('seriallookup') && m1.filter(x => x === 'seriallookup').length === 1, 'an extra tab their role lacks is added, once ' + JSON.stringify({ base: techBase, now: m1 }));
  ok(!m1.includes('nonsense') && m1.filter(x => x === 'live').length === techBase.filter(x => x === 'live').length, 'an unknown tab id is ignored and a tab they already had is not duplicated');
  ok(r.techAllHidden.length > 5, 'hiding everything never leaves an empty menu (' + r.techAllHidden.length + ' items)');
  ok(r.loadMissing === false && r.readyAfterMissing === false, 'no table yet: the loader says so quietly and the menu keeps working');
  ok(r.loadChanged === true && r.loadSame === false && r.readyAfterLoad && r.mapHasTech, 'with the table: choices load, and an unchanged reload says nothing changed');
  ok(r.boxes > 20 && r.disabledAsManager === 1 && r.selfTeamLocked, 'manager sees a grid of tick boxes; the only locked one is their own Team tab (no locking yourself out)');
  ok(r.techBillingBefore === false && /Save changes \(1 person\)/.test(r.saveLabel), 'ticking one box says exactly "' + r.saveLabel + '"');
  ok(r.calls.length === 1 && r.calls[0].n === 'set_user_tab_access' && r.calls[0].who === 'tech' && r.calls[0].actor && r.calls[0].e.includes('seriallookup') && Array.isArray(r.calls[0].h), 'saving sends ONE call for ONLY the changed person, naming the acting manager: ' + JSON.stringify(r.calls));
  ok(r.nonManagerEnabled === 0 && !r.nonManagerSaveBtn && r.nonManagerCalls === 0, 'a person who is not an access manager sees every box locked, no Save button, and cannot send a save');
  ok(/not switched on/.test(r.notOn), 'without the table the panel says plainly it is not switched on: "' + r.notOn + '"');
  ok(/^﻿?Person,Role,/.test(r.csvHead) && r.csvRows === r.panelPeople, 'the download lists every active person against every tab (' + r.csvRows + ' people vs ' + r.panelPeople + ') head=' + JSON.stringify(r.csvHead.slice(0, 20)));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
