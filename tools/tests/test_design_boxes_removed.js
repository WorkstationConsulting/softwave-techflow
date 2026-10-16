// Isaac 2026-09-28: the "Design updates fitted" section comes off the Active Jobs
// card. Prove (a) it is gone, (b) nothing can still write to the column by accident,
// (c) the data already recorded is untouched and still exports.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

console.log('[1] the section is off the screen');
ok('no "Design updates fitted" label anywhere', !src.includes('Design updates fitted'));
ok('no jdu-wrap container is rendered', !src.includes('id="jdu-wrap-'));
ok('no jdu box container is rendered', !src.includes('id="jdu-${r.request_id}"'));
ok('nothing calls hydrateDesignUpdateBoxes any more',
  src.split('hydrateDesignUpdateBoxes').length - 1 === 1, 'definition only');

console.log('\n[2] the write path is inert');
// collectDesignUpdateChoices returns null when no editable boxes exist, and
// recordDesignUpdates bails on null -- run the real functions to prove it.
const grab = (n) => { const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error(n); return m[0]; };
const partsSrc = /const DESIGN_UPDATE_PARTS = \[[\s\S]*?\n\];/.exec(src)[0];
const env = new Function('document', partsSrc + grab('collectDesignUpdateChoices') + ';return collectDesignUpdateChoices;');
const collect = env({ getElementById: () => null });          // nothing on screen any more
ok('collectDesignUpdateChoices returns null with no boxes on screen', collect('SW-1') === null);
const recSrc = /async function recordDesignUpdates\([\s\S]*?\n\}/.exec(src)[0];
ok('recordDesignUpdates bails immediately on a null', /^\s*if \(!choices/m.test(recSrc.split('\n')[1] + recSrc.split('\n')[2]));
ok('the only .update on applicators design_updates sits inside recordDesignUpdates',
  src.split("update({ design_updates:").length - 1 === 1);

console.log('\n[3] the recorded data is kept');
ok('the design_updates column is still read', src.includes("select('app_sn,design_updates')"));
ok('the accounting export still carries the columns', src.includes('designUpdateExportColumns'));
ok('export is still wired into the export builder', src.includes('const designCols = await designUpdateExportColumns(rows)'));
ok('no migration/DROP added', !/DROP\s+COLUMN/i.test(src));
ok('export tolerates "column never checked" (null, not false)',
  /if \(designUpdatesAvailable === false\) return none;/.test(src));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
