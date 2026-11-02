// Client History "Part" filter (Isaac 2026-11-02): runs the REAL historyRowHasPart / fillHistPartFilter on real rows.
// Rule: for every admin-listed part, the rows the filter keeps are exactly the rows whose parts list contains that part, recomputed independently in SQL.
const fs = require('fs');
const env = require('../lib/env');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab1 = (n) => { const m = new RegExp('function ' + n + '\\([^\\n]*').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const grab = (n) => { const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  return JSON.parse(await r.text());
}
(async () => {
  global.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const parts = (await q('select name from repair_parts where active order by name')).map(p => p.name);
  const rows = await q("select request_id, parts_replaced from service_requests where voided = false and parts_replaced is not null and parts_replaced <> ''");
  const sel = { innerHTML: '' };
  global.document = { getElementById: (id) => (id === 'histPartFilter' ? sel : null) };
  global.APP = { ui: { historyPart: parts[1] }, data: { repairParts: parts.slice().reverse() } };
  eval([grab1('historyRowHasPart'), grab('fillHistPartFilter')].join('\n') + ';global.historyRowHasPart=historyRowHasPart;global.fillHistPartFilter=fillHistPartFilter;');

  let checked = 0, withRows = 0, mismatches = [];
  for (const p of parts) {
    const want = new Set(rows.filter(r => r.parts_replaced.toLowerCase().includes(p.toLowerCase())).map(r => r.request_id));
    const got = new Set(rows.filter(r => historyRowHasPart({ parts_replaced: escapeHtml(r.parts_replaced) }, p)).map(r => r.request_id));
    checked++; if (want.size) withRows++;
    if (want.size !== got.size || [...want].some(i => !got.has(i))) mismatches.push(p);
  }
  ok('every listed part (' + checked + ', ' + withRows + ' used on real rows) keeps exactly the rows that contain it', mismatches.length === 0, mismatches.join(', '));
  ok('no part chosen keeps every row', rows.every(r => historyRowHasPart({ parts_replaced: r.parts_replaced }, '')));
  ok('a part nobody ever had keeps none', rows.every(r => !historyRowHasPart({ parts_replaced: escapeHtml(r.parts_replaced) }, 'zz no such part zz')));
  fillHistPartFilter();
  const opts = [...sel.innerHTML.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
  ok('the dropdown starts with "Any part" then every part, sorted', opts[0] === '' && opts.length === parts.length + 1 && opts.slice(1).every((v, i, a) => i === 0 || a[i - 1].localeCompare(v) <= 0));
  ok('the part already chosen stays selected after a redraw', new RegExp('value="' + escapeHtml(parts[1]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '" selected').test(sel.innerHTML));
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
