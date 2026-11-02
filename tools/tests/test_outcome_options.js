// Outcome list (Isaac 2026-11-02: "no more MTS", "remove return to stock from the outcome list too"). Runs the REAL outcomeOptionsHtml and compares it with the old one (git 796d13f).
// Rules: on a new job "Send to MTS" and "Return to TRT Stock" are not offered; on a job that already carries one of them it is still offered (so an old job can be opened); every other option, its order and its label is exactly as before.
const fs = require('fs'), cp = require('child_process'), path = require('path');
const root = path.resolve(__dirname, '../..');
const cur = fs.readFileSync(root + '/apps/techflow/src/index.html', 'utf8');
const old = cp.execSync('git show 796d13f:apps/techflow/src/index.html', { cwd: root, maxBuffer: 1 << 28 }).toString('utf8');
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (src, n) => { const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const konst = (src, n) => { const m = new RegExp('const ' + n + ' = [\\s\\S]*?;\\r?\\n').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const build = (src) => new Function(['OUTCOME_OPTIONS', 'TRT_STOCK_ALLOWED_OUTCOME_VALUES', 'TRT_STOCK_OUTCOME_LABEL_OVERRIDES'].map(n => konst(src, n)).join('\n') + '\n' + grab(src, 'outcomeOptionsHtml') + '\nreturn outcomeOptionsHtml;')();
const N = build(cur), O = build(old);
const vals = (h) => [...h.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
const GONE = ['to_mts|HERE', 'to_stock|HERE'];
for (const stock of [false, true]) {
  const n = vals(N('', stock)), o = vals(O('', stock));
  ok((stock ? 'TRT Stock job' : 'clinic job') + ': neither Send to MTS nor Return to TRT Stock is offered on a new job', GONE.every(g => !n.includes(g)), n.join(', '));
  ok('...and every other option is exactly as before, in the same order', JSON.stringify(n) === JSON.stringify(o.filter(v => !GONE.includes(v))), n.length + ' options');
  for (const g of GONE) {
    const withSel = vals(N(g, stock)), oldSel = vals(O(g, stock));
    ok((stock ? 'TRT Stock job' : 'clinic job') + ' already carrying ' + g + ': it is still offered, so the job can be opened', oldSel.includes(g) ? withSel.includes(g) : true);
  }
}
const strip = (h) => h.split('</option>').filter(x => !GONE.some(g => x.includes('value="' + g + '"'))).join('</option>');
ok('labels and markup of the remaining options are byte-identical to before', strip(N('', false)) === strip(O('', false)));
ok('Replacement, Replacement For App Not Here, Upgrade, Scrap and Return Same Unit are all still there', ['return_to_customer|HERE', 'exchange|REPLACING_APP_HERE', 'exchange|REPLACING_APP_NOT_HERE', 'upgrade|', 'scrap_ooo|HERE'].every(v => vals(N('', false)).includes(v)));
const staticList = /<select class="fi" id="quOutcome"[\s\S]*?<\/select>/.exec(cur)[0];
ok('the static Ad-Hoc Outcome list matches: neither option is in the page markup', GONE.every(g => !staticList.includes(g)), vals(staticList).join(', '));
console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED'); process.exit(bad ? 1 : 0);
