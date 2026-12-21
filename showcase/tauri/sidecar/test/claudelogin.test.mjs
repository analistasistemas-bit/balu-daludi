// Claude's sign-in after the rename (claudelogin.mjs): which Keychain item Claude Code uses (the old folder's when only
// it is there), never reading a secret; and "Not logged in · Please run /login" becomes "Sign in to your Claude
// account." on every route, never Claude Code's raw English. Run: node test/claudelogin.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLAUDE_LOGIN_HINT, CLAUDE_SIGNED_OUT, claudeLogin, keychainService, pickClaudeKeychain } from '../claudelogin.mjs';
import { explain } from '../errors.mjs';
import { claudeTalk } from '../liveclaude.mjs';
import { LOGIN_FOLDER } from '../identity.mjs';
import { I18N } from '../i18n.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOME = '/Users/ana';
const NEW = path.join(HOME, LOGIN_FOLDER, 'claude-code', 'config'), OLD = path.join(HOME, '.jarvis-daludi', 'claude-code', 'config');
const hash8 = (s) => createHash('sha256').update(s.normalize('NFC')).digest('hex').slice(0, 8);

// ---- the service name, as Claude Code's h5() makes it (production: no OAUTH_FILE_SUFFIX)
assert.equal(keychainService(OLD, {}), `Claude Code-credentials-${hash8(OLD)}`);
assert.notEqual(keychainService(OLD, {}), keychainService(NEW, {}), 'a new folder is a new name');
assert.equal(keychainService('/Users/Jose\u0301', {}), keychainService('/Users/Jos\u00e9', {}), 'NFC, like the CLI');
assert.equal(keychainService(OLD, { CLAUDE_CODE_CUSTOM_OAUTH_URL: 'https://x' }), `Claude Code-custom-oauth-credentials-${hash8(OLD)}`);
// Pinned to the SDK's own code, so a change there shows up here.
const sdk = fs.readFileSync(path.join(here, '..', 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.mjs'), 'utf8');
assert.match(sdk, /var g5="-credentials";function h5\(e=""\)\{let t=process\.env\.CLAUDE_SECURESTORAGE_CONFIG_DIR,/);
assert.match(sdk, /\.normalize\("NFC"\)[^;]*digest\("hex"\)\.substring\(0,8\)/);
assert.match(sdk, /OAUTH_FILE_SUFFIX:"",PLUGINS_SCOPE_REGISTERED/, 'production has no suffix');
assert.match(sdk, /function CL\(\)\{return"prod"\}/);

// ---- the decision, with a fake `security`
function decide({ items = [], platform = 'darwin', env = {} } = {}) {
  const asked = [];
  const has = (service) => { asked.push(service); return items.includes(service); };
  const r = pickClaudeKeychain({ platform, env, home: HOME, has, newDir: NEW });
  return { r, env, asked };
}
const OLD_ITEM = keychainService(OLD, {}), NEW_ITEM = keychainService(NEW, {});
{ // only the old one: Claude Code is pointed at it
  const { r, env } = decide({ items: [OLD_ITEM] });
  assert.deepEqual(r, { used: 'old' });
  assert.equal(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, OLD);
  assert.equal(keychainService(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, env), OLD_ITEM);
}
{ // the new one is there: nothing changes (even with the old one too)
  for (const items of [[NEW_ITEM], [NEW_ITEM, OLD_ITEM]]) {
    const { r, env, asked } = decide({ items });
    assert.deepEqual(r, { used: 'new' });
    assert.equal(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, undefined);
    assert.deepEqual(asked, [NEW_ITEM]);
  }
}
{ // none: nothing set, Claude asks for a sign-in
  const { r, env } = decide({ items: [] });
  assert.deepEqual(r, { used: 'none' });
  assert.equal(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, undefined);
}
for (const platform of ['linux', 'win32']) { // not a Mac: never asked
  const { r, env, asked } = decide({ items: [OLD_ITEM], platform });
  assert.equal(r, null); assert.equal(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, undefined); assert.deepEqual(asked, []);
}
{ // set already (by hand): left as it is
  const { r, env, asked } = decide({ items: [OLD_ITEM], env: { CLAUDE_SECURESTORAGE_CONFIG_DIR: '/x' } });
  assert.equal(r, null); assert.equal(env.CLAUDE_SECURESTORAGE_CONFIG_DIR, '/x'); assert.deepEqual(asked, []);
}
// The default folder is gg-core's, the one claudeCodeEnv() gives Claude Code; and its env copies process.env.
const { getAppPaths } = await import('@kenkaiiii/gg-core/paths');
const { claudeCodeEnv } = await import('@kenkaiiii/gg-core');
assert.equal(claudeCodeEnv({}, { CLAUDE_SECURESTORAGE_CONFIG_DIR: OLD }).CLAUDE_SECURESTORAGE_CONFIG_DIR, OLD);
assert.equal(claudeCodeEnv().CLAUDE_CONFIG_DIR, getAppPaths().claudeCodeConfigDir);
// The real check never reads a secret: no -w, no -g, and the decision is the only thing logged.
const src = fs.readFileSync(path.join(here, '..', 'claudelogin.mjs'), 'utf8');
assert.match(src, /\['find-generic-password', '-s', service\]/);
assert.doesNotMatch(src.replace(/^\/\/.*$/gm, ''), /'-w'|'-g'|dump-keychain|delete-generic-password/);
const side = fs.readFileSync(path.join(here, '..', 'sidekick.mjs'), 'utf8');
assert.match(side, /const claudeKeychain = pickClaudeKeychain\(\);/);
assert.ok(side.indexOf('pickClaudeKeychain();') < side.indexOf('claudeCodeEnv()'), 'decided before any Claude Code env is made');
assert.match(side, /logLine\('claude_keychain', claudeKeychain\)/);

// ---- the error: Claude's sign-in, never the raw English
const RAW = 'Not logged in · Please run /login';
assert.ok(CLAUDE_SIGNED_OUT.test(RAW) && CLAUDE_LOGIN_HINT.test(RAW));
assert.ok(!CLAUDE_LOGIN_HINT.test('Not logged in'), "Codex's own words aren't Claude's");
I18N.set('en');
let p = explain('reply', new Error(RAW), { who: 'Claude' });
assert.deepEqual([p.code, p.text, p.where, p.known], ['E22', 'Sign in to your Claude account.', 'model', true]);
assert.ok(!p.text.includes('/login'));
assert.equal(explain('reply', new Error('Not logged in'), { who: 'OpenAI' }).text, 'My OpenAI login stopped working. Sign in again.', 'other providers keep theirs');
I18N.set('pt-BR');
p = explain('reply', new Error(RAW), { who: 'Claude' });
assert.equal(p.text, 'Entre na sua conta do Claude.');
I18N.set('en');

// claudeTalk (Live Claude, teach, flows, files): the same as no sign-in, so each route says its own signed-out line.
{
  let signedOut = 0, stale = 0;
  const off = claudeLogin.onStale(() => stale++);
  assert.equal(claudeLogin.stale, false);
  const query = () => (async function* () {
    yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'x', model: '<synthetic>', content: [{ type: 'text', text: RAW }] } };
    yield { type: 'result', subtype: 'success', is_error: true, result: RAW };
  })();
  query.interrupt = async () => {}; query.close = () => {};
  const talk = claudeTalk({ route: async () => ({ executable: '/bin/false', env: {} }), model: 'claude-haiku-5-5', cwd: '/tmp', system: 's', onSignedOut: () => signedOut++, log: () => {}, timeoutMs: 5000, query: () => Object.assign(query(), { interrupt: async () => {}, close: () => {} }), startup: async () => null });
  for (let i = 0; i < 2; i++) await assert.rejects(talk.ask('oi'), (e) => /^Claude isn't signed in/.test(e.message) && !e.message.includes('/login'));
  assert.equal(signedOut, 1, 'the sign-in is offered once');
  assert.equal(claudeLogin.stale, true); assert.equal(stale, 1, 'listeners hear it once');
  claudeLogin.clear(); off();
  assert.equal(claudeLogin.stale, false);
  assert.equal(claudeLogin.check(new Error('overloaded')), false);
  assert.equal(claudeLogin.stale, false);
}
// pt-BR has the line.
const pt = fs.readFileSync(path.join(here, '..', '..', '..', 'i18n', 'pt-BR.js'), 'utf8');
assert.match(pt, /"Sign in to your Claude account\.": "Entre na sua conta do Claude\.",/);

console.log('claudelogin: ok');
