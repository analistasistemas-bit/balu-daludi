// What the user reads about a step is always plain and in the app's language: a connected app's review card and action
// card say what it does from its kind and its app ("Enviar e-mail no Gmail"), never the tool's English name
// (GMAIL_SEND_EMAIL, "Send email"); a step that failed says why in one short plain line, never the tool's raw text
// (ENOENT, 401, JSON, a stack). Fakes only (no server, no network). Run: JARVIS_LANG=en node test/plain-text.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-plain-test-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const { $t, I18N } = await import('../i18n.mjs');
const { describeCall } = await import('../composio.mjs');
const { createMcpTools } = await import('../mcp.mjs');
const { checkMcpCall, fieldLabel, isYes, keyLabel, makeReview, mcpActionText } = await import('../safety.mjs');
const { toolErrorText } = await import('../errors.mjs');

const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';
const SLUG = /[A-Z]{3,}_[A-Z]|[a-z]+_[a-z]+/; // a tool's own name, GMAIL_SEND_EMAIL or send_message
const SRC = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ---------- 1. the card's words: from the kind and the app, in the app's language ----------
const CALLS = [
  ['GMAIL_SEND_EMAIL', { recipient_email: 'a@example.test', body: 'hi' }, 'Send an email in Gmail', 'Enviar e-mail no Gmail'],
  ['GMAIL_DELETE_MESSAGE', { message_id: 'm1' }, 'Delete something in Gmail', 'Apagar algo no Gmail'],
  ['GMAIL_MOVE_TO_TRASH', { message_id: 'm1' }, 'Delete something in Gmail', 'Apagar algo no Gmail'],
  ['SLACK_SENDS_A_MESSAGE_TO_A_SLACK_CHANNEL', { text: 'hi' }, 'Send a message in Slack', 'Enviar mensagem no Slack'],
  ['GMAIL_CREATE_EMAIL_DRAFT', {}, 'Create a draft in Gmail', 'Criar um rascunho no Gmail'],
  ['STRIPE_CREATE_PAYMENT_INTENT', { amount: 1 }, 'Make a payment in Stripe', 'Fazer pagamento no Stripe'],
  ['GOOGLECALENDAR_CREATE_EVENT', {}, 'Create an event in Google Calendar', 'Criar um evento no Google Calendar'],
  ['GOOGLESHEETS_BATCH_UPDATE', {}, 'Update something in Google Sheets', 'Atualizar algo no Google Sheets'],
  ['GMAIL_FETCH_EMAILS', {}, 'Look something up in Gmail', 'Consultar algo no Gmail'],
  ['NOTION_FROBNICATE_THING', {}, 'Change something in Notion', 'Alterar algo no Notion'], // an unknown verb
  ['COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: 'print(1)' }, 'Change something in Composio', 'Alterar algo no Composio'],
  [MULTI, { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {} }, { tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} }] }, '2 steps in Gmail', '2 passos no Gmail'],
];
for (const [lang, col] of [['en', 2], ['pt-BR', 3]]) {
  I18N.set(lang);
  for (const c of CALLS) {
    const d = describeCall(c[0], c[1]);
    assert.equal(d.action, c[col], `${lang}: ${c[0]}`);
    assert.doesNotMatch(d.action, SLUG, `${lang}: no tool name on the card (${c[0]})`);
  }
  // a connected server that isn't Composio: its tool's name never reaches the card either
  assert.equal(mcpActionText('send_message', 'notes'), lang === 'en' ? 'Send a message in notes' : 'Enviar mensagem no notes');
  // What it creates, when its name says so plainly; in doubt, "something".
  for (const [name, en, pt] of [['create_comment', 'a comment', 'um comentário'], ['add_comment_to_issue', 'a comment', 'um comentário'], ['createIssueComment', 'a comment', 'um comentário'], ['post_comment', 'a comment', 'um comentário'], ['events_create', 'an event', 'um evento'],
    ['create_a_new_event', 'an event', 'um evento'], ['create_doc', 'a document', 'um documento'], ['create_document', 'a document', 'um documento'], ['new_task', 'a task', 'uma tarefa'], ['create_page_in_space', 'a page', 'uma página'], ['create_draft', 'a draft', 'um rascunho'],
    ['create_reminder', 'a reminder', 'um lembrete'], ['create_contact', 'a contact', 'um contato'], ['create_folder', 'a folder', 'uma pasta'], ['upload_file', 'a file', 'um arquivo'], ['create_issue', 'an issue', 'um registro'], ['create_record', 'a record', 'um registro'],
    ...['create_widget', 'create_event_type', 'create_page_template', 'create_or_update_file', 'add_contact_to_list', 'add_issue_to_project', 'create_pages', 'create_calendar', 'create_constructor', 'create'].map((n) => [n, 'something', 'algo'])]) {
    assert.equal(mcpActionText(name, 'trabalho'), lang === 'en' ? `Create ${en} in trabalho` : `Criar ${pt} no trabalho`, `${lang}: ${name}`);
  }
  assert.equal(mcpActionText('send_comment', 'notes'), lang === 'en' ? 'Send a message in notes' : 'Enviar mensagem no notes', 'a send stays a send');
  // A key's name on the card; what isn't a card about a key keeps its words.
  for (const [k, en, pt] of [['space', 'Space', 'Espaço'], ['return', 'Enter', 'Enter'], ['enter', 'Enter', 'Enter'], ['tab', 'Tab', 'Tab'], ['delete', 'Delete', 'Apagar'], ['backspace', 'Delete', 'Apagar'], ['escape', 'Esc', 'Esc'], ['up', 'Up Arrow', 'Seta para cima'],
    ['arrowdown', 'Down Arrow', 'Seta para baixo'], ['left', 'Left Arrow', 'Seta para a esquerda'], ['right', 'Right Arrow', 'Seta para a direita'], ['home', 'Home', 'Home'], ['end', 'End', 'End'], ['pageup', 'Page Up', 'Page Up'], ['page_down', 'Page Down', 'Page Down'],
    ['cmd+enter', 'Cmd+Enter', 'Cmd+Enter'], ['Cmd + Backspace', 'Cmd+Delete', 'Cmd+Apagar'], ['ctrl+shift+delete', 'Ctrl+Shift+Delete', 'Ctrl+Shift+Apagar'], ['cmd+a', 'Cmd+A', 'Cmd+A'], ['kp enter', 'kp enter', 'kp enter'], ['constructor', 'constructor', 'constructor'], ['cmd++', 'cmd++', 'cmd++']]) {
    const want = lang === 'en' ? en : pt, r = makeReview({ kind: 'other', action: $t`Press ${k}`, app: 'Safari', target: k, targetKind: 'item', text: 'space' });
    assert.deepEqual([keyLabel(k), r.action, r.target, r.text], [want, lang === 'en' ? `Press ${want}` : `Apertar ${want}`, want, 'space'], `${lang}: ${k}`);
    assert.equal(makeReview(r).action, r.action, 'made twice, the same');
  }
  assert.equal(makeReview({ action: 'Click "space"', target: 'space', targetKind: 'button' }).target, 'space', "a button's label stays");
  assert.equal(makeReview({ action: 'x', target: 'delete', targetKind: 'item' }).target, 'delete', "an item's name stays");
  assert.equal(mcpActionText('doSomethingOdd', 'notes'), lang === 'en' ? 'Change something in notes' : 'Alterar algo no notes');
}

