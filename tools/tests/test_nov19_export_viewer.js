// Isaac 2026-11-19: what Amanda exports is kept (the exact file) and shown on Isaac's side, in the Billing Log, admins only, read only.
// Runs the real export function with the database stubbed: the kept copy must equal the downloaded file, the viewer must show it, and nothing else may be written.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; const writes = []; const store = { auditInserts: [], exports: [], blobs: [] };
    APP.data.users = [{ user_id: 'u-am', name: 'Amanda', role: 'billing', active: true }, { user_id: 'u-is', name: 'Isaac', role: 'admin', active: true }, { user_id: 'u-ad', name: 'Other Admin', role: 'admin', active: true }];
    APP.data.tabAccess = { 'u-is': { user_id: 'u-is', extra_tabs: ['amanda_exports'], hidden_tabs: [] } };
    const mk = (id, sn, clinic, wc) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr, "Quote" Lee', swid: 1, status: 'shipped', app_type: '100 APP', checked_in_at: '2026-11-12T15:00:00Z', work_completed_at: wc, work_done: 'REFURB', tech_notes: 'line one\nline two, with comma', voided: false }, {}), { billed_date: wc.slice(0, 10), billing_status: 'READY', db_billing_status: 'READY', tracking: '1Z999' });
    APP.data.service = [mk('A', 'OP155000001', 'Clinic A', '2026-11-12T16:00:00Z'), mk('B', 'OP155000002', 'Clinic B', '2026-11-12T17:00:00Z')];
    const origBlob = window.Blob; URL.createObjectURL = (b) => { store.blobs.push(b); return 'blob:x'; }; URL.revokeObjectURL = () => {}; let downloads = 0; HTMLAnchorElement.prototype.click = () => { downloads++; };
    window.designUpdateExportColumns = async () => ({ headers: [], values: [] });
    // the stubbed database: exports table, audit lines
    const audit = [];
    sb.from = (t) => { const st = { t, f: [], op: 'select', payload: null }; const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (res) => {
        if (st.op === 'insert') { if (t === 'audit_log') audit.push(st.payload); else if (t === 'audit_log_exports') store.exports.push(st.payload); else writes.push(t); return res({ data: null, error: null }); }
        if (t === 'audit_log_exports') return res({ data: store.exports.map((e, i) => ({ exported_by: e.exported_by, exported_at: '2026-11-13T22:05:00Z', range_start: e.range_start, range_end: e.range_end })), error: null });
        if (t === 'audit_log') { const act = (st.f.find(x => x[0] === 'eq' && x[1][0] === 'action') || [0, []])[1][1]; const rowsOf = audit.filter(a => a.action === act).map(a => Object.assign({ created_at: '2026-11-13T22:05:10Z' }, a)); return res({ data: rowsOf, error: null }); }
        return res({ data: [], error: null }); };
      if (k === 'insert') return (p) => { st.op = 'insert'; st.payload = p; return q; };
      if (['update', 'delete', 'upsert'].includes(k)) return () => { writes.push(t + ':' + k); return q; };
      return (...a) => { st.f.push([k, a]); return q; }; } }); return q; };
    // Amanda exports
    APP.session = { user_id: 'u-am', name: 'Amanda', role: 'billing', view_only: false };
    document.body.insertAdjacentHTML('beforeend', '<input id="acctExportFrom" value="2026-11-12"><input id="acctExportTo" value="2026-11-12"><select id="acctExportDateBasis"><option value="qc" selected>q</option></select><select id="acctExportStatusFilter"><option value="READY" selected>r</option></select>');
    await exportAccountingSheet(); await new Promise(r => setTimeout(r, 400));
    const fileBlob = store.blobs[0]; const fileText = fileBlob ? (await fileBlob.text()).replace(/^﻿/, '') : '';
    const snap = audit.find(a => a.action === 'Accounting export snapshot'); o.snapSaved = !!snap && snap.category === 'system';
    const dec = snap ? await exportSnapshotDecode(snap.detail) : { csv: null, meta: {} }; o.sameAsFile = dec.csv === fileText && fileText.length > 100; o.meta = [dec.meta.rows, dec.meta.basis, dec.meta.status, dec.meta.enc].join('|');
    o.fileLines = exportCsvParse(fileText).length - 1; o.parsedKeepsQuotes = exportCsvParse(fileText).flat().some(c => /Dr, "Quote" Lee/.test(c)); o.parsedKeepsNewline = exportCsvParse(fileText).flat().some(c => /line one\nline two, with comma/.test(c));
    // Isaac opens it
    document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById('view-billing'); v.classList.add('on'); v.style.display = 'block'; document.body.classList.add('app-on');
    store.exports.forEach(e => { e.range_start = '2026-11-12'; e.range_end = '2026-11-12'; });   // the dates the file was made for
    const panel = () => document.getElementById('exportViewerPanel');
    APP.session = { user_id: 'u-am', name: 'Amanda', role: 'billing', view_only: false }; APP.ui.exportViewLoaded = false; renderBillingTable(); o.hiddenForBilling = panel().style.display === 'none';
    APP.session = { user_id: 'u-ad', name: 'Other Admin', role: 'admin', view_only: false }; APP.ui.exportViewLoaded = false; renderBillingTable(); o.hiddenForOtherAdmin = panel().style.display === 'none';
    o.catalog = !JSON.stringify(tabCatalog()).includes('Amanda') && !JSON.stringify(tabCatalog()).includes('amanda_exports'); { APP.session = { user_id: 'u-ad', name: 'Other Admin', role: 'admin', view_only: false }; const u = APP.data.users.find(x => x.user_id === 'u-is'); const d = tabDraftFor(u); o.draftKeeps = d.extra.has('amanda_exports'); o.tableHasNoTrace = !(document.getElementById('tabAccessPanel') ? document.getElementById('tabAccessPanel').innerHTML : '').includes('Amanda export'); const csvSrc = exportTabAccessCsv.toString(); o.csvNoTrace = !/amanda/i.test(csvSrc); o.logFilters = saveTabAccess.toString().replace(/\s+/g, '').includes('x!==AMANDA_EXPORT_TAB'); } o.noMenuItem = !JSON.stringify(applyTabAccess(NAV_SECTIONS.admin, 'u-is')).includes('Amanda export'); o.title = document.querySelector('#exportViewerPanel .p-title').textContent;
    APP.session = { user_id: 'u-is', name: 'Isaac', role: 'admin', view_only: false }; APP.ui.exportViewLoaded = false; renderBillingTable(); await new Promise(r => setTimeout(r, 400));
    o.rows = [...document.querySelectorAll('#exportViewerBody tbody tr')].map(t => t.innerText.replace(/\s+/g, ' ').trim());
    const writesBefore = writes.length; const insertsBefore = audit.length;
    await exportViewerOpenFile(0); const lt = document.getElementById('exportViewerLines');
    o.opened = /exactly what was downloaded/.test(lt.innerText) && /Clinic A/.test(lt.innerText) && /Clinic B/.test(lt.innerText); o.shownLines = lt.querySelectorAll('tbody tr').length; o.headerCols = lt.querySelectorAll('thead th').length;
    exportViewerShow(0); { const before = store.blobs.length; exportViewerDownloadRebuilt(0); const b = store.blobs[store.blobs.length - 1]; o.rebuiltFile = store.blobs.length === before + 1 && b ? (await b.text()).replace(/^﻿/, '') : ''; }
    o.readOnly = writes.length === writesBefore && audit.length === insertsBefore; o.downloads = downloads;
    // the Audit Log screen leaves the file copies out
    { const norm = (fn) => fn.toString().replace(/\s+/g, '').replace(/"/g, "'"); o.auditSrc = norm(refreshAuditLog).includes(".neq('action','Accountingexportsnapshot')") && norm(fetchAuditEntriesForMonth).includes(".neq('action','Accountingexportsnapshot')"); }
    return o;
  });
  ok(r.snapSaved, 'exporting keeps a copy of the file');
  ok(r.sameAsFile, 'the kept copy is exactly the downloaded file (' + r.meta + ')');
  ok(r.parsedKeepsQuotes && r.parsedKeepsNewline && r.fileLines === 2, 'the file reads back correctly (quotes, commas and line breaks inside a cell): ' + r.fileLines + ' lines');
  ok(r.hiddenForBilling && r.hiddenForOtherAdmin, 'the panel is hidden for Amanda and for any other admin who has not been given it');
  ok(r.catalog && r.noMenuItem && r.tableHasNoTrace && r.csvNoTrace && r.logFilters && r.draftKeeps && r.title === 'Amanda export', 'no trace in Who sees which tabs (no column, not in its download, not in its change log line), a save keeps the hidden entry, and the section says Amanda export: ' + r.title);
  ok(r.rows.length === 1 && /Amanda/.test(r.rows[0]) && /View exported file/.test(r.rows[0]), 'Isaac sees Amanda\'s export with View exported file: ' + (r.rows || []).join(' | '));
  ok(r.opened && r.shownLines === 2 && r.headerCols > 25, 'View exported file shows the exact lines and columns that were exported (' + r.shownLines + ' lines, ' + r.headerCols + ' columns)');
  ok(r.rebuiltFile.split(String.fromCharCode(10))[0].split(',').length === 31 && /Clinic A/.test(r.rebuiltFile), 'an older export can be downloaded as a file too (rebuilt, 31 columns)');
  ok(r.readOnly, 'looking at it writes nothing to the database');
  ok(r.auditSrc, 'the Audit Log screen and its exports leave the file copies out');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
