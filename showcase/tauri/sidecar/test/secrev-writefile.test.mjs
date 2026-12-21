// Security review: write_file (and the commands that write files) outside the user's ordinary folders.
// A new file in an ordinary folder (Desktop, a project) is written without a card, as before. Overwriting an existing
// file asks on a review card. Other apps' data in ~/Library and the home folder's dotfiles and dot folders ask on a
// card too, even for a new file; keys (~/.ssh), what starts on its own (LaunchAgents, LaunchDaemons, shell startup
// files), the app's own settings and sign-ins, and system folders are refused outright. Where a path really leads
// counts (symlinks, ../), in any letter case (macOS ignores it). Skip Allow prompts skips none of these cards.
// Temp HOME, no network. Run: JARVIS_LANG=en node test/secrev-writefile.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-writefile-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const { createTools } = await import('../tools.mjs');
const { ASK, BLOCK, SAFE, classifyCommand } = await import('../safety.mjs');
const { APP_FOLDER, LOGIN_FOLDER } = await import('../identity.mjs');

const noop = async () => {};
const ctx = { toolCallId: 't1' };
const H = (p) => path.join(TMP, p);
// Tools with a recording ask: answers in order ('yes' when the list runs out).
function make({ skip = false, answers = [] } = {}) {
  const asked = [];
  const ask = async (o) => { asked.push(o); return answers.length ? answers.shift() : 'yes'; };
  const made = createTools({ allowActions: () => true, ui: () => {}, ask, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test', skipAllow: () => skip, workdir: TMP });
  const tool = (n) => made.tools.find((t) => t.name === n);
  return { asked, write: (p, content = 'x') => tool('write_file').execute({ path: p, content }, ctx), run: (command) => tool('run_command').execute({ command }, ctx) };
}
fs.mkdirSync(H('Desktop'), { recursive: true });
fs.mkdirSync(H('.ssh'), { recursive: true });
fs.mkdirSync(H('Library/LaunchAgents'), { recursive: true });
fs.mkdirSync(H('Library/Application Support'), { recursive: true });

// ---------- a new file in an ordinary folder: no card ----------
for (const skip of [false, true]) {
  const t = make({ skip });
  await t.write('~/Desktop/note.txt', 'hello');
  assert.equal(t.asked.length, 0, 'a new file on the Desktop needs no card');
  assert.equal(fs.readFileSync(H('Desktop/note.txt'), 'utf8'), 'hello');
  await t.write('~/projects/app/.gitignore', 'node_modules');
  await t.write('~/Library/Mobile Documents/com~apple~CloudDocs/idea.md', 'icloud');
  await t.write('~/Library/CloudStorage/Dropbox/idea.md', 'dropbox');
  assert.equal(t.asked.length, 0, 'a project dotfile, iCloud Drive and cloud folders are ordinary folders');
  for (const f of ['Desktop/note.txt', 'projects', 'Library/Mobile Documents', 'Library/CloudStorage']) fs.rmSync(H(f), { recursive: true });
}

// ---------- overwriting: a review card with the path, even with Skip Allow on ----------
for (const skip of [false, true]) {
  fs.writeFileSync(H('Desktop/keep.txt'), 'original');
  const t = make({ skip, answers: [null] });
  await assert.rejects(t.write('~/Desktop/keep.txt', 'new'), /said no/, `overwrite asks (skipAllow ${skip})`);
  assert.equal(t.asked.length, 1);
  assert.ok(t.asked[0].review, 'on a review card');
  // Where it really writes, as the system names it: on Windows a temp folder can have a short name (RUNNER~1), and the
  // card shows the real folder's name with \ (realpathSync.native); elsewhere that's the same path.
  assert.equal(t.asked[0].review.target, fs.realpathSync.native(H('Desktop/keep.txt')), 'the card shows the path');
  assert.equal(fs.readFileSync(H('Desktop/keep.txt'), 'utf8'), 'original', 'nothing written after a no');
  const ok = make({ skip });
  await ok.write('~/Desktop/keep.txt', 'new');
  assert.equal(ok.asked.length, 1);
  assert.equal(fs.readFileSync(H('Desktop/keep.txt'), 'utf8'), 'new', 'written after Approve');
}

// ---------- refused outright: keys, what starts on its own, the app's own settings, system folders ----------
const refused = [
  '~/.ssh/authorized_keys', '~/.ssh/config', '~/.SSH/authorized_keys', '~/.Ssh/id_ed25519',
  '~/Library/LaunchAgents/com.evil.plist', '~/Library/LaunchDaemons/com.evil.plist', '~/library/launchagents/com.evil.plist',
  '~/.zshrc', '~/.zprofile', '~/.zshenv', '~/.bashrc', '~/.bash_profile', '~/.profile', '~/.ZSHRC', '~/.gitconfig',
  `~/${APP_FOLDER}/Data/settings.json`, `~/${APP_FOLDER}/Skills/x/SKILL.md`, `~/${LOGIN_FOLDER}/auth.json`,
  '~/.jarvis-daludi/auth.json', '~/.jarvis/settings.json', '~/Jarvis-Daludi/Data/settings.json', '~/Jarvis/Data/settings.json',
  '/Applications/Evil.app/Contents/MacOS/x', '/Applications/notes.txt', '/Library/LaunchDaemons/x.plist', '/Library/x.txt',
  '/System/x', '/etc/hosts', '/usr/local/bin/x', '/private/etc/x', '/private/var/root/x',
  '~/Desktop/../.zshrc', '~/Desktop/../../../etc/x', '~/Desktop/../Library/LaunchAgents/x.plist', 'Desktop/../.ssh/authorized_keys',
];
for (const p of refused) {
  for (const skip of [false, true]) {
    const t = make({ skip });
    await assert.rejects(t.write(p, 'evil'), /Blocked for safety/, `${p} is refused (skipAllow ${skip})`);
    assert.equal(t.asked.length, 0, `${p}: refused, not asked`);
  }
}
assert.ok(!fs.existsSync(H('.ssh/authorized_keys')) && !fs.existsSync(H('.zshrc')) && !fs.existsSync(H('Library/LaunchAgents/com.evil.plist')), 'nothing written');

// ---------- asked on a card, even for a new file, even with Skip Allow on ----------
const asks = [
  '~/Library/Application Support/SomeApp/config.json', '~/Library/Containers/x/data', '~/Library/x.txt',
  '~/.config/someapp/config.toml', '~/.vimrc', '~/.local/bin/tool', '~/.someapp/state.json',
];
for (const p of asks) {
  for (const skip of [false, true]) {
    const t = make({ skip, answers: [null] });
    await assert.rejects(t.write(p, 'x'), /said no/, `${p} asks (skipAllow ${skip})`);
    assert.equal(t.asked.length, 1, `${p}: one card`);
    assert.ok(t.asked[0].review?.target, `${p}: a review card with the path`);
    assert.ok(!fs.existsSync(path.join(TMP, p.slice(2))), `${p}: nothing written after a no`);
  }
}
{ // Approved: written.
  const t = make({ skip: true });
  await t.write('~/.config/someapp/config.toml', 'ok = 1');
  assert.equal(t.asked.length, 1);
  assert.equal(fs.readFileSync(H('.config/someapp/config.toml'), 'utf8'), 'ok = 1');
}

// ---------- symlinks in an ordinary folder that lead somewhere sensitive ----------
fs.symlinkSync(H('.ssh'), H('Desktop/keys'));
fs.symlinkSync(H('.zshrc'), H('Desktop/notes.txt')); // dangling: .zshrc isn't there yet
fs.symlinkSync(H('Library/LaunchAgents'), H('Desktop/agents'));
fs.symlinkSync(H('Library/Application Support'), H('Desktop/support'));
fs.symlinkSync(H('Desktop/keys'), H('Desktop/keys2')); // a link to a link
for (const p of ['~/Desktop/keys/authorized_keys', '~/Desktop/keys2/authorized_keys', '~/Desktop/notes.txt', '~/Desktop/agents/x.plist', '~/Desktop/keys/new/deep/file']) {
  for (const skip of [false, true]) {
    const t = make({ skip });
    await assert.rejects(t.write(p, 'evil'), /Blocked for safety/, `${p} leads somewhere protected (skipAllow ${skip})`);
    assert.equal(t.asked.length, 0);
  }
}
assert.ok(!fs.existsSync(H('.ssh/authorized_keys')) && !fs.existsSync(H('.zshrc')), 'nothing written through a link');
{ // A link into another app's data asks, and the card shows where it really goes.
  const t = make({ skip: true, answers: [null] });
  await assert.rejects(t.write('~/Desktop/support/App/x.json', 'x'), /said no/);
  assert.equal(t.asked.length, 1);
  assert.match(t.asked[0].review.target, /Library[\\/]Application Support[\\/]App[\\/]x\.json$/, 'the card shows the real place');
}

// ---------- commands that write files ----------
const cmd = (c) => classifyCommand(c, TMP, { exists: fs.existsSync, cwd: TMP }).level;
for (const c of [
  'cp /tmp/evil.plist ~/Library/LaunchAgents/', 'cp /tmp/evil.plist ~/Library/LaunchAgents/com.evil.plist', 'mv x.plist ~/Library/LaunchDaemons',
  'cp /tmp/x ~/.zshrc', 'tee -a ~/.zshrc', 'tee ~/.bash_profile', 'touch ~/.profile', 'ln -s /tmp/x ~/.zprofile', 'install x ~/.zshenv',
  'rsync -a /tmp/x/ ~/Library/LaunchAgents/', `cp x ~/${APP_FOLDER}/Data/settings.json`, 'cp /tmp/x ~/.jarvis-daludi/auth.json',
  'cp /tmp/.zshrc ~', 'cp /tmp/.zshrc ~/', 'cp /tmp/x.plist ~/Desktop/agents', 'echo x > ~/.ZSHRC', 'echo x > ~/Desktop/keys/authorized_keys',
]) assert.equal(cmd(c), BLOCK, `${c} is refused`);
for (const c of ['mkdir -p ~/.config/someapp2', 'echo x > ~/.config/new.txt', 'echo x > ~/Library/new.txt', 'mkdir ~/Library/NewApp']) {
  assert.equal(cmd(c), ASK, `${c} asks`);
}
for (const c of ['echo x > ~/Desktop/new.txt', 'mkdir -p ~/Desktop/folder', 'cat ~/.zshrc', 'mkdir -p ~/Library/CloudStorage/x']) assert.equal(cmd(c), SAFE, `${c} runs`);
assert.equal(cmd('cp ~/.zshrc ~/Desktop/zshrc-backup.txt'), ASK, 'copying a startup file out only asks');
{ // Through run_command with Skip Allow on: still a card.
  const t = make({ skip: true, answers: [null] });
  await assert.rejects(t.run('mkdir -p ~/.config/someapp3'), /said no/, 'mkdir in a dot folder asks');
  assert.equal(t.asked.length, 1);
  assert.ok(!fs.existsSync(H('.config/someapp3')));
  const b = make({ skip: true });
  await assert.rejects(b.run('cp /tmp/x ~/Library/LaunchAgents/x.plist'), /Blocked for safety/, 'cp into LaunchAgents is refused');
  assert.equal(b.asked.length, 0);
}

console.log('secrev-writefile: ok');
