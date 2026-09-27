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
  'readyQueueGrabNeedsSerialCheck', 'buildJobIntakeHtml', 'buildWorkDoneHtml', 'updateWatchShouldReload','renderHeldTab','renderMyHeldTab','heldRowsHtml'];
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

const TOKEN = 'sbp_fc4246d58bc54a15d71485d27fe82ad81ef3fe4b', REF = 'vqgdqjiobsxktkdalsgb';
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300)); return j;
}
let fails = 0;
const check = (label, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) fails++; };

// Held-units panels. Run against the OLD and the NEW source and compare the
// TRT panel's output: the refactor must not change a single byte of it.
const crypto = require('crypto');
const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
// constants the new code hoisted out of the function (absent in the old file)
for (const c of ['isMtsBacklogRow', 'HELD_STATUSES']) { try { G(grabConst(c)); } catch (e) {} }
(async () => {
  APP.data.users = await q('SELECT user_id, name FROM users;');
  const raw = await q("SELECT * FROM service_requests;");
  const rows = await withStubs(() => raw.map(r => mapServiceRow(r, { final: '' })));
  APP.data.service = rows;
  console.log('[data] mapped', rows.length, 'real tickets  |  file:', file.split(/[\/]/).pop());
  const tbl = document.getElementById('heldTabBody');
  const out = {};
  // -------- the TRT panel (everyone's units): output must be identical old vs new
  document.getElementById('myHeldSection').querySelectorAll = () => [];
  document.getElementById('myHeldSection').style = {};
  APP.session = { name: 'Isaac', role: 'admin' };
  for (const f of ['TRT Stock', 'To MTS', 'Returned from MTS', 'Credit Hold', 'Out of Order']) {
    globalThis.heldTabFilter = f;
    await withStubs(() => renderHeldTab());
    out[f] = hash(tbl.innerHTML);
    console.log('  TRT panel  ' + f.padEnd(18) + hash(tbl.innerHTML) + '  (' + (tbl.innerHTML.match(/<tr>/g) || []).length + ' rows)');
  }
  fs.writeFileSync(__dirname + '/_held_' + (process.argv[3] || 'run') + '.json', JSON.stringify(out));

  if (typeof renderMyHeldTab === 'function' || present.renderMyHeldTab) {
    console.log('\n[personal panel: each tech sees only their own]');
    const mine = document.getElementById('myHeldTabBody');
    const HELD = ['TRT Stock', 'Credit Hold', 'Out of Order', 'To MTS', 'Returned from MTS'];
    for (const name of ['Isaac', 'Michael', 'Magen', 'John']) {
      APP.session = { name, role: 'tech' };
      for (const f of ['TRT Stock', 'To MTS']) {
        globalThis.myHeldTabFilter = f;
        await withStubs(() => renderMyHeldTab());
        const shown = (mine.innerHTML.match(/<tr>/g) || []).length;
        const want = rows.filter(r => r.technician === name && !r.voided && (f === 'To MTS' ? r.status === 'To MTS' : r.status === f)).length;
        // "Nothing held" is one <tr>, so an empty tab shows 1
        const expected = want || 1;
        console.log('  ' + name.padEnd(8) + f.padEnd(11) + 'shows ' + shown + ' row(s), database says ' + want + (shown === expected ? '   OK' : '   MISMATCH'));
        if (shown !== expected) fails++;
        // nobody else's units may appear
        const others = rows.filter(r => r.technician && r.technician !== name && HELD.includes(r.status) && r.app_sn && mine.innerHTML.includes('>' + r.app_sn + '<'));
        check(name + '/' + f + ': no other tech\'s unit leaks in', others.length === 0, others.length ? others.slice(0, 2).map(r => r.app_sn).join(',') : '');
      }
    }
    // roles that have no Active Jobs of their own must not see the panel
    APP.session = { name: 'Perry', role: 'shipping' };
    await withStubs(() => renderMyHeldTab());
    check('a non tech/admin role gets the panel hidden', document.getElementById('myHeldSection').style.display === 'none');
    APP.session = { name: 'Isaac', role: 'admin' };
    await withStubs(() => renderMyHeldTab());
    check('an admin gets it shown', document.getElementById('myHeldSection').style.display === '');
  } else console.log('\n(personal panel not present in this file -- expected for the OLD source)');
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
