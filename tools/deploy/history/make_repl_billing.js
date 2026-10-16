// Adds the replacement-serial billing sync to patched.html (live bytes + the two gap fixes). Each replacement must match exactly once.
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/patched.html', 'utf8');
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 90)); process.exit(1); } s = s.replace(a, () => b); }
rep(`detail:p.work_done||"",request_id:p.request_id,app_sn:updated[0].app_sn,entity_type:"service_request"}).then(()=>{});await refreshServiceData();`, `detail:p.work_done||"",request_id:p.request_id,app_sn:updated[0].app_sn,entity_type:"service_request"}).then(()=>{});if(p.replacement_sn){const oldRepl=String((D.service.find(r=>r.request_id===p.request_id)||{}).replacement_sn||"").trim();if(oldRepl&&oldRepl.toUpperCase()!==String(p.replacement_sn).trim().toUpperCase()){try{await sb.from("billing_entries").update({replacement_sn:p.replacement_sn}).eq("request_id",p.request_id).eq("replacement_sn",oldRepl)}catch(e){}}}await refreshServiceData();`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261013d.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('patched sha:', crypto.createHash('sha256').update(s).digest('hex'));
