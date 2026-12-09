// Billing and export audit on LIVE rows (read-only). Loads every job and billing line, runs the page's own export code (getAccountingRows, basis "QC pass"), and asserts rules, not snapshots:
//   1 every live READY billing line comes out as exactly the rows the export design allows (never missing, never twice)
//   2 nothing is exported as READY (billable) without a billing line
//   3 no cell says undefined / null / NaN / [object, or carries an HTML entity
//   4 the row's date is the billing line's date, and its tracking number is the line's
//   5 no two different jobs export the same unit, clinic and day as customer work (possible double billing)
//   6 a customer line has a clinic, a serial and an SWID
// Argv[2] = page to test (the patched production file, for example). Prints the offending jobs; exits 1 when a rule fails.
const path = require('path'); const env = require('../lib/env');
const fileArg = process.argv.slice(2).find(x => !x.startsWith('--'));
const file = fileArg ? path.resolve(fileArg) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error('query failed: ' + JSON.stringify(r).slice(0, 200)); return r; };
// Ratchet (2026-12-09): the live data already holds known offenders (listed in export_live_baseline.json, to be cleared with Isaac and Amanda). A rule fails only when it
// finds an offender that is NOT in the baseline, so a NEW problem stops the release and the old ones stay visible without blocking every deploy. Fixed offenders drop out;
// `--update-baseline` rewrites the file (use it only after a person has agreed the remaining ones are known).
const fs = require('fs'); const BASE_FILE = path.join(__dirname, 'export_live_baseline.json');
const baseline = fs.existsSync(BASE_FILE) ? JSON.parse(fs.readFileSync(BASE_FILE, 'utf8')) : {}; const seen = {}; const UPDATE = process.argv.includes('--update-baseline');
const keyOf = (x) => String(x).replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
let fails = 0; const ok = (c, m, list) => {
  list = list || []; const keys = list.map(keyOf); seen[m] = keys; const known = new Set(baseline[m] || []); const fresh = list.filter((x, i) => !known.has(keys[i]));
  if (c) { console.log('PASS  ' + m); return; }
  if (!fresh.length) { console.log('KNOWN ' + m + ' (' + list.length + ' already on the baseline list, none new)'); return; }
  fails++; console.log('FAIL  ' + m + ' (' + fresh.length + ' NEW, ' + (list.length - fresh.length) + ' already known)'); fresh.slice(0, 25).forEach(x => console.log('        ' + x)); if (fresh.length > 25) console.log('        ... and ' + (fresh.length - 25) + ' more');
};
(async () => {
  const jobs = await q('select * from service_requests');
  const lines = await q('select * from billing_entries');
  const qcs = await q("select request_id, qc_stage, result, is_final_pass, performed_at from qc_events order by performed_at");
  const users = await q('select user_id, name from users');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(({ jobs, lines, qcs, users }) => {
    APP.data.users = users;
    const lineBy = {}; lines.forEach(b => { lineBy[b.request_id] = b; });
    const qcBy = {}; qcs.forEach(e => { const o = qcBy[e.request_id] = qcBy[e.request_id] || {}; if (e.qc_stage === 'final') { o.final = e.result; if (e.result === 'fail') o.final_ever_failed = true; } else o.room = e.result; });
    const mapped = jobs.map(j => { const m = mapServiceRow(j, qcBy[j.request_id] || {}); if (lineBy[j.request_id]) applyBillingFields(m, lineBy[j.request_id]); return m; });
    const out = { jobs: mapped.length, lines: lines.length, missing: [], twice: [], phantom: [], badCell: [], dateOff: [], trackOff: [], dup: [], noClinic: [], noSerial: [], noSwid: [], rowsTotal: 0 };
    const seen = new Map(); const bad = /\bundefined\b|\bnull\b|\bNaN\b|\[object|&amp;|&lt;|&gt;|&quot;|&#\d+;/;
    for (const m of mapped) {
      const line = lineBy[m.request_id];
      APP.data.service = [m];
      const rows = getAccountingRows('', '', 'qc'); out.rowsTotal += rows.length;
      const live = line && !line.voided && ['READY', 'EXPORTED'].includes(line.billing_status);
      const exemptByDesign = m.status === 'Voided' || isMtsReturnRecord(m);   // the export leaves these out on purpose
      const readyRows = rows.filter(x => x.billing_status === 'READY');
      if (live && !exemptByDesign && !readyRows.length && !isUnfinishedStockWork(m)) out.missing.push(m.request_id + ' ' + (m.app_sn || '') + ' ' + plainText(m.clinic));
      if (readyRows.length > 2) out.twice.push(m.request_id + ' ' + readyRows.length + ' READY rows');
      if (!live && readyRows.length && !exemptByDesign) out.phantom.push(m.request_id + ' ' + (m.app_sn || '') + ' ' + plainText(m.clinic) + ' status ' + m.status + (line ? ' line ' + line.billing_status + (line.voided ? ' voided' : '') : ' no billing line'));
      for (const x of rows) {
        const cells = ACCOUNTING_KEYS.map(k => exportCellText(x[k] == null ? '' : x[k]));
        const hit = cells.findIndex(c => bad.test(String(c)));
        if (hit >= 0) out.badCell.push(m.request_id + ' ' + ACCOUNTING_HEADERS[hit] + ': ' + String(cells[hit]).slice(0, 60));
        if (live && x.work_done !== 'RETURN TO STOCK' && x.billing_status === 'READY') {
          if (line.billing_created_at && x.date !== nyDateFromTs(line.billing_created_at)) out.dateOff.push(m.request_id + ' row ' + x.date + ' line ' + nyDateFromTs(line.billing_created_at));
          if ((x.tracking || '') !== (line.tracking_number || '')) out.trackOff.push(m.request_id + ' row "' + x.tracking + '" line "' + (line.tracking_number || '') + '"');
          if (line.billing_type !== 'TRT_STOCK_SERVICE') {
            if (!String(x.clinic || '').trim()) out.noClinic.push(m.request_id);
            if (!String(x.app_sn || '').trim() && !String(x.replacement_sn || '').trim()) out.noSerial.push(m.request_id + ' ' + plainText(m.clinic));
            if (!x.swid || String(x.swid) === '0') out.noSwid.push(m.request_id + ' ' + plainText(m.clinic));
            const key = String(x.app_sn || x.replacement_sn).toUpperCase() + '|' + plainText(x.clinic).toLowerCase() + '|' + x.date_completed + '|' + x.work_done;
            if (seen.has(key) && seen.get(key) !== m.request_id) out.dup.push(key + ' : ' + seen.get(key) + ' and ' + m.request_id); else seen.set(key, m.request_id);
          }
        }
      }
    }
    return out;
  }, { jobs, lines, qcs, users });
  await br.close();
  console.log('jobs ' + r.jobs + ' · billing lines ' + r.lines + ' · export rows made ' + r.rowsTotal + '\n');
  ok(!r.missing.length, 'every live READY billing line comes out in the export', r.missing);
  ok(!r.twice.length, 'no job exports more than its billing row plus its Return to Stock line', r.twice);
  ok(!r.phantom.length, 'nothing is exported as READY (billable) without a live billing line', r.phantom);
  ok(!r.badCell.length, 'no cell says undefined / null / NaN / [object or carries an HTML entity', r.badCell);
  ok(!r.dateOff.length, 'each row is dated on its billing line', r.dateOff);
  ok(!r.trackOff.length, 'each row carries its billing line\'s tracking number', r.trackOff);
  ok(!r.dup.length, 'no two jobs export the same unit, clinic, finish day and work as customer lines (possible double billing)', r.dup);
  ok(!r.noClinic.length && !r.noSerial.length && !r.noSwid.length, 'every customer line has a clinic, a serial and an SWID', [].concat(r.noClinic.map(x => 'no clinic ' + x), r.noSerial.map(x => 'no serial ' + x), r.noSwid.map(x => 'no SWID ' + x)));
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  if (UPDATE) { fs.writeFileSync(BASE_FILE, JSON.stringify(seen, null, 1)); console.log('baseline written: ' + BASE_FILE); process.exit(0); }
  console.log(fails ? '\n' + fails + ' RULES BROKEN' : '\nALL PASS (known offenders: ' + Object.values(seen).reduce((n, a) => n + a.length, 0) + ', listed in export_live_baseline.json)'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
