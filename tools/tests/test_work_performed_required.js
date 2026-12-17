// Isaac 12/17/2026 (OP155S003358): Outcome picked, Work Performed left on Select..., job went to Final QC and billing with no work done. Rule: a job cannot be sent on without Work Performed. Writes are STUBBED.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, '../../apps/techflow/src/index.html');
const t = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 700`);
  const b = await chromium.launch({ executablePath: EXE });
  const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2200);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  await pg.evaluate(([users, raw]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {})); buildNav();
    // a clearly fake clinic job being worked
    const fake = mapServiceRow({ request_id: 'SW-ZZ1', app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'in_progress', technician: me.user_id,
      work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {});
    fake.technician = 'Isaac'; APP.data.service.unshift(fake);
    APP.data.workTypes = [...new Set(['REFURB','REPAIR','REPAIR-REFURB','RETURN TO STOCK','REPLACEMENT','REPLACEMENT FOR APP NOT HERE','REPAIR-SENT TO MTS','CHECKED/CLEANED'])];
    window.__calls = []; window.__toasts = [];
    window.api = async (name, p) => { window.__calls.push([name, JSON.parse(JSON.stringify(p || {}))]); return name === 'list_ready_queue' ? [] : { status: 'ok', request_id: p && p.request_id }; };
    window.toast = (m) => window.__toasts.push(m); window.confirm = () => true; window.alert = () => {};
    window.__providerAsked = 0; window.openNoProviderFormConfirm = (a, b2, cb) => { window.__providerAsked++; cb(); };
    goTo('mywork'); renderActiveJobs();
  }, [users, raw]);
  await pg.waitForTimeout(800);

  const set = (jwp, jout, jw) => pg.evaluate(([a, b2, c]) => { const g = (i) => document.getElementById(i + '-SW-ZZ1'); g('jwp').value = a; g('jout').value = b2; g('jw').value = c; { const jt = g('jt'); jt.value = [...jt.options].map(o => o.value).find(v => v) || ''; } g('jpl') && (g('jpl').value = ''); window.__calls.length = 0; window.__toasts.length = 0; }, [jwp, jout, jw]);
  console.log('card:', await pg.evaluate(() => { const g=(i)=>document.getElementById(i+'-SW-ZZ1'); return JSON.stringify({jt:g('jt')&&g('jt').value, jw:g('jw')&&[...g('jw').options].map(o=>o.value).slice(0,6), jout:g('jout')&&[...g('jout').options].map(o=>o.value)}); }));
  const has = await pg.evaluate(() => !!document.getElementById('jwp-SW-ZZ1') && !!document.getElementById('jout-SW-ZZ1'));
  ok(has, 'the card has the Work Performed and Outcome boxes');
  await set('', 'return_to_customer|HERE', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  let c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), toasts: window.__toasts }));
  ok(!c.calls.includes('update_status') && c.toasts.some(m => /Select Work Performed/.test(m)), 'Outcome picked, Work Performed empty: refused with a clear message, nothing saved ' + JSON.stringify(c).slice(0, 300));
  await set('repair', 'return_to_customer|HERE', 'REPAIR');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), toasts: window.__toasts }));
  ok(!c.toasts.some(m => /Select Work Performed/.test(m)), 'with Work Performed chosen the work-performed rule does not block ' + JSON.stringify(c).slice(0, 300));
  await set('', '', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', false)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ toasts: window.__toasts }));
  ok(!c.toasts.some(m => /Select Work Performed/.test(m)), 'a plain Save (not sending on) is not blocked by it');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
