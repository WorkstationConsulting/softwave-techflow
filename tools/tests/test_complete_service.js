// Complete service / replacement rules, in a real browser against real rows. Database writes are STUBBED (nothing is written).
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
      work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {});
    fake.technician = 'Isaac'; APP.data.service.unshift(fake);
    APP.data.workTypes = [...new Set(['REFURB','REPAIR','REPAIR-REFURB','RETURN TO STOCK','REPLACEMENT','REPLACEMENT FOR APP NOT HERE','REPAIR-SENT TO MTS','CHECKED/CLEANED'])];
    window.__calls = []; window.__toasts = [];
    window.api = async (name, p) => { window.__calls.push([name, JSON.parse(JSON.stringify(p || {}))]); return name === 'list_ready_queue' ? [] : { status: 'ok', request_id: p && p.request_id }; };
    window.toast = (m) => window.__toasts.push(m);
    window.__providerAsked = 0; window.openNoProviderFormConfirm = (a, b2, cb) => { window.__providerAsked++; cb(); };
    goTo('mywork'); renderActiveJobs();
  }, [users, raw]);
  await pg.waitForTimeout(800);

  // 1. button reads Complete service for a clinic RETURN TO STOCK job
  const btn = await pg.evaluate(() => document.getElementById('jdone-SW-ZZ1')?.textContent.trim());
  ok(btn === 'Complete service →', 'button says "Complete service →" (got: ' + btn + ')');
  const lbl = await pg.evaluate(() => document.getElementById('jdoneLabel-SW-ZZ1')?.textContent.trim());
  ok(/TRT Stock/.test(lbl) && !/Leithan/.test(lbl), 'caption says it returns to TRT Stock (got: ' + lbl + ')');

  // 2. outgoing clinic dropdown + autofill list exist
  const hasSel = await pg.evaluate(() => !!document.getElementById('joutsel-SW-ZZ1') && !!document.getElementById('joutclinic-SW-ZZ1'));
  ok(!hasSel, 'the outgoing-clinic dropdown is gone (removed on purpose in the 2026-11-18 review: "Outgoing unit goes to removed")');
  const listOk = await pg.evaluate(() => document.getElementById('jrsn-SW-ZZ1')?.getAttribute('list') === 'trtStockSerials' && document.querySelectorAll('#trtStockSerials option').length > 0);
  ok(listOk, 'replacement serial box autofills from the TRT Stock list');
  const stockSet = await pg.evaluate(() => [...trtStockSerialSet()]); const goneSet = await pg.evaluate(() => [...trtStockGoneSet()]);   // Isaac 2026-11-25: a unit that already went out is not offered
  const inPile = raw.filter(r => r.status === 'stocked' && !r.voided && r.app_sn).map(r => r.app_sn.toUpperCase());
  ok(inPile.filter(sn => !goneSet.includes(sn)).every(sn => stockSet.includes(sn)) && !goneSet.some(sn => stockSet.includes(sn)), 'every unit in the pile that has not gone out is offered, and none that has gone out (' + inPile.length + ' in pile, ' + goneSet.length + ' gone, ' + stockSet.length + ' offered)');
  const notStock = raw.find(r => r.status === 'shipped' && r.app_sn && !stockSet.includes(r.app_sn.toUpperCase()));

  const fill = async (sn, outSel, outClinic) => pg.evaluate(([sn, outSel, outClinic]) => {
    document.getElementById('jpl-SW-ZZ1').value = ''; document.getElementById('jw-SW-ZZ1').value = 'RETURN TO STOCK';
    { const jt = document.getElementById('jt-SW-ZZ1'); jt.value = [...jt.options].map(o => o.value).find(v => v) || ''; }
    document.getElementById('jrsn-SW-ZZ1').value = sn;
    document.getElementById('jrat-SW-ZZ1').value = ''; /* the tester never picks a type for the replacement */
    const os = document.getElementById('joutsel-SW-ZZ1'); if (os) os.value = outSel;   // removed 2026-11-18
    const oc = document.getElementById('joutclinic-SW-ZZ1'); if (oc) oc.value = outClinic;
    window.__calls.length = 0; window.__toasts.length = 0;
  }, [sn, outSel, outClinic]);

  // 3. replacement not in stock is refused, nothing is sent
  await fill(notStock ? notStock.app_sn : 'OP155S980002', 'same', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  let c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), toasts: window.__toasts }));
  ok(c.calls.length === 0 && c.toasts.some(m => /not in TRT Stock/.test(m)), 'a serial that is not in TRT Stock is refused with a clear message ' + JSON.stringify(c).slice(0, 400));

  // 4. replacement from stock, same clinic: saved, then completed to stock (never sent to Final QC)
  const stockSn = stockSet[0];
  await fill(stockSn, 'same', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls, toasts: window.__toasts }));
  console.log('toasts:', JSON.stringify(c.toasts)); const names = c.calls.map(x => x[0]);
  ok(names.includes('update_status') && names.includes('complete_return_to_stock') && names.indexOf('update_status') < names.indexOf('complete_return_to_stock'), 'saves the update, then completes to stock: ' + names.join(' → '));
  const up = c.calls.find(x => x[0] === 'update_status')[1];
  ok(up.status !== 'Done', 'the save does NOT send the unit to Final QC (status=' + up.status + ')');
  ok(!!up.replacement_app_type, 'replacement App Type is filled in from the stock unit when the tech did not pick one (' + up.replacement_app_type + ')');
  ok((await pg.evaluate(() => window.__providerAsked)) === 0, 'no misleading provider-form / Final QC pop-up on a stock return');
  ok(up.replacement_sn === stockSn && !up.destination_clinic_name, 'replacement serial kept, same clinic (no destination override)');

  // 5. different clinic requires a name, then passes it through
  await fill(stockSn, 'different', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), toasts: window.__toasts }));
  ok(c.calls.length === 0 && c.toasts.some(m => /clinic/i.test(m)), 'a different clinic needs a clinic name');
  await fill(stockSn, 'different', 'ZZ OTHER CLINIC');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => window.__calls);
  const up2 = c.find(x => x[0] === 'update_status')[1];
  ok(up2.destination_clinic_name === 'ZZ OTHER CLINIC', 'different clinic name is passed on (' + up2.destination_clinic_name + ')');

  // 6. no replacement (N/A) still completes to stock
  await fill('', 'same', '');
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => window.__calls.map(x => x[0]));
  ok(c.includes('complete_return_to_stock'), 'no replacement serial: still completes to TRT Stock');

  // 6b. Sent to MTS gets the same treatment (Isaac 2026-10-05): Complete service, replacement must be in stock, outgoing clinic choice
  await pg.evaluate(() => {
    window.__sbFrom = sb.from; // the MTS path also touches the applicators table: keep every database call in this test a no-op
    const chain = () => { const o = { then: (res) => Promise.resolve({ data: [], error: null }).then(res), select: chain, update: chain, eq: chain, is: chain, insert: chain, upsert: chain, in: chain, limit: chain }; return o; };
    sb.from = () => chain();
    const r = APP.data.service.find(x => x.request_id === 'SW-ZZ1'); r.work_done = 'REPAIR-SENT TO MTS';
    document.getElementById('jw-SW-ZZ1').value = 'REPAIR-SENT TO MTS'; onInlineWorkChange('SW-ZZ1');
  });
  const mtsBtn = await pg.evaluate(() => [document.getElementById('jdone-SW-ZZ1').textContent.trim(), document.getElementById('jdoneLabel-SW-ZZ1').textContent.trim()]);
  ok(mtsBtn[0] === 'Complete service →' && /MTS/.test(mtsBtn[1]), 'a clinic unit going to MTS also reads "Complete service →" (' + mtsBtn.join(' / ') + ')');
  await fill('OP155S980002', 'same', '');
  await pg.evaluate(() => { document.getElementById('jw-SW-ZZ1').value = 'REPAIR-SENT TO MTS'; window.__calls.length = 0; window.__toasts.length = 0; });
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), toasts: window.__toasts }));
  ok(c.calls.length === 0 && c.toasts.some(m => /not in TRT Stock/.test(m)), 'MTS: a replacement that is not in TRT Stock is refused');
  ok(c.toasts.some(m => /Add it as a service/.test(m)), 'the refusal uses Isaac\'s wording (add it as a service / log it first)');
  await fill(stockSn, 'different', 'ZZ OTHER CLINIC');
  await pg.evaluate(() => { document.getElementById('jw-SW-ZZ1').value = 'REPAIR-SENT TO MTS'; const m = document.getElementById('jmr-SW-ZZ1'); if (m) m.value = 'test reason'; });
  await pg.evaluate(() => saveInlineUpdate('SW-ZZ1', true)); await pg.waitForTimeout(400);
  c = await pg.evaluate(() => window.__calls);
  const upM = (c.find(x => x[0] === 'update_status') || [])[1] || {};
  ok(upM.status === 'To MTS' && upM.destination_clinic_name === 'ZZ OTHER CLINIC' && !!upM.replacement_app_type, 'MTS: goes to MTS, keeps the different clinic and the replacement type (' + upM.status + ' / ' + upM.destination_clinic_name + ' / ' + upM.replacement_app_type + ')');
  await pg.evaluate(() => { sb.from = window.__sbFrom; });

  // 6c. "Don't Have It Yet" on a clinic's returned unit (Isaac 2026-10-05): pop-up, then TRT Stock with a note; MTS keeps its old behaviour
  await fill('', 'same', '');
  await pg.evaluate(() => { const r = APP.data.service.find(x => x.request_id === 'SW-ZZ1'); r.work_done = 'RETURN TO STOCK'; document.getElementById('jw-SW-ZZ1').value = 'RETURN TO STOCK'; window.__confirms = []; window.__answer = false; window.confirm = (m) => { window.__confirms.push(m); return window.__answer; }; window.__calls.length = 0; });
  await pg.evaluate(() => sendJobToBacklogWaitingReplacement('SW-ZZ1')); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls.map(x => x[0]), msgs: window.__confirms }));
  ok(c.calls.length === 0 && c.msgs.length === 1, 'cancelling the pop-up changes nothing');
  ok(/Being sent to TRT Stock/.test(c.msgs[0]) && /replaced upon call or availability/.test(c.msgs[0]), 'the pop-up says: ' + JSON.stringify(c.msgs[0].split('\n')[0]));
  await pg.evaluate(() => { window.__answer = true; window.__calls.length = 0; window.__toasts.length = 0; });
  await pg.evaluate(() => sendJobToBacklogWaitingReplacement('SW-ZZ1')); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => ({ calls: window.__calls, toasts: window.__toasts }));
  ok(c.calls.map(x => x[0]).join(',') === 'update_status,complete_return_to_stock', 'confirming saves the work, then sends the unit to TRT Stock: ' + c.calls.map(x => x[0]).join(' → '));
  ok((c.calls[1] || [])[1] && c.calls[1][1].pending_replacement === true, 'and marks the replacement as pending');
  ok(!(c.calls[0][1].status), 'the save does not move it to a Waiting for Replacement status');
  await fill('', 'same', '');
  await pg.evaluate(() => { const r = APP.data.service.find(x => x.request_id === 'SW-ZZ1'); r.work_done = 'REPAIR-SENT TO MTS'; document.getElementById('jw-SW-ZZ1').value = 'REPAIR-SENT TO MTS'; window.__calls.length = 0; });
  await pg.evaluate(() => sendJobToBacklogWaitingReplacement('SW-ZZ1')); await pg.waitForTimeout(300);
  c = await pg.evaluate(() => window.__calls);
  console.log('MTS calls:', JSON.stringify(c.map(x => [x[0], x[1].status]))); ok(c.length >= 1 && c[0][0] === 'update_status' && c[0][1].status === 'Waiting for Replacement' && !c.some(x => x[0] === 'complete_return_to_stock'), 'a unit going to MTS keeps the old Waiting for Replacement behaviour');
  const pile = await pg.evaluate(() => stockPileClinicHtml({ clinic: 'TRT Stock', request_id: 'x', tech_notes: 'earlier note | Returned to TRT Stock from Rhino Chiropractic \u00b7 replacement pending (upon call or when a unit is available)' }));
  ok(/Came from Rhino Chiropractic/.test(pile) && /replacement pending/.test(pile), 'the TRT Stock list shows whose unit it was and that a replacement is pending');
  const pile2 = await pg.evaluate(() => stockPileClinicHtml({ clinic: 'TRT Stock', request_id: 'x', tech_notes: 'Returned to TRT Stock from Axol Therapy \u00b7 replaced by OP155S123456' }));
  ok(/Came from Axol Therapy/.test(pile2) && /replaced by OP155S123456/.test(pile2), 'and which serial replaced it when there was one');

  // 6d. the billing line / export of a returned unit is under the CLINIC (Isaac 2026-10-05); the system record is TRT Stock
  const exp = await pg.evaluate(() => {
    const mk = (extra) => { const row = mapServiceRow(Object.assign({ request_id: 'SW-ZZ9', app_sn: 'OP155S990009', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK',
      app_type: '500 S APP', checked_in_at: new Date().toISOString(), work_completed_at: new Date().toISOString(), voided: false, priority: 'regular', technician: null,
      tech_notes: 'Returned to TRT Stock from Rhino Chiropractic \u00b7 No replacement yet (will be replaced upon call or availability)' }, extra || {}), {});
      return row; };
    const returned = mk(); returned.bill_clinic = 'Rhino Chiropractic'; returned.bill_swid = 4321; returned.db_billing_status = 'READY';
    const plain = mk({ tech_notes: 'x' }); plain.bill_clinic = 'TRT Stock'; plain.bill_swid = 0; plain.db_billing_status = 'READY';
    const withSn = mk({ replacement_sn: 'OP155S123456', tech_notes: 'Returned to TRT Stock from Rhino Chiropractic \u00b7 replaced by OP155S123456' }); withSn.bill_clinic = 'Rhino Chiropractic'; withSn.bill_swid = 4321;
    const older = mk({ tech_notes: 'an older stock unit' }); older.bill_clinic = 'Camarata Chiropractic'; older.bill_swid = 77; older.db_billing_status = 'READY';
    const a = accountingRowFields(returned), b = accountingRowFields(plain), c2 = accountingRowFields(withSn);
    return { a: { clinic: a.clinic, swid: a.swid, outcome: a.outcome, work: a.work_done, notes: a.tech_notes, repl: a.replacement_sn, status: a.billing_status }, b: { clinic: b.clinic, swid: b.swid }, older: { clinic: accountingRowFields(older).clinic, swid: accountingRowFields(older).swid }, c: { clinic: c2.clinic, repl: c2.replacement_sn } };
  });
  ok(exp.a.clinic === 'Rhino Chiropractic' && String(exp.a.swid) === '4321', 'the export shows the clinic and its SWID for a returned unit (' + exp.a.clinic + ' / ' + exp.a.swid + ')');
  ok(/return/i.test(exp.a.outcome + ' ' + exp.a.work), 'with the outcome Return to TRT Stock (' + exp.a.outcome + ' / ' + exp.a.work + ')');
  ok(/No replacement yet/.test(exp.a.notes), 'and the "No replacement yet" tag in the notes (' + exp.a.notes + ')');
  ok(exp.c.repl === 'OP155S123456' && exp.c.clinic === 'Rhino Chiropractic', 'with the replacement serial when there is one');
  ok(exp.older.clinic === 'TRT Stock' && String(exp.older.swid) !== '77', 'an OLDER stock unit whose billing line carries a clinic name still exports exactly as before (' + exp.older.clinic + ')');
  ok(exp.b.clinic === 'TRT Stock', 'an ordinary TRT Stock unit still exports as TRT Stock (' + exp.b.clinic + ')');
  const pile3 = await pg.evaluate(() => stockPileClinicHtml({ clinic: 'TRT Stock', request_id: 'x', tech_notes: 'Returned to TRT Stock from Rhino Chiropractic \u00b7 No replacement yet (will be replaced upon call or availability)' }));
  ok(/Came from Rhino Chiropractic/.test(pile3) && /No replacement yet/.test(pile3), 'the TRT Stock list shows "Came from … · No replacement yet"');

  // 7. a normal clinic job (not return to stock) still goes to Final QC
  await pg.evaluate(() => { const r = APP.data.service.find(x => x.request_id === 'SW-ZZ1'); r.work_done = 'REFURB'; document.getElementById('jw-SW-ZZ1').value = 'REFURB'; onInlineWorkChange('SW-ZZ1'); });
  const b2 = await pg.evaluate(() => document.getElementById('jdone-SW-ZZ1').textContent.trim());
  ok(/Transfer to Final QC/.test(b2), 'other work types still say "Transfer to Final QC →" (got: ' + b2 + ')');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
