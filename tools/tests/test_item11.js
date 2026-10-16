// Item 11: My History's new status tabs must exist, be wired to real status
// labels, highlight correctly, and stay scoped to the logged-in tech.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let fails = 0;
const check = (l, c) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l); };

// The filter table, read straight out of the app.
const tableSrc = /const MY_HISTORY_STATUS_FILTERS = \{[\s\S]*?\n\};/.exec(src)[0];
const MY_HISTORY_STATUS_FILTERS = eval('(' + tableSrc.replace(/^const MY_HISTORY_STATUS_FILTERS = /, '').replace(/;$/, '') + ')');
const keys = Object.keys(MY_HISTORY_STATUS_FILTERS);
check('seven status tabs defined  -> ' + keys.join(', '), keys.length === 7);

// Every status the table names must be a real display label.
const statusMap = /const STATUS_TO_DB = \{[\s\S]*?\n\};/.exec(src)[0];
const known = [...statusMap.matchAll(/'([^']+)':'[a-z_]+'/g)].map(m => m[1]);
for (const [key, list] of Object.entries(MY_HISTORY_STATUS_FILTERS)) {
  for (const s of list) check(`"${s}" (${key}) is a real status label`, known.includes(s));
}

// Each tab needs a button, and the id the highlighter builds must match it.
for (const key of keys) {
  const id = 'myHistFilter' + key.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join('');
  check(`button ${id} exists and matches the generated id`,
    src.includes(`id="${id}"`) && src.includes(`setMyHistoryFilter('${key}')`));
}

// The whole point: scoped to this tech, unlike the TRT section.
const branch = /\} else if \(MY_HISTORY_STATUS_FILTERS\[myHistoryFilter\]\) \{[\s\S]*?\n  \} else if/.exec(src)[0];
check('status filter is scoped to the logged-in tech', /r\.technician === me/.test(branch));
check('status filter leaves out voided rows', /!r\.voided/.test(branch));

// Item 12: the TRT section must still show every technician's units.
const heldBody = /function renderHeldTab\(\)[\s\S]*?\n\}/.exec(src)[0];
check('TRT section still shows all techs (renderHeldTab has no per-tech scope)',
  !/technician\s*===\s*me/.test(heldBody));

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
