import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSecrets, retryLoad, runInput } from '../secrets.mjs';
import { APP_ID, APP_NAME } from '../identity.mjs';
import { OLD } from '../migrate.mjs';

// macOS: the helper gets the secret on stdin only, never in its arguments.
{
  const calls = [], kc = new Map();
  const exec = async (cmd, args, input = '') => {
    calls.push({ cmd, args, input });
    const [c, name] = args;
    if (c === 'secret-set') { kc.set(name, input); return { code: 0, stdout: '{"ok":true}' }; }
    if (c === 'secret-get') return { code: 0, stdout: JSON.stringify(kc.has(name) ? { ok: true, found: true, value: kc.get(name) } : { ok: true, found: false }) };
    if (c === 'secret-delete') { kc.delete(name); return { code: 0, stdout: '{"ok":true}' }; }
  };
  const s = createSecrets({ platform: 'darwin', hands: '/x/jarvis-hands', exec });
  assert.equal(s.kind, 'keychain');
  assert.equal(await s.get('fish-audio'), null);
  await s.set('fish-audio', 'sk-fish-SECRET');
  assert.equal(await s.get('fish-audio'), 'sk-fish-SECRET');
  assert.ok(calls.every((c) => !c.args.join(' ').includes('SECRET')), 'never in argv');
  assert.equal(calls.find((c) => c.args[0] === 'secret-set').input, 'sk-fish-SECRET');
  await s.delete('fish-audio');
  assert.equal(await s.get('fish-audio'), null);
  await assert.rejects(s.get('../etc'), /bad secret name/);
  const broken = createSecrets({ platform: 'darwin', hands: '/x', exec: async () => ({ code: 1, stdout: '{"ok":false,"error":"keychain read failed (-25308)"}' }) });
  await assert.rejects(broken.get('fish-audio'), /-25308/);
  await assert.rejects(broken.set('fish-audio', 'k'), /keychain/);
  const garbage = createSecrets({ platform: 'darwin', hands: '/x', exec: async () => ({ code: -1, stdout: '' }) });
  await assert.rejects(garbage.set('fish-audio', 'k'), /keychain unavailable/, 'a missing helper is a failure, not a silent save');
}

// Windows: DPAPI through PowerShell, secret on stdin; only the sealed blob is written to disk.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-'));
  const calls = [];
  const exec = async (cmd, args, input) => {
    calls.push({ cmd, args, input });
    const script = args.at(-1);
    if (script.includes('::Protect(')) return { code: 0, stdout: `SEALED:${Buffer.from(input).toString('base64')}\r\n` };
    if (script.includes('::Unprotect(')) return { code: 0, stdout: Buffer.from(input.replace('SEALED:', ''), 'base64').toString() };
  };
  const s = createSecrets({ platform: 'win32', dataDir: dir, exec });
  assert.equal(s.kind, 'dpapi');
  await s.set('fish-audio', 'sk-fish-SECRET');
  const disk = fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8');
  assert.ok(!disk.includes('sk-fish-SECRET') && disk.includes('SEALED:'), 'only the sealed blob on disk');
  assert.equal(await s.get('fish-audio'), 'sk-fish-SECRET');
  assert.ok(calls.every((c) => c.cmd === 'powershell.exe' && !c.args.join(' ').includes('SECRET')), 'never in argv');
  assert.ok(calls[0].args.at(-1).includes("'CurrentUser'"));
  await s.delete('fish-audio');
  assert.equal(await s.get('fish-audio'), null);
  const failing = createSecrets({ platform: 'win32', dataDir: dir, exec: async () => ({ code: 1, stdout: '' }) });
  await assert.rejects(failing.set('fish-audio', 'k'), /could not protect/);
  assert.ok(!fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8').includes('"k"'), 'nothing saved in the clear when DPAPI fails');
  if (process.platform !== 'win32') assert.equal((fs.statSync(path.join(dir, 'secrets.json')).mode & 0o777), 0o600);
  fs.rmSync(dir, { recursive: true, force: true });
}

