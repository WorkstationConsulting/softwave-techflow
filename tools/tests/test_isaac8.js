const fs = require('fs');
const html = fs.readFileSync('apps/techflow/src/index.html', 'utf8');
function grab(name) {
  const re = new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\(');
  const m = re.exec(html);
  if (!m) throw new Error('missing ' + name);
  const start = m.index + 1;
  let i = start;
  while (html[i] !== '(') i++;
  let pd = 0;
  do { if (html[i] === '(') pd++; else if (html[i] === ')') pd--; i++; } while (pd > 0);
  while (html[i] !== '{') i++;
  let d = 0, seen = false, end = -1;
  for (; i < html.length; i++) {
    if (html[i] === '{') { d++; seen = true; }
    else if (html[i] === '}') { d--; if (seen && d === 0) { end = i + 1; break; } }
  }
  return html.slice(start, end);
}
let fails = 0;
const check = (l, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + l + (extra ? '  ' + extra : '')); if (!ok) fails++; };

console.log('[applySnTypePrefix]');
function run(startValue, appType) {
  const el = { value: startValue };
  const doc = { getElementById: id => (id === 'x' ? el : null) };
  new Function('document', grab('applySnTypePrefix') + '; applySnTypePrefix("x", arguments[1]);')(doc, appType);
  return el.value;
}
check('100 APP on empty field -> OP155', run('', '100 APP') === 'OP155');
check('100 S APP on empty field -> OP155S', run('', '100 S APP') === 'OP155S');
check('200 S APP on empty field -> OP155S', run('', '200 S APP') === 'OP155S');
check('1 MIL S APP on empty field -> OP155S', run('', '1 MIL S APP') === 'OP155S');
check('never overwrites an already-typed serial', run('OP155001234', '100 S APP') === 'OP155001234');
check('never overwrites a partially-typed serial', run('OP1', '100 APP') === 'OP1');
check('100 CART leaves the field alone', run('', '100 CART') === '');
check('S CART leaves the field alone', run('', 'S CART') === '');
check('blank type leaves the field alone', run('', '') === '');

console.log('\n[App Type disabled-lock reset]');
const clearBlock = html.slice(html.indexOf("document.getElementById('ahType').value='';") - 400, html.indexOf("document.getElementById('ahType').value='';") + 200);
check('the clear-form block sets disabled=false', clearBlock.includes("document.getElementById('ahType').disabled=false;"));
check('the clear-form block resets the label back to required', clearBlock.includes("ahTypeLabel').textContent='App Type *'"));

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' FAILED');
process.exit(fails === 0 ? 0 : 1);
