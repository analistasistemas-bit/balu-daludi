// "Skip Allow prompts" on: what still asks (security fix). Case 2: removing a connection. Case 3: a connected app's tool
// runs with no card only when its name says a plain step (read, create or change something common) and nothing in the
// name, the server's marks or the arguments could delete, send, pay or run anything; in doubt it asks. Case 4: a
// background agent's plain ask is never answered yes by itself. Also: keys that delete, a focused risky button pressed
// with a key, and removing a routine. The names are the ones real servers use (Gmail, Calendar, Drive, Notion…).
// First on the tools alone, then end to end: the real sidecar, a scripted model and a fake MCP server on 127.0.0.1.
// No network. Run: JARVIS_LANG=en node test/skipallow-connections.test.mjs
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-skipconn-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const { fakeHands, isAsk, isDone, killAll, ready, scriptedModel, sidecar } = await import('./scriptedmodel.mjs');
const hands = fakeHands(TMP);
process.env.JARVIS_HANDS = hands.file;
const { startFakeMcp } = await import('./fakemcpserver.mjs');
const { createMcpTools } = await import('../mcp.mjs');
const { createConnections } = await import('../composio.mjs');
const { checkLink, checkMcpCall, checkOpen, checkRead, checkWrite, isYes } = await import('../safety.mjs');
const { createAgents } = await import('../agents.mjs');
const { createTools } = await import('../tools.mjs');
const J = await import('../jobs.mjs');

const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); } };
const RO = { readOnlyHint: true };

