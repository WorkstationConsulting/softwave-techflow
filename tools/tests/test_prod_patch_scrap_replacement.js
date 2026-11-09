// Production patch 2026-11-09b (Scrap replacement box). Run on the PATCHED file: node tools/tests/test_prod_patch_scrap_replacement.js tools/deploy/patched.html  (or on live after the deploy)
// Server stubbed; nothing is written. Asserts what must ship AND what must not.
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../deploy/patched.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8');
  ok(!/function scrapNeedsApproval|function trtStockReadySet|function closeStockRecordForReplacement|readyTypeFilter|Awaiting Original Return|stabScrapped/.test(src), 'NOT shipped: scrap approval, Ready-only rule, stock closing, Ready Queue chips, tab rename, Scrapped tab');
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', active: true }]; APP.data.users = users; APP.deviceAuthed = false; window.toast = (m) => (window.__t = window.__t || []).push(m);
    APP.session = { user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const mk = (id, clinic, work) => { const m = mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: clinic, swid: clinic === 'TRT Stock' ? 0 : 99999, status: 'in_progress', technician: 'u1', work_done: work || 'REPAIR', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {}); m.technician = 'Tech One'; return m; };
    APP.data.service = [mk('SW-ZZ01', 'ZZ Clinic'), mk('SW-ZZ02', 'TRT Stock')]; APP.data.workTypes = ['REFURB', 'REPAIR', 'SCRAP', 'RETURN TO STOCK', 'REPLACEMENT']; buildNav(); goTo('mywork'); renderActiveJobs();
    const out = {}; const el = (i) => document.getElementById(i);
    for (const id of ['SW-ZZ01', 'SW-ZZ02']) { const s = el('jout-' + id); const o = Array.from(s.options).find(x => x.value.startsWith('scrap_ooo')); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); out[id] = { legacy: el('jw-' + id).value, box: el('jr-' + id).style.display !== 'none' }; }
    // everything else answers as before
    out.others = ['REPAIR', 'REFURB', 'RETURN TO STOCK', 'REPLACEMENT', 'REPAIR-SENT TO MTS', 'CHECKED/CLEANED', 'UPGRADE TO'].map(w => [w, replacementSnApplies(w, 'ZZ Clinic')]);
    out.scrapStock = replacementSnApplies('SCRAP', 'TRT Stock'); out.scrapOptional = REPLACEMENT_SN_OPTIONAL.has('SCRAP');
    // fulfilment with a stubbed server
    const tables = []; const inserts = []; let raw = { clinic_name: 'ZZ Clinic', swid: 99999, doctor_name: null, priority: 'regular', checked_in_at: new Date().toISOString(), replacement_sn: 'OP155S990777', app_sn: 'OP155S990001', destination_clinic_name: null };
    sb.from = (t) => { tables.push(t); const q = { select: () => q, eq: () => q, is: () => q, order: () => q, limit: () => q, update: () => q, single: async () => ({ data: { request_id: 'SW-ZZ99' }, error: null }), maybeSingle: async () => ({ data: t === 'service_requests' ? raw : { app_type: '350 S APP' }, error: null }), insert: (x) => { inserts.push([t, x]); return q; }, then: (res) => res({ data: [{}], error: null }) }; return q; };
    const made = await scrapReplacementFulfillment('SW-ZZ01'); out.made = made;
    const sr = inserts.find(i => i[0] === 'service_requests'), be = inserts.find(i => i[0] === 'billing_entries');
    out.sr = sr && { status: sr[1].status, work: sr[1].work_done, repl: sr[1].replacement_sn, clinic: sr[1].clinic_name, note: /scrapped unit/.test(sr[1].tech_notes) };
    out.be = be && { status: be[1].billing_status, type: be[1].billing_type, qc: be[1].final_qc_status };
    inserts.length = 0; raw = Object.assign({}, raw, { replacement_sn: '' }); out.noSerial = await scrapReplacementFulfillment('SW-ZZ01'); out.noSerialInserts = inserts.length;
    inserts.length = 0; raw = Object.assign({}, raw, { replacement_sn: 'OP155S990778', clinic_name: 'TRT Stock' }); out.stockUnit = await scrapReplacementFulfillment('SW-ZZ02'); out.stockInserts = inserts.length;
    return out;
  });
  await b.close();
  ok(r['SW-ZZ01'].legacy === 'SCRAP' && r['SW-ZZ01'].box, 'picking the Scrap outcome on a clinic\'s applicator shows the Replacement SN box');
  ok(r['SW-ZZ02'].legacy === 'SCRAP' && !r['SW-ZZ02'].box && r.scrapStock === false, 'a TRT Stock unit has no replacement box on Scrap (no clinic to replace for)');
  ok(JSON.stringify(r.others) === JSON.stringify([['REPAIR', false], ['REFURB', false], ['RETURN TO STOCK', true], ['REPLACEMENT', true], ['REPAIR-SENT TO MTS', true], ['CHECKED/CLEANED', false], ['UPGRADE TO', true]]) && r.scrapOptional, 'every other work type answers exactly as before; the Scrap serial is optional: ' + JSON.stringify(r.others));
  ok(r.made && r.sr && r.sr.status === 'pending_final_qc' && r.sr.work === 'REPLACEMENT FOR APP NOT HERE' && r.sr.repl === 'OP155S990777' && r.sr.clinic === 'ZZ Clinic' && r.sr.note, 'scrapping with a replacement serial sends ONE replacement record to Final QC for the clinic: ' + JSON.stringify(r.sr));
  ok(r.be && r.be.status === 'WAITING_FINAL_QC' && r.be.qc === 'PENDING' && r.be.type === 'CUSTOMER_REPLACEMENT', 'its billing line is the no-charge "waiting" line (never READY, so no second charge): ' + JSON.stringify(r.be));
  ok(r.noSerial === null && r.noSerialInserts === 0 && r.stockUnit === null && r.stockInserts === 0, 'no serial, or a TRT Stock unit: nothing is created');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
