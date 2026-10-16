// Tightens the Put Back stock restore in patched.html: only when nothing was done since the grab. Each replacement must match exactly once.
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/patched.html', 'utf8');
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 90)); process.exit(1); } s = s.replace(a, () => b); }
rep(`async function reopenStockEntry(appSn){try{if(!appSn)return;`, `async function reopenStockEntry(appSn,requestId,grabbedAt){try{if(!appSn||!requestId||!grabbedAt)return;const{data:done}=await sb.from("audit_log").select("action").eq("request_id",requestId).gte("created_at",grabbedAt).in("action",["Work saved","Sent to Final QC","Service completed: waiting on carts"]).limit(1);if(done&&done.length)return;`);
rep(`if(target==="stocked")await reopenStockEntry(row.app_sn);`, `if(target==="stocked")await reopenStockEntry(row.app_sn,id,row.grabbed_at);`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261015b.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('patched sha:', crypto.createHash('sha256').update(s).digest('hex'));
