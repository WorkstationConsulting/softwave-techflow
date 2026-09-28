// In a real browser: does the locally served page ask Supabase to send the sign-in link back to
// localhost? The auth request is captured and BLOCKED, so no email is sent and nothing is created.
const { chromium } = require('C:/Users/user/Desktop/My Project/VisaTrack/node_modules/playwright');
const { spawn } = require('child_process');
const path = require('path');
const server = path.join(__dirname, '..', 'apps', 'techflow', 'serve-local.js');
const liveCopy = 'C:/Users/user/AppData/Local/Temp/claude/c--Users-user-Desktop-softwave-techflow/62cd0b3f-7b65-4df0-9474-f4f459833578/scratchpad/minify-build/live_after_deploy4.html';
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

async function probe(port, args, label) {
  const srv = spawn(process.execPath, [server, ...args], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  await wait(1500);
  const b = await chromium.launch({ executablePath: 'C:/Users/user/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe' });
  try {
    const pg = await b.newPage();
    let captured = null;
    await pg.route('**/auth/v1/otp**', (route) => { captured = { url: route.request().url(), body: route.request().postData() }; route.abort(); });
    await pg.goto('http://localhost:' + port + '/', { waitUntil: 'load' });
    await pg.waitForTimeout(2500);
    await pg.evaluate(() => { document.getElementById('lsEmailInput').value = 'olujimitoben05@gmail.com'; });
    await pg.evaluate(() => sendMagicLink());
    await pg.waitForTimeout(1500);
    check(label + ': the page made the sign-in-link request', !!captured);
    if (captured) {
      const redirect = new URL(captured.url).searchParams.get('redirect_to');
      check(label + ': the link is told to return to localhost, not the live site', redirect && redirect.startsWith('http://localhost:' + port), 'redirect_to=' + redirect);
    }
  } finally { await b.close(); srv.kill(); }
}
(async () => {
  await probe(5595, [], 'source');
  await probe(5594, [liveCopy], 'live copy');
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
