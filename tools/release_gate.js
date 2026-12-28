// RELEASE GATE: nothing goes to production unless this passes on the exact file that will be deployed.
//   node tools/release_gate.js [path/to/patched.html]      (default: tools/deploy/patched.html)
// Runs the real-data tests that guard what has broken in real life (stock pile, Important List, Final QC, FAQ, dates, billing rows) plus the live-data invariants, against the file you pass.
// On success it writes tools/deploy/.gate_ok with that file's fingerprint; the deploy_prod_* scripts refuse to run without it.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const target = path.resolve(process.argv[2] || path.join(__dirname, 'deploy', 'patched.html'));
const sha = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
const only = ['invariants', 'security', 'important', 'stock', 'faq', 'us_dates', 'final_qc', 'replacement', 'grab', 'other_waiting', 'row_cap', 'rts', 'mts', 'billing', 'complete', 'audit', 'dec09', 'cart_handle','checkin_dates','kpi_filters','stock_only','backlog_matches'];
// Three tests read the page's SOURCE TEXT (they search the code for a call), which the production build reformats, so on the built file they fail even on what is already live.
// They are run on the source file instead; every other test runs on the exact file that will be deployed.
const SOURCE_TEXT = ['test_grab_from_stock', 'test_nov21_mts_modal_highlight', 'test_trt_stock_na'];
const source = path.join(__dirname, '..', 'apps', 'techflow', 'src', 'index.html');
const r1 = spawnSync(process.execPath, [path.join(__dirname, 'tests', 'run_suite.js'), '--only=' + only.join(','), '--skip=' + SOURCE_TEXT.join(','), target], { stdio: 'inherit', timeout: 3000000 });
const r2 = spawnSync(process.execPath, [path.join(__dirname, 'tests', 'run_suite.js'), '--only=' + SOURCE_TEXT.join(','), source], { stdio: 'inherit', timeout: 3000000 });
const r = { status: (r1.status || r2.status) ? 1 : 0 };
if (r.status !== 0) { console.log('\nGATE FAILED: a NEW failure above. Do not deploy ' + sha.slice(0, 12)); try { fs.unlinkSync(path.join(__dirname, 'deploy', '.gate_ok')); } catch (e) {} process.exit(1); }
fs.writeFileSync(path.join(__dirname, 'deploy', '.gate_ok'), sha);
console.log('\nGATE PASSED for ' + sha.slice(0, 12) + '. Also required before deploy: verify_static, verify_browser, lint no-undef, click audit (docs/engineering/DEPLOYMENT.md).');
