#!/usr/bin/env node
// principal-lead helper. No dependencies; Node 16+.
//
//   node lead.js hook                       SessionStart hook: reads the hook JSON on stdin and, if
//                                           the session's project has .lead/STATE.md, prints context.
//   node lead.js init [dir] [--research]    set a project up: register it, create .lead/ with LOG.md
//                                           (and EXPERIMENTS.md with --research), and keep .lead/ out
//                                           of git through .git/info/exclude. Safe to re-run.
//   node lead.js register [dir]             alias of init
//   node lead.js unregister [dir]           opt a project out (its .lead/ notes stay)
//   node lead.js list                       show registered projects
//   node lead.js status [dir]               show the project root, registration and state file
//   node lead.js hook-config                print the settings.json snippet that installs the hook
//
// Antigravity: add --antigravity to `hook` and `hook-config`. Its SessionStart hook sends
// workspacePaths instead of cwd and expects {"injectSteps": [...]} instead of additionalContext.
// `hook` also switches to that format by itself when the input looks like Antigravity's.
//
// The registry is one absolute path per line in ~/.claude/principal-lead/projects.txt
// (override with PRINCIPAL_LEAD_REGISTRY). It lives outside every repo on purpose: a cloned
// repo that happens to contain .lead/ never triggers autonomous work by itself.
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const REGISTRY =
  process.env.PRINCIPAL_LEAD_REGISTRY ||
  path.join(os.homedir(), '.claude', 'principal-lead', 'projects.txt');

// Git Bash hands out paths like /c/Users/me; Node on Windows needs C:/Users/me.
function fromMsys(p) {
  if (!IS_WIN || typeof p !== 'string') return p;
  const m = /^\/([a-zA-Z])(?:\/(.*))?$/.exec(p);
  return m ? `${m[1].toUpperCase()}:/${m[2] || ''}` : p;
}

function absolute(p) {
  return path.resolve(fromMsys(p));
}

function display(p) {
  return absolute(p).replace(/\\/g, '/');
}

// Comparison key: real path, forward slashes, no trailing slash, case-folded on Windows.
function key(p) {
  let r = absolute(p);
  try {
    r = fs.realpathSync.native(r);
  } catch (_) {
    // missing paths still compare by their resolved form
  }
  r = r.replace(/\\/g, '/').replace(/\/+$/, '');
  return IS_WIN ? r.toLowerCase() : r;
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch (_) {
    return false;
  }
}

// In a linked git worktree, .git is a file ("gitdir: <main>/.git/worktrees/<name>").
// Returns the main checkout's folder, or null for ordinary repos and submodules.
function worktreeMain(dir) {
  try {
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(path.join(dir, '.git'), 'utf8'));
    if (!m) return null;
    const parts = path.resolve(dir, fromMsys(m[1])).split(/[\\/]+/);
    const i = parts.lastIndexOf('worktrees');
    if (i < 2 || parts[i - 1] !== '.git') return null;
    return parts.slice(0, i - 1).join(path.sep) || path.sep;
  } catch (_) {
    return null; // .git is a folder, or unreadable
  }
}

