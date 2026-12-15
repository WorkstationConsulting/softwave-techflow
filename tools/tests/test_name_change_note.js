// Rule: a clinic name changed after a record was made shows, small, under the name in Client History: the earlier name, who changed it, and when. A record never changed shows nothing, and hostile text cannot inject markup. Real audit rows, read-only.
const path = require('path'), env = require('../lib/env');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const audit = await q(`select created_at,actor,detail,request_id from audit_log where action='Unit details edited' and detail ilike '%Clinic: "%' order by created_at`), users = await q('select user_id,name from users');
  const jobs = await q('select * from service_requests');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/supabase\.co/, r => r.abort()); await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ audit, users, jobs }) => {
    APP.data.users = users;
    const chain = { select() { return chain; }, eq() { return chain; }, ilike() { return chain; }, order() { return chain; }, range() { return Promise.resolve({ data: audit, error: null }); } };
    const old = sb.from; sb.from = (t) => t === 'audit_log' ? chain : old.call(sb, t);
    const loaded = await loadNameChanges();
    const expected = {}; audit.forEach(a => { const m = /Clinic: "([^"]*)" \u2192 "([^"]*)"/.exec(a.detail || ''); if (m && m[1] !== m[2] && !/\[staging\]/.test(a.detail) && a.request_id) expected[a.request_id] = m[1]; });
    let wrong = [], shown = 0, none = 0;
    for (const j of jobs) { const h = nameChangeNoteHtml(j.request_id); if (expected[j.request_id]) { shown++; if (!h.includes('Name changed from') || !h.includes(String(expected[j.request_id]).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))) wrong.push(j.request_id); } else { if (h) wrong.push(j.request_id + ' (should be empty)'); else none++; } }
    APP.data.nameChanges = { X1: [{ from: '<img src=x onerror=alert(1)>', to: 'B', actor: 'nobody', at: '2026-12-14T15:00:00Z' }] };
    const hostile = nameChangeNoteHtml('X1');
    return { loaded, shown, none, wrong, hostile, again: await loadNameChanges() };
  }, { audit, users, jobs });
  await br.close();
  ok(r.loaded === true, 'the changes load from the audit log');
  ok(r.shown > 0 && r.wrong.length === 0, 'every record with a name change shows it with the earlier name (' + r.shown + '), the rest show nothing (' + r.none + ')' + (r.wrong.length ? ' WRONG: ' + r.wrong.slice(0, 5).join(', ') : ''));
  ok(!/<img/.test(r.hostile) && /&lt;img/.test(r.hostile), 'hostile text in a clinic name cannot inject markup');
  ok(r.again === false, 'a second load inside five minutes does not ask again');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join('|'));
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PASS'); process.exitCode = fails ? 1 : 0;
})().catch(e => { console.log('ERR', e.message); process.exitCode = 1; });
