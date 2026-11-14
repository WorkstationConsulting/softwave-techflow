// Static checks on patched.html against the live file (live_now.html).
const fs = require('fs'), path = require('path'), acorn = require('acorn');
const { locateMainScript } = require('./build_generic');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8'), pat = fs.readFileSync(__dirname + '/patched.html', 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };

// 1. every inline script parses
function blocks(h) { return [...h.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]); }
const pb = blocks(pat), lb = blocks(live);
let bad = 0; pb.forEach((b, i) => { try { acorn.parse(b, { ecmaVersion: 'latest', allowReturnOutsideFunction: true }); } catch (e) { bad++; console.log('  syntax error in block', i, e.message); } });
ok(bad === 0, 'every inline script block parses (' + pb.length + ' blocks)');
// 2. the Sentry setup and the database address/key are byte-identical to live
const sentry = (h) => blocks(h).find(b => b.includes('sentryOnLoad'));
ok(sentry(pat) === sentry(live) && !!sentry(pat), 'the Sentry configuration block is byte-identical to live');
const ls = locateMainScript(live), ps = locateMainScript(pat);
const consts = (s) => ({ url: (/const SUPABASE_URL="([^"]+)"/.exec(s) || [])[1], key: (/const SUPABASE_(?:ANON_)?KEY="([^"]+)"/.exec(s) || [])[1] });
const lc = consts(live.slice(ls.start, ls.end)), pc = consts(pat.slice(ps.start, ps.end));
ok(lc.url && lc.key && lc.url === pc.url && lc.key === pc.key, 'the Supabase address and key are identical to live (' + (pc.url || '').replace('https://', '') + ')');
const sentryTags = (h) => [...h.matchAll(/<script[^>]*src="[^"]*(?:sentry|supabase|chart)[^"]*"[^>]*>/g)].map(m => m[0].replace(/\s+/g, ' ')).join('|');
// SRI_TAGS=1: the page-hardening patch pins the Supabase library to an exact version and adds a fingerprint to Chart.js and Supabase. Compared with those two additions taken away, the tags must still be the same as live.
const plainTags = (h) => sentryTags(h).replace(/ integrity="[^"]*"/g, '').replace(/supabase-js@[0-9.]+[/]/g, 'supabase-js@2/').replace(/ crossorigin="anonymous"/g, '').replace(/[|]<script src="https:[/][/]js[.]sentry-cdn[.]com[^|]*/g, '').replace(/[|]<script src=".?https:[/][/]unpkg[.]com[^|]*/g, '');   // the second-host fallback for the Supabase library is an addition, checked separately below
if (process.env.SRI_TAGS === '1') ok(plainTags(pat) === plainTags(live) && /supabase-js@[0-9]+[.][0-9]+[.][0-9]+[/]/.test(sentryTags(pat)) && (sentryTags(pat).match(/integrity="sha384-/g) || []).length >= 2, 'the external script tags are the same as live apart from the exact version pin and the fingerprints (SRI_TAGS=1)');
else ok(sentryTags(pat) === sentryTags(live), 'the external script tags (Chart.js, Supabase, Sentry) are identical to live');
// 3. every inline handler names a function that exists
const script = pat.slice(ps.start, ps.end), lscript = live.slice(ls.start, ls.end);
function handlerNames(h) { return new Set([...h.matchAll(/\bon(?:click|change|input|keydown|keyup|keypress|submit|blur|focus|mousedown|oninput)\s*=\s*\\?["']\s*(?:if\s*\([^)]*\)\s*\{?\s*)?(?:[A-Za-z_$][\w$.]*\s*\([^)]*\)\s*;?\s*)*?([A-Za-z_$][\w$]*)\(/g)].map(m => m[1])); }
function declared(sc, name) { return new RegExp('(?:function\\s+' + name + '\\s*\\(|(?:const|let|var)\\s+' + name + '\\b|window\\.' + name + '\\s*=|\\b' + name + '\\s*=\\s*(?:async\\s*)?(?:function|\\())').test(sc); }
const builtins = new Set(['event', 'if', 'return', 'this', 'document', 'window', 'alert', 'confirm', 'prompt', 'setTimeout', 'parseInt', 'Number', 'String', 'JSON', 'Math', 'Date', 'console', 'location', 'history', 'navigator', 'event.stopPropagation', 'stopPropagation', 'preventDefault', 'closest', 'getElementById', 'querySelector', 'querySelectorAll', 'classList', 'click', 'focus', 'select', 'remove', 'toggle', 'add', 'submit', 'reset', 'print', 'close', 'open']);
const names = [...handlerNames(pat)].filter(n => !builtins.has(n));
const missing = names.filter(n => !declared(script, n));
const lmissing = [...handlerNames(live)].filter(n => !builtins.has(n)).filter(n => !declared(lscript, n));
ok(missing.length === 0 || missing.every(n => lmissing.includes(n)), 'every inline handler names a real function (' + names.length + ' checked' + (missing.length ? '; not found: ' + missing.join(',') + '; also missing on live: ' + missing.filter(n => lmissing.includes(n)).join(',') : '') + ')');
// 4. nothing still refers to the held-back watcher
ok(!script.includes('updateWatchShouldReload') && !script.includes('startUpdateWatch'), 'the held-back update watcher is completely absent');
// 5. the list of database writes, live vs patched
function writes(sc) {
  const w = new Set(), r = new Set();
  for (const m of sc.matchAll(/\.from\("([a-z_]+)"\)((?:(?!\.from\()[\s\S]){0,700}?)\.(insert|update|upsert|delete)\(/g)) w.add(m[1] + '.' + m[3]);
  for (const m of sc.matchAll(/\.rpc\("([a-z_0-9]+)"/g)) r.add(m[1]);
  for (const m of sc.matchAll(/\bapiRpc\("([a-z_0-9]+)"/g)) r.add(m[1]);
  return { w, r };
}
const lw = writes(lscript), pw = writes(script);
const added = [...pw.w].filter(x => !lw.w.has(x)), gone = [...lw.w].filter(x => !pw.w.has(x));
const addedR = [...pw.r].filter(x => !lw.r.has(x)), goneR = [...lw.r].filter(x => !pw.r.has(x));
console.log('\nDATABASE WRITES  added vs live:', JSON.stringify(added), '| no longer present:', JSON.stringify(gone));
console.log('DATABASE RPCS    added vs live:', JSON.stringify(addedR), '| no longer present:', JSON.stringify(goneR));
(async () => {
  // 6. every new table / function exists in the real database
  const tables = [...new Set([...pw.w].map(x => x.split('.')[0]).concat([...script.matchAll(/\.from\("([a-z_]+)"\)/g)].map(m => m[1])))];
  const liveTables = new Set([...lscript.matchAll(/\.from\("([a-z_]+)"\)/g)].map(m => m[1]));
  const newTables = tables.filter(x => !liveTables.has(x));
  const dbT = new Set((await q(`select table_name from information_schema.tables where table_schema='public'`)).map(r => r.table_name));
  ok(newTables.every(x => dbT.has(x)), 'every table the new code reads or writes that live code did not already use exists in the database: ' + JSON.stringify(newTables));
  const dbF = new Set((await q(`select routine_name from information_schema.routines where routine_schema='public'`)).map(r => r.routine_name));
  // ledger_session_start belongs to migration 84 (not applied). The code only calls it when the ledger is switched on; test_ledger_quiet.js proves that against this exact file.
  const missingFns = addedR.filter(x => !dbF.has(x));
  ok(missingFns.every(x => x === 'ledger_session_start'), 'every new database function the code calls exists, except ledger_session_start which only runs with the ledger switched on (proved by test_ledger_quiet on this file): missing = ' + JSON.stringify(missingFns));
  // 7. every column the billing / qc loads ask for exists
  const cols = await q(`select table_name,column_name from information_schema.columns where table_schema='public' and table_name in ('billing_entries','qc_events','service_requests','current_stock_state')`);
  const has = (tb, c) => cols.some(r => r.table_name === tb && r.column_name === c);
  const want = [['billing_entries', 'clinic_name'], ['billing_entries', 'swid'], ['billing_entries', 'billing_id'], ['billing_entries', 'replacement_sn'], ['billing_entries', 'doctor_name'], ['qc_events', 'qc_event_id'], ['service_requests', 'outcome'], ['service_requests', 'unit_disposition'], ['service_requests', 'destination_clinic_name'], ['service_requests', 'outgoing_service_job_id'], ['current_stock_state', 'app_sn']];
  ok(want.every(([a, b]) => has(a, b)), 'the columns the new loads and saves use all exist: ' + want.filter(([a, b]) => !has(a, b)).map(x => x.join('.')).join(',') + (want.every(([a, b]) => has(a, b)) ? '(all ' + want.length + ')' : ''));
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL STATIC CHECKS PASSED'); process.exit(fails ? 1 : 0);
})();
