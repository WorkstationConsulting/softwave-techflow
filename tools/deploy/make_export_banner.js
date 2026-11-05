// Production patch "5 pm export banner" 2026-11-05 (Isaac): on a computer where it is switched on, a weekday 5 pm New York banner with a Download button for the day's export.
// Edits on the live bytes only; each must match exactly once or this stops. The new code block is taken from the source file and minified the same way live is (terser, no mangling).
// Run: node make_export_banner.js   (needs a fresh live_now.html)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser');
const D = __dirname;
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
const src = fs.readFileSync(path.join(D, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
(async () => {
  const i = src.indexOf('const EXPORT_BANNER_KEY'), j = src.indexOf('setTimeout(exportBannerTick, 3000);');
  if (i < 0 || j < 0) stop('banner block not found in source');
  const block = (await terser.minify(src.slice(i, j + 'setTimeout(exportBannerTick, 3000);'.length), { compress: false, mangle: false, format: { comments: false } })).code;
  let out = live;
  out = once(out,
    'async function exportTodayDraft(){const today=nyDateFromTs((new Date).toISOString());const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v};set("acctExportDateBasis","qc");set("acctExportFrom",today);set("acctExportTo",today);set("acctExportStatusFilter","READY");await exportAccountingSheet()}async function exportAccountingSheet(){const from=document.getElementById("acctExportFrom").value;const to=document.getElementById("acctExportTo").value;const basis=document.getElementById("acctExportDateBasis")?.value||"qc";let rows=getAccountingRows(from,to,basis);const statusFilter=document.getElementById("acctExportStatusFilter")?.value;',
    'async function exportTodayDraft(){const today=nyDateFromTs((new Date).toISOString());await exportAccountingSheet({from:today,to:today,basis:"qc",status:"READY"})}' + block +
    'async function exportAccountingSheet(opts){const from=opts?opts.from:document.getElementById("acctExportFrom").value;const to=opts?opts.to:document.getElementById("acctExportTo").value;const basis=opts?opts.basis:document.getElementById("acctExportDateBasis")?.value||"qc";let rows=getAccountingRows(from,to,basis);const statusFilter=opts?opts.status:document.getElementById("acctExportStatusFilter")?.value;',
    'functions');
  out = once(out, 'Today\'s export (QC pass, Ready)</button>',
    'Today\'s export (QC pass, Ready)</button>\r\n            <label style="font-size:11px;color:var(--muted);display:inline-flex;gap:4px;align-items:center" title="Shows a download banner at 5 pm on weekdays, on this computer only"><input type="checkbox" id="exportBannerOn" autocomplete="off" onchange="exportBannerToggle(this.checked)"> 5 pm export banner on this computer</label>', 'checkbox');
  fs.writeFileSync(path.join(D, 'patched.html'), out);
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  console.log('live   ', sha(fs.readFileSync(path.join(D, 'live_now.html'))));
  console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(out) - Buffer.byteLength(live));
})();
