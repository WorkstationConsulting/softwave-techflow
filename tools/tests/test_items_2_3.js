// Items 2 and 3: the overdue warning and the end-of-day rack reminder.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.ICONS = { alertTriangle: '<svg/>', kpiPackage: '<svg/>' };
global.escapeHtml = (s) => String(s);
eval(grab('nyDateFromTs'));
eval(grab('isoNextDay'));
eval(grab('isoIsWeekend'));
eval(grab('isoNextWorkDay'));
const SHOP_DAY_ENDS_HOUR = 17;
eval(grab('shopDayFromTs'));
eval(grab('currentShopDay'));
eval(grab('workDaysBetween'));
const FINAL_QC_OVERDUE_DAYS = 2;
eval(grab('isEndOfShopDay'));
eval(grab('finalQcNoticesHtml'));

let fails = 0;
const check = (l, c) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l); };

console.log('--- working days between two dates (weekends must not count) ---');
// 2026-09-25 Fri, 26 Sat, 27 Sun, 28 Mon, 29 Tue
check('Fri -> Mon is 1 working day',  workDaysBetween('2026-09-25', '2026-09-28') === 1);
check('Fri -> Tue is 2 working days', workDaysBetween('2026-09-25', '2026-09-29') === 2);
check('Mon -> Tue is 1 working day',  workDaysBetween('2026-09-28', '2026-09-29') === 1);
check('same day is 0',               workDaysBetween('2026-09-28', '2026-09-28') === 0);
check('backwards is 0, never negative', workDaysBetween('2026-09-29', '2026-09-28') === 0);
check('missing input is 0',          workDaysBetween('', '2026-09-28') === 0);

console.log('\n--- the overdue notice (item 3) ---');
const today = currentShopDay();
const daysBack = (n) => {
  let d = today;
  for (let i = 0; i < n; i++) {
    do { const p = new Date(d + 'T00:00:00Z'); p.setUTCDate(p.getUTCDate() - 1); d = p.toISOString().slice(0, 10); }
    while (isoIsWeekend(d));
  }
  return d + 'T09:00:00-04:00';
};
const row = (sn, iso) => ({ app_sn: sn, replacement_sn: '', work_completed_at: iso });

check('nothing overdue -> no warning',
  !finalQcNoticesHtml([row('A', daysBack(1)), row('B', daysBack(2))]).includes('waiting more than'));
check('three working days old -> warning shown',
  finalQcNoticesHtml([row('C', daysBack(3))]).includes('waiting more than'));
check('warning names the oldest serial',
  finalQcNoticesHtml([row('C', daysBack(3)), row('D', daysBack(5))]).includes('OLD') === false &&
  finalQcNoticesHtml([row('C', daysBack(3)), row('D', daysBack(5))]).includes('D'));
check('warning counts only the overdue ones, not the whole board',
  /2 units waiting more than/.test(finalQcNoticesHtml([row('C', daysBack(3)), row('D', daysBack(5)), row('E', daysBack(1))])));
check('a unit with no date is never called overdue',
  !finalQcNoticesHtml([{ app_sn: 'F', work_completed_at: '' }]).includes('waiting more than'));
check('empty board produces no notices', finalQcNoticesHtml([]) === '');

console.log('\n--- the rack reminder (item 2) ---');
const todayRow = row('G', today + 'T09:00:00-04:00');
const html = finalQcNoticesHtml([todayRow, todayRow]);
if (isEndOfShopDay()) {
  check('inside the end-of-day window, reminder shows the count',
    html.includes('check the rack holds 2'));
} else {
  check('outside the end-of-day window, no reminder', !html.includes('check the rack holds'));
  console.log('        (it is not 3-5pm Eastern right now, so the reminder is correctly hidden)');
}
check('the reminder never fires with nothing in today\'s section',
  !finalQcNoticesHtml([row('H', daysBack(3))]).includes('check the rack holds'));

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
