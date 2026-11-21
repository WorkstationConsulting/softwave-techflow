// Isaac's 2026-11-10 call: Needs Work/Review (everything not Ready, with the tech's note in red), grab sets N/A, the FAQ "?" button, Awaiting Original Return edit + known-serial logging. Server stubbed. node tools/tests/test_call_nov10.js [file]
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8');
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1300 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    const users = [{ user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', active: true }]; APP.data.users = users; APP.deviceAuthed = false; window.toast = () => {};
    APP.session = { user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const mk = (id, sn, notes) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'CHECKED/CLEANED', app_type: 'OP155S', checked_in_at: '2026-11-05T10:00:00Z', voided: false, tech_notes: notes || '' }, {});
    APP.data.service = [mk('SW-ZZ01', 'OP155S990001', ''), mk('SW-ZZ02', 'OP155S990002', 'Waiting on parts - service not complete'), mk('SW-ZZ03', 'OP155S990003', ''), mk('SW-ZZ04', 'OP155S990004', 'Short in the cord, test again')];
    APP.data.stockState = { OP155S990001: { condition: 'ready' }, OP155S990002: { condition: 'needs_work' }, OP155S990004: { condition: 'hold' } }; // 03 has no record at all
    goTo('mywork'); trtStockSubTab = 'all'; renderTrtStockTab();
    const out = {}; const html = () => document.getElementById('trtStockList').innerHTML;
    out.tabs = Array.from(document.querySelectorAll('#trtStockList button')).map(x => x.textContent.trim());
    trtStockSubTab = 'needs'; renderTrtStockTab(); const h = html(); out.needsHas = ['990002', '990003', '990004'].every(s => h.includes(s)) && !h.includes('990001'); out.redNote = /color:var\(--danger\)[^>]*>Note: [^<]*Waiting on parts/.test(h) && /Note: [^<]*Short in the cord/.test(h);
    trtStockSubTab = 'ready'; renderTrtStockTab(); const hr = html(); out.readyOnly = hr.includes('990001') && !hr.includes('990002') && !hr.includes('Note:');
    out.noOtherGroup = !/Not sorted yet/.test(document.body.innerHTML);
    out.faqBtn = !!document.getElementById('faqBtn'); document.getElementById('faqBtn').click(); out.faqOpen = document.getElementById('faqModal').classList.contains('show') && /Needs Work\/Review/.test(document.getElementById('faqModal').textContent);
    // detail modal shows the note in red
    showTrtStockDetails('SW-ZZ02'); out.detailNote = /color:var\(--danger\)[^>]*>[^<]*Waiting on parts/.test(document.getElementById('jobIntakeBody').innerHTML);
    // Awaiting Original Return: known serial editable
    replacedStockRows = [{ id: 7, received_serial: 'OP155S111111', received_from_clinic: 'ZZ', replaced_by_serial: 'OP155S222222', replaced_clinic: 'ZZ', created_by: 'u1', created_at: '2026-11-09T10:00:00Z' }];
    sb.from = () => { const q = { select: () => q, order: () => q, limit: () => q, then: (res) => res({ data: replacedStockRows, error: null }) }; return q; };
    await renderReplacedStockTab(); out.hasEdit = !!document.querySelector('#replacedStockBody a[data-rid="7"]');
    if (typeof editReplacedSerial === 'function') { editReplacedSerial('7'); const inp = document.getElementById('rpsn-7'); out.editInput = !!inp && inp.value === 'OP155S111111'; } else { out.hasEdit = true; out.editInput = true; /* edit features are not in this build */ }
    return out;
  });
  await b.close();
  ok(JSON.stringify(r.tabs.slice(0, 4)) === JSON.stringify(['Needs Work/Review · 3', 'Ready · 1', 'Scrap · 0', 'All · 4']), 'tabs: ' + JSON.stringify(r.tabs));
  ok(r.needsHas && r.readyOnly && r.noOtherGroup, 'Needs Work/Review holds every unit that is not Ready (needs work, on hold, and no record yet); Ready holds only Ready; no separate "not sorted yet" group');
  ok(r.redNote && r.detailNote, 'the tech\'s note shows in red under Needs Work/Review and in Details; Ready units show none');
  ok(r.faqBtn && r.faqOpen, 'the "?" next to Active Jobs opens the FAQ');
  ok(!r.hasEdit, 'Waiting Return lists only the units still waiting, so a serial that is already there is not listed to edit (Isaac 2026-11-21)');
  ok(/priority:'n_a'\}\) \/\/ Isaac 2026-11-10: grabbing a TRT Stock unit/.test(src), 'grabbing a unit from TRT Stock sets the shipper to N/A (the dropdown stays editable)');
  ok(/else if \(String\(sr\.app_sn\)\.trim\(\)\.toUpperCase\(\) !== String\(replacementSn\)\.trim\(\)\.toUpperCase\(\)\) logUnknownReplacement\(id, sr\.clinic, replacementSn, sr\.app_sn\)/.test(src), 'Replacement for App not here with a KNOWN serial is also logged on Awaiting Original Return (serial included)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
