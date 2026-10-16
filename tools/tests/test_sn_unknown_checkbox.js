// Isaac 2026-09-29 item 15: tick "App SN unknown", pick an App Type, and the
// prefix was written back into the field the checkbox had just emptied.
// Runs the REAL functions against a stand-in DOM.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};

// minimal DOM: just the two fields and the checkbox this touches
const els = {};
const mk = (id, extra) => (els[id] = Object.assign({ id, value: '', disabled: false, checked: false, placeholder: 'Scan or type…', style: {}, dataset: {} }, extra || {}));
global.document = { getElementById: (id) => els[id] || null };

eval(grab('applySnTypePrefix'));
eval(grab('syncReplSnUnknown'));
eval(grab('toggleSnUnknownReason'));

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const reset = () => {
  mk('ahSn'); mk('ahSnUnknown'); mk('ahSnUnknownReason');
  els.ahSnUnknownReasonRow = { id: 'row', style: { display: 'none' } };
};

console.log('[1] the exact sequence Isaac described');
reset();
els.ahSnUnknown.checked = true;
syncReplSnUnknown('ahSn', 'ahSnUnknown');
ok('ticking unknown empties and disables the serial', els.ahSn.value === '' && els.ahSn.disabled === true);
applySnTypePrefix('ahSn', '100 APP');
ok('picking an App Type no longer re-fills it', els.ahSn.value === '', JSON.stringify(els.ahSn.value));
applySnTypePrefix('ahSn', '100 S APP');
ok('changing the App Type again still leaves it empty', els.ahSn.value === '');

console.log('\n[2] unticking leaves nothing behind');
reset();
els.ahSnUnknown.checked = true; syncReplSnUnknown('ahSn', 'ahSnUnknown');
els.ahSn.value = 'OP155';                       // whatever may have crept in
els.ahSnUnknown.checked = false; syncReplSnUnknown('ahSn', 'ahSnUnknown');
ok('unticking clears the field and re-enables it', els.ahSn.value === '' && els.ahSn.disabled === false);
ok('the placeholder goes back to the real one', els.ahSn.placeholder === 'Scan or type…');

console.log('\n[3] normal use is untouched');
reset();
applySnTypePrefix('ahSn', '100 APP');
ok('an empty enabled field still gets its prefix', els.ahSn.value === 'OP155');
applySnTypePrefix('ahSn', '100 S APP');
ok('switching type still rewrites the prefix', els.ahSn.value === 'OP155S');
els.ahSn.value = 'OP155S008342';
applySnTypePrefix('ahSn', '100 APP');
ok('digits already typed are kept when the prefix changes', els.ahSn.value === 'OP155008342');
els.ahSn.value = '01)084 21)OP155S00';          // a half-arrived scan
applySnTypePrefix('ahSn', '100 APP');
ok('a part-scanned value is still never rewritten', els.ahSn.value === '01)084 21)OP155S00');
els.ahSn.value = '';
applySnTypePrefix('ahSn', '100 CART');
ok('cart types still fill nothing', els.ahSn.value === '');

console.log('\n[4] the reason field');
reset();
els.ahSnUnknown.checked = true; toggleSnUnknownReason('ahSnUnknownReasonRow', 'ahSnUnknown');
ok('ticking shows the reason row', els.ahSnUnknownReasonRow.style.display === 'flex');
els.ahSnUnknownReason.value = 'no label';
els.ahSnUnknown.checked = false; toggleSnUnknownReason('ahSnUnknownReasonRow', 'ahSnUnknown');
ok('unticking hides it and clears the reason', els.ahSnUnknownReasonRow.style.display === 'none' && els.ahSnUnknownReason.value === '');

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
