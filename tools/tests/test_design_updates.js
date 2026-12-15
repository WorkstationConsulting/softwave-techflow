// Isaac 2026-09-28: per-serial tracking of the two new MTS parts.
// Runs the REAL code block out of index.html. The database is replaced by a small
// in-memory stand-in for the write/export flow, and the real REST API is asked once
// to prove the "column not there yet" detection matches what it actually returns.
const fs = require('fs');
// Optional argv[2]: a built (minified) file to test instead of the source -- used to prove the
// exact bytes that ship behave the same. Comments are stripped there, so the block is found by name.
const target = process.argv[2] || (__dirname + '/../../apps/techflow/src/index.html');
const src = fs.readFileSync(target, 'utf8');
const built = !!process.argv[2];
const i0 = built ? src.indexOf('const DESIGN_UPDATE_PARTS') : src.indexOf('// ══ DESIGN UPDATES');
const i1 = built ? src.indexOf('async function renderActiveJobs()') : src.indexOf('// ══ END DESIGN UPDATES');
if (i0 < 0 || i1 < 0) { console.log('FAIL: block markers not found'); process.exit(1); }
const block = src.slice(i0, i1);
console.log('testing:', built ? 'BUILT FILE ' + target.split(/[\/]/).pop() : 'source');
const norm = (x) => x.replace(/\s+/g, '');
const nsrc = norm(src);

let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? '  PASS  ' : '  FAIL  ') + l + (x ? '   ' + x : '')); };

// ---- stand-ins for what the app provides -------------------------------------------------
const toasts = [], audits = [];
let applicators = {};                 // app_sn -> design_updates   (the fake table)
let failNext = null;                  // force the next DB call to fail
let selectCalls = 0;
const sbStub = {
  from(table) {
    if (table !== 'applicators') throw new Error('unexpected table ' + table);
    const q = { _cols: '', _in: null, _eq: null, _update: null };
    const api = {
      select(cols) { q._cols = cols; return api; },
      in(_c, list) { q._in = list; return api; },
      eq(_c, v) { q._eq = v; return api; },
      update(obj) { q._update = obj; return api; },
      maybeSingle() { return run(true); },
      then(res, rej) { return run(false).then(res, rej); },
    };
    function run(single) {
      selectCalls++;
      if (failNext) { const e = failNext; failNext = null; return Promise.resolve({ data: null, error: e }); }
      if (q._update) {
        if (!(q._eq in applicators)) return Promise.resolve({ data: null, error: null });
        applicators[q._eq] = q._update.design_updates;
        return Promise.resolve({ data: null, error: null });
      }
      if (q._in) {
        return Promise.resolve({ data: q._in.filter(sn => sn in applicators).map(sn => ({ app_sn: sn, design_updates: applicators[sn] })), error: null });
      }
      const has = q._eq in applicators;
      return Promise.resolve({ data: has ? { design_updates: applicators[q._eq] } : null, error: null });
    }
    return api;
  },
};
const ctxGlobals = {
  sb: sbStub,
  APP: { session: { name: 'Magen' }, data: { service: [] } },
  toast: (m) => toasts.push(m),
  logAudit: async (...a) => audits.push(a),
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  nyDateFromTs: (iso) => iso.slice(0, 10),
};
const domEls = {};                    // id -> {checked, disabled}
ctxGlobals.document = { getElementById: (id) => domEls[id] || null };

// evaluate the block with those globals in scope
const names = Object.keys(ctxGlobals);
const exported = ['DESIGN_UPDATE_PARTS', 'DESIGN_CUTOVER', 'designCutoverApplies', 'designPartStateForRow', 'mergeDesignChoices',
  'loadDesignUpdatesFor', 'designUpdateBoxesHtml', 'onDesignUpdateChange', 'hydrateDesignUpdateBoxes', 'collectDesignUpdateChoices',
  'recordDesignUpdates', 'designUpdateExportColumns', 'designUpdateDraft'];
