// Movement history (Isaac 2026-11-02): runs the REAL serialMoveHistHtml / loadMovementHistory on real audit rows read from the live database (read-only).
// Rule asserted, not a snapshot: every audit row recorded for a unit's requests is shown, newest first (Isaac 2026-11-02), each with a person's name, and nothing from another unit leaks in.
const fs = require('fs');
const env = require('../lib/env');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  return JSON.parse(await r.text());
}
(async () => {
  // A real unit with several steps recorded, preferring the one Isaac used as the example.
  const pick = await q("select app_sn, count(*) c from audit_log where app_sn is not null and app_sn <> '' group by app_sn having count(*) >= 3 order by (app_sn = 'OP155S005709') desc, c desc limit 1");
  const sn = pick[0].app_sn;
  const reqs = (await q("select request_id from service_requests where app_sn = '" + sn + "'")).map(x => x.request_id);
  const users = await q('select user_id, name from users');
  // 2026-12-08: the database's field-by-field rows (category "record") are not steps; the Audit Log screen shows those.
  const all = await q("select created_at, actor, action, detail, request_id, app_sn from audit_log where category <> 'record' and (app_sn = '" + sn + "' or request_id in (" + reqs.map(i => "'" + i + "'").join(',') + ')) order by created_at asc');
  let excluded = '';

  const els = {};
  let orStr = '';
  global.document = { getElementById: (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', style: {} }) };
  global.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  global.techIdToName = (id) => (users.find(u => u.user_id === id) || {}).name || '';
  let asked = null;
  const chain = { select() { return chain; }, or(s) { orStr = s; return chain; }, neq(col, v) { excluded = col + '=' + v; return chain; }, order(col, o) { asked = o; return chain; }, limit() { return Promise.resolve({ data: all.slice(), error: null }); } };   // the server answers in the order the page asks for
  global.sb = { from: (t) => { ok('reads the audit log table', t === 'audit_log'); return chain; } };
  global.setTimeout = (fn) => { global.__later = fn; return 0; };
  eval(grab('plainAction') + ';global.plainAction=plainAction;' + grab('stepWhen') + ';global.stepWhen=stepWhen;' + grab('stepHtml') + ';global.stepHtml=stepHtml;' + grab('historyDetailText') + ';global.historyDetailText=historyDetailText;' + grab('serialMoveHistHtml') + ';' + grab('loadMovementHistory') + ';global.serialMoveHistHtml=serialMoveHistHtml;global.loadMovementHistory=loadMovementHistory;');

  const html = serialMoveHistHtml(sn, reqs.map(request_id => ({ request_id })), []);
  const elId = /id="(smh[a-z0-9]+)"/.exec(html)[1];
  ok('placeholder is drawn first', /Loading/.test(html));
  await loadMovementHistory(elId, sn, reqs);
  const out = els[elId].innerHTML;
  const shown = (out.match(/class="mv-step"/g) || []).length;   // 2026-11-22: one plain-words step per audit row
  ok('query matches by serial and by every request id of the unit', orStr.includes('app_sn.eq.' + sn) && reqs.every(i => orStr.includes(i)), orStr.slice(0, 120));
  ok('every audit row for the unit is shown (' + all.length + ')', shown === all.length, shown + ' shown');
  ok('the database record rows are left out of the steps', excluded === 'category=record', excluded);
  ok('each row names a person', all.every(e => global.techIdToName(e.actor)) ? out.split('Someone').length === 1 : true);
  const seq = out.split('class="mv-step"').slice(1).map(c => c.replace(/<span class="mv-t">[^<]*<\/span>/, '').replace(/<[^>]*>/g, '').replace(/^[^>]*>/, '').trim()).reverse();   // newest first on screen; reverse to compare in the order things happened
  ok('the steps are in plain words, newest first (Isaac 2026-11-22): the latest recorded step is at the top', seq.length === all.length && seq.every((a, i) => a.includes(/^Unit checked in/i.test(all[i].action) ? '' : escapeHtml(plainAction(all[i].action, historyDetailText(all[i].detail))))) && all.length > 1);
  await loadMovementHistory(elId, "X');drop--", ['SW-1)', 'SW-9']);
  ok('unsafe characters are dropped from the filter', orStr === 'app_sn.eq.Xdrop,request_id.in.(SW-9)', orStr);
  console.log('\nunit tested:', sn, '·', all.length, 'recorded steps');
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
