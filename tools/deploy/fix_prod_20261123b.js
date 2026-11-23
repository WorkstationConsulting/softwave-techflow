// 2026-11-23b second step: the Final QC screen on production still calls finalQcHiddenNoticeHtml() (the orange "units are in Final QC but not listed here" box). The source dropped that call on 23 Oct (commit 7a0eb10) but it never reached production.
// This removes the one call from patched.html; it must match exactly once, and the result must equal the new source's own statement.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const f = path.join(__dirname, 'patched.html'); let s = fs.readFileSync(f, 'utf8');
const from = 'finalQcNoticesHtml(finalQcCache)+finalQcHiddenNoticeHtml()+(', to = 'finalQcNoticesHtml(finalQcCache)+(';
const n = s.split(from).length - 1; if (n !== 1) { console.log('STOP: the call was found ' + n + ' times, not once'); process.exit(1); }
s = s.replace(from, () => to); fs.writeFileSync(f, s);
console.log('removed the call once; patched sha ' + crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex'));
