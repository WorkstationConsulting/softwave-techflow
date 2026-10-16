// URGENT 2026-09-29: shipping confirmation vanished when Perry's account was
// renamed, because eleven checks compared the signed-in user's NAME to 'Perry'.
// Now driven by users.can_stage_ship. This proves the behaviour follows the
// capability and never the name.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.APP = { data: { users: [] }, session: {} };
eval(grab('isShippingOnly'));
eval(grab('canFinalQC'));

const user = (over) => Object.assign({ user_id: 'u1', name: 'Ghamal', role: 'billing', can_final_qc: false, can_stage_ship: false }, over);
const asUser = (u) => { APP.data.users = [u]; APP.session = { user_id: u.user_id, name: u.name, role: u.role }; };

console.log('[1] the capability decides, not the name');
asUser(user({ can_stage_ship: true }));
ok('a shipping user is recognised whatever they are called', isShippingOnly() === true);
asUser(user({ name: 'Perry', can_stage_ship: true }));
ok('...including if they happen to be called Perry', isShippingOnly() === true);
asUser(user({ name: 'Perry', can_stage_ship: false }));
ok('the NAME alone no longer grants it', isShippingOnly() === false);
asUser(user({ name: 'Ghamal', can_stage_ship: false }));
ok('nor does the rename take it away from someone without the flag', isShippingOnly() === false);

console.log('\n[2] renaming the account changes nothing');
const before = (() => { asUser(user({ name: 'Perry', can_stage_ship: true })); return [isShippingOnly(), canFinalQC()]; })();
const after = (() => { asUser(user({ name: 'Ghamal', can_stage_ship: true })); return [isShippingOnly(), canFinalQC()]; })();
ok('same access before and after a rename', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));

console.log('\n[3] it does not bleed into anyone else');
asUser(user({ name: 'Leithan', role: 'billing', can_final_qc: true, can_stage_ship: false }));
ok('Final QC staff are not treated as shipping-only', isShippingOnly() === false && canFinalQC() === true);
asUser(user({ name: 'Magen', role: 'tech', can_final_qc: false, can_stage_ship: false }));
ok('techs are unaffected', isShippingOnly() === false);
asUser(user({ name: 'Isaac', role: 'admin', can_final_qc: true, can_stage_ship: false }));
ok('admins are unaffected', isShippingOnly() === false && canFinalQC() === true);
asUser(user({ name: 'Ghamal', role: 'billing', can_final_qc: false, can_stage_ship: true }));
ok('a shipping user is correctly kept out of Final QC', canFinalQC() === false);

console.log('\n[4] it survives missing or odd data');
APP.data.users = []; APP.session = { user_id: 'nobody' };
ok('no matching user does not crash', isShippingOnly() === false);
APP.session = {};
ok('no session does not crash', isShippingOnly() === false);
asUser(user({ can_stage_ship: null }));
ok('a null flag is treated as false', isShippingOnly() === false);

console.log('\n[5] no name-based permission checks left for this role');
ok('nothing compares a user to the string Perry any more',
  !/(session\?\.name|u\.name|me)\s*===\s*'Perry'/.test(src) && !/\['Perry'/.test(src));
const stray = (src.match(/'Perry'/g) || []).length;
ok('the only mention left is a comment explaining the history', stray === 1, stray + ' occurrence');

console.log('\n[6] an admin can actually set it');
ok('the toggle exists in Team Management', src.includes('id="editCanStageShip"'));
ok('it is loaded when editing a user', src.includes('css.checked = !!u.can_stage_ship'));
ok('it is read on save', src.includes("const can_stage_ship = document.getElementById('editCanStageShip')?.checked"));
ok('it is SENT to the server (the bit that silently failed before)', src.includes('p_can_stage_ship: can_stage_ship'));
ok('it is preserved when toggling active/inactive', src.includes('p_can_stage_ship: u.can_stage_ship'));
const mig = fs.readFileSync(__dirname + '/../../apps/techflow/supabase/migrations/20260701000082_admin_upsert_user_stage_ship.sql', 'utf8');
ok('the RPC accepts it, with a default so old callers still work', /p_can_stage_ship boolean DEFAULT false/.test(mig));
ok('the RPC writes it on both insert and update',
  (mig.match(/can_stage_ship/g) || []).length >= 4 && /UPDATE users SET[\s\S]*can_stage_ship=p_can_stage_ship/.test(mig));
ok('the admin authorisation check is unchanged', /admin_role IS DISTINCT FROM 'admin'/.test(mig));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);
