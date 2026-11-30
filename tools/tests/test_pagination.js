// The 1000-row cap. PostgREST caps every response at 1000 rows server-side and
// returns no error, so .limit(3000) silently loses everything past it.
// Proves the REAL fetchAllRows helper, lifted out of index.html, pages correctly.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

// the REAL helper out of the shipped source
const helperSrc = /const PGRST_PAGE[\s\S]*?\n\}/.exec(src)[0];
const fetchAllRows = new Function(helperSrc + '; return fetchAllRows;')();

(async () => {
  const gt = await (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'SELECT count(*) AS n FROM applicators;' }),
  })).json();
  const total = Number(gt[0].n);
  console.log('applicators in the database:', total);
  console.log('(the live endpoint needs a signed-in user, so the cap itself is');
  console.log(' reproduced below with a source that enforces it the same way)\n');

  // --- a source that caps at 1000, exactly like PostgREST ---
  const rows = Array.from({ length: total }, (_, i) => ({ app_sn: 'SN' + i }));
  let calls = 0;
  const capped = () => ({
    range: async (from, to) => {
      calls++;
      const size = Math.min(to - from + 1, 1000);   // the server-side cap
      return { data: rows.slice(from, from + size), error: null };
    },
  });

  const paged = await fetchAllRows(capped);
  ok('pages through a capped source and gets every row', paged.data.length === total, paged.data.length + ' of ' + total);
  ok('uses the expected number of requests', calls === Math.floor(total / 1000) + 1, calls + ' requests for ' + total + ' rows');
  ok('rows come back in order, none dropped', paged.data.every((r, i) => r.app_sn === 'SN' + i));
  ok('no duplicates across page boundaries', new Set(paged.data.map(r => r.app_sn)).size === total);
  ok('nothing reported as truncated', !paged.truncatedAt);

  console.log('\n[what the old code would have seen]');
  const oldWay = (await capped().range(0, 2999)).data;   // .limit(3000)
  ok('a single .limit(3000) really does stop at 1000', oldWay.length === 1000, oldWay.length + ' rows');
  console.log('        serials invisible to Client History before this fix:', total - oldWay.length);

  console.log('\n[edge cases]');
  const err = await fetchAllRows(() => ({ range: async () => ({ data: null, error: { message: 'boom' } }) }));
  ok('an error on any page is returned, not swallowed', err.error && err.error.message === 'boom');
  const one = await fetchAllRows(() => ({ range: async () => ({ data: [{ a: 1 }], error: null }) }));
  ok('a single short page stops immediately', one.data.length === 1 && !one.truncatedAt);
  const empty = await fetchAllRows(() => ({ range: async () => ({ data: [], error: null }) }));
  ok('an empty table returns an empty list, not an error', empty.data.length === 0 && !empty.error);

  // exactly 1000 rows: must ask for a second page to learn there is no more
  let c2 = 0;
  const exactly1000 = Array.from({ length: 1000 }, (_, i) => ({ i }));
  const src1000 = () => ({ range: async (from, to) => { c2++; return { data: exactly1000.slice(from, from + Math.min(to - from + 1, 1000)), error: null }; } });
  const r1000 = await fetchAllRows(src1000);
  ok('a table of exactly 1000 is not truncated', r1000.data.length === 1000, c2 + ' requests');
  ok('and asks for at most one page more than it needs (pages are asked for ahead, two at a time)', c2 >= 2 && c2 <= 3, c2 + ' requests');

  console.log('\n[every capped query in the app now pages]');
  for (const [what, needle] of [
    ['Client History catalog', "fetchAllRows(() => sb.from('applicators').select('*'))"],
    ['duplicate-serial index', "fetchAllRows(() => sb.from('applicators').select('app_sn'))"],
    ['service export', "fetchAllRows(() => sb.from('service_requests')"],
  ]) ok(what + ' pages', src.includes(needle));
  ok('audit exports page (both of them)', src.split("fetchAllRows(() => sb.from('audit_log')").length - 1 === 2);
  // Comment lines are excluded -- the helper's own doc comment names the very
  // pattern it exists to remove, and matching that would fail forever.
  const codeLines = src.split('\n').filter(l => !l.trim().startsWith('//'));
  ok('no capped .limit() over 1000 left in actual code',
    !codeLines.some(l => /\.limit\((3000|5000|20000)\)/.test(l)));

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
