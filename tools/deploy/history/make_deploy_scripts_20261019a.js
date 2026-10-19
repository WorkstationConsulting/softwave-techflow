// Writes deploy_prod_20261019a.js and rollback_prod_20261019a.js from the 2026-10-16c versions: new constants, token from tools/lib/env (never a literal).
const fs = require('fs'), path = require('path');
const NOTE = 'production patch 2026-10-19 Waiting on Carts: move a job back to Active Jobs';
const EXPECT_LIVE = '12eb931848caef20758f6a1391b1cb97924dcf88b3f243972dfa0d84fe56ca89';
const EXPECT_PATCH = process.argv[2];
const PREVIOUS = 'dpl_5VGxh5J4WcY2PS9piLYFstdjJjjx';
const tok = "const TOKEN = require(path.resolve(__dirname, '../../tools/lib/env')).vercelToken;";
function conv(src) {
  return src
    .replace(/const TOKEN = \/TOKEN = .*?\n/, tok + '\n')
    .replace(/const EXPECT_LIVE = '[0-9a-f]+'/, "const EXPECT_LIVE = '" + EXPECT_LIVE + "'")
    .replace(/const EXPECT_PATCH = '[0-9a-f]+'/, "const EXPECT_PATCH = '" + EXPECT_PATCH + "'")
    .replace(/const PREVIOUS = 'dpl_[A-Za-z0-9]+'/, "const PREVIOUS = '" + PREVIOUS + "'")
    .replace(/const PREVIOUS_DEPLOYMENT = 'dpl_[A-Za-z0-9]+'/, "const PREVIOUS_DEPLOYMENT = '" + PREVIOUS + "'")
    .replace(/const EXPECT_LIVE_SHA = '[0-9a-f]+'/, "const EXPECT_LIVE_SHA = '" + EXPECT_LIVE + "'")
    .replace(/note: '[^']*'/, "note: '" + NOTE + "'")
    .replace(/rollback_prod_20261016c/g, 'rollback_prod_20261019a');
}
for (const [from, to] of [['deploy_prod_20261016c.js', 'deploy_prod_20261019a.js'], ['rollback_prod_20261016c.js', 'rollback_prod_20261019a.js']]) {
  const out = conv(fs.readFileSync(path.join(__dirname, from), 'utf8'));
  if (/sbp_|Bearer [A-Za-z0-9_]{20,}/.test(out)) throw new Error('secret-looking text in ' + to);
  fs.writeFileSync(path.join(__dirname, to), out); console.log('wrote', to);
}
