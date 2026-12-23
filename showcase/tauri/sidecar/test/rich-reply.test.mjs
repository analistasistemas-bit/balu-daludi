// Balu's replies in the big window's Conversation, and a flow's result on its card, with their bold, lists, code and
// links: made of elements and text only (whatever the model writes, no HTML of its own runs), http and https links that
// open on the person's click alone, a partial reply that doesn't flicker or move what's being read, and Copy with no
// markers. The person's own messages stay as typed. First the real page in a real Chrome with made-up messages; then the
// real sidecar too (scriptedmodel.mjs, chromewindow.mjs), with a stand-in for the browser. The reading itself, and its
// limits: markdown.test.mjs. No network. Run: node test/rich-reply.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const wrong = [];
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { wrong.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 8).join('\n     ')}`); } };
const until = async (f, what, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end; await settle(50)) if (await f()) return; assert.fail(`timed out: ${what}`); };

const REPLY = '# Today\nHere is **what matters**, in *two* parts:\nline two\n\n- **Mail**: 3 new\n  - one from `Ana`\n- Calls\n\n1. First\n2. Second\n\nMore at [the site](https://example.com/a?b=1) or https://example.org/x.\n\n```\nnpm **run** x\n  two\n```';
const ATTACK = ['<img src=x onerror="window.__hit=1"> <script>window.__hit=2</script> <b>no</b>', '**<svg onload=window.__hit=3>** `<i>x</i>`', '[one](javascript:window.__hit=4) [two](JaVaScRiPt:window.__hit=5) [three](data:text/html,<script>window.__hit=6</script>) [four](file:///etc/passwd) [mail](mailto:a@example.com)',
  '[x](https://e.com/"onmouseover="window.__hit=7) <https://e.com/"onclick=window.__hit=8>', '# <img src=x onerror=window.__hit=9>', '- <iframe src="javascript:window.__hit=10"></iframe>', '| <img src=x onerror=window.__hit=11> | b |\n|---|---|\n| <a href="javascript:1">c</a> | d |', '```<img src=x onerror=window.__hit=12>\n</code><img src=x onerror=window.__hit=13>\n```'].join('\n\n');
const AT = new Date(2026, 11, 20, 16, 44).getTime(), C = '20261221-090000-abcdef';
const flow = (id, text) => ({ id, title: id, text: 'x', state: 'active', schedule: null, approvedAt: 1, steps: [{ id: 's1', text: 'Read', change: false }], lastRun: { at: AT, result: 'ok', note: '', text: true }, runs: [], lastResult: { at: AT, text, item: `${C}:1` } });

const model = await scriptedModel(), temps = [];
let s;
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' }), errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__sent = []; window.__TAURI__ = { core: { invoke: async (_, a) => { window.__sent.push(a?.msg ?? a); } } };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; } } });
  });
  await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=en&page=chat&reviews=0`);
  await page.waitForFunction(() => window.__dashboard);
  const give = (m) => page.evaluate((x) => window.__dashboard(x), m);
  const show = (...items) => give({ kind: 'chat', id: C, items: items.map((x, i) => ({ id: `${C}:${i}`, role: 'assistant', via: null, at: AT + i, ...x })) });
  const bubble = (i) => page.locator(`[data-id="${C}:${i}"] .bubble`);
  const links = () => page.evaluate(() => window.__sent.filter((m) => m.type === 'open_link').map((m) => m.url));

  await check('A reply: bold, italics, lists inside lists, a heading, code and links; what the person wrote stays as typed', async () => {
    await show({ role: 'user', via: 'text', text: '**mine** - [a](https://e.com) <b>x</b>' }, { text: REPLY });
    assert.equal(await bubble(0).innerHTML(), '**mine** - [a](https://e.com) &lt;b&gt;x&lt;/b&gt;');
    const t = await bubble(1).evaluate((n) => ({ kids: [...n.children].map((x) => x.tagName), bold: [...n.querySelectorAll('strong')].map((x) => x.textContent), em: n.querySelector('em').textContent, sub: n.querySelector('ul ul li').textContent, ol: n.querySelectorAll('ol > li').length,
      a: [...n.querySelectorAll('a')].map((x) => [x.textContent, x.href, x.title]), pre: n.querySelector('pre').textContent, p: n.querySelector('p').innerText, shown: n.innerText.replace(/npm.*/, '') }));
    assert.deepEqual(t.kids, ['H4', 'P', 'UL', 'OL', 'P', 'PRE']);
    assert.deepEqual(t.bold, ['what matters', 'Mail']); assert.equal(t.em, 'two'); assert.equal(t.sub, 'one from Ana'); assert.equal(t.ol, 2);
    assert.deepEqual(t.a, [['the site', 'https://example.com/a?b=1', 'https://example.com/a?b=1'], ['https://example.org/x', 'https://example.org/x', 'https://example.org/x']]);
    assert.equal(t.pre, 'npm **run** x\n  two'); assert.equal(t.p, 'Here is what matters, in two parts:\nline two');
    assert.doesNotMatch(t.shown, /[*`#]|\]\(/);
  });

  await check('Whatever it writes, nothing of it runs or is an element of its own', async () => {
    await show({ text: ATTACK });
    await settle(400);
    const t = await bubble(0).evaluate((n) => ({ hit: window.__hit, odd: [...n.querySelectorAll('*')].map((x) => x.tagName).filter((x) => !/^(P|H4|STRONG|EM|S|UL|OL|LI|CODE|PRE|A|SPAN|DIV|TABLE|THEAD|TBODY|TR|TH|TD|BLOCKQUOTE|HR)$/.test(x)), attrs: [...new Set([...n.querySelectorAll('*')].flatMap((x) => x.getAttributeNames()))].sort(), hrefs: [...n.querySelectorAll('a')].map((x) => new URL(x.href).protocol), text: n.textContent }));
    assert.equal(t.hit, undefined); assert.deepEqual(t.odd, []);
    assert.ok(t.attrs.every((a) => ['class', 'dir', 'draggable', 'href', 'scope', 'start', 'tabindex', 'title'].includes(a)), t.attrs.join());
    assert.ok(t.hrefs.every((h) => h === 'https:'), t.hrefs.join());
    assert.match(t.text, /one two three four mail \(a@example\.com\)/); assert.match(t.text, /<img src=x onerror="window\.__hit=1">/);
  });

  await check('A link opens on a click or Enter by the person, once, outside this window; its real address shows when its words say another', async () => {
    await show({ text: '[google.com](https://evil.example/login) and [the site](https://example.com/) and [example.com](https://www.example.com/docs)' });
    assert.equal(await bubble(0).innerText(), 'google.com (evil.example/login) and the site and example.com');
    await page.evaluate(() => { document.querySelector('.md-link').click(); document.querySelector('.md-link').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    assert.deepEqual(await links(), [], "a script's click does nothing");
    const url = page.url(), a = bubble(0).locator('a').nth(1);
    await a.click(); await a.focus(); await page.keyboard.press('Enter'); await a.click({ button: 'middle' });
    await settle(200);
    assert.deepEqual(await links(), ['https://example.com/', 'https://example.com/']);
    assert.equal(page.url(), url); assert.equal(browser.contexts().flatMap((c) => c.pages()).length, 1);
  });

  await check('While it is written: no loose markers, the same elements stay, and the place being read too', async () => {
    const old = Array.from({ length: 30 }, (_, i) => ({ text: `Message ${i}\n\nmore` }));
    await show(...old);
    const at = `${C}:30`, seen = [];
    for (let i = 1; i <= REPLY.length; i += 3) {
      await give({ kind: 'chat_update', id: C, itemId: at, text: REPLY.slice(0, i) });
      seen.push(await page.evaluate((id) => { const n = document.querySelector(`[data-id="${id}"] .bubble`); const c = n.cloneNode(true); c.querySelectorAll('pre').forEach((x) => x.remove()); if (n.children[1] && !window.__p && n.children.length > 2) window.__p = n.children[1]; return c.textContent; }, at));
    }
    assert.deepEqual(seen.filter((t) => /\*|`|#|\]\(/.test(t)), []);
    assert.ok(await page.evaluate((id) => window.__p === document.querySelector(`[data-id="${id}"] .bubble`).children[1], at), 'the finished paragraph is the same element to the end');
    const top = () => page.evaluate(() => { const x = document.querySelector('#chat-scroll'); return [x.scrollTop, x.scrollHeight - x.scrollTop - x.clientHeight]; });
    assert.ok((await top())[1] < 3, 'the newest stays in view');
    await page.evaluate(() => { document.querySelector('#chat-scroll').scrollTop = 100; }); await settle(150);
    await give({ kind: 'chat_update', id: C, itemId: at, text: `${REPLY}\n\n- more\n- and more` });
    assert.equal((await top())[0], 100, 'scrolled up to read: it stays there');
    await give({ kind: 'chat_add', id: C, item: { id: at, role: 'assistant', text: `${REPLY}\n\n2 * 3 *`, at: AT } });
    assert.match(await bubble(30).textContent(), /2 \* 3 \*$/, 'done: a star left alone is a star');
  });

  await check("A flow's result: the same on its card, 3 lines first, and Copy with no markers", async () => {
    await page.click('#nav-flows');
    await give({ type: 'flows', max: 20, flows: [flow('f1', REPLY), flow('f2', 'Just **one** line.'), flow('f3', ATTACK), flow('f4', 'One\n\nTwo **b** `c`\n\nThree\n\nFour')] });
    const r = (id) => page.locator(`[data-id="${id}"] .flow-result-text`);
    assert.equal(await r('f2').innerText(), 'Just one line.'); assert.equal(await r('f2').locator('strong').count(), 1);
    assert.equal(await page.locator('[data-id="f2"] .flow-see').isVisible(), false);
    const cut = await r('f4').evaluate((n) => { const b = n.getBoundingClientRect().bottom; return [...n.children].map((x) => { const q = x.getBoundingClientRect(); return q.bottom <= b + 1 ? 'in' : q.top >= b - 1 ? 'out' : 'cut'; }); });
    assert.deepEqual(cut, ['in', 'in', 'in', 'out'], '3 whole lines');
    assert.equal(await r('f1').locator('a').first().evaluate((a) => a.tabIndex), -1, 'Tab skips a link not on show');
    await page.click('[data-id="f1"] .flow-see');
    assert.equal(await r('f1').locator('a').first().evaluate((a) => a.tabIndex), 0);
    assert.equal(await r('f1').locator('ul ul li').count(), 1);
    await page.click('[data-id="f1"] .flow-copy');
    assert.equal(await page.evaluate(() => window.__clip), 'Today\n\nHere is what matters, in two parts:\nline two\n\n- Mail: 3 new\n   - one from Ana\n- Calls\n\n1. First\n2. Second\n\nMore at the site (https://example.com/a?b=1) or https://example.org/x.\n\nnpm **run** x\n  two');
    assert.equal(await page.evaluate(() => window.__hit), undefined);
  });

  await check('A huge one shows as it came, and quickly', async () => {
    await page.click('#nav-chat');
    const ms = await page.evaluate(([id, t]) => { const a = performance.now(); window.__dashboard({ kind: 'chat', id, items: [{ id: `${id}:0`, role: 'assistant', text: t, at: 1 }] }); return performance.now() - a; }, [C, '**a** [b](https://e.com) '.repeat(20000)]);
    assert.ok(ms < 3000, `${ms} ms`); assert.equal((await bubble(0).textContent()).length, 500000);
  });
  assert.deepEqual(errors, []);
  await page.close();

  // The real sidecar: the list inside a list and the code reach the page as written, and a click reaches the browser.
  if (process.platform === 'linux') {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-rich-bin-')), opened = path.join(bin, 'opened'); temps.push(bin);
    fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${opened}'\n`, { mode: 0o755 });
    s = await sidecar({ prefix: 'balu-rich-', env: { PATH: `${bin}:${process.env.PATH}` } }); temps.push(s.home);
    await ready(s, model.baseUrl);
    const w = await bigWindow(browser, s), last = w.page.locator('#chat-list > .from-balu .bubble').last();
    const urls = () => { try { return fs.readFileSync(opened, 'utf8').trim().split('\n'); } catch { return []; } };
    await check('From the model to the page and from the click to the browser', async () => {
      await w.page.click('#nav-chat');
      const go = model.slow('rich', '[happy] Here **it', ` is**:\n\n- one\n  - inside   one\n\n\`\`\`\na:\n    b,  c\n\`\`\`\n\n[the site](https://example.com/a) [mail](mailto:a@example.com)`);
      await w.page.fill('#chat-input', 'tell me [[rich]]'); await w.page.keyboard.press('Enter');
      await until(async () => await last.count() && /Here/.test(await last.textContent()), 'the text so far');
      assert.equal(await last.textContent(), 'Here it'); assert.equal(await last.locator('strong').textContent(), 'it');
      go();
      await until(async () => await last.locator('a').count() === 1, 'the whole reply');
      await settle(400);
      assert.equal(await last.locator('ul ul li').textContent(), 'inside one'); assert.equal(await last.locator('pre').textContent(), 'a:\n    b,  c');
      await last.locator('a').click();
      await until(() => urls().length > 0, 'the browser');
      s.send({ type: 'open_link', from: 'dashboard', url: 'mailto:a@example.com' }); s.send({ type: 'open_link', from: 'dashboard', url: 'file:///etc/passwd' }); s.send({ type: 'open_link', from: 'dashboard', url: 'javascript:1' });
      s.send({ type: 'open_link', from: 'overlay', url: 'mailto:b@example.com' });
      await until(() => urls().length > 1, "the overlay's");
      assert.deepEqual(urls(), ['https://example.com/a', 'mailto:b@example.com'], 'from the big window, web links only');
    });
    await w.close();
  }
} finally { await killAll?.(); await browser.close(); model.close?.(); for (const t of temps) fs.rmSync(t, { recursive: true, force: true }); }
if (wrong.length) { console.error(`${wrong.length} failed`); process.exit(1); }
console.log('rich-reply.test.mjs passed');
process.exit(0);
