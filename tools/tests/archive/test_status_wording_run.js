// Cross-check the Final QC queue (exactly as the LIVE app shows it) against the billing records, for Isaac / Leithan / Amanda. Read-only.
const fs = require('fs'), path = require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
const LIVE = path.resolve(__dirname, process.env.XREF_FILE || '../../../apps/techflow/src/index.html');
const OUT = path.join(__dirname, '_xref_tmp'); 
const t = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../../lib/env').supabaseToken, REF = require('../../lib/env').supabaseRef;
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r).slice(0, 300)); return r; };
async function all(table, order) { const out = []; for (let o = 0; ; o += 400) { const rows = await q(`select * from ${table} order by ${order} limit 400 offset ${o}`); out.push(...rows); if (rows.length < 400) break; } return out; }
const csv = (rows, cols) => '\ufeff' + [cols.join(',')].concat(rows.map(r => cols.map(c => { const v = r[c] == null ? '' : String(r[c]); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','))).join('\r\n');
const nyDate = (ts) => ts ? new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '';

(async () => {
  console.log('reading the real records...');
  const [svc, bill, qc, stock, users] = await Promise.all([all('service_requests', 'request_id'), all('billing_entries', 'billing_id'), all('qc_events', 'qc_event_id'), q('select * from current_stock_state'), q('select user_id,name,initials,role from users')]);
  const tmpl = svc.find(x => x.request_id === 'SW-3167') || svc.find(x => x.work_done === 'REPLACEMENT FOR APP NOT HERE');
  const fakeNow = Object.assign({}, tmpl, { request_id: 'SW-9999', swid: 1, clinic_name: 'Lawson Chiropractic and Wellness', doctor_name: 'Michael Lawson', app_sn: null, app_type: '100 APP', priority: '2_day', requested_priority: '2_day',
    status: 'pending_final_qc', replacement_sn: 'OP155003433', outgoing_service_job_id: 'SW-3148', work_completed_at: new Date().toISOString(), checked_in_at: new Date().toISOString(), qc_status: 'pending', qc_by: null, qc_at: null, voided: false, entry_source: 'ad_hoc' });
  global.__svcBase = svc.slice();
  console.log('service', svc.length, '| billing', bill.length, '| qc events', qc.length);
  const b = await chromium.launch({ executablePath: EXE }); const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + LIVE.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2500);
  const queue = await pg.evaluate(async ([svc, bill, qc, stock, users]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const tables = { service_requests: svc, billing_entries: bill, qc_events: qc, current_stock_state: stock };
    sb.from = (table) => {
      const st = { filters: [], order: null, desc: false, from: 0, to: Infinity };
      const o = { select() { return o; }, in(col, vals) { st.filters.push(r => vals.includes(r[col])); return o; }, not(col, op, val) { const list = val.replace(/[()]/g, '').split(','); st.filters.push(r => !list.includes(r[col])); return o; },
        insert() { return o; }, update() { return o; }, upsert() { return o; }, delete() { return o; }, is() { return o; }, eq(c, v) { st.filters.push(r => r[c] === v); return o; }, order(c, opt) { st.order = c; st.desc = !!(opt && opt.ascending === false); return o; }, range(a, b2) { st.from = a; st.to = b2; return o; }, limit() { return o; },
        then(res, rej) { let rows = (tables[table] || []).filter(r => st.filters.every(f => f(r)));
          if (st.order) rows = rows.slice().sort((x, y) => (String(x[st.order]) < String(y[st.order]) ? -1 : 1) * (st.desc ? -1 : 1));
          let page = rows.slice(st.from, st.to === Infinity ? undefined : st.to + 1); if (page.length > 1000) page = page.slice(0, 1000);
          return Promise.resolve({ data: page, error: null }).then(res, rej); } };
      return o;
    };
    window.toast = () => {};
    await refreshServiceData();
    const list = await api('list_final_qc');
    return { count: list.length, total: APP.data.service.length, rows: list.map(r => ({ request_id: r.request_id, app_sn: r.app_sn || '', replacement_sn: r.replacement_sn || '', clinic: (r.clinic || '').replace(/&amp;/g, '&'), work_done: r.work_done || '', technician: r.technician || '', checked_in: r.date || '', work_completed_at: r.work_completed_at || '', priority: r.priority || '' })) };
  }, [svc, bill, qc, stock, users]);
  
  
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
    res.statusCol = rowsTr.map(tr => tr.querySelectorAll('td')[2].textContent.trim().replace(/\s+/g, ' ').slice(0, 40));
    res.colgroup = wrap.querySelectorAll('colgroup col').length;
    // My History (Isaac)
    const me = APP.data.users.find(u => u.name === 'Isaac'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.body.insertAdjacentHTML('beforeend', '<table><tbody id="myHistoryBody"></tbody></table><input id="myHistorySearch">');
    myHistoryFilter = 'all_services'; document.getElementById('myHistorySearch').value = 'lawson'; renderMyHistory();
    res.myHist = [...document.querySelectorAll('#myHistoryBody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ').slice(0, 200));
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
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
