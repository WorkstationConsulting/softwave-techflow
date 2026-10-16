// Item 10: the shop day must never land on a Saturday or Sunday.
// 2026-09-25 is a Friday, 26th Sat, 27th Sun, 28th Mon.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (name) => {
  const re = new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}');
  const m = re.exec(src);
  if (!m) throw new Error('could not find ' + name);
  return m[0];
};
// The three helpers shopDayFromTs leans on, lifted from the app itself.
eval(grab('nyDateFromTs'));
eval(grab('isoNextDay'));
eval(grab('isoIsWeekend'));
eval(grab('isoNextWorkDay'));
const SHOP_DAY_ENDS_HOUR = 17;
eval(grab('shopDayFromTs'));

let fails = 0;
function check(label, iso, expected) {
  const got = shopDayFromTs(iso);
  const ok = got === expected;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}\n        ${iso} -> ${got}${ok ? '' : '  EXPECTED ' + expected}`);
}
// Times are Eastern. -04:00 is EDT, which is what late September is on.
console.log("--- Isaac's case: Michael works until 5pm Friday ---");
check('Fri 4pm stays Friday',            '2026-09-25T16:00:00-04:00', '2026-09-25');
check('Fri 6pm rolls to MONDAY not Sat', '2026-09-25T18:00:00-04:00', '2026-09-28');
check('Fri 5pm exactly rolls to Monday', '2026-09-25T17:00:00-04:00', '2026-09-28');

console.log('\n--- weekend work counts to the next working day ---');
check('Sat afternoon counts as Monday',  '2026-09-26T14:00:00-04:00', '2026-09-28');
check('Sun afternoon counts as Monday',  '2026-09-27T14:00:00-04:00', '2026-09-28');
check('Sat after 5pm still Monday',      '2026-09-26T19:00:00-04:00', '2026-09-28');

console.log('\n--- midweek is unchanged ---');
check('Tue 2pm stays Tuesday',           '2026-09-22T14:00:00-04:00', '2026-09-22');
check('Tue 6pm rolls to Wednesday',      '2026-09-22T18:00:00-04:00', '2026-09-23');
check('Thu 6pm rolls to Friday',         '2026-09-24T18:00:00-04:00', '2026-09-25');

console.log('\n--- empty input ---');
check('no timestamp gives empty string', '', '');

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
