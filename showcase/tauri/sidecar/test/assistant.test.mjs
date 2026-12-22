// The Assistant page (v2.0 dashboard): the 30 Gemini voices from gemini.mjs (no network), voice → liveVoice, language →
// speechLang, a personality (trimmed, capped at 2000) that's in the next request's system prompt, the greeting on open
// switched off and on, and Listen with no Gemini key: a plain error, never another voice. The real sidekick.mjs driven
// over stdin with a fake local model that keeps each request's system prompt. No network beyond 127.0.0.1.
// Run: npm test (or JARVIS_LANG=en node test/assistant.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEMINI_VOICES } from '../gemini.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { MAX_PERSONALITY, assistantLang, cleanPersonality, speechLangFor, talkStyle } from '../voicemode.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

// ---------- the helpers ----------
assert.equal(MAX_PERSONALITY, 2000);
assert.equal(cleanPersonality(`  ${'a'.repeat(2500)}  `).length, 2000);
assert.equal(cleanPersonality(42), '');
assert.equal(talkStyle({ personality: '' }, 'LOOK'), 'LOOK', 'empty: the look\'s own way');
assert.match(talkStyle({ personality: ' short and dry ' }, 'LOOK', 'Ana'), /^Ana described how you should talk.*"short and dry"$/);
assert.equal(assistantLang('en-US'), 'en');
assert.equal(assistantLang('pt-BR'), 'pt-BR');
assert.equal(speechLangFor('en'), 'en-US');
assert.equal(speechLangFor('pt-BR'), 'pt-BR');
assert.equal(GEMINI_VOICES.length, 30, 'the 30 prebuilt Gemini voices');
const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sidekick.mjs'), 'utf8');
assert.match(src, /Personality: \$\{talkStyle\(config, LOOK_STYLE/, 'the full prompt (and Live, built on it) takes the personality');
assert.match(src, /style: talkStyle\(config, LOOK_STYLE\[config\.look\]/, 'the lite prompt too');

// ---------- a fake local model that keeps the system prompts ----------
const systems = [];
const model = http.createServer((req, res) => {
  if (req.method === 'GET' && /\/models$/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model', object: 'model', max_model_len: 32768 }] })); }
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw); } catch {}
    const sys = (body.messages ?? []).filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    systems.push(sys);
    const id = 'chatcmpl-1', msg = { role: 'assistant', content: 'Okay.' };
    if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id, object: 'chat.completion', created: 1, model: body.model, choices: [{ index: 0, message: msg, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })); }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta: msg, finish_reason: null }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${model.address().port}/v1`;

const isAssistant = (also = () => true) => (m) => m.type === 'panel' && m.msg?.type === 'assistant' && also(m.msg);
const isGreet = (m) => m.type === 'ui' && m.msg?.kind === 'greet';
const isReply = (m) => m.type === 'panel' && m.msg?.kind === 'chat_add' && m.msg.item?.role === 'assistant';
const settingsOf = (s) => JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8'));
// settings.json is written a moment later: → it once f says it's there.
const savedWhen = async (s, f, what) => { for (let i = 0; i < 100; i++) { try { const j = settingsOf(s); if (f(j)) return j; } catch {} await settle(50); } assert.fail(`settings.json never had ${what}`); };
const start = async (s) => {
  s.send({ type: 'ui_ready' });
  await s.next((m) => m.type === 'mic_pause' && m.on === false, 'mic_pause off at startup');
  await settle(300);
};

const liveMac = `--import=${new URL('./livemac.mjs', import.meta.url)}`; // the voice is a Live call's, a Mac's: this sidecar takes itself for one
try {
  // Greeting off: no wave on open.
  {
    const s = await sidecar({ settings: { greeting: false }, prefix: 'jarvis-assist-' });
    await start(s);
    assert.equal(s.out.some(isGreet), false, 'greeting off: no greet');
    killAll();
  }

  const s = await sidecar({ prefix: 'jarvis-assist-', env: { NODE_OPTIONS: liveMac } });
  await start(s);
  assert.ok(s.out.some(isGreet), 'greeting on by default');
  s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl, images: true });
  await s.next((m) => m.type === 'menu' && /fake-model/i.test(m.items?.[0]?.label ?? ''), 'the fake model picked', 0, 30000);

  let from = s.out.length;
  s.send({ type: 'dashboard', action: 'open' });
  let m = (await s.next(isAssistant(), 'assistant with the dashboard\'s first state', from)).msg;
  assert.equal(m.voices.length, 30);
  assert.deepEqual(m.voices[0], { id: 'Zephyr', label: 'Zephyr', note: 'Bright' });
  assert.ok(m.voices.every((v) => v.id && v.label && v.note));
  assert.ok(m.voices.some((v) => v.id === m.voice), 'the voice in use is on the list');
  assert.equal(m.lang, 'en', 'the app in English: English');
  assert.equal(m.personality, '');
  assert.equal(m.greeting, true);
  assert.equal(m.maxPersonality, 2000);

  from = s.out.length;
  s.send({ type: 'assistant_get' });
  assert.equal((await s.next(isAssistant(), 'assistant_get', from)).msg.voice, m.voice);

  // Save: voice, language, a long personality (capped), greeting off.
  from = s.out.length;
  const long = `  Talk like a calm sea captain, PERSONA-MARK. ${'x'.repeat(2500)}`;
  s.send({ type: 'assistant_save', voice: 'Puck', lang: 'pt-BR', personality: long, greeting: false });
  m = (await s.next(isAssistant(), 'saved', from)).msg;
  assert.equal(m.voice, 'Puck');
  assert.equal(m.lang, 'pt-BR');
  assert.equal(m.personality.length, 2000);
  assert.ok(m.personality.startsWith('Talk like a calm sea captain'));
  assert.equal(m.greeting, false);
  const saved = await savedWhen(s, (j) => j.liveVoice === 'Puck', 'the new voice');
  assert.equal(saved.liveVoice, 'Puck');
  assert.equal(saved.speechLang, 'pt-BR');
  assert.equal(saved.personality.length, 2000);
  assert.equal(saved.greeting, false);

  // The next request carries it, no restart.
  from = s.out.length;
  let n = systems.length;
  s.send({ type: 'chat_send', text: 'hello there' });
  await s.next(isReply, 'a reply', from, 30000);
  assert.ok(systems.slice(n).some((x) => x.includes('PERSONA-MARK') && x.includes('described how you should talk')), 'the personality in the system prompt');

  // Emptied: the look's own way again; an unknown voice or language changes nothing.
  from = s.out.length;
  s.send({ type: 'assistant_save', voice: 'NoSuchVoice', lang: 'fr', personality: '   ', greeting: true });
  m = (await s.next(isAssistant(), 'saved again', from)).msg;
  assert.equal(m.voice, 'Puck');
  assert.equal(m.lang, 'pt-BR');
  assert.equal(m.personality, '');
  assert.equal(m.greeting, true);
  from = s.out.length; n = systems.length;
  s.send({ type: 'chat_send', text: 'and again' });
  await s.next(isReply, 'another reply', from, 30000);
  assert.ok(systems.length > n && systems.slice(n).every((x) => !x.includes('PERSONA-MARK')), 'gone from the prompt');
  from = s.out.length;
  s.send({ type: 'assistant_save', lang: 'en' });
  assert.equal((await s.next(isAssistant(), 'English', from)).msg.lang, 'en');
  await savedWhen(s, (j) => j.speechLang === 'en-US', 'English');

  // Listen with no Gemini key: a short error, and no audio from anything else.
  from = s.out.length;
  s.send({ type: 'assistant_preview', voice: 'Kore' });
  m = (await s.next(isAssistant((x) => x.error), 'preview with no key', from)).msg;
  assert.match(m.error, /add a Gemini key/);
  assert.equal(m.previewing, undefined);
  await settle(300);
  assert.equal(s.out.slice(from).some((x) => x.type === 'ui' && x.msg?.kind === 'speech' && x.msg.pcm), false, 'nothing spoken');
  from = s.out.length;
  s.send({ type: 'assistant_preview', voice: 'Nobody' });
  assert.match((await s.next(isAssistant((x) => x.error), 'an unknown voice', from)).msg.error, /isn't on the list/);
  console.log('assistant ok');
} finally {
  killAll();
  model.closeAllConnections?.(); model.close();
}
process.exit(0);
