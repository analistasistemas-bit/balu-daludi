// A Fish Audio key pasted in the panel or the setup guide: one that may not speak is turned down with what to do, one
// that won't show the balance is taken and says so, and neither the service's words and numbers nor the key are shown.
// The real sidecar with a fake Fish account on localhost (fishfake.mjs). No network. Run: node test/fish-login.test.mjs [words]
import assert from 'node:assert/strict';
import http from 'node:http';
import { mustLog } from './applog.mjs';
import { check, finish, liveApp } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const KEY = 'made-up-fish-key-0123456789';
const NO_SPEAK = 'The key is valid but is not allowed to speak. Create another at fish.audio and paste it here.';
const HIDDEN = 'The key was accepted but does not let me see your balance. The voice is on. Check your credit at fish.audio.';
const FORBIDDEN = { status: 403, message: 'API key lacks the required scope', code: 'api_key_scope_forbidden' };
let scopes = [];
const server = http.createServer((req, res) => {
  const [code, body] = req.url === '/wallet/self/api-credit' ? [403, FORBIDDEN] : req.url === '/apikey/self' ? [200, { effective_scopes: scopes }] : [404, {}];
  res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); server.unref();
const app = () => liveApp({ ai: false, settings: { voiceMode: 'classic', geminiKeySaved: false, tts: 'fish', replies: 'text' },
  env: { BALU_FISH_FAKE: `http://127.0.0.1:${server.address().port}`, NODE_OPTIONS: `--import=${new URL('./fishfake.mjs', import.meta.url)}` } });
const says = (text) => (m) => m.type === 'ui' && m.msg?.kind === 'say' && m.msg.text === text;
// checked: the times the key was tried, each with a line in the log.
const clean = async (a, checked = 1) => { await mustLog(a.s.data, 'fish_account', checked); assert.doesNotMatch(JSON.stringify(a.s.out) + a.logs(), new RegExp(KEY), 'the key is nowhere'); assert.doesNotMatch(JSON.stringify(a.s.out), /scope|forbidden|\b403\b/i, 'nor the service\'s own words'); };

await check('the panel: a key that may not speak is turned down, and nothing changes', async () => {
  scopes = ['account:read']; const a = await app(); a.s.send({ type: 'panel_open' }); const from = a.mark();
  a.s.send({ type: 'panel_fishkey', key: KEY }); await a.next(says(NO_SPEAK), 'why', from);
  await a.next((m) => m.type === 'panel' && m.msg?.kind === 'note' && m.msg.text === NO_SPEAK, 'in the panel too', from);
  await settle(300); assert.ok(!a.settings().fishKeySaved); assert.equal(a.settings().replies, 'text'); await clean(a);
});
await check('the panel: a key that hides the balance is saved, the voice is on, and it says to look at the credit', async () => {
  scopes = ['tts:write']; const a = await app(); a.s.send({ type: 'panel_open' }); const from = a.mark();
  a.s.send({ type: 'panel_fishkey', key: KEY }); await a.next(says(HIDDEN), 'what it says', from);
  await a.next((m) => m.type === 'panel' && m.msg?.kind === 'note' && m.msg.text === HIDDEN, 'in the panel too', from);
  await settle(500); assert.equal(a.settings().fishKeySaved, true); assert.equal(a.settings().replies, 'voice'); await clean(a);
});
await check('the setup guide: the same two', async () => {
  scopes = ['account:read']; const a = await app(); a.s.send({ type: 'ob_hello', from: 'onboarding' }); await settle(300);
  let from = a.mark(); a.s.send({ type: 'ob_fishkey', key: KEY });
  const bad = await a.next((m) => m.type === 'onboard' && m.msg?.kind === 'fish', 'the answer', from); assert.deepEqual([bad.msg.ok, bad.msg.error], [false, NO_SPEAK]);
  scopes = ['tts:write']; from = a.mark(); a.s.send({ type: 'ob_fishkey', key: KEY });
  assert.equal((await a.next((m) => m.type === 'onboard' && m.msg?.kind === 'fish', 'the answer', from)).msg.ok, true);
  await a.next((m) => m.type === 'onboard' && m.msg?.kind === 'say' && m.msg.text === HIDDEN, 'said in the guide', from); await clean(a, 2);
});
await finish('fish-login');
