// Alexa 2026-12-30 (check-in): clinic info did not fill, an email and the Credit Hold warning "carried over" between clinics.
// Cause: almost every clinic job is saved under SWID 1, the "(Unlogged - no SWID on check-in)" placeholder. Each save wrote that
// clinic's doctor and email onto the placeholder row, the next check-in read them back, and the Credit Hold warning matched on SWID 1,
// so any clinic was "on hold" while any SWID-1 unit was held. Rules, on real rows read from the database (writes stubbed, nothing saved):
//  1. looking up a serial never fills SWID 1, the placeholder's clinic name or the placeholder's email; it fills the clinic from the serial's last job;
//  2. picking a clinic that has no customer record never fills the placeholder's email;
//  3. the Credit Hold warning shows only for a clinic that has a unit on Credit Hold right now (by name or real SWID), never because of SWID 1;
//  4. saving a check-in under SWID 1 never writes a doctor or email onto the placeholder customer record;
//  5. the check-in email, shock and clinic fields tell the browser not to offer values from earlier check-ins.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const held = await q("select clinic_name from service_requests where status='credit_hold' and not voided");
  const heldNames = new Set(held.map(r => String(r.clinic_name || '').toLowerCase().trim()));
  // a serial on file under SWID 1 whose last job's clinic has nothing on Credit Hold, and one whose clinic does
  const cands = await q("select distinct on (s.app_sn) s.app_sn, s.clinic_name from service_requests s join applicators a on a.app_sn=s.app_sn where a.current_customer_swid=1 and s.swid=1 and not s.voided and s.clinic_name not ilike '%unlogged%' and s.clinic_name not ilike 'trt stock' and s.clinic_name <> 'Unknown' and s.checked_in_at > now()-interval '60 days' order by s.app_sn, s.checked_in_at desc");
  const free = cands.find(c => !heldNames.has(String(c.clinic_name).toLowerCase().trim()));
  const onHold = cands.find(c => heldNames.has(String(c.clinic_name).toLowerCase().trim()));
  if (!free || !onHold) { console.log('ERR no candidate serials', !!free, !!onHold); process.exit(1); }
  const sns = [free.app_sn, onHold.app_sn].map(s => "'" + s + "'").join(',');
  const clinics = [free.clinic_name, onHold.clinic_name].map(s => "'" + s.replace(/'/g, "''") + "'").join(',');
  const svc = await q("select * from service_requests where not voided and (status='credit_hold' or app_sn in (" + sns + ") or clinic_name in (" + clinics + "))");
  const apps = await q("select * from applicators where app_sn in (" + sns + ")");
  const custs = await q("select * from customers");
  const placeholder = custs.find(c => Number(c.swid) === 1) || {};
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(async ({ svc, apps, custs, free, onHold }) => {
    const writes = [];
    sb.from = (table) => {
      const st = { table, f: {}, op: 'select', payload: null };
      const res = () => {
        if (st.op !== 'select') { writes.push({ table, op: st.op, payload: st.payload, f: st.f }); return { data: table === 'service_requests' ? [{ request_id: 'SW-TEST' }] : null, error: null }; }
        let rows = table === 'applicators' ? apps.map(a => Object.assign({}, a, { customers: custs.find(c => Number(c.swid) === Number(a.current_customer_swid)) || null }))
          : table === 'customers' ? custs : [];
        rows = rows.filter(x => Object.entries(st.f).every(([k, v]) => String(x[k]) === String(v)));
        return { data: rows, error: null };
      };
      const b = {
        select() { return b; }, eq(k, v) { st.f[k] = v; return b; }, in() { return b; }, is() { return b; }, order() { return b; }, limit() { return b; }, neq() { return b; },
        update(p) { st.op = 'update'; st.payload = p; return b; }, upsert(p) { st.op = 'upsert'; st.payload = p; return b; }, insert(p) { st.op = 'insert'; st.payload = p; return b; },
        maybeSingle() { const x = res(); return Promise.resolve({ data: Array.isArray(x.data) ? (x.data[0] || null) : x.data, error: null }); },
        single() { return b.maybeSingle(); },
        then(ok2, bad) { return Promise.resolve(res()).then(ok2, bad); }
      };
      return b;
    };
    APP.data.service = svc.map(x => mapServiceRow(x, {}));
    APP.data.customers = custs;
    const val = id => (document.getElementById(id) || {}).value || '';
    const clear = () => ['ciSn','ciSwid','ciClinic','ciDoctor','ciEmail','ciType','ciMfgDate','ciShock'].forEach(i => { const e = document.getElementById(i); if (e) e.value = ''; });
    const out = {};
    for (const [name, c] of [['free', free], ['onHold', onHold]]) {
      clear(); document.getElementById('ciSn').value = c.app_sn; await doAutoLookupSwid();
      out[name] = { swid: val('ciSwid'), clinic: val('ciClinic'), email: val('ciEmail'), banner: /Credit Hold/.test(document.getElementById('ciCreditHoldNotice').textContent) };
    }
    clear(); await fillClinicSuggestion('ciClinic', 'ciClinicResults', free.clinic_name, '1', '');
    out.pick = { swid: val('ciSwid'), email: val('ciEmail'), banner: /Credit Hold/.test(document.getElementById('ciCreditHoldNotice').textContent) };
    clear(); await fillClinicSuggestion('ciClinic', 'ciClinicResults', onHold.clinic_name, '1', '');
    out.pickHeld = { banner: /Credit Hold/.test(document.getElementById('ciCreditHoldNotice').textContent) };
    writes.length = 0;
    try { await api('check_in', { app_sn: free.app_sn, swid: '1', clinic: free.clinic_name, doctor: 'Dr Stub', email: 'stub@example.invalid', app_type: 'OP155', dest: 'ready' }); } catch (e) { out.saveErr = String(e && e.message || e); }
    out.custWrites = writes.filter(w => w.table === 'customers');
    out.ac = ['ciEmail','ciShock','ciClinic','mwCiEmail','mwCiShock','mwCiClinic'].map(i => (document.getElementById(i) || {}).getAttribute ? document.getElementById(i).getAttribute('autocomplete') : null);
    return out;
  }, { svc, apps, custs, free, onHold });
  await br.close();
  const ph = String(placeholder.email || '');
  ok(r.free.swid !== '1', 'serial lookup does not fill SWID 1 (' + free.app_sn + ', got "' + r.free.swid + '")');
  ok(!/unlogged/i.test(r.free.clinic) && r.free.clinic.toLowerCase() === String(free.clinic_name).toLowerCase(), 'serial lookup fills the clinic from the serial\'s last job (want "' + free.clinic_name + '", got "' + r.free.clinic + '")');
  ok(!ph || r.free.email !== ph, 'serial lookup does not fill the placeholder\'s email (got "' + r.free.email + '")');
  ok(!r.free.banner, 'no Credit Hold warning for ' + free.clinic_name + ', which has nothing on hold');
  ok(r.onHold.banner, 'Credit Hold warning shows for ' + onHold.clinic_name + ', which has a unit on hold');
  ok(!ph || r.pick.email !== ph, 'picking a clinic with no customer record does not fill the placeholder\'s email (got "' + r.pick.email + '")');
  ok(r.pick.swid !== '1' && !r.pick.banner, 'picking ' + free.clinic_name + ': no SWID 1, no Credit Hold warning');
  ok(r.pickHeld.banner, 'picking ' + onHold.clinic_name + ' shows the Credit Hold warning');
  ok(r.custWrites.length === 0, 'saving a check-in under SWID 1 writes nothing to the placeholder customer record (' + JSON.stringify(r.custWrites).slice(0, 200) + ')' + (r.saveErr ? ' [save stopped: ' + r.saveErr.slice(0, 80) + ']' : ''));
  ok(r.ac.every(a => a === 'off'), 'check-in email, shock and clinic fields have browser suggestions off (' + r.ac.join(',') + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
