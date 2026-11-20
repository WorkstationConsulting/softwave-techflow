// Isaac 2026-11-20: units logged as returned from MTS are not in the export or the Billing Log; "sent out to" needs a confirmed shipment; moving a record with no real clinic (or back from MTS) to TRT Stock names it TRT Stock. Writes stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Taylor', role: 'admin', view_only: false };
    const mk = (id, sn, status, clinic, work, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, work_done: work, app_type: '100 APP', checked_in_at: '2026-11-13T15:00:00Z', work_completed_at: '2026-11-18T15:00:00Z', voided: false }, db || {}), {}), Object.assign({ billed_date: '2026-11-18', billing_status: 'READY', db_billing_status: 'READY' }, row || {}));
    const mtsA = mk('A', 'OP155000001', 'stocked', 'Unknown', 'RETURN TO STOCK', { check_in_notes: 'Returned from MTS (repaired). It was never logged as sent to MTS, so there was no earlier record.' });
    const mtsB = mk('B', 'OP155000002', 'stocked', 'TRT Stock', 'RETURN TO STOCK', { tech_notes: 'Returned to TRT Stock from MTS' });
    const worked = mk('C', 'OP155000003', 'shipped', 'Phase XIV Advisors', 'REFURB', { check_in_notes: 'Returned from MTS (repaired). It was never logged as sent to MTS, so there was no earlier record.' });
    const plainRts = mk('D', 'OP155000004', 'stocked', 'TRT Stock', 'RETURN TO STOCK', { tech_notes: 'Returned to TRT Stock from Some Clinic' });
    APP.data.service = [mtsA, mtsB, worked, plainRts];
    o.isMts = [mtsA, mtsB, worked, plainRts].map(isMtsReturnRecord);
    o.exportSns = getAccountingRows('', '', 'qc').map(x => x.app_sn);
    document.body.insertAdjacentHTML('beforeend', '<input id="billingSearch"><span id="billingCount"></span><table><tbody id="billingTableBody"></tbody></table>');
    try { renderBillingTable(); } catch (e) { o.billErr = e.message; } o.billingSns = [...document.querySelectorAll('#billingTableBody tr')].map(t => t.innerText).join(' ');
    // wording
    const stockLine = (confirmed, linked) => { const rec = mk('W', 'OP155000010', 'shipped', 'Advanced Therapy and Performance', 'REPAIR-REFURB', {}, { billing_type: 'TRT_STOCK_SERVICE', bill_clinic: 'TRT Stock', confirmed_shipped_at: confirmed ? '2026-11-19T20:00:00Z' : '' });
      APP.data.service = [rec].concat(linked ? [mk('X', '', 'shipped', 'Advanced Therapy and Performance', 'REPLACEMENT FOR APP NOT HERE', { outgoing_service_job_id: 'W', replacement_sn: 'OP155000010' }, { confirmed_shipped_at: '2026-11-19T21:00:00Z' })] : []); return stockServiceOutcome(rec, 'Return to TRT Stock'); };
    o.unconfirmed = stockLine(false, false); o.confirmedOwn = stockLine(true, false); o.confirmedViaReplacement = stockLine(false, true);
    // sorting to stock
    o.nameUnknown = rtsSortStockName(mtsA); o.nameMts = rtsSortStockName(mk('E', 'OP155000020', 'needs_sorting', 'Unknown', 'CHECKED/CLEANED', { check_in_notes: 'Returned from MTS (repaired).' }));
    o.nameReal = rtsSortStockName(mk('F', 'OP155000021', 'needs_sorting', 'Real Chiropractic', 'CHECKED/CLEANED', {})); o.nameStock = rtsSortStockName(mtsB);
    return o;
  });
  ok(JSON.stringify(r.isMts) === '[true,true,false,false]', 'only a plain Return to Stock record with a returned-from-MTS note is treated as an MTS return (not one a tech has worked, not another clinic\'s return): ' + JSON.stringify(r.isMts));
  ok(!r.exportSns.includes('OP155000001') && !r.exportSns.includes('OP155000002') && r.exportSns.includes('OP155000003') && r.exportSns.includes('OP155000004'), 'the export leaves out the MTS returns and keeps everything else: ' + r.exportSns.join(','));
  ok(!r.billErr && !/OP155000001|OP155000002/.test(r.billingSns), 'the Billing Log leaves them out too ' + (r.billErr || ''));
  ok(/passed, not yet confirmed out to Advanced Therapy/.test(r.unconfirmed), 'a stock unit marked shipped but not confirmed reads passed, not yet confirmed out: ' + r.unconfirmed);
  ok(/^TRT Stock unit - sent out to Advanced Therapy/.test(r.confirmedOwn) && /^TRT Stock unit - sent out to Advanced Therapy/.test(r.confirmedViaReplacement), 'it reads sent out once the shipment is confirmed, on its own record or on the replacement it went out on');
  ok(r.nameUnknown.clinic_name === 'TRT Stock' && /Returned to TRT Stock from MTS/.test(r.nameUnknown.tech_notes || '') && r.nameMts.clinic_name === 'TRT Stock', 'sorting an Unknown / back-from-MTS record to stock names it TRT Stock and notes MTS: ' + JSON.stringify(r.nameUnknown));
  ok(Object.keys(r.nameReal).length === 0 && Object.keys(r.nameStock).length === 0, 'a record with a real clinic name, or one already named TRT Stock, is left exactly as before');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