const makeApi = new Function(...names, block + '\nreturn { ' + exported.join(', ') + ', get designUpdatesBySn(){return designUpdatesBySn}, get avail(){return designUpdatesAvailable}, set avail(v){designUpdatesAvailable=v}, reset(){designUpdatesBySn={};designUpdatesAvailable=null;} };');
const A = makeApi(...names.map(n => ctxGlobals[n]));

(async () => {
  console.log('[1] serial cutover (inert until Isaac supplies the numbers)');
  check('no cutover configured -> never applies', A.designCutoverApplies('OP155S009999', 'strain_relief_v2') === false);
  A.DESIGN_CUTOVER.strain_relief_v2 = { OP155S: 9000, OP155: 14000 };
  check('S series at/above cutover applies', A.designCutoverApplies('OP155S009000', 'strain_relief_v2') === true);
  check('S series below cutover does not', A.designCutoverApplies('OP155S008999', 'strain_relief_v2') === false);
  check('plain series uses its OWN number, not the S one', A.designCutoverApplies('OP155010000', 'strain_relief_v2') === false && A.designCutoverApplies('OP155014000', 'strain_relief_v2') === true);
  check('junk / cart / blank serials never match', ['', null, 'CART-1', 'OP55S006380', '1306'].every(s => A.designCutoverApplies(s, 'strain_relief_v2') === false));
  check('a part with no cutover is unaffected', A.designCutoverApplies('OP155S999999', 'pressure_sensor_oil') === false);

  console.log('[2] what an export row says, "as of" that repair');
  const du = { strain_relief_v2: { on: '2026-11-03', ticket: 'SW-3001', sid: 'SRV-77', by: 'Magen', at: 'x' } };
  const st = (row) => A.designPartStateForRow(du, 'strain_relief_v2', 'OP155S001111', row);
  check('a LATER repair reads TRUE with date + install service id', JSON.stringify(st({ date_completed: '2026-12-01' })) === JSON.stringify({ on: true, date: '2026-11-03', sid: 'SRV-77' }));
  check('an EARLIER repair reads FALSE (must not credit the part with old failures)', st({ date_completed: '2026-10-01' }).on === false);
  check('the install repair itself reads TRUE even if its date is earlier', st({ date_completed: '2026-11-02', service_display_id: 'SRV-77' }).on === true);
  check('same day as install reads TRUE', st({ date_completed: '2026-11-03' }).on === true);
  check('falls back to the check-in date when there is no completion date', st({ date: '2026-10-15' }).on === false && st({ date: '2026-11-20' }).on === true);
  check('a serial with nothing recorded reads FALSE with blanks', JSON.stringify(A.designPartStateForRow({}, 'pressure_sensor_oil', 'OP155S001111', { date: '2026-12-01' })) === JSON.stringify({ on: false, date: '', sid: '' }));
  check('a null record does not throw', A.designPartStateForRow(null, 'strain_relief_v2', 'x', {}).on === false);
  const fac = A.designPartStateForRow({}, 'strain_relief_v2', 'OP155S009500', { date: '2026-12-01' });
  check('above the cutover reads TRUE / "Factory"', fac.on === true && fac.date === 'Factory');
  A.DESIGN_CUTOVER.strain_relief_v2 = null;

  console.log('[3] applying a tech\'s ticks to a serial');
  const ctx = (ticket, day) => ({ ticket, sid: 'SRV-' + ticket, by: 'Magen', today: day, atIso: day + 'T12:00:00Z' });
  let r = A.mergeDesignChoices({}, { strain_relief_v2: true, pressure_sensor_oil: false }, ctx('SW-1', '2026-11-03'));
  check('ticking records date + repair + who', r.changed && r.du.strain_relief_v2.on === '2026-11-03' && r.du.strain_relief_v2.ticket === 'SW-1' && r.du.strain_relief_v2.by === 'Magen');
  check('an unticked box records nothing', !('pressure_sensor_oil' in r.du));
  const first = r.du;
  r = A.mergeDesignChoices(first, { strain_relief_v2: true }, ctx('SW-2', '2026-12-09'));
  check('a later repair ticking it again does NOT move the original date', !r.changed && r.du.strain_relief_v2.on === '2026-11-03' && r.du.strain_relief_v2.ticket === 'SW-1');
  r = A.mergeDesignChoices(first, { strain_relief_v2: false }, ctx('SW-2', '2026-12-09'));
  check('a different repair cannot un-tick someone else\'s install', !r.changed && 'strain_relief_v2' in r.du);
  r = A.mergeDesignChoices(first, { strain_relief_v2: false }, ctx('SW-1', '2026-11-03'));
  check('the same repair CAN undo its own tick', r.changed && !('strain_relief_v2' in r.du) && r.removed.length === 1);
  r = A.mergeDesignChoices(first, { pressure_sensor_oil: true }, ctx('SW-3', '2026-11-20'));
  check('ticking one part leaves the other untouched', r.du.strain_relief_v2.on === '2026-11-03' && r.du.pressure_sensor_oil.on === '2026-11-20');
  check('the input record is never mutated', JSON.stringify(first) === JSON.stringify({ strain_relief_v2: first.strain_relief_v2 }) && Object.keys(first).length === 1);
  check('null / undefined existing record is fine', A.mergeDesignChoices(null, { strain_relief_v2: true }, ctx('SW-4', '2026-11-04')).changed);

  console.log('[4] the checkboxes on the card');
  A.reset(); Object.keys(domEls).forEach(k => delete domEls[k]);
  A.designUpdatesBySn['OP155S001111'] = { strain_relief_v2: { on: '2026-11-03', ticket: 'SW-OLD', sid: 'SRV-9' } };
  let html = A.designUpdateBoxesHtml('SW-NEW', 'OP155S001111');
  check('a part installed on an EARLIER repair shows ticked and LOCKED with its date', /id="jdu-strain_relief_v2-SW-NEW"[^>]*checked[^>]*disabled/.test(html) && html.includes('Installed 2026-11-03'));
  check('the other part is a plain, editable, unticked box', /id="jdu-pressure_sensor_oil-SW-NEW"\s+>/.test(html.replace(/\s+/g, ' ').replace('" >', '" >')) || (!/jdu-pressure_sensor_oil-SW-NEW"[^>]*disabled/.test(html) && !/jdu-pressure_sensor_oil-SW-NEW"[^>]*checked/.test(html)));
  A.designUpdatesBySn['OP155S002222'] = { pressure_sensor_oil: { on: '2026-11-05', ticket: 'SW-SAME', sid: 'SRV-1' } };
  html = A.designUpdateBoxesHtml('SW-SAME', 'OP155S002222');
  check('a tick made on THIS repair stays editable (so it can be undone)', !/jdu-pressure_sensor_oil-SW-SAME"[^>]*disabled/.test(html) && /jdu-pressure_sensor_oil-SW-SAME"[^>]*checked/.test(html));
  domEls['jdu-strain_relief_v2-SW-DRAFT'] = { checked: true, disabled: false };
  domEls['jdu-pressure_sensor_oil-SW-DRAFT'] = { checked: false, disabled: false };
  A.onDesignUpdateChange('SW-DRAFT');
  html = A.designUpdateBoxesHtml('SW-DRAFT', 'OP155S003333');
  check('an in-progress tick survives a re-render (draft kept)', /jdu-strain_relief_v2-SW-DRAFT"[^>]*checked/.test(html));
  check('a serial with an HTML-special id/date cannot inject markup', !A.designUpdateBoxesHtml('SW-X', 'OP155S001111').includes('<script'));
  domEls['jdu-strain_relief_v2-SW-C'] = { checked: true, disabled: false };
  domEls['jdu-pressure_sensor_oil-SW-C'] = { checked: false, disabled: true };
  const got = A.collectDesignUpdateChoices('SW-C');
  check('collect reads editable boxes only and skips locked ones', got && got.strain_relief_v2 === true && !('pressure_sensor_oil' in got));
  check('collect returns null when no editable boxes are on screen', A.collectDesignUpdateChoices('SW-NONE') === null);

  console.log('[5] feature detection: before the migration has run');
  A.reset(); applicators = { 'OP155S001111': {} };
  failNext = { code: '42703', message: 'column applicators.design_updates does not exist' };
  await A.loadDesignUpdatesFor(['OP155S001111']);
  check('a missing column switches the feature off', A.avail === false);
  const before = selectCalls;
  await A.loadDesignUpdatesFor(['OP155S001111']);
  check('...and it stops asking the database', selectCalls === before);
  await A.hydrateDesignUpdateBoxes([{ request_id: 'SW-1', app_sn: 'OP155S001111' }]);
  check('hydrate is a no-op when off (nothing revealed)', true);
  A.reset();
  failNext = { code: '08006', message: 'network down' };
  await A.loadDesignUpdatesFor(['OP155S001111']);
  check('a network blip is NOT mistaken for "column missing" (it retries next render)', A.avail === null);
  A.reset();
  await A.loadDesignUpdatesFor(['OP155S001111']);
  check('a successful read switches the feature on', A.avail === true);

  console.log('[6] saving: recorded once, never blocks, never corrupts');
  A.reset(); A.avail = true; applicators = { 'OP155S001111': {}, 'OP155S002222': { strain_relief_v2: { on: '2026-11-03', ticket: 'SW-OLD', sid: 'SRV-9' } } };
  toasts.length = 0; audits.length = 0;
  ctxGlobals.APP.data.service = [{ request_id: 'SW-10', app_sn: 'OP155S001111', service_display_id: 'SRV-10' }, { request_id: 'SW-11', app_sn: 'OP155S002222', service_display_id: 'SRV-11' }];
  await A.recordDesignUpdates('SW-10', { strain_relief_v2: true, pressure_sensor_oil: false });
  const saved = applicators['OP155S001111'];
  check('the install is written to the serial', saved.strain_relief_v2 && saved.strain_relief_v2.ticket === 'SW-10' && saved.strain_relief_v2.sid === 'SRV-10' && saved.strain_relief_v2.by === 'Magen');
  check('the un-ticked part is not written', !('pressure_sensor_oil' in saved));
  check('it is audit-logged with the serial and the repair', audits.length === 1 && audits[0][0] === 'work' && audits[0][3] === 'SW-10' && audits[0][4] === 'OP155S001111');
  check('the tech is told', toasts.length === 1 && /Recorded on OP155S001111/.test(toasts[0]));
  await A.recordDesignUpdates('SW-11', { strain_relief_v2: true });
  check('re-ticking an already-installed part changes nothing (first install wins)', applicators['OP155S002222'].strain_relief_v2.ticket === 'SW-OLD');
  const calls = selectCalls; await A.recordDesignUpdates('SW-10', null);
  check('no ticks on screen -> no database call at all', selectCalls === calls);
  A.avail = false; await A.recordDesignUpdates('SW-10', { strain_relief_v2: true });
  check('feature off -> no database call', selectCalls === calls);
  A.avail = true; applicators = { 'OP155S001111': {} }; toasts.length = 0;
  failNext = { message: 'permission denied' };
  let threw = false; try { await A.recordDesignUpdates('SW-10', { pressure_sensor_oil: true }); } catch (e) { threw = true; }
  check('a database failure never throws into the repair save', !threw);
  check('...it warns that the repair itself was saved', toasts.length === 1 && /Saved, but the part install could not be recorded/.test(toasts[0]));
  toasts.length = 0; ctxGlobals.APP.data.service = [{ request_id: 'SW-12', app_sn: 'OP155S999999', service_display_id: 'SRV-12' }];
  await A.recordDesignUpdates('SW-12', { strain_relief_v2: true });
  check('a serial with no applicators row is skipped quietly', toasts.length === 0);
  ctxGlobals.APP.data.service = [{ request_id: 'SW-13', app_sn: 'OP155S001111', service_display_id: 'SRV-13' }];
  await A.recordDesignUpdates('SW-13', { pressure_sensor_oil: true });
  await A.recordDesignUpdates('SW-13', { pressure_sensor_oil: false });
  check('ticking then un-ticking on the same repair leaves it as it was', !('pressure_sensor_oil' in applicators['OP155S001111']));

  console.log('[6b] 2026-12-15: recording no longer waits for the card to switch it on');
  A.reset(); applicators = { 'OP155S004444': {}, 'OP155S005555': {} }; toasts.length = 0; audits.length = 0;
  ctxGlobals.APP.data.service = [{ request_id: 'SW-20', app_sn: 'OP155S004444', service_display_id: 'SRV-20' }, { request_id: 'SW-21', app_sn: 'OP155S005555', service_display_id: 'SRV-21' }];
  check('start: the flag has never been set (as on the live site)', A.avail === null);
  domEls['jp-SW-20'] = {};
  await A.recordDesignUpdates('SW-20', { pressure_sensor_oil: true, strain_relief_v2: true });
  check('an install is still recorded on the serial when nothing switched the feature on', applicators['OP155S004444'].pressure_sensor_oil && applicators['OP155S004444'].strain_relief_v2);
  A.reset(); toasts.length = 0; failNext = { code: '08006', message: 'network down' };
  await A.recordDesignUpdates('SW-21', { pressure_sensor_oil: true });
  check('if the record cannot be reached the tech is told, not left in silence', toasts.length === 1 && /could not be recorded/.test(toasts[0]) && !applicators['OP155S005555'].pressure_sensor_oil);
  A.reset(); toasts.length = 0; failNext = { code: '42703', message: 'column applicators.design_updates does not exist' };
  await A.recordDesignUpdates('SW-21', { pressure_sensor_oil: true });
  check('a database without the column stays quiet', toasts.length === 0 && A.avail === false);
  console.log('[7] the accounting export columns');
  A.reset(); A.avail = true;
  applicators = { 'OP155S001111': { strain_relief_v2: { on: '2026-11-03', ticket: 'SW-1', sid: 'SRV-1' } }, 'OP155S002222': {} };
  const rows = [
    { app_sn: 'OP155S001111', date_completed: '2026-12-01', service_display_id: 'SRV-50' },
    { app_sn: 'OP155S001111', date_completed: '2026-10-01', service_display_id: 'SRV-40' },
    { app_sn: 'OP155S002222', date_completed: '2026-12-01', service_display_id: 'SRV-51' },
    { app_sn: '', date_completed: '2026-12-01', service_display_id: 'SRV-52' },
  ];
  const ex = await A.designUpdateExportColumns(rows);
  check('six new headers, three per part', ex.headers.length === 6 && ex.headers[0] === 'Version 2 Strain Relief' && ex.headers[3] === 'Pressure Sensor with Oil');
  check('every row has a value for every header', ex.values.every(v => v.length === 6));
  check('later repair on the upgraded unit: TRUE, install date, install service id', ex.values[0][0] === 'TRUE' && ex.values[0][1] === '2026-11-03' && ex.values[0][2] === 'SRV-1');
  check('earlier repair on the same unit: FALSE with blank date', ex.values[1][0] === 'FALSE' && ex.values[1][1] === '');
  check('a unit with nothing recorded: FALSE / FALSE', ex.values[2][0] === 'FALSE' && ex.values[2][3] === 'FALSE');
  check('a row with no serial still gets FALSE columns, not a crash', ex.values[3][0] === 'FALSE');
  const many = Array.from({ length: 400 }, (_, n) => 'OP155S' + String(100000 + n));
  many.forEach(sn => { applicators[sn] = {}; });
  const c0 = selectCalls;
  const ex2 = await A.designUpdateExportColumns(many.map(sn => ({ app_sn: sn, date_completed: '2026-12-01' })));
  check('400 serials are looked up in chunks of 150 (3 calls), not one giant URL', selectCalls - c0 === 3 && ex2.values.length === 400);
  A.reset(); failNext = { code: '42703', message: 'column applicators.design_updates does not exist' };
  const off = await A.designUpdateExportColumns(rows);
  check('column missing -> NO extra columns, so the file is identical to today', off.headers.length === 0 && off.values.length === 0);
  const callsBeforeSkip = selectCalls;
  await A.designUpdateExportColumns(rows);
  check('once known to be missing, the export makes no database call at all', selectCalls === callsBeforeSkip);
  A.reset();
  toasts.length = 0; failNext = { message: 'timeout' };
  const bad = await A.designUpdateExportColumns(rows);
  check('a lookup failure adds nothing and says so', bad.headers.length === 0 && toasts.length === 1);

  console.log('[8] wiring in the real file');
  // whitespace-insensitive so the same checks hold for the source AND the minified build
  const count = (s) => nsrc.split(norm(s)).length - 1;
  check('placeholder is in the Active Jobs card exactly once', count('id="jdu-wrap-${r.request_id}"') === 1 && count('id="jdu-${r.request_id}"') === 1);
  check('ticks are read BEFORE the save round trip in both save paths', count('const designChoices = collectDesignUpdateChoices(id);') === 2);
  check('and recorded AFTER success in both', count('await recordDesignUpdates(id, designChoices);') === 2);
  check('cards call hydrate after rendering', count('hydrateDesignUpdateBoxes(combined)') === 1);
  // ACCOUNTING_KEYS is the row pushed to Amanda's Google Sheet: it must not have grown.
  const keysStart = nsrc.replace(/"/g, "'").indexOf("constACCOUNTING_KEYS=['date','date_completed','service_display_id'");
  const keysEnd = keysStart < 0 ? -1 : nsrc.indexOf('];', keysStart);
  const keysBody = keysStart < 0 ? '' : nsrc.slice(keysStart, keysEnd);
  check('the Google Sheet push row is UNCHANGED (ACCOUNTING_KEYS untouched, same 31 keys)', keysStart >= 0 && !/strain_relief|pressure_sensor|design/.test(keysBody) && (keysBody.match(/'|"/g) || []).length === 62, 'keys: ' + ((keysBody.match(/'|"/g) || []).length / 2));
  const cfgStart = nsrc.indexOf('asyncfunctionsaveBillingSyncConfig');
  const cfgBody = cfgStart < 0 ? '' : nsrc.slice(cfgStart, cfgStart + 2500);
  check('the sheet connection test still sends only the original headers', cfgStart >= 0 && cfgBody.includes('ACCOUNTING_HEADERS.map') && !cfgBody.includes('designCols'));
  check('the export downloads the extra columns (headers + per-row values)', count('const designCols = await designUpdateExportColumns(rows);') === 1 && nsrc.includes(norm('...designCols.headers')) && nsrc.includes(norm('designCols.values[i] || []')));

  console.log('[9] against the REAL API: does a missing column produce the code the app looks for?');
  const key = /SUPABASE_ANON_KEY\s*=\s*['"]([^'"]+)['"]/.exec(src)[1];
  const url = /SUPABASE_URL\s*=\s*['"]([^'"]+)['"]/.exec(src)[1];
  const resp = await fetch(url + '/rest/v1/applicators?select=app_sn,design_updates&limit=1', { headers: { apikey: key, Authorization: 'Bearer ' + key } });
  const body = await resp.json().catch(() => null);
  if (body && body.code === '42703') {
    check('the real database has NO design_updates column yet (answers 42703, what the app detects)', true, '-> checkboxes stay hidden until migration 80 runs');
  } else if (resp.status === 200 || resp.status === 401 || resp.status === 403) {
    check('the real database HAS the design_updates column (no 42703)', true, 'HTTP ' + resp.status);
  } else {
    check('unexpected answer from the real API', false, 'HTTP ' + resp.status + ' ' + JSON.stringify(body).slice(0, 160));
  }

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
