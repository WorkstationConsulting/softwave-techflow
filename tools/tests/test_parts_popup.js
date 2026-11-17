// Parts Replaced / Reason is a field that opens a dialog (Isaac 2026-11-17). Rules: the real chips stay the single source of truth,
// so every existing rule (no-problem-found exclusive, save reads getRepairTags) must still hold, Cancel restores, Done keeps.
const path = require('path');
const { chromium } = require('../lib/env').playwright; const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    const out = {}; const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.toast = () => {};
    APP.data.repairParts = ['no-problem-found', 'electrode-replaced', 'cable', 'handle', 'trigger', 'display'];
    document.body.insertAdjacentHTML('beforeend', '<div id="tpanel" class="job-inline-update" style="position:fixed;top:10px;left:10px;width:560px;z-index:700;display:block"><div id="jp-t1">' + repairTagChipsHtml('cable', 'jp-t1') + '</div></div>');
    const trig = () => document.querySelector('.parts-trigger[data-parts-for="jp-t1"]');
    out.realHidden = getComputedStyle(document.querySelector('#jp-t1 .parts-pool')).display === 'none';
    out.initial = trig().querySelector('.pt-val').textContent;
    trig().click(); await tick();
    const m = document.getElementById('partsModal'); out.open = !!m; out.title = m && m.querySelector('.parts-title').textContent;
    out.mirrorTags = m ? [...m.querySelectorAll('.hf-btn')].map(x => x.dataset.tag) : [];
    out.mirrorOn0 = m ? [...m.querySelectorAll('.hf-btn.on')].map(x => x.dataset.tag) : [];
    const mir = (t) => [...document.querySelectorAll('#partsModal .hf-btn')].find(x => x.dataset.tag === t);
    mir('handle').click(); await tick();
    out.afterHandle = getRepairTags('jp-t1'); out.summaryLive = trig().querySelector('.pt-val').textContent;
    mir('no-problem-found').click(); await tick();
    out.afterNpf = getRepairTags('jp-t1');
    mir('trigger').click(); await tick();
    out.afterTrigger = getRepairTags('jp-t1');
    out.mirrorMatches = [...document.querySelectorAll('#partsModal .hf-btn.on')].map(x => x.dataset.tag).join(', ') === getRepairTags('jp-t1');
    out.shot = !!document.querySelector('#partsModal .parts-card');
    closePartsModal(true); await tick();
    out.closedCancel = !document.getElementById('partsModal'); out.afterCancel = getRepairTags('jp-t1'); out.summaryAfterCancel = trig().querySelector('.pt-val').textContent;
    trig().click(); await tick(); mir('display').click(); await tick(); closePartsModal(false); await tick();
    out.afterDone = getRepairTags('jp-t1'); out.summaryDone = trig().querySelector('.pt-val').textContent;
    setRepairTags('jp-t1', 'handle, cable'); await tick(); out.summaryProgrammatic = trig().querySelector('.pt-val').textContent;
    trig().click(); await tick(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await tick(); out.escCloses = !document.getElementById('partsModal');
    return out;
  });
  ok(r.realHidden, 'the real chips stay in the card, hidden');
  ok(r.initial === 'cable', 'the field shows what is already chosen: ' + r.initial);
  ok(r.open && r.title === 'Parts Replaced / Reason', 'clicking the field opens the dialog with the same title');
  ok(JSON.stringify(r.mirrorTags) === JSON.stringify(['no-problem-found', 'electrode-replaced', 'cable', 'handle', 'trigger', 'display']), 'the dialog lists exactly the same parts: ' + r.mirrorTags.join(','));
  ok(JSON.stringify(r.mirrorOn0) === '["cable"]', 'the one already chosen is shown selected');
  ok(r.afterHandle === 'cable, handle' && /cable/.test(r.summaryLive) && /handle/.test(r.summaryLive), 'choosing a part selects the real chip and the field updates behind the dialog: ' + r.afterHandle);
  ok(r.afterNpf === 'no-problem-found', 'no problem found still clears every other part: ' + r.afterNpf);
  ok(r.afterTrigger === 'trigger', 'choosing a real part still clears no problem found: ' + r.afterTrigger);
  ok(r.mirrorMatches, 'the dialog always mirrors the real chips');
  ok(r.closedCancel && r.afterCancel === 'cable' && r.summaryAfterCancel === 'cable', 'Cancel puts the parts back the way they were: ' + r.afterCancel);
  ok(r.afterDone === 'cable, display' && /display/.test(r.summaryDone), 'Done keeps the choice: ' + r.afterDone);
  ok(/handle/.test(r.summaryProgrammatic) && /cable/.test(r.summaryProgrammatic), 'a change made by code (auto-select, restore) shows in the field: ' + r.summaryProgrammatic);
  ok(r.escCloses, 'Escape closes it');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  // screenshot of the open dialog
  await pg.evaluate(() => { [...document.body.children].forEach(c => { if (c.id !== 'tpanel') c.style.display = 'none'; }); document.getElementById('tpanel').style.display = 'none'; APP.data.repairParts = ['no-problem-found', 'electrode-replaced', 'cable', 'handle', 'trigger', 'display', 'lens', 'battery', 'pcb', 'cap', 'switch']; document.body.insertAdjacentHTML('beforeend', '<div id="jp-t2" style="display:none">' + repairTagChipsHtml('cable,handle', 'jp-t2') + '</div>'); openPartsModal('jp-t2'); });
  await pg.waitForTimeout(300); await pg.screenshot({ path: 'C:/tmp/parts_modal.png' });
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
