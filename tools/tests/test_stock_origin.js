// Alexa 2026-10-20: a unit in TRT Stock must say which customer it came from.
// (1) Check-In with the TRT Stock button keeps the typed clinic as a "Came from" note (it used to be thrown away); billing is untouched.
// (2) Rule on EVERY real unit in the TRT Stock pile: stockOrigin() is never "TRT Stock", never invents a clinic (only a clinic the unit's own record, a note, or an earlier live job of the same serial names), and is blank only when nothing records it.
// Real rows from the database, the server stubbed (nothing is written). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const rows = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 5000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, rows }) => {
    const out = {}; window.toast = () => {};
    const taylor = users.find(u => u.name === 'Taylor');
    APP.data.users = users; APP.data.applicators = [];
    APP.session = { user_id: taylor.user_id, name: taylor.name, initials: taylor.initials, role: taylor.role, colorIdx: 0 };
    APP.data.service = rows.map(x => mapServiceRow(x, {}));
    const pile = APP.data.service.filter(x => x.status === 'TRT Stock');
    out.pile = pile.length; out.bad = []; out.blank = 0; out.fromHistory = 0; out.fromNote = 0; out.fromOwnName = 0;
    for (const u of pile) {
      const o = stockOrigin(u);
      const hay = [(u.tech_notes || ''), (u.check_in_notes || '')].join(' ## ');
      const earlier = APP.data.service.filter(x => x.request_id !== u.request_id && x.app_sn && x.app_sn === u.app_sn && historyIsLive(x) && x.clinic && !clinicIsTrtStock(x.clinic) && x.status !== 'Merged' && String(x.date || '') <= String(u.date || '')).map(x => x.clinic);
      if (o && clinicIsTrtStock(o)) out.bad.push([u.app_sn, 'says TRT Stock', o]);
      if (o) {
        const legit = (u.clinic && !clinicIsTrtStock(u.clinic) && o === u.clinic) || hay.includes(o) || earlier.includes(o);
        if (!legit) out.bad.push([u.app_sn, 'invented', o]);
        if (u.clinic && !clinicIsTrtStock(u.clinic)) out.fromOwnName++; else if (hay.includes(o)) out.fromNote++; else out.fromHistory++;
      } else {
        out.blank++;
        if (earlier.length || /Returned to TRT Stock from|(?:^|\| )Came from /.test(hay)) out.bad.push([u.app_sn, 'blank but recorded', earlier[0] || hay.slice(0, 60)]);
      }
    }
    // direction: a clinic job that happened AFTER the unit went to stock is where it WENT, never where it came from
    { const stock = mapServiceRow({ request_id: 'SW-D001', app_sn: 'OP155S99D01', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', checked_in_at: '2026-10-10T13:00:00Z', voided: false }, {}); const later = mapServiceRow({ request_id: 'SW-D002', app_sn: 'OP155S99D01', clinic_name: 'Later Clinic', swid: 5, status: 'shipped', checked_in_at: '2026-10-18T13:00:00Z', voided: false }, {}); const before = mapServiceRow({ request_id: 'SW-D003', app_sn: 'OP155S99D01', clinic_name: 'Earlier Clinic', swid: 6, status: 'shipped', checked_in_at: '2026-10-01T13:00:00Z', voided: false }, {}); const keep = APP.data.service; APP.data.service = [stock, later]; out.dirLater = stockOrigin(stock); APP.data.service = [stock, later, before]; out.dirBoth = stockOrigin(stock); APP.data.service = keep; }
    // a synthetic unit: the three recorded sources, in order
    const mk = (id, extra) => mapServiceRow(Object.assign({ request_id: id, app_sn: 'OP155S99' + id.slice(-3), clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK', app_type: '350 S APP', checked_in_at: '2026-10-20T13:00:00Z', voided: false, priority: '2-Day' }, extra), {});
    const s1 = mk('SW-X001', { tech_notes: "late arrival | Came from O'Dell Chiropractic", check_in_notes: "late arrival | Came from O'Dell Chiropractic" });
    const s2 = mk('SW-X002', { tech_notes: 'Returned to TRT Stock from Acru Health · No replacement yet' });
    const s3 = mk('SW-X003', {});
    out.synth = { came: stockOrigin(s1), ret: stockOrigin(s2), none: stockOrigin(s3) };
    // the TRT Stock tab and the held table both print it
    APP.data.service = [s1, s3]; renderTrtStockTab();
    out.tab = Array.from(document.querySelectorAll('#trtStockList .ready-row')).map(x => x.textContent.replace(/\s+/g, ' '));
    out.held = stockPileClinicHtml(s1).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    // billing is not touched by the new note: the export clinic rule only reads "Returned to TRT Stock from"
    out.billSame = typeof returnedUnitBillClinic === 'function' ? returnedUnitBillClinic(Object.assign({}, s1, { bill_clinic: 'Some Clinic' })) : 'n/a';
    // Check-In to TRT Stock keeps the typed clinic as a note (writes recorded, nothing sent)
    const writes = [];
    sb.from = (table) => { const rec = { table }; const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return (...a) => { if (['insert', 'update', 'upsert'].includes(k)) { rec.op = k; rec.payload = a[0]; writes.push(rec); } return ch; }; } }); return ch; };
    window.refreshServiceData = async () => {}; window.refreshCustomersData = async () => {};
    const ci = async (clinic, notes) => { writes.length = 0; try { await api('check_in', { app_sn: 'OP155S99111', swid: '', clinic, app_type: '350 S APP', doctor: '', email: '', priority: '2-Day', cartridges: '', shock_reported: '', notes, created_by: 'Taylor', dest: 'rts' }); } catch (e) { out.ciErr = String(e); } await new Promise(r => setTimeout(r, 80)); window.__stockW = writes.find(x => x.table === 'stock_records' && x.op === 'insert') || null; const w = writes.find(x => x.table === 'service_requests' && x.op === 'insert'); return w ? (Array.isArray(w.payload) ? w.payload[0] : w.payload) : null; };
    const a = await ci('Acru Health La Mesa', 'please check motor'); out.stockW = window.__stockW && (Array.isArray(window.__stockW.payload) ? window.__stockW.payload[0] : window.__stockW.payload); const c = await ci('Acru Health La Mesa', ''); const d = await ci('', 'just a note'); const e = await ci('TRT Stock', ''); const f = await ci('Unknown', '');
    const pick = (x) => x && { clinic: x.clinic_name, swid: x.swid, tech: x.tech_notes, ci: x.check_in_notes };
    out.ci = { a: pick(a), c: pick(c), d: pick(d), e: pick(e), f: pick(f) };
    return out;
  }, { users, rows });
  await b.close();
  ok(r.pile > 20 && r.bad.length === 0, 'checked ' + r.pile + ' real units in the TRT Stock pile: never "TRT Stock", never invented, blank only when nothing records it ' + JSON.stringify(r.bad.slice(0, 3)));
  console.log('      pile ' + r.pile + ': ' + r.fromOwnName + ' from the unit\'s own clinic name, ' + r.fromNote + ' from a note, ' + r.fromHistory + ' from earlier jobs, ' + r.blank + ' still blank (nothing records where they came from)');
  ok(r.dirLater === '' && r.dirBoth === 'Earlier Clinic', 'only a job BEFORE the stock entry can be the origin: later-only gives "' + r.dirLater + '", with an earlier one gives "' + r.dirBoth + '"');
  ok(r.synth.came === "O&#39;Dell Chiropractic" && r.synth.ret === 'Acru Health' && r.synth.none === '', 'the "Came from" note and the "Returned to TRT Stock from" note are both read, and a unit with neither is blank: ' + JSON.stringify(r.synth));
  ok(r.tab[0] && r.tab[0].includes('Came from O&#39;Dell Chiropractic') === false && /Came from O.Dell Chiropractic/.test(r.tab[0]) && !/Came from/.test(r.tab[1] || ''), 'the TRT Stock tab prints "Came from <clinic>" only where it is known: ' + JSON.stringify(r.tab));
  ok(/Came from O(&#39;|')Dell Chiropractic/.test(r.held), 'the held-units table prints it too: ' + r.held);
  ok(r.billSame === '' || r.billSame === false || r.billSame === 'n/a', 'billing is untouched: the export clinic rule ignores the new note (' + JSON.stringify(r.billSame) + ')');
  const ci = r.ci;
  ok(ci.a && ci.a.clinic === 'TRT Stock' && ci.a.swid === 0 && ci.a.tech === null && ci.a.ci === 'please check motor | Came from Acru Health La Mesa', 'Check-In to TRT Stock with a clinic typed: the unit is still "TRT Stock", the check-in note keeps the clinic, and the tech notes stay empty (Isaac 2026-11-04): ' + JSON.stringify(ci.a));
  ok(ci.c && ci.c.tech === null && ci.c.ci === 'Came from Acru Health La Mesa', 'with no other note the check-in note is just "Came from <clinic>" and the tech notes stay empty');
  ok(ci.d && ci.d.ci === 'just a note' && ci.d.tech === null && ci.e && ci.e.ci === null && ci.e.tech === null && ci.f && ci.f.ci === null && ci.f.tech === null, 'no clinic, "TRT Stock" or "Unknown" typed: nothing is added to the check-in note, and the tech notes are always empty (' + JSON.stringify([ci.d && ci.d.ci, ci.e && ci.e.ci, ci.f && ci.f.ci]) + ')');
  ok(r.stockW && r.stockW.condition === 'needs_work' && r.stockW.app_sn === 'OP155S99111', 'a unit Taylor checks in to TRT Stock gets a Needs Work stock record (never Ready, never left unsorted): ' + JSON.stringify(r.stockW));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
