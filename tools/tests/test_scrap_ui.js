// Scrap in a real Active Jobs card (Isaac 2026-11-02): picking Scrap on a clinic's unit reveals the replacement box (optional, no asterisk); on a TRT Stock unit it stays hidden; other work types are unchanged.
// Real page, real rows, every server call stubbed (nothing is written).
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q('select user_id, name, initials, role, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only, active from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(({ users, raw }) => {
    window.toast = () => {}; window.confirm = () => true;
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true;
    const tech = users.find(u => u.role === 'tech' && u.active) || users[0];
    APP.session = { user_id: tech.user_id, name: tech.name, initials: tech.initials, role: 'tech', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    const mk = (id, clinic) => Object.assign({}, APP.data.service.find(x => x.status === 'In Progress') || APP.data.service[0], { request_id: id, clinic, technician: tech.name, status: 'In Progress', voided: false, work_done: '', replacement_sn: '' });
    APP.data.service.unshift(mk('SW-S0001', 'Fake Clinic'), mk('SW-S0002', 'TRT Stock'));
    document.getElementById('view-mywork').classList.add('on'); goTo; renderActiveJobs();
    const out = {};
    for (const [id, tag] of [['SW-S0001', 'clinic'], ['SW-S0002', 'stock']]) {
      const sel = document.getElementById('jw-' + id); out[tag + 'Card'] = !!sel; if (!sel) continue;
      const show = (w) => { if (![...sel.options].some(o => o.value === w)) { const o = document.createElement('option'); o.value = w; o.textContent = w; sel.appendChild(o); } sel.value = w; onInlineWorkChange(id); const g = document.getElementById('jr-' + id); return g ? g.style.display : 'no-group'; };
      out[tag] = { scrap: show('SCRAP'), refurb: show('REFURB'), repl: show('REPLACEMENT') };
      show('SCRAP'); const star = document.querySelector('#jr-' + id + ' .wip-label'); out[tag].label = star ? star.textContent : '';
    }
    return out;
  }, { users, raw });
  await b.close();
  ok(r.clinicCard && r.stockCard, 'both test cards drew');
  ok(r.clinic && r.clinic.scrap === 'block', 'Scrap on a clinic\'s unit shows the replacement box (' + (r.clinic && r.clinic.scrap) + ')');
  ok(r.clinic && !/\*/.test(r.clinic.label), 'it is optional: no required asterisk on its labels (' + (r.clinic && r.clinic.label) + ')');
  ok(r.clinic && r.clinic.refurb === 'none' && r.clinic.repl === 'block', 'other work types are unchanged: Refurb hides it, Replacement shows it');
  ok(r.stock && r.stock.scrap === 'none', 'Scrap on a TRT Stock unit keeps it hidden (' + (r.stock && r.stock.scrap) + ')');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
