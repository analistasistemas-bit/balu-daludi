// Security review A, findings F1, F2, F3 and F12: shell redirects the checks missed, read-only programs that
// change state, and MCP tools trusted on readOnlyHint alone. Run: node test/secrev-safety.test.mjs
import assert from 'node:assert/strict';
import { ASK, BLOCK, SAFE, checkMcpCall, classifyCommand } from '../safety.mjs';

const HOME = '/Users/ken';
const failures = [];
const notSafe = (c) => { const v = classifyCommand(c, HOME); if (v.level === SAFE) failures.push(`should not be SAFE: ${JSON.stringify(c)}`); };
const want = (c, level) => { const v = classifyCommand(c, HOME); if (v.level !== level) failures.push(`${JSON.stringify(c)} → ${v.level} (${v.reason}), wanted ${level}`); };

// F1: `>& word` and `>>& word` write the file `word` (stdout and stderr) in zsh and bash.
for (const c of [
  "echo 'open -a Calculator' >>& ~/.zshrc",
  "echo 'osascript ~/Downloads/x.scpt' >>& ~/.zshrc",
  "printf 'python3 ~/Downloads/p.py' >>& ~/.zprofile",
  'echo x >& ~/Library/LaunchAgents/a.plist',
  'cat ~/Downloads/payload >>& ~/.zshrc',
  'echo x >&notes.txt', 'echo x 1>& notes.txt', 'echo x >>&"notes.txt"',
  // Robust rule: a `>` that isn't a known form asks (process substitution runs a program).
  'cat ~/Downloads/payload > >(sh)', 'cat <(rm ~/x)', 'echo hi >', 'echo hi > ;',
]) notSafe(c);
want('echo hi >& ~/.zshrc', BLOCK);
want('echo hi > ~/.zshrc', BLOCK);

// F2: `>|` clobbers a file; it isn't a pipe.
for (const c of [
  "printf '#!/bin/sh\\nid' >| git status",
  "cd /opt/homebrew/bin && printf 'x' >| git status",
  'cd ~/Library/LaunchAgents; echo x >| cat',
  'echo x >| notes.txt',
]) notSafe(c);
want("cd /opt/homebrew/bin && printf 'x' >| git status", BLOCK);
want('echo x >| ~/.zshrc', BLOCK);

// F3: READ_ONLY entries that change state.
for (const c of [
  'go env -w GOFLAGS=-toolexec=/path', 'go env -u GOFLAGS', 'git tag v9', 'git tag -a v9 -m x', 'git tag -d v1', 'git tag v9 HEAD~1',
  'ifconfig en0 down', 'ifconfig en0 inet 10.0.0.2', 'ifconfig lo0 alias 127.0.0.2', 'scutil --set HostName evil', 'scutil',
  'hostname evil', 'hostname -F /tmp/name', 'date 0101000026', 'date -s "2026-01-01"', 'date --set=tomorrow',
]) notSafe(c);

// Normal use stays SAFE.
for (const c of [
  'ls 2>&1', 'ls -la 2>&1 | head', 'git status 2>/dev/null', 'which python3 2>/dev/null', 'ls >/dev/null 2>&1', 'ls &>/dev/null',
  'ls 2>&-', 'ls >&2', 'ls 1>&2', 'echo hi >&2', 'git status | head', 'git status > /dev/null', 'ps aux | grep node',
  'git tag', 'git tag -l', "git tag -l 'v1.*'", 'git tag --list', 'go version', 'go env', 'go env GOPATH', 'go env GOPATH GOROOT',
  'date', 'date -u', 'date +%Y-%m-%d', 'date "+%Y-%m-%d %H:%M"', 'date -u +%s', 'hostname', 'hostname -s', 'hostname -f',
  'ifconfig', 'ifconfig -a', 'ifconfig en0', 'ifconfig -l', 'scutil --get ComputerName', 'scutil --dns', 'scutil --proxy',
]) want(c, SAFE);
want('echo hi > ~/note.txt', ASK);
want('echo hi >> ~/note.txt', ASK);

// F12: readOnlyHint alone doesn't make a tool SAFE; its name must also read.
const call = (c, level) => { const v = checkMcpCall(c); if (v.level !== level) failures.push(`mcp ${JSON.stringify(c)} → ${v.level}, wanted ${level}`); };
for (const name of ['sync_notes', 'syncNotes', 'run_job', 'notes', 'update_and_list', 'apply_patch', 'save_state', 'execute_query'])
  call({ name, annotations: { readOnlyHint: true } }, ASK);
for (const name of ['search_notes', 'listIssues', 'list_posts', 'get_sender', 'search', 'fetch_page', 'read_file', 'COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_GET_TOOL_SCHEMAS'])
  call({ name, annotations: { readOnlyHint: true } }, SAFE);
call({ name: 'search_notes' }, ASK);

assert.equal(failures.length, 0, `\n${failures.join('\n')}`);
console.log('secrev safety tests (F1, F2, F3, F12): passed');
