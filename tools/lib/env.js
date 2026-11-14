// Where the dev tools get their secrets and machine-specific paths. Nothing real is stored in git.
//
//   Secrets  : environment variables, or the file tools/.env.local (git-ignored). Copy tools/.env.example to tools/.env.local and fill it in.
//   Browser  : the tests drive a real headless Chromium through Playwright. Playwright is found in tools/node_modules (npm install), or at PLAYWRIGHT_MODULE.
//              The browser itself is found in %LOCALAPPDATA%\ms-playwright, or at CHROMIUM_EXE.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');

const TOOLS_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(TOOLS_DIR, '..');

function readEnvFile() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(TOOLS_DIR, '.env.local'), 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch (e) { /* no local file: environment variables only */ }
  return out;
}
const fileVals = readEnvFile();
const get = (k) => process.env[k] || fileVals[k] || '';
function need(k, what) {
  const v = get(k);
  if (!v) throw new Error(`${k} is not set. ${what} Put it in tools/.env.local (see tools/.env.example) or set it as an environment variable.`);
  return v;
}

function findChromium() {
  if (get('CHROMIUM_EXE')) return get('CHROMIUM_EXE');
  const bases = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'), path.join(os.homedir(), 'AppData/Local/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright')].filter(Boolean);
  for (const base of bases) {
    let dirs = []; try { dirs = fs.readdirSync(base).filter(d => /^chromium_headless_shell-/.test(d)).sort().reverse(); } catch (e) { continue; }
    for (const d of dirs) for (const rel of ['chrome-headless-shell-win64/chrome-headless-shell.exe', 'chrome-headless-shell-linux/chrome-headless-shell', 'chrome-headless-shell-mac-arm64/chrome-headless-shell']) {
      const p = path.join(base, d, rel); if (fs.existsSync(p)) return p;
    }
  }
  throw new Error('Could not find a headless Chromium. Run "npx playwright install chromium-headless-shell" in tools/, or set CHROMIUM_EXE.');
}
// Test runs must never report their (often deliberately broken) pages to the real error tracker: every browser the tests open drops requests to Sentry's intake.
function quietSentry(pw) {
  const chromium = pw && pw.chromium; if (!chromium || chromium.__quietSentry) return pw;
  const launch = chromium.launch.bind(chromium); const block = /ingest(\.[a-z]+)?\.sentry\.io/i;
  chromium.launch = async (...args) => {
    const browser = await launch(...args); const newPage = browser.newPage.bind(browser), newContext = browser.newContext.bind(browser);
    browser.newPage = async (...a) => { const p = await newPage(...a); await p.route(block, r => r.abort()); return p; };
    browser.newContext = async (...a) => { const c = await newContext(...a); await c.route(block, r => r.abort()); return c; };
    return browser;
  };
  chromium.__quietSentry = true; return pw;
}
function loadPlaywright() {
  const tries = [() => require('playwright'), () => require(path.join(TOOLS_DIR, 'node_modules', 'playwright'))];
  if (get('PLAYWRIGHT_MODULE')) tries.unshift(() => require(get('PLAYWRIGHT_MODULE')));
  for (const t of tries) { try { return quietSentry(t()); } catch (e) { /* try the next place */ } }
  throw new Error('Playwright is not installed. Run "npm install" in tools/, or set PLAYWRIGHT_MODULE to its folder.');
}

module.exports = {
  TOOLS_DIR, REPO_ROOT,
  get supabaseToken() { return need('SUPABASE_ACCESS_TOKEN', 'A Supabase personal access token (Account > Access Tokens). It lets the tools read the shared database through the management API.'); },
  // Optional: a SEPARATE Supabase project for the staging link (so tests there never touch live data). Unset = staging shares the live database.
  get stagingSupabaseUrl() { return get('STAGING_SUPABASE_URL') || ''; },
  get stagingSupabaseAnonKey() { return get('STAGING_SUPABASE_ANON_KEY') || ''; },
  get supabaseRef() { return get('SUPABASE_PROJECT_REF') || 'vqgdqjiobsxktkdalsgb'; },
  get vercelToken() { return need('VERCEL_TOKEN', 'A Vercel access token for the team that owns the softwave-techflow project.'); },
  get vercelBypassKey() { return need('VERCEL_BYPASS_KEY', 'The Vercel protection-bypass key for the staging site.'); },
  get sentryToken() { return need('SENTRY_TOKEN', 'A read-only Sentry token (event:read, project:read).'); },
  get chromiumExe() { return findChromium(); },
  get playwright() { return loadPlaywright(); },
};
