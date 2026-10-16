// Production = the live bytes plus ONLY the "Cartridges Out" column (Client History, CSV, Lookup). Every edit must match exactly once. Reads live_base.html, writes patched.html.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
let s = fs.readFileSync(__dirname + '/live_base.html', 'utf8');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const liveSha = sha(s);
function rep(a, b, label) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for ' + label); process.exit(1); } s = s.replace(a, () => b); }
rep('cartridges:String(r.cartridges_received||"").trim()', 'cartridges:String(r.cartridges_received||"").trim(),cartridgesOut:String(r.cartridges_sent||"").trim()', 'historyFields');
rep('260,120,90,150];', '260,120,90,150,150];', 'HISTORY_COL_WIDTHS');
rep('<th title="The cartridges Taylor logged at check-in">Cartridges In</th>', '<th title="The cartridges Taylor logged at check-in">Cartridges In</th><th title="The cartridges Leithan entered when he confirmed shipping">Cartridges Out</th>', 'th');
rep('<td class="hs-wrap">${escapeHtml(f.cartridges)}</td>', '<td class="hs-wrap">${escapeHtml(f.cartridges)}</td><td class="hs-wrap">${escapeHtml(f.cartridgesOut)}</td>', 'td');
rep('"Date billed","Cartridges In"];', '"Date billed","Cartridges In","Cartridges Out"];', 'csv head');
rep('f.billed.date,f.cartridges].map(cell)', 'f.billed.date,f.cartridges,f.cartridgesOut].map(cell)', 'csv row');
rep('escapeHtml(r.cartridges_received):"—"}</div></div>', 'escapeHtml(r.cartridges_received):"—"}</div></div><div><div class="fl">Cartridges sent</div><div>${r.cartridges_sent?escapeHtml(r.cartridges_sent):"—"}</div></div>', 'lookup');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('live sha   :', liveSha);
console.log('patched sha:', sha(s), '| size change:', s.length - fs.readFileSync(__dirname + '/live_base.html', 'utf8').length, 'chars');
