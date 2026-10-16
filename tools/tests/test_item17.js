// Item 17: switching App Type must move the S in and out of the SN prefix,
// keep the digits, and never touch a half-typed/half-scanned value.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const body = /function applySnTypePrefix\(snInputId, appType\) \{[\s\S]*?\n\}/.exec(src)[0];

// Minimal DOM stand-in: one input, looked up by id.
const el = { value: '' };
global.document = { getElementById: (id) => (id === 'sn' ? el : null) };
eval(body);

let fails = 0;
function check(label, start, appType, expected) {
  el.value = start;
  applySnTypePrefix('sn', appType);
  const ok = el.value === expected;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}\n        ${JSON.stringify(start)} + ${JSON.stringify(appType)} -> ${JSON.stringify(el.value)}${ok ? '' : '  EXPECTED ' + JSON.stringify(expected)}`);
}

console.log('--- Isaac\'s exact words: click 100 app, the S goes away; click 100S, it comes back ---');
check('S drops off when switching to 100 APP', 'OP155S008342', '100 APP', 'OP155008342');
check('S comes back when switching to 100 S APP', 'OP155008342', '100 S APP', 'OP155S008342');
check('S comes back for 350 S APP too', 'OP155001290', '350 S APP', 'OP155S001290');
check('bare prefix swaps as well', 'OP155S', '100 APP', 'OP155');
check('bare prefix swaps back', 'OP155', '500 S APP', 'OP155S');

console.log('\n--- the original behaviour still works ---');
check('empty box gets the plain prefix', '', '100 APP', 'OP155');
check('empty box gets the S prefix', '', '200 S APP', 'OP155S');

console.log('\n--- what it must NOT do ---');
check('carts are left alone', 'ANYTHING', '100 CART', 'ANYTHING');
check('S carts are left alone', 'ANYTHING', 'S CART', 'ANYTHING');
check('blank app type changes nothing', 'OP155S008342', '', 'OP155S008342');
check('a value that is not one of our prefixes is untouched', '0105060...21OP155S00', '100 APP', '0105060...21OP155S00');
check('a mid-scan fragment is untouched', ']d2010506', '100 S APP', ']d2010506');
check('already correct value is left exactly as-is', 'OP155S008342', '100 S APP', 'OP155S008342');

console.log('\n--- case handling ---');
check('lowercase prefix still recognised', 'op155s008342', '100 APP', 'OP155008342');

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
