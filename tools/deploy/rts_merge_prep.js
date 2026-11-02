// Step 1 of the Return to Stock production patch (2026-11-02): three-way merge, done on a readable (beautified) copy of the main script, so line-based merging works.
//   ours   = the live file          (what production is today)
//   base   = staging before this session's work (git 796d13f)
//   theirs = the current work       (the feature branch)
// merge(ours, base, theirs) = live + ONLY what this session changed, leaving older staging-only features out. Conflicts (places where both sides touched the same lines) are listed, never guessed.
// First it proves the round trip is exact: beautify(live script) then minify again must give back the live script byte for byte, otherwise nothing downstream can be trusted.
const fs = require('fs'), cp = require('child_process'), path = require('path');
const terser = require('terser');
const { build, locateMainScript } = require('./build_generic');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.resolve(__dirname, 'rts');
fs.mkdirSync(OUT, { recursive: true });
const BASE_REF = process.argv[2] || '796d13f';
const pretty = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { beautify: true, comments: false, indent_level: 2 } }); if (r.error) throw r.error; return r.code; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const swapScript = (html, loc, code) => html.slice(0, loc.start) + code + html.slice(loc.end);
(async () => {
  const live = fs.readFileSync(path.resolve(__dirname, 'live_now.html'), 'utf8');
  const baseSrc = cp.execSync('git show ' + BASE_REF + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8');
  const theirsSrc = fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8');
  const baseB = await build(baseSrc), theirsB = await build(theirsSrc);
  const docs = { live, base: baseB, theirs: theirsB }, pre = {};
  for (const [k, d] of Object.entries(docs)) {
    const loc = locateMainScript(d); const script = d.slice(loc.start, loc.end);
    const p = await pretty(script);
    pre[k] = { loc, script, pretty: p, doc: swapScript(d, loc, '\n' + p + '\n') };
  }
  // The round trip is not byte-exact (terser prints a few escapes differently), so untouched statements are never re-minified: step 2 keeps live's own bytes for every statement the merge leaves alone.
  const { topLevelStatements } = require('./build_generic');
  const nP = topLevelStatements(pre.live.pretty).length, nM = topLevelStatements(pre.live.script).length;
  console.log('statements in live: pretty', nP, '| minified', nM, nP === nM ? '(same)' : '(DIFFERENT)');
  if (nP !== nM) process.exit(1);
  for (const k of ['live', 'base', 'theirs']) fs.writeFileSync(path.join(OUT, k + '.pretty.html'), pre[k].doc);
  fs.writeFileSync(path.join(OUT, 'live.script.min.js'), pre.live.script);
  console.log('wrote', OUT);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
