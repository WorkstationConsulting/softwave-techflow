// Runs the REAL functions from a given index.html against REAL production rows.
// usage: node scratchpad/test_all.js <path-to-html>
const fs = require('fs');
const file = process.argv[2] || 'apps/techflow/src/index.html';
const html = fs.readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const js = scripts.join('\n');
try { new Function(js); console.log('[syntax] all script blocks parse OK'); } catch (e) { console.log('[syntax] ERROR:', e.message); process.exit(1); }

function grabFn(name) {
  const re = new RegExp('(async )?function ' + name + '\\(');
  const m = re.exec(js);
  if (!m) throw new Error('function not found: ' + name);
  let d = 0, st = false;
  for (let j = m.index; j < js.length; j++) {
    if (js[j] === '{') { d++; st = true; }
    if (js[j] === '}') { d--; if (st && d === 0) return js.slice(m.index, j + 1); }
  }
}
function grabConst(name) {
  const m = new RegExp('const ' + name + '\\s*=').exec(js);
  if (!m) throw new Error('const not found: ' + name);
  const i = m.index;
  let d = 0, st = false;
  for (let j = i; j < js.length; j++) {
    if ('{[('.includes(js[j])) { d++; st = true; }
    if ('}])'.includes(js[j])) d--;
    if (st && d === 0 && js[j] === ';') return 'globalThis.' + name + ' = ' + js.slice(i + m[0].length, j) + ';';
  }
}
const G = (0, eval);
const FUNCS = ['escapeHtml', 'nyDateFromTs', 'localDateStr', 'techIdToName', 'mapServiceRow', 'statusBadge', 'qcBadge', 'workBadge', 'priorityBadge',
  'fulfilledUnderReplacementIds', 'splitTicketNotes', 'noteHtml', 'jiField', 'jiSection', 'renderMyHistory', 'renderReadyQueueBody',
  'readyQueueGrabNeedsSerialCheck', 'buildJobIntakeHtml', 'buildWorkDoneHtml', 'updateWatchShouldReload','finalQcGroupedHtml','finalQcNoticesHtml','renderFinalQcList','workDaysBetween','isEndOfShopDay','prettyShopDay','currentShopDay','shopDayFromTs','isoNextDay','isoIsWeekend','isoNextWorkDay','liveRangeStart','techActivityShiftDay','isoPrevDay','isoPrevWorkDay'];
let present = {};
for (const f of FUNCS) { try { G(grabFn(f)); present[f] = true; } catch (e) { present[f] = false; } }
try { G(grabConst('STATUS_TO_DB')); G(grabConst('STATUS_FROM_DB')); } catch (e) { console.log('status maps not extracted:', e.message); }

const stub = () => new Proxy(function () { return ''; }, { get: (t, k) => (k === 'find' || k === 'filter' || k === 'map' ? () => [] : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => '' });
const dom = {};
globalThis.document = { getElementById: id => (dom[id] = dom[id] || { value: '', innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }), querySelector: () => null };
globalThis.APP = { data: { users: [], service: [], priorityAlerts: [] }, session: { name: 'Isaac', role: 'admin' } };
globalThis.myHistoryFilter = 'default';
globalThis.WORK_PERFORMED_OPTIONS = []; globalThis.UNIT_DISPOSITION_LABELS = {};
globalThis.matchesDateFilter = () => true; globalThis.canTriageReadyQueue = () => false; globalThis.readyQueueTriageButtons = () => '';
globalThis.NEEDS_REPLACEMENT_SN = new Set();

async function withStubs(fn) {
  for (let i = 0; i < 60; i++) {
    try { return await fn(); }
    catch (e) {
      const m = /(\w+) is not defined/.exec(e.message);
      if (!m) throw e;
      globalThis[m[1]] = stub();
    }
  }
  throw new Error('too many missing globals');
}

const TOKEN = require('../lib/env').supabaseToken, REF = 'vqgdqjiobsxktkdalsgb';
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300)); return j;
}
let fails = 0;
const check = (label, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) fails++; };

