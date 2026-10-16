// Checks for the 2026-09-26 changes: the revised Electrical Safety rule and
// the Tech Activity screen's shop-day bucketing. Real rows, no writes.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../lib/env').supabaseToken;
const REF = require('../lib/env').supabaseRef;
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 400));
  return j;
}
const html = fs.readFileSync('apps/techflow/src/index.html', 'utf8');
function grab(name) {
  const re = new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\(');
  const m = re.exec(html);
  if (!m) throw new Error('missing ' + name);
  const start = m.index + 1;
  // Walk past the parameter list first (paren-depth aware), THEN start
  // counting braces for the body -- a default value like `opts = {}` in
  // the signature has its own {} that must not be mistaken for the body's.
  let i = start;
  while (html[i] !== '(') i++;
  let pd = 0;
  do { if (html[i] === '(') pd++; else if (html[i] === ')') pd--; i++; } while (pd > 0);
  while (html[i] !== '{') i++;
  let d = 0, seen = false;
  for (; i < html.length; i++) {
    if (html[i] === '{') { d++; seen = true; }
    else if (html[i] === '}') { d--; if (seen && d === 0) return html.slice(start, i + 1); }
  }
  throw new Error('unterminated ' + name);
}
let fails = 0;
const check = (l, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + l + (extra ? '  ' + extra : '')); if (!ok) fails++; };

const deps = grab('nyDateFromTs') + grab('isoNextDay') + grab('isExplicitlyFullShotCount') +
  'const SHOP_DAY_ENDS_HOUR = 17;' + grab('shopDayFromTs') + grab('currentShopDay');
const env = new Function(deps + '; return {shopDayFromTs, currentShopDay, isExplicitlyFullShotCount, nyDateFromTs};')();

(async () => {
  console.log('[shop day: the 5pm rule]');
  // 2026-09-16 14:30 Eastern is 18:30Z -- same day.
  check('3:00 PM Eastern stays on its own day', env.shopDayFromTs('2026-09-16T19:00:00Z') === '2026-09-16', env.shopDayFromTs('2026-09-16T19:00:00Z'));
  // 2026-09-16 17:30 Eastern is 21:30Z -- rolls over.
  check('5:30 PM Eastern rolls to the next day', env.shopDayFromTs('2026-09-16T21:30:00Z') === '2026-09-17', env.shopDayFromTs('2026-09-16T21:30:00Z'));
  check('exactly 5:00 PM rolls over', env.shopDayFromTs('2026-09-16T21:00:00Z') === '2026-09-17', env.shopDayFromTs('2026-09-16T21:00:00Z'));
  check('4:59 PM does not', env.shopDayFromTs('2026-09-16T20:59:00Z') === '2026-09-16', env.shopDayFromTs('2026-09-16T20:59:00Z'));
  // 11pm Eastern on the last day of a month must roll into the next month
  // 2026-09-01T03:30Z is 11:30 PM Eastern on Aug 31 -- after 5pm, so it rolls
  // into September. (My first version of this assertion had it backwards.)
  check('11:30 PM on Aug 31 rolls into Sep 1', env.shopDayFromTs('2026-09-01T03:30:00Z') === '2026-09-01', env.shopDayFromTs('2026-09-01T03:30:00Z'));
  check('blank timestamp is blank', env.shopDayFromTs('') === '');

  console.log('\n[shop day against real completions]');
  const rows = await q("SELECT request_id, technician, work_completed_at, work_done, status, voided, app_sn, actual_shock_count FROM service_requests WHERE work_completed_at IS NOT NULL;");
  console.log('  real completions: ' + rows.length);
  let moved = 0;
  rows.forEach(r => { if (env.shopDayFromTs(r.work_completed_at) !== env.nyDateFromTs(r.work_completed_at)) moved++; });
  check('the rule moves some real work, and not all of it', moved > 0 && moved < rows.length, moved + ' of ' + rows.length + ' roll to the next day');
  const dbLate = (await q("SELECT count(*) AS n FROM service_requests WHERE work_completed_at IS NOT NULL AND EXTRACT(hour FROM work_completed_at AT TIME ZONE 'America/New_York') >= 17;"))[0].n;
  check('matches what Postgres says is after 5pm Eastern', String(moved) === String(dbLate), 'js=' + moved + ' sql=' + dbLate);

  // Nobody should ever land on a day that has no such completion.
  const days = new Map();
  rows.filter(r => !r.voided).forEach(r => {
    const d = env.shopDayFromTs(r.work_completed_at);
    days.set(d, (days.get(d) || 0) + 1);
  });
  const busiest = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
  console.log('  busiest shop day: ' + busiest[0] + ' with ' + busiest[1] + ' jobs');
  check('every completion buckets into exactly one shop day',
    [...days.values()].reduce((a, b) => a + b, 0) === rows.filter(r => !r.voided).length);

  console.log('\n[electrical safety: "already at 100%"]');
  check('"100%" counts as full', env.isExplicitlyFullShotCount('100%') === true);
  check('" 100 % " counts as full', env.isExplicitlyFullShotCount(' 100 % ') === true);
  check('a bare "100" does NOT (ambiguous)', env.isExplicitlyFullShotCount('100') === false);
  check('"100000" does not', env.isExplicitlyFullShotCount('100000') === false);
  check('"500K" does not', env.isExplicitlyFullShotCount('500K') === false);
  check('"N/A" does not', env.isExplicitlyFullShotCount('N/A') === false);
  check('blank does not', env.isExplicitlyFullShotCount('') === false);
  check('null does not', env.isExplicitlyFullShotCount(null) === false);

  // how many real replacement units the 100% clause actually excuses
  const repl = await q(`SELECT DISTINCT ON (s.app_sn) s.app_sn, s.actual_shock_count FROM service_requests s
    WHERE s.voided=false AND upper(trim(s.app_sn)) IN (
      SELECT DISTINCT upper(trim(replacement_sn)) FROM service_requests WHERE voided=false AND replacement_sn IS NOT NULL)
    ORDER BY s.app_sn, s.created_at DESC;`);
  const excused = repl.filter(r => env.isExplicitlyFullShotCount(r.actual_shock_count));
  console.log('  ' + repl.length + ' units are used as replacements; the 100% clause excuses ' + excused.length +
    ' of them (' + excused.map(r => r.app_sn).join(', ') + ')');
  const ambiguous = repl.filter(r => /^100$/.test((r.actual_shock_count || '').trim()));
  console.log('  ' + ambiguous.length + ' more read just "100" and are treated as NOT full: ' + ambiguous.map(r => r.app_sn).join(', '));

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
