// Electrode replaced is ticked automatically for a Refurb; if the work type is switched away from a refurb, that automatic tick is cleared again (Isaac 2026-11-12).
// A tick made by hand, or one that was already saved, is never cleared.
// node tools/tests/test_electrode_autoselect.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(() => {
    window.toast = () => {}; const out = {};
    const mk = (id, on) => { document.getElementById(id)?.remove(); const d = document.createElement('div'); d.id = id; d.innerHTML = '<button class="hf-btn' + (on ? ' on' : '') + '" data-tag="electode-replaced" onclick="toggleRepairTagChip(this, \'' + id + '\')">electrode</button><button class="hf-btn" data-tag="no-problem-found">none</button>'; document.body.appendChild(d); return d.querySelector('[data-tag="electode-replaced"]'); };
    const on = (c) => c.classList.contains('on');
    let c = mk('t1', false); autoSelectElectrodeIfRefurb('REFURB', 't1'); out.autoOn = on(c); autoSelectElectrodeIfRefurb('CHECKED/CLEANED', 't1'); out.clearedAfterSwitch = !on(c);
    c = mk('t2', false); autoSelectElectrodeIfRefurb('REPAIR-REFURB', 't2'); out.rrOn = on(c); autoSelectElectrodeIfRefurb('REPAIR', 't2'); out.rrCleared = !on(c);
    c = mk('t3', false); c.click(); autoSelectElectrodeIfRefurb('REFURB', 't3'); autoSelectElectrodeIfRefurb('CHECKED/CLEANED', 't3'); out.manualKept = on(c);
    c = mk('t4', true); autoSelectElectrodeIfRefurb('REFURB', 't4'); autoSelectElectrodeIfRefurb('CHECKED/CLEANED', 't4'); out.savedKept = on(c);
    c = mk('t5', false); autoSelectElectrodeIfRefurb('REFURB', 't5'); c.click(); c.click(); autoSelectElectrodeIfRefurb('CHECKED/CLEANED', 't5'); out.touchedKept = on(c);
    c = mk('t6', false); autoSelectElectrodeIfRefurb('REFURB', 't6'); autoSelectElectrodeIfRefurb('CHECKED/CLEANED', 't6'); autoSelectElectrodeIfRefurb('REFURB', 't6'); out.backOn = on(c);
    return out; });
  await br.close();
  ok(r.autoOn && r.clearedAfterSwitch, 'Refurb ticks the electrode by itself, and switching to Checked/Cleaned clears that automatic tick');
  ok(r.rrOn && r.rrCleared, 'the same for Repair + Refurb then Repair');
  ok(r.manualKept, 'an electrode ticked by hand is never cleared');
  ok(r.savedKept, 'an electrode that was already ticked (saved) is never cleared');
  ok(r.touchedKept, 'once the person has clicked the chip themselves, it stays as they left it');
  ok(r.backOn, 'switching back to a refurb ticks it again');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