// Smoke test for the screens changed on 2026-09-27: runs the REAL render
// functions against REAL production rows and checks the output, so a
// template typo or a wrong field name shows up here rather than on Isaac's
// screen. The unit tests prove the logic; this proves the wiring.
(async () => {
  APP.data.users = await q('SELECT user_id, name FROM users;');
  const raw = await q("SELECT * FROM service_requests;");
  const qcr = await q("SELECT DISTINCT ON (request_id) request_id, result FROM qc_events WHERE qc_stage='final' ORDER BY request_id, performed_at DESC;");
  const finalBy = {}; qcr.forEach(r => finalBy[r.request_id] = r.result);
  const rows = await withStubs(() => raw.map(r => mapServiceRow(r, { final: finalBy[r.request_id] || '' })));
  APP.data.service = rows;
  console.log('[data] mapped', rows.length, 'real tickets');

  // ---- Final QC board: day sections, notices, no rows lost ----
  console.log('[final qc board]');
  const pending = rows.filter(r => r.status === 'Pending Final QC');
  globalThis.finalQcCache = pending;
  globalThis.finalQcCanFinalHere = true;
  globalThis.finalQcDetailExpanded = new Set();
  globalThis.finalQcCanFinalHere = true;
  const listEl = document.getElementById('finalQcList');
  await withStubs(() => renderFinalQcList());
  const html = listEl.innerHTML;
  const shown = (html.match(/class="qc-row"/g) || []).length;
  check('board renders (not the empty state)', pending.length === 0 || !html.includes('No pending Final QC'), 'pending=' + pending.length);
  check('every pending unit is on the board, none lost to grouping', shown === pending.length, shown + ' of ' + pending.length);
  const sections = (html.match(/<div class="fqc-day(?: fqc-day-today)?">/g) || []).length;
  check('board is split into day sections', pending.length === 0 || sections >= 1, sections + ' sections');
  const counts = [...html.matchAll(/class="fqc-day-n">(\d+)</g)].map(m => Number(m[1]));
  check('section counts add up to the whole board', counts.reduce((a, b) => a + b, 0) === pending.length, counts.join('+'));
  const days = [...html.matchAll(/<div class="fqc-day(?: fqc-day-today)?"><div class="fqc-day-hd"><span>([^<]+)<\/span>/g)].map(m => m[1]);
  console.log('       sections:', days.join(' | '));
  check('no "undefined" or "[object" leaked into the board', !/undefined|\[object/.test(html));
  const overdue = pending.filter(r => r.work_completed_at && workDaysBetween(shopDayFromTs(r.work_completed_at), currentShopDay()) > 2).length;
  check('overdue warning appears exactly when something is overdue', overdue > 0 === html.includes('waiting more than'), overdue + ' overdue');

  // ---- My History status tabs, per tech ----
  console.log('[my history tabs]');
  const tech = APP.data.users.find(u => rows.some(r => r.technician === u.user_id && r.status === 'TRT Stock')) || APP.data.users[0];
  APP.session = { name: tech.name, role: 'tech', user_id: tech.user_id };
  globalThis.currentUser = { user_id: tech.user_id, name: tech.name };
  for (const f of ['trt_stock', 'backlog', 'held_units', 'to_mts', 'returned_from_mts', 'credit_hold', 'ooo']) {
    globalThis.myHistoryFilter = f;
    let err = '';
    try { await withStubs(() => renderMyHistory()); } catch (e) { err = e.message; }
    check('My History tab "' + f + '" renders without error', !err, err);
  }

  // ---- Ready Queue doctor search ----
  console.log('[doctor search]');
  const withDoctor = rows.find(r => r.status === 'Checked In' && r.doctor && r.doctor.length > 3);
  if (withDoctor) {
    globalThis.readyQueueCache = rows.filter(r => r.status === 'Checked In');
    document.getElementById('readyQueueSearch').value = withDoctor.doctor.toLowerCase().slice(0, 6);
    let err = '';
    try { await withStubs(() => renderReadyQueueBody()); } catch (e) { err = e.message; }
    check('Ready Queue search by doctor runs', !err, err);
    check('...and finds that unit', String(document.getElementById('readyList').innerHTML).includes(withDoctor.app_sn), withDoctor.doctor);
  } else console.log('       (no Ready Queue unit with a doctor on file right now)');

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