// Linux: the desktop's keyring through secret-tool, secret on stdin only.
{
  const calls = [], ring = new Map();
  const exec = async (cmd, args, input = '') => {
    calls.push({ cmd, args, input });
    const [c] = args, name = args.at(-1);
    if (c === 'store') { ring.set(name, input); return { code: 0, stdout: '', stderr: '' }; }
    if (c === 'lookup') return ring.has(name) ? { code: 0, stdout: ring.get(name), stderr: '' } : { code: 1, stdout: '', stderr: '' };
    if (c === 'clear') { ring.delete(name); return { code: 0, stdout: '', stderr: '' }; }
  };
  const s = createSecrets({ platform: 'linux', exec });
  assert.equal(s.kind, 'keyring');
  assert.equal(await s.get('fish-audio'), null, 'nothing saved yet');
  await s.set('fish-audio', 'sk-fish-SECRET');
  assert.equal(await s.get('fish-audio'), 'sk-fish-SECRET');
  assert.ok(calls.every((c) => c.cmd === 'secret-tool' && !c.args.join(' ').includes('SECRET')), 'never in argv');
  const store = calls.find((c) => c.args[0] === 'store');
  assert.equal(store.input, 'sk-fish-SECRET', 'on stdin, with no newline added');
  assert.deepEqual(store.args, ['store', '--label', `${APP_NAME}: fish-audio`, 'service', APP_ID, 'account', 'fish-audio']);
  await s.delete('fish-audio');
  assert.equal(await s.get('fish-audio'), null);
  await assert.rejects(s.get('../etc'), /bad secret name/);
  // No secret-tool: a clear message, and nothing saved anywhere else.
  const missing = createSecrets({ platform: 'linux', exec: async () => ({ code: -1, stdout: '', stderr: 'Error: spawn secret-tool ENOENT' }) });
  await assert.rejects(missing.set('fish-audio', 'k'), /secret-tool isn't installed .*libsecret-tools/);
  await assert.rejects(missing.get('fish-audio'), /secret-tool isn't installed/);
  // No keyring running: not "no key", an error saying why.
  const locked = createSecrets({ platform: 'linux', exec: async () => ({ code: 1, stdout: '', stderr: 'secret-tool: The name org.freedesktop.secrets was not provided by any .service files\n' }) });
  await assert.rejects(locked.get('fish-audio'), /keyring didn't answer \(secret-tool: The name org\.freedesktop\.secrets was not provided/);
  await assert.rejects(locked.set('fish-audio', 'k'), /keyring app such as GNOME Keyring or KWallet/);
}

// Keys from before the rename (OLD.id, and on Windows the old Data folder): read when the new store has none, saved
// again under the new one, never deleted; not read at all when the new one has it.
{
  assert.notEqual(OLD.id, APP_ID);
  // macOS: the helper reads the old service with --service (its own is compiled in).
  const calls = [], kc = new Map([[`${OLD.id}/fish-audio`, 'sk-old'], [`${OLD.id}/gemini`, 'g-old']]);
  const exec = async (cmd, args, input = '') => {
    calls.push(args);
    const [c, name] = args, service = args[2] === '--service' ? args[3] : APP_ID, k = `${service}/${name}`;
    if (c === 'secret-set') { assert.equal(args.length, 2, 'writes only under the new service'); kc.set(k, input); return { code: 0, stdout: '{"ok":true}' }; }
    if (c === 'secret-get') return { code: 0, stdout: JSON.stringify(kc.has(k) ? { ok: true, found: true, value: kc.get(k) } : { ok: true, found: false }) };
    if (c === 'secret-delete') { assert.equal(args.length, 2); kc.delete(k); return { code: 0, stdout: '{"ok":true}' }; }
  };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-done-'));
  const s = createSecrets({ platform: 'darwin', hands: '/x/jarvis-hands', dataDir, exec });
  assert.equal(await s.get('fish-audio'), 'sk-old', 'found under the old service');
  assert.deepEqual(calls, [['secret-get', 'fish-audio'], ['secret-get', 'fish-audio', '--service', OLD.id], ['secret-set', 'fish-audio']]);
  assert.equal(kc.get(`${APP_ID}/fish-audio`), 'sk-old', 'copied to the new one');
  assert.equal(kc.get(`${OLD.id}/fish-audio`), 'sk-old', 'and the old one kept');
  calls.length = 0;
  assert.equal(await s.get('fish-audio'), 'sk-old');
  assert.deepEqual(calls, [['secret-get', 'fish-audio']], 'once copied, the old one is not read again');
  // The new one has its own: the old isn't read, even when it differs.
  kc.set(`${APP_ID}/gemini`, 'g-new'); calls.length = 0;
  assert.equal(await s.get('gemini'), 'g-new');
  assert.deepEqual(calls, [['secret-get', 'gemini']]);
  // Neither: no key, nothing saved.
  calls.length = 0;
  assert.equal(await s.get('voicestudio'), null);
  assert.ok(!calls.some((a) => a[0] === 'secret-set'));
  // A key removed here doesn't come back from the old store, even after a restart; nor is a missing one asked for again.
  await s.delete('fish-audio'); calls.length = 0;
  assert.equal(await s.get('fish-audio'), null, 'removed stays removed');
  assert.equal(kc.get(`${OLD.id}/fish-audio`), 'sk-old', 'the old one is still kept');
  const again = createSecrets({ platform: 'darwin', hands: '/x/jarvis-hands', dataDir, exec });
  assert.equal(await again.get('fish-audio'), null); assert.equal(await again.get('voicestudio'), null);
  assert.deepEqual(calls, [['secret-get', 'fish-audio'], ['secret-get', 'fish-audio'], ['secret-get', 'voicestudio']], 'the old service not asked again');
  fs.rmSync(dataDir, { recursive: true, force: true });
  // A denied prompt (or any failure) on the old read: no key, not an error, and it's tried again next time.
  let oldReads = 0;
  const denied = createSecrets({ platform: 'darwin', hands: '/x', exec: async (cmd, args) => { if (args.length > 2) oldReads++; return { code: 1, stdout: args.length > 2 ? '{"ok":false,"error":"keychain read failed (-128)"}' : '{"ok":true,"found":false}' }; } });
  assert.equal(await denied.get('fish-audio'), null); assert.equal(await denied.get('fish-audio'), null);
  assert.equal(oldReads, 2);
  // A failed copy still gives the key.
  const noSave = createSecrets({ platform: 'darwin', hands: '/x', exec: async (cmd, args) => ({ code: 0, stdout: args[0] === 'secret-set' ? '{"ok":false}' : JSON.stringify(args.length > 2 ? { ok: true, found: true, value: 'k-old' } : { ok: true, found: false }) }) });
  assert.equal(await noSave.get('fish-audio'), 'k-old');
}
{
  // Linux: secret-tool with the old service attribute.
  const calls = [], ring = new Map([[`${OLD.id}/fish-audio`, 'sk-old']]);
  const exec = async (cmd, args, input = '') => {
    calls.push(args);
    const [c] = args, k = `${args[args.indexOf('service') + 1]}/${args.at(-1)}`;
    if (c === 'store') { ring.set(k, input); return { code: 0, stdout: '', stderr: '' }; }
    if (c === 'lookup') return ring.has(k) ? { code: 0, stdout: ring.get(k), stderr: '' } : { code: 1, stdout: '', stderr: '' };
    if (c === 'clear') { ring.delete(k); return { code: 0, stdout: '', stderr: '' }; }
  };
  const s = createSecrets({ platform: 'linux', exec });
  assert.equal(await s.get('fish-audio'), 'sk-old');
  assert.deepEqual(calls.map((a) => a.join(' ')), [
    `lookup service ${APP_ID} account fish-audio`, `lookup service ${OLD.id} account fish-audio`,
    `store --label ${APP_NAME}: fish-audio service ${APP_ID} account fish-audio`,
  ]);
  assert.equal(ring.get(`${APP_ID}/fish-audio`), 'sk-old'); assert.equal(ring.get(`${OLD.id}/fish-audio`), 'sk-old');
  calls.length = 0;
  assert.equal(await s.get('fish-audio'), 'sk-old');
  assert.equal(calls.length, 1, 'the new one has it now: the old one is not read');
  // An old keyring that can't be reached: no key; a new one that can't is still an error.
  const half = createSecrets({ platform: 'linux', exec: async (cmd, args) => (args.includes(OLD.id) ? { code: 1, stdout: '', stderr: 'locked' } : { code: 1, stdout: '', stderr: '' }) });
  assert.equal(await half.get('fish-audio'), null);
}
{
  // Windows: the sealed key in the old Data folder's secrets.json, sealed again into the new one; the old file kept.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-old-')), dir = path.join(root, 'new'), oldDir = path.join(root, 'old');
  const exec = async (cmd, args, input) => {
    const script = args.at(-1);
    if (script.includes('::Protect(')) return { code: 0, stdout: `SEALED:${Buffer.from(input).toString('base64')}\r\n` };
    if (script.includes('::Unprotect(')) return { code: 0, stdout: Buffer.from(input.replace('SEALED:', ''), 'base64').toString() };
  };
  fs.mkdirSync(oldDir);
  const oldText = JSON.stringify({ 'fish-audio': `SEALED:${Buffer.from('sk-old').toString('base64')}` });
  fs.writeFileSync(path.join(oldDir, 'secrets.json'), oldText);
  const s = createSecrets({ platform: 'win32', dataDir: dir, oldDataDir: oldDir, exec });
  assert.equal(await s.get('fish-audio'), 'sk-old');
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8'))['fish-audio'].startsWith('SEALED:'), 'saved, sealed, in the new folder');
  assert.equal(fs.readFileSync(path.join(oldDir, 'secrets.json'), 'utf8'), oldText, 'the old file untouched');
  fs.writeFileSync(path.join(oldDir, 'secrets.json'), JSON.stringify({ 'fish-audio': 'SEALED:b3RoZXI=' }));
  assert.equal(await s.get('fish-audio'), 'sk-old', 'the new one has it now: the old one is not read');
  assert.equal(await s.get('gemini'), null);
  fs.rmSync(root, { recursive: true, force: true });
}

// Anywhere else (no safe store): refuses to save rather than writing plain text.
{
  const prev = process.env.JARVIS_DATA_DIR; delete process.env.JARVIS_DATA_DIR;
  const s = createSecrets({ platform: 'freebsd', dataDir: '/tmp' });
  assert.equal(s.kind, 'none');
  await assert.rejects(s.set('fish-audio', 'k'), /no safe place/);
  if (prev) process.env.JARVIS_DATA_DIR = prev;
}

// runInput: stdin reaches the child; a missing command resolves with an error instead of throwing.
assert.equal((await runInput(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], 'hello')).stdout, 'hello');
assert.equal((await runInput('/no/such/binary', [])).code, -1);
// Regression: one failed keychain read at start (its prompt unanswered) left spoken replies off until a restart.
{
  const waits = [], later = [];
  let tries = 0, got = null;
  const load = async () => { tries++; if (tries < 3) throw new Error('keychain unavailable'); got = 'key'; };
  await retryLoad(load, { delays: [30, 60], schedule: (f, ms) => { waits.push(ms); later.push(f); } });
  assert.equal(tries, 1, 'the first try finishes before it resolves');
  await later.shift()();
  await later.shift()();
  assert.equal(got, 'key', 'a later try reads it');
  assert.deepEqual(waits, [30, 60], 'waits longer each time');
  assert.equal(later.length, 0, 'stops once it works');
}
console.log('secrets tests: passed');
