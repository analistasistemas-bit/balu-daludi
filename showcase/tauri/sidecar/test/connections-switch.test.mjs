// The big window's Connections page, one thing to do per app: Connect when it isn't connected, Reconnect when its access
// ran out, and an on/off switch only when it's connected (also one turned off, to turn it back on). First what the
// sidecar tells the page (composio.mjs, a stand-in for Composio): after Balu starts, opening the page finds out who is
// connected, or a connected app would lose its switch; one turned off stays off and isn't asked about until turned back
// on. Then the page in Portuguese and English, in a real Chrome on its sample data. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createConnections } from '../composio.mjs';
import { I18N } from '../i18n.mjs';
import { chrome, previewed } from './chromewindow.mjs';

I18N.set('en');
{
  const asked = [], sent = [], says = { gmail: 'ACTIVE', googledrive: 'ACTIVE', youtube: 'EXPIRED' };
  let server = 'connected', answers = true, key = true;
  const mcp = {
    has: () => key, secret: async () => 'fake-composio-test-key-0000-7Qz9', status: () => [{ name: 'composio', state: server }],
    tool: async () => ({ rawInputSchema: { properties: { toolkits: { type: 'array', items: { type: 'object', properties: { name: {}, action: {} } } } } }, execute: async ({ toolkits }) => {
      asked.push(toolkits.map((t) => `${t.action} ${t.name}`));
      if (!answers) throw new Error('no answer');
      return JSON.stringify({ data: { results: Object.fromEntries(toolkits.map((t) => [t.name, { status: says[t.name] ?? 'NOT_CONNECTED' }])) } });
    } }),
  };
  const config = { composioOff: ['googledrive'], composioMore: [] }, saved = [];
  const start = () => createConnections({ mcp, config: () => config, save: async () => { saved.push([...config.composioOff]); }, emit: (m) => sent.push(m), openUrl: () => assert.fail('no page opens by itself') });
  const now = (id) => { const a = sent.at(-1).apps.find((x) => x.id === id); return [a.state, a.on]; };

  let c = start();
  await c.send();
  assert.equal(asked.length, 0, 'the big window opening asks Composio nothing');
  await c.handle({ type: 'connections_get' });
  assert.equal(asked.length, 1, 'its Connections page does, once');
  assert.ok(asked[0].every((x) => x.startsWith('list ')) && !asked[0].includes('list googledrive'), 'only who is connected, and not one turned off');
  assert.deepEqual([now('gmail'), now('youtube'), now('github'), now('googledrive')], [['connected', true], ['error', true], ['not_connected', true], ['off', false]]);
  await c.handle({ type: 'connections_get' });
  assert.equal(asked.length, 1, 'opened again: nothing more');
  assert.deepEqual(config.composioOff, ['googledrive']); assert.equal(saved.length, 0, 'nobody turned on or off');
  // Turned back on: it shows as it is, connected.
  await c.handle({ type: 'connection_toggle', app: 'googledrive', on: true });
  assert.deepEqual(now('googledrive'), ['connected', true]); assert.deepEqual(config.composioOff, []);
  // Off and on again: known by now, nothing asked.
  const n = asked.length;
  await c.handle({ type: 'connection_toggle', app: 'googledrive', on: false }); assert.deepEqual(now('googledrive'), ['off', false]);
  await c.handle({ type: 'connection_toggle', app: 'googledrive', on: true }); assert.deepEqual(now('googledrive'), ['connected', true]);
  assert.equal(asked.length, n);
  // Composio isn't answering: the page says so, and why when it's known; the next opening asks again.
  c = start(); answers = false;
  await c.handle({ type: 'connections_get' });
  assert.match(sent.at(-1).error, /Couldn't get the apps' state/);
  server = 'needs-key';
  await c.handle({ type: 'connections_get' });
  assert.match(sent.at(-1).error, /key is missing from the secret store/);
  server = 'connected'; answers = true;
  await c.handle({ type: 'connections_get' });
  assert.equal(sent.at(-1).error, undefined); assert.deepEqual(now('gmail'), ['connected', true]);
  // No key: nothing is asked.
  key = false; c = start(); const k = asked.length;
  await c.handle({ type: 'connections_get' });
  assert.equal(asked.length, k); assert.ok(!sent.at(-1).busy);
  console.log('ok   what the page is told');
}

