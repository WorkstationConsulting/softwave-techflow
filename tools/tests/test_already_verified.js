// Isaac 2026-09-29: "if I scan a tracking that's already been verified, let it
// say it's been already verified, and the date or time it was verified."
// Runs the REAL scan_ship branch against rows shaped like the live cache.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

// lift the lookup half of case 'scan_ship' and run it
const block = /const matches = trk \? D\.service\.filter[\s\S]*?\n      \}/.exec(src)[0];
const lookup = new Function('D', 'trk', block + '\n      return {ok:true, count:matches.length};');

const row = (o) => Object.assign({ tracking: '1Z1V30A30138369490', status: 'Shipped', confirmed_shipped_at: '', confirmed_shipped_by: '' }, o);
const TRK = '1Z1V30A30138369490';

console.log('[1] the three outcomes are now distinguishable');
let D = { service: [row({})] };
ok('an unconfirmed label confirms', lookup(D, TRK).ok === true);

D = { service: [row({ confirmed_shipped_at: '2026-09-29T14:32:00Z', confirmed_shipped_by: 'Ghamal' })] };
let r = lookup(D, TRK);
ok('an already-verified label is flagged as such', r.ok === false && r.alreadyConfirmed === true);
ok('it carries the timestamp', r.at === '2026-09-29T14:32:00Z');
ok('it carries who did it', r.by === 'Ghamal');

D = { service: [row({ tracking: '1ZOTHER0000000000' })] };
r = lookup(D, TRK);
ok('a genuinely unknown number is still just not-found', r.ok === false && !r.alreadyConfirmed);

console.log('\n[2] a label covering several units');
D = { service: [
  row({ confirmed_shipped_at: '2026-09-29T14:32:00Z', confirmed_shipped_by: 'Ghamal' }),
  row({ confirmed_shipped_at: '2026-09-29T14:35:00Z', confirmed_shipped_by: 'Ghamal' }),
]};
r = lookup(D, TRK);
ok('all units on the label are counted', r.units === 2);
ok('it reports the FIRST verification, not a later one', r.at === '2026-09-29T14:32:00Z');

console.log('\n[3] a part-confirmed label still confirms the rest');
D = { service: [
  row({ confirmed_shipped_at: '2026-09-29T14:32:00Z', confirmed_shipped_by: 'Ghamal' }),
  row({}),
]};
ok('the outstanding unit is still confirmable', lookup(D, TRK).ok === true);

console.log('\n[4] edge cases');
ok('an empty tracking number is not-found', lookup({ service: [row({})] }, '').ok === false);
D = { service: [row({ confirmed_shipped_at: '2026-09-29T14:32:00Z', confirmed_shipped_by: '' })] };
r = lookup(D, TRK);
ok('a missing name does not break it', r.alreadyConfirmed === true && r.by === '');
D = { service: [row({ status: 'Checked In' })] };
ok('a unit that has not shipped is not confirmable', lookup(D, TRK).ok === false);

console.log('\n[5] how it renders');
ok('the message says "Already verified"', src.includes('Already verified'));
ok('it is a warning, not an error colour', /color:var\(--warning\);font-weight:700">Already verified/.test(src));
ok('the date is shown in shop time', /timeZone:'America\/New_York'/.test(src.slice(src.indexOf('Already verified') - 600, src.indexOf('Already verified'))));
ok('the name is escaped', src.includes("escapeHtml(result.by)"));
ok('it clears the field ready for the next scan', /Already verified[\s\S]{0,400}input\.value = '';/.test(src));
ok('it releases the busy lock', /Already verified[\s\S]{0,400}scanShipBusy = false;/.test(src));
ok('the wrong-number path is unchanged', src.includes('✕ Incorrect tracking number'));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