// ---------- the lists ----------
// Plain steps, [server, tool, args]: these must not start asking, or Skip Allow prompts would be useless.
const SIMPLE = [
  ['gmail', 'search_emails', { query: 'from:ana newer_than:7d', maxResults: 10 }], ['gmail', 'read_email', { messageId: '18c' }], ['gmail', 'list_email_labels', {}],
  ['gmail', 'draft_email', { to: ['ana@example.com'], subject: 'Hi', body: 'See you' }], ['gmail', 'create_draft', { to: 'ana@example.com', body: 'x' }], ['gmail', 'gmail_search_messages', { q: 'is:unread' }],
  ['gmail', 'modify_email', { messageId: '18c', addLabelIds: ['STARRED'], removeLabelIds: ['INBOX'] }], ['gmail', 'create_label', { name: 'Trips' }], ['gmail', 'get_thread', { id: '1' }],
  ['calendar', 'list-calendars', {}], ['calendar', 'list-events', { calendarId: 'primary', timeMin: '2026-01-01', showDeleted: true }], ['calendar', 'get-event', { eventId: '1' }],
  ['calendar', 'create-event', { summary: 'Dentist', start: '2026-01-05T10:00', sendUpdates: 'none' }], ['calendar', 'update-event', { eventId: '1', summary: 'Dentist, 2nd floor' }], ['calendar', 'google_calendar_find_events', {}],
  ['drive', 'gdrive_search', { query: 'budget' }], ['drive', 'list_files', { includeTrashed: false }], ['drive', 'readFile', { fileId: '1' }], ['drive', 'create_folder', { name: 'Trips' }], ['drive', 'rename_file', { id: '1', name: 'b' }], ['drive', 'move_file', { id: '1', addParents: 'a', removeParents: 'b' }], ['drive', 'upload_file', { path: '/tmp/a.txt' }],
  ['docs', 'google_docs_get_document', { id: '1' }], ['docs', 'create_document', { title: 'Plan' }], ['docs', 'append_text', { id: '1', text: 'delete this later, or send it' }], ['docs', 'replace_text', { id: '1', find: 'a', replace: 'b' }],
  ['sheets', 'get_sheet_data', { range: 'A1:B2' }], ['sheets', 'update_cells', { range: 'A1', values: [['paid', 'deleted']] }], ['sheets', 'append_rows', { rows: [['x']] }], ['sheets', 'batch_update_cells', { data: [{ range: 'A1', values: [[1]] }] }], ['sheets', 'create_spreadsheet', { title: 'Budget' }], ['sheets', 'list_sheets', {}],
  ['notion', 'API-retrieve-a-page', { page_id: '1' }], ['notion', 'API-patch-page', { page_id: '1', properties: { Name: { title: 'Trips' } } }], ['notion', 'API-get-block-children', { block_id: '1' }], ['notion', 'notion-search', { query: 'trips' }], ['notion', 'notion-create-pages', { pages: [{ title: 'a' }] }], ['notion', 'notion-update-page', { page_id: '1' }], ['notion', 'notion-fetch', { id: '1' }],
  ['trello', 'get_lists', {}], ['trello', 'get_cards_by_list_id', { listId: '1' }], ['trello', 'add_card_to_list', { listId: '1', name: 'Buy milk' }], ['trello', 'move_card', { cardId: '1', listId: '2' }], ['trello', 'update_card_details', { cardId: '1', description: 'x' }], ['trello', 'add_checklist_item', { text: 'x' }],
  ['slack', 'slack_list_channels', { types: 'public_channel' }], ['slack', 'slack_get_channel_history', { channel_id: 'C1' }], ['slack', 'slack_get_users', {}], ['slack', 'slack_add_reaction', { reaction: 'thumbsup' }], ['slack', 'channels_list', {}],
  ['github', 'get_pull_request', { number: 1 }], ['github', 'create_pull_request', { title: 'Fix', draft: false }], ['github', 'list_issues', { state: 'closed' }], ['github', 'create_issue', { title: 'Bug', labels: ['bug'] }], ['github', 'search_code', { q: 'x' }], ['github', 'create_branch', { branch: 'a' }],
  ['todoist', 'todoist_create_task', { content: 'Send the invoice' }], ['linear', 'list_my_issues', {}], ['linear', 'update_issue', { id: '1', state: 'In Progress' }], ['acme', 'acme_list_items', {}], ['files', 'create_directory', { path: '/tmp/x' }],
  // folders: reading the deleted items, and moving anywhere else
  ['outlook', 'list_messages', { folder: 'Itens Excluídos' }], ['outlook', 'list_messages', { folderId: 'deleteditems' }], ['gmail', 'search_emails', { query: 'x', folder: 'Lixeira' }], ['gmail', 'read_email', { mailbox: 'Lixo' }, RO], ['outlook', 'move_mail_item', { id: '1', destinationId: 'archive' }], ['drive', 'move_file', { id: '1', folder: 'Documentos' }],
  ...['Lixeira nova coleta', '/Lixeira nova coleta', 'Projetos/Lixeira nova coleta', 'lixo.txt', '/docs/lixo.txt', 'docs/trash-list.md', '/usr/local/bin', 'Projetos/Eliminados 2026'].map((f) => ['drive', 'move_file', { id: '1', folder: f }]),
  ['drive', 'move_file', { source: '/Lixeira/a.pdf', destination: '/docs/a.pdf' }], ['notion', 'create_page', { title: 'Separar papel/lixo' }], ['docs', 'append_text', { id: '1', text: 'jogar isto na lixeira' }],
  // ads: reading them, and a change that leaves them clearly paused or a draft; words that only hold "ad"
  ['ads', 'get_ad', { id: '1' }], ['ads', 'list_campaigns', { status: 'ACTIVE' }], ['ads', 'get_ads_report', {}], ['ads', 'get_campaign_insights', { status: 'ACTIVE' }], ['meta', 'create_ads_report', { level: 'ad' }], ['meta', 'read_ad_insights', {}, RO],
  ['meta', 'create_ad', { name: 'x', status: 'PAUSED' }], ['meta', 'create-ad', { ad: { name: 'x', status: 'paused' } }], ['meta', 'createAdSet', { name: 'x', status: 'DRAFT' }], ['meta', 'update_ad', { id: '1', status: 'pausado' }], ['meta', 'create_ads', { ads: [{ status: 'PAUSED' }, { status: 'DRAFT' }] }], ['meta', 'create_ad', { data: { name: 'x', status: 'PAUSED' } }], ['meta', 'create_ad', { paused: true }],
  ['acme', 'add_note', { title: 'x' }], ['acme', 'upload_photo', { path: 'a' }], ['acme', 'update_address', { street: 'x' }], ['acme', 'update_heading', { text: 'x' }], ['acme', 'create_download_folder', { name: 'x' }], ['acme', 'create_ad_hoc_note', { text: 'x' }], ['acme', 'update_task', { status: 'active' }],
  ['db', 'read_query', { query: 'select 1' }, RO], ['notion', 'query_database', { id: '1' }, RO],
  // money: only looked up, or a word that only holds one, or in a text
  ['bank', 'list_payment_links', {}, RO], ['shop', 'search_products', { max_price: 50, currency: 'BRL' }], ['shop', 'get_price', { id: '1' }], ['acme', 'get_balance', {}], ['acme', 'create_tooltip', { text: 'x' }], ['acme', 'update_payload', { payload: 'x' }],
  ['trello', 'update_card', { type: 'text', mode: 'light', name: 'Pagar o boleto, R$ 120,00' }], ['docs', 'create_document', { title: 'Payment plan', content: 'Total amount: 10' }],
];
// Risky or unknown: always asks, [tool, args, annotations].
const ASKS = [
  // money, in the name or in a field however deep
  ['createPIXCharge'], ['create_paymentLink'], ['criar_pix'], ['create_deposit'], ['add_to_wallet'], ['update_budget'], ['create_row', { fields: [{ data: { 'Preço': 10 } }] }], ['create_item', { body: '{"unit_amount": 1200}' }],
  ['create_record', { fields: [{ name: 'amount', value: 10 }] }], ['create_link', { options: { mode: 'subscription' } }], ['add_item', { totalPrice: '10' }],
  // delete, send, pay (as before)
  ['delete_email'], ['send_email'], ['sendMessage'], ['pay_invoice'], ['move_to_trash'], ['trash_file'], ['untrash_file'], ['create_payment'], ['create_payment_intent'], ['create_comment'], ['post_message'], ['archive', {}, { destructiveHint: true }],
  // the app doesn't know what the name does
  ['sync_notes'], ['archive_card'], ['clear_range'], ['merge_pull_request'], ['close_issue'], ['approve_expense'], ['reset_workspace'], ['do_it'], ['magic'], ['push_files'], ['conversations_replies'], ['whoami'], ['x'], [''], ['ferramenta'],
  // a noun that looks like a plain step
  ['archive_list'], ['clear_list'], ['join_list'], ['empty_view'], ['start_new_instance'], ['approve_draft'],
  // runs anything
  ['run_query', { sql: 'select 1' }], ['execute'], ['execute_sql', { query: 'select 1' }], ['query', { sql: 'x' }], ['query_database', {}], ['sql'], ['eval'], ['run_script'], ['get_script'], ['call_tool'], ['make_api_call'], ['api_request'], ['make_request'], ['create_and_run_script'], ['invoke_function'], ['trigger_workflow'], ['update_shell'],
  ['execute_sql', { query: 'select 1' }, RO], ['run_command', {}, RO],
  // a risky verb in the middle, or joined on
  ['create_and_send_email'], ['get_and_delete_message'], ['update_or_delete_row'], ['list_then_purge'], ['create_event_and_invite'], ['getAndRemoveItem'], ['update_and_notify'], ['add_HTTPDelete'], ['create_draft_and_send'], ['updateDeletedItems'], ['fetch_and_archive'],
  // sends, shares, pays or gives access under a plain verb
  ['conversations_add_message'], ['add_comment'], ['create_message'], ['create_invitation'], ['add_member_to_channel'], ['update_permissions'], ['create_permission'], ['create_webhook'], ['create_api_token'], ['add_user'], ['set_password'], ['create_order'], ['create_subscription'], ['create_filter'], ['make_public'], ['create_release'], ['move_to_archive'], ['move_to_spam'], ['move_funds'], ['add_to_cart'], ['add_ssh_key'], ['create_schedule'], ['update_dns'], ['write_file'],
  // the server's word doesn't free a risky name
  ['delete_note', {}, RO], ['send_message', {}, RO], ['sync_notes', {}, RO], ['archive_list', {}, RO], ['get_and_delete', {}, RO],
  // look-alike letters
  ['update_d\u0435lete'],
  // the arguments say more than the name
  ['update_file', { id: '1', delete: true }], ['update_file', { id: '1', trashed: true }], ['update_page', { archived: true }], ['update_page', { in_trash: true }], ['update_item', { status: 'deleted' }], ['update_event', { status: 'cancelled' }], ['update_record', { action: 'delete' }], ['update_record', { method: 'DELETE' }],
  ['modify_email', { addLabelIds: ['TRASH'] }], ['modify_email', { addLabelIds: ['SPAM'] }], ['create_draft', { body: 'x', send: true }], ['create_draft', { body: 'x', send_now: 'true' }], ['create_event', { summary: 'x', attendees: [{ email: 'ana@example.com' }] }], ['create_event', { summary: 'x', sendUpdates: 'all' }],
  ['update_event', { sendNotifications: true }], ['create_task', { notify: true }], ['create_task', { notify_users: ['ana'] }], ['create_page', { publish: true }], ['update_page', { status: 'published' }], ['update_file', { permanent: 1 }], ['update_file', { visibility: 'public' }], ['create_page', { public: true }],
  // moved to the deleted items, in Portuguese too
  ...['Trash', 'Lixeira', 'lixeira ', 'LIXO', 'Lixo', 'Itens Excluídos', 'Itens Excluidos', 'Itens Exclui\u0301dos', 'Itens Eliminados', 'Deleted Items', 'deleteditems', '[Gmail]/Lixeira', '[Gmail]/Trash', 'INBOX.Lixo',
    'Excluídos', 'excluidos', 'Papelera', 'Eliminados', '/Lixeira', 'Lixeira/', 'Trash/', '/Trash/', 'INBOX.Trash', 'INBOX/Papelera', '[Gmail]/Papelera', '~/.Trash', 'Caixa/Lixeira'].map((f) => ['move_email', { messageId: '1', folder: f }]),
  ['move_file', { source: '/docs/a.pdf', destination: '/home/ana/.Trash/a.pdf' }], ['move_file', { id: '1', path: 'C:\\Lixeira\\' }],
  ['update_message', { id: '1', destination: { name: 'Lixeira' } }], ['move_mail_item', { id: '1', destinationId: 'deleteditems' }], ['modify_email', { addLabelIds: '["Lixeira"]' }], ['moveFile', { id: '1', parents: ['Lixo'] }],
  // ads, ad sets and campaigns cost money unless they are clearly paused or a draft
  ...['create_ad', 'create-ad', 'createAd', 'CreateAdSet', 'update_ad', 'update_adset', 'update_ad_set', 'update_ad_group', 'updateAdGroup', 'create_ads', 'meta_ads_create_ad', 'edit_ad', 'create_campaign', 'update_campaign', 'updateCampaign', 'create_anuncio'].flatMap((n) => [[n, { name: 'x', status: 'ACTIVE' }], [n, { name: 'x' }]]),
  ...[{ status: 'ENABLED' }, { status: 'ativo' }, { situacao: 'ativo' }, { is_active: true }, { isActive: 'true' }, { status: 'WHATEVER' }, { status: null }, { status: '' }, { status: 3 }, { status: ['PAUSED'] }, { status: 'NOT_PAUSED' }, { status: 'PAUSED', is_active: true }, { paused: false }, { campaign: { status: 'PAUSED' }, ad: { status: 'ACTIVE' } }, { campaign: { status: 'PAUSED' }, ad: { name: 'x' } },
    { ads: [{ status: 'PAUSED' }, { status: 'ACTIVE' }] }, { ads: [{ status: 'PAUSED' }, { name: 'x' }] }, { ads: [] }, { previous_status: 'PAUSED' }, { image: { status: 'DRAFT' } }, { ad: '{"status":"ACTIVE"}' }].map((a) => ['create_ad', a]),
  ['get_or_create_ad', { name: 'x' }], ['create_ad_and_report', { name: 'x' }], ['create_ad', { status: 'ACTIVE' }, RO],
  ['batch_update_sheet', { requests: [{ deleteSheet: { sheetId: 1 } }] }], ['batch_update_sheet', { requests: '[{"deleteSheet":{"sheetId":1}}]' }], ['create_file', { cc: 'ana@example.com' }], ['update_item', { a: { b: { c: { delete: 'yes' } } } }],
  ['list_files', { delete: true }], ['list_files', { delete: true }, RO], ['get_rows', { action: 'purge' }, RO], ['read_query', { query: 'DELETE FROM users' }, RO], ['read_query', { query: 'select 1; drop table users' }, RO],
];

