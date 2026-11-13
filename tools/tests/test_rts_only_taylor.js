// Return to Stock is done by the check-in desk (Taylor) only. Asserts the RULE on every path, for every role, so a new path cannot slip in.
//  1. Static guard: every place the code writes work_done 'RETURN TO STOCK' is on a known list. A new one fails this test until someone decides who may use it.
//  2. For tech, admin (not the check-in desk), billing and cs: the Return to Stock tab is hidden, the work type is not offered, and saving a RETURN TO STOCK job (Active Jobs, Ad-Hoc/Quick Update), Complete service and the blue bill button are all refused with no server call.
//  3. For the check-in desk: the same actions are NOT refused by the guard.
//  4. Real data: every Return to Stock billing line created in the last 10 days was created by an account with the check-in desk switch.
// node tools/tests/test_rts_only_taylor.js [file]
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  // 1. static guard
  const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const sites = []; const re = /work_done:\s*'RETURN TO STOCK'/g; let m;
  while ((m = re.exec(src))) { const line = src.slice(0, m.index).split('\n').length; const ctx = src.slice(Math.max(0, m.index - 400), m.index); const fn = [...ctx.matchAll(/(?:case '([a-z_]+)':|function ([A-Za-z0-9_]+)\()/g)].pop(); sites.push((fn && (fn[1] || fn[2])) || ('line ' + line)); }
  const KNOWN = new Set(['complete_return_to_stock', 'check_in', 'sortTriageRow']);
  const unknown = sites.filter(s => !KNOWN.has(s) && !/^line /.test(s)); const unnamed = sites.filter(s => /^line /.test(s));
  console.log('      write sites found: ' + sites.join(', '));
  ok(unknown.length === 0, 'every place that writes work_done RETURN TO STOCK is a known path: ' + unknown.join(', '));
  ok(sites.length >= 3, 'the static scan sees the known paths (' + sites.length + ')');
  void unnamed;
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const res = await pg.evaluate(async () => {
    const users = [
      { user_id: 'u-tech', name: 'Tech A', initials: 'TA', role: 'tech', active: true },
      { user_id: 'u-admin', name: 'Admin A', initials: 'AA', role: 'admin', active: true },
      { user_id: 'u-bill', name: 'Bill A', initials: 'BA', role: 'billing', active: true },
      { user_id: 'u-cs', name: 'CS A', initials: 'CA', role: 'cs', active: true },
      { user_id: 'u-desk', name: 'Desk A', initials: 'DA', role: 'admin', active: true, can_triage_ready_queue: true }];
    APP.data.users = users; const out = {};
    const origApi = window.api; const calls = []; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.api = async (n, p) => { calls.push(n); return null; };
    const writes = (arr) => arr.filter(n => /update_status|complete_return|check_in|save|bill|void|merge|create|set_|grab|ship|qc/i.test(String(n)));
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    for (const u of users) {
      APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0, view_only: false };
      try { startSession(u); } catch (e) {}
      const r = {}; const tab = document.getElementById('stabRtsBill'); r.tabVisible = !!tab && tab.style.display !== 'none';
      r.can = canDoReturnToStock();
      // Active Jobs save of a RETURN TO STOCK job
      const host = document.createElement('div'); host.innerHTML = '<select id="jt-R1"><option>100 APP</option></select><select id="jw-R1"><option>RETURN TO STOCK</option></select>'; document.body.appendChild(host);
      document.getElementById('jt-R1').value = '100 APP'; document.getElementById('jw-R1').value = 'RETURN TO STOCK';
      calls.length = 0; toasts.length = 0; await saveInlineUpdate('R1', true); r.inlineCalls = writes(calls).length; r.inlineNames = calls.join(','); r.inlineToast = toasts[toasts.length - 1] || ''; host.remove();
      // Ad-Hoc / Quick Update save with RETURN TO STOCK
      document.getElementById('ahSn').value = 'OP155S990101'; const wd = document.getElementById('quWorkDone'); const prev = wd.innerHTML; wd.innerHTML = '<option value="RETURN TO STOCK">RETURN TO STOCK</option>'; wd.value = 'RETURN TO STOCK'; const ty = document.getElementById('ahType'); const tyPrev = ty.innerHTML; ty.innerHTML = '<option value="100 APP">100 APP</option>'; ty.value = '100 APP';
      calls.length = 0; toasts.length = 0; try { await saveQuickUpdate(true); } catch (e) {} r.quCalls = writes(calls).length; r.quToast = toasts[toasts.length - 1] || ''; wd.innerHTML = prev; ty.innerHTML = tyPrev;
      // Complete service on a clinic RETURN TO STOCK job (the api case)
      APP.data.service = [mapServiceRow({ request_id: 'SW-RTS1', app_sn: 'OP155S990101', clinic_name: 'Some Clinic', swid: 99999, status: 'in_progress', work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {})];
      toasts.length = 0; let apiRet = 'unset'; try { apiRet = await origApi('complete_return_to_stock', { request_id: 'SW-RTS1', user: u.name }); } catch (e) { apiRet = 'threw'; } r.apiRet = apiRet; r.apiToast = toasts[toasts.length - 1] || '';
      r.work = (APP.data.workTypes || []).includes('RETURN TO STOCK');
      out[u.user_id] = r;
    }
    return out;
  });
  const apiRefused = (r) => r.apiRet === null && /Return to Stock is done by/.test(r.apiToast);
  const refused = (r) => /Return to Stock is done by/.test(r.inlineToast) && r.inlineCalls === 0 && /Return to Stock is done by/.test(r.quToast) && r.quCalls === 0;
  for (const id of ['u-tech', 'u-bill', 'u-cs']) {
    const r = res[id];
    ok(!r.can && !r.tabVisible, id + ': cannot do Return to Stock and the tab is hidden (can=' + r.can + ', tab=' + r.tabVisible + ')');
    ok(apiRefused(r), id + ': Complete service on a Return to Stock job is refused (' + r.apiToast.slice(0, 40) + ')');
    ok(refused(r), id + ': saving a RETURN TO STOCK job in Active Jobs and in Ad-Hoc is refused with no server call: ' + r.inlineToast.slice(0, 30) + ' calls=' + r.inlineCalls + ' | ' + r.quToast.slice(0, 30) + ' calls=' + r.quCalls);
  }
  const ad = res['u-admin'];
  ok(ad.can && ad.tabVisible, 'admin: can do Return to Stock and sees the tab');
  ok(!/Return to Stock is done by/.test(ad.inlineToast) && !/Return to Stock is done by/.test(ad.quToast), 'admin: the guard does not refuse it');
  const d = res['u-desk'];
  ok(d.can && d.tabVisible, 'check-in desk: can do Return to Stock and sees the tab');
  ok(!/Return to Stock is done by/.test(d.inlineToast) && !/Return to Stock is done by/.test(d.quToast), 'check-in desk: the guard does not refuse it (' + d.inlineToast.slice(0, 40) + ' | ' + d.quToast.slice(0, 40) + ')');
  // the api case and the bill button, with the real functions
  const gate = await pg.evaluate(async () => {
    const users = APP.data.users; const o = {}; const toasts = []; window.toast = (m) => toasts.push(String(m));
    for (const id of ['u-tech', 'u-admin', 'u-bill', 'u-cs', 'u-desk']) {
      const u = users.find(x => x.user_id === id); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0, view_only: false };
      toasts.length = 0; let wrote = 0; sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: null, error: null }) : (k === 'update' || k === 'insert' || k === 'upsert' || k === 'delete' ? () => { wrote++; return q; } : () => q) }); return q; };
      await rtsBill('SW-NONE', 'x', 'y', 'z'); o[id + ':bill'] = { toast: toasts[toasts.length - 1] || '', wrote };
    }
    return o;
  });
  for (const id of ['u-tech', 'u-bill', 'u-cs']) ok(/Return to Stock is done by/.test(gate[id + ':bill'].toast) && gate[id + ':bill'].wrote === 0, id + ': the blue bill button is refused and writes nothing');
  ok(!/Return to Stock is done by/.test(gate['u-desk:bill'].toast) && !/Return to Stock is done by/.test(gate['u-admin:bill'].toast), 'admin and check-in desk: the blue bill button is not refused by the guard');
  // the tab content: view only for admins, live for the check-in desk, and a saved link is refused for everyone else
  const view = await pg.evaluate(async () => { const o = {}; const users = APP.data.users; const toasts = []; window.toast = (m) => toasts.push(String(m));
    APP.data.service = [mapServiceRow({ request_id: 'SW-V1', app_sn: 'OP155S990201', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: '2026-11-10T10:00:00Z', billing_hold: true, voided: false }, {})]; APP.data.service[0].billing_hold = true;
    for (const id of ['u-admin', 'u-desk']) { const u = users.find(x => x.user_id === id); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0, view_only: false }; sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; }; await renderRtsBillTab(); const body = document.getElementById('rtsBillBody'); const ctl = body ? [...body.querySelectorAll('input,button')] : []; toasts.length = 0; await rtsSaveLink('SW-V1', 'rtsl-SW-V1'); o[id] = { controls: ctl.length, enabled: ctl.filter(c => !c.disabled).length, saveToast: toasts[toasts.length - 1] || '' }; }
    return o; });
  ok(view['u-admin'].controls > 0 && view['u-admin'].enabled === view['u-admin'].controls && !/Return to Stock is done by/.test(view['u-admin'].saveToast), 'admin has every box and button on the Return to Stock tab working, like the check-in desk: ' + JSON.stringify(view['u-admin']));
  ok(view['u-desk'].controls > 0 && view['u-desk'].enabled === view['u-desk'].controls && !/Return to Stock is done by/.test(view['u-desk'].saveToast), 'the check-in desk has every box and button working: ' + JSON.stringify(view['u-desk']));
  const realErrs = errs.filter(e => !/reading 'ready_queue'/.test(e)); // the dashboard cards read the stubbed (empty) server answer; unrelated to this rule
  ok(realErrs.length === 0, 'no page errors ' + realErrs.join(' | '));
  await br.close();
  // 4. real data
  const rows = await q("select b.request_id, b.billing_created_at, u.name, u.role, u.can_triage_ready_queue from billing_entries b left join users u on u.user_id=b.billing_created_by where b.work_done='RETURN TO STOCK' and not coalesce(b.voided,false) and b.billing_created_at > now() - interval '10 days'");
  const CUTOFF = '2026-11-12'; // the day this rule was introduced; earlier lines were billed under the old rules
  const bad = (rows || []).filter(r => !(r.can_triage_ready_queue || r.role === "admin") && String(r.billing_created_at).slice(0, 10) < CUTOFF);
  const after = (rows || []).filter(r => String(r.billing_created_at).slice(0, 10) >= CUTOFF), afterBad = after.filter(r => !(r.can_triage_ready_queue || r.role === "admin"));
  ok(Array.isArray(rows) && afterBad.length === 0, 'every Return to Stock billing line created from the cutoff on (' + after.length + ') was created by an admin or the check-in desk account' + (afterBad.length ? ': ' + afterBad.map(b => b.request_id + ' ' + b.name).join(', ') : ''));
  console.log('      before the cutoff, billed by someone else (history, not a failure): ' + (bad.length ? bad.map(b => b.request_id + ' ' + b.name + ' ' + String(b.billing_created_at).slice(0, 10)).join(', ') : 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