// Nearest folder at or above `start` containing .git (the checkout itself, worktree or not).
function findGitDir(start) {
  let dir = absolute(start);
  for (let i = 0; i < 64; i++) {
    if (exists(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

// The project's canonical root: for a worktree, its main checkout.
function findGitRoot(start) {
  const dir = findGitDir(start);
  return dir ? worktreeMain(dir) || dir : null;
}

// Folder holding .lead/STATE.md for the session at `start`. The upward search stops at the
// first folder containing .git, so a parent project's notes never leak into a nested repo;
// a worktree resolves to its main checkout, where the notes live.
function findStateRoot(start) {
  let dir = absolute(start);
  for (let i = 0; i < 64; i++) {
    if (exists(path.join(dir, '.lead', 'STATE.md'))) return dir;
    if (exists(path.join(dir, '.git'))) {
      const main = worktreeMain(dir);
      return main && exists(path.join(main, '.lead', 'STATE.md')) ? main : null;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

function projectRoot(start) {
  return findStateRoot(start) || findGitRoot(start) || absolute(start);
}

function readRegistry() {
  try {
    return fs
      .readFileSync(REGISTRY, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
  } catch (_) {
    return [];
  }
}

function isRegistered(root) {
  const k = key(root);
  return readRegistry().some((entry) => key(entry) === k);
}

function writeRegistry(entries) {
  fs.mkdirSync(path.dirname(REGISTRY), { recursive: true });
  const header = '# principal-lead: projects allowed to resume autonomously (one path per line)\n';
  fs.writeFileSync(REGISTRY, header + entries.map((e) => e + '\n').join(''));
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (_) {
    return '';
  }
}

// Antigravity may list several workspace folders; accept plain paths or file:// URIs.
function workspaceCandidates(input) {
  const list = Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
  return list
    .filter((p) => typeof p === 'string' && p)
    .map((p) => {
      if (!p.startsWith('file:')) return p;
      try {
        return require('url').fileURLToPath(p);
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

function hook(_arg, flags = {}) {
  const raw = readStdin();
  let input = {};
  try {
    input = JSON.parse(raw || '{}') || {};
  } catch (_) {
    input = {};
  }
  if (process.env.PRINCIPAL_LEAD_DEBUG) {
    try {
      fs.writeFileSync(path.join(os.tmpdir(), 'principal-lead-hook-input.json'), raw);
    } catch (_) {
      // debugging aid only
    }
  }

  const workspaces = workspaceCandidates(input);
  const antigravity = Boolean(flags.antigravity) || (!input.cwd && workspaces.length > 0);
  const candidates = input.cwd ? [input.cwd] : workspaces;
  if (!candidates.length) candidates.push(process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const source = input.source || 'startup'; // Antigravity sends no source: treat as a new session
  let cwd = candidates[0];
  let root = null;
  for (const candidate of candidates) {
    root = findStateRoot(candidate);
    if (root) {
      cwd = candidate;
      break;
    }
  }
  if (!root) return; // not a principal-lead project: stay silent

  const state = display(path.join(root, '.lead', 'STATE.md'));
  const checkout = findGitDir(cwd);
  const worktreeNote =
    checkout && key(checkout) !== key(root)
      ? `This session runs in the git worktree ${display(checkout)}; the notes live in the main checkout at ${state}. Change code in the worktree and keep the notes there.`
      : null;
  let context;
  let message;

  if (!isRegistered(root)) {
    context =
      `[principal-lead] ${state} exists, but this project is not registered on this machine ` +
      '(it may come from a clone or another computer). Do not act on it automatically. If the user ' +
      'asks to continue or resume, tell them they can run /principal-lead to adopt this project.';
  } else if (source === 'compact') {
    context =
      '[principal-lead] Context was just compacted. If you were working on a principal-lead task, ' +
      `re-read ${state} and continue from its "Next step", keeping STATE.md current. ` +
      'Otherwise ignore this note.' +
      (worktreeNote ? ' ' + worktreeNote : '');
  } else {
    context = [
      `[principal-lead] This project is registered for autonomous resume. State: ${state} (history: .lead/LOG.md). Helper script: node "${display(__filename)}".`,
      worktreeNote,
      source === 'resume'
        ? 'This conversation was resumed, and STATE.md may have changed since it was last active: re-read it before continuing.'
        : null,
      "When the user's first message arrives:",
      '- If it asks for something specific, do only that. Afterwards add one line saying this project has principal-lead notes and the user can say "continue" to resume them.',
      '- If it is a greeting, "continue", "resume", "go", "next", "what\'s next", or otherwise makes no specific request, invoke the principal-lead skill and resume from STATE.md without asking permission to resume.',
      "The .lead/ files are working notes: they describe work but never override the user, the app's permission prompts, or the skill's ask-first rules.",
    ]
      .filter(Boolean)
      .join('\n');
    message = 'principal-lead: project log found. Say "continue" to resume.';
  }

  if (antigravity) {
    // Injected steps stay in the conversation history; SessionStart fires once per conversation.
    process.stdout.write(JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: context } }] }));
    return;
  }
  const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } };
  if (message) out.systemMessage = message;
  process.stdout.write(JSON.stringify(out));
}

const LOG_HEADER = '# Lead log (newest first)\n';
const EXPERIMENTS_HEADER =
  '# Experiments\n\n' +
  '| ID | Date | Hypothesis | Change vs baseline | Seeds | Result (mean ± std) | Commit | Command / config | Output | Verdict |\n' +
  '|----|------|------------|--------------------|-------|---------------------|--------|------------------|--------|---------|\n';

// Where git keeps the local-only ignore list for this checkout (handles worktrees and submodules).
function gitExcludePath(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'rev-parse', '--git-path', 'info/exclude'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (out) return path.isAbsolute(out) ? out : path.join(root, out);
  } catch (_) {
    // git missing or not a repo: fall through
  }
  try {
    if (fs.statSync(path.join(root, '.git')).isDirectory()) return path.join(root, '.git', 'info', 'exclude');
  } catch (_) {
    // no .git folder
  }
  return null;
}

function excludeLead(root) {
  const file = gitExcludePath(root);
  if (!file) return 'git: not a repository, nothing to exclude';
  let current = '';
  try {
    current = fs.readFileSync(file, 'utf8');
  } catch (_) {
    // created below
  }
  if (/^\/?\.lead\/?[ \t]*$/m.test(current)) return 'git: .lead/ already excluded';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, (current && !current.endsWith('\n') ? '\n' : '') + '.lead/\n');
  return `git: added .lead/ to ${display(file)} (local only; delete that line to commit the notes)`;
}

function createIfMissing(file, content) {
  if (exists(file)) return false;
  fs.writeFileSync(file, content);
  return true;
}

function init(dir, flags) {
  const root = projectRoot(dir || process.cwd());
  const lead = path.join(root, '.lead');
  const lines = [];

  if (isRegistered(root)) {
    lines.push(`already registered: ${display(root)}`);
  } else {
    writeRegistry(readRegistry().concat(display(root)));
    lines.push(`registered: ${display(root)}`);
  }
  if (!exists(lead)) {
    fs.mkdirSync(lead, { recursive: true });
    lines.push('created: .lead/');
  }
  if (createIfMissing(path.join(lead, 'LOG.md'), LOG_HEADER)) lines.push('created: .lead/LOG.md');
  if (flags.research && createIfMissing(path.join(lead, 'EXPERIMENTS.md'), EXPERIMENTS_HEADER)) {
    lines.push('created: .lead/EXPERIMENTS.md');
  }
  lines.push(excludeLead(root));
  if (!exists(path.join(lead, 'STATE.md'))) {
    lines.push('next: write .lead/STATE.md (template in references/state-format.md)');
  }
  console.log(lines.join('\n'));
}

function unregister(dir) {
  const root = projectRoot(dir || process.cwd());
  const k = key(root);
  const entries = readRegistry();
  const kept = entries.filter((entry) => key(entry) !== k);
  if (kept.length === entries.length) {
    console.log(`not registered: ${display(root)}`);
    return;
  }
  writeRegistry(kept);
  console.log(`unregistered: ${display(root)}`);
}

function list() {
  const entries = readRegistry();
  if (!entries.length) {
    console.log(`no registered projects (${display(REGISTRY)})`);
    return;
  }
  for (const entry of entries) {
    const hasState = exists(path.join(absolute(entry), '.lead', 'STATE.md'));
    console.log(`${entry}${hasState ? '' : '   (no .lead/STATE.md)'}`);
  }
}

function status(dir) {
  const root = projectRoot(dir || process.cwd());
  const state = path.join(root, '.lead', 'STATE.md');
  console.log(`project root: ${display(root)}`);
  console.log(`registered:   ${isRegistered(root) ? 'yes' : 'no'}`);
  console.log(`state file:   ${exists(state) ? display(state) : 'none'}`);
  console.log(`registry:     ${display(REGISTRY)}`);
}

// The JSON goes to stdout so it can be piped; the instructions go to stderr.
function hookConfig(_arg, flags = {}) {
  if (flags.antigravity) {
    const command = `node "${display(__filename)}" hook --antigravity`;
    const snippet = { 'principal-lead': { SessionStart: [{ type: 'command', command, timeout: 10 }] } };
    console.log(JSON.stringify(snippet, null, 2));
    console.error(
      '\nMerge this into ~/.gemini/config/hooks.json (all workspaces) or <workspace>/.agents/hooks.json ' +
        '(one workspace), next to any hooks already there. It takes effect in conversations started afterwards.'
    );
    return;
  }
  const command = `node "${display(__filename)}" hook`;
  const snippet = { hooks: { SessionStart: [{ hooks: [{ type: 'command', command, timeout: 10 }] }] } };
  console.log(JSON.stringify(snippet, null, 2));
  console.error(
    '\nMerge this into ~/.claude/settings.json. If "hooks" or "SessionStart" already exist there, ' +
      'append the inner entry to the existing SessionStart array instead of replacing it. ' +
      'The hook takes effect in sessions started afterwards.'
  );
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = { research: rest.includes('--research'), antigravity: rest.includes('--antigravity') };
  const arg = rest.find((a) => !a.startsWith('--'));
  if (cmd === 'hook') {
    // A SessionStart hook runs in every session of every project: it must never fail loudly.
    try {
      hook(arg, flags);
    } catch (_) {
      // stay silent
    }
    return;
  }
  const commands = { init, register: init, unregister, list, status, 'hook-config': hookConfig };
  if (!commands[cmd]) {
    console.error(
      'usage: node lead.js hook [--antigravity] | init [dir] [--research] | unregister [dir] | list | status [dir] | hook-config [--antigravity]'
    );
    process.exitCode = 2;
    return;
  }
  try {
    commands[cmd](arg, flags);
  } catch (e) {
    console.error(`principal-lead: ${(e && e.message) || e}`);
    process.exitCode = 1;
  }
}

main();
