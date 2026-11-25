// Isaac 2026-11-25 (OP15500731): a TRT Stock unit that was used for a replacement stayed in the TRT Stock pile (Ready list), and the Audit Log did not show when its replacement shipment was confirmed.
// Rules asserted on the real page with LIVE rows (read-only, nothing is written):
//  1. nothing that is in the pile has a later live record of the same serial that is not stock (it went out, or a clinic job names it as the replacement serial);
//  2. every stock record dropped from the pile does have such a later record (independent recomputation in this file);
//  3. a unit that went out is not offered as a replacement, and is not in the Ready list;
//  4. "later" is by created_at, not by the back-dated check-in date (SW-3240 was checked in 2026-05-11 but created 2026-10-07);
//  5. a serial typed in the Audit Log also finds the replacement record (its Shipped / Shipment Verified entries carry no serial), and those entries show the replacement serial.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const fsx = require('fs');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const raw = await q("select * from service_requests where voided is not true");
  const stock = await q("select app_sn, condition, entered_at from stock_records where exited_at is null");
  const bill = await q("select request_id, tracking_number, confirmed_shipped_at, sent_out_at from billing_entries where voided is not true and (coalesce(tracking_number,'') <> '' or confirmed_shipped_at is not null)");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ([raw, stock, bill]) => {
    const o = {};
    APP.data.service = raw.map(x => mapServiceRow(x, {})); APP.data.stockState = {}; stock.forEach(s => APP.data.stockState[s.app_sn] = { condition: s.condition, entered_at: s.entered_at });
    const bm = {}; bill.forEach(x => bm[x.request_id] = x); APP.data.service.forEach(m => { const x = bm[m.request_id]; if (x) { m.tracking = x.tracking_number || ''; m.confirmed_shipped_at = x.confirmed_shipped_at || ''; m.sent_out_at_raw = x.sent_out_at || ''; } });
    o.all = APP.data.service.filter(r => r.status === 'TRT Stock').length;
    o.pile = trtStockPileRows().map(r => r.request_id);
    o.pileSns = trtStockPileRows().map(r => (r.app_sn || '').trim().toUpperCase());
    o.gone = [...trtStockGoneSet()];
    o.serialSet = [...trtStockSerialSet()]; o.readySet = [...trtStockReadySet()]; o.readySns = trtStockReadySns();
    // 4: back-dated check-in
    const mk = (id, sn, status, created, checkedIn, extra) => { const m = mapServiceRow(Object.assign({ request_id: id, app_sn: sn, clinic_name: status === 'stocked' ? 'TRT Stock' : 'Some Clinic', swid: 0, status, work_done: 'REFURB', app_type: '100 APP', checked_in_at: checkedIn, created_at: created, voided: false }, extra || {}), {}); if (extra && extra.tracking) m.tracking = extra.tracking; return m; };
    APP.data.stockState = {};
    APP.data.service = [
      mk('SW-A1', 'OP155S990101', 'stocked', '2026-11-20T10:00:00Z', '2026-05-11T10:00:00Z'),            // back-dated stock check-in, created last: stays in the pile
      mk('SW-A2', 'OP155S990101', 'shipped', '2026-11-10T10:00:00Z', '2026-11-10T10:00:00Z'),            // older clinic job on the same serial
      mk('SW-B1', 'OP155S990102', 'stocked', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'),            // went out as a replacement later: leaves the pile
      mk('SW-B2', '', 'shipped', '2026-11-05T10:00:00Z', '2026-11-05T10:00:00Z', { replacement_sn: 'op155s990102 ', work_done: 'REPLACEMENT FOR APP NOT HERE' }),
      mk('SW-C1', 'OP155S990103', 'stocked', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'),            // a voided replacement does not count
      mk('SW-C2', '', 'shipped', '2026-11-05T10:00:00Z', '2026-11-05T10:00:00Z', { replacement_sn: 'OP155S990103', work_done: 'REPLACEMENT FOR APP NOT HERE', voided: true }),
      mk('SW-D1', 'OP155S990104', 'stocked', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'),            // went out, then came back to stock: back in the pile
      mk('SW-D2', 'OP155S990104', 'shipped', '2026-11-05T10:00:00Z', '2026-11-05T10:00:00Z'),
      mk('SW-D3', 'OP155S990104', 'stocked', '2026-11-12T10:00:00Z', '2026-11-12T10:00:00Z'),
      mk('SW-E1', 'OP155S990105', 'stocked', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'),            // came in on a clinic order that shipped a REPLACEMENT: the unit that came in did not leave
      mk('SW-E2', 'OP155S990105', 'shipped', '2026-11-05T10:00:00Z', '2026-11-05T10:00:00Z', { replacement_sn: 'OP155S990106', work_done: 'REPLACEMENT', tracking: '1Z999' }),
      mk('SW-F1', 'OP155S990106', 'stocked', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z'),            // ...the replacement did leave
    ];
    o.syn = trtStockPileRows().map(r => r.request_id).sort();
    o.synSerials = [...trtStockSerialSet()].sort();
    // 5: Audit Log search finds the replacement record and fills in its serial
    const rec = { or: [], tables: [] };
    sb.from = (tbl) => {
      const o2 = new Proxy(function () {}, { get: (_, k) => {
        if (k === 'or') return (s) => { rec.or.push(tbl + ' :: ' + s); return o2; };
        if (k === 'then') return (res) => res(tbl === 'audit_log' ? { data: [{ log_id: 1, created_at: '2026-10-20T20:24:22Z', actor: 'u1', category: 'ship', action: 'Shipment Verified (scan)', detail: null, request_id: 'SW-3467', app_sn: '' }], error: null, count: 1 } : { data: [{ request_id: 'SW-3467', app_sn: null, replacement_sn: 'OP15500731' }], error: null });
        return () => o2; }, apply: () => o2 });
      return o2;
    };
    APP.data.users = [{ user_id: 'u1', name: 'Leithan' }];
    APP.data.service = [mk('SW-3467', '', 'shipped', '2026-10-15T20:23:03Z', '2026-10-15T20:23:03Z', { replacement_sn: 'OP15500731', work_done: 'REPLACEMENT FOR APP NOT HERE' })];
    const inp = document.getElementById('auditSearch'); inp.value = 'OP15500731';
    try { await refreshAuditLog(); } catch (e) { o.auditErr = e.message; }
    o.auditOr = rec.or; o.auditSn = (APP.data.auditEntries || []).map(e => e.app_sn);
    return o;
  }, [raw, stock, bill]);
  await b.close();

  // the hand-run SQL (tools/sql/close_stale_stock_records_2026-11-25.sql, step 1) and the app must agree on which open stock records belong to units that left
  const sqlText = fsx.readFileSync(path.resolve(__dirname, '../sql/close_stale_stock_records_2026-11-25.sql'), 'utf8').split('-- ===== STEP 2')[0].split('-- ===== STEP 1')[1].split(String.fromCharCode(10)).slice(1).join(String.fromCharCode(10));
  const sqlRows = await q(sqlText); const sqlGone = new Set(sqlRows.map(x => String(x.app_sn).trim().toUpperCase())); const appGone = new Set(r.gone);
  const openSns = new Set(stock.map(x => String(x.app_sn).trim().toUpperCase()));
  const onlyApp = [...appGone].filter(x => openSns.has(x) && !sqlGone.has(x)), onlySql = [...sqlGone].filter(x => !appGone.has(x));
  ok(Array.isArray(sqlRows) && onlyApp.length === 0 && onlySql.length === 0, 'the SQL list (' + sqlGone.size + ' open stock records of units that left) and the app agree: only in app ' + JSON.stringify(onlyApp.slice(0, 5)) + ', only in SQL ' + JSON.stringify(onlySql.slice(0, 5)));
  // independent recomputation on the real rows (plain Node, no app code)
  const key = x => String(x || '').trim().toUpperCase(), when = x => String(x.created_at || x.checked_in_at || '');
  const proof = {}; bill.forEach(x => proof[x.request_id] = x);
  const live = raw.filter(x => x.voided !== true && x.status !== 'merged');
  const stockedRows = raw.filter(x => x.status === 'stocked' && x.voided !== true);
  const opened = {}; stock.forEach(x => opened[key(x.app_sn)] = String(x.entered_at || ''));
  const newestStocked = {}; stockedRows.forEach(x => { const s = key(x.app_sn); if (s && when(x) > (newestStocked[s] || '')) newestStocked[s] = when(x); });
  const notStock = y => y.status !== 'stocked' && !/trt stock/i.test(y.clinic_name || '');
  const leftAfter = (s, since) => live.some(y => notStock(y) && (key(y.replacement_sn) === s || (key(y.app_sn) === s && !key(y.replacement_sn) && y.status === 'shipped' && proof[y.request_id])) && String([when(y), proof[y.request_id] && proof[y.request_id].sent_out_at].filter(Boolean).sort().pop()) > since);
  const pile = new Set(r.pile);
  const wrongStay = stockedRows.filter(x => pile.has(x.request_id) && leftAfter(key(x.app_sn), [newestStocked[key(x.app_sn)], opened[key(x.app_sn)]].filter(Boolean).sort().pop()));
  ok(wrongStay.length === 0, 'nothing in the pile has gone out since it was last in stock (a clinic job names it as the replacement, or it shipped under its own serial with tracking or a scan): ' + wrongStay.slice(0, 5).map(x => x.app_sn).join(', '));
  const dups = stockedRows.filter(x => pile.has(x.request_id) && when(x) < newestStocked[key(x.app_sn)]);
  ok(dups.length === 0, 'the pile holds only the newest stock record of each unit: ' + dups.slice(0, 5).map(x => x.app_sn).join(', '));
  const dropped = stockedRows.filter(x => !pile.has(x.request_id));
  const why = x => { const s = key(x.app_sn); return when(x) < newestStocked[s] ? 'older' : leftAfter(s, [newestStocked[s], opened[s]].filter(Boolean).sort().pop()) ? 'left' : 'UNEXPLAINED'; };
  const unexplained = dropped.filter(x => why(x) === 'UNEXPLAINED');
  ok(dropped.length > 0 && unexplained.length === 0, 'every record dropped from the pile (' + dropped.length + ' of ' + r.all + ': ' + dropped.filter(x => why(x) === 'left').length + ' units that went out, ' + dropped.filter(x => why(x) === 'older').length + ' older duplicates) has a reason: ' + unexplained.slice(0, 5).map(x => x.app_sn).join(', '));
  const internal = stockedRows.filter(x => pile.has(x.request_id) && live.some(y => key(y.app_sn) === key(x.app_sn) && y.status === 'shipped' && /trt stock/i.test(y.clinic_name || '') && !proof[y.request_id]));
  ok(true, 'info: ' + internal.length + ' units in the pile also have an internal TRT Stock service record marked shipped with no tracking (not treated as having left)');
  ok(!r.pileSns.includes('OP15500731') && !r.serialSet.includes('OP15500731') && !r.readySet.includes('OP15500731') && !r.readySns.includes('OP15500731'), 'OP15500731 (used for 307 Chiropractic) is out of the pile, the replacement list and the Ready list');
  ok(r.readySet.every(s => r.serialSet.includes(s)), 'every Ready unit is also in the pile set');
  ok(JSON.stringify(r.syn) === JSON.stringify(['SW-A1', 'SW-C1', 'SW-D3', 'SW-E1']), 'back-dated check-in stays in (created_at decides), voided replacement ignored, a unit that went out and came back is in the pile once (its newest record): ' + JSON.stringify(r.syn));
  ok(JSON.stringify(r.synSerials) === JSON.stringify(['OP155S990101', 'OP155S990103', 'OP155S990104', 'OP155S990105']), 'the replacement list agrees: ' + JSON.stringify(r.synSerials));
  ok(r.auditOr.some(s => /^service_requests :: .*replacement_sn\.ilike/.test(s)) && r.auditOr.some(s => /^audit_log :: .*request_id\.in\.\(SW-3467\)/.test(s)), 'the Audit Log serial search also looks at replacement_sn and includes the replacement record: ' + JSON.stringify(r.auditOr).slice(0, 300));
  ok(JSON.stringify(r.auditSn) === JSON.stringify(['OP15500731']), 'the entry saved without a serial shows the replacement serial: ' + JSON.stringify(r.auditSn));
  ok(errs.length === 0 && !r.auditErr, 'no page errors ' + errs.join('|') + (r.auditErr || ''));
  console.log('pile: ' + r.all + ' stock records, ' + r.pile.length + ' in the pile now');
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
