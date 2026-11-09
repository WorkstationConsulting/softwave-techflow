// Isaac 2026-11-06/07 call: "Waiting on parts" for TRT Stock work, green waiting buttons above a red Final QC transfer, Final QC only for Overnight stock units,
// a clinic-returned unit never enters stock as Ready, and a Scrap section in TRT Stock. Rules asserted on the real page with real rows; the server is stubbed (nothing is written).
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8');
  ok(/advanceStockCondition\(rsLocked\[0\]\.app_sn, 'needs_work'\)/.test(src), 'a unit returned from a clinic enters stock under Needs Work, never Ready');
  ok(/advanceStockCondition\(locked\[0\]\.app_sn, p\.waiting_parts \? 'needs_work' : 'ready'\)/.test(src), 'finished stock work is Ready, "Waiting on parts" is Needs Work');
  const users = await q("select user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only from users");
  const raw = await q("select * from service_requests where voided is not true order by checked_in_at desc limit 500");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async ([users, raw]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); window.toast = () => {};
    APP.data.service = raw.map(x => mapServiceRow(x, {})); buildNav(); APP.cartsReady = true;
    APP.data.workTypes = ['REFURB', 'REPAIR', 'REPAIR-REFURB', 'RETURN TO STOCK', 'REPLACEMENT', 'CHECKED/CLEANED'];
    const mk = (id, clinic, work, prio, rep) => { const f = mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: clinic, swid: clinic === 'TRT Stock' ? 0 : 99999, status: 'in_progress', technician: me.user_id, work_done: work, app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: prio, replacement_sn: rep || null }, {}); f.technician = 'Isaac'; return f; };
    APP.data.service.unshift(mk('SW-ZZ01', 'TRT Stock', 'CHECKED/CLEANED', 'regular'), mk('SW-ZZ02', 'TRT Stock', 'REPLACEMENT', '2-Day', 'OP155S770002'), mk('SW-ZZ03', 'TRT Stock', 'REPLACEMENT', 'overnight', 'OP155S770003'), mk('SW-ZZ04', 'ZZ Clinic', 'CHECKED/CLEANED', 'regular'));
    goTo('mywork'); renderActiveJobs();
    const el = (id) => document.getElementById(id); const bg = (e) => e ? getComputedStyle(e).backgroundColor : null;
    const out = {};
    out.stockParts = !!el('jparts-SW-ZZ01'); out.stockPartsGreen = bg(el('jparts-SW-ZZ01'));
    out.clinicNoParts = !el('jparts-SW-ZZ04');
    out.gate2day = el('jdone-SW-ZZ02') ? el('jdone-SW-ZZ02').disabled : null;
    out.gateOver = el('jdone-SW-ZZ03') ? el('jdone-SW-ZZ03').disabled : null; out.overRed = bg(el('jdone-SW-ZZ03'));
    out.clinicRed = bg(el('jdone-SW-ZZ04')); out.clinicCartsGreen = bg(el('jcarts-SW-ZZ04'));
    const c = el('jcarts-SW-ZZ04'), d = el('jdone-SW-ZZ04'); out.cartsAbove = !!(c && d && (c.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING));
    // 'Waiting on parts' is also an Outcome choice (TRT Stock jobs only); choosing it turns the main button into the Needs Work button
    const joutS = el('jout-SW-ZZ01'), joutC = el('jout-SW-ZZ04');
    out.outcomeStock = !!joutS && Array.from(joutS.options).some(o => o.value === 'waiting_parts|HERE' && /Waiting on Parts from MTS - Back to Stock/.test(o.textContent));
    out.outcomeLabels = joutS ? Array.from(joutS.options).map(o => o.textContent.trim()).filter(t => !/^Select/.test(t)) : [];
    out.outcomeClinic = !!joutC && Array.from(joutC.options).some(o => o.value === 'waiting_parts|HERE');
    if (joutS) { joutS.value = 'waiting_parts|HERE'; joutS.dispatchEvent(new Event('change', { bubbles: true })); }
    out.btnText = (el('jdone-SW-ZZ01') || {}).textContent || ''; out.btnClick = (el('jdone-SW-ZZ01') || { getAttribute: () => '' }).getAttribute('onclick') || '';
    // the waiting button sends waiting_parts to the server
    const calls = []; window.api = async (action, p) => { calls.push({ action, p }); return { status: 'stocked' }; };
    const pickOpt = (e, want) => { if (!e) return; const o = Array.from(e.options || []).find(x => want ? x.value === want : x.value); if (o) e.value = o.value; }; pickOpt(el('jt-SW-ZZ01')); pickOpt(el('jw-SW-ZZ01'), 'CHECKED/CLEANED'); out.jtVal = (el('jt-SW-ZZ01') || {}).value; out.jwVal = (el('jw-SW-ZZ01') || {}).value;
    await completeInternalStock('SW-ZZ01', true); out.waitCall = calls.find(x => x.action === 'complete_internal_stock') || null;
    calls.length = 0; renderActiveJobs(); pickOpt(el('jt-SW-ZZ01')); pickOpt(el('jw-SW-ZZ01'), 'CHECKED/CLEANED'); await completeInternalStock('SW-ZZ01'); out.normalCall = calls.find(x => x.action === 'complete_internal_stock') || null;
    const exp = (notes) => accountingRowFields(mapServiceRow({ request_id: 'SW-ZZ05', app_sn: 'OP155S990005', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, parts_replaced: 'Cartridge', tech_notes: notes }, {}));
    out.expWait = exp(out.waitCall ? out.waitCall.p.tech_notes : '').outcome; out.expNormal = exp(out.normalCall ? out.normalCall.p.tech_notes : '').outcome; out.expParts = exp('x').parts_replaced;
    // scrap section
    APP.data.stockState = { OP155S990001: { condition: 'scrapped' }, OP155S990002: { condition: 'ready' } };
    APP.data.service = [mk('SW-ZZ91', 'TRT Stock', 'RETURN TO STOCK', 'regular'), mk('SW-ZZ92', 'TRT Stock', 'RETURN TO STOCK', 'regular')].map((x, i) => Object.assign(x, { status: 'TRT Stock', app_sn: 'OP155S99000' + (i + 1) }));
    trtStockSetSub('scrap'); out.scrapList = (document.getElementById('trtStockList') || {}).innerText || ''; out.tabs = Array.from(document.querySelectorAll('#trtStockList .tb-btn')).map(x => x.textContent.trim());
    return out;
  }, [users, raw]);
  await b.close();
  ok(r.outcomeStock && !r.outcomeClinic, 'the Outcome list on a TRT Stock job has "Waiting on parts"; on a clinic job it does not (stock: ' + r.outcomeStock + ', clinic: ' + r.outcomeClinic + ')');
  ok(JSON.stringify(r.outcomeLabels) === JSON.stringify(['Service complete - Back to Stock', 'Waiting on Parts from MTS - Back to Stock', 'Upgrade', 'Scrap']), 'a TRT Stock job offers exactly: Service complete - Back to Stock, Waiting on Parts from MTS - Back to Stock, Upgrade, Scrap: ' + JSON.stringify(r.outcomeLabels));
  ok(/Waiting on parts/.test(r.btnText) && r.btnClick.includes("completeInternalStock('SW-ZZ01', true)"), 'choosing that outcome turns the main button into "Waiting on parts → Needs Work": ' + JSON.stringify([r.btnText, r.btnClick]));
  ok(r.stockParts && r.clinicNoParts, 'a TRT Stock job has the "Waiting on parts" button; a clinic job does not');
  ok(/rgb\(37, 99, 235\)/.test(r.stockPartsGreen || ''), 'the Waiting on parts button is blue (Isaac 2026-11-08): ' + r.stockPartsGreen);
  ok(r.cartsAbove && /rgb\(31, 138, 76\)/.test(r.clinicCartsGreen || '') && /rgb\(192, 57, 43\)/.test(r.clinicRed || ''), 'waiting on carts sits above in green, Transfer to Final QC below in red: ' + JSON.stringify([r.cartsAbove, r.clinicCartsGreen, r.clinicRed]));
  ok(r.gate2day === false && r.gateOver === false && /rgb\(192, 57, 43\)/.test(r.overRed || ''), 'the Overnight-only rule is removed (Isaac 2026-11-09): a TRT Stock unit going out can go to Final QC at any priority (2-Day disabled: ' + r.gate2day + ', Overnight disabled: ' + r.gateOver + ')');
  ok(r.waitCall && r.waitCall.p.waiting_parts === true && r.normalCall && r.normalCall.p.waiting_parts === false, 'the waiting button sends waiting_parts=true; the normal complete sends false ' + JSON.stringify([r.jtVal, r.jwVal]));
  ok(r.tabs.some(t => /^Scrap/.test(t)) && /OP155S990001/.test(r.scrapList) && !/OP155S990002/.test(r.scrapList), 'TRT Stock has a Scrap tab that lists only scrapped units: ' + JSON.stringify(r.tabs));
  ok(r.expWait === 'TRT Stock - waiting for parts to complete service' && r.expNormal !== r.expWait && /Cartridge/.test(r.expParts || ''), 'the accounting export says "TRT Stock - waiting for parts to complete service" for a waiting job (and keeps its parts), not for finished work: ' + JSON.stringify([r.expWait, r.expNormal, r.expParts]));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
