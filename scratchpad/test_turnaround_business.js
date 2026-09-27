// businessDaysBetweenTs: hand-checkable cases, then the app's real helper
// against an independent hour-by-hour calculation on every real completed job.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
eval(grab('isoNextDay'));
eval(grab('isoIsWeekend'));
eval(grab('etDateAndSecs'));
eval(grab('businessDaysBetweenTs'));

let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); };
const near = (a, b, t = 0.0005) => Math.abs(a - b) <= t;
// 2026-09-25 Fri, 26 Sat, 27 Sun, 28 Mon (EDT, -04:00)
const T = (d, h, m = 0) => `2026-09-${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-04:00`;

console.log('--- hand-checkable ---');
check('Tue 9am -> Wed 9am is exactly 1 day', near(businessDaysBetweenTs(T(22, 9), T(23, 9)), 1));
check('Fri 3pm -> Mon 3pm is 1 day (weekend removed), not 3', near(businessDaysBetweenTs(T(25, 15), T(28, 15)), 1));
check('Fri 5pm -> Mon 9am is 16h = 0.667 day', near(businessDaysBetweenTs(T(25, 17), T(28, 9)), 16 / 24));
check('Fri 3pm -> Sat 9am keeps Friday hours only (9h)', near(businessDaysBetweenTs(T(25, 15), T(26, 9)), 9 / 24));
check('Sat 10am -> Sat 4pm is entirely weekend = 0', near(businessDaysBetweenTs(T(26, 10), T(26, 16)), 0));
// Only Monday 00:00-10:00 is a weekday here, so 10 hours -- not zero.
check('Sat 10am -> Mon 10am is 10h (only Monday morning counts)', near(businessDaysBetweenTs(T(26, 10), T(28, 10)), 10 / 24));
check('Sat 10am -> Mon 00:00 is 0 (entirely weekend)', near(businessDaysBetweenTs(T(26, 10), T(28, 0)), 0));
check('Mon 9am -> Mon 5pm is 8h, unchanged', near(businessDaysBetweenTs(T(28, 9), T(28, 17)), 8 / 24));
check('Fri 9am -> next Fri 9am is 5 days, not 7', near(businessDaysBetweenTs(T(18, 9), T(25, 9)), 5));
check('backwards interval falls back to plain calendar time', near(businessDaysBetweenTs(T(28, 9), T(25, 9)), -3));
check('bad timestamp gives NaN, never a wrong number', Number.isNaN(businessDaysBetweenTs('nonsense', T(28, 9))));

console.log('\n--- against every real completed job (independent hour-by-hour check) ---');
const fsx = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = /TOKEN = '([^']+)'/.exec(fsx)[1], REF = /REF = '([^']+)'/.exec(fsx)[1];
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
const isWkndHour = (t) => { const w = fmt.formatToParts(new Date(t)).find(p => p.type === 'weekday').value; return w === 'Sat' || w === 'Sun'; };
// Independent reference: walk in 15-minute steps and count non-weekend time.
const reference = (a, b) => { let ms = 0; for (let t = a; t < b; t += 900000) { const e = Math.min(t + 900000, b); if (!isWkndHour(t + (e - t) / 2)) ms += e - t; } return ms / 86400000; };
(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `SELECT checked_in_at, work_completed_at FROM service_requests
      WHERE work_completed_at IS NOT NULL AND checked_in_at IS NOT NULL AND voided IS NOT TRUE
        AND work_completed_at > checked_in_at AND work_completed_at >= now() - interval '45 days';` }),
  });
  const rows = await r.json();
  if (!Array.isArray(rows)) throw new Error(JSON.stringify(rows).slice(0, 300));
  let worst = 0, worstRow = null, sumApp = 0, sumRef = 0, sumCal = 0;
  for (const x of rows) {
    const a = new Date(x.checked_in_at).getTime(), b = new Date(x.work_completed_at).getTime();
    const app = businessDaysBetweenTs(x.checked_in_at, x.work_completed_at), ref = reference(a, b);
    sumApp += app; sumRef += ref; sumCal += (b - a) / 86400000;
    const d = Math.abs(app - ref);
    if (d > worst) { worst = d; worstRow = x; }
  }
  const n = rows.length;
  console.log('   jobs compared:', n);
  console.log('   avg calendar :', (sumCal / n).toFixed(3), 'days');
  console.log('   avg (app)    :', (sumApp / n).toFixed(3), 'days');
  console.log('   avg (indep.) :', (sumRef / n).toFixed(3), 'days');
  // Whole weekend days are counted as 24h by the app, so a clock-change
  // weekend can differ from the independent walk by up to an hour.
  check('every job agrees with the independent calculation to within 1 hour', worst <= 1 / 24 + 1e-6, 'worst gap ' + (worst * 24).toFixed(3) + ' h');
  check('the two averages agree to 0.01 day', near(sumApp / n, sumRef / n, 0.01));
  check('working-time average is lower than calendar, as it must be', sumApp < sumCal);
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
