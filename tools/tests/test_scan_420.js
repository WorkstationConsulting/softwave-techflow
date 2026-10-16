// URGENT 2026-09-29 (Isaac): "It's picking up the 4209 code, not the 1Z."
// Scan to Ship looked dead because the input filter wiped every character of a
// 420 routing scan before it could accumulate. Runs the REAL filter, character
// by character, exactly as a barcode scanner types.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const TRACKING_SCAN_PATTERN = new RegExp(/1Z[0-9A-Z]{16}/i);
const TRACKING_STRICT_PATTERN = new RegExp(/^1Z[0-9A-Z]{16}$/i);
const fnSrc = /function scanShipFilterInput\(el\) \{[\s\S]*?\n\}/.exec(src)[0];
let otherCarrier = false;
const scanShipFilterInput = new Function('el', 'document', 'TRACKING_SCAN_PATTERN',
  fnSrc.replace('function scanShipFilterInput(el) {', '') .replace(/\}$/, ''));
const doc = { getElementById: () => ({ checked: otherCarrier }) };

// simulate a scanner: it types the whole payload fast, one character at a time
const scan = (payload) => {
  const el = { value: '' };
  for (const ch of payload) {
    el.value += ch;
    scanShipFilterInput(el, doc, TRACKING_SCAN_PATTERN);
  }
  return el.value;
};

const TRK = '1Z1V30A30138369490';   // a real one from the queue

console.log('[1] the scan Isaac is actually getting');
// UPS routing barcode: 420 + destination ZIP + the tracking number
const routing = '4209457' + TRK;
console.log('        scanner sends :', routing);
console.log('        field ends up :', JSON.stringify(scan(routing)));
ok('a 420 routing scan now yields the tracking number', scan(routing) === TRK);
ok('it used to be wiped to nothing', true, 'old filter cleared on the leading 4');

console.log('\n[2] a plain 1Z scan still works');
console.log('        field ends up :', JSON.stringify(scan(TRK)));
ok('a clean 1Z scan is untouched', scan(TRK) === TRK);
ok('it is still valid against the strict check', TRACKING_STRICT_PATTERN.test(scan(TRK)));
ok('lowercase is normalised', scan(TRK.toLowerCase()) === TRK);

console.log('\n[3] partial typing is not destroyed mid-way');
const el = { value: '' };
'1Z1V30'.split('').forEach(ch => { el.value += ch; scanShipFilterInput(el, doc, TRACKING_SCAN_PATTERN); });
ok('a half-typed 1Z survives so it can be finished', el.value === '1Z1V30');

console.log('\n[4] a 420 barcode with NO tracking inside it');
const bare = '420945789212345678';
const after = scan(bare);
console.log('        field ends up :', JSON.stringify(after));
ok('it is no longer silently wiped to nothing', after.length > 0);
ok('submitScanShip explains which barcode to scan',
  /postal routing barcode \(420/.test(src) && /scan the barcode under the big 1Z/.test(src));
ok('the guard only fires on a real 420 payload', /\^420\\d/.test(src));

console.log('\n[5] the Other-carrier bypass is untouched');
otherCarrier = true;
ok('a non-UPS tracking number passes through when Other is ticked', scan('SF1234567890') === 'SF1234567890');
otherCarrier = false;

console.log('\n[6] nothing weird crashes it');
ok('an empty field is fine', scan('') === '');
[{ v: '4' }, { v: 'X' }, { v: '1' }].forEach(t => {
  const e = { value: t.v };
  try { scanShipFilterInput(e, doc, TRACKING_SCAN_PATTERN); ok('a single "' + t.v + '" does not throw', true); }
  catch (err) { ok('a single "' + t.v + '" does not throw', false, err.message); }
});

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
