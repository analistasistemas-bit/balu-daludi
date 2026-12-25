// A drawing's own button that opens an address (the real sidekick.mjs, a scripted model, a stand-in for the hands helper): one
// that pays, confirms or signs by being opened waits for a yes, like the same address opened any other way; the rest open at a
// click. No network, no real screen. Run: node test/press-lock-button.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { between, lockScene, plain, request } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-button-')));
let home = null;
process.on('exit', () => { killAll(); if (home) fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(TMP, { recursive: true, force: true }); });
const hands = lockScene(TMP), model = await scriptedModel(), proxy = await between(model);
const s = await sidecar({ settings: { appLang: 'en', allowActions: true, skipAllow: true }, prefix: 'balu-button-home-', env: hands.env });
home = s.home;
await ready(s, proxy.baseUrl);
const PAY = 'https://loja.example.com/pagar', IN = `https://www.google.com/url?q=${encodeURIComponent(PAY)}`;
hands.set([plain({ app: 'Agenda' })]); // (one window for all: a drawing goes by itself when another one comes to the front)
for (const [url, answer, cards] of [[PAY, null, 1], [IN, null, 1], [PAY, 'yes', 1], ['https://noticias.example.com/', null, 0]]) {
  const from = s.out.length;
  await request({ s, model, hands }, [['draw', { target: 'front', beats: [{ say: 'Olha.', marks: [{ kind: 'button', label: 'Abrir', action: { do: 'open', value: url } }] }] }]]);
  const part = JSON.stringify(s.out.slice(from).filter((m) => m.msg?.e?.type === 'draw')).match(/"part":"([^"]+)"/)?.[1];
  assert.ok(part, 'the button was drawn');
  const at = s.out.length, was = hands.opened().length;
  s.send({ type: 'ink_action', part });
  if (cards) {
    const card = await s.next(isAsk, 'the card', at, 10000);
    assert.equal(card.msg.review?.target, url); assert.equal(hands.opened().length, was, 'not opened before the answer');
    await settle(700); s.send({ type: 'answer', id: card.msg.id, text: answer, via: 'click', from: 'overlay', nonce: card.msg.review.nonce });
  }
  await settle(900);
  assert.deepEqual(hands.opened().slice(was), !cards || answer === 'yes' ? [url] : [], `${url}, ${answer}`);
  assert.equal(s.out.slice(at).filter(isAsk).length > 0, cards > 0);
  console.log(`${url}: ${cards ? `asks, ${answer ? 'opens with a yes' : 'stays shut with a no'}` : 'opens'} ok`);
}
s.child.kill(); proxy.close(); model.close();
console.log('press-lock-button tests: passed');
process.exit(0);
