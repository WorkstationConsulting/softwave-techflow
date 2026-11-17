// Production patch 2026-11-17a: the visual package (Isaac 2026-11-17: "push the UI changes live, nothing that touches billing").
// WHAT IT IS: the stylesheet layer (one block swapped for the current one), the top bar with the main-places navigation, the Stats tiles, the Active Jobs card layout, the Live Room right-hand column,
//   the Important List name and menu place, the "Live" labels removed, the Return to Stock tab order, and five small navigation statements.
// WHAT IT IS NOT: no database call, no billing or export code, no Important board / Awaiting Original / recharge sheet / KPI changes. verify_static must show no added database writes or functions.
// Method: statements that differ from live only by this change are swapped whole (proved with _stm_region.js); renderActiveJobs and the markup get exact-once edits. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser');
const { build, locateMainScript, topLevelStatements } = require('./build_generic'); const { scrubHtml } = require('./scrub');
const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const once = (s, a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); return s.replace(a, () => b); };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const srcRaw = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8'); const src = srcRaw.replace(/\r\n/g, '\n');
  const min = (await terser.minify(locateMainScript(src).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const C = new Map(); topLevelStatements(min).forEach(s => { const n = nm(s.text); if (n && !C.has(n)) C.set(n, s.text); });
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAP = ['NAV_SECTIONS', 'CRUMBS', 'buildNav', 'goTo', 'init'], ADD = ['TOP_NAV_PICKS', 'topNavTarget', 'renderTopNav', 'closeTopNavMore', 'syncTopNav'];
  SWAP.forEach(n => { if (!C.has(n) || !Lm.has(n)) stop('missing statement ' + n); }); ADD.forEach(n => { if (!C.has(n)) stop('missing in source ' + n); if (Lm.has(n)) stop(n + ' already on live'); });
  // renderActiveJobs: three exact edits, with the replacement text taken from the current minified source
  const ra = Lm.get('renderActiveJobs').text, rn = C.get('renderActiveJobs');
  let raNew = ra;
  { // 1. stat tiles
    const a0 = ra.indexOf('document.getElementById("myStats").innerHTML='), a1 = ra.indexOf(';const todayNY=', a0), b0 = rn.indexOf('const statTile='), b1 = rn.indexOf(';const todayNY=', b0);
    if (a0 < 0 || a1 < 0 || b0 < 0 || b1 < 0) stop('stat tiles region'); raNew = raNew.slice(0, a0) + rn.slice(b0, b1) + raNew.slice(a1);
  }
  { // 2. Shipment Priority moves into the first row of fields
    const pS = raNew.indexOf('<div class="inline-grid">\\n          <div class="wip-field" style="grid-column:1/-1">\\n            <div class="wip-label">Shipment Priority</div>'); const cm = raNew.indexOf('\\x3c!-- Client-requested (2026-08-27): two-column', pS);
    if (pS < 0 || cm < 0) stop('priority block in live'); raNew = raNew.slice(0, pS) + raNew.slice(cm);
    const fS = rn.indexOf('<div class="wip-field">\\n            <div class="wip-label">Shipment Priority</div>'); const hid = '<div class="wip-field" style="display:none">\\n            <select class="wip-val" id="jw-${r.request_id}">'; const fE = rn.indexOf(hid, fS);
    if (fS < 0 || fE < 0) stop('priority field in source'); const field = rn.slice(fS, fE);
    raNew = once(raNew, hid, field + hid, 'hidden work field');
  }
  // 3. Tech Notes box (a note box that grows) and the Provider Form Link stay side by side
  raNew = once(raNew, '<input class="wip-val" id="jn-${r.request_id}" placeholder="Any notes..." value="${r.tech_notes||""}">', '<textarea class="wip-val" id="jn-${r.request_id}" placeholder="Any notes..." rows="1" style="resize:vertical;font-family:var(--mono)">${r.tech_notes||""}</textarea>', 'notes box');
  // the four Important List name changes inside other statements (one string each)
  const rename = [['alert)disposition.push("Flagged in Important Spreadsheet"', 'alert)disposition.push("Flagged in Important List"'], ['Also flagged in Important Spreadsheet${flagReason', 'Also flagged in Important List${flagReason'], ['"Also in Important Spreadsheet"', '"Also in Important List"'], ['jiField("Flagged",alert?"Important Spreadsheet"', 'jiField("Flagged",alert?"Important List"']];
  // build the new script: swap, add before currentView, edit renderActiveJobs and rename strings
  const at = Lm.get('currentView').i; let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text); let t = s.text;
    if (i === at) out += ADD.map(a => C.get(a)).join('\n');
    if (n && SWAP.includes(n) && Lm.get(n).i === i) t = C.get(n); else if (n === 'renderActiveJobs' && Lm.get(n).i === i) t = raNew;
    out += t; }); out += lm.inner.slice(pos);
  rename.forEach(([a, b], k) => { out = once(out, a, b, 'rename ' + k); });
  let html = live.slice(0, lm.start) + out + live.slice(lm.end);
  // ---- stylesheet: the second block is swapped for the current one (the only lines that differ are this package's)
  const built = scrubHtml(await build(srcRaw));
  const sty = (h) => [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
  const lsty = sty(html), bsty = sty(built); if (lsty.length < 2 || bsty.length < 2) stop('style blocks');
  const liveCss = lsty[1][1], newCss = bsty[1][1];
  const la = new Set(liveCss.split(/\r?\n/)), nb = new Set(newCss.split(/\r?\n/));
  const droppedFromLive = liveCss.split(/\r?\n/).filter(l => !nb.has(l)); console.log('lines on live that the new block drops:', JSON.stringify(droppedFromLive));
  if (droppedFromLive.length !== 1 || !/grid-template-areas: "hd hd hd" "strip strip strip" "chart1 chart2 notices" "kpis kpis priority" "kpis kpis failedqc"/.test(droppedFromLive[0])) stop('the new stylesheet block drops something unexpected');
  html = html.slice(0, lsty[1].index + lsty[1][0].indexOf('>') + 1) + newCss + html.slice(lsty[1].index + lsty[1][0].indexOf('>') + 1 + liveCss.length);
  // ---- markup
  const E = [
    ['        <div class="tb-right">\r\n          <div class="live-chip"><div class="ldot"></div>Live · <span id="clock">—</span></div>', '        <nav class="top-nav" id="topNav" aria-label="Main"></nav>\r\n        <div class="tb-right">\r\n          <div class="live-chip"><span id="clock">—</span></div>'],
    ['id="priorityBtn" onclick="openPriority()" style="display:none"><span class="ni-inline"></span>Flag Priority</button>', 'id="priorityBtn" onclick="openPriority()" style="display:none"><span class="ni-inline"></span><span class="tb-label-sm">Flag Priority</span></button>'],
    ['<button class="tb-btn" onclick="hardRefreshPage()" title="Reloads the page to get the latest version"><span class="ni-inline"></span>Sync</button>', '<button class="tb-btn tb-icon" onclick="hardRefreshPage()" title="Sync: reloads the page to get the latest version" aria-label="Sync"><span class="ni-inline"></span><span class="tb-label">Sync</span></button>'],
    ['              <div class="live-chip"><div class="ldot"></div>Live</div>\r\n', ''],
    ['              <span class="p-meta live">● Live</span>\r\n', ''],
    ['<div class="gs-tag"><span class="si" data-icon="zap"></span> Live · Sheets</div>', ''],
    ['<div class="gs-tag"><span class="si" data-icon="zap"></span> Live Sync</div>', ''],
    ['<div class="gs-tag"><span class="si" data-icon="zap"></span> Live</div>', ''],
    ['onclick="setSub(this,\'sub-impspread\')">Important Spreadsheet</div>', 'onclick="setSub(this,\'sub-impspread\')">Important List</div>'],
    ['<span class="p-title">Important Spreadsheet</span>', '<span class="p-title">Important List</span>'],
    ['<div class="pg-title">Important Spreadsheet</div>', '<div class="pg-title">Important List</div>'],
    ['<div class="smg" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin-bottom:18px" id="myStats"></div>', '<div id="myStats" style="margin-bottom:18px"></div>'],
    ['          <div class="panel panel-flat" style="grid-area:priority">', '          <div id="liveSide">\r\n          <div class="panel panel-flat" style="grid-area:priority">'],
    ['<div id="announceFeed"></div>\r\n          </div>\r\n        </div>', '<div id="announceFeed"></div>\r\n          </div>\r\n          </div>\r\n        </div>']
  ];
  E.forEach(([a, b], k) => { html = once(html, a, b, 'markup edit ' + k + ' (' + a.slice(0, 50) + ')'); });
  // tab order: Important List right after My Active Jobs; Return to Stock last
  const impTab = '          <div class="stab" id="stabImpSpread" onclick="setSub(this,\'sub-impspread\')">Important List</div>\r\n';
  html = once(html, impTab, '', 'remove Important List tab'); html = once(html, '          <div class="stab" id="stabAdhoc"', impTab + '          <div class="stab" id="stabAdhoc"', 'place Important List tab');
  const rtsRe = /          <div class="stab" id="stabRtsBill"[^\r\n]*\r\n/; const rtsM = rtsRe.exec(html); if (!rtsM) stop('Return to Stock tab'); html = html.replace(rtsRe, '');
  const rcRe = /          <div class="stab" id="stabRcDrafts"[^\r\n]*\r\n/; const rcM = rcRe.exec(html); if (!rcM) stop('Recharge Drafts tab'); html = html.replace(rcRe, (m) => m + rtsM[0]);
  // Return to Stock: the Awaiting Original Return card moves up above the history card (two existing cards swap places)
  { const sub = html.indexOf('<div class="subview" id="sub-rtsbill">'); const hStart = html.indexOf('          <div class="panel" style="margin-top:14px">\r\n            <div class="p-hd"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="p-title">Return to Stock history</span>', sub);
    const aStart = html.indexOf('          <div class="panel" style="margin-top:14px" id="replacedStockPanel">', hStart); const eMark = '        </div>\r\n\r\n        <div class="subview" id="sub-credithold">'; const eIdx = html.indexOf(eMark, aStart);
    if (sub < 0 || hStart < 0 || aStart < hStart || eIdx < aStart) stop('Return to Stock cards ' + [sub, hStart, aStart, eIdx].join(','));
    html = html.slice(0, hStart) + html.slice(aStart, eIdx) + html.slice(hStart, aStart) + html.slice(eIdx); }
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAP.join(', '), '| added', ADD.join(', '), '| renderActiveJobs edited (3 edits) | 4 name changes | CSS block swapped | markup edits', E.length);
  console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();
