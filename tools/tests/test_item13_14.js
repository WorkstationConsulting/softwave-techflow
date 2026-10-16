// Items 13/14: the send button must be blocked for a missing replacement serial
// ONLY where the replacement serial field is actually shown.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grabFn = (n) => { const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('no ' + n); return m[0]; };
const grabConst = (n) => { const m = new RegExp('const ' + n + ' = new Set\\(\\[[\\s\\S]*?\\]\\);').exec(src); if (!m) throw new Error('no ' + n); return m[0]; };
// the real rules, lifted from the app
eval(grabFn('clinicIsTrtStock'));
eval(grabConst('NEEDS_REPLACEMENT_SN').replace(/^const /, 'var '));
eval(grabConst('NEEDS_MTS').replace(/^const /, 'var '));
eval(grabFn('replacementSnApplies'));

// the gate expression, read out of the app so the test cannot drift from it
const gateLine = /const needsGate = (.*);/.exec(src.slice(src.indexOf('Items 13 and 14 (2026-09-27 call)')))[1];
console.log('gate in the app:', gateLine, '\n');
const gate = (w, clinic, liveReplSn) => {
  const replApplies = replacementSnApplies(w, clinic);
  return eval(gateLine);
};

let fails = 0;
const check = (l, c) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l); };
const MTS = 'REPAIR-SENT TO MTS';

console.log('--- the reported bug ---');
check('TRT Stock -> Sent to MTS, no replacement SN: button is ENABLED', gate(MTS, 'TRT STOCK', '') === false);
check('...and the replacement field really is hidden for it (so it could never be filled)', replacementSnApplies(MTS, 'TRT STOCK') === false);

console.log('\n--- must still be gated exactly as before ---');
check('a real customer\'s Sent to MTS, no replacement SN: still GATED', gate(MTS, 'Riverside Medical', '') === true);
check('...enabled once a replacement SN is typed', gate(MTS, 'Riverside Medical', 'OP155S001234') === false);
check('Replacement for any clinic, no SN: still GATED', gate('REPLACEMENT', 'Riverside Medical', '') === true);
check('Replacement for TRT Stock clinic, no SN: still GATED (only the MTS case was exempted)', gate('REPLACEMENT', 'TRT STOCK', '') === true);
check('Replacement with an SN typed: enabled', gate('REPLACEMENT', 'Riverside Medical', 'OP155S001234') === false);

console.log('\n--- unrelated work types are untouched ---');
for (const w of ['REFURB', 'REPAIR', 'REPAIR-REFURB', 'RETURN TO STOCK', 'CHECKED/CLEANED', 'SCRAP']) {
  check(w + ' was never gated, still is not', gate(w, 'Riverside Medical', '') === false && gate(w, 'TRT STOCK', '') === false);
}

console.log('\n--- consistency: the button and the field can no longer disagree ---');
let disagree = 0;
for (const w of ['REPLACEMENT', MTS, 'REFURB', 'REPAIR'])
  for (const c of ['TRT STOCK', 'Riverside Medical', 'Unknown'])
    if (gate(w, c, '') === true && !replacementSnApplies(w, c)) disagree++;
check('no combination gates the button while hiding the field it depends on', disagree === 0);

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
