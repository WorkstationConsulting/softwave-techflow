// Puts apps/techflow/design/design-v2.css into apps/techflow/src/index.html as a second <style id="design-v2"> block
// directly after the main stylesheet (CRLF preserved). Re-run it after editing the css; it replaces its own block.
// Usage: node apps/techflow/design/inject-design.js
const fs = require('fs'), path = require('path');
const html = path.resolve(__dirname, '../src/index.html');
const guardFile = path.resolve(__dirname, 'design-v2-login-guard.css'); // keeps the login screen exactly as it was
const overridesFile = path.resolve(__dirname, 'design-v2-overrides.css'); // the old look's all-caps and side-stripe habits, generated
const css = (fs.readFileSync(path.resolve(__dirname, 'design-v2.css'), 'utf8') + '\n' + (fs.existsSync(overridesFile) ? fs.readFileSync(overridesFile, 'utf8') : '') + '\n' + (fs.existsSync(guardFile) ? fs.readFileSync(guardFile, 'utf8') : '')).replace(/\r?\n/g, '\r\n');
let s = fs.readFileSync(html, 'utf8');
const block = '<style id="design-v2">\r\n' + css + '</style>';
const existing = /<style id="design-v2">[\s\S]*?<\/style>/;
if (existing.test(s)) s = s.replace(existing, () => block);
else {
  const i = s.indexOf('</style>');
  if (i < 0) throw new Error('no main stylesheet found');
  s = s.slice(0, i + 8) + '\r\n' + block + s.slice(i + 8);
}
fs.writeFileSync(html, s);
console.log('design-v2 injected;', css.length, 'chars of css');
