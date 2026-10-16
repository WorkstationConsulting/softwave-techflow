// Leithan (Final QC) sees an enabled "→ TRT Stock" button on every row, and it asks before doing anything. Real rows. Optional argv[2] = file to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 2500`);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async ([users, raw]) => {
    const me = users.find(u => u.name === 'Leithan'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(x => mapServiceRow(x, {})); buildNav();
    window.__calls = []; const realApi = window.api; window.api = async (n, p) => { window.__calls.push(n); return n === 'list_final_qc' ? realApi(n, p) : { status: 'ok' }; };
    let confirms = []; window.confirm = (m) => { confirms.push(m); return false; };
    try { goTo('finalqc'); } catch (e) {}
    finalQcCache = await realApi('list_final_qc'); finalQcCanFinalHere = true; renderFinalQcList();
    const btns = [...document.querySelectorAll('#finalQcList .qc-btn')].filter(x => /TRT Stock/.test(x.textContent));
    const rows = document.querySelectorAll('#finalQcList .qi').length; window.__dbg = { cache: finalQcCache.length, html: document.getElementById('finalQcList').innerHTML.length, canHere: typeof finalQcCanFinalHere !== 'undefined' ? finalQcCanFinalHere : 'undef', statuses: [...new Set(APP.data.service.map(x=>x.status))].join(','), pend: APP.data.service.filter(x=>x.status==='Pending Final QC').length, sample: (document.getElementById('finalQcList').innerHTML||'').slice(0,300) };
    const user = { elec: hasElecSafetyAccess(), can: canFinalQC() };
    const sentLines = [...document.querySelectorAll('#finalQcList .qi .qi-sent')].map(x => x.innerText);
    const cs = [...document.querySelectorAll('#finalQcList .qc-row')].find(x => /OP155S006146/.test(x.innerText));
    if (btns[0]) btns[0].click();
    await new Promise(r => setTimeout(r, 200));
    return { sentLines, countryside: cs ? cs.querySelector('.qi-sent') && cs.querySelector('.qi-sent').innerText : null, dbg: window.__dbg, rows, buttons: btns.length, disabled: btns.filter(x => x.disabled).length, user, confirms, calls: window.__calls.filter(c => c === 'final_qc') };
  }, [users, raw]);
  console.log(JSON.stringify(r.dbg)); console.log(JSON.stringify({ rows: r.rows, buttons: r.buttons, disabled: r.disabled, user: r.user }));
  ok(r.user.can && r.user.elec, 'the test user is Leithan with Final QC and electrical safety access');
  ok(r.buttons > 0 && r.buttons === r.rows, 'every row in his Final QC list has a "→ TRT Stock" button (' + r.buttons + ' buttons, ' + r.rows + ' rows)');
  ok(r.sentLines.length === r.rows && r.sentLines.filter(x => !/^Service completed .* for carts/.test(x)).every(x => /^Sent to Final QC .* ET( by .*)? . (today|\d+ days? ago)$/.test(x.replace(/[\s  ]+/g, ' '))), 'every row says when it was sent, in plain words (' + r.sentLines.length + ' of ' + r.rows + '): ' + JSON.stringify(r.sentLines[0]));
  ok(r.countryside && /Wed, Sep 30, 1:5\d\s+PM ET by Michael/.test(r.countryside), 'Countryside Wellness (OP155S006146) shows: ' + JSON.stringify(r.countryside));
  ok(r.disabled === 0, 'none of them is locked behind the electrical safety test');
  ok(r.confirms.length === 1 && /TRT Stock backlog/.test(r.confirms[0]) && /never as a charge to the clinic/.test(r.confirms[0]), 'pressing it asks first, in plain words: ' + JSON.stringify((r.confirms[0] || '').split('\n').slice(2).join(' ')));
  ok(r.calls.length === 0, 'cancelling the question changes nothing');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