// The review card the user sees, through the real tools: Composio's and a plain server's, in pt-BR.
{
  I18N.set('pt-BR');
  const fakeMcp = {
    has: () => true, status: () => [], secret: async () => null, tools: async () => [],
    tool: async (server, name) => ({ name, annotations: null, execute: async () => 'ok' }),
  };
  const asked = [];
  const gate = { hidden: () => false, blocked: () => null, alwaysAsk: () => false, reads: () => false, describe: (server, tool, args) => (server === 'composio' ? describeCall(tool, args) : null) };
  const T = Object.fromEntries(createMcpTools({ mcp: fakeMcp, ask: async (o) => { asked.push(o); return null; }, isYes, userName: 'Ken', checkCall: checkMcpCall, gate }).map((t) => [t.name, t]));
  await assert.rejects(T.use_connection.execute({ server: 'composio', tool: 'GMAIL_SEND_EMAIL', args: JSON.stringify({ recipient_email: 'a@example.test', body: 'oi' }) }), /said no/);
  await assert.rejects(T.use_connection.execute({ server: 'notes', tool: 'delete_note', args: JSON.stringify({ id: 'n1' }) }), /said no/);
  assert.deepEqual(asked.map((a) => [a.review.kind, a.review.action, a.review.app]), [['send', 'Enviar e-mail no Gmail', 'Gmail'], ['delete', 'Apagar algo no notes', 'notes']]);
}

