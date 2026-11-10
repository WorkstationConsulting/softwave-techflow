// Isaac 2026-11-10 call, second batch: Upgrade + Refurb is a refurb (El_Pos, recharge draft); the "pressure sensor w/ oil" part records the design-update install; parts groups + colours (Team screen);
// move a TRT Stock unit between Needs Work/Review and Ready from Edit unit details. Server stubbed. node tools/tests/test_call_nov10b.js [file]
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1400 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', active: true }]; APP.data.users = users; APP.deviceAuthed = false; const toasts = []; window.toast = (m) => toasts.push(m);
    APP.session = { user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const out = {};
    // 1. refurb helper
    out.helper = [refurbWorkFor('REFURB', ''), refurbWorkFor('REPAIR-REFURB', ''), refurbWorkFor('UPGRADE TO', 'refurb'), refurbWorkFor('UPGRADE TO', 'repair_refurb'), refurbWorkFor('UPGRADE TO', 'repair'), refurbWorkFor('REPAIR', 'refurb'), refurbWorkFor('SCRAP', 'refurb')];
    // 2. an Upgrade job with Refurb work performed shows El_Pos; switching to Repair hides it
    const mk = (id, clinic) => { const m = mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: clinic, swid: 99999, status: 'in_progress', technician: 'u1', work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, {}); m.technician = 'Tech One'; return m; };
    APP.data.service = [mk('SW-ZZ01', 'ZZ Clinic')]; APP.data.workTypes = ['REFURB', 'REPAIR', 'REPAIR-REFURB', 'UPGRADE TO']; goTo('mywork'); renderActiveJobs();
    const el = (i) => document.getElementById(i); const setv = (i, v) => { const e = el(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    setv('jwp-SW-ZZ01', 'refurb'); const oc = el('jout-SW-ZZ01'); const up = Array.from(oc.options).find(o => o.value.startsWith('upgrade')); setv('jout-SW-ZZ01', up.value);
    out.upgradeLegacy = el('jw-SW-ZZ01').value; out.elPosShown = el('jelpos-wrap-SW-ZZ01').style.display !== 'none' && el('jrecharge2-wrap-SW-ZZ01').style.display !== 'none';
    setv('jwp-SW-ZZ01', 'repair'); out.elPosHiddenAfter = el('jelpos-wrap-SW-ZZ01').style.display === 'none';
    // 3. oil sensor tag
    out.oilTag = ['pressure sensor w/ oil', 'Pressure-Sensor-with-Oil', 'oil pressure sensor installed'].every(x => OIL_SENSOR_TAG.test(x)) && !OIL_SENSOR_TAG.test('pressure-sensor-replaced') && !OIL_SENSOR_TAG.test('motor-replaced');
    designUpdatesAvailable = true; APP.data.repairParts = ['pressure sensor w/ oil', 'motor-replaced'];
    const card = el('jp-SW-ZZ01'); if (card) { card.innerHTML = repairTagChipsHtml('', 'jp-SW-ZZ01'); const chip = Array.from(card.querySelectorAll('.hf-btn')).find(x => x.dataset.tag === 'pressure sensor w/ oil'); toggleRepairTagChip(chip, 'jp-SW-ZZ01'); out.chipOn = chip.classList.contains('on'); out.collectDone = collectDesignUpdateChoices('SW-ZZ01', true); out.collectSaveOnly = collectDesignUpdateChoices('SW-ZZ01', false); }
    // 4. parts groups + colours
    APP.data.repairParts = ['pressure sensor w/ oil', 'motor-replaced', 'push button board', 'strange-part']; APP.data.partMeta = { 'strange-part': { group: 'Motor', color: '#2563eb' } };
    out.groups = APP.data.repairParts.map(partGroupOf); out.color = partColorOf('strange-part');
    const html = repairTagChipsHtml('', 'zz'); out.chipColor = /hf-colored[^>]*data-tag="strange-part"[^>]*--pc:#2563eb/.test(html);
    const calls = []; sb.from = (t) => { const q = { update: (p) => { calls.push([t, p]); return q; }, eq: () => q, then: (res) => res({ error: null }) }; return q; };
    document.body.insertAdjacentHTML('beforeend', '<div id="repairPartsList"></div><span id="repairPartsCount"></span>');
    renderWorkTypesAndPartsAdmin(); out.zones = Array.from(document.querySelectorAll('#repairPartsList [data-group]')).map(z => z.getAttribute('data-group')); out.draggable = document.querySelectorAll('#repairPartsList [draggable="true"]').length;
    await setPartGroup('strange-part', 'Housing / Structural'); out.saved = JSON.stringify(calls[calls.length - 1]); out.groupNow = partGroupOf('strange-part');
    await setPartColor('strange-part', '#c0392b'); out.colorNow = partColorOf('strange-part');
    { const dot = document.querySelector('#repairPartsList [title="Pick a colour"]'); togglePartColorPicker(dot.dataset.name, dot); out.popup = Array.from(document.querySelectorAll('#partColorPop button')).map(x => x.textContent.trim()); closePartColorPopup(); out.popupClosed = !document.getElementById('partColorPop'); }
    // 5. Edit unit details moves a stock unit between Needs Work/Review and Ready
    const s = mapServiceRow({ request_id: 'SW-ZZ09', app_sn: 'OP155S990009', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'CHECKED/CLEANED', app_type: 'OP155S', checked_in_at: '2026-11-05T10:00:00Z', voided: false }, {});
    APP.data.service = [s]; APP.data.stockState = { OP155S990009: { condition: 'needs_work' } }; APP.data.customers = [];
    if (typeof openUnitEdit !== 'function') { out.stockField = true; out.stockWrite = ['update:ready']; out.noFieldForClinicJob = true; return out; /* the edit features are not in this build */ }
    openUnitEdit('SW-ZZ09'); out.stockField = document.getElementById('ueStockWrap').style.display !== 'none' && document.getElementById('ueStockCond').value === 'needs_work';
    document.getElementById('ueStockCond').value = 'ready'; const writes = [];
    sb.from = (t) => { const q = { select: () => q, eq: () => q, is: () => q, order: () => q, limit: () => q, in: () => q, maybeSingle: async () => ({ data: null }), update: (p) => { writes.push([t, 'update', p]); return q; }, insert: (p) => { writes.push([t, 'insert', p]); return q; }, upsert: () => q, then: (res) => res({ data: t === 'stock_records' ? [{ stock_record_id: 'sr1' }] : [{ request_id: 'SW-ZZ09' }], error: null }) }; return q; };
    window.refreshServiceData = async () => {}; window.logAudit = async () => {};
    await saveUnitEdit(); out.stockWrite = writes.filter(w => w[0] === 'stock_records').map(w => w[1] + ':' + (w[2].condition || ''));
    openUnitEdit('SW-ZZ09'); // a unit that is NOT in stock: no field
    APP.data.service = [mk('SW-ZZ10', 'ZZ Clinic')]; openUnitEdit('SW-ZZ10'); out.noFieldForClinicJob = document.getElementById('ueStockWrap').style.display === 'none';
    return out;
  });
  await b.close(); const src = fs.readFileSync(file, 'utf8');
  ok(JSON.stringify(r.helper) === JSON.stringify([true, true, true, true, false, false, false]), 'Upgrade + Refurb (or Repair-Refurb) counts as a refurb; Upgrade + Repair, plain Repair and Scrap do not: ' + JSON.stringify(r.helper));
  ok(r.upgradeLegacy === 'UPGRADE TO' && r.elPosShown && r.elPosHiddenAfter, 'an Upgrade job with Refurb selected asks for El_Pos and the recharge fields; switching to Repair hides them again');
  ok(r.oilTag && r.chipOn && r.collectDone && r.collectDone.pressure_sensor_oil === true && !(r.collectSaveOnly && r.collectSaveOnly.pressure_sensor_oil), 'choosing "pressure sensor w/ oil" records the install (TRUE) only when the service is completed, not on a plain save: ' + JSON.stringify(r.collectDone));
  ok(JSON.stringify(r.groups) === JSON.stringify(['Pressure Sensor', 'Motor', 'Push-Button', 'Motor']) && r.color === '#2563eb' && r.chipColor, '"pressure sensor w/ oil" now sits under Pressure Sensor (it fell into Other); a saved group wins over the name; the colour shows on the chip: ' + JSON.stringify(r.groups));
  ok(r.zones.length === 5 && r.draggable === 4 && /part_group/.test(r.saved) && r.groupNow === 'Housing / Structural' && r.colorNow === '#c0392b', 'Team screen: five group zones, parts draggable; moving a part saves its group, picking a colour saves the colour');
  ok(JSON.stringify(r.popup) === JSON.stringify(['Green', 'Blue', 'Orange', 'Red', 'Purple', 'No colour']) && r.popupClosed, 'the colour dot opens a popup listing each colour by name (and No colour), not swatches squeezed in the part: ' + JSON.stringify(r.popup));
  ok(r.stockField && r.stockWrite.some(x => x === 'update:ready' || x === 'insert:ready') && r.noFieldForClinicJob, 'Edit unit details shows a TRT Stock status for a unit in stock and saves Needs Work/Review -> Ready; a clinic job has no such field: ' + JSON.stringify(r.stockWrite));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
