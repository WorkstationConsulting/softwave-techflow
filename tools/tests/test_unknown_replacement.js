// Isaac 2026-11-06: an Ad-Hoc replacement for an app that is not here (clinic serial unknown) lands on the Clinic Replaced TRT Stock list with the received serial blank,
// Taylor can add the serial later, and it is only logged once. Server stubbed: nothing is written.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    window.toast = () => {}; APP.session = { user_id: 'u-taylor', name: 'Taylor', role: 'admin' }; const out = {}; const inserts = [], updates = []; let rows = [];
    sb.from = (t) => { const st = { t, filt: {} }; const ch = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => { let data = []; if (st.op === 'select') data = rows.filter(x => !st.filt.request_id || x.request_id === st.filt.request_id); Promise.resolve({ data, error: null }).then(res, rej); };
      return (...a) => { if (k === 'select') st.op = st.op || 'select'; if (k === 'insert') { st.op = 'insert'; inserts.push(a[0]); rows.push(Object.assign({ id: 'r' + rows.length }, a[0])); } if (k === 'update') { st.op = 'update'; updates.push(a[0]); const r0 = rows[0]; if (r0 && !r0.received_serial) r0.received_serial = a[0].received_serial; }
        if (k === 'eq') st.filt[a[0]] = a[1]; return ch; }; } }); return ch; };
    await logUnknownReplacement('SW-ZZ77', 'Fix PT Lawrenceville', 'op155s003213'); await logUnknownReplacement('SW-ZZ77', 'Fix PT Lawrenceville', 'op155s003213');
    out.inserts = inserts.length; out.row = inserts[0] || null;
    // the list shows an Add serial box for a blank serial
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="replacedStockBody"></tbody></table><span id="replacedStockCount"></span><input id="replacedStockSearch">');
    await renderReplacedStockTab(); out.hasBox = !!document.getElementById('rpsn-r0');
    document.getElementById('rpsn-r0').value = 'op155s009999'; await saveReplacedSerial('r0'); await new Promise(r => setTimeout(r, 80)); out.update = updates[0] || null;
    out.afterShows = document.getElementById('replacedStockBody').innerText.includes('OP155S009999') && !document.getElementById('rpsn-r0');
    return out;
  });
  await b.close();
  ok(r.inserts === 1, 'one list row is written, and a second save of the same job does not add another: ' + r.inserts);
  ok(r.row && r.row.received_serial === null && r.row.replaced_by_serial === 'OP155S003213' && r.row.received_from_clinic === 'Fix PT Lawrenceville' && r.row.request_id === 'SW-ZZ77', 'the received serial is blank, the replacement serial and clinic are kept: ' + JSON.stringify(r.row));
  ok(r.hasBox, 'a row with a blank received serial shows an "Add serial" box');
  ok(r.update && r.update.received_serial === 'OP155S009999' && r.afterShows, 'Taylor saves the serial (upper-cased) and the row then shows it');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