// The fields of a call on its card: named in the app's language, the values and the call itself as they came.
{
  const FIELDS = [['subject', 'Subject', 'Assunto'], ['body', 'Body', 'Texto'], ['text', 'Text', 'Texto'], ['to', 'To', 'Para'], ['cc', 'Cc', 'Cc'], ['bcc', 'Bcc', 'Cco'], ['title', 'Title', 'Título'], ['message', 'Message', 'Mensagem'], ['channel', 'Channel', 'Canal'], ['date', 'Date', 'Data'],
    ['start', 'Start', 'Início'], ['end', 'End', 'Fim'], ['description', 'Description', 'Descrição'], ['comment', 'Comment', 'Comentário'], ['content', 'Content', 'Conteúdo'], ['Subject', 'Subject', 'Assunto'], ['thread_ts', 'thread_ts', 'thread_ts'], ['constructor', 'constructor', 'constructor']];
  const mine = 'Oi, Ana.\nsubject: isto é meu\nbody: isto também\nPress space, message: fim', head = 'body: subject: Re: cc';
  for (const [lang, col] of [['en', 1], ['pt-BR', 2]]) for (const mode of ['a yes', 'a no']) {
    I18N.set(lang);
    for (const f of FIELDS) assert.equal(fieldLabel(f[0]), f[col], `${lang}: ${f[0]}`);
    const asked = [], judged = [], ran = [];
    const mcp = { tool: async (server, name) => ({ name, annotations: null, execute: async (a) => { ran.push(JSON.stringify(a)); return 'ok'; } }) };
    const [use] = createMcpTools({ mcp, ask: async (o) => { asked.push(o.review); return mode === 'a yes' ? 'yes' : null; }, isYes, userName: 'Ken', checkCall: (c) => { judged.push(JSON.stringify(c.args)); return checkMcpCall(c); } }).filter((t) => t.name === 'use_connection');
    const call = (tool, args) => { const p = use.execute({ server: 'trabalho', tool, args: JSON.stringify(args) }, {}); return mode === 'a yes' ? p : assert.rejects(p, /said no/); };
    const mail = { to: 'ana@example.test', subject: head, cc: ['bia@example.test'], thread_ts: '1.2', body: mine }, only = { to: 'ana@example.test', body: mine };
    await call('send_email', mail);
    const L = (k) => FIELDS.find((f) => f[0] === k)[col];
    assert.equal(asked[0].text, `${L('subject')}: ${head}\n${L('cc')}: ["bia@example.test"]\nthread_ts: 1.2\n\n${L('body')}: ${mine}`, `${lang}: only the labels change`);
    assert.equal(asked[0].target, 'ana@example.test');
    await call('send_email', only);
    assert.equal(asked[1].text, mine, `${lang}: a message on its own is shown as written`);
    assert.deepEqual(judged, [mail, only].map((a) => JSON.stringify(a)), 'what is judged is the call as it came');
    assert.deepEqual(ran, mode === 'a yes' ? judged : [], 'and so is what runs, only after a yes');
  }
  I18N.set('pt-BR');
}

