// Rules from the 2026-10-05 call, on real production rows:
//  1. the ledger preview is not visible anywhere, even in a browser that has it switched on
//  2. a unit that went out as a replacement is "Assigned to <that clinic>", never TRT Stock shelf
//  3. VLOOKUP by clinic finds "Amazing Grace" from part of the name; app serial and SWID stay exact
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 2500`);
  const apps = await q(`SELECT * FROM applicators WHERE app_sn='OP155003932'`);
  const bill = await q(`SELECT request_id, tracking_number, confirmed_shipped_at FROM billing_entries WHERE request_id IN ('SW-3055','SW-3058')`); // tracking and scan confirmation live on the billing line, as in the real app
  const b = await chromium.launch({ executablePath: EXE }); const ctx = await b.newContext({ viewport: { width: 1000, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('tf_feature_ledger', '1'); } catch (e) {} }); // this browser has the ledger switched ON
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  await pg.evaluate(([users, raw, apps, bill]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {}));
    bill.forEach(b => { const row = APP.data.service.find(x => x.request_id === b.request_id); if (row) { row.tracking = b.tracking_number || ''; row.confirmed_shipped_at = b.confirmed_shipped_at || ''; } });
    APP.data.applicators = apps.map(a => Object.assign({ current_owner_clinic: '', last_status: 'Shipped' }, a));
    APP.data.customers = APP.data.customers || [];
    buildNav();
  }, [users, raw, apps, bill]);
  ok(await pg.evaluate(() => ledgerFlagOn()), 'setup: the ledger is ON in this browser (so the test is fair)');
  ok(!(await pg.evaluate(() => [...document.querySelectorAll('.nav-item')].some(n => /Replacements/i.test(n.textContent)))), 'the Replacements preview is not in the menu');

  // 2 + 1: the Lookup screen for the Amazing Grace unit
  await pg.evaluate(() => { goTo('seriallookup'); document.getElementById('serialLookupInput').value = 'OP155003932'; submitSerialLookup(); });
  await pg.waitForTimeout(1500);
  const lk = await pg.evaluate(() => document.getElementById('serialLookupResult').innerText);
  ok(!/Where this unit is now/i.test(lk) && !/movement ledger/i.test(lk) && !/TRT Stock shelf/i.test(lk), 'Lookup no longer shows the ledger box ("Where this unit is now · from the movement ledger", "TRT Stock shelf")');
  // 2026-10-07 (Isaac): out at the clinic only once the shipment is scanned. This one was scanned on Oct 2.
  ok(/Out at the clinic · Amazing Grace Aesthetics/.test(lk), 'Lookup says it is "Out at the clinic · Amazing Grace Aesthetics" (shipment confirmed)');
  console.log('        ->', (lk.match(/right now:[^\n]*/i) || [''])[0]);

  // 3: Client History VLOOKUP
  const vl = async (field, value) => pg.evaluate(async ([field, value]) => { goTo('history'); document.getElementById('vlookupField').value = field; document.getElementById('vlookupValue').value = value; await runVlookup(); return document.getElementById('vlookupResult').innerText; }, [field, value]);
  let r = await vl('clinic', 'Amazing Grace');
  ok(/Amazing Grace Aesthetics/.test(r), 'clinic "Amazing Grace" finds Amazing Grace Aesthetics (part of the name)');
  r = await vl('clinic', 'amazing grace aesthetics');
  ok(/Amazing Grace Aesthetics/.test(r), 'and in any letter case, and the full name');
  r = await vl('clinic', 'grace');
  ok(/Amazing Grace Aesthetics/.test(r), 'and a single word');
  const rows = await pg.evaluate(() => document.querySelectorAll('#vlookupResult tbody tr').length);
  ok(rows >= 1, 'it lists the matches (' + rows + ' row)');
  r = await vl('clinic', 'zzzzqq');
  ok(/Nothing matching/.test(r), 'a name that matches nothing says so');
  r = await vl('app_sn', 'OP15500393');
  ok(/No exact match/.test(r), 'an app serial is still exact only (a fragment finds nothing)');
  r = await vl('app_sn', 'OP155003932');
  ok(/OP155003932/.test(r), 'the full serial still finds it');
  const swid = raw.find(x => /Amazing Grace/i.test(x.clinic_name) && x.swid > 1);
  if (swid) { r = await vl('swid', String(swid.swid)); ok(/Amazing Grace/.test(r), 'SWID ' + swid.swid + ' still finds the clinic'); }
  // the box tells people what it accepts
  const ph = await pg.evaluate(() => { const s = document.getElementById('vlookupField'); s.value = 'clinic'; s.dispatchEvent(new Event('change')); return document.getElementById('vlookupValue').placeholder; });
  ok(/part of the name/.test(ph), 'the box says clinic names can be partial (' + ph + ')');

  // the history screen shows no ledger strip either
  await pg.evaluate(() => { goTo('history'); });
  await pg.waitForTimeout(800);
  ok(!(await pg.evaluate(() => /movement ledger/i.test(document.body.innerText))), 'Client History shows no ledger strip');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
