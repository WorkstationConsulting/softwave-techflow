// Client History "Checked in from / to" date filter (Isaac 2026-12-10). Runs the REAL historyDateRange / historyDateOk on real rows.
// Rules: the rows kept for any range are exactly the rows whose check-in day (US Eastern) is inside it, recomputed independently in SQL;
// one date alone means that single day; a reversed range is read the right way round; no dates keeps everything; the filter runs before the 3,000-row cap.
const fs = require('fs');
const env = require('../lib/env');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab1 = (n) => { const m = new RegExp('function ' + n + '\\([^\\n]*').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  return JSON.parse(await r.text());
}
(async () => {
  global.APP = { ui: {} };
  eval([grab1('historyDateRange'), grab1('historyDateOk')].join('\n') + ';global.historyDateRange=historyDateRange;global.historyDateOk=historyDateOk;');
  const rows = await q("select request_id, (checked_in_at at time zone 'America/New_York')::date::text as date from service_requests where voided = false and checked_in_at is not null");
  ok('real rows loaded', rows.length > 1000, rows.length + ' rows');
  const days = [...new Set(rows.map(r => r.date))].sort();
  const cases = [[days[10], days[10]], [days[20], days[40]], [days[days.length - 1], days[days.length - 1]], ['2026-12-01', '2026-12-10'], ['2026-11-01', '2026-11-30']];
  for (const [f, t] of cases) {
    APP.ui.historyFrom = f; APP.ui.historyTo = t;
    const want = rows.filter(r => r.date >= f && r.date <= t).map(r => r.request_id), got = rows.filter(historyDateOk).map(r => r.request_id);
    ok('range ' + f + ' to ' + t + ' keeps exactly the arrivals checked in on those days', want.length === got.length && want.every((x, i) => x === got[i]), got.length + ' rows');
  }
  APP.ui.historyFrom = days[15]; APP.ui.historyTo = '';
  ok('one date alone means that single day', rows.filter(historyDateOk).every(r => r.date === days[15]) && rows.some(historyDateOk));
  APP.ui.historyFrom = ''; APP.ui.historyTo = days[15];
  ok('"to" alone also means that single day', rows.filter(historyDateOk).every(r => r.date === days[15]) && rows.some(historyDateOk));
  APP.ui.historyFrom = days[40]; APP.ui.historyTo = days[20];
  const r2 = historyDateRange(); ok('a range typed backwards is read the right way round', r2.from === days[20] && r2.to === days[40]);
  APP.ui.historyFrom = ''; APP.ui.historyTo = '';
  ok('no dates keeps every row', rows.every(historyDateOk) && historyDateRange() === null);
  ok('a row with no check-in day is never kept inside a range', (APP.ui.historyFrom = '2026-01-01', APP.ui.historyTo = '2026-12-31', !historyDateOk({ date: '' }) && !historyDateOk({})));
  ok('the page has both date boxes and the clear button', /id="histFrom"/.test(src) && /id="histTo"/.test(src) && /id="histDatesClear"/.test(src));
  ok('the search applies the dates BEFORE the 3,000-row cap, for browsing and for a typed search', /historyIsLive\(r\) && historyDateOk\(r\)\)\s*\.sort/.test(src) && /historyIsLive\(r\) && historyDateOk\(r\) && \(\(r\.clinic/.test(src));
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASS');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
