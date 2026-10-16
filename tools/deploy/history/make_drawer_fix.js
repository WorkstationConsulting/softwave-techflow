// Production = the live bytes plus ONE small edit: openDrawer no longer reads u before it exists. Every replacement must match exactly once. Writes patched.html (the file the verify and deploy scripts use).
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const liveSha = sha(s);
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 80)); process.exit(1); } s = s.replace(a, () => b); }
rep(`const css=document.getElementById("editCanStageShip");if(css)css.checked=!!u.can_stage_ship;if(userId){const u=APP.data.users.find(x=>x.user_id===userId);`,
    `const css=document.getElementById("editCanStageShip");if(userId){const u=APP.data.users.find(x=>x.user_id===userId);if(!u){toast("That person could not be found. Refresh and try again.");return}if(css)css.checked=!!u.can_stage_ship;`);
rep(`document.getElementById("editPin").placeholder="Password";if(fqc)fqc.checked=false;`, `document.getElementById("editPin").placeholder="Password";if(css)css.checked=false;if(fqc)fqc.checked=false;`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261009a.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('live sha   :', liveSha);
console.log('patched sha:', sha(s), '| size change:', s.length - fs.readFileSync(__dirname + '/live_now.html', 'utf8').length, 'chars');
