// Production patch 2026-11-10d: view-only accounts (e.g. the main TV) can click the sidebar toggle (the 9-dot button) and the theme toggle again.
// The CSS already tried to exempt them, but the broader ".page button" rule above it still matched them. One exact-once CSS edit on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const D = __dirname;
let html = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
const a = '.view-only-mode .page button,\r\n'; const n = html.split(a).length - 1; if (n !== 1) { console.log('STOP: anchor matched ' + n); process.exit(1); }
html = html.replace(a, () => '.view-only-mode .page button:not(#sbToggleBtn):not(#themeToggleBtn),\r\n');
fs.writeFileSync(path.join(D, 'patched.html'), html); console.log('1 edit, matched exactly once'); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'));
