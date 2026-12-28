// A command that deletes files, moves them to the Trash or writes over one asks on the red card (kind 'delete') that
// names what goes, however it's written: rm, rmdir, unlink, trash, find -delete, git clean, mv over a file that's there,
// chained, through sudo or xargs, or inside sh -c. Only the card's look and words: what asks, asks as before.
// Every answer here is no, so nothing runs. Temp HOME, no network. Run: JARVIS_LANG=en node test/erase-card.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-erase-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const { createTools } = await import('../tools.mjs');
const { ASK, BLOCK, classifyCommand, commandErases } = await import('../safety.mjs');

const files = ['Desktop/a.txt', 'Desktop/b.txt', 'Desktop/Teste Balu/teste1.txt', 'x.txt', 'keep.txt', '.Trash/old.txt'];
for (const f of files) { fs.mkdirSync(path.dirname(path.join(TMP, f)), { recursive: true }); fs.writeFileSync(path.join(TMP, f), f); }
const noop = async () => {};
let failed = 0;
const check = (name, fn) => { try { fn(); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`); } };

/** The card a command asks on, answered no. */
async function card(command, skip = false) {
  const asked = [];
  const { tools } = createTools({ allowActions: () => true, ui: () => {}, ask: async (o) => { asked.push(o); return null; }, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test', skipAllow: () => skip, workdir: TMP });
  await assert.rejects(tools.find((t) => t.name === 'run_command').execute({ command }, { toolCallId: 't1' }), /said no/, `${command}: a no stops it`);
  assert.equal(asked.length, 1, `${command}: asks once`);
  return asked[0].review;
}

// ---------- red, with what goes ----------
const D = 'Delete files', T = 'Move files to the Trash', O = 'Overwrite a file';
// A command is written for the shell it runs in: sh escapes a space and a ; with \, but in Windows' cmd \ is a character like
// any other (it parts folders), so the space goes in quotes and the ; stands alone.
const WIN = process.platform === 'win32', SPACED = WIN ? '~/Desktop/"Teste Balu"' : '~/Desktop/Teste\\ Balu', END = WIN ? ';' : '\\;';
const red = [ // command, action, the card's target, a folder?
  ['rm x.txt', D, '~/x.txt'], ['rm -f ~/Desktop/a.txt ~/Desktop/b.txt', D, '~/Desktop/a.txt\n~/Desktop/b.txt'],
  ['rm -- -x.txt', D, '~/-x.txt'], ['/bin/rm x.txt', D, '~/x.txt'], ['\\rm x.txt', D, '~/x.txt'], ['r""m x.txt', D, '~/x.txt'],
  ['rmdir "~/Desktop/Teste Balu"', D, '~/Desktop/Teste Balu'], ['unlink ~/Desktop/a.txt', D, '~/Desktop/a.txt'],
  ['trash ~/Desktop/a.txt', T, '~/Desktop/a.txt'],
  [`mv ${SPACED}/teste1.txt ~/.Trash/ && ls ${SPACED}/ && ls ~/.Trash/ | grep teste1`, T, '~/Desktop/Teste Balu/teste1.txt'],
  ["find ~/Desktop -name '*.txt' -delete", D, '~/Desktop', true], [`find ~/Desktop -name '*.txt' -exec rm {} ${END}`, D, '~/Desktop', true],
  ["find ~/Desktop -name '*.txt' -print0 | xargs -0 rm -f", D, '~/Desktop', true],
  ['find ~/Desktop -name "*.txt" | xargs -I{} mv {} ~/.Trash/', T, '~/Desktop', true],
  ['git clean -fd', D, '~', true], ['git -C ~/Desktop clean -fdx', D, '~/Desktop', true], ['git rm a.txt', D, '~/a.txt'],
  ['mv ~/Desktop/a.txt ~/Desktop/b.txt', O, '~/Desktop/b.txt'], ['mv ~/Desktop/a.txt x.txt', O, '~/x.txt'], ['cp x.txt keep.txt', O, '~/keep.txt'],
  ['echo hi > x.txt', O, '~/x.txt'], [': > x.txt', O, '~/x.txt'], ['echo a | tee x.txt', O, '~/x.txt'], ['truncate -s 0 x.txt', O, '~/x.txt'],
  ['cd ~/Desktop && rm a.txt', D, '~/Desktop/a.txt'], ['ls; rm x.txt', D, '~/x.txt'], ['ls\nrm x.txt', D, '~/x.txt'], ['false || rm x.txt', D, '~/x.txt'],
  ["sh -c 'rm x.txt'", D, '~/x.txt'], ['bash -lc "cd ~/Desktop && rm -f a.txt"', D, '~/Desktop/a.txt'], [`zsh -c "sh -c 'rm x.txt'"`, D, '~/x.txt'],
  ['for f in a.txt b.txt; do rm ~/Desktop/$f; done', D, '~/Desktop/a.txt\n~/Desktop/b.txt'], ['F=x.txt; rm "$F"', D, '~/x.txt'],
  ['if [ -f x.txt ]; then rm x.txt; fi', D, '~/x.txt'], ['env A=1 rm x.txt', D, '~/x.txt'], ['command rm x.txt', D, '~/x.txt'], ['echo $(rm x.txt)', D, '~/x.txt'],
  ['eval "rm x.txt"', D, '~/x.txt'], ['rm x.txt 2>/dev/null', D, '~/x.txt'],
  [`python3 -c "import os; os.remove('x.txt')"`, D, '~', true], [`osascript -e 'tell application "Finder" to empty trash'`, D, '~/.Trash', true],
];
for (const [command, action, target, folder] of red) {
  for (const skip of [false, true]) {
    const r = await card(command, skip);
    check(`${command} (skip ${skip})`, () => {
      assert.equal(r.kind, 'delete', 'the red card');
      assert.deepEqual([r.action, r.target, r.targetKind], [action, target, folder ? 'folder' : 'file']);
      assert.deepEqual([r.text, r.textKind], [command, 'command'], 'the whole command is on it');
      assert.ok(r.risk, 'it says what happens');
    });
  }
}

// ---------- not red: it deletes nothing ----------
for (const command of [
  'mv ~/Desktop/a.txt ~/Desktop/new.txt', 'mv -n ~/Desktop/a.txt ~/Desktop/b.txt', 'mv x.txt ~/Desktop/', 'cp x.txt new.txt', 'echo hi >> x.txt', 'echo a | tee -a x.txt',
  'git clean -n', 'git rm --cached a.txt', 'git commit -m "rm old files"', 'npm run build', 'touch new.txt # rm x.txt', 'npm install # > x.txt',
]) {
  const v = classifyCommand(command, TMP, { exists: fs.existsSync, cwd: TMP });
  if (v.level === ASK) { const r = await card(command); check(command, () => assert.deepEqual([r.kind, r.action], ['other', 'Run a command'])); } else check(command, () => assert.equal(commandErases(command, TMP, { cwd: TMP }), null));
}
for (const command of ['echo "rm x.txt"', 'grep rm x.txt', 'ls 2>/dev/null', 'echo "a > x.txt"', 'git status']) check(command, () => assert.equal(commandErases(command, TMP, { cwd: TMP }), null));

// ---------- the rules stay: sudo is refused, never asked, and the card would be red anyway ----------
for (const command of ['sudo rm x.txt', 'sudo -u root rm x.txt', 'sudo sh -c "rm x.txt"']) check(command, () => {
  assert.equal(classifyCommand(command, TMP, { exists: fs.existsSync, cwd: TMP }).level, BLOCK);
  assert.deepEqual([commandErases(command, TMP, { cwd: TMP })?.how, commandErases(command, TMP, { cwd: TMP })?.files], ['delete', ['~/x.txt']]);
});

// ---------- odd text never breaks the card ----------
for (const command of ["rm 'x", 'rm "$(', 'rm `', '((((', 'rm <<', "for x in; do rm $x; done", 'sh -c '.repeat(50), 'rm \\', `rm ${'$('.repeat(200)}`, `${'a=$a$a;'.repeat(3000)}rm $a`]) check(JSON.stringify(command.slice(0, 40)), () => { commandErases(command, TMP, { cwd: TMP }); });

for (const f of files) assert.equal(fs.readFileSync(path.join(TMP, f), 'utf8'), f, `${f} is still there`);
if (failed) { console.log(`erase-card: ${failed} failed`); process.exit(1); }
console.log('erase-card: ok');
