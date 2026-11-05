// Production patch "Today's export" 2026-11-05 (Isaac/Amanda): one-click end-of-day accounting export (Final QC Pass, Ready only, today)
// and the date setting in the downloaded file name. Three exact edits on the live bytes; each must match exactly once or this stops.
// Run: node make_today_export.js   (needs live_now.html, fetched fresh)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const D = __dirname;
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
let out = live;
// 1. button, next to the existing export button (live markup uses CRLF)
out = once(out, 'onclick="exportAccountingSheet()">↓ Accounting Export</button>',
  'onclick="exportAccountingSheet()">↓ Accounting Export</button>\r\n            <button class="btn-g" onclick="exportTodayDraft()" title="One click: today, by Final QC Pass, Ready only. Best after 5 pm.">↓ Today\'s export (QC pass, Ready)</button>', 'button');
// 2. file name carries the date setting
out = once(out, 'const rangeSuffix=from||to?`_${from||"start"}_to_${to||"today"}`:"";',
  'const rangeSuffix=(from||to?`_${from||"start"}_to_${to||"today"}`:"")+(basis==="qc"?"_by-QC-pass":"_by-work-completed")+(statusFilter==="READY"?"_ready-only":"");', 'filename');
// 3. the one-click function
out = once(out, 'async function exportAccountingSheet(){',
  'async function exportTodayDraft(){const today=nyDateFromTs((new Date).toISOString());const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v};set("acctExportDateBasis","qc");set("acctExportFrom",today);set("acctExportTo",today);set("acctExportStatusFilter","READY");await exportAccountingSheet()}async function exportAccountingSheet(){', 'function');
fs.writeFileSync(path.join(D, 'patched.html'), out);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
console.log('live   ', sha(fs.readFileSync(path.join(D, 'live_now.html'))));
console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(out) - Buffer.byteLength(live));
