// Production = the live bytes plus the Final QC replacement protections ONLY (no moving back or deleting a replacement record; honest "No tracking on file" label). Every replacement must match exactly once. Writes patched.html.
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const liveSha = sha(s), liveLen = s.length;
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 90)); process.exit(1); } s = s.replace(a, () => b); }
// 1. helper + move-back guard
rep(`async function moveBackToActive(requestId){`, `function isFulfillmentRecord(r){return!!r&&/REPLACEMENT FOR APP NOT HERE/i.test(r.work_done||"")&&!!String(r.replacement_sn||"").trim()&&/replacement sent with the (returned|MTS) unit/i.test(r.tech_notes||"")}const FULFILLMENT_LOCK_MSG="This replacement is waiting in Final QC. Leithan adds the tracking there, so it cannot be moved back, deleted or cleared.";async function moveBackToActive(requestId){{const fr=(APP.data.service||[]).find(r=>r.request_id===requestId);if(fr&&isFulfillmentRecord(fr)){toast(FULFILLMENT_LOCK_MSG);return}}`);
// 2. delete / clear from Active Jobs
rep(`if(sr.db_billing_status||sr.work_completed_at){`, `if(isFulfillmentRecord(sr)||sr.db_billing_status==="WAITING_FINAL_QC"){toast(FULFILLMENT_LOCK_MSG);return null}if(sr.db_billing_status||sr.work_completed_at){`);
// 3. My History: no "-> Active Jobs" on such a row
rep(`fulfilledBy?"":r.status==="Pending Final QC"?`, `fulfilledBy?"":r.status==="Pending Final QC"&&!isFulfillmentRecord(r)?`);
// 4. Client History status label
rep(`r.status==="Shipped"&&r.priority==="Pickup"?"Picked up":r.status||"",clinic:usedFor`, `r.status==="Shipped"&&r.priority==="Pickup"?"Picked up":r.status==="Shipped"&&!r.tracking&&!r.confirmed_shipped_at?"No tracking on file":r.status||"",clinic:usedFor`);
rep(`/^Not shipped/.test(f.statusLabel)?"b-pending"`, `/^(Not shipped|No tracking)/.test(f.statusLabel)?"b-pending"`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261013b.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('live sha   :', liveSha);
console.log('patched sha:', sha(s), '| size change:', s.length - liveLen, 'chars');
