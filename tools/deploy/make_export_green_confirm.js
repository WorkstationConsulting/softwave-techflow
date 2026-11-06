// Production patch 2026-11-05c: Today's export turns green after 5 pm, asks to type "confirm" before 5 pm; banner label on one line; TRT Stock tab heading not repeated.
// Edits on the live bytes; each must match exactly once or this stops. Code is taken from the source and minified like live (terser, no mangling).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser');
const D = __dirname;
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
const src = fs.readFileSync(path.join(D, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
(async () => {
  const i = src.indexOf('async function exportTodayDraft()'), endMark = 'setTimeout(exportBannerTick, 3000);', j = src.indexOf(endMark);
  if (i < 0 || j < 0) stop('source block not found');
  const block = (await terser.minify(src.slice(i, j + endMark.length), { compress: false, mangle: false, format: { comments: false } })).code;
  // live: replace everything from exportTodayDraft up to (not including) exportAccountingSheet
  const a = live.indexOf('async function exportTodayDraft(){'), b = live.indexOf('async function exportAccountingSheet(opts){');
  if (a < 0 || b < 0 || b < a || live.split('async function exportTodayDraft(){').length !== 2) stop('live block not found exactly once');
  let out = live.slice(0, a) + block + live.slice(b);
  out = once(out, '<button class="btn-g" onclick="exportTodayDraft()" title=', '<button class="btn-g" id="todayExportBtn" onclick="exportTodayDraft()" title=', 'button id');
  out = once(out, '<label style="font-size:11px;color:var(--muted);display:inline-flex;gap:4px;align-items:center" title="Shows a download banner at 5 pm on weekdays, on this computer only"><input type="checkbox" id="exportBannerOn" autocomplete="off" onchange="exportBannerToggle(this.checked)"> 5 pm export banner on this computer</label>',
    '<label style="font-size:11px;color:var(--muted);display:inline-flex;gap:5px;align-items:center;white-space:nowrap" title="Shows a download banner at 5 pm on weekdays, on this computer only"><input type="checkbox" id="exportBannerOn" autocomplete="off" onchange="exportBannerToggle(this.checked)" style="margin:0;flex:none"> 5 pm banner (this computer)</label>', 'label');
  fs.writeFileSync(path.join(D, 'patched.html'), out);
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  console.log('live   ', sha(fs.readFileSync(path.join(D, 'live_now.html'))));
  console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(out) - Buffer.byteLength(live));
})();