// The conversation's action card for a connection takes the same words (not "Used composio").
assert.match(SRC, /function connectionWhat\(args\) \{\n {2}try \{ return args\.server === COMPOSIO \? describeCall\(args\.tool, args\.args\)\.action : mcpActionText\(args\.tool, args\.server\); \} catch \{ return null; \}/);
assert.match(SRC, /const what = \(t\.name === 'use_connection' && t\.args\.tool \? connectionWhat\(t\.args\) : null\) \?\? \(failed \? d\[0\] : d\[1\]\);/);

// ---------- 2. a failed step's reason: plain words, in the app's language ----------
const STACK = 'TypeError: Cannot read properties of undefined (reading \'foo\')\n    at run (/app/tools.mjs:12:5)\n    at async Promise.all (index 0)';
const ERRORS = [
  ["ENOENT: no such file or directory, open '/Users/ken/notes.md'", "I couldn't find it.", 'Não encontrei.'],
  ['Error: 401 Unauthorized: {"error":"invalid_token"}', 'The connection needs you to sign in again in Connections.', 'Entre de novo na conta, em Conexões.'],
  ['HTTP 403 Forbidden', 'The connection needs you to sign in again in Connections.', 'Entre de novo na conta, em Conexões.'],
  ['Request timed out after 30000ms', "It didn't answer in time. Try again.", 'Não respondeu a tempo. Tente de novo.'],
  ['TypeError: fetch failed (ENOTFOUND api.example.test)', "It didn't answer in time. Try again.", 'Não respondeu a tempo. Tente de novo.'],
  ['{"successful":false,"error":"Rate limit exceeded","status":429}', 'It hit a usage limit. Try again later.', 'Bateu no limite de uso. Tente mais tarde.'],
  ['{"successful":false,"data":{},"error":"Something odd","log_id":"log_abc123"}', "It didn't work.", 'Não deu certo.'],
  [STACK, "It didn't work.", 'Não deu certo.'],
  ['Gmail is switched off in Connections, so its tools can\'t be used.', 'That app is switched off in Connections.', 'Esse app está desligado em Conexões.'],
  ['Blocked for safety: that path is private.', 'I blocked that for safety.', 'Bloqueei isso por segurança.'],
  ['', "It didn't work.", 'Não deu certo.'],
];
for (const [lang, col] of [['en', 1], ['pt-BR', 2]]) {
  I18N.set(lang);
  for (const e of ERRORS) {
    const line = toolErrorText(e[0], 'linux');
    assert.equal(line, e[col], `${lang}: ${e[0].slice(0, 40)}`);
    assert.doesNotMatch(line, /[{}[\]]|\b\d{3}\b|E[A-Z]{3,}|\bat \//, `${lang}: no JSON, code or stack (${e[0].slice(0, 40)})`);
  }
  // macOS: a permission it doesn't have says where to give it
  const mac = toolErrorText('execution error: Not authorized to send Apple events to Mail. (-1743)', 'darwin');
  assert.equal(mac, lang === 'en' ? "I'm not allowed to do that. Check the permission in System Settings." : 'Não tenho permissão. Confira nos Ajustes do Sistema.');
  assert.equal(toolErrorText('EACCES: permission denied, open /etc/x', 'linux'), lang === 'en' ? "I'm not allowed to do that." : 'Não tenho permissão para isso.');
}
I18N.set('en');

// The action card's reason goes through it; the raw text goes only to the log. The simple reasons stay as they were.
assert.match(SRC, /logLine\('action_error', \{ name, why: redact\(s\.slice\(0, 300\)\) \}\);\n {2}return toolErrorText\(s\);/);
for (const s of ["$t('Stopped before it finished.')", "$t(\"No answer on the review card in time, so it wasn't done.\")", "$t(\"You said no, so it wasn't done.\")"]) assert.ok(SRC.includes(s), s);
assert.doesNotMatch(SRC, /redact\(first\)/, 'the tool\'s first sentence is never the reason');

console.log('plain-text ok');
