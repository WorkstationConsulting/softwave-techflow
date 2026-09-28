// serve-local.js: serves the source or a saved copy of live, and rewrites ONLY the
// emailed-sign-in-link call so it returns to localhost. Nothing on disk is changed.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const server = path.join(__dirname, '..', 'apps', 'techflow', 'serve-local.js');
const liveCopy = 'C:/Users/user/AppData/Local/Temp/claude/c--Users-user-Desktop-softwave-techflow/62cd0b3f-7b65-4df0-9474-f4f459833578/scratchpad/minify-build/live_after_deploy4.html';
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

async function run(port, args) {
  const p = spawn(process.execPath, [server, ...args], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  await wait(1500);
  try {
    const r = await fetch('http://localhost:' + port + '/?x=1');
    return { status: r.status, type: r.headers.get('content-type'), text: await r.text(), cache: r.headers.get('cache-control') };
  } finally { p.kill(); }
}
const PLAIN = /sb\.auth\.signInWithOtp\(\{\s*email(?:\s*:\s*email)?\s*\}\)/;
const REDIRECT = 'emailRedirectTo: window.location.origin + window.location.pathname';
// undo the rewrite so the served text can be compared with the file it came from
const unrewrite = (t, original) => t.replace(/sb\.auth\.signInWithOtp\(\{ email, options: \{ emailRedirectTo: window\.location\.origin \+ window\.location\.pathname \} \}\)/, () => original);

(async () => {
  const srcPath = path.join(__dirname, '..', 'apps', 'techflow', 'src', 'index.html');
  const src = fs.readFileSync(srcPath, 'utf8');
  const a = await run(5597, []);
  check('serves the source as HTML', a.status === 200 && /text\/html/.test(a.type));
  check('never cached, so an edit shows on refresh', a.cache === 'no-store');
  check('the source file on disk still has the plain sign-in call (never modified)', PLAIN.test(src) && !src.includes('emailRedirectTo'));
  check('the SERVED source sends the emailed link back to the address it was opened on', !PLAIN.test(a.text) && a.text.includes(REDIRECT));
  const srcCall = PLAIN.exec(src)[0];
  check('...and is byte-identical to the file in git apart from that one call', unrewrite(a.text, srcCall) === src);

  const live = fs.readFileSync(liveCopy, 'utf8');
  const b = await run(5596, [liveCopy]);
  check('can serve a saved copy of live', b.status === 200 && b.text.length > 0, b.text.length + ' chars');
  check('the live copy on disk has the plain call and is untouched', PLAIN.test(live) && !live.includes('emailRedirectTo'));
  check('the SERVED live copy gets the same local-only rewrite', !PLAIN.test(b.text) && b.text.includes(REDIRECT));
  check('...and is byte-identical to live apart from that one call', unrewrite(b.text, PLAIN.exec(live)[0]) === live);

  const c = spawn(process.execPath, [server, 'C:/nope/missing.html'], { stdio: 'pipe' });
  const code = await new Promise(r => c.on('exit', r));
  check('a wrong path fails clearly instead of serving nothing', code === 1);
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
