// scrub.js: the last step before any page is shipped (staging or production).
// Removes the HTML comments (developer notes, dates, names) from the markup. The page is read with a real HTML parser, so only real comment nodes are removed:
// a comment that merely mentions "<style>" cannot confuse it, and text inside <script> and <style> blocks is never touched (the main script is already stripped by the build; the two small helper scripts hold only technical notes).
// Nothing else changes: the check below parses both versions and requires the same page once comment nodes are ignored.   Run directly to check a file:  node scrub.js <file>
const fs = require('fs'), path = require('path'), parse5 = require('parse5');
function commentRanges(html) {
  const doc = parse5.parse(html, { sourceCodeLocationInfo: true }); const ranges = [];
  const walk = (n) => { (n.childNodes || []).forEach(c => { if (c.nodeName === '#comment' && c.sourceCodeLocation) ranges.push([c.sourceCodeLocation.startOffset, c.sourceCodeLocation.endOffset]); walk(c); }); if (n.content) walk(n.content); };
  walk(doc); return ranges.sort((a, b) => b[0] - a[0]);
}
function scrubHtml(html) { let out = html; for (const [s, e] of commentRanges(html)) out = out.slice(0, s) + out.slice(e); return out; }
function withoutComments(html) { const doc = parse5.parse(html); const walk = (n) => { if (!n.childNodes) return; n.childNodes = n.childNodes.filter(c => c.nodeName !== '#comment'); n.childNodes.forEach(walk); if (n.content) walk(n.content); }; walk(doc); return parse5.serialize(doc); }
function sameApartFromComments(before, after) { return withoutComments(before) === withoutComments(after) && commentRanges(after).length === 0; }
function stats(html) { return { realComments: commentRanges(html).length, mentions: (html.match(/claude|anthropic|tobiloba|vibe[- ]cod/gi) || []).length }; }
module.exports = { scrubHtml, sameApartFromComments, stats };
if (require.main === module) {
  const f = path.resolve(process.argv[2]); const before = fs.readFileSync(f, 'utf8'); const out = scrubHtml(before);
  console.log('before', stats(before), '| after', stats(out), '| same page apart from comments:', sameApartFromComments(before, out), '| bytes', before.length, '->', out.length);
}
