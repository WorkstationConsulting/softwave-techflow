// Final QC replacement records must stay in Final QC until Leithan adds the tracking (OP155002768, 2026-10-13), and nothing may say "Shipped" without a tracking number or a scan.
// REAL production rows, the real functions, the server stubbed. Writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '150 days' order by checked_in_at desc limit 3000");
  const billing = await q("select * from billing_entries order by billing_created_at desc limit 1500");
  // the records that ARE replacement fulfillment records, worked out in the database on its own
  const expectedIds = new Set((await q("select request_id from service_requests where not voided and work_done ilike '%REPLACEMENT FOR APP NOT HERE%' and coalesce(trim(replacement_sn),'')<>'' and (tech_notes ilike '%replacement sent with the returned unit%' or tech_notes ilike '%replacement sent with the MTS unit%') and checked_in_at > now() - interval '150 days'")).map(r => r.request_id));
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, service, billing }) => {
    const out = { toasts: [] }; window.toast = (m) => out.toasts.push(String(m)); window.confirm = () => true;
    const me = users.find(u => u.name === 'Isaac'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    APP.data.users = users.map(u => Object.assign({}, u)); APP.data.applicators = [];
    const bb = {}; billing.forEach(x => bb[x.request_id] = x);
    APP.data.service = service.map(r => { const row = mapServiceRow(r, {}); const bl = bb[r.request_id]; if (bl) { row.tracking = bl.tracking_number || ''; row.confirmed_shipped_at = bl.confirmed_shipped_at || ''; row.db_billing_status = bl.billing_status || ''; row.final_qc_status = bl.final_qc_status || ''; row.billed_date = bl.billing_created_at ? nyDateFromTs(bl.billing_created_at) : ''; } return row; });
    const all = APP.data.service, ix = historyIndex(all);
    out.fulfilIds = all.filter(r => historyIsLive(r) && isFulfillmentRecord(r)).map(r => r.request_id);
    out.shippedNoProof = all.filter(r => r.status === 'Shipped' && !r.tracking && !r.confirmed_shipped_at && r.priority !== 'Pickup').map(r => ({ id: r.request_id, label: historyFields(r, all, ix).statusLabel }));
    out.provenShipped = all.filter(r => r.status === 'Shipped' && (r.tracking || r.confirmed_shipped_at)).map(r => ({ id: r.request_id, label: historyFields(r, all, ix).statusLabel }));
    const sw = all.find(r => r.request_id === 'SW-3311'); out.sw3311 = sw ? { label: historyFields(sw, all, ix).statusLabel, fulfil: isFulfillmentRecord(sw) } : null;
    // moveBackToActive on a fulfillment record vs an ordinary Pending Final QC job
    const calls = []; const realApi = window.api; window.api = async (n, p) => { calls.push(n); return { request_id: p.request_id }; };
    const fake = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990901', clinic_name: 'ZZ GUARD', swid: 1, status: 'pending_final_qc', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular', technician: me.user_id }, {}), o);
    const fulfil = fake('SW-FUL1', { app_sn: '', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S990902', tech_notes: 'Tech Marked As Unknown: replacement sent with the MTS unit OP155S990901 (fulfillment only)' });
    const plain = fake('SW-PLN1', {});
    APP.data.service = [fulfil, plain];
    out.toasts.length = 0; await moveBackToActive('SW-FUL1'); out.moveFul = { calls: calls.slice(), toasts: out.toasts.slice() };
    calls.length = 0; out.toasts.length = 0; await moveBackToActive('SW-PLN1'); out.movePlain = { calls: calls.slice() };
    window.api = realApi;
    // delete_active_job through the real api: a fulfillment record, and an ordinary billed job
    const writes = []; sb.from = (tb) => { const rec = { tb, op: null, payload: null }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'x' }], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: {}, error: null }); return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } }); return chain; };
    const inProg = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990903', clinic_name: 'ZZ GUARD', swid: 1, status: 'in_progress', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular' }, {}), Object.assign({ technician: APP.session.name }, o));
    const ful2 = inProg('SW-FUL2', { app_sn: '', work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155S990904', tech_notes: 'Tech Marked As Unknown: replacement sent with the returned unit OP155S990903 (fulfillment only)', db_billing_status: 'WAITING_FINAL_QC' });
    const billed = inProg('SW-BIL1', { db_billing_status: 'READY', work_completed_at: '2026-10-09T16:00:00Z' });
    APP.data.service = [ful2, billed];
    writes.length = 0; out.toasts.length = 0; const r1 = await api('delete_active_job', { request_id: 'SW-FUL2' });
    out.delFul = { result: r1, shippedWrites: writes.filter(w => w.op === 'update' && w.payload && w.payload.status === 'shipped').length, toasts: out.toasts.slice() };
    writes.length = 0; const r2 = await api('delete_active_job', { request_id: 'SW-BIL1' });
    out.delBilled = { result: r2, shippedWrites: writes.filter(w => w.op === 'update' && w.payload && w.payload.status === 'shipped').length };
    // proof labels on hand-made rows
    APP.data.service = []; const lab = (o) => historyFields(Object.assign(mapServiceRow({ request_id: 'SW-L', app_sn: 'OP155S990905', clinic_name: 'ZZ L', swid: 1, status: 'shipped', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular' }, {}), o), [], historyIndex([])).statusLabel;
    out.labels = { tracked: lab({ tracking: '1Z999' }), scanned: lab({ confirmed_shipped_at: '2026-10-09T20:00:00Z' }), none: lab({}), pickup: lab({ priority: 'Pickup' }) };
    return out;
  }, { users, service, billing });
  await b.close();
  const gotIds = new Set(r.fulfilIds);
  console.log('database says', [...expectedIds].sort().join(','), '| function says', [...gotIds].sort().join(','));
  ok(expectedIds.size > 0 && [...expectedIds].every(id => gotIds.has(id)) && [...gotIds].every(id => expectedIds.has(id)), 'isFulfillmentRecord picks out exactly the replacement records the database says exist (' + gotIds.size + ' of them, none missed, none extra)');
  ok(r.shippedNoProof.length > 0 && r.shippedNoProof.every(x => x.label !== 'Shipped'), 'rule: none of the ' + r.shippedNoProof.length + ' shipped jobs without tracking or a scan is labelled plain "Shipped" in Client History');
  ok(r.provenShipped.length > 0 && r.provenShipped.every(x => x.label !== 'No tracking on file'), 'rule: none of the ' + r.provenShipped.length + ' jobs that do have tracking or a scan is mislabelled "No tracking on file"');
  ok(r.sw3311 && r.sw3311.fulfil && ['No tracking on file', 'Pending Final QC'].includes(r.sw3311.label), 'the unit from the call (OP155002768\'s replacement record) reads "' + (r.sw3311 && r.sw3311.label) + '" (Pending Final QC once restored; "No tracking on file" if it were still shipped), never plain "Shipped"');
  ok(r.moveFul.calls.length === 0 && r.moveFul.toasts.some(m => /waiting in Final QC/.test(m)), 'moving a replacement record back to Active Jobs is refused, with a plain message and nothing sent to the server');
  ok(r.movePlain.calls.includes('update_status'), 'an ordinary job in Final QC can still be moved back, as before');
  ok(r.delFul.result === null && r.delFul.shippedWrites === 0 && r.delFul.toasts.some(m => /waiting in Final QC/.test(m)), 'deleting or clearing a replacement record is refused: it is NOT marked shipped (' + JSON.stringify(r.delFul) + ')');
  ok(r.delBilled.result === true && r.delBilled.shippedWrites === 1, 'an ordinary billed job is still cleared from Active Jobs exactly as before (' + JSON.stringify(r.delBilled) + ')');
  ok(r.labels.tracked === 'Shipped' && r.labels.scanned === 'Shipped' && r.labels.none === 'No tracking on file' && r.labels.pickup === 'Picked up', 'labels: tracked = Shipped, scanned = Shipped, nothing = "No tracking on file", pickup = Picked up: ' + JSON.stringify(r.labels));
  const src = fs.readFileSync(file, 'utf8').replace(/\s+/g, '').replace(/"/g, "'");
  ok(/fulfilledBy\?'':\(?r\.status==='PendingFinalQC'&&!isFulfillmentRecord\(r\)\)?\?/.test(src), 'My History no longer offers "-> Active Jobs" on a replacement record');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
