// Apply SOME of the differences between a live statement and the same statement in the current source.
// The two texts are cut into small pieces (after ; { } and a comma), aligned, and every region where they differ is one "hunk".
// A caller chooses hunks by what they add; every hunk that is left out is listed so it can be read before anything ships.
const tok = (s) => s.split(/(?<=[;{},])/);
function align(live, neu) {
  const A = tok(live), B = tok(neu), n = A.length, m = B.length;
  if (n * m > 6e7) throw new Error('statement too large to align (' + n + ' x ' + m + ')');
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const segs = []; let i = 0, j = 0, same = [], cur = null;
  const flushSame = () => { if (same.length) { segs.push({ same: same.slice() }); same = []; } };
  const flushHunk = () => { if (cur) { segs.push({ hunk: cur }); cur = null; } };
  while (i < n && j < m) {
    if (A[i] === B[j]) { flushHunk(); same.push(A[i]); i++; j++; }
    else { flushSame(); cur = cur || { del: [], add: [] }; if (dp[i + 1][j] >= dp[i][j + 1]) cur.del.push(A[i++]); else cur.add.push(B[j++]); }
  }
  while (i < n) { flushSame(); cur = cur || { del: [], add: [] }; cur.del.push(A[i++]); }
  while (j < m) { flushSame(); cur = cur || { del: [], add: [] }; cur.add.push(B[j++]); }
  flushHunk(); flushSame();
  return segs;
}
// choose(hunk, index) -> true to take the new text, false to keep live. Returns { text, taken, left }.
function patch(live, neu, choose) {
  const segs = align(live, neu); let out = '', k = 0; const taken = [], left = [];
  for (const s of segs) {
    if (s.same) out += s.same.join('');
    else { const h = s.hunk; const take = !!choose(h, k); (take ? taken : left).push({ k, del: h.del.join(''), add: h.add.join('') }); out += (take ? h.add : h.del).join(''); k++; }
  }
  return { text: out, taken, left };
}
module.exports = { align, patch };
