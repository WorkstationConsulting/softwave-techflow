// Lists every top-level statement that differs between the live file and the minified current source. node all_diff.js [source.html]
const fs = require('fs'), path = require('path'); const terser = require('terser'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
(async () => {
  const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n'); const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const min = (await terser.minify(locateMainScript(src).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const C = topLevelStatements(min), L = topLevelStatements(locateMainScript(live).inner);
  const cm = new Map(), lm = new Map(); C.forEach((s, i) => { const n = nm(s.text) || '#' + i; if (!cm.has(n)) cm.set(n, s.text); }); L.forEach((s, i) => { const n = nm(s.text) || '#' + i; if (!lm.has(n)) lm.set(n, s.text); });
  const changed = [], added = [], removed = [];
  cm.forEach((v, k) => { if (!lm.has(k)) added.push(k); else if (lm.get(k) !== v) changed.push(k); }); lm.forEach((v, k) => { if (!cm.has(k)) removed.push(k); });
  console.log('statements: current', cm.size, 'live', lm.size, '| changed', changed.length, '| new in source', added.length, '| only on live', removed.length);
  console.log('CHANGED:', changed.join(', ')); console.log('NEW:', added.join(', ')); console.log('LIVE-ONLY:', removed.join(', '));
})();
