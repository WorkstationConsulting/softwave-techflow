// 2026-10-03: the read-only Replacements preview. Real page, real functions, database stubbed (no network).
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage();
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3000);

  console.log('[1] it is hidden unless switched on');
  const navOff = await pg.evaluate(() => { localStorage.removeItem('tf_feature_ledger'); APP.session = Object.assign({}, APP.session, { role: 'admin' }); buildNav(); return document.getElementById('sidebarNav').innerText; });
  ok('flag off: admin sidebar has no Replacements item', !/Replacements/.test(navOff));
  const navOn = await pg.evaluate(() => { localStorage.setItem('tf_feature_ledger', '1'); buildNav(); return document.getElementById('sidebarNav').innerText; });
  ok('flag on + admin: the item appears', /Replacements/.test(navOn));
  const navTech = await pg.evaluate(() => { APP.session = Object.assign({}, APP.session, { role: 'tech' }); buildNav(); return document.getElementById('sidebarNav').innerText; });
  ok('flag on but not admin: still hidden', !/Replacements/.test(navTech));
  await pg.evaluate(() => { APP.session = Object.assign({}, APP.session, { role: 'admin' }); });

  console.log('\n[2] before the database change is applied');
  await pg.evaluate(() => {
    window.__calls = [];
    sb.from = (t) => { const q = { select: () => q, order: () => q, not: () => q, is: () => q, range: () => Promise.resolve({ data: null, error: { message: 'Could not find the table \'public.' + t + '\' in the schema cache', code: 'PGRST205' } }) }; window.__calls.push(t); return q; };
    sb.rpc = (n) => Promise.resolve({ data: null, error: { message: 'Could not find the function public.' + n, code: 'PGRST202' } });
  });
  await pg.evaluate(() => renderReplacements());
  const msg = await pg.evaluate(() => document.getElementById('replacementsNotice').innerText);
  ok('it says plainly it is not switched on yet (no raw error)', /Not switched on in the database yet/.test(msg) && !/PGRST/.test(msg), msg);
  await pg.evaluate(() => { document.getElementById('replacementsSerial').value = 'OP155000001'; return replacementsTimeline(); });
  ok('the serial lookup says the same', /Not switched on/.test(await pg.evaluate(() => document.getElementById('replacementsTimeline').innerText)));

  console.log('\n[3] with data');
  await pg.evaluate(() => {
    const W = [{ clinic_name: 'Acme <b>Chiro</b>', age_days: 5, original_sn: 'OP155000111', original_location: 'TRT_STOCK', outgoing_sn: null, status: 'AWAITING_REPLACEMENT', blocker: 'No replacement unit assigned yet', next_action: 'Assign a replacement unit', requested_at: '2026-09-28' },
               { clinic_name: 'Beta Clinic', age_days: 2, original_sn: null, original_location: null, outgoing_sn: 'OP155S000222', status: 'QC_PENDING', blocker: 'Waiting for the test (including electrical safety)', next_action: 'Record the test for OP155S000222', requested_at: '2026-10-01' }];
    const S = [{ app_sn: 'OP155S000222', came_from: 'Gamma Clinic', since: '2026-09-01T10:00:00Z', readiness: 'QC_REQUIRED', reserved_for: 'Beta Clinic' }, { app_sn: 'OP155000333', came_from: null, since: '2026-09-02T10:00:00Z', readiness: 'READY', reserved_for: null }];
    sb.from = (t) => { const d = t === 'replacements_workspace' ? W : S; const q = { select: () => q, order: () => q, not: () => q, is: () => q, range: () => Promise.resolve({ data: d, error: null }) }; return q; };
    sb.rpc = () => Promise.resolve({ data: [{ occurred_at: '2026-09-01T10:00:00Z', event_type: 'STOCK_ENTERED', to_location: null, source_clinic: 'Gamma Clinic', reason_code: 'RETURN_TO_STOCK', is_corrected: false, legacy_source: null }, { occurred_at: '2026-09-02T10:00:00Z', event_type: 'MOVED', to_location: 'QC_BENCH', is_corrected: true }], error: null });
  });
  await pg.evaluate(() => renderReplacements());
  const txt = await pg.evaluate(() => document.getElementById('view-replacements').innerText);
  ok('both open cases are listed with their blocker and next step', /Acme/.test(txt) && /Beta Clinic/.test(txt) && /No replacement unit assigned yet/.test(txt) && /Assign a replacement unit/.test(txt));
  ok('an original that never came in says so', /never came in/.test(txt));
  ok('a case with no unit says none assigned', /none assigned/.test(txt));
  ok('stock shows where each came from, and says so when it is not recorded', /Gamma Clinic/.test(txt) && /origin not recorded/.test(txt));
  ok('readiness is in plain words', /Needs a test/i.test(txt) && /Yes/i.test(txt));
  ok('clinic names are escaped (no injected markup)', await pg.evaluate(() => !document.getElementById('replacementsList').querySelector('b')));
  await pg.evaluate(() => { document.getElementById('replacementsSerial').value = 'OP155S000222'; return replacementsTimeline(); });
  const tl = await pg.evaluate(() => document.getElementById('replacementsTimeline').innerText);
  ok('the serial story lists its events and marks a corrected one', /stock entered/.test(tl) && /moved \(corrected\)/.test(tl));

  console.log('\n[4] the buttons call the right command, with the right values');
  await pg.evaluate(() => {
    window.__rpc = []; window.__rpcResult = { data: { ok: true }, error: null };
    const W2 = [{ id: 'ob-1', clinic_name: 'Acme', age_days: 3, original_sn: 'OP155000111', original_presence: 'RECEIVED', original_disposition: 'PENDING', original_location: 'RECEIVING', outgoing_sn: null, status: 'AWAITING_REPLACEMENT', version: 4, origin_request_id: 'SW-1' },
                { id: 'ob-2', clinic_name: 'Beta', age_days: 1, original_sn: null, original_presence: 'NOT_EXPECTED', original_disposition: 'PENDING', outgoing_sn: 'OP155S000222', status: 'QC_PENDING', version: 7 },
                { id: 'ob-3', clinic_name: 'Gamma', age_days: 1, original_sn: null, original_presence: 'NOT_EXPECTED', original_disposition: 'PENDING', outgoing_sn: 'OP155S000333', status: 'READY_TO_SHIP', version: 2 }];
    const S2 = [{ app_sn: 'OP155S000222', came_from: 'X', since: '2026-09-01', readiness: 'QC_REQUIRED', reserved_for: 'Beta' }, { app_sn: 'FREE-1', came_from: null, since: '2026-09-02', readiness: 'READY', reserved_for: null }, { app_sn: 'HELD-1', came_from: null, since: '2026-09-02', readiness: 'HOLD', reserved_for: null }];
    const T2 = [{ id: 'si-1', app_sn: 'OP155S000444', destination_clinic: 'Delta', dispatched_at: '2026-10-01' }];
    sb.from = (t) => { const d = t === 'replacements_workspace' ? W2 : t === 'stock_read_model' ? S2 : t === 'qc_cycles' ? [{ id: 'cy-1', service_version: 3 }] : t === 'ledger_settings' ? [{ key: 'billing_source', value: 'qc' }, { key: 'mirror', value: 'on' }, { key: 'service_gate', value: 'log' }, { key: 'verify_identity', value: 'off' }] : t === 'migration_quarantine' ? [{ id: 'qz-1', app_sn: 'OP1553944', legacy_id: 'Q1', reason: 'NEAR_DUPLICATE_SERIAL', detail: 'same unit as OP155003944' }] : T2;
      const q = { select: () => q, order: () => q, not: () => q, is: () => q, eq: () => q, in: () => q, limit: () => Promise.resolve({ data: d, error: null }), range: () => Promise.resolve({ data: d, error: null }) }; return q; };
    window.__shadow = { shadow_summary: [{ kind: 'STOCK_IN_OLD_ONLY', differences: 2 }], shadow_differences: [{ kind: 'STOCK_IN_OLD_ONLY', reference: 'OP155000111', legacy_says: 'in the TRT Stock pile', ledger_says: 'ledger: no record' }, { kind: 'STOCK_IN_OLD_ONLY', reference: 'OP155000222', legacy_says: 'in the TRT Stock pile', ledger_says: 'ledger: BENCH' }] };
    sb.rpc = (fn, args) => { window.__rpc.push({ fn, args }); if (window.__shadow[fn]) return Promise.resolve({ data: window.__shadow[fn], error: null }); return Promise.resolve(window.__rpcResult); };
    APP.session = Object.assign({}, APP.session, { user_id: '00000000-0000-0000-0000-0000000000a1', role: 'admin' });
  });
  await pg.evaluate(() => renderReplacements());
  const html = await pg.evaluate(() => document.getElementById('view-replacements').innerHTML);
  ok('each case shows only the buttons that make sense for its state', /Assign unit/.test(html) && /Record test/.test(html) && />Ship<\/button>/.test(html) && /Original to stock/.test(html) && /Confirm delivered/.test(html));
  const fill = (id, val) => pg.evaluate(([id, val]) => { const el = document.getElementById('rf_' + id); if (el.type === 'checkbox') el.checked = !!val; else el.value = val; }, [id, val]);
  const submit = async () => { await pg.evaluate(() => replSubmit()); await pg.waitForTimeout(50); return pg.evaluate(() => window.__rpc.filter(c => !/^shadow_/.test(c.fn))); };
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('assign', 'ob-1'); });
  const opts = await pg.evaluate(() => [...document.querySelectorAll('#rf_unit option')].map(o => o.value));
  ok('assign lists only free stock (not reserved, not on hold)', opts.length === 1 && opts[0] === 'FREE-1', opts.join());
  await fill('unit', 'FREE-1');
  let calls = await submit();
  ok('assign sends the case, the unit, the version you loaded, and who you are', calls.length === 1 && calls[0].fn === 'rep_assign' && calls[0].args.p_obligation_id === 'ob-1' && calls[0].args.p_outgoing_sn === 'FREE-1' && calls[0].args.p_expected_version === 4 && calls[0].args.p_actor === '00000000-0000-0000-0000-0000000000a1' && calls[0].args.p_es_applicability === 'UNRESOLVED' && calls[0].args.p_swap === false, JSON.stringify(calls));
  ok('...and the form closes on success', await pg.evaluate(() => document.getElementById('replModal').style.display === 'none'));
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('toStock', 'ob-1'); });
  await fill('ready', 'NEEDS_WORK');
  calls = await submit();
  ok('"original to stock" passes the physical-presence confirmation exactly as ticked (unticked = false)', calls[0].fn === 'rep_return_original_to_stock' && calls[0].args.p_confirm_present === false && calls[0].args.p_expected_version === 4);
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('test', 'ob-2'); });
  await fill('sn', 'OP155S000222'); await fill('res', 'PASS'); await fill('es', true);
  calls = await submit();
  ok('recording a test uses the waiting test, its service version, the scanned serial and the electrical-safety tick', calls[0].fn === 'qc_record_result' && calls[0].args.p_cycle_id === 'cy-1' && calls[0].args.p_service_version === 3 && calls[0].args.p_serial === 'OP155S000222' && calls[0].args.p_electrical_ok === true && calls[0].args.p_exemption_reason === null, JSON.stringify(calls));
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('ship', 'ob-3'); });
  await fill('sn', 'OP155S000333'); await fill('trk', '1ZABC'); await fill('carrier', 'UPS');
  calls = await submit();
  ok('shipping sends the scanned serial and tracking', calls[0].fn === 'rep_dispatch' && calls[0].args.p_scanned_sn === 'OP155S000333' && calls[0].args.p_tracking === '1ZABC' && calls[0].args.p_method === 'CARRIER' && calls[0].args.p_expected_version === 2);
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('deliver', 'si-1'); });
  calls = await submit();
  ok('confirming delivery names the shipment item', calls[0].fn === 'ship_confirm_delivery' && calls[0].args.p_item_id === 'si-1');
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('create', null); });
  await fill('clinic', 'New Clinic'); await fill('sn', ''); await fill('pres', 'NOT_EXPECTED'); await fill('reason', 'never shipped it');
  calls = await submit();
  ok('a new case with no serial sends null and the reason', calls[0].fn === 'rep_create_obligation' && calls[0].args.p_original_sn === null && calls[0].args.p_reason === 'never shipped it' && calls[0].args.p_original_presence === 'NOT_EXPECTED');

  console.log('\n[5] when something goes wrong');
  await pg.evaluate(() => { window.__rpcResult = { data: null, error: { code: 'RP409', message: 'this case changed since you loaded it' } }; window.__rpc.length = 0; return replOpen('cancel', 'ob-1'); });
  await fill('reason', 'duplicate');
  await submit();
  const err = await pg.evaluate(() => ({ text: document.getElementById('replModalError').textContent, open: document.getElementById('replModal').style.display, btn: document.getElementById('replModalGo').disabled }));
  ok('a conflict stays on the form with a plain explanation', /changed while you were looking/.test(err.text) && err.open === 'flex' && err.btn === false, err.text);
  await pg.evaluate(() => { window.__rpcResult = { data: null, error: { code: 'RP403', message: 'your account is not allowed to do this (manage)' } }; });
  await submit();
  ok('a refusal for permission says so', /not allowed/.test(await pg.evaluate(() => document.getElementById('replModalError').textContent)));
  const keys = await pg.evaluate(() => { window.__rpc.length = 0; window.__rpcResult = { data: null, error: { code: '', message: 'network' } }; return replOpen('cancel', 'ob-1').then(async () => { document.getElementById('rf_reason').value = 'x'; await replSubmit(); await replSubmit(); return window.__rpc.map(c => c.args.p_key); }); });
  ok('a retry of the same form re-uses the same idempotency key (so it cannot act twice)', keys.length === 2 && keys[0] === keys[1], keys.join());
  const keys2 = await pg.evaluate(async () => { window.__rpc.length = 0; await replOpen('cancel', 'ob-1'); document.getElementById('rf_reason').value = 'x'; await replSubmit(); return window.__rpc.map(c => c.args.p_key); });
  ok('...but re-opening the form makes a fresh one', keys2.length === 1 && keys2[0] !== keys[0]);
  ok('Confirm is disabled while a request is running (no double click)', await pg.evaluate(async () => { window.__rpcResult = { data: { ok: true }, error: null }; await replOpen('cancel', 'ob-1'); document.getElementById('rf_reason').value = 'x'; const p = replSubmit(); const d = document.getElementById('replModalGo').disabled; await p; return d; }));
  console.log('\n[6] review items, differences and switches');
  await pg.evaluate(() => { window.__rpcResult = { data: { ok: true }, error: null }; return renderReplacements(); });
  await pg.waitForTimeout(300);
  const extras = await pg.evaluate(() => ({ sh: document.getElementById('replacementsShadow').innerText, qu: document.getElementById('replacementsQuar').innerText, sw: document.getElementById('replacementsSwitches').innerText }));
  ok('the differences between the old screens and the ledger are listed with both answers', /OP155000111/.test(extras.sh) && /ledger: no record/.test(extras.sh) && /ledger: BENCH/.test(extras.sh) && /2 difference/.test(await pg.evaluate(() => document.getElementById('replacementsShadowMeta').textContent)), extras.sh.slice(0, 160));
  ok('serials waiting for a person are listed in plain words', /OP1553944/.test(extras.qu) && /another serial with a zero/.test(extras.qu));
  ok('the switches are shown in plain words (read-only)', /Live screens also record into the ledger: recording/.test(extras.sw) && /only recording what it would refuse/.test(extras.sw) && /when Final QC passes \(as before\)/.test(extras.sw), extras.sw);
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('qSame', 'qz-1'); });
  await fill('can', 'OP155003944'); await fill('note', 'checked both labels');
  calls = await submit();
  ok('"same unit as" sends the review item, the correct serial and the reason', calls[0].fn === 'quarantine_resolve' && calls[0].args.p_id === 'qz-1' && calls[0].args.p_resolution === 'ALIAS_OF' && calls[0].args.p_canonical_sn === 'OP155003944' && calls[0].args.p_note === 'checked both labels' && calls[0].args.p_actor === '00000000-0000-0000-0000-0000000000a1', JSON.stringify(calls));
  await pg.evaluate(() => { window.__rpc.length = 0; return replOpen('qSep', 'qz-1'); });
  await fill('note', 'different labels');
  calls = await submit();
  ok('"different units" sends SEPARATE with no serial', calls[0].args.p_resolution === 'SEPARATE' && calls[0].args.p_canonical_sn === null);
  ok('the assign form no longer offers an electrical-safety choice (the rule decides)', await pg.evaluate(() => { replOpen('assign', 'ob-1'); return !document.getElementById('rf_es'); }));
  await pg.evaluate(() => replClose());
  ok('the list itself only reads; writes happen only through the named commands', await pg.evaluate(() => { const src = [renderReplacements, replacementsTimeline].map(f => f.toString()).join('\n'); return !/\.(insert|update|upsert|delete)\(/.test(src) && !/rpc\('(?!serial_timeline)/.test(src); }));
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
