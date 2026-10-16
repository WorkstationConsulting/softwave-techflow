// "Waiting for Replacement" -- the two lists, the real renderers, today's real records.
const fs = require('fs');
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 200)); return j; };
const iso = (row) => { const o = {}; for (const [k, v] of Object.entries(row)) o[k] = (typeof v === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(v)) ? new Date(v.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString() : v; return o; };

(async () => {
  const data = { raw: (await q(`SELECT * FROM service_requests;`)).map(iso), users: await q(`SELECT user_id, name FROM users;`) };
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 180)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3500);
  const out = await pg.evaluate((d) => {
    APP.data.users = d.users;
    APP.data.service = d.raw.map(x => mapServiceRow(x, {}));
    const res = {};
    const waiting = APP.data.service.filter(r => r.status === 'Waiting for Replacement');
    res.total = waiting.length;
    res.reasons = waiting.reduce((m, r) => { const k = waitingReason(r).key; m[k] = (m[k] || 0) + 1; return m; }, {});
    // a tech who has some of them
    const owner = waiting.map(r => r.technician).filter(Boolean)[0];
    res.owner = owner; res.mine = waiting.filter(r => r.technician === owner).length;
    APP.session = { name: owner, user_id: 'u', role: 'tech' };
    document.body.insertAdjacentHTML('beforeend',
      '<div id="waitingReplacementSection" style="display:none"><div class="sh">Waiting for Replacement <span id="waitingReplacementCounts"></span></div><div id="waitingReplacementStockAlert"></div><div id="waitingReplacementJobs"></div></div>'
      + '<span id="backlogPanelCounts"></span><span id="backlogTabCount"></span><table><tbody id="backlogTabBody"></tbody></table><input id="backlogSearch"><input id="backlogDateFilter"><input type="checkbox" id="backlogNeedsReplOnly">');
    renderWaitingReplacement();
    res.title = document.getElementById('waitingReplacementCounts').textContent;
    res.cards = [...document.querySelectorAll('#waitingReplacementJobs .job-card')].map(c => c.innerText.replace(/\s+/g, ' '));
    renderBacklogTab();
    res.panel = document.getElementById('backlogPanelCounts').textContent;
    res.backlogCount = document.getElementById('backlogTabCount').textContent;
    res.sampleReasons = APP.data.service.filter(r => r.status === 'Backlog').map(r => ({ id: r.request_id, w: r.work_done, sn: r.replacement_sn, reason: waitingReason(r).key }));
    return res;
  }, data);

  console.log('[1] what the 16 "Waiting for Replacement" jobs are really waiting for');
  console.log('        total: ' + out.total + '   by reason: ' + JSON.stringify(out.reasons));
  const dbMts = data.raw.filter(r => !r.voided && r.status === 'waiting_replacement' && (r.work_done || '').toUpperCase() === 'REPAIR-SENT TO MTS').length;
  ok('the count of "waiting for MTS to send it back" matches the database', out.reasons.mts === dbMts, out.reasons.mts + ' vs ' + dbMts);
  ok('every job is accounted for in exactly one reason', Object.values(out.reasons).reduce((a, b) => a + b, 0) === out.total);

  console.log('\n[2] Active Jobs (' + out.owner + '\'s own list)');
  console.log('        title: ' + out.title);
  ok('it says how many are yours AND how many there are in total', new RegExp('^\\u00b7 ' + out.mine + ' yours \\u00b7 ' + out.total + ' in total').test(out.title), out.title);
  ok('it says what they are waiting for', /waiting for MTS to send it back/.test(out.title));
  ok('every card says why it is waiting', out.cards.length === out.mine && out.cards.every(c => /Sent to MTS · waiting for it back|Needs a replacement unit/.test(c)), out.cards.length + ' cards');

  console.log('\n[3] Held Units: the other list');
  console.log('        header: ' + out.panel);
  ok('it uses the same numbers and the same words as Active Jobs', out.panel.includes(out.total + ' in total') && out.panel.includes('waiting for MTS to send it back'));
  ok('it says which list it is (Backlog) so the two are not mistaken for one', /\(Backlog\)/.test(out.panel));

  console.log('\n[4] the one job that truly needs a replacement unit');
  const needs = out.sampleReasons.filter(x => x.reason === 'unit');
  ok('a replacement-type job with no replacement serial is named as needing a unit', needs.length >= 1 && needs.every(x => !x.sn), needs.map(x => x.id).join(', '));
  ok('a job that already has its replacement serial is not', out.sampleReasons.filter(x => x.sn).every(x => x.reason !== 'unit'));
  ok('the page throws no error', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
