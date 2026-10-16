// Only one event has ever reached Sentry: a captureMessage with no stack, which
// skips the origin check by design. So the path a REAL crash takes has never been
// exercised in production. Run the live beforeSend against realistic events and
// find out whether a genuine TechFlow bug would actually get reported.
const fs = require('fs');
// The page to check: a saved copy if LIVE_HTML_SNAPSHOT is set, otherwise whatever production serves right now.
const LIVE = (process.env.LIVE_HTML_SNAPSHOT || '');
const s = LIVE ? fs.readFileSync(LIVE, 'utf8') : require('child_process').execFileSync('curl', ['-s', 'https://techflow.workstationconsulting.com/'], { encoding: 'utf8', maxBuffer: 1e8 });

const a = s.indexOf('window.sentryOnLoad = function () {');
const b = s.indexOf('</script>', a);
const body = s.slice(a, b);

let cfg = null;
const Sentry = { init: (c) => { cfg = c; } };
const location = { hostname: 'techflow.workstationconsulting.com' };
const window = {};
new Function('window', 'Sentry', 'location', body + '\nwindow.sentryOnLoad();')(window, Sentry, location);

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

ok('the live config was parsed', !!cfg && typeof cfg.beforeSend === 'function');
ok('error-only (no performance quota burn)', cfg.tracesSampleRate === 0);
ok('environment resolves to production on the real host', cfg.environment === 'production');

const frame = (fn) => ({ filename: fn });
const errEvent = (frames) => ({ exception: { values: [{ stacktrace: { frames } }] } });

console.log('\n[what SHOULD be reported]');
const realBug = errEvent([
  frame('https://techflow.workstationconsulting.com/'),
  frame('https://techflow.workstationconsulting.com/'),
]);
ok('a real crash in our own page IS reported', cfg.beforeSend(realBug) !== null);

const mixed = errEvent([frame('https://cdn.jsdelivr.net/npm/chart.js'), frame('https://techflow.workstationconsulting.com/')]);
ok('a crash with one frame in our code (rest vendor) IS reported', cfg.beforeSend(mixed) !== null);

ok('a message-only event (no stack) IS reported', cfg.beforeSend({ message: 'something' }) !== null);

console.log('\n[what should be DROPPED]');
ok('a browser-extension error is dropped',
  cfg.beforeSend(errEvent([frame('chrome-extension://abcd/content.js')])) === null);
ok('an injected third-party script error is dropped',
  cfg.beforeSend(errEvent([frame('https://some-other-site.example/inject.js')])) === null);

console.log('\n[quota protection]');
// fresh config so the counter starts clean
let cfg2 = null;
new Function('window', 'Sentry', 'location', body + '\nwindow.sentryOnLoad();')({}, { init: c => { cfg2 = c; } }, location);
let sent = 0;
for (let i = 0; i < 200; i++) if (cfg2.beforeSend(errEvent([frame('https://techflow.workstationconsulting.com/')]))) sent++;
ok('a runaway retry loop is capped per session', sent === 25, sent + ' of 200 reported');

console.log('\n[the denylist]');
const ig = cfg.ignoreErrors.map(x => String(x));
ok('ResizeObserver noise is on the denylist', ig.some(x => /ResizeObserver/.test(x)));
ok('generic cross-origin "Script error." is on the denylist', ig.some(x => /Script error/.test(x)));
ok('the denylist does not contain a catch-all', !cfg.ignoreErrors.some(x => x instanceof RegExp && (x.source === '.*' || x.source === '.')));

console.log(bad === 0 ? '\nALL CHECKS PASSED -- a real bug would be reported' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
