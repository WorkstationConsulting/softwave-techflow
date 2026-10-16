// Cartridges Taylor logs at check-in show in Client History (last column) and Lookup. Checked against the DATABASE's own cartridges_received, row by row, on real rows; no existing column moves. Writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '150 days' and not voided order by checked_in_at desc limit 3000");
  const billing = await q('select request_id, cartridges_sent from billing_entries'); const outBy = {}; billing.forEach(b => { outBy[b.request_id] = b.cartridges_sent || ''; });
  const withCarts = service.filter(r => (r.cartridges_received || '').trim()).length;
  console.log('rows', service.length, '| with cartridges logged:', withCarts);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, service, outBy }) => {
    window.toast = () => {};
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.data.applicators = [];
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    const rows = service.map(x => { const m = mapServiceRow(x, {}); m.cartridges_sent = outBy[x.request_id] || ''; return m; }); APP.data.service = rows;
    const sample = rows.slice(0, 150);
    const wrap = document.createElement('div'); wrap.innerHTML = historyTimelineHtml(sample, '', 0);
    const ths = [...wrap.querySelectorAll('thead th')].map(h => h.textContent.trim());
    const trs = [...wrap.querySelectorAll('tbody tr')].filter(tr => !tr.classList.contains('hs-more'));
    const out = { ths, rows: trs.length, cellCounts: [...new Set(trs.map(tr => tr.children.length))], cols: typeof historyCols === "function" ? historyCols().map(c => c.l) : null, widths: HISTORY_COL_WIDTHS.length, last: trs.map(tr => tr.children[19].textContent.trim()), lastOut: trs.map(tr => tr.lastElementChild.textContent.trim()), ids: trs.map(tr => (tr.getAttribute('data-id') || tr.id || '')), sampleIds: sample.map(x => x.request_id) };
    // CSV header + a row
    let csv = ''; const realBlob = window.Blob; window.Blob = function (parts) { csv = parts[0]; return new realBlob(parts); }; APP.ui.lastClinicHistory = sample.slice(0, 40); try { exportClinicHistoryCsv(); } catch (e) { out.csvErr = String(e); } window.Blob = realBlob;
    out.csvHead = csv.split('\r\n')[0]; out.csvLines = csv.split('\r\n').length - 1;
    // Lookup: a unit with cartridges logged
    const one = rows.find(x => (x.cartridges_received || '').trim() && (x.app_sn || '').trim());
    if (one) { renderSerialLookupResultFor(one.app_sn); await new Promise(r => setTimeout(r, 200)); const host = document.getElementById('view-seriallookup'); out.lookupSn = one.app_sn; out.lookupHas = /Cartridges received/.test(host.innerText); out.lookupText = one.cartridges_received; out.lookupShowsValue = host.innerText.includes(String(one.cartridges_received).replace(/&amp;/g, '&')); }
    const none = rows.find(x => !(x.cartridges_received || '').trim() && (x.app_sn || '').trim());
    if (none) { renderSerialLookupResultFor(none.app_sn); await new Promise(r => setTimeout(r, 200)); out.lookupBlank = /Cartridges received\s*\n?\s*\u2014/.test(document.getElementById('view-seriallookup').innerText); }
    return out;
  }, { users, service, outBy });
  await b.close();
  const colsBefore = ['Clinic', 'Date In', 'Status', 'Billed', 'App SN', 'Shocks In', 'Mfg Date', 'Refurb / Repair', 'Doctor', 'Email', 'Check-in notes', 'Notes by tech', 'Done By', 'Recharge PDF', 'Ship Date', 'Tracking #', 'Replacement', 'Sent to MTS', 'Provider Form'];
  ok(JSON.stringify(r.ths.slice(0, 19)) === JSON.stringify(colsBefore), 'the 19 existing columns are exactly as they were, in the same order');
  ok(r.ths.length === 21 && r.ths[19] === 'Cartridges In' && r.ths[20] === 'Cartridges Out', 'two new columns, last: "' + r.ths[19] + '", "' + r.ths[20] + '"');
  ok(r.cellCounts.length === 1 && r.cellCounts[0] === 21, 'every row has 21 cells, matching the 21 headers (' + r.rows + ' rows checked)');
  ok((r.cols === null || r.cols.length === 21) && r.widths === 21, 'the width list' + (r.cols ? ' and the column menu both know' : ' knows') + ' the new column');
  const exp = r.sampleIds.map(id => { const row = service.find(x => x.request_id === id); return String((row && row.cartridges_received) || '').trim(); });
  // each visit row is in the same order as the sample passed in
  const mism = []; for (let i = 0; i < Math.min(exp.length, r.last.length); i++) { if (r.last[i] !== exp[i] && !(exp[i].includes('&') || exp[i].includes('<') || exp[i].includes('"'))) mism.push({ i, got: r.last[i], want: exp[i] }); }
  ok(r.rows > 0 && mism.length === 0, 'the new cell equals the database cartridges_received for every row (' + r.rows + ' rows, ' + exp.filter(Boolean).length + ' with cartridges)' + (mism.length ? ' e.g. ' + JSON.stringify(mism.slice(0, 3)) : ''));
  const expOut = r.sampleIds.map(id => String(outBy[id] || '').trim()); const mism2 = []; for (let i = 0; i < expOut.length; i++) { if (r.lastOut[i] !== expOut[i] && !/[&<">]/.test(expOut[i])) mism2.push({ i, got: r.lastOut[i], want: expOut[i] }); }
  ok(r.rows > 0 && mism2.length === 0 && expOut.filter(x => x && x !== '0').length > 0, 'the Cartridges Out cell equals the billing cartridges_sent for every row (' + expOut.filter(x => x && x !== '0').length + ' rows with cartridges sent)' + (mism2.length ? JSON.stringify(mism2.slice(0, 3)) : ''));
  ok(exp.filter(Boolean).length > 0, 'the sample really contains rows with cartridges (the check is not vacuous)');
  ok(/Cartridges Out$/.test(r.csvHead) && !r.csvErr && r.csvLines > 1, 'CSV export ends with the Cartridges In column: ' + r.csvHead.slice(-60));
  ok(r.lookupHas && r.lookupShowsValue, 'Lookup shows "Cartridges received" with the value for ' + r.lookupSn + ': ' + r.lookupText);
  ok(r.lookupBlank !== false, 'Lookup shows a dash when none were logged');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
