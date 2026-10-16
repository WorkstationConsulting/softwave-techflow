// Builds the "production form" of a source index.html (the same transformation that produced the live file):
//   - CRLF line endings
//   - the big inline script minified by terser with mangle:false + compress:false (identifiers survive)
//   - comments removed from the stylesheets (postcss), located with the HTML parser (a comment can contain the text "<style>")
//   - everything else untouched (HTML comments stay)
const terser = require('terser');
const acorn = require('acorn');
const parse5 = require('parse5');
const postcss = require('postcss');

function toCrlf(t) { return t.split('\r\n').join('\n').split('\n').join('\r\n'); }

// the biggest bare inline <script>: { start, end, inner }
function locateMainScript(html) {
  const re = /<script>([\s\S]*?)<\/script>/g; let m, best = null;
  while ((m = re.exec(html))) { if (!best || m[1].length > best.inner.length) best = { index: m.index, inner: m[1] }; }
  if (!best) throw new Error('no inline script');
  const start = best.index + '<script>'.length;
  return { start, end: start + best.inner.length, inner: best.inner };
}

async function minifyScript(code) {
  const out = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } });
  if (out.error) throw out.error;
  return out.code;
}

// real <style> elements, found by the HTML parser: [{start,end}] of their text
function styleRanges(html) {
  const doc = parse5.parse(html, { sourceCodeLocationInfo: true }); const out = [];
  (function walk(n) {
    if (n.nodeName === 'style' && n.childNodes && n.childNodes.length && n.childNodes[0].sourceCodeLocation) {
      const loc = n.childNodes[0].sourceCodeLocation; out.push({ start: loc.startOffset, end: loc.endOffset });
    }
    (n.childNodes || []).forEach(walk); if (n.content) walk(n.content);
  })(doc);
  return out.sort((a, b) => a.start - b.start);
}
function stripCssComments(css) { const root = postcss.parse(css); root.walkComments(c => c.remove()); return root.toString(); }
function stripAllCssComments(html) {
  const ranges = styleRanges(html); let out = html;
  for (let i = ranges.length - 1; i >= 0; i--) { const r = ranges[i]; out = out.slice(0, r.start) + stripCssComments(out.slice(r.start, r.end)) + out.slice(r.end); }
  return out;
}

async function build(srcHtml) {
  let html = toCrlf(srcHtml);
  html = stripAllCssComments(html); // first, so the script offsets below are taken from the final text
  const loc = locateMainScript(html);
  const min = await minifyScript(loc.inner);
  return html.slice(0, loc.start) + min + html.slice(loc.end);
}

// the top-level statements of a minified script, as exact text slices (for statement-level diffing)
function topLevelStatements(script) {
  const ast = acorn.parse(script, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true });
  return ast.body.map(n => ({ text: script.slice(n.start, n.end), start: n.start, end: n.end, type: n.type }));
}

module.exports = { build, locateMainScript, minifyScript, topLevelStatements, toCrlf, styleRanges, stripCssComments };
