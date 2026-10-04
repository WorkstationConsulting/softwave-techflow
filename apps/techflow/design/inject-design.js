// Puts the design layer into apps/techflow/src/index.html (CRLF preserved). Re-run after editing anything in this folder:
//   node apps/techflow/design/inject-design.js
// The layer is design-v2.css + pass4.css + the generated overrides + the login guard, in a <style id="design-v2"> block placed
// directly after the main stylesheet, plus design-v2 motion (motion.js) in a <script id="design-v2-motion"> before </body>,
// plus the Geist font link in <head>. Each is replaced in place if it is already there.
const fs = require('fs'), path = require('path');
const html = path.resolve(__dirname, '../src/index.html');
const read = (f) => (fs.existsSync(path.resolve(__dirname, f)) ? fs.readFileSync(path.resolve(__dirname, f), 'utf8') : '');
const css = [read('design-v2.css'), read('pass4.css'), read('design-v2-overrides.css'), read('design-v2-login-guard.css')].join('\n').replace(/\r?\n/g, '\r\n');
const js = read('motion.js').replace(/\r?\n/g, '\r\n');
let s = fs.readFileSync(html, 'utf8');

const style = '<style id="design-v2">\r\n' + css + '</style>';
if (/<style id="design-v2">[\s\S]*?<\/style>/.test(s)) s = s.replace(/<style id="design-v2">[\s\S]*?<\/style>/, () => style);
else { const i = s.indexOf('</style>'); if (i < 0) throw new Error('no main stylesheet'); s = s.slice(0, i + 8) + '\r\n' + style + s.slice(i + 8); }

const script = '<script id="design-v2-motion">\r\n' + js + '</script>';
if (/<script id="design-v2-motion">[\s\S]*?<\/script>/.test(s)) s = s.replace(/<script id="design-v2-motion">[\s\S]*?<\/script>/, () => script);
else { const j = s.lastIndexOf('</body>'); if (j < 0) throw new Error('no </body>'); s = s.slice(0, j) + script + '\r\n' + s.slice(j); }

const font = '<link id="design-v2-font" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap">';
if (/<link id="design-v2-font"[^>]*>/.test(s)) s = s.replace(/<link id="design-v2-font"[^>]*>/, () => font);
else { const k = s.indexOf('family=Inter:wght@400;500;600;700&family=Archivo'); const e = s.indexOf('>', k); if (k < 0) throw new Error('no font link'); s = s.slice(0, e + 1) + '\r\n' + font + s.slice(e + 1); }

fs.writeFileSync(html, s);
console.log('design layer injected: css', css.length, 'chars, motion', js.length, 'chars');
