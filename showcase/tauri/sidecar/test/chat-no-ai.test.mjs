// Typed in the big window's Conversation with no AI to answer: the words stay in the field, by Enter and by Send, and the
// notice with its button is in the window, whether no AI was ever connected or it went away in the middle of the
// conversation. And when the window hadn't heard yet that it went: the sidecar refuses the message and the words come
// back, over nothing typed since. Each is in the conversation once, only when it was answered.
// The real sidecar and big window, a stand-in AI. No network. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

process.on('exit', killAll);
const browser = await chrome();
if (!browser) process.exit(0);
const model = await scriptedModel();
const until = async (f, what, ms = 20000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };
const T = {
  en: { none: ['Connect an AI so I can answer.', 'Connect'], a: 'Sum up this week for me.', b: 'And what is left for Friday?', c: 'Remind me of it tomorrow.' },
  pt: { none: ['Falta conectar uma IA para eu responder.', 'Conectar'], a: 'Resume a minha semana.', b: 'E o que ficou para sexta?', c: 'Me lembra disso amanhã.' },
};
const isStrip = (m) => m.type === 'ui' && m.msg?.kind === 'strip' && !m.msg.gone;

for (const lang of ['en', 'pt']) {
  const t = T[lang], code = lang === 'pt' ? 'pt-BR' : 'en';
  const s = await sidecar({ prefix: 'balu-chat-no-ai-', settings: { appLang: code } });
  s.send({ type: 'ui_ready' });
  const w = await bigWindow(browser, s, { lang: code }), page = w.page;
  await page.click('#nav-chat');
  const field = () => page.inputValue('#chat-input');
  const said = () => page.evaluate(() => [...document.querySelectorAll('#chat-list > li.from-user .bubble')].map((b) => b.textContent));
  const bars = () => page.evaluate(() => ['chat-none', 'chat-notice'].map((id) => document.getElementById(id)).filter((b) => b?.getClientRects().length).map((b) => [b.id, b.querySelector('.notice-text').textContent, b.querySelector('button').textContent]));
  const shot = (name) => process.env.BALU_SHOTS && page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}-${lang}.png`) });
  /** Sends it, and waits for the sidecar to have said there is no AI (beside the mascot too). */
  const refused = async (how) => { const from = s.out.length; await (how === 'Enter' ? page.press('#chat-input', 'Enter') : page.click('#chat-send')); await s.next(isStrip, 'the line beside the mascot', from, 30000); await settle(250); };

  const connect = () => { const from = s.out.length; s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl: model.baseUrl, images: true }); return s.next((m) => m.type === 'panel' && m.msg?.kind === 'state' && m.msg.state.model?.id?.includes('fake-model'), 'the stand-in AI', from, 30000); };

  // Never connected.
  await until(async () => (await bars()).length, 'the notice');
  for (const how of ['Enter', 'Send']) {
    await page.fill('#chat-input', t.a);
    await refused(how);
    assert.equal(await field(), t.a, `never connected, ${how}: it stays in the field`);
    assert.deepEqual(await bars(), [['chat-none', ...t.none]], `never connected, ${how}: the notice`);
    assert.deepEqual(await said(), []);
  }
  await shot('nunca-conectou');
  // Connected now: what was waiting goes with one Enter, once.
  await connect();
  await until(async () => !(await bars()).length, 'no notice');
  assert.equal(await field(), t.a, 'still there once connected');
  const answered = async () => { const from = s.out.length; await page.press('#chat-input', 'Enter'); await s.next((m) => m.type === 'panel' && m.msg?.kind === 'chat_add' && m.msg.item.role === 'assistant', 'the reply', from, 30000); };
  await answered();
  assert.equal(await field(), ''); await until(async () => (await said()).length === 1, 'in the conversation');

  // The account goes in the middle of the conversation.
  const state = (m) => m.type === 'panel' && m.msg?.kind === 'state';
  const off = () => {
    const from = s.out.length, box = s.out.findLast(state).msg.state.localServers.find((x) => x.label === 'Fake box');
    s.send({ type: 'menu', id: `local:remove:${box.id}`, via: 'click', from: 'panel' });
    return s.next((m) => state(m) && !m.msg.state.providers.some((p) => p.on), 'the account gone', from);
  };
  await off();
  await until(async () => (await bars()).length, 'the notice, in the conversation');
  for (const how of ['Enter', 'Send']) {
    await page.fill('#chat-input', t.b);
    await refused(how);
    assert.equal(await field(), t.b, `account gone, ${how}: it stays in the field`);
    assert.deepEqual(await bars(), [['chat-notice', ...t.none]], `account gone, ${how}: the notice over the field`);
    assert.deepEqual(await said(), [t.a], 'and nothing of it in the conversation');
  }
  await shot('conta-saiu');

  // The window hasn't heard yet: it clears the field, the sidecar refuses, and the words come back before the new ones.
  await connect();
  await until(async () => !(await bars()).length, 'connected again');
  w.hold();
  await off();
  const from = s.out.length;
  await page.click('#chat-send');
  assert.equal(await field(), '', 'sent, as far as the window knows');
  await page.locator('#chat-input').pressSequentially(t.c);
  await s.next(isStrip, 'the line beside the mascot', from, 30000);
  await settle(300); w.release();
  await until(async () => (await bars()).length, 'the notice again');
  const both = `${t.b}\n${t.c}`; // the refusal comes in a message of its own, after the one that brings the notice
  assert.equal(await until(async () => { const v = await field(); return v !== t.c && v; }, 'the words back'), both, 'both are there');
  assert.deepEqual(await said(), [t.a]);
  assert.deepEqual(w.errors, []);
  await w.close(); s.child.kill();
}
await browser.close(); model.close?.();
console.log('chat-no-ai: ok');
process.exit(0);
