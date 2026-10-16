// Tech Activity's day arrows must land only on working days.
// 2026-09-25 is a Friday, 26 Sat, 27 Sun, 28 Mon.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
eval(grab('isoNextDay'));
eval(grab('isoPrevDay'));
eval(grab('isoIsWeekend'));
eval(grab('isoNextWorkDay'));
eval(grab('isoPrevWorkDay'));

// Mirrors what techActivityShiftDay does with the picker's current value.
const step = (cur, delta) => delta > 0 ? isoNextWorkDay(isoNextDay(cur)) : isoPrevWorkDay(isoPrevDay(cur));

let fails = 0;
const ck = (label, got, expected) => {
  const ok = got === expected;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  -> ${got}${ok ? '' : '  EXPECTED ' + expected}`);
};
ck('forward from Friday goes to Monday',      step('2026-09-25', +1), '2026-09-28');
ck('back from Monday goes to Friday',         step('2026-09-28', -1), '2026-09-25');
ck('forward midweek is the next day',         step('2026-09-22', +1), '2026-09-23');
ck('back midweek is the day before',          step('2026-09-23', -1), '2026-09-22');
ck('forward from a Saturday lands on Monday', step('2026-09-26', +1), '2026-09-28');
ck('back from a Saturday lands on Friday',    step('2026-09-26', -1), '2026-09-25');
ck('forward from Thursday is Friday',         step('2026-09-24', +1), '2026-09-25');
ck('back from Tuesday is Monday',             step('2026-09-29', -1), '2026-09-28');

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