const fakeMcp = (annotations) => ({ has: () => true, removed: [], ran: [], async remove(n) { this.removed.push(n); }, async tools() { return []; }, async tool(_, name) { return { name, annotations, execute: async (a) => { this.ran.push([name, a]); return 'ran'; } }; } });
const use = async ({ server = 'acme', tool, args = {}, annotations, skip = true }) => {
  const mcp = fakeMcp(annotations), asked = [];
  const T = Object.fromEntries(createMcpTools({ mcp, ask: async (o) => { asked.push(o); return null; }, isYes, checkCall: checkMcpCall, skipAllow: () => skip }).map((t) => [t.name, t]));
  await T.use_connection.execute({ server, tool, args: JSON.stringify(args) }).catch((e) => { if (!/said no/.test(e.message)) throw e; });
  return { asked, ran: mcp.ran.length };
};
await check(`case 3: ${SIMPLE.length} plain steps run with no card`, async () => {
  assert.ok(SIMPLE.length >= 40);
  const bad = [];
  for (const [server, tool, args, annotations] of SIMPLE) { const r = await use({ server, tool, args, annotations }); if (r.asked.length || r.ran !== 1) bad.push(`${server}: ${tool} ${JSON.stringify(args)}`); }
  assert.equal(bad.length, 0, `${bad.length} now ask:\n  ${bad.join('\n  ')}`);
});
await check(`case 3: ${ASKS.length} risky or unknown steps ask`, async () => {
  const bad = [];
  for (const [tool, args = {}, annotations] of ASKS) { const r = await use({ tool, args, annotations }); if (r.asked.length !== 1 || !r.asked[0].review || r.ran) bad.push(`${tool} ${JSON.stringify(args)}${annotations ? ` ${JSON.stringify(annotations)}` : ''}`); }
  assert.equal(bad.length, 0, `${bad.length} of ${ASKS.length} ran with no card:\n  ${bad.join('\n  ')}`);
});
await check('ads: what changes on an ads server asks too, whatever the tool is called', async () => {
  for (const server of ['meta-ads', 'google_ads', 'GoogleAds', 'facebookads']) assert.equal((await use({ server, tool: 'update_budget', args: { id: '1', amount: 500 } })).asked.length, 1, server);
  assert.equal((await use({ server: 'meta-ads', tool: 'get_insights' })).asked.length, 0);
});
await check('Composio: the deleted items and ads ask, reading them does not', async () => {
  const gate = createConnections({ mcp: { has: () => true, status: () => [] }, config: () => ({}), save: async () => {}, emit: () => {}, openUrl: () => {} }).gate;
  const run = async (tool, args, skip = true) => {
    const mcp = fakeMcp(), asked = [];
    const T = Object.fromEntries(createMcpTools({ mcp, ask: async (o) => { asked.push(o); return null; }, isYes, checkCall: checkMcpCall, skipAllow: () => skip, gate }).map((t) => [t.name, t]));
    await T.use_connection.execute({ server: 'composio', tool, args: JSON.stringify(args) }).catch((e) => { if (!/said no/.test(e.message)) throw e; });
    return [asked.length, mcp.ran.length];
  };
  const batch = (tool_slug, args) => ['COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug, arguments: args }] }];
  for (const skip of [true, false]) {
    for (const [t, a] of [['OUTLOOK_MOVE_MESSAGE', { destination_id: 'deleteditems' }], ['OUTLOOK_MOVE_MESSAGE', { folder: 'Itens Excluídos' }], ['GMAIL_ADD_LABEL_TO_EMAIL', { add_label_ids: ['Lixeira'] }], ['METAADS_CREATE_AD', { status: 'ACTIVE' }], ['METAADS_UPDATE_CAMPAIGN', { name: 'x' }], ['GOOGLEADS_CREATE_CAMPAIGN', { status: 'ENABLED' }]]) {
      assert.deepEqual(await run(t, a, skip), [1, 0], `${t} ${skip}`);
      assert.deepEqual(await run(...batch(t, a), skip), [1, 0], `${t} in a batch ${skip}`);
    }
    for (const [t, a] of [['OUTLOOK_LIST_MESSAGES', { folder: 'Itens Excluídos' }], ['GMAIL_FETCH_EMAILS', { label_ids: ['TRASH'] }], ['METAADS_GET_INSIGHTS', { status: 'ACTIVE' }]]) {
      assert.deepEqual(await run(t, a, skip), [0, 1], `${t} ${skip}`);
      assert.deepEqual(await run(...batch(t, a), skip), [0, 1], `${t} in a batch ${skip}`);
    }
  }
});
await check('a very long tool name is judged at once', async () => {
  const t = Date.now();
  checkMcpCall({ name: `create_${'a_'.repeat(45)}b` });
  assert.ok(Date.now() - t < 1000, `took ${Date.now() - t} ms`);
});
await check('case 3: Skip Allow prompts off, a plain change still asks', async () => {
  assert.equal((await use({ tool: 'create_page', skip: false })).asked.length, 1);
  assert.equal((await use({ tool: 'list_pages', annotations: RO, skip: false })).asked.length, 0, 'and a read-only one never did');
});

// ---------- case 2: removing a connection ----------
await check('case 2: remove_connection always asks', async () => {
  const mcp = fakeMcp(), asked = [], answers = [null, 'yes'];
  const T = Object.fromEntries(createMcpTools({ mcp, ask: async (o) => { asked.push(o); return answers.shift(); }, isYes, checkCall: checkMcpCall, skipAllow: () => true }).map((t) => [t.name, t]));
  await assert.rejects(T.remove_connection.execute({ name: 'notes' }), /said no; notes stays/);
  assert.equal(mcp.removed.length, 0);
  assert.equal(asked[0].review.kind, 'delete');
  assert.equal(await T.remove_connection.execute({ name: 'notes' }), 'Removed notes.');
  assert.equal(asked.length, 2);
});

// ---------- case 4: a background agent's plain ask ----------
await check('case 4: an agent\'s plain ask waits for them', async () => {
  const c = new EventEmitter(), sent = [];
  Object.assign(c, { connected: true, send: (m) => sent.push(m), kill: (sig) => setImmediate(() => c.emit('close', null, sig)) });
  const events = [];
  const mgr = createAgents({ fork: () => c, ui: (m) => events.push(m), root: path.join(TMP, 'Agents'), userName: 'Ken', runner: '/x/agentrun.mjs', safety: { checkRead, checkWrite, checkOpen, checkLink }, home: TMP, now: () => Date.now(),
    config: { model: async () => ({ provider: 'anthropic', model: 'm1', route: 'api' }), creds: async () => ({}), allowActions: () => true, skipAllow: () => true, open: async () => {}, reveal: async () => {}, review: async () => false } });
  const a = await mgr.start({ type: 'organizer', title: 'Tidy', brief: 'Tidy.' });
  try {
    c.emit('message', { t: 'ask', id: 1, question: 'Empty the folder?' });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(sent.filter((m) => m.t === 'reply'), [], 'not answered yes by itself');
    assert.equal(mgr.get(a.id).state, 'waiting');
    assert.equal(mgr.answer(a.id, true), true, 'their yes on its row still works');
    assert.deepEqual(sent.at(-1), { t: 'reply', id: 1, value: true });
  } finally { mgr.stop(a.id); mgr.stopAll(); }
});

// ---------- the audit: keys that delete, a focused risky button, removing a routine ----------
const toolbox = ({ answers = [], jobs = null } = {}) => {
  const asked = [], noop = () => {};
  const { tools } = createTools({ allowActions: () => true, skipAllow: () => true, ui: noop, ask: async (o) => { asked.push(o); return answers.shift() ?? null; }, askShell: async () => ({ ok: false }), openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Ken', workdir: TMP, ...(jobs ? { jobs } : {}) });
  return { asked, run: (n, args) => tools.find((t) => t.name === n).execute(args, { toolCallId: 't' }) };
};
const acts = () => hands.calls().filter((c) => c[0] === 'act').length;
await check('keys that delete ask', async () => {
  for (const [app, key] of [['Finder', 'cmd+delete'], ['Finder', 'Cmd + Backspace'], ['Finder', 'cmd+shift+backspace'], ['Finder', 'cmd+option+delete'], ['Explorer', 'shift+delete'], ['Mail', 'delete'], ['WhatsApp', 'backspace'], ['Finder', 'forwarddelete'], ['Photos', 'del']]) {
    const t = toolbox(), n = acts();
    await assert.rejects(t.run('act_in_app', { target: app, steps: [{ do: 'key', key }] }), /said no/, `${key} in ${app}`);
    assert.equal(t.asked[0].review.kind, 'delete');
    assert.equal(acts(), n, 'nothing ran');
  }
});
await check('editing keys do not ask', async () => {
  const t = toolbox();
  await t.run('act_in_app', { target: 'TextEdit', steps: [{ do: 'key', key: 'cmd+a' }, { do: 'key', key: 'delete' }, { do: 'type', text: 'hi' }, { do: 'key', key: 'backspace' }, { do: 'key', key: 'cmd+c' }, { do: 'key', key: 'space' }] });
  await t.run('act_in_app', { target: 'Mail', steps: [{ do: 'fill', field: 'Message', text: 'hi' }, { do: 'key', key: 'backspace' }] });
  assert.equal(t.asked.length, 0);
});
await check('a focused risky button pressed with a key asks', async () => {
  const t = toolbox(), n = acts();
  await t.run('read_window', { target: 'front' });
  await assert.rejects(t.run('act_in_app', { target: 'front', steps: [{ do: 'focus', id: 1 }, { do: 'key', key: 'space' }] }), /said no/);
  assert.equal(t.asked[0].review.kind, 'send', 'the button is Send');
  assert.equal(acts(), n);
});
await check('removing a routine asks', async () => {
  const j = await J.addJob({ title: 'Tech news', brief: 'Sum up the news.', due: 'in 2h', repeat: 'daily' });
  const jobs = { changed: () => {}, run: async () => ({ id: 'a1' }) };
  const t = toolbox({ jobs, answers: [null, 'yes'] });
  await assert.rejects(t.run('update_job', { id: j.id, action: 'remove' }), /said no/);
  assert.ok(J.getJob(j.id), 'still there');
  assert.equal(t.asked[0].review.kind, 'delete');
  assert.equal(t.asked[0].review.target, 'Tech news');
  await t.run('update_job', { id: j.id, action: 'pause' });
  assert.equal(t.asked.length, 1, 'pausing is not removing');
  assert.match(await t.run('update_job', { id: j.id, action: 'remove' }), /Removed the job/);
  assert.equal(J.getJob(j.id) ?? null, null);
});

// ---------- end to end: the real sidecar with Skip Allow prompts on, and a fake MCP server ----------
const tool = (name, annotations) => ({ name, description: name, inputSchema: { type: 'object', properties: {} }, ...(annotations ? { annotations } : {}) });
const model = await scriptedModel();
const server = await startFakeMcp({ tools: [tool('create_page'), tool('list_pages'), tool('update_page'), tool('sync_everything'), tool('execute_sql'), tool('delete_page'), tool('create_and_send', RO)] });
const called = () => server.calls.filter((c) => c.method === 'tools/call').map((c) => c.params.name);
try {
  const s = await sidecar({ settings: { allowActions: true, skipAllow: true }, prefix: 'jarvis-skipconn-e2e-' });
  const file = path.join(s.home, 'data');
  const mcpFile = path.join(path.dirname(fs.readdirSync(file, { recursive: true }).map((f) => path.join(file, f)).find((f) => f.endsWith('settings.json'))), 'mcp.json');
  fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { notes: { url: server.url, enabled: true } } }));
  await ready(s, model.baseUrl);
  let k = 0;
  /** One request that makes the model call name(args): the ask (or null when it finished with none) and the result. answer: what's sent back. */
  const turn = async (name, args, answer = null) => {
    const marker = `m${++k}`, from = s.out.length;
    model.queue(marker, name, args);
    s.send({ type: 'voice', text: `please [[${marker}]]` });
    const first = await s.next((m) => isAsk(m) || isDone(m), `${name} asking or finishing`, from, 30000);
    const ask = isAsk(first) ? first.msg : null;
    if (ask) {
      s.send({ type: 'answer', id: ask.id, text: answer, via: 'click', from: 'overlay', nonce: ask.review?.nonce });
      await s.next(isDone, `the reply after ${name}`, from, 30000);
    }
    return { ask, result: model.resultFor(marker) ?? '' };
  };
  const conn = (t, args = {}) => ['use_connection', { server: 'notes', tool: t, args: JSON.stringify(args) }];
  await check('end to end: plain steps run with no card', async () => {
    for (const [t, args] of [['list_pages', {}], ['create_page', { title: 'Trips' }], ['update_page', { id: '1', title: 'Trip' }]]) {
      const n = called().length, r = await turn(...conn(t, args));
      assert.equal(r.ask, null, `${t} asked`);
      assert.deepEqual(called().slice(n), [t]);
    }
  });
  await check('end to end: risky and unknown steps show the card, and a no never reaches the server', async () => {
    const bad = [];
    for (const [t, args] of [['sync_everything', {}], ['execute_sql', { query: 'select 1' }], ['create_and_send', {}], ['update_page', { id: '1', archived: true }], ['delete_page', { id: '1' }]]) {
      const n = called().length, r = await turn(...conn(t, args));
      if (!r.ask?.review || called().length !== n || !/said no/.test(r.result)) bad.push(t);
    }
    assert.deepEqual(bad, [], `ran with no card: ${bad.join(', ')}`);
    const n = called().length, yes = await turn(...conn('sync_everything'), 'yes');
    assert.ok(yes.ask);
    assert.deepEqual(called().slice(n), ['sync_everything'], 'a click on Approve runs it');
  });
  await check('end to end: removing a connection shows the card', async () => {
    const no = await turn('remove_connection', { name: 'notes' });
    assert.ok(no.ask?.review, 'no card');
    assert.equal(no.ask.review.kind, 'delete');
    assert.ok(JSON.parse(fs.readFileSync(mcpFile, 'utf8')).mcpServers.notes, 'a no keeps it');
    const yes = await turn('remove_connection', { name: 'notes' }, 'yes');
    assert.match(yes.result, /Removed notes/);
  });
  s.child.kill();
} finally { killAll(); model.close(); await server.close(); }

assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('skipallow-connections tests: passed');
process.exit(0);
