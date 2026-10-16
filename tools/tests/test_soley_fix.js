// Jeff Soley case (Leithan, Isaac 2026-10-08): the three REAL rows are loaded read-only, the proposed fix is applied IN MEMORY, and the screens' own functions say what they would show. Writes nothing.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const raw = await q("select * from service_requests where request_id in ('SW-2772','SW-3033','SW-2504')");
  const bill = await q("select * from billing_entries where request_id in ('SW-2772','SW-3033','SW-2504')");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(({ raw, bill }) => {
    const out = {}; const by = {}; bill.forEach(x => by[x.request_id] = x);
    const build = (fix) => raw.map(rw => {
      rw = Object.assign({}, rw); const bl = Object.assign({}, by[rw.request_id] || {});
      if (fix && rw.request_id === 'SW-3033') { rw.status = 'pending_final_qc'; bl.tracking_number = null; bl.sent_out_at = null; }
      if (fix && rw.request_id === 'SW-2772') { rw.replacement_sn = 'OP155S005464'; rw.outgoing_service_job_id = 'SW-2504'; bl.replacement_sn = 'OP155S005464'; }
      const row = mapServiceRow(rw, {});
      row.tracking = bl.tracking_number || ''; row.shipped_date = bl.sent_out_at ? nyDateFromTs(bl.sent_out_at) : ''; row.confirmed_shipped_at = bl.confirmed_shipped_at || '';
      row.db_billing_status = bl.billing_status || ''; row.final_qc_status = bl.final_qc_status || ''; row.billed_date = bl.billing_created_at ? nyDateFromTs(bl.billing_created_at) : '';
      return row; });
    const show = (rows) => { APP.data.service = rows; APP.data.applicators = []; const ix = historyIndex(rows); const o = {};
      rows.forEach(r => { const f = historyFields(r, rows, ix); o[r.app_sn] = { status: f.statusLabel, tracking: f.tracking, replacedBy: f.replacedBy, usedFor: f.usedFor ? f.usedFor.names.join('/') : '', where: historyWhereNow({ app_sn: r.app_sn }), billed: f.billed.label + ' ' + f.billed.date }; });
      return o; };
    out.before = show(build(false)); out.after = show(build(true));
    // Final QC list rules on the "after" rows
    const rows = build(true); APP.data.service = rows;
    const pend = rows.filter(r => r.status === 'Pending Final QC').map(r => r.app_sn);
    out.pending = pend;
    out.ids = { s7657: (rows.find(r => r.app_sn === 'OP155S007657') || {}).tracking };
    out.hiddenBy = typeof replacementAlreadyShipped === 'function' ? rows.filter(r => r.status === 'Pending Final QC').map(r => replacementAlreadyShipped(r)) : 'n/a';
    return out;
  }, { raw, bill });
  console.log(JSON.stringify(r.before, null, 1)); console.log('--- after the fix'); console.log(JSON.stringify(r.after, null, 1));
  const A = r.after;
  ok(A.OP155S007657.status === 'Pending Final QC' && A.OP155S007657.tracking === '', '7657 (Soley Chiropractic PC) is Pending Final QC with NO tracking number');
  ok(r.pending.includes('OP155S007657'), '7657 is in the Pending Final QC set');
  ok(Array.isArray(r.hiddenBy) ? r.hiddenBy.every(x => !x) : true, '7657 is not hidden from Final QC by the replacement-already-shipped rule: ' + JSON.stringify(r.hiddenBy));
  ok(A.OP155S007656.replacedBy === 'OP155S005464', '7656 (Jeff Soley) shows Replaced by OP155S005464');
  ok(A.OP155S007656.tracking === '1Z1V30A30108960012', '7656 keeps the tracking number (it is the shipment that really went out, with 5464)');
  ok(/Jeff Soley/.test(A.OP155S005464.usedFor), '5464 shows "Used for replacement for Jeff Soley": ' + A.OP155S005464.usedFor);
  ok(/Out at the clinic/.test(A.OP155S005464.where) && /Jeff Soley/.test(A.OP155S005464.where), '5464 now reads where it went: ' + A.OP155S005464.where);
  // (2026-10-08) the correction has already been run, so the live rows are the fixed ones; the checks above hold on them as they are.
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
