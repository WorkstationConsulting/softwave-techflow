// Production patch 2026-11-14b: page hardening (security audit 2026-11-14).
//   * the two script tags in the page are pinned to an exact version and carry a fingerprint (the Supabase library was an unpinned "@2");
//   * the Excel and PDF libraries that load on demand are fingerprint-checked (loadExternalScript swapped whole, one new constant);
//   * the sign-in diagnostic line no longer prints the person's email into the browser console;
//   * four screens do nothing when asked to draw after the person has signed out (the null-session errors in the error tracker);
//   * if the first host does not deliver the Supabase library, the same file from a second host is used (the "supabase is not defined" errors);
//   * the developer comments are removed from the markup (scrub.js, parse-checked: the same page apart from comments).
// Safety: loadExternalScript on live must equal the minified source of the last shipped commit before it is swapped; every edit matches exactly once. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const { scrubHtml, sameApartFromComments, stats } = require('./scrub');
const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const BASE = process.argv[2] || '90e7ad3';   // the last shipped source before the hardening edits
  const sri = JSON.parse(fs.readFileSync('C:/tmp/sri.json', 'utf8'));
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show ' + BASE + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAP = 'loadExternalScript', NEWC = 'LIB_SRI';
  if (!Lm.has(SWAP) || Lm.get(SWAP).text !== O.get(SWAP)) stop(SWAP + ' on live is not the last shipped source, cannot swap whole');
  if (O.get(SWAP) === Nw.get(SWAP)) stop(SWAP + ' did not change'); if (!Nw.has(NEWC)) stop(NEWC + ' missing from the new source'); if (Lm.has(NEWC)) stop(NEWC + ' already on live');
  let out = '', pos = 0; const at = Lm.get(SWAP).i;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; out += (i === at) ? Nw.get(NEWC) + Nw.get(SWAP) : s.text; }); out += lm.inner.slice(pos);
  const once = (s, a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); return s.replace(a, () => b); };
  out = once(out, 'console.log("[auth]",event,session?`session for ${session.user?.email}, expires ${new Date(session.expires_at*1e3).toISOString()}`:"no session")', 'console.log("[auth]",event,session?"session":"no session")', 'auth console line');
  const G = 'if(!APP.session)return;';
  out = once(out, 'function renderMyWork(){', 'function renderMyWork(){' + G, 'renderMyWork guard');
  out = once(out, 'function renderMyRechargeHistory(){', 'function renderMyRechargeHistory(){' + G, 'renderMyRechargeHistory guard');
  out = once(out, 'function renderMyHistory(){const me=APP.session.name;', 'function renderMyHistory(){' + G + 'const me=APP.session.name;', 'renderMyHistory guard');
  out = once(out, 'async function renderActiveJobs(){', 'async function renderActiveJobs(){' + G, 'renderActiveJobs guard');
  let html = live.slice(0, lm.start) + out + live.slice(lm.end);
  html = once(html, '<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>', '<script src="' + sri.chart.url + '" integrity="' + sri.chart.sri + '" crossorigin="anonymous"></script>', 'Chart.js tag');
  const supaTag = '<script src="' + sri.supabasePinned.url + '" integrity="' + sri.supabasePinned.sri + '" crossorigin="anonymous"></script>';
  const fb = 'https://unpkg.com/@supabase/supabase-js@' + sri.supabasePinned.url.match(/supabase-js@([0-9.]+)/)[1] + '/dist/umd/supabase.js';
  html = once(html, '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>', supaTag + '\r\n<script>if (!window.supabase) { document.write(\'<script src="' + fb + '" integrity="' + sri.supabasePinned.sri + '" crossorigin="anonymous"><\\/script>\'); }</script>', 'Supabase tag');
  const before = html; html = scrubHtml(html);
  if (!sameApartFromComments(before, html)) stop('the scrub changed more than comments');
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAP, '+ inserted', NEWC, '| 2 tags | 1 console line | scrub', JSON.stringify(stats(before)), '->', JSON.stringify(stats(html)));
  console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes', Buffer.byteLength(html) - Buffer.byteLength(live));
})();
