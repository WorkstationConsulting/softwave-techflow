// Production patch 2026-11-10b: posted alerts keep their formatting (bullets, bold, spacing) and the Details box stops at 500 WORDS with a live counter (Isaac 2026-11-10).
// Exact-once edits on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { locateMainScript } = require('./build_generic');
const D = __dirname; const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const lm = locateMainScript(live);
const cnt = (s, a) => s.split(a).length - 1;
let script = lm.inner;
const A = 'async function renderAnnouncements(){'; if (cnt(script, A) !== 1) stop('renderAnnouncements matched ' + cnt(script, A));
const FMT = 'function annFormatBody(s){let t=escapeHtml(String(s||""));t=t.replace(/^(\\s*)[-*] /gm,"$1• ");t=t.replace(/\\*\\*([^*\\n]+)\\*\\*/g,"<b>$1</b>");return t}';
const WORDS = 'const ANN_MAX_WORDS=500;function annBodyWordLimit(el){if(!el)return;const re=/\\S+/g;let m,n=0,end=-1;while(m=re.exec(el.value)){n++;if(n===ANN_MAX_WORDS)end=m.index+m[0].length;if(n>ANN_MAX_WORDS){el.value=el.value.slice(0,end);n=ANN_MAX_WORDS;break}}const c=document.getElementById("annBodyCount");if(c){c.textContent=n+" / "+ANN_MAX_WORDS+" words";c.style.color=n>=ANN_MAX_WORDS?"var(--danger)":"var(--muted)"}}';
script = script.replace(A, () => WORDS + FMT + A);
const B = '${escapeHtml(a.body)}'; if (cnt(script, B) !== 2) stop('body render matched ' + cnt(script, B)); script = script.split(B).join('${annFormatBody(a.body)}');
const R = 'document.getElementById("annBody").value="";'; if (cnt(script, R) !== 1) stop('reset matched ' + cnt(script, R)); script = script.replace(R, () => R + 'annBodyWordLimit(document.getElementById("annBody"));');
let html = live.slice(0, lm.start) + script + live.slice(lm.end);
const C = '<textarea class="note-area" id="annBody" placeholder="Any extra context techs should know..." maxlength="500"></textarea></div>'; if (cnt(html, C) !== 1) stop('textarea matched ' + cnt(html, C));
html = html.replace(C, () => '<textarea class="note-area" id="annBody" placeholder="Any extra context techs should know... (use **bold**, start a line with - for a bullet)" maxlength="6000" oninput="annBodyWordLimit(this)"></textarea><div id="annBodyCount" style="font-size:11px;color:var(--muted);text-align:right;margin-top:3px">0 / 500 words</div></div>');
fs.writeFileSync(path.join(D, 'patched.html'), html); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
console.log('edits applied, each matched as expected'); console.log('patched', sha(html), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
