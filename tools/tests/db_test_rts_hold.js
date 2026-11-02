// Real-database test of migration 89 (RTS billing hold). Runs ONLY against the separate staging project (STAGING_SUPABASE_REF), never the live one.
// Everything happens inside one transaction that is rolled back at the end, so nothing is left behind.
// Usage: SUPABASE_ACCESS_TOKEN=<token that can reach the staging project> node tools/tests/db_test_rts_hold.js
const fs = require('fs'), path = require('path');
const env = require('../lib/env');
const REF = process.env.STAGING_SUPABASE_REF || (() => { try { const m = /^STAGING_SUPABASE_REF=(.*)$/m.exec(fs.readFileSync(path.resolve(__dirname, '../.env.local'), 'utf8')); return m ? m[1].trim() : ''; } catch (e) { return ''; } })();
const LIVE = env.supabaseRef;
if (!REF || REF === LIVE) { console.log('STOP: needs STAGING_SUPABASE_REF in tools/.env.local and it must not be the live project.'); process.exit(1); }
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return t; }
}
const dir = path.resolve(__dirname, '../../apps/techflow/supabase/migrations');
const up = fs.readFileSync(path.join(dir, '20261102000089_rts_billing_hold.sql'), 'utf8');
const down = fs.readFileSync(path.join(dir, '20261102000089_rts_billing_hold_ROLLBACK.sql'), 'utf8');
(async () => {
  const stmts = `
DO $t$
DECLARE u uuid; n int; r text := ''; bt text;
BEGIN
  SELECT user_id INTO u FROM users LIMIT 1;
  INSERT INTO customers(swid, clinic_name) VALUES (0, 'TRT Stock') ON CONFLICT DO NOTHING;
  INSERT INTO applicators(app_sn, app_type, status) VALUES ('OP155S900001','500 S APP','trt_stock'),('OP155S900002','500 S APP','trt_stock'),('OP155S900003','500 S APP','trt_stock') ON CONFLICT DO NOTHING;
  INSERT INTO service_requests(app_sn, series, swid, clinic_name, app_type, status, checked_in_by, work_done) VALUES ('OP155S900001', 'S_series', 0, 'TRT Stock', '500 S APP', 'stocked', u, 'RETURN TO STOCK');
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900001'; r := r || 'a_no_hold_billed=' || n || ';';
  INSERT INTO service_requests(app_sn, series, swid, clinic_name, app_type, status, checked_in_by, work_done, billing_hold) VALUES ('OP155S900002', 'S_series', 0, 'TRT Stock', '500 S APP', 'stocked', u, 'RETURN TO STOCK', true);
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900002'; r := r || 'b_held_billed=' || n || ';';
  UPDATE service_requests SET provider_form_link = 'https://example.com/sheet' WHERE app_sn = 'OP155S900002';
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900002'; r := r || 'b2_link_only_billed=' || n || ';';
  UPDATE service_requests SET billing_hold = false WHERE app_sn = 'OP155S900002';
  UPDATE service_requests SET billing_hold = false WHERE app_sn = 'OP155S900002';
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900002'; r := r || 'c_released_billed=' || n || ';';
  SELECT billing_type || '/' || billing_status INTO bt FROM billing_entries WHERE app_sn = 'OP155S900002'; r := r || 'c_type=' || coalesce(bt,'none') || ';';
  INSERT INTO service_requests(app_sn, series, swid, clinic_name, app_type, status, checked_in_by, work_done, billing_hold) VALUES ('OP155S900003', 'S_series', 0, 'TRT Stock', '500 S APP', 'stocked', u, 'RETURN TO STOCK', true);
  UPDATE service_requests SET status = 'in_progress' WHERE app_sn = 'OP155S900003';
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900003'; r := r || 'd_claimed_billed=' || n || ';';
  UPDATE service_requests SET status = 'stocked' WHERE app_sn = 'OP155S900003';
  SELECT count(*) INTO n FROM billing_entries WHERE app_sn = 'OP155S900003'; r := r || 'd_completed_billed=' || n || ';';
  RAISE EXCEPTION 'RESULT %', r;
END $t$;`;
  const out = await q(up + '\n' + stmts);
  const m = /RESULT ([^\\"]*)/.exec(typeof out === 'string' ? out : JSON.stringify(out));
  if (!m) { console.log('Unexpected answer:', JSON.stringify(out).slice(0, 600)); process.exit(1); }
  const v = Object.fromEntries(m[1].split(';').filter(Boolean).map(x => x.split('=')));
  let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
  ok('hold off: billed at insert exactly as today', v.a_no_hold_billed === '1');
  ok('hold on: NOT billed at insert', v.b_held_billed === '0');
  ok('adding the provider link alone does not bill it', v.b2_link_only_billed === '0');
  ok('releasing the hold bills it exactly once (even if pressed twice)', v.c_released_billed === '1');
  ok('the line is a TRT Stock service line, ready', v.c_type === 'TRT_STOCK_SERVICE/READY', v.c_type);
  ok('a held unit that is claimed does not bill while it is out of stock', v.d_claimed_billed === '0');
  ok('...and bills when it comes back to stock (never silently unbilled)', v.d_completed_billed === '1');
  // rollback script: refuses while a held, unbilled row exists; runs clean otherwise. Both inside a transaction that is undone.
  const blocked = await q(up + "\nINSERT INTO customers(swid, clinic_name) VALUES (0,'TRT Stock') ON CONFLICT DO NOTHING;INSERT INTO applicators(app_sn, app_type, status) VALUES ('OP155S900009','500 S APP','trt_stock') ON CONFLICT DO NOTHING;INSERT INTO service_requests(app_sn, series, swid, clinic_name, app_type, status, checked_in_by, work_done, billing_hold) SELECT 'OP155S900009','S_series',0,'TRT Stock','500 S APP','stocked',user_id,'RETURN TO STOCK',true FROM users LIMIT 1;\n" + down);
  ok('rollback refuses while a unit is still waiting to be billed', /still waiting to be billed/.test(JSON.stringify(blocked)));
  const clean = await q(up + '\n' + down);
  ok('rollback runs clean when nothing is waiting', Array.isArray(clean) || /^\s*$/.test(String(clean)) || !/error/i.test(JSON.stringify(clean)), JSON.stringify(clean).slice(0, 120));
  const col = await q("select count(*) c from information_schema.columns where table_name='service_requests' and column_name='billing_hold'");
  ok('rollback removed the column', col[0] && String(col[0].c) === '0');
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
