// The answer to a click on Connections and Flows (Connect, key saved, key removed, Approve, Pause, Run, Save, Delete,
// and what goes wrong) shows in the card that was clicked and can be seen without scrolling, however long the page is.
// The real page in a real Chrome at its first and smallest sizes, with made-up messages. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const wrong = [];
const APPS = ['Gmail', 'Google Calendar', 'Google Drive', 'Google Docs', 'Google Sheets', 'YouTube', 'GitHub', 'Slack', 'Notion', 'Trello', 'Outlook'];
const app = (name, i) => ({ id: name.toLowerCase().replace(' ', ''), name, featured: i < 7, on: false, state: 'not_connected' });
const conns = (o = {}) => ({ type: 'connections', key: { set: true, masked: '••••wxyz' }, apps: APPS.map(app), askBeforeChange: true, busy: false, error: null, ...o });
const SAVING = /^(Salvando|Saving)…$/;
const flow = (i, o = {}) => ({ id: `f${i}`, title: `Flow ${i}`, state: 'active', schedule: { label: 'Mon 8:00' }, approvedAt: 1, steps: Array.from({ length: 4 }, (_, n) => ({ id: `s${n}`, text: `Step ${n + 1} of the flow, with a sentence long enough`, change: n === 3 })), ...o });

await Promise.all(['pt', 'en'].flatMap((lang) => [[1200, 760], [960, 620]].map(async ([width, height]) => {
  const where = `${lang} ${width}x${height}`;
  const open = async (name, first) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`));
    await page.addInitScript(() => { window.__sent = []; window.__TAURI__ = { core: { invoke: async (_, a) => { window.__sent.push(a?.msg ?? a); } } }; });
    await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=${name}&reviews=0`);
    const give = (m) => page.evaluate((x) => window.__dashboard(x), m);
    await page.waitForFunction(() => window.__dashboard);
    await give(first);
    /** What's said now: in `card`, inside the window, and matching. */
    const check = async (what, card, want, shot) => {
      await page.waitForTimeout(80);
      const r = await page.evaluate((card) => {
        const n = [...document.querySelectorAll('#conn-note, #conn-error, #flow-note, #flow-error')].filter((x) => x.textContent && x.getClientRects().length);
        const b = n[0]?.getBoundingClientRect(), c = document.getElementById('center').getBoundingClientRect();
        return { n: n.length, text: n.map((x) => x.textContent).join('|'), inside: !!n[0]?.closest(card), seen: !!b && b.top >= c.top && b.bottom <= Math.min(c.bottom, innerHeight) && document.elementFromPoint(b.left + 14, (b.top + b.bottom) / 2)?.closest('p') === n[0] };
      }, card);
      if (r.n !== 1 || !want.test(r.text)) wrong.push(`${where}, ${what}: says "${r.text}"`);
      else if (!r.inside) wrong.push(`${where}, ${what}: not in the card that was clicked`);
      else if (!r.seen) wrong.push(`${where}, ${what}: out of sight`);
      if (process.env.BALU_SHOTS && shot) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${shot}-${lang}${width === 960 ? '-960' : ''}.png`) });
    };
    const click = async (sel) => { await page.waitForTimeout(500); await page.locator(sel).click(); }; // the guard after a card shows
    return { page, give, check, click };
  };

  // Connections: the first app, the last one on the list and one under "More apps".
  {
    const { page, give, check, click } = await open('connections', conns());
    await page.locator('#more-sum').click();
    for (const id of ['gmail', 'github', 'outlook']) {
      await click(`[data-app="${id}"] .app-connect`);
      await check(`Connect ${id}`, `[data-app="${id}"]`, /navegador|browser/, id === 'gmail' && 'conectar');
      if (await page.evaluate(() => document.activeElement?.closest('[data-app]')?.dataset.app) !== id) wrong.push(`${where}, Connect ${id}: the focus left the button`);
      await give(conns({ busy: true }));
      await check(`Connect ${id}, working`, `[data-app="${id}"]`, /navegador|browser/);
      await give(conns({ error: 'No sign-in link.' }));
      await check(`Connect ${id}, no link`, `[data-app="${id}"]`, /^No sign-in link\.$/);
    }
    await click('#key-remove');
    await click('#key-del-yes');
    await check('removing the key', '#conn-key', SAVING);
    await give(conns({ key: { set: false } }));
    await check('key removed', '#conn-key', /^(Chave removida|Key removed)\.$/, 'chave');
    for (const [set, want] of [[false, /^Not a good key\.$/], [true, /^(Chave salva|Key saved)\.$/]]) {
      await give(conns({ key: { set: false } }));
      await page.fill('#key-input', 'made-up-key');
      await click('#key-save');
      await give(conns({ key: { set: false }, busy: true }));
      await give(conns({ key: { set }, error: set ? null : 'Not a good key.' }));
      await check(set ? 'key saved' : 'key refused', '#conn-key', want);
    }
    await page.close();
  }
  // Flows: a long list, on a card in its middle and on the last one.
  for (const i of [6, 11]) {
    const all = (o) => ({ type: 'flows', max: 20, flows: Array.from({ length: 12 }, (_, n) => flow(n, n === i ? o : n % 2 ? { state: 'draft', approvedAt: null } : {})) });
    const { page, give, check, click } = await open('flows', all({ state: 'draft', approvedAt: null }));
    const card = `[data-id="f${i}"]`;
    const step = async (what, sel, want, after, shot) => {
      if (sel) await click(`${card} ${sel}`);
      await check(`${what} ${i}`, card, after ? SAVING : want);
      if (after) { await give(all(after)); await check(`${what} ${i}, answered`, card, want, shot); }
    };
    await step('Approve', '.flow-approve', /Fluxo ativo|Flow on/, { state: 'active' }, i === 6 && 'aprovar');
    await step('Pause', '.flow-pause', /pausado|paused/, { state: 'paused' });
    await step('Resume', '.flow-resume', /retomado|resumed/, { state: 'active' });
    await click(`${card} .flow-run`);
    await step('Run', '.flow-run-yes', /Ao vivo|in Live/);
    await give({ ...all({ state: 'active' }), busy: `f${i}` });
    await step('Running', null, /Ao vivo|in Live/);
    await give({ ...all({ state: 'active' }), error: 'Something else is running.' });
    await step('Run, no', null, /^Something else is running\.$/);
    await click(`${card} .flow-edit`);
    await page.fill('#fe-title', 'Another title');
    await step('Save', '#fe-save', /rascunho|draft again/, { state: 'draft', title: 'Another title' });
    await click(`${card} .flow-del`);
    await click(`${card} .flow-del-yes`);
    await check(`Delete ${i}`, card, SAVING);
    await give({ type: 'flows', max: 20, flows: all().flows.filter((f) => f.id !== `f${i}`) });
    await check(`Delete ${i}, answered`, '#flow-list', /^(Fluxo apagado|Flow deleted)\.$/, i === 6 && 'apagar');
const at = await page.evaluate(() => [...document.querySelectorAll('#flow-list > li')].findIndex((l) => l.querySelector('#flow-note')));
    if (at !== i) wrong.push(`${where}, Delete ${i}: said at place ${at}`);
    await page.close();
  }
  // Build the plan: its answer is in New flow.
  {
    const { page, give, check, click } = await open('flows', { type: 'flows', max: 20, flows: [flow(1)] });
    for (const error of ['Sign in to Claude first.', null]) {
      await page.fill('#flow-text', 'Read my notes');
      await click('#flow-plan');
      await give({ type: 'flows', max: 20, flows: [flow(1)], busy: 'plan' });
      await give({ type: 'flows', max: 20, flows: error ? [flow(1)] : [flow(2, { state: 'draft' }), flow(1)], error });
      await check(error ? 'no plan' : 'the plan', '#flow-new', error ? /^Sign in to Claude first\.$/ : /plano está pronto|plan is ready/);
    }
    await page.close();
  }
})));
await browser.close();
assert.deepEqual(wrong, [], 'every answer is in the clicked card and in sight');
console.log('answer-place.test.mjs passed');
process.exit(0);
