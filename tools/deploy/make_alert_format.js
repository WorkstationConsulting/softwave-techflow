// Production patch 2026-11-10b: posted alerts keep their formatting and the Details box takes up to 3,000 characters (Isaac 2026-11-10). Three exact-once edits on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { locateMainScript } = require('./build_generic');
const D = __dirname; const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const lm = locateMainScript(live);
const cnt = (s, a) => s.split(a).length - 1;
let script = lm.inner;
const A = 'async function renderAnnouncements(){'; if (cnt(script, A) !== 1) stop('renderAnnouncements matched ' + cnt(script, A));
const FN = 'function annFormatBody(s){let t=escapeHtml(String(s||""));t=t.replace(/^(\\s*)[-*] /gm,"$1• ");t=t.replace(/\\*\\*([^*\\n]+)\\*\\*/g,"<b>$1</b>");return t}';
script = script.replace(A, () => FN + A);
const B = '${escapeHtml(a.body)}'; if (cnt(script, B) !== 2) stop('body render matched ' + cnt(script, B)); script = script.split(B).join('${annFormatBody(a.body)}');
let html = live.slice(0, lm.start) + script + live.slice(lm.end);
const C = 'id="annBody" placeholder="Any extra context techs should know..." maxlength="500"'; if (cnt(html, C) !== 1) stop('textarea matched ' + cnt(html, C));
html = html.replace(C, () => 'id="annBody" placeholder="Any extra context techs should know... (use **bold**, start a line with - for a bullet)" maxlength="3000"');
fs.writeFileSync(path.join(D, 'patched.html'), html); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
console.log('3 edits, each matched as expected'); console.log('patched', sha(html), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
