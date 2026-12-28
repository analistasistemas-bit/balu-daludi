// Dates, numbers and prices follow the language picked in the app, never the computer's: English on a computer in
// Portuguese and the other way around, on Home, in the panel's prices and in what the sidecar sends. And a button has
// the same name in the text that tells you to press it. In a real Chrome. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome, previewed } from './chromewindow.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { killAll, sidecar } from './scriptedmodel.mjs';

const wrong = [];
const is = (what, got, want) => { if (typeof want === 'string' ? got !== want : !want.test(got)) wrong.push(`${what}: "${got}"`); };
const url = (p) => new URL(`../../../${p}`, import.meta.url).href;

// The sidecar, on a computer in the other language.
const due = new Date(2030, 1, 5, 15, 30).getTime(), homes = [];
for (const [lang, system, want] of [['en', 'pt_BR.UTF-8', /^Tue, Feb 5, 3:30\sPM$/], ['pt-BR', 'en_US.UTF-8', /^ter\., 5 de fev\., 15:30$/]]) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-locale-')), dir = path.join(data, APP_FOLDER, 'Data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'memory.json'), JSON.stringify({ version: 1, commitments: [{ id: 'c1', text: 'Dentist', kind: 'commitment', status: 'open', due, createdAt: 1 }], facts: [] }));
  const s = await sidecar({ settings: { appLang: lang }, prefix: 'balu-locale-', env: { JARVIS_DATA_DIR: data, LC_ALL: system, LANG: system } });
  homes.push(data, s.home);
  s.send({ type: 'ui_ready' });
  s.send({ type: 'panel_open' });
  const m = await s.next((x) => x.type === 'panel' && x.msg?.kind === 'state' && x.msg.state.commitments?.length, 'the panel state', 0, 30000);
  is(`${lang}, a commitment's date`, m.msg.state.commitments[0].when, want);
}
killAll();
for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
// No page, and nothing the sidecar writes (what the model reads too: English), leaves the language of a date or a number
// to the computer: every toLocale…String and Intl.… says it. Only resolvedOptions() may ask the computer for its own.
const NO_LANGUAGE = /\.toLocale(?:Date|Time)?String\(\s*(?:\)|undefined|null|void|\[\s*\]|\{)|\bIntl\.[A-Z]\w+\((?!\)\.resolvedOptions\(\))\s*(?:\)|undefined|null|void|\[\s*\]|\{)/g;
for (const [code, bad] of [['d.toLocaleDateString()', 1], ["d.toLocaleTimeString([], { hour: 'numeric' })", 1], ['n.toLocaleString(undefined, {})', 1], ['new Intl.DateTimeFormat().format(d)', 1], ["new Intl.NumberFormat({ style: 'unit' })", 1], ['d.toLocaleString(loc())', 0], ['Intl.DateTimeFormat().resolvedOptions().timeZone', 0]]) assert.equal((code.match(NO_LANGUAGE) ?? []).length, bad, code);
const app = new URL('../../../', import.meta.url);
let read = 0;
for (const dir of ['.', 'dashboard', 'i18n', 'jarvis', 'onboarding', 'panel', 'tauri/sidecar', 'tauri/sidecar/beats']) for (const f of fs.readdirSync(new URL(dir, app))) {
  if (!/\.(?:js|mjs|html)$/.test(f)) continue;
  read++;
  fs.readFileSync(new URL(`${dir}/${f}`, app), 'utf8').split('\n').forEach((l, i) => { for (const m of l.match(NO_LANGUAGE) ?? []) wrong.push(`${dir}/${f}:${i + 1} leaves the language to the computer: ${m}`); });
}
assert.ok(read > 80, `every source is read (${read})`);

const browser = await chrome();
if (browser) {
  const PRICES = {
    en: { fish: /^.+ \$50 per million characters: about \$1\.00 per 100 replies \(\$0\.20 until Nov 30\)\./, pro: /\$15 per million characters: about \$0\.30 per 100 replies\./, gemini: [/About \$0\.18 per 100 replies/, /About \$0\.27 per 100 replies/] },
    pt: { fish: /US\$ 50 por milhão de caracteres: cerca de US\$ 1,00 a cada 100 respostas \(US\$ 0,20 até 30 de nov\.\)\./, pro: /US\$ 15 por milhão de caracteres: cerca de US\$ 0,30 a cada 100 respostas\./, gemini: [/Cerca de US\$ 0,18 a cada 100 respostas/, /Cerca de US\$ 0,27 a cada 100 respostas/] },
  };
  for (const [lang, locale] of [['en', 'pt-BR'], ['pt', 'en-US']]) {
    const ctx = await browser.newContext({ locale, viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' }), page = await ctx.newPage(), answered = await previewed(page, 'home');
    page.on('pageerror', (e) => wrong.push(`${lang}: ${e.message}`));
    await page.clock.setFixedTime(new Date(2026, 10, 10, 15, 30)); // Tuesday, while Fish's offer is on
    const shot = async (name) => { if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}-${lang}.png`) }); };
    // Home: the chart's days, its table, the thousands and the date it counts since.
    await page.goto(`${url('dashboard/index.html')}?lang=${lang}&page=home`);
    await answered(); await page.waitForSelector('.stat');
    await page.evaluate(() => window.__dashboard({ type: 'home', name: 'Ana', totals: { conversations: 1234, messages: 5678, approved: 9 }, days: [{ date: '2026-11-10', voice: 1, text: 2 }], since: new Date(2026, 9, 5, 15, 30).getTime() }));
    await page.waitForFunction(() => /1.?234/.test(document.querySelector('.stat-n').textContent), null, { timeout: 30000 });
    const said = (sel) => page.locator(sel).first().textContent();
    is(`${lang}, a day on Home`, await said('.col-day'), lang === 'en' ? 'Tue' : 'ter');
    is(`${lang}, a number on Home`, await said('.stat-n'), lang === 'en' ? '1,234' : '1.234');
    is(`${lang}, the long day`, await said('#chart-table tbody th'), lang === 'en' ? 'Tuesday, November 10' : 'terça-feira, 10 de novembro');
    is(`${lang}, counting since`, await said('#home-note'), lang === 'en' ? /Oct 5, 2026, 03:30\sPM/ : /5 de out\. de 2026, 15:30/);
    await page.goto(`${url('dashboard/index.html')}?lang=${lang}&page=home`);
    await page.waitForSelector('.col-day');
    await shot('inicio');
    // Speaking: the prices, and VoiceStudio's button.
    await page.setViewportSize({ width: 560, height: 560 });
    const speaking = async (q) => { await page.goto(`${url('panel/index.html')}?lang=${lang}&tab=speaking${q}`); await page.waitForSelector('#pane-speaking .picks', { timeout: 30000 }); };
    await speaking('');
    const tip = (k) => page.locator(`[data-k="${k}"]`).getAttribute('data-tip', { timeout: 30000 });
    is(`${lang}, Fish's price`, await tip('fishmodel:drama-3'), PRICES[lang].fish);
    is(`${lang}, Fish's cheaper price`, await tip('fishmodel:s2.1-pro'), PRICES[lang].pro);
    if (process.env.BALU_SHOTS) { await page.locator('[data-k="fishmodel:drama-3"]').hover(); await page.waitForTimeout(600); await shot('preco'); }
    await speaking('&tts=gemini');
    for (const [i, id] of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'].entries()) is(`${lang}, Gemini's price`, await tip(`geminimodel:${id}`), PRICES[lang].gemini[i]);
    is(`${lang}, whose voice`, await page.locator('[data-anim="gemini-voice"] .sub').textContent(), lang === 'en' ? 'Voice for Balu' : 'Voz do Balu');
    await shot('voz');
    await speaking('&studio=engine');
    const button = (await page.locator('[data-k="voicestudio_check"]').textContent()).trim(), told = await page.locator('small.bad').first().textContent();
    if (!told.includes(`${lang === 'en' ? 'press' : 'toque em'} ${button}.`)) wrong.push(`${lang}: "${told}" next to a button named "${button}"`);
    await shot('botao');
    await ctx.close();
  }
  await browser.close();
}
assert.deepEqual(wrong, [], "everything in the app's own language");
console.log('locale.test.mjs passed');
process.exit(0);
