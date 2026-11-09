// Production patch 2026-11-09c: ONLY the Final QC "did the replacement leave" rule (Thrive OP155001293 / Revivo OP155001804, Isaac + Leithan 2026-11-09).
// A ticket linked to its own outgoing job (outgoing_service_job_id) is proven only by that job, or by a same-clinic shipment; another clinic's shipment of the same serial no longer hides it from Final QC.
// One exact-once edit on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { locateMainScript } = require('./build_generic');
const D = __dirname; const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const lm = locateMainScript(live);
const A = 'return list.find(x=>x&&!x.voided&&x.request_id!==r.request_id&&(x.app_sn||"").trim().toUpperCase()===sn&&x.status==="Shipped"&&(x.tracking||x.confirmed_shipped_at)&&!leftBeforeThisTicket(x))||null}function fulfilledUnderReplacementIds';
const B = 'const linkedOut=r.outgoing_service_job_id?list.find(x=>x&&x.request_id===r.outgoing_service_job_id&&!x.voided&&(x.app_sn||"").trim().toUpperCase()===sn):null;if(linkedOut&&linkedOut.status==="Shipped"&&(linkedOut.tracking||linkedOut.confirmed_shipped_at)&&!leftBeforeThisTicket(linkedOut))return linkedOut;const clinicKey=c=>String(c||"").replace(/&amp;/g,"&").trim().toLowerCase();return list.find(x=>x&&!x.voided&&x.request_id!==r.request_id&&(!linkedOut||clinicKey(x.clinic)===clinicKey(r.clinic))&&(x.app_sn||"").trim().toUpperCase()===sn&&x.status==="Shipped"&&(x.tracking||x.confirmed_shipped_at)&&!leftBeforeThisTicket(x))||null}function fulfilledUnderReplacementIds';
const n = lm.inner.split(A).length - 1; if (n !== 1) stop('anchor matched ' + n + ' times');
const html = live.slice(0, lm.start) + lm.inner.replace(A, () => B) + live.slice(lm.end);
fs.writeFileSync(path.join(D, 'patched.html'), html); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
console.log('1 edit, matched exactly once'); console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
