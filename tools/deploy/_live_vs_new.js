const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
(async () => {
  const buf = Buffer.from(await (await fetch('https://techflow.workstationconsulting.com/?x=' + Date.now(), { cache: 'no-store' })).arrayBuffer());
  const live = buf.toString('utf8'); console.log('live sha', sha(buf).slice(0, 12)); fs.writeFileSync(path.join(__dirname, 'live_now.html'), buf);
  const NEW = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const st = (b) => { const l = locateMainScript(b); const sc = b.slice(l.start, l.end); return { l, sc, list: topLevelStatements(sc).map(s => ({ text: s.text, name: nm(s.text) })) }; };
  const lv = st(live), nw = st(NEW);
  const lm = new Map(); lv.list.forEach(s => { if (s.name && !lm.has(s.name)) lm.set(s.name, s.text); });
  const nmap = new Map(); nw.list.forEach(s => { if (s.name && !nmap.has(s.name)) nmap.set(s.name, s.text); });
  const FORB = /confirmSerialType|tagTechNote|cartsSendOn|finalQcShippedVia|historyCols|openWaitDelete|updateWatch|isStagingHost|STAGING_TAG|installStagingTrace/;
  for (const [n, t] of nmap) { if (!lm.has(n)) console.log('ADDED   ', n, FORB.test(t) ? ' [forb]' : ''); else if (lm.get(n) !== t) console.log('CHANGED ', n, FORB.test(t) ? ' [forb]' : '', (t.length - lm.get(n).length)); }
  for (const [n] of lm) if (!nmap.has(n)) console.log('LIVE-ONLY', n);
  console.log('unnamed live', lv.list.filter(s => !s.name).length, 'new', nw.list.filter(s => !s.name).length);
})();
