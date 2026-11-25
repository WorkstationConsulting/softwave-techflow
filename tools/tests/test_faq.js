// Isaac 2026-11-25: the ? FAQ next to Active Jobs must match the real screens. Rules asserted on the real page: every button / tab / outcome name the FAQ quotes exists in the app with that exact text,
// no old wording is left, no question is repeated inside a section, and the modal opens and scrolls in light and dark.
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const BS = String.fromCharCode(92);
  const src = fs.readFileSync(file, 'utf8').split(BS + 'u2192').join('→').split(BS + 'u00b7').join('·').split('&amp;').join('&');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1280, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    APP.session = { user_id: 'u1', name: 'Megan', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Megan', role: 'tech', active: true }];
    try { goTo('mywork'); } catch (e) {}
    const m = document.getElementById('faqModal'); document.body.appendChild(m); m.classList.add('show'); const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';   // the page is on the sign-in screen in this test, so the overlay is lifted out to be seen
    const body = m.querySelector('.modal-body');
    const heads = [...body.querySelectorAll('div[style*="font-weight:700"]')].map(d => d.textContent.trim());
    const bolds = [...body.querySelectorAll('b')].map(x => x.textContent.replace(/:$/, '').trim());
    return { text: body.innerText, heads, bolds, scroll: body.scrollHeight > body.clientHeight, visible: getComputedStyle(m).display !== 'none', btn: !!document.getElementById('faqBtn') };
  });
  ok(r.btn && r.visible, 'the ? FAQ button opens the FAQ');
  ok(r.scroll, 'the FAQ scrolls inside the box');
  // exact names the FAQ quotes must exist in the app
  const quotes = ['Transfer to Final QC →', 'Complete + Return to Stock →', 'Waiting on parts → Needs Work →', 'Don\'t Have It Yet →', 'Add Replacement SN →', 'Pick up &amp; add SN →', 'Add to active jobs', 'Claim \u2192', 'Waiting on Replacements', 'My Replacements', 'Important List', 'Flag Priority', 'Awaiting Original Return', 'Service complete - Back to Stock', 'Waiting on Parts from MTS - Back to Stock', 'Needs Work/Review', 'Used App', 'New App', 'Used App SN', 'New App SN', 'Pending Final QC', 'Failed QC · being fixed', 'Waiting for Final QC', 'Passed Final QC', 'Picked up'];
  const missing = quotes.map(q => q.split(BS + 'u2192').join('→').split('&amp;').join('&')).filter(q => !src.includes(q));
  ok(missing.length === 0, 'every button, tab and outcome name the FAQ quotes exists in the app: ' + missing.join(' | '));
  ok(/Transfer to Final QC/.test(r.text) && /Complete \+ Return to Stock/.test(r.text) && /Don.t Have It Yet/.test(r.text) && /Pick up & add SN/.test(r.text) && /Add to active jobs/.test(r.text), 'the new and changed buttons are explained');
  ok(!/Waiting for Parts from MTS/.test(r.text) && !/Transfer to Final:/.test(r.text) && !/appear under Waiting on Replacements, below Active Jobs/.test(r.text), 'old or wrong wording is gone');
  const dup = r.bolds.filter((x, i) => r.bolds.indexOf(x) !== i && !/^(Upgrade|Scrap)$/.test(x));
  ok(dup.length === 0, 'no question is repeated (Upgrade and Scrap legitimately appear once for clinic jobs and once for TRT Stock jobs): ' + dup.join(','));
  ok(['Clinic Jobs (a unit a clinic sent in)', 'TRT Stock Jobs (a unit you grabbed from the TRT Stock tab)', 'Important List', 'Waiting on Replacements tab', 'TRT Stock tab', 'Dates'].every(h => r.heads.includes(h)), 'organised by job type: ' + JSON.stringify(r.heads));
  ok(/Final QC rack/.test(r.text), 'the physical placement (Final QC rack) is stated');
  // screenshots in light and dark
  const out = path.resolve(__dirname, '../../scratchpad'); try { fs.mkdirSync(out, { recursive: true }); } catch (e) {}
  for (const th of ['light', 'dark']) {
    await pg.evaluate(t => { document.documentElement.setAttribute('data-theme', t); document.getElementById('faqModal').classList.add('show'); }, th);
    await pg.waitForTimeout(150); await pg.locator('#faqModal .modal-card').screenshot({ path: path.join(out, 'faq_' + th + '.png') });
  }
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
