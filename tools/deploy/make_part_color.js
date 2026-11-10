// Production patch 2026-11-10c: a part shows its colour only when it is clicked (chosen), with a pure black outline at the same 3px stroke (Isaac 2026-11-10). CSS only, three exact-once edits on the live bytes. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const D = __dirname; const N = '\r\n';
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
let html = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
const edit = (a, b, label) => { const c = html.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); html = html.replace(a, () => b); };
edit('.hf-btn.hf-colored { background: var(--pc); border-color: var(--pc); color: #fff; }' + N, '', 'base colour rule');
edit('.hf-btn.hf-colored:hover { background: var(--pc); color: #fff; filter: brightness(1.08); }' + N, '', 'hover colour rule');
edit('.hf-btn.hf-colored.on { background: var(--pc); border-color: var(--pc); color: #fff; box-shadow: 0 0 0 3px rgba(15,23,42,.55); font-weight: 700; }', '.hf-btn.hf-colored.on { background: var(--pc); border-color: #000; color: #fff; box-shadow: 0 0 0 3px #000; font-weight: 700; }', 'chosen rule');
fs.writeFileSync(path.join(D, 'patched.html'), html); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
console.log('3 edits, each matched exactly once'); console.log('patched', sha(html));
