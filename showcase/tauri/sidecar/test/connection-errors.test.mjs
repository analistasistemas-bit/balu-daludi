// A connection that fails (the panel's Abilities, Connections tab): one plain sentence, whole, with Try again and Copy
// details under it; the system's own words (ENOENT, HTTP 403) only in what's copied. The real sidecar and the real
// panel in a real Chrome, in Portuguese and English: a program that isn't there, no internet, a refused key, no answer
// in time and a program that stops. Nothing leaves this computer. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chrome, panelWindow } from './chromewindow.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

if (process.platform !== 'linux') { console.log('connection-errors: SKIP (Linux only: the clipboard goes through the app)'); process.exit(0); }
const browser = await chrome();
if (!browser) process.exit(0);
const server = http.createServer((req, res) => res.writeHead(403).end());
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${server.address().port}`;
// The error the client makes itself after a minute with no answer, sent at once.
const SLOW = `process.stdin.on('data', (d) => { const { id } = JSON.parse(String(d).split('\\n')[0]); if (id != null) console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32001, message: 'Request timed out' } })); });`;
const SAYS = {
  program: ['Precisa de um programa que este computador não tem.', "It needs a program this computer doesn't have.", /ENOENT/],
  internet: ['Não consigo acessar. Confira sua internet.', "I can't reach it. Check your internet.", /fetch failed|ENOTFOUND|EAI_AGAIN/],
  password: ['A chave ou o login não foi aceito. Conecte de novo.', "It didn't accept the key or sign-in. Connect it again.", /403/],
  slow: ['Demorou demais para responder. Tente de novo.', 'It took too long to answer. Try again.', /timed out/i],
  stops: ['Esta conexão não funcionou (E80). Tente de novo.', "This connection didn't work (E80). Try again.", /closed/i],
};
const RAW = /ENOENT|ENOTFOUND|EAI_AGAIN|spawn|fetch|HTTP|\b403\b|MCP|closed|JSON|undefined|\[object/i;
const homes = [];
const tries = { pt: 0, en: 0 };
await Promise.all(['pt', 'en'].map(async (lang, L) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-conn-data-')), dir = path.join(data, APP_FOLDER, 'Data');
  homes.push(data);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: {
    program: { command: 'balu-no-such-program', args: [] }, internet: { url: 'http://balu.invalid/mcp' }, password: { url: `${at}/mcp` },
    slow: { command: process.execPath, args: ['-e', SLOW] }, stops: { command: process.execPath, args: ['-e', 'setTimeout(() => process.exit(3), 1000)'] } } }));
  const s = await sidecar({ settings: { appLang: lang === 'pt' ? 'pt-BR' : 'en' }, prefix: 'balu-conn-', env: { JARVIS_DATA_DIR: data } });
  homes.push(s.home);
  s.send({ type: 'ui_ready' });
  const w = await panelWindow(browser, s, { lang }), { page } = w;
  await w.show();
  await page.getByText(lang === 'pt' ? 'Falta conectar uma IA para eu responder.' : 'Connect an AI so I can answer.', { exact: true }).waitFor({ timeout: 30000 }); // the first state, with no account yet
  await page.click('#nav-abilities');
  await page.click('#tab-connections');
  const row = (name) => page.locator('li.acct').filter({ has: page.locator(`#lbl-mcp-${name}`) });
  const said = (name) => page.locator(`#lbl-mcp-${name} small`).innerText();
  await page.waitForFunction(() => { const l = [...document.querySelectorAll('[id^="lbl-mcp-"] small')]; return l.length && l.every((x) => x.classList.contains('late')); }, null, { timeout: 30000 });
  if (process.env.BALU_SHOTS) { await settle(300); await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `conexoes-${lang}.png`) }); }
  const seen = new Set(); let back = 0;
  for (;;) { // the rows, a page at a time
    for (const name of Object.keys(SAYS)) {
      if (seen.has(name) || !await page.locator(`#lbl-mcp-${name}`).count()) continue;
      seen.add(name);
      await page.waitForFunction((n) => document.querySelector(`#lbl-mcp-${n} small.late`), name, { timeout: 30000 }); // one of the next page may still be trying
      assert.equal(await said(name), SAYS[name][L], `${lang} ${name}`);
      assert.doesNotMatch(await row(name).innerText(), RAW);
      assert.ok(await page.locator(`#lbl-mcp-${name} small`).evaluate((n) => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1), `${lang} ${name}: the sentence is whole`);
      // Copy details: the app gets the full error for the clipboard.
      const from = s.out.length;
      await row(name).getByText(lang === 'pt' ? 'Copiar detalhes' : 'Copy details', { exact: true }).click();
      const clip = await s.next((m) => m.type === 'clipboard', 'the details', from);
      assert.match(clip.text, SAYS[name][2], `${lang} ${name}: the raw error is in the details`);
      assert.ok(clip.text.includes(SAYS[name][L]) && !clip.text.includes(os.homedir()));
      s.send({ type: 'clipboard_done', id: clip.id, ok: true });
      await page.waitForFunction(() => /^(Detalhes do erro copiados|Copied the error details)/.test(document.getElementById('note').textContent), null, { timeout: 5000 });
    }
    const more = page.locator('[data-k="connections:next"]');
    if (seen.size === Object.keys(SAYS).length) break;
    // While one is still trying, how many rows fit can change and move one to the page before: like a person, go back and look once more.
    if (!await more.count() || await more.isDisabled()) {
      if (back++) break;
      for (const prev = page.locator('[data-k="connections:prev"]'); await prev.count() && await prev.isEnabled();) { await prev.click(); await settle(150); }
      continue;
    }
    await more.click(); await settle(150);
  }
  assert.deepEqual([...seen].sort(), Object.keys(SAYS).sort(), 'every one was looked at');
  // Try again, on the second page: the row stays in view, says it's connecting, then how it went.
  const name = 'stops', n = w.sent.length;
  assert.ok(await page.locator('[data-k="connections:prev"]').isEnabled(), 'on the second page');
  await row(name).getByText(lang === 'pt' ? 'Tentar de novo' : 'Try again', { exact: true }).click();
  await page.waitForFunction((q) => /Conectando|Connecting/.test(document.querySelector(q).textContent), `#lbl-mcp-${name} small`, { timeout: 5000, polling: 5 });
  await page.waitForFunction(([q, t]) => document.querySelector(q)?.textContent === t, [`#lbl-mcp-${name} small`, SAYS[name][L]], { timeout: 20000 });
  assert.deepEqual(w.sent.slice(n).filter((m) => m.type === 'menu').map((m) => m.id), [`mcp:on:${name}`]);
  tries[lang]++;
  assert.deepEqual(w.errors, []);
  await w.close();
}));
assert.deepEqual(tries, { pt: 1, en: 1 });
await browser.close(); killAll(); server.closeAllConnections(); server.close();
await settle(300);
for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
console.log('connection-errors.test.mjs passed');
process.exit(0);
