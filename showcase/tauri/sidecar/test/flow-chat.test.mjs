// A flow's result in Conversation, end to end: the real sidecar and the real big window in a real Chrome, with a stand-in
// for Claude (no network, no account). The person makes a flow, approves it, clicks Run now, and finds the result by
// clicking Conversation, whatever they had there: nothing, messages, another conversation from the History, a new one;
// going there while it runs or after; the window left open, or closed (while it runs, or after) and opened again.
// Every way is tried before failing, so one run tells which ones fail. Run: node test/flow-chat.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-flow-chat-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const browser = await chrome();
if (!browser) process.exit(0);
const until = async (f, what, ms = 30000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; throw new Error(`timed out: ${what}`); };

// Claude, made up, in place of the SDK's: the plan (2 steps), a line for each step, and for the result what `answer` says.
// Step 2 waits while `hold` is there. What it was asked is written in `asked`.
const answer = path.join(tmp, 'answer'), hold = path.join(tmp, 'hold'), asked = path.join(tmp, 'asked'), sdk = path.join(tmp, 'sdk.mjs'), hook = path.join(tmp, 'hook.mjs');
fs.writeFileSync(sdk, `import fs from 'node:fs';
let n = 0;
async function* run({ prompt, options }) {
  for await (const m of prompt) {
    const said = m.message.content, words = typeof said === 'string' ? said : said.map((p) => p.text ?? '').join('');
    fs.appendFileSync(${JSON.stringify(asked)}, JSON.stringify(words) + '\\n');
    let text = 'Done with this step.';
    if (/^You plan a "flow"/.test(options.systemPrompt.prompt)) text = JSON.stringify({ title: 'Morning notes', steps: [{ text: 'Read my notes', change: false, app: null, tool: null }, { text: 'Sum them up', change: false, app: null, tool: null }], schedule: null });
    else if (/All 2 steps are done/.test(words)) text = fs.readFileSync(${JSON.stringify(answer)}, 'utf8');
    else if (/Step 2 of 2/.test(words)) while (fs.existsSync(${JSON.stringify(hold)})) await new Promise((r) => setTimeout(r, 20));
    const session_id = options.resume ?? 'made-up-' + ++n, id = 'msg_' + ++n, model = options.model, ev = (event) => ({ type: 'stream_event', event, session_id });
    yield { type: 'system', subtype: 'init', session_id };
    yield ev({ type: 'message_start', message: { id, model, usage: { input_tokens: 5, output_tokens: 0 } } });
    yield ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
    yield { type: 'assistant', message: { id, model, content: [{ type: 'text', text }] }, session_id };
    yield ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } });
    yield ev({ type: 'message_stop' });
    yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id };
    return;
  }
}
export const query = (o) => Object.assign(run(o), { interrupt: async () => {}, close() {} });
export const startup = async ({ options }) => ({ query: (prompt) => query({ prompt, options }), close() {} });
`);
fs.writeFileSync(hook, `import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { AuthStorage, claudeCodeBinaryPath } from ${JSON.stringify(import.meta.resolve('@kenkaiiii/gg-core'))};
delete process.env.NODE_OPTIONS;
fs.mkdirSync(path.dirname(claudeCodeBinaryPath()), { recursive: true }); fs.writeFileSync(claudeCodeBinaryPath(), ''); // in the test's own home; never started
AuthStorage.prototype.hasClaudeCodeLogin = async () => true;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { // nothing leaves this computer
  const o = [a[0]].flat()[0];
  if (!o || typeof o !== 'object' || o.path || /^(localhost|127\\.|::1)/.test(o.host ?? 'localhost')) return connect.apply(this, a);
  process.nextTick(() => this.destroy(Object.assign(new Error('no network in this test'), { code: 'ENOTFOUND' })));
  return this;
};
registerHooks({ resolve: (what, ctx, next) => (what === '@anthropic-ai/claude-agent-sdk' && ctx.parentURL?.endsWith('/sidecar/claudecode.mjs') ? { url: ${JSON.stringify(new URL(`file://${sdk}`).href)}, shortCircuit: true } : next(what, ctx)) });
`);

const T = {
  en: { nav: 'Conversation', write: 'Read my notes and sum them up', result: (i) => `Result ${i}: two things for today.`, line: (i) => `Line ${i} of the summary` },
  'pt-BR': { nav: 'Conversa', write: 'Leia minhas notas e resuma', result: (i) => `Resultado ${i}: duas coisas para hoje.`, line: (i) => `Linha ${i} do resumo` },
};
const isPanel = (kind) => (m) => m.type === 'panel' && m.msg?.kind === kind;
const model = await scriptedModel(), failed = [], tried = [];

try {
  for (const [lang, t] of Object.entries(T)) {
    const s = await sidecar({ prefix: 'balu-flow-home-', settings: { appLang: lang, filesAsked: true, allowActions: false }, env: { NODE_OPTIONS: `--import=${hook}` } });
    await ready(s, model.baseUrl);
    let w = null, n = 0;
    const open = async () => { w = await bigWindow(browser, s, { lang }); };
    // The window's close button (dashboard.rs closed(): the sidecar hears it), or its Collapse.
    const shut = async (how = 'close') => {
      assert.deepEqual(w.errors, [], 'no error on the page');
      if (how === 'collapse') { await w.page.click('#collapse'); await until(() => w.collapsed && w.page.isClosed(), 'the window collapsed'); } else { await w.close(); s.send({ type: 'panel_closed', why: 'dashboard' }); }
    };
    const nav = (id) => w.page.click(`#nav-${id}`);
    const said = (role, text, from) => s.next((m) => isPanel('chat_add')(m) && m.msg.item.role === role && m.msg.item.text.includes(text), `"${text}" in the conversation`, from);
    const talk = async (text) => { // typed in Conversation, and answered
      const from = s.out.length;
      await nav('chat'); await w.page.fill('#chat-input', text); await w.page.click('#chat-send');
      await said('user', text, from); await said('assistant', 'Okay.', from);
    };
    const fresh = async () => { const from = s.out.length; s.send({ type: 'menu', id: 'new', via: 'click', from: 'panel' }); await s.next(isPanel('chat'), 'the new conversation', from); };
    /** Run now, with real clicks; `during` happens while step 2 waits. → the result's text, once the run is over. */
    const run = async (during, text = t.result(++n)) => {
      fs.writeFileSync(answer, text); if (during) fs.writeFileSync(hold, '');
      fs.rmSync(asked, { force: true });
      const from = s.out.length;
      await nav('flows'); await w.page.click('.flow-run'); await settle(500); await w.page.click('.flow-run-yes');
      if (during) { await until(() => fs.existsSync(asked) && /Step 2 of 2/.test(fs.readFileSync(asked, 'utf8')), 'step 2'); await during(); fs.rmSync(hold); }
      const end = await until(() => s.out.slice(from).findLast((m) => m.type === 'panel' && (m.msg.type === 'flows' || m.msg.kind === 'flows') && !m.msg.busy && m.msg.flows[0].lastRun && s.out.slice(from).some((x) => x.msg?.busy)), 'the end of the run');
      assert.equal(end.msg.flows[0].lastRun.result, 'ok', 'the run went well');
      return text;
    };
    // What the person sees there: that text in a bubble, inside the conversation's own box and not covered.
    const sees = (text) => until(() => w.page.evaluate((x) => {
      const box = document.getElementById('chat-scroll')?.getBoundingClientRect();
      const b = box && [...document.querySelectorAll('#chat-list .bubble')].findLast((e) => e.innerText.includes(x));
      if (!b) return false;
      const r = b.getBoundingClientRect(), top = Math.max(r.top, box.top), end = Math.min(r.bottom, box.bottom);
      if (end - top < 10) return false;
      const hit = document.elementFromPoint((r.left + r.right) / 2, (top + end) / 2);
      return b === hit || b.contains(hit);
    }, text), `"${text.slice(0, 40)}" on show in ${t.nav}`, 6000).catch(async (e) => { throw new Error(`${e.message}; on show: ${JSON.stringify((await w.page.locator('#page-chat').innerText().catch(() => 'not on Conversation')).slice(0, 300))}`); });
    const way = async (name, go) => {
      tried.push(`${lang}: ${name}`);
      try { await go(); assert.deepEqual(w.errors, [], 'no error on the page'); console.log(`ok   ${lang}: ${name}`); }
      catch (e) { failed.push(`${lang}: ${name}`); console.log(`FAIL ${lang}: ${name}\n     ${e.message.split('\n')[0]}`); }
      fs.rmSync(hold, { force: true });
      if (w.page.isClosed()) await open();
    };

    await open();
    assert.equal((await w.page.locator('#nav-chat').innerText()).trim(), t.nav);
    await nav('flows'); await w.page.fill('#flow-text', t.write); await w.page.click('#flow-plan');
    await w.page.waitForSelector('.flow-approve'); await settle(500); await w.page.click('.flow-approve'); await w.page.waitForSelector('.flow-run');

    // The window stays open.
    await way('no conversation yet', async () => { const x = await run(); await nav('chat'); await sees(x); });
    await way('messages in the conversation, seen before the run', async () => { await talk('first words'); const x = await run(); await nav('chat'); await sees(x); await sees('Okay.'); });
    await way('to the conversation while it runs, and stays there', async () => { const x = await run(() => nav('chat')); await sees(x); });
    await way('to the conversation while it runs, back to Flows, and there again after', async () => { const x = await run(async () => { await nav('chat'); await nav('flows'); }); await nav('chat'); await sees(x); });
    await way('a message sent while it runs', async () => { const x = await run(() => talk('while it runs')); await sees(x); });
    await way('a new conversation, still empty', async () => { await fresh(); const x = await run(); await nav('chat'); await sees(x); });
    const older = async () => { // the conversation with "first words", from the History
      await nav('history'); await w.page.locator('.hist-row', { hasText: 'first words' }).locator('.hist-open').click();
      await w.page.locator('#chat-list .bubble', { hasText: 'first words' }).waitFor();
    };
    await way('another conversation opened from the History', async () => { await talk('newer words'); await older(); const x = await run(); await nav('chat'); await sees(x); });
    await way('another conversation opened from the History while it runs', async () => { await fresh(); await talk('newest words'); const x = await run(older); await nav('chat'); await sees(x); });
    await way('a new conversation started while it runs', async () => { const x = await run(fresh); await nav('chat'); await sees(x); });
    await way('a long result', async () => { const x = await run(null, `${Array.from({ length: 40 }, (_, i) => t.line(i + 1)).join('\n')}\n${t.result('long')}`); await nav('chat'); await sees(x.split('\n').at(-1)); });

    // The window closed and opened again.
    await way('closed while it runs, opened after', async () => { const x = await run(shut); await open(); await nav('chat'); await sees(x); });
    await way('closed after the end, opened again', async () => { const x = await run(); await shut(); await open(); await nav('chat'); await sees(x); });
    await way('collapsed to the panel after the end, opened again', async () => { const x = await run(); await nav('chat'); await sees(x); await shut('collapse'); await open(); await nav('chat'); await sees(x); });
    await way('opened again before the run: the result and the messages before it', async () => { await talk('before closing'); await shut(); await open(); const x = await run(); await nav('chat'); await sees(x); await sees('Okay.'); });
    await w.close();
    s.child.kill();
  }
} finally { killAll(); model.close(); await browser.close(); }

assert.deepEqual(failed, [], `the result isn't where the person looks: ${failed.length} of ${tried.length} ways`);
console.log(`flow in Conversation ok: ${tried.length} ways`);
