// Production patch 2026-11-11b: confirm-the-unit step before a NEW replacement serial is saved on a clinic order (Isaac 2026-11-11).
// Three new helper statements (from the new source, minified like production) + two exact-once insertions into the live save code. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const lm = locateMainScript(live); let script = lm.inner;
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const min = (await terser.minify(locateMainScript(newSrc).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const S = new Map(); topLevelStatements(min).forEach(s => { const n = nm(s.text); if (n && !S.has(n)) S.set(n, s.text); });
  const NEWS = ['plainText', 'replacementSerialSummary', 'confirmReplacementSerial']; NEWS.forEach(n => { if (!S.has(n)) stop(n + ' missing from source'); if (script.indexOf('function ' + n + '(') >= 0) stop(n + ' already on live'); });
  const once = (a, b, label) => { const c = script.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); script = script.replace(a, () => b); };
  once('function replacementStockMessage(sn){', NEWS.map(n => S.get(n)).join('') + 'function replacementStockMessage(sn){', 'helpers before replacementStockMessage');
  once('if(stockMsg){toast(stockMsg);return}', 'if(stockMsg){toast(stockMsg);return}if(replSn.toUpperCase()!==(existingReplSn||"").toUpperCase()&&!confirmReplacementSerial(APP.data.service.find(r=>r.request_id===id)?.clinic,replSn,wu,APP.data.service.find(r=>r.request_id===id)?.app_sn)){document.getElementById("jrsn-"+id)?.focus();return}', 'Active Jobs save');
  once('if(stockMsgQu){toast(stockMsgQu);document.getElementById("quReplacementSn")?.focus();return}', 'if(stockMsgQu){toast(stockMsgQu);document.getElementById("quReplacementSn")?.focus();return}if(!confirmReplacementSerial(sr?.clinic,replacementSn,w,sr?.app_sn)){document.getElementById("quReplacementSn")?.focus();return}', 'Quick Update save');
  const html = live.slice(0, lm.start) + script + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('3 helpers inserted + 2 insertions, each matched exactly once'); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();
