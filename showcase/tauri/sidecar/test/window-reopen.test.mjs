// A flow's result stays in the big window's Conversation: when it comes with the Flows page open, while another reply is
// being written, 24 messages later, and after the window is closed and opened again. The window is a new page each time,
// and the shell keeps {type:'dashboard', action:'open'} to itself (main.rs sidecar_send), so the page has to ask the
// sidecar for its conversation. As on the Mac where it went missing: message 218 of 242, private, said by the assistant.
// The real sidecar (scriptedmodel.mjs) and the real page in a real Chrome, tied as the shell ties them (chromewindow.mjs).
// The flow is a real run with Claude signed out: its answer goes through the same call as a result (showAnswer).
// Also: messages past the 200 the window gets are reached with "Show earlier messages", and the list keeps its place.
// No network. Run: npm test (or node test/window-reopen.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const until = async (f, what, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end; await settle(50)) if (await f()) return; assert.fail(`timed out: ${what}`); };
const model = await scriptedModel(), wrong = [];
const RESULT = /Claude isn't connected/;
const say = (page) => page.evaluate(() => [...document.querySelectorAll('#chat-list > .msg:not(.notice)')].map((n) => ({ id: n.dataset.id, user: n.classList.contains('from-user'), text: n.querySelector('.bubble')?.textContent ?? '' })));
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { wrong.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-reopen-data-')), temps = [dir];
let s;
try {
  const ID = '20261223-150000-abc123', T = Date.now() - 3600e3;
  // 217 messages kept from before (speech and replies, as a Live call leaves them), and a flow turned on.
  const data = path.join(dir, APP_FOLDER, 'Data');
  const kept = { version: 1, id: ID, title: 'A long day', startedAt: T, updatedAt: T, meta: { sessionId: '20261223-150000-zzz999' }, messages: Array.from({ length: 217 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', via: 'voice', text: `line ${i + 1}`, at: T + i * 1000, private: false })) };
  const flow = { id: 'f1', title: 'My inbox', text: 'sum up my inbox', steps: [{ id: 's1', text: 'Read my e-mails', change: false, app: 'Gmail' }], schedule: null, state: 'active', approvedAt: T, estimate: { steps: 1, changes: 0, apps: ['Gmail'], minutes: 1 }, lastRun: null, runs: [], createdAt: T };
  fs.mkdirSync(path.join(data, 'history'), { recursive: true });
  fs.writeFileSync(path.join(data, 'history', `${ID}.json`), JSON.stringify(kept));
  fs.writeFileSync(path.join(data, 'flows.json'), JSON.stringify({ version: 1, flows: [flow] }));
  const start = async () => { const x = await sidecar({ prefix: 'balu-reopen-', env: { JARVIS_DATA_DIR: dir } }); temps.push(x.home); await ready(x, model.baseUrl); return x; };
  s = await start();
  const count = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'history', `${ID}.json`), 'utf8')).messages.length; } catch { return 0; } };

  let w = await bigWindow(browser, s);
  await w.page.click('#nav-history');
  await w.page.click('.hist-open');
  await until(async () => (await say(w.page)).at(-1)?.text === 'line 217', 'the conversation goes on');
  await settle(300);
  await w.page.click('#nav-flows');
  await w.page.click('.flow-run'); await settle(700); // the click guard
  await w.page.click('.flow-run-yes');
  await until(() => count() === 218, 'the result kept');
  await w.page.click('#nav-chat');
  let at;
  await check('the result shows at once', async () => { at = (await say(w.page)).find((m) => RESULT.test(m.text)); assert.equal(at?.id, `${ID}:217`); assert.equal(at.user, false); });

  // 24 more, one of them written while the flow runs again: its text so far and the result don't take each other's place.
  for (let i = 0; i < 11; i++) { const n = count(); await w.page.fill('#chat-input', `after ${i + 1}`); await w.page.keyboard.press('Enter'); await until(() => count() === n + 2, `reply ${i + 1}`); }
  const go = model.slow('late', 'The first part ', 'and the second.');
  await w.page.fill('#chat-input', 'after 12 [[late]]'); await w.page.keyboard.press('Enter');
  await until(async () => /first part/.test((await say(w.page)).at(-1)?.text ?? ''), 'the text so far');
  await w.page.click('#nav-flows'); await w.page.click('.flow-run'); await settle(700); await w.page.click('.flow-run-yes');
  await until(() => count() === 242, 'the second result kept, with the reply still being written');
  await w.page.click('#nav-chat');
  go();
  await until(() => count() === 243, 'the reply finished');
  await settle(400);
  await check('a result that comes during a reply', async () => {
    const all = await say(w.page);
    assert.match(all.at(-2).text, RESULT); assert.equal(all.at(-1).text, 'The first part and the second.');
    assert.equal(all.filter((m) => /first part/.test(m.text)).length, 1); assert.equal(all.filter((m) => RESULT.test(m.text)).length, 2);
    assert.equal(new Set(all.map((m) => m.id)).size, all.length);
  });
  await check('24 messages later', async () => assert.ok((await say(w.page)).some((m) => m.id === `${ID}:217` && RESULT.test(m.text))));

  // Closed and opened again: a new page, that only knows what it asks for.
  await w.close(); s.send({ type: 'panel_closed', why: 'dashboard' });
  w = await bigWindow(browser, s);
  await w.page.click('#nav-chat'); await settle(1500);
  await check('after the window is opened again', async () => {
    const all = await say(w.page);
    assert.equal(all.length, 200, 'its last 200 messages');
    assert.ok(all.some((m) => m.id === `${ID}:217` && RESULT.test(m.text)), 'the result is there');
    assert.ok(await w.page.locator('#box-log li').count() > 0, 'what just happened too');
  });
  await check('the earlier messages', async () => {
    const top = () => w.page.evaluate(() => { const c = document.getElementById('chat-scroll'), m = document.querySelector('[data-id$=":60"]'); return m.getBoundingClientRect().top - c.getBoundingClientRect().top; });
    await w.page.evaluate(() => { document.getElementById('chat-scroll').scrollTop = 0; });
    const was = await top();
    await w.page.click('#chat-more', { timeout: 5000 });
    await until(async () => (await say(w.page)).length === 243, 'all of them');
    const all = await say(w.page);
    assert.equal(all[0].text, 'line 1'); assert.deepEqual(all.map((m) => Number(m.id.split(':')[1])), all.map((_, i) => i), 'in order');
    assert.ok(Math.abs(await top() - was) < 60, 'what was being read stays in place');
    assert.equal(await w.page.locator('#chat-more:visible').count(), 0, 'nothing earlier left');
    const n = count(); await w.page.fill('#chat-input', 'one more'); await w.page.keyboard.press('Enter'); await until(() => count() === n + 2, 'one more reply'); await settle(200);
    assert.equal((await say(w.page)).length, 245, 'a new message drops none of them');
  });
  await w.close();

  // The app itself started again: the same conversation, the same way.
  s.child.kill(); await new Promise((r) => s.child.once('exit', r));
  s = await start();
  w = await bigWindow(browser, s);
  await w.page.click('#nav-chat'); await settle(1500);
  await check('after the app is started again', async () => assert.ok((await say(w.page)).some((m) => m.id === `${ID}:217` && RESULT.test(m.text))));
  await check('no error on the page', async () => assert.deepEqual(w.errors, []));
  await w.close();
} catch (e) { wrong.push(e.message); console.error(e); } finally { killAll(); model.close(); await browser.close(); for (const t of temps) fs.rmSync(t, { recursive: true, force: true }); }
if (wrong.length) { console.error(`${wrong.length} failed`); process.exit(1); }
console.log('window reopen tests passed');
process.exit(0);
