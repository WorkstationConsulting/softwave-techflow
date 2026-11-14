// Third-party libraries are pinned and fingerprint-checked (security hardening 2026-11-14). The real libraries are fetched from the real CDNs.
// Rules: the page still loads with Supabase and Charts defined; Excel and PDF libraries still load on demand; a library whose bytes do not match the fingerprint is refused.
// node tools/tests/test_cdn_integrity.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [], bad = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (/integrity|SRI|Failed to find a valid digest/i.test(m.text()) && !/[?]x=[0-9]+/.test(m.text())) bad.push(m.text().slice(0, 140)); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(3500);
  const r = await pg.evaluate(async () => {
    const o = {}; o.supabase = typeof supabase !== 'undefined' && typeof supabase.createClient === 'function'; o.chart = typeof Chart !== 'undefined';
    o.tags = [...document.querySelectorAll('script[src]')].filter(s => /chart|supabase/.test(s.src)).map(s => ({ pinned: /supabase-js@\d+\.\d+\.\d+/.test(s.src) || /Chart\.js\/4\.4\.1/.test(s.src), integrity: !!s.integrity, cors: s.crossOrigin === 'anonymous' }));
    try { await ensureXLSX(); o.xlsx = typeof XLSX !== 'undefined'; } catch (e) { o.xlsx = 'ERR ' + e.message; }
    try { await ensurePDFLib(); o.pdflib = typeof PDFLib !== 'undefined'; } catch (e) { o.pdflib = 'ERR ' + e.message; }
    // a wrong fingerprint must be refused
    o.tamper = await new Promise(res => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js?x=' + Date.now(); s.integrity = 'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; s.crossOrigin = 'anonymous'; s.onload = () => res('LOADED'); s.onerror = () => res('refused'); document.head.appendChild(s); });
    return o; });
  await br.close();
  ok(r.supabase && r.chart, 'Supabase and Charts load with their fingerprints checked');
  ok(r.tags.length === 2 && r.tags.every(t => t.pinned && t.integrity && t.cors), 'both page libraries are pinned to an exact version and carry a fingerprint: ' + JSON.stringify(r.tags));
  ok(r.xlsx === true && r.pdflib === true, 'the Excel and PDF libraries still load on demand: ' + r.xlsx + ' / ' + r.pdflib);
  ok(r.tamper === 'refused', 'a library whose bytes do not match its fingerprint is refused: ' + r.tamper);
  ok(bad.length === 0, 'no fingerprint errors in the console ' + bad.join(' | '));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
