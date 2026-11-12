// Production patch 2026-11-12a: the movement history and the movement feed word the two 11-11 correction notes without names, and show "System" instead of "Someone" for entries with no person.
// Display only: the stored audit rows are not touched. One new helper function + three exact-once edits on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { locateMainScript } = require('./build_generic'); const D = __dirname;
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const lm = locateMainScript(live); let s = lm.inner;
const once = (a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); s = s.replace(a, () => b); };
const BS = String.fromCharCode(92);
const helper = 'function historyDetailText(d){return String(d==null?"":d).replace(/' + BS + '[Repair made by [^' + BS + '[' + BS + '];]*?(' + BS + 'd{4}-' + BS + 'd{2}-' + BS + 'd{2}); to undo/g,"[Data correction $1. To undo")}';
once('function serialMoveHistHtml', helper + 'function serialMoveHistHtml', 'helper');
once('escapeHtml(techIdToName(e.actor)||"Someone")+"</b> · "+escapeHtml(e.action||"")+(e.detail?\'<div style="color:var(--text2)">\'+escapeHtml(e.detail)+"</div>":"")',
  'escapeHtml(techIdToName(e.actor)||"System")+"</b> · "+escapeHtml(e.action||"")+(e.detail?\'<div style="color:var(--text2)">\'+escapeHtml(historyDetailText(e.detail))+"</div>":"")', 'movement history');
once('escapeHtml(techIdToName(e.actor)||"Someone")+"</b> · "+escapeHtml(e.action)+(e.detail?\'<div style="color:var(--text2)">\'+escapeHtml(e.detail)+"</div>":"")+"</div>"}',
  'escapeHtml(techIdToName(e.actor)||"System")+"</b> · "+escapeHtml(e.action)+(e.detail?\'<div style="color:var(--text2)">\'+escapeHtml(historyDetailText(e.detail))+"</div>":"")+"</div>"}', 'movement feed');
once('toast((techIdToName(e.actor)||"Someone")+": "+e.action.toLowerCase()+(e.detail?" · "+e.detail:""))', 'toast((techIdToName(e.actor)||"System")+": "+e.action.toLowerCase()+(e.detail?" · "+historyDetailText(e.detail):""))', 'movement toast');
const html = live.slice(0, lm.start) + s + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
console.log('helper + 3 edits, each matched exactly once'); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
