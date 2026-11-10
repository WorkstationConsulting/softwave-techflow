// Production patch 2026-11-10, step 2: three-way merge of whole files.
//   ours   = the live file (live_now.html)
//   base   = the last-shipped source (4c3ec29) built the same way production is built
//   theirs = scoped_src.html (current source minus the edit features) built the same way
// Everything the live file already differs on (earlier patches, deliberately held-back old work) stays as it is where the new work does not touch it; only what changed since the base is brought in.
// Each statement of the main script is put on its own line (marked with a control character so it can be joined back exactly) so git merge-file can work line by line.
// Output: merged.html (+ merge_report.txt). Stops if there is any conflict. node make_nov10_merge.js
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const { build, locateMainScript } = require('./build_generic');
const D = __dirname, ROOT = path.resolve(D, '../..'); const S = '\u0001';
const toLines = (html) => { const l = locateMainScript(html); const inner = html.slice(l.start, l.end); if (inner.includes(S)) throw new Error('marker char present'); return html.slice(0, l.start) + inner.replace(/([;{},])/g, '$1\n' + S) + html.slice(l.end); };
const fromLines = (t) => t.split('\n' + S).join('');
(async () => {
  const baseSrc = cp.execSync('git show 4c3ec29:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8');
  const theirsSrc = fs.readFileSync(path.join(D, 'scoped_src.html'), 'utf8');
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const baseBuilt = await build(baseSrc), theirsBuilt = await build(theirsSrc);
  fs.writeFileSync(path.join(D, 'base_built.html'), baseBuilt); fs.writeFileSync(path.join(D, 'theirs_built.html'), theirsBuilt);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm3-')); const w = (n, t) => { const p = path.join(dir, n); fs.writeFileSync(p, toLines(t)); return p; };
  const r = cp.spawnSync('git', ['merge-file', '-p', '--diff3', '-L', 'live', '-L', 'base', '-L', 'new', w('ours', live), w('base', baseBuilt), w('theirs', theirsBuilt)], { encoding: 'utf8', maxBuffer: 1 << 29 });
  const out = r.stdout; const conflicts = (out.match(/^<<<<<<< live/gm) || []).length;
  fs.writeFileSync(path.join(D, 'merged_lines.txt'), out);
  console.log('merge finished: conflicts =', conflicts, '| exit', r.status);
  if (conflicts) {
    // report each conflict briefly
    const parts = out.split(/^<<<<<<< live\r?\n/m).slice(1).map((p, i) => { const [a, rest] = p.split(/^=======\r?\n/m); const [b0] = (rest || '').split(/^>>>>>>> new\r?\n/m); const [liveSide] = a.split(/^\|\|\|\|\|\|\| base\r?\n/m); return { i, live: fromLines(liveSide).slice(0, 300), neu: fromLines(b0 || '').slice(0, 300) }; });
    fs.writeFileSync(path.join(D, 'merge_report.txt'), parts.map(p => '#' + p.i + '\n LIVE: ' + p.live + '\n NEW : ' + p.neu).join('\n\n')); console.log('see merge_report.txt'); process.exit(1);
  }
  const merged = fromLines(out); fs.writeFileSync(path.join(D, 'merged.html'), merged);
  console.log('merged.html written', merged.length, 'chars (live', live.length, ')');
})();
