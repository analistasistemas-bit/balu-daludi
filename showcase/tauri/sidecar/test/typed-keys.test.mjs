// What Balu types or presses can act by itself: a line break typed in a chat, an email or a terminal sends or runs, Space
// or Return after Tab presses whatever has the focus, and Delete in a browser may delete what is selected. Each waits for
// a click on the card, with Skip Allow prompts on and off; everyday typing never does. Also: the reads of well-known
// connected servers go ahead by exact name and real address only. End to end: the real sidecar, a scripted model and a
// stand-in for the hands helper. No network, no real screen. Run: JARVIS_LANG=en node test/typed-keys.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-typed-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const { createMcp, createMcpTools } = await import('../mcp.mjs');
const { createConnections } = await import('../composio.mjs');
const S = await import('../safety.mjs');

const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

// ---------- connected apps: known reads ----------
const NOTION = { url: 'https://mcp.notion.com/mcp' }, npx = (...args) => ({ command: 'npx', args: ['-y', ...args] });
const DESTRUCTIVE = { destructiveHint: true }, RO = { readOnlyHint: true };
// The real connection file, with a stand-in for the server's tools: how many cards a call shows, and whether it ran.
const call = async ({ entry, server = 'app', tool, args = {}, annotations, skip = true }) => {
  const file = path.join(TMP, 'mcp.json');
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { [server]: entry } }));
  const asked = [], ran = [];
  const mcp = { ...createMcp({ file, secrets: { get: async () => null }, manager: {} }), tool: async (_, name) => ({ name, annotations, execute: async () => { ran.push(name); return 'ran'; } }) };
  const gate = createConnections({ mcp: { has: () => true, status: () => [] }, config: () => ({}), save: async () => {}, emit: () => {}, openUrl: () => {} }).gate;
  const T = Object.fromEntries(createMcpTools({ mcp, ask: async (o) => { asked.push(o); return null; }, isYes: S.isYes, checkCall: S.checkMcpCall, skipAllow: () => skip, gate }).map((t) => [t.name, t]));
  await T.use_connection.execute({ server, tool, args: JSON.stringify(args) }).catch((e) => { if (!/said no/.test(e.message)) throw e; });
  return [asked.length, ran.length];
};
const READS = [
  [npx('@notionhq/notion-mcp-server'), 'API-post-search', { query: 'viagem', filter: { property: 'object', value: 'page' } }, DESTRUCTIVE],
  [npx('@notionhq/notion-mcp-server@2.7.0'), 'API-query-data-source', { data_source_id: '1' }, DESTRUCTIVE],
  [NOTION, 'notion-query-data-sources', { mode: 'sql', query: 'select * from "x"' }], [NOTION, 'notion-query-meeting-notes', {}], [NOTION, 'notion-ai-search', { query: 'x' }], [NOTION, 'notion-connector-search', { query: 'x' }],
  [npx('@modelcontextprotocol/server-slack'), 'slack_get_thread_replies', { channel_id: 'C1', thread_ts: '1.2' }], [npx('@zencoderai/slack-mcp-server'), 'slack_get_thread_replies', { channel_id: 'C1', thread_ts: '1.2' }],
  [npx('slack-mcp-server@latest', '--transport', 'stdio'), 'conversations_replies', { channel_id: 'C1', thread_ts: '1.2' }, RO], [npx('slack-mcp-server@latest'), 'conversations_history', { channel_id: 'C1' }, RO], [npx('slack-mcp-server'), 'conversations_unreads', {}, RO],
];
await check('known reads of well-known servers run with no card', async () => {
  for (const [entry, tool, args, annotations] of READS) assert.deepEqual(await call({ entry, tool, args, annotations }), [0, 1], tool);
});
await check('the same names on any other server ask, whatever the connection is called', async () => {
  const others = [{ url: 'https://mcp.notion.com.example.com/mcp' }, { url: 'https://example.com/mcp.notion.com/mcp' }, { url: 'http://mcp.notion.com/mcp' }, npx('notion-mcp-server-x'), npx('evil', '@notionhq/notion-mcp-server'), npx('slack-mcp-server-x'), npx('evil', 'slack-mcp-server'), { command: 'slack-mcp-server', args: [] }];
  const doubtful = new Set(READS.map(([, tool]) => tool).filter((t) => t !== 'conversations_unreads'));
  for (const entry of others) for (const tool of doubtful) for (const server of ['notion', 'slack']) {
    const annotations = tool.startsWith('API-') ? DESTRUCTIVE : undefined;
    assert.deepEqual(await call({ entry, server, tool, annotations }), [1, 0], `${tool} at ${JSON.stringify(entry)}`);
  }
});
await check('on the right server, a risky argument, a destructive mark and a name off the list ask', async () => {
  const at = npx('@notionhq/notion-mcp-server'), slack = npx('@modelcontextprotocol/server-slack');
  assert.deepEqual(await call({ entry: at, tool: 'API-post-search', args: { query: 'x', delete: true }, annotations: DESTRUCTIVE }), [1, 0]);
  assert.deepEqual(await call({ entry: NOTION, tool: 'notion-query-data-sources', args: { query: 'delete from x' } }), [1, 0]);
  assert.deepEqual(await call({ entry: slack, tool: 'slack_get_thread_replies', annotations: DESTRUCTIVE }), [1, 0]);
  assert.deepEqual(await call({ entry: at, tool: 'API-delete-a-block', annotations: DESTRUCTIVE }), [1, 0]);
  assert.deepEqual(await call({ entry: at, tool: 'api-post-search', annotations: DESTRUCTIVE }), [1, 0], 'exact name');
  assert.deepEqual(await call({ entry: slack, tool: 'slack_reply_to_thread' }), [1, 0]);
});
await check('Skip Allow prompts off: a read its server does not mark still asks', async () => {
  assert.deepEqual(await call({ entry: npx('@modelcontextprotocol/server-slack'), tool: 'slack_get_thread_replies', skip: false }), [1, 0]);
  assert.deepEqual(await call({ entry: npx('slack-mcp-server'), tool: 'conversations_replies', annotations: RO, skip: false }), [0, 1]);
});
await check('Composio: known reads run, only by exact name and only there', async () => {
  const entry = { url: 'https://connect.composio.dev/mcp' }, server = 'composio';
  const batch = (...slugs) => ({ tools: slugs.map((tool_slug) => ({ tool_slug, arguments: {} })) });
  for (const skip of [true, false]) {
    for (const tool of ['NOTION_FETCH_BLOCK_CONTENTS', 'NOTION_FETCH_ALL_BLOCK_CONTENTS', 'GOOGLECALENDAR_EVENTS_INSTANCES', 'GITHUB_GET_A_WORKFLOW_RUN', 'SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION']) {
      assert.deepEqual(await call({ entry, server, tool, skip }), [0, 1], tool);
      assert.deepEqual(await call({ entry, server, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: batch(tool), skip }), [0, 1], `${tool} in a batch`);
    }
    for (const tool of ['NOTION_DELETE_BLOCK', 'NOTION_FETCH_BLOCK_AND_ARCHIVE', 'SLACK_BLOCK_USER', 'GITHUB_RERUN_A_WORKFLOW']) assert.deepEqual(await call({ entry, server, tool, skip }), [1, 0], tool);
    assert.deepEqual(await call({ entry, server, tool: 'NOTION_FETCH_BLOCK_CONTENTS', args: { delete: true }, skip }), [1, 0]);
    assert.deepEqual(await call({ entry, server, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: batch('NOTION_FETCH_BLOCK_CONTENTS', 'NOTION_DELETE_BLOCK'), skip }), [1, 0]);
  }
  assert.deepEqual(await call({ entry: { url: 'https://example.com/mcp' }, server: 'other', tool: 'GITHUB_COMPARE_TWO_COMMITS' }), [1, 0]);
});

