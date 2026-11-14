// Tech notes carry the name of the person who left them (Isaac 2026-11-14).
// node tools/tests/test_note_author.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    const t = tagTechNote; const o = {};
    o.fresh = t('replaced the motor', '', '', 'Robert');
    o.unchanged = t('[Magen] x', '[Magen] x', '', 'Robert');
    o.edited = t('[Magen] x and y', '[Magen] x', '', 'Robert');
    o.sameAuthorEdit = t('[Robert] a and b', '[Robert] a', '', 'Robert');
    o.withCheckIn = t('Came from X Clinic | extra work', 'Came from X Clinic', 'Came from X Clinic', 'Robert');
    o.checkInOnly = t('Came from X Clinic', '', 'Came from X Clinic', 'Robert');
    o.empty = t('   ', 'old', '', 'Robert');
    o.noName = t('hello', '', '', '');
    o.spaces = t('  hello  ', '', '', 'Robert');
    o.splitStillWorks = (() => { const stored = t('Came from X Clinic | extra work', 'Came from X Clinic', 'Came from X Clinic', 'Robert'); return splitTicketNotes({ check_in_notes: 'Came from X Clinic', tech_notes: stored }).tech; })();
    // end to end: the Active Jobs note box
    APP.session = { user_id: 'u1', name: 'Robert', role: 'tech', colorIdx: 0 };
    APP.data.service = [mapServiceRow({ request_id: 'SW-N1', app_sn: 'OP155990601', clinic_name: 'Some Clinic', swid: 9, status: 'in_progress', work_done: 'REPAIR', app_type: '100 APP', tech_notes: 'Fish & chips', check_in_notes: '', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {})];
    const d = document.createElement('div'); d.innerHTML = '<input id="jn-SW-N1">'; document.body.appendChild(d);
    document.getElementById('jn-SW-N1').value = 'Fish & chips'; o.e2eUnchanged = inlineNoteValue('SW-N1');
    document.getElementById('jn-SW-N1').value = 'Fish & chips and more'; o.e2eChanged = inlineNoteValue('SW-N1');
    return o; });
  await br.close();
  ok(r.fresh === '[Robert] replaced the motor', 'a new note gets the name in front: ' + r.fresh);
  ok(r.unchanged === '[Magen] x', 'an unchanged note keeps its author: ' + r.unchanged);
  ok(r.edited === '[Robert] x and y', 'a note edited by someone else gets the new name in place of the old tag: ' + r.edited);
  ok(r.sameAuthorEdit === '[Robert] a and b', 'editing your own note does not stack tags: ' + r.sameAuthorEdit);
  ok(r.withCheckIn === 'Came from X Clinic | [Robert] extra work', 'the check-in copy stays first and the tag goes in front of the tech\'s own text: ' + r.withCheckIn);
  ok(r.checkInOnly === 'Came from X Clinic', 'a note that is only the check-in text is left alone');
  ok(r.empty === '   ', 'an empty note is never tagged');
  ok(r.noName === 'hello', 'with no signed-in name nothing is added');
  ok(r.spaces === '[Robert] hello', 'extra spaces are trimmed: ' + r.spaces);
  ok(r.splitStillWorks === '[Robert] extra work', 'the notes screens still split the check-in text from the tech\'s note: ' + r.splitStillWorks);
  ok(r.e2eUnchanged === 'Fish & chips' && r.e2eChanged === '[Robert] Fish & chips and more', 'in the Active Jobs box, a note with special characters that was not changed stays as is, and a changed one is tagged: ' + r.e2eUnchanged + ' / ' + r.e2eChanged);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
