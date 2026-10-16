// Isaac 2026-10-06: a stock unit that has not shipped must not read "Shipped"; Client History shows Status as the 2nd column; My History finds a returned unit by the clinic it came from.
// Real production rows. Writes none. XREF_FILE = file to test.
const fs = require('fs');
let s = fs.readFileSync(__dirname + '/check5d.js', 'utf8');
const marker = "console.log('service', svc.length";
const i = s.indexOf(marker);
const inject = `
  const tmpl = svc.find(x => x.request_id === 'SW-3167') || svc.find(x => x.work_done === 'REPLACEMENT FOR APP NOT HERE');
  const fakeNow = Object.assign({}, tmpl, { request_id: 'SW-9999', swid: 1, clinic_name: 'Lawson Chiropractic and Wellness', doctor_name: 'Michael Lawson', app_sn: null, app_type: '100 APP', priority: '2_day', requested_priority: '2_day',
    status: 'pending_final_qc', replacement_sn: 'OP155003433', outgoing_service_job_id: 'SW-3148', work_completed_at: new Date().toISOString(), checked_in_at: new Date().toISOString(), qc_status: 'pending', qc_by: null, qc_at: null, voided: false, entry_source: 'ad_hoc' });
  global.__svcBase = svc.slice();
`;
s = s.slice(0, i) + inject.trim() + '\n  ' + s.slice(i);
const j = s.indexOf("const IDS = ");
const head = s.slice(0, j);
const tail = `
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
  const out = await pg.evaluate(async (fakeNow) => {
    const all = APP.data.service; const res = {};
    const notes = all.filter(r => !r.voided).map(r => ({ r, n: stockUnitStatusNote(r, all) })).filter(x => x.n);
    res.counts = notes.reduce((a, x) => { a[x.n.label] = (a[x.n.label] || 0) + 1; return a; }, {});
    res.badRows = notes.filter(x => x.r.status !== 'Shipped' || x.r.tracking || x.r.confirmed_shipped_at || x.r.priority === 'Pickup' || x.r.replacement_sn).length;
    res.realShippedRead = all.filter(r => !r.voided && r.status === 'Shipped' && (r.tracking || r.confirmed_shipped_at) && r.priority !== 'Pickup').slice(0, 300).every(r => /SHIPPED/.test(statusBadge('Shipped', r)));
    const lawsonStock = all.find(r => r.request_id === 'SW-3148');
    res.lawsonNow = lawsonStock ? (stockUnitStatusNote(lawsonStock, all) || {}).label : null;
    res.lawsonBadgeNow = lawsonStock ? statusBadge(lawsonStock.status, lawsonStock).replace(/<[^>]+>/g, '') : null;
    res.notShippedExamples = notes.filter(x => x.n.label === 'Not shipped yet').slice(0, 12).map(x => x.r.app_sn + ' | ' + x.r.clinic + ' | ' + x.r.date);
    // after the replacement record exists
    all.unshift(mapServiceRow(fakeNow, {}));
    const l2 = all.find(r => r.request_id === 'SW-3148');
    res.lawsonAfter = (stockUnitStatusNote(l2, all) || {}).label; res.lawsonBadgeAfter = statusBadge(l2.status, l2).replace(/<[^>]+>/g, '');
    // Client History: column order and the status cell
    const ix = historyIndex(all); const html = historyTimelineHtml(all.filter(r => /lawson/i.test(r.clinic || '') || r.app_sn === 'OP155001096'), 'lawson');
    const wrap = document.createElement('div'); wrap.innerHTML = html;
    res.headers = [...wrap.querySelectorAll('thead th')].map(x => x.textContent.trim());
    const rowsTr = [...wrap.querySelectorAll('tbody tr')].filter(tr => tr.querySelectorAll('td').length > 3);
    res.rowCells = rowsTr.map(tr => [...tr.querySelectorAll('td')].length);
    res.statusCol = rowsTr.map(tr => tr.querySelectorAll('td')[2].textContent.trim().replace(/\\s+/g, ' ').slice(0, 40));
    res.colgroup = wrap.querySelectorAll('colgroup col').length;
    // My History (Isaac)
    const me = APP.data.users.find(u => u.name === 'Isaac'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="myHistoryBody"></tbody></table><input id="myHistorySearch">');
    myHistoryFilter = 'all_services'; document.getElementById('myHistorySearch').value = 'lawson'; renderMyHistory();
    res.myHist = [...document.querySelectorAll('#myHistoryBody tr')].map(tr => tr.innerText.replace(/\\s+/g, ' ').slice(0, 200));
    return res;
  }, fakeNow);
  console.log(JSON.stringify({ counts: out.counts, notShippedExamples: out.notShippedExamples }, null, 1));
  ok(out.badRows === 0, 'the new wording is only ever used on a Shipped stock unit with no tracking, no confirmation, not a pickup');
  ok(out.realShippedRead, 'records that really shipped (tracking or confirmed) still read SHIPPED');
  ok(out.lawsonNow === 'Not shipped yet' || out.lawsonNow === 'Awaiting Final QC', 'Lawson stock unit OP155003433 today reads "' + out.lawsonBadgeNow + '" (Not shipped yet before the replacement record exists, Awaiting Final QC after)');
  ok(out.lawsonAfter === 'Awaiting Final QC' && /AWAITING FINAL QC/.test(out.lawsonBadgeAfter), 'once the replacement record is in Final QC it reads "' + out.lawsonBadgeAfter + '"');
  ok(out.headers.slice(0, 4).join('|') === 'Clinic|Date In|Status|App SN' && out.headers[out.headers.length - 1] === 'Form' && out.headers.length === 17 && out.colgroup === 17, 'Client History: Status is the 2nd column after the date: ' + out.headers.join(' | '));
  ok(out.rowCells.length > 0 && out.rowCells.every(n => n === 17), 'every Client History row still has 17 cells (' + out.rowCells.length + ' rows)');
  console.log('status cells for Lawson search:', JSON.stringify(out.statusCol));
  ok(out.myHist.some(t => /Came in from Lawson Chiropractic and Wellness/.test(t)), 'My History: searching "lawson" finds the returned unit, with "Came in from Lawson…": ' + JSON.stringify(out.myHist.slice(0, 3)));
  await b.close(); console.log(fails ? '\\n' + fails + ' FAILED' : '\\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
`;
fs.writeFileSync(__dirname + '/test_status_wording_run.js', head + tail);
console.log('written test_status_wording_run.js');