const browser = await chrome();
if (!browser) process.exit(0);
const T = {
  en: { note: "About the voice: on Gemini's free plan, Google may use what you say to it.", chips: ['Connected', 'Off', 'Not connected', 'Error'], go: ['Connect', 'Reconnect'], use: 'Use Gmail' },
  pt: { note: 'Sobre a voz: no plano grátis do Gemini, o Google pode usar o que você falar com ele.', chips: ['Conectado', 'Desligado', 'Não conectado', 'Erro'], go: ['Conectar', 'Reconectar'], use: 'Usar Gmail' },
};
for (const lang of ['en', 'pt']) {
  const t = T[lang], errors = [];
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => errors.push(e.message));
  const answered = await previewed(page, 'connections');
  const go = async (query = '') => { await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang === 'pt' ? 'pt-BR' : 'en'}&page=connections&reviews=0${query}`); await answered(); await page.waitForSelector('.app-row'); await page.evaluate(() => document.fonts.ready); };
  // Every app: its state's words, its button and its switch, as shown.
  const rows = () => page.evaluate(() => [...document.querySelectorAll('.app-row')].map((r) => {
    const s = r.querySelector('.app-switch'), b = r.querySelector('.app-connect'), on = (e) => (e && e.getClientRects().length ? e : null), box = r.getBoundingClientRect(), last = (on(s) ?? on(b))?.getBoundingClientRect();
    return { id: r.dataset.app, chip: r.querySelector('.chip').textContent, go: on(b)?.textContent ?? null, off: !!b?.disabled, sw: on(s)?.getAttribute('aria-checked') ?? null, end: last ? Math.round(box.right - last.right) : null };
  }));
  const right = (all, what) => { for (const r of all) {
    const [on, off, not, error] = t.chips;
    assert.deepEqual([r.go, r.sw], r.chip === on ? [null, 'true'] : r.chip === off ? [null, 'false'] : r.chip === not ? [t.go[0], null] : r.chip === error ? [t.go[1], null] : ['?', '?'], `${lang}, ${what}: ${r.id}, "${r.chip}"`);
    assert.equal(r.end, all[0].end, `${lang}, ${what}: ${r.id} ends where the others do`);
  } };
  const row = (id) => rows().then((l) => l.find((r) => r.id === id));
  const shot = async (name) => { if (process.env.BALU_SHOTS) { await page.evaluate(() => { document.getElementById('center').scrollTop = 0; }); await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}-${lang}.png`) }); } };

  await go();
  assert.equal(await page.locator('#conn-privacy').textContent(), t.note);
  await page.click('#more-sum');
  for (const width of [1200, 1161, 1160, 900]) {
    await page.setViewportSize({ width, height: 1000 });
    const all = await rows();
    assert.equal(all.length, 15); assert.deepEqual([...new Set(all.map((r) => r.chip))].sort(), [...t.chips].sort(), 'every state');
    right(all, `${width} wide`);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.app-row')].some((r) => r.scrollWidth > r.clientWidth + 1)), false, `${width} wide: nothing sticks out`);
  }
  await page.setViewportSize({ width: 1200, height: 1240 }); await shot('connections');
  // The switch: turned off it stays, to turn it back on, with the mouse or the keyboard.
  const sw = page.locator('[data-app="gmail"] .app-switch');
  assert.equal(await sw.getAttribute('aria-label'), t.use);
  await sw.click(); await page.waitForFunction((x) => document.querySelector('[data-app="gmail"] .chip').textContent === x, t.chips[1]);
  assert.deepEqual([(await row('gmail')).go, (await row('gmail')).sw], [null, 'false']);
  await sw.focus(); await page.keyboard.press('Enter'); await page.waitForFunction((x) => document.querySelector('[data-app="gmail"] .chip').textContent === x, t.chips[0]);
  assert.equal((await row('gmail')).sw, 'true');
  assert.deepEqual(await page.evaluate(() => window.__sent.filter((m) => m.type === 'connection_toggle')), [{ type: 'connection_toggle', app: 'gmail', on: false }, { type: 'connection_toggle', app: 'gmail', on: true }]);
  // Connecting one, or reconnecting one that ran out, brings its switch.
  for (const id of ['googledocs', 'googlesheets']) {
    await page.click(`#connect-${id}`);
    await page.waitForFunction((x) => document.querySelector(`[data-app="${x}"] .app-switch`), id);
    right(await rows(), `after ${id}`);
  }
  // News in the middle of a click, as the page opens: the click still counts, and the news shows right after.
  const at = await page.locator('#connect-youtube').boundingBox();
  await page.mouse.move(at.x + 10, at.y + 10); await page.mouse.down();
  await page.evaluate(() => window.__dashboard({ kind: 'connections', key: { set: true, masked: '••••••••k3Q9' }, askBeforeChange: true, asking: true, apps: [{ id: 'youtube', name: 'YouTube', featured: true, on: true, state: 'not_connected' }] }));
  assert.equal(await page.locator('#app-list .app-row').count(), 7, 'nothing moves under the click');
  await page.mouse.up(); await page.waitForFunction(() => document.querySelectorAll('#app-list .app-row').length === 1);
  assert.equal(await page.evaluate(() => window.__sent.filter((m) => m.type === 'connection_connect' && m.app === 'youtube').length), 1);
  assert.equal(await page.locator('#apps-refresh').isDisabled(), true, 'Refresh says it is on its way');
  await page.waitForFunction(() => document.querySelector('[data-app="youtube"] .app-switch'));
  // Ask before changing: as it was, on and locked.
  assert.deepEqual(await page.locator('#ask-switch').evaluate((b) => [b.getAttribute('aria-checked'), b.disabled]), ['true', true]);
  // Composio doesn't answer as the page opens: told in the Apps card, and nothing above it moves.
  await go();
  const y = () => page.evaluate(() => [document.getElementById('key-remove').getBoundingClientRect().top, document.getElementById('center').scrollTop]);
  const tell = (more) => page.evaluate((x) => window.__dashboard({ kind: 'connections', key: { set: true, masked: '••••••••k3Q9' }, askBeforeChange: true, apps: [{ id: 'gmail', name: 'Gmail', featured: true, on: true, state: 'not_connected' }], ...x }), more);
  await tell({ asking: true }); const before = await y();
  await tell({ error: 'No answer.' });
  assert.equal(await page.locator('#conn-apps #conn-error').textContent(), 'No answer.'); assert.deepEqual(await y(), before);
  // Without a key nothing is connected: no switch, also for one turned off before.
  await go('&nokey');
  await page.evaluate(() => window.__dashboard({ kind: 'connections', key: { set: false, masked: null }, askBeforeChange: true, apps: [{ id: 'gmail', name: 'Gmail', featured: true, on: true, state: 'not_connected' }, { id: 'github', name: 'GitHub', featured: true, on: false, state: 'off' }] }));
  const none = await rows();
  right(none, 'no key'); assert.ok(none.every((r) => r.off && r.chip === t.chips[2]), 'Connect waits for the key');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`ok   ${lang}`);
}
await browser.close();
console.log('connections-switch.test.mjs passed');
process.exit(0);
