const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const { build, locateMainScript } = require('./build_generic');
(async () => {
  const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const NEW = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const sp = (b) => { const l = locateMainScript(b); return [b.slice(0, l.start), b.slice(l.end)]; };
  const [lp, lq] = sp(live), [np, nq] = sp(NEW);
  for (const [a, b, lab] of [[lp, np, 'pre'], [lq, nq, 'post']]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')); fs.writeFileSync(d + '/a', a); fs.writeFileSync(d + '/b', b);
    let out = ''; try { out = cp.execSync('git diff --no-index --no-color -U0 -- "' + d + '/a" "' + d + '/b"', { maxBuffer: 1e9 }).toString('utf8'); } catch (e) { out = (e.stdout || '').toString('utf8'); }
    console.log('=====', lab, 'diff lines', out.split('\n').length); fs.writeFileSync('_pre_' + lab + '.diff', out);
  }
})();
