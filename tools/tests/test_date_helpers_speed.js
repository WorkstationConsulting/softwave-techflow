// Speed fix (2026-11-02): nyDateFromTs / etDateAndSecs / shopDayFromTs now build their date formatter once and remember results. Rules, on every real timestamp in the live data:
//  - the new functions return EXACTLY what the old ones returned (old source taken from git, commit 796d13f)
//  - a repeated call returns the same answer, and a caller changing a returned object cannot change the next answer
//  - bad input behaves as before (empty gives '', garbage still throws the same way)
//  - and they are much faster on repeated use (the screens call them thousands of times per draw)
const fs = require('fs'), cp = require('child_process'), path = require('path');
const env = require('../lib/env');
const root = path.resolve(__dirname, '../..');
const cur = fs.readFileSync(root + '/apps/techflow/src/index.html', 'utf8');
const old = cp.execSync('git show 796d13f:apps/techflow/src/index.html', { cwd: root, maxBuffer: 1 << 28 }).toString('utf8');
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (src, n) => { const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const consts = 'const SHOP_DAY_ENDS_HOUR = ' + /const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(cur)[1] + ';';
const helpers = ['isoNextDay', 'isoNextWorkDay', 'isoIsWeekend'].map(n => grab(cur, n)).join('\n');
function build(src) { return new Function(consts + '\n' + helpers + '\n' + ['nyDateFromTs', 'etDateAndSecs', 'shopDayFromTs'].map(n => grab(src, n)).join('\n') + '\nreturn { nyDateFromTs, etDateAndSecs, shopDayFromTs };')(); }
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  return JSON.parse(await r.text());
}
(async () => {
  const N = build(cur), O = build(old);
  const rows = await q("select checked_in_at, work_completed_at, grabbed_at, qc_at, created_at, updated_at, sent_to_mts_at from service_requests");
  const ts = new Set(); rows.forEach(r => Object.values(r).forEach(v => { if (v) ts.add(String(v).replace(' ', 'T').replace(/\+00$/, '+00:00')); }));
  const list = [...ts];
  // edges around the 5 pm cut-off, midnight, and the daylight-saving changes
  ['2026-03-08T06:59:59Z', '2026-03-08T07:00:00Z', '2026-11-01T05:59:59Z', '2026-11-01T06:00:00Z', '2026-10-28T20:59:59Z', '2026-10-28T21:00:00Z', '2026-10-30T21:00:00Z', '2026-10-31T03:59:59Z'].forEach(x => list.push(x));
  let diffs = [];
  for (const t of list) for (const f of ['nyDateFromTs', 'etDateAndSecs', 'shopDayFromTs']) {
    const a = JSON.stringify(N[f](t)), b = JSON.stringify(O[f](t));
    if (a !== b) diffs.push([f, t, a, b]);
  }
  ok('identical answers to the old code for ' + list.length + ' real timestamps x 3 functions', diffs.length === 0, diffs.slice(0, 2).map(d => d.join(' ')).join(' | '));
  const again = list.slice(0, 500).every(t => JSON.stringify(N.nyDateFromTs(t)) === JSON.stringify(O.nyDateFromTs(t)) && JSON.stringify(N.shopDayFromTs(t)) === JSON.stringify(O.shopDayFromTs(t)));
  ok('a repeated call (served from memory) still matches the old answer', again);
  const o1 = N.etDateAndSecs(list[0]); o1.secs = -1; o1.date = 'x';
  ok('changing a returned object cannot change the next answer', JSON.stringify(N.etDateAndSecs(list[0])) === JSON.stringify(O.etDateAndSecs(list[0])));
  ok('empty input gives an empty answer, as before', N.nyDateFromTs('') === '' && N.nyDateFromTs(null) === '' && N.shopDayFromTs(undefined) === '');
  let nT = 'no throw', oT = 'no throw'; try { N.nyDateFromTs('not a date'); } catch (e) { nT = e.constructor.name; } try { O.nyDateFromTs('not a date'); } catch (e) { oT = e.constructor.name; }
  ok('garbage input fails the same way as before', nT === oT, nT + ' vs ' + oT);
  const sample = list.slice(0, 2000);
  const time = (F) => { const t0 = process.hrtime.bigint(); for (let k = 0; k < 10; k++) for (const t of sample) { F.nyDateFromTs(t); F.shopDayFromTs(t); F.etDateAndSecs(t); } return Number(process.hrtime.bigint() - t0) / 1e6; };
  time(N); const tn = time(N), to = time(O);
  ok('much faster on repeated use: ' + Math.round(to) + ' ms before, ' + Math.round(tn) + ' ms now (' + Math.round(to / Math.max(tn, 0.1)) + 'x)', to / Math.max(tn, 0.1) >= 5);
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
