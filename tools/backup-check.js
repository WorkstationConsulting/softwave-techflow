#!/usr/bin/env node
// Is everything backed up on GitHub?  This is the guard behind the rule "nothing lives only on a laptop".
//
//   node tools/backup-check.js            report: uncommitted work, commits GitHub does not have, branches with no upstream
//   node tools/backup-check.js --push     check for secrets, then push the CURRENT branch (never main, never forced) and confirm GitHub has it
//   node tools/backup-check.js --hook     for the Claude Code "Stop" hook: if something is not backed up, tell Claude to commit and push before it finishes
//
// Exit code 0 = everything is on GitHub. Anything else = something is not.
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const REPO = path.resolve(__dirname, '..');
const git = (...a) => { const r = spawnSync('git', a, { cwd: REPO, encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; };
const args = new Set(process.argv.slice(2));

// Work that is worth keeping: anything git can see that is not ignored. Ignored files (scratchpad/, .env.local, node_modules) are deliberately not backed up here.
const SECRET_PATTERNS = [
  [/sbp_[A-Za-z0-9]{20,}/, 'a Supabase access token'],
  [/sntry[a-z]*_[A-Za-z0-9]{20,}/, 'a Sentry token'],
  [/gh[pousr]_[A-Za-z0-9]{30,}/, 'a GitHub token'],
  [/sk_live_[A-Za-z0-9]{20,}/, 'a live payment key'],
  [/x-vercel-protection-bypass=[A-Za-z0-9]{16,}/, 'a Vercel bypass key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];
function jwtRole(token) { try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString()).role; } catch (e) { return null; } }

let s_info = [];
function status() {
  const problems = [];
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD').out;
  const dirty = git('status', '--porcelain').out.split('\n').filter(Boolean);
  if (dirty.length) problems.push({ kind: 'uncommitted', text: dirty.length + ' file(s) changed but not committed:\n    ' + dirty.slice(0, 12).join('\n    ') + (dirty.length > 12 ? '\n    ...' : '') });
  const rows = git('for-each-ref', '--format=%(refname:short)|%(upstream:short)', 'refs/heads').out.split('\n').filter(Boolean);
  const info = [];
  for (const row of rows) {
    const [b, up] = row.split('|');
    // What matters is whether a commit exists on GitHub ANYWHERE. A local branch that merely points behind or ahead of its own remote twin is housekeeping, not loss.
    const onNoRemote = parseInt(git('rev-list', '--count', b, '--not', '--remotes=origin').out, 10) || 0;
    if (onNoRemote) { problems.push({ kind: up ? 'ahead' : 'no-upstream', branch: b, text: `branch "${b}" has ${onNoRemote} commit(s) that exist on no GitHub branch` + (up ? '' : ' (and was never pushed)') }); continue; }
    if (up) { const ahead = parseInt(git('rev-list', '--count', `${up}..${b}`).out, 10) || 0; if (ahead) info.push(`branch "${b}" is ${ahead} commit(s) ahead of ${up}, but those commits are already on GitHub in another branch`); }
  }
  s_info = info;
  // Tags are never pushed by a plain push. A release tag that exists only here is a release record that exists only here.
  const remote = git('ls-remote', '--tags', 'origin');
  if (remote.ok) {
    const onGit = new Set(remote.out.split('\n').map(l => (l.split('\t')[1] || '').replace('refs/tags/', '').replace(/\^\{\}$/, '')).filter(Boolean));
    const missing = git('tag').out.split('\n').filter(Boolean).filter(t => !onGit.has(t));
    if (missing.length) problems.push({ kind: 'tags', text: 'tag(s) not on GitHub: ' + missing.join(', ') + '  (git push origin <tag>)' });
  } else info.push('could not reach GitHub to compare tags: ' + remote.err.split('\n')[0]);
  const stash = git('stash', 'list').out.split('\n').filter(Boolean);
  if (stash.length) problems.push({ kind: 'stash', text: stash.length + ' stash(es) exist: stashes are NOT pushed. Commit that work to a branch instead.' });
  return { branch, problems };
}

function scanForSecrets(range) {
  const diff = git('diff', range, '--', '.').out + '\n' + git('diff', '--cached', '--', '.').out;
  const hits = [];
  for (const line of diff.split('\n')) {
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    for (const [re, label] of SECRET_PATTERNS) if (re.test(line)) hits.push(label);
    for (const m of line.matchAll(/eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g)) { const role = jwtRole(m[0]); if (role && role !== 'anon') hits.push('a ' + role + ' JWT'); }
  }
  return [...new Set(hits)];
}

function report(s) {
  if (!s.problems.length) { console.log('BACKED UP: everything git can see is on GitHub (current branch: ' + s.branch + ').'); s_info.forEach(i => console.log('  note: ' + i)); return; }
  console.log('NOT BACKED UP (current branch: ' + s.branch + '):');
  s.problems.forEach(p => console.log('  - ' + p.text));
}

if (args.has('--push')) {
  const s0 = status();
  if (s0.problems.some(p => p.kind === 'uncommitted')) { report(s0); console.log('\nCommit first (git add <files>; git commit), then run --push again.'); process.exit(1); }
  const b = s0.branch;
  if (b === 'main' || b === 'HEAD') { console.log('Refusing to push "' + b + '" from here. Push a feature branch and open a pull request.'); process.exit(1); }
  const up = git('rev-parse', '--abbrev-ref', `${b}@{upstream}`);
  const range = up.ok ? `${up.out}..HEAD` : 'origin/main..HEAD';
  const hits = scanForSecrets(range);
  if (hits.length) { console.log('STOPPED: the commits about to be pushed contain ' + hits.join(', ') + '. Remove it (secrets belong in tools/.env.local), amend the commit, then try again.'); process.exit(1); }
  const push = spawnSync('git', up.ok ? ['push', 'origin', b] : ['push', '-u', 'origin', b], { cwd: REPO, stdio: 'inherit' });
  if (push.status !== 0) { console.log('PUSH FAILED. Nothing was lost, but it is NOT backed up yet.'); process.exit(1); }
  const s1 = status(); report(s1); process.exit(s1.problems.length ? 1 : 0);
}

const s = status();
if (args.has('--hook')) {
  let stdin = ''; try { stdin = require('fs').readFileSync(0, 'utf8'); } catch (e) {}
  let active = false; try { active = !!JSON.parse(stdin || '{}').stop_hook_active; } catch (e) {}
  const real = s.problems.filter(p => p.kind === 'uncommitted' || p.kind === 'ahead' || p.kind === 'no-upstream');
  if (!real.length || active) process.exit(0);          // the second time round we never block, so this can never loop
  console.error('BACKUP RULE: work is not on GitHub yet.\n' + real.map(p => '  - ' + p.text).join('\n') +
    '\n\nBefore finishing: commit only the files that belong (never scratchpad/, never anything with a secret), then run  node tools/backup-check.js --push  on the feature branch, and tell Tobiloba it is backed up (or exactly what is not and why).');
  process.exit(2);
}
report(s);
process.exit(s.problems.length ? 1 : 0);