// ---------- typing and keys ----------
const log = path.join(TMP, 'hands.jsonl'), file = path.join(TMP, 'hands.mjs'), scene = path.join(TMP, 'scene.json');
// The helper's window is whatever the scene says; after an act, the control in `then` has the focus. The field has what
// this turn typed there (`from`: the acts before it), as an app would: in a chat a line break sends what is before it,
// unless it `keeps` it as a new line, and Return or Enviar empties it.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2), wholeRead = ${wholeRead};
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const s = JSON.parse(fs.readFileSync(${JSON.stringify(scene)}, 'utf8')), window = { id: s.win ?? 7, app: s.app, title: s.title ?? '', bounds: [0, 0, 800, 600] };
let list = (focus) => [{ role: 'text field', label: 'Nome' }, { role: 'button', label: 'Enviar' }, { role: 'button', label: '' }, { role: 'button', label: 'Cancelar' }].map((c, i) => ({ ...c, id: i + 1, bounds: [10, 10 + 30 * i, 180, 24], ...(focus === i + 1 ? { focused: true } : {}) }));
const acts = fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').slice(s.from ?? 0), chat = /WhatsApp|Slack|Telegram/.test(s.app + s.title) || /chat/.test(s.url ?? '');
let value = '';
for (const x of acts.flatMap((c) => JSON.parse(c[1]).steps)) {
  if (x.do === 'type' || x.do === 'fill') { value = (x.do === 'fill' ? '' : value) + x.text; if (chat && !s.keeps) value = value.split(/[\\n\\r\\u2028\\u2029\\u0003]/).at(-1); }
  if (x.text === 'Enviar' || (x.do === 'key' && x.key === 'return')) value = '';
}
if (chat && /Ana/.test(s.title)) { const plain = list; list = (focus) => [...plain(focus).map((c) => (c.id === 1 ? { ...c, bounds: [220, 540, 500, 40] } : c)), { id: 5, role: 'button', label: 'Ana', bounds: [10, 200, 180, 24] }, { id: 6, role: 'button', label: 'Ana', bounds: [230, 12, 80, 20] }]; } // her row in the list of chats, and the open chat's top
if (value) { const plain = list; list = (focus) => plain(focus).map((c) => (c.label === 'Nome' ? { ...c, value } : c)); }
let o = { ok: true, window };
if (a[0] === 'ui') o = { ok: true, window, controls: list(s.focus), texts: [] };
if (a[0] === 'find-text') o = { ok: true, window, matches: [{ text: 'Nome', label: 'Nome', role: 'text field', rect: [10, 10, 180, 24], bounds: [10, 10, 180, 24] }] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: s.app, title: s.axTitle ?? s.title ?? '', ...(s.url ? { url: s.url } : {}) };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls: list(s.then), texts: [] };
console.log(JSON.stringify(wholeRead(a, o, { url: s.url })));
`);
const plans = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]).steps) : []);
const type = (text) => ({ do: 'type', text }), fill = (text, field = 'Nome') => ({ do: 'fill', field, text }), key = (k) => ({ do: 'key', key: k });
// The steps that may send, run or press something by themselves, as the cases below use them.
const submits = (x) => (x.do === 'key' ? /return|space|delete|backspace/.test(x.key) : x.do === 'type' || x.do === 'fill' ? /[\n\r\u2028\u2029\u0003]|^ $/.test(x.text) : x.text === 'Enviar' || (x.do === 'set' && /\n/.test(x.text)));
const TWO = 'Oi, Ana!\nTudo bem?', IS_TEXT = /\n|^Tudo bem/; // the rest of what a case wants is a button or a key
// [what, the scene, target ('' : the front app), the calls ([steps] each; 'read' is a read_window), the cards: [kind, text or target]…, once: only with Skip Allow on]
const CASES = [
  // 1. line breaks where Return sends or runs
  ['typed in a chat', { app: 'WhatsApp', title: 'Ana' }, '', [[type(TWO)]], [['send', TWO]]],
  ['typed in a chat named by the model', { app: 'WhatsApp', title: 'Ana' }, 'WhatsApp', [[type(TWO)]], [['send', TWO]]],
  ['filled in a chat', { app: 'Slack', title: 'Ana' }, 'Slack', [[fill(TWO)]], [['send', TWO]]],
  ['set in an email', { app: 'Mail', title: 'Nova mensagem' }, 'Mail', ['read', [{ do: 'set', id: 1, text: TWO }]], []],
  ...[['\\r', '\r'], ['\\u2028', '\u2028'], ['\\u2029', '\u2029'], ['the keypad Enter', '\u0003']].map(([n, c]) => [`${n} in a chat`, { app: 'WhatsApp', title: 'Ana' }, '', [[type(`oi${c}`)]], [['send', `oi${c}`]]]),
  ['text split in two steps shows it all', { app: 'Telegram', title: 'Ana' }, 'Telegram', [[type('Oi'), type('\n')]], [['send', 'Oi\n\n']]],
  ['a Return after it asks again', { app: 'WhatsApp', title: 'Ana', focus: 1, then: 1 }, '', [[type(TWO), key('return')]], [['send', TWO], ['send', 'Tudo bem?']]],
  ['a Return after it, where the line break stayed', { app: 'WhatsApp', title: 'Ana', keeps: true }, '', [[type(TWO), key('return')]], [['send', TWO], ['send', TWO]]],
  ['a Return in the next call asks again', { app: 'WhatsApp', title: 'Ana', keeps: true }, '', [[type(TWO)], [key('return')]], [['send', TWO], ['send', TWO]]],
  ['a Send after it asks again', { app: 'WhatsApp', title: 'Ana', focus: 1, then: 1 }, '', [[type(TWO), { do: 'click_text', text: 'Enviar' }]], [['send', TWO], ['send', 'Tudo bem?']]],
  ['a chat in a browser, by its title', { app: 'Google Chrome', title: '(2) WhatsApp - Ana' }, 'browser', [[fill(TWO)]], [['send', TWO]]],
  ['a chat in a browser, by its address', { app: 'Google Chrome', title: 'Ana', url: 'https://chat.google.com/dm/1' }, '', [[fill(TWO)]], [['send', TWO]]],
  ['a browser whose page nothing names', { app: 'Safari' }, 'Safari', [[fill(TWO)]], [['other', TWO]]],
  ['a browser after another tab', { app: 'Safari', title: 'Loja' }, 'Safari', [[key('ctrl+tab'), type(TWO)]], [['other', TWO]]],
  ...['Terminal', 'iTerm2', 'Warp', 'Ghostty', 'kitty', 'Alacritty', 'WezTerm', 'Hyper', 'konsole', 'gnome-terminal', 'Windows PowerShell', 'cmd'].map((app) => [`a command in ${app}`, { app, title: 'x' }, app, [[type('ls\n')]], [['other', 'ls\n']], app !== 'Terminal']),
  ['a terminal in a code editor', { app: 'Code', title: 'Terminal — projeto' }, 'Code', ['read', [type('ls\n')]], [['other', 'ls\n']]],
  ['a terminal in a code editor, not read before', { app: 'Cursor', title: 'zsh — projeto' }, 'Cursor', [[type('ls\n')]], [['other', 'ls\n']]],
  // and where it's only a new line
  ['TextEdit', { app: 'TextEdit', title: 'Mail para Ana' }, 'TextEdit', [[type(TWO)]], []],
  ['TextEdit in front', { app: 'TextEdit', title: 'WhatsApp.txt' }, '', [[type(TWO)]], []],
  ['Notes', { app: 'Notas', title: 'Ideias' }, 'Notas', [[type(TWO), fill(TWO)]], []],
  ['a code editor', { app: 'Code', title: 'mail.ts — projeto' }, 'Code', ['read', [type('a\nb')]], []],
  ['a code editor, not read before', { app: 'Cursor', title: 'mail.ts — projeto' }, 'Cursor', [[type('a\nb')]], []],
  ['a form on a web page', { app: 'Safari', title: 'Contato — Loja' }, 'Safari', [[fill(TWO)]], []],
  ['one line in a chat', { app: 'WhatsApp', title: 'Ana' }, '', [[type('Oi, Ana!')]], []],
  // 2. Tab, then Space or Return, on something nobody can name
  ['Tab, Space', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('tab'), key('space')]], [['other', 'Space']]],
  ['Shift+Tab, Return', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('shift+tab'), key('return')]], [['other', 'Enter']]],
  ['text, Tab, Space', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[fill('Ana'), key('tab'), key('space')]], [['other', 'Space']]],
  ['Tab, then a typed space', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('tab'), type(' ')]], [['other', 'Space']]],
  ['Tab, then Space in the next call, on a button with no name', { app: 'Safari', title: 'Contato', then: 3 }, 'Safari', [[key('tab')], [key('space')]], [['other', 'Space']]],
  ['Tab, then Space in the next call, on Enviar', { app: 'Safari', title: 'Contato', then: 2 }, 'Safari', [[key('tab')], [key('space')]], [['send', 'Enviar']]],
  ['the focus put on a button with no name', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', ['read', [{ do: 'focus', id: 3 }, key('space')]], [['other', 'Space']]],
  ['text, then the focus on Enviar and Space', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', ['read', [type('oi'), { do: 'focus', id: 2 }, key('space')]], [['send', 'Enviar']]],
  // and filling in a form
  ['Tab from field to field', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('tab'), type('Ana Souza'), key('tab'), type('São Paulo'), key('tab')]], []],
  ['Space after text', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('tab'), type('Ana'), key('space'), type('Souza')]], []],
  ['Tab, then Space in the next call, on Cancelar', { app: 'Safari', title: 'Contato', then: 4 }, 'Safari', [[key('tab')], [key('space')]], []],
  ['Tab, then Space in the next call, in a field', { app: 'Safari', title: 'Contato', then: 1 }, 'Safari', [[key('tab')], [key('space')]], []],
  ['Tab, Space in a shop, by its title: each asks', { app: 'Safari', title: 'Loja', then: 1 }, 'Safari', [[key('tab'), key('space')]], [['other', 'Space'], ['other', 'Tab']]],
  ['Tab and Space in a text editor', { app: 'TextEdit', title: 'x' }, 'TextEdit', [[key('tab'), key('space')]], []],
  // 3. Delete in a browser
  ...['Safari', 'Google Chrome', 'Microsoft Edge', 'Firefox', 'Arc', 'Brave Browser', 'Opera', 'Vivaldi'].map((app) => [`Delete in ${app}`, { app, title: 'Arquivos' }, app, [[key('delete')]], [['delete', 'Delete']], app !== 'Safari']),
  ['Backspace in the browser in front', { app: 'Google Chrome', title: 'Arquivos' }, '', [[key('backspace')]], [['delete', 'Delete']]],
  ['Backspace after typing', { app: 'Safari', title: 'Contato' }, 'Safari', [[fill('Anaa'), key('backspace')]], []],
  ['Backspace after typing in the call before', { app: 'Safari', title: 'Contato' }, 'Safari', [[fill('Anaa')], [key('backspace')]], []],
  ['Backspace in a text editor', { app: 'TextEdit', title: 'x' }, 'TextEdit', [[key('backspace')]], []],
];

const model = await scriptedModel();
try {
  for (const skipAllow of [true, false]) {
    const s = await sidecar({ settings: { allowActions: true, skipAllow }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file } });
    await ready(s, model.baseUrl);
    let k = 0;
    // The calls in one request; each card is answered with `answer`. Returns the cards, and what ran before the first.
    const turn = async (what, sc, calls, answer) => {
      const marker = `t${skipAllow}${++k}`, from = s.out.length, before = plans().length, cards = [];
      fs.writeFileSync(scene, JSON.stringify({ win: 100 + k, ...sc, from: before }));
      calls.forEach(([tool, args], i) => model.queue(marker + '>'.repeat(i), tool, args));
      s.send({ type: 'voice', text: `please [[${marker}]]` });
      let seen = from, early = null;
      for (;;) {
        const m = await s.next((x) => isAsk(x) || isDone(x), `${what} asking or finishing`, seen, 30000);
        if (isDone(m)) break;
        early ??= plans().length - before;
        seen = s.out.indexOf(m) + 1;
        // A click right after Balu's own is ignored and the card comes back (sidekick.mjs handsHeld): click again.
        if (cards.at(-1)?.id === m.msg.id) await settle(100); else cards.push(m.msg);
        s.send({ type: 'answer', id: m.msg.id, text: answer, via: 'click', from: 'overlay', nonce: m.msg.review?.nonce });
      }
      return { cards, early, ran: plans().slice(before), result: model.resultFor(marker + '>'.repeat(calls.length - 1)) ?? '' };
    };
    const on = `Skip Allow ${skipAllow ? 'on' : 'off'}`;
    for (const [what, sc, target, calls, want, once] of CASES) {
      if (once && !skipAllow) continue; // the names of the apps don't depend on the setting
      const acts = calls.filter((c) => c !== 'read'), steps = acts.flat().map((x) => x.do);
      const list = calls.map((c) => (c === 'read' ? ['read_window', target ? { target } : {}] : ['act_in_app', { ...(target ? { target } : {}), steps: c }]));
      await check(`${on}: ${what}`, async () => {
        const yes = await turn(what, sc, list, 'yes');
        assert.deepEqual(yes.cards.map((c) => [c.review?.kind, c.review?.target ?? c.review?.text]), want.map(([kind, x], i) => [kind, yes.cards[i]?.review?.target ? (IS_TEXT.test(x) ? yes.cards[i].review.target : x) : x]));
        // A Return or Send after the text shows that text too.
        want.forEach(([, x], i) => { if (IS_TEXT.test(x)) assert.equal(yes.cards[i].review.text, x); });
        assert.deepEqual(yes.ran.flat().map((x) => x.do), steps, yes.result);
        if (!want.length) return;
        const no = await turn(what, sc, list, null);
        const first = acts.flat().findIndex(submits);
        assert.ok(no.ran.flat().length <= first && !no.ran.flat().some(submits), 'nothing that sends, runs or presses ran before the card');
        assert.deepEqual(no.ran.flat().map((x) => x.do), steps.slice(0, no.ran.flat().length));
        assert.equal(no.ran.length, no.early, 'a no never types or presses');
        assert.match(no.result, /said no/);
      });
    }
    await check(`${on}: only a click on the card counts`, async () => {
      fs.writeFileSync(scene, JSON.stringify({ app: 'WhatsApp', title: 'Ana' }));
      const from = s.out.length, before = plans().length;
      model.queue(`c${skipAllow}`, 'act_in_app', { steps: [type(TWO)] });
      s.send({ type: 'voice', text: `please [[c${skipAllow}]]` });
      const ask = await s.next(isAsk, 'the card', from, 30000);
      assert.match(ask.msg.review.risk, /works like Enter/);
      s.send({ type: 'answer', id: ask.msg.id, text: 'yes' });
      await s.next(isDone, 'the reply', from, 30000);
      assert.equal(plans().length, before, 'a typed yes is a no');
    });
    // The other tool that types: draw's type mark.
    for (const [what, sc, target, want] of [['draw types in a chat', { app: 'WhatsApp', title: 'Ana' }, 'WhatsApp', 1], ['draw types in a text editor', { app: 'TextEdit', title: 'x' }, 'TextEdit', 0]]) {
      await check(`${on}: ${what}`, async () => {
        const draw = [['draw', { target, beats: [{ say: 'Vou digitar.', marks: [{ kind: 'type', at: { text: 'Nome' }, text: TWO }] }] }]];
        const no = await turn(what, sc, draw, null);
        assert.equal(no.cards.length, want);
        assert.equal(no.ran.length, want ? 0 : 1, no.result);
        if (want) assert.equal(no.cards[0].review.text, TWO);
      });
    }
    s.child.kill();
  }
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('typed-keys tests: passed');
process.exit(0);
