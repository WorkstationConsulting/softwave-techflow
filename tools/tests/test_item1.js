// Item 1: the Final QC board must split into one section per shop day,
// newest first, with today tinted and undated rows last.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (name) => {
  const m = new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + name);
  return m[0];
};
eval(grab('nyDateFromTs'));
eval(grab('isoNextDay'));
eval(grab('isoIsWeekend'));
eval(grab('isoNextWorkDay'));
const SHOP_DAY_ENDS_HOUR = 17;
eval(grab('shopDayFromTs'));
eval(grab('currentShopDay'));
eval(grab('prettyShopDay'));
eval(grab('finalQcGroupedHtml'));

const today = currentShopDay();
// Build rows landing on today, two earlier days, and one with no date.
const at = (day, hour) => day + 'T' + String(hour).padStart(2, '0') + ':00:00-04:00';
const rows = [
  { request_id: 'A1', work_completed_at: at(today, 9) },
  { request_id: 'A2', work_completed_at: at(today, 10) },
  { request_id: 'B1', work_completed_at: at('2026-09-16', 9) },
  { request_id: 'C1', work_completed_at: at('2026-09-03', 9) },
  { request_id: 'C2', work_completed_at: at('2026-09-03', 11) },
  { request_id: 'Z1', work_completed_at: '' },
];
const html = finalQcGroupedHtml(rows, r => `<row id="${r.request_id}"></row>`);

let fails = 0;
const check = (label, cond) => { if (!cond) fails++; console.log((cond ? 'PASS  ' : 'FAIL  ') + label); };

check('every row still rendered, none dropped', rows.every(r => html.includes(`id="${r.request_id}"`)));
check('one section per distinct day (3 dated + 1 undated)', (html.match(/<div class="fqc-day(?: fqc-day-today)?">/g) || []).length === 4);
check('today is marked with its own class', html.includes('fqc-day-today'));
check('today is labelled "Today"', /Today · /.test(html));
check('undated rows get their own section', html.includes('No date recorded'));

const order = [...html.matchAll(/id="([A-Z]\d)"/g)].map(m => m[1]);
check('newest day first, undated last  -> ' + order.join(','),
  JSON.stringify(order) === JSON.stringify(['A1', 'A2', 'B1', 'C1', 'C2', 'Z1']));

const counts = [...html.matchAll(/class="fqc-day-n">(\d+)</g)].map(m => Number(m[1]));
check('per-section counts are right  -> ' + counts.join(','),
  JSON.stringify(counts) === JSON.stringify([2, 1, 2, 1]));

// The end-of-day question Isaac actually asks: how many are left in today's box.
const sections = html.split(/(?=<div class="fqc-day(?: fqc-day-today)?">)/).filter(Boolean);
const todaySection = sections.find(s => s.startsWith('<div class="fqc-day fqc-day-today">'));
check("today section contains only today's rows",
  !!todaySection && todaySection.includes('id="A1"') && todaySection.includes('id="A2"') && !todaySection.includes('id="B1"'));

check('empty input produces nothing', finalQcGroupedHtml([], () => 'x') === '');

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);
