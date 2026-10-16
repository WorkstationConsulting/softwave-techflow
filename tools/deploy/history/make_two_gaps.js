// Production = the live bytes plus the two gap fixes ONLY (billing serial follows a corrected serial; Ready Queue sort-back is unclaimed unless work was completed). Every replacement must match exactly once. Writes patched.html.
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const liveSha = sha(s), liveLen = s.length;
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 90)); process.exit(1); } s = s.replace(a, () => b); }
rep(`if(error){toast(friendlyError(error,"Edit failed"));return null}`, `if(error){toast(friendlyError(error,"Edit failed"));return null}if(updated&&updated.length&&sr&&sr.app_sn&&newSn!==sr.app_sn){try{await sb.from("billing_entries").update({app_sn:newSn}).eq("request_id",p.request_id).eq("app_sn",sr.app_sn)}catch(e){}}`);
rep(`const claimFromStatus=STATUS_TO_DB[row.status]||row.status;if(dest==="WORK")update=sorterIsTaylor?{status:"checked_in"}:`, `const claimFromStatus=STATUS_TO_DB[row.status]||row.status;const unclaimed=row.work_completed_at?{}:{technician:null,grabbed_at:null};if(dest==="WORK")update=sorterIsTaylor?{status:"checked_in",...unclaimed}:`);
rep(`update=sorterIsTaylor?{status:"checked_in",work_done:dest,...deriveWorkPerformedOutcome(dest,row.tech_notes)}:`, `update=sorterIsTaylor?{status:"checked_in",...unclaimed,work_done:dest,...deriveWorkPerformedOutcome(dest,row.tech_notes)}:`);
rep(`else if(dest==="READY")update={status:"checked_in"};`, `else if(dest==="READY")update={status:"checked_in",...unclaimed};`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261013c.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('live sha   :', liveSha);
console.log('patched sha:', sha(s), '| size change:', s.length - liveLen, 'chars');
