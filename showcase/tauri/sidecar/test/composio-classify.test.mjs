// Connections, part B (v2.0 dashboard, composio.mjs): every Composio call is READ or CHANGE. A read (every app tool it
// runs named to fetch/get/list/search…, nothing that acts) runs with no card; anything else (a step that acts, an
// unknown word or shape, another meta tool) gets the review card, even with Allow prompts skipped, and the card says
// what it does and in which app, with the right kind. Fakes only (no server, no network). Run: JARVIS_LANG=en node test/composio-classify.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-classify-test-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const { COMPOSIO, callSteps, classifyCall, composioApp, createConnections, describeCall, slugKind } = await import('../composio.mjs');
const { createMcpTools } = await import('../mcp.mjs');
const { REVIEW_TIMED_OUT, checkMcpCall, isYes, mcpReviewKind } = await import('../safety.mjs');

const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';
const batch = (...slugs) => ({ tools: slugs.map((s) => ({ tool_slug: s, arguments: {} })) });

// ---------- the rule, by name ----------
for (const s of ['GMAIL_FETCH_EMAILS', 'GMAIL_LIST_THREADS', 'GMAIL_GET_PROFILE', 'GMAIL_LIST_DRAFTS', 'GOOGLECALENDAR_EVENTS_LIST', 'GOOGLECALENDAR_FIND_FREE_SLOTS',
  'GOOGLEDRIVE_FIND_FILE', 'GOOGLESHEETS_BATCH_GET', 'GOOGLESHEETS_LOOKUP_SPREADSHEET_ROW', 'GOOGLEDOCS_GET_DOCUMENT_BY_ID', 'YOUTUBE_SEARCH_YOU_TUBE',
  'GITHUB_GET_A_REPOSITORY', 'GITHUB_LIST_REPOSITORY_ISSUES', 'NOTION_QUERY_DATABASE', 'SLACK_RETRIEVE_CONVERSATION_INFO']) assert.equal(slugKind(s), 'read', s);
for (const s of ['GMAIL_SEND_EMAIL', 'GMAIL_REPLY_TO_THREAD', 'GMAIL_CREATE_EMAIL_DRAFT', 'GMAIL_MOVE_TO_TRASH', 'GMAIL_DELETE_MESSAGE', 'GMAIL_MARK_AS_READ',
  'GMAIL_ADD_LABEL_TO_EMAIL', 'GOOGLESHEETS_BATCH_UPDATE', 'GOOGLECALENDAR_CREATE_EVENT', 'GOOGLECALENDAR_QUICK_ADD', 'GITHUB_STAR_A_REPO', 'GITHUB_CREATE_AN_ISSUE',
  'SLACK_SENDS_A_MESSAGE_TO_A_SLACK_CHANNEL', 'STRIPE_PAY_INVOICE', 'STRIPE_CREATE_PAYMENT_INTENT', 'YOUTUBE_SUBSCRIBE_CHANNEL', 'GITHUB_CHECK_IF_STARRED',
  // a read word next to one that acts, an unknown verb, Composio's own tools, not a slug at all
  'GMAIL_FETCH_AND_DELETE_EMAILS', 'GMAIL_LIST_AND_FORWARD', 'GOOGLEDRIVE_EXPORT_FILE', 'COMPOSIO_SEARCH_SKILLS', 'COMPOSIO_REMOTE_WORKBENCH', 'GMAIL', 'gmail fetch', '', null, 42,
]) assert.equal(slugKind(s), 'change', String(s));

// ---------- a call: direct, a batch, an unknown shape ----------
assert.equal(classifyCall('GMAIL_FETCH_EMAILS', {}), 'read');
assert.equal(classifyCall('GMAIL_FETCH_EMAILS', {}, { destructiveHint: true }), 'change', 'a direct tool marked destructive');
assert.equal(classifyCall('GMAIL_SEND_EMAIL', {}, { readOnlyHint: true }), 'change', 'marked read-only but named to send');
assert.equal(classifyCall(MULTI, batch('GMAIL_FETCH_EMAILS', 'GITHUB_LIST_REPOSITORY_ISSUES')), 'read', 'a batch of reads');
assert.equal(classifyCall(MULTI, batch('GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL')), 'change', 'one step that acts');
assert.equal(classifyCall(MULTI, batch('GMAIL_FETCH_EMAILS'), { destructiveHint: true }), 'read', 'the meta tool\'s own mark says nothing about this call');
assert.equal(classifyCall(MULTI, { tools: [] }), 'change', 'an empty batch');
assert.equal(classifyCall(MULTI, {}), 'change');
assert.equal(classifyCall(MULTI, { tools: 'GMAIL_FETCH_EMAILS' }), 'change');
assert.equal(classifyCall(MULTI, { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {}, then: 'GMAIL_SEND_EMAIL' }] }), 'change', 'an unknown key in a step');
assert.equal(classifyCall(MULTI, { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: '{}' }] }), 'change', 'arguments not an object');
assert.equal(classifyCall(MULTI, { tools: [{ slug: 'GMAIL_FETCH_EMAILS' }] }), 'change');
assert.equal(classifyCall(MULTI, { tools: [null] }), 'change');
assert.equal(classifyCall('COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: 'run_composio_tool("GMAIL_FETCH_EMAILS", {})' }), 'change');
assert.equal(classifyCall('COMPOSIO_REMOTE_BASH_TOOL', { command: 'ls' }), 'change');
assert.equal(classifyCall('COMPOSIO_PROXY_EXECUTE', { toolkit_slug: 'gmail', method: 'GET', endpoint: '/x' }), 'change');
assert.equal(classifyCall('COMPOSIO_MANAGE_CONNECTIONS', { toolkits: ['gmail'] }), 'change', 'as before: it asks');
assert.equal(classifyCall('COMPOSIO_SEARCH_TOOLS', {}), null, 'the lookups keep their own rule');
assert.equal(classifyCall('COMPOSIO_GET_TOOL_SCHEMAS', {}), null);
assert.deepEqual(callSteps(MULTI, batch('GMAIL_FETCH_EMAILS')), [{ slug: 'GMAIL_FETCH_EMAILS', args: {} }]);

// ---------- the card: what, in which app, which kind ----------
assert.equal(mcpReviewKind('GMAIL_SEND_EMAIL'), 'send');
assert.equal(mcpReviewKind('GMAIL_REPLY_TO_THREAD'), 'send');
assert.equal(mcpReviewKind('SLACK_CHAT_POST_MESSAGE'), 'send');
assert.equal(mcpReviewKind('SLACK_SENDS_A_MESSAGE_TO_A_SLACK_CHANNEL'), 'send');
assert.equal(mcpReviewKind('GMAIL_CREATE_EMAIL_DRAFT'), 'send');
assert.equal(mcpReviewKind('OUTLOOK_CREATE_MESSAGE'), 'send');
assert.equal(mcpReviewKind('GMAIL_MOVE_TO_TRASH'), 'delete');
assert.equal(mcpReviewKind('GOOGLEDRIVE_DELETE_FILE'), 'delete');
assert.equal(mcpReviewKind('GMAIL_REMOVE_LABEL'), 'delete');
assert.equal(mcpReviewKind('STRIPE_PAY_INVOICE'), 'pay');
assert.equal(mcpReviewKind('STRIPE_CREATE_PAYMENT_INTENT'), 'pay');
assert.equal(mcpReviewKind('STRIPE_CREATE_CHARGE'), 'pay');
assert.equal(mcpReviewKind('GOOGLECALENDAR_CREATE_EVENT'), 'other');
assert.equal(mcpReviewKind('GITHUB_STAR_A_REPO'), 'other');
assert.equal(mcpReviewKind('create_issue'), 'other', 'a plain create stays other');

{
  const d = describeCall('GMAIL_SEND_EMAIL', { recipient_email: 'someone@example.test', body: 'hi' });
  assert.deepEqual([d.kind, d.action, d.app], ['send', 'Send an email in Gmail', 'Gmail']);
  const b = describeCall(MULTI, JSON.stringify(batch('GMAIL_FETCH_EMAILS', 'GITHUB_DELETE_A_REPOSITORY')));
  assert.deepEqual([b.kind, b.action, b.app], ['delete', '2 steps in Gmail, GitHub', 'Gmail, GitHub']);
  assert.equal(describeCall('GOOGLECALENDAR_CREATE_EVENT', {}).app, 'Google Calendar');
  assert.equal(describeCall('NOTION_CREATE_A_PAGE', {}).app, 'Notion', 'an app off the list: its toolkit, in words');
  assert.deepEqual([describeCall('COMPOSIO_REMOTE_WORKBENCH', {}).app, describeCall('COMPOSIO_REMOTE_WORKBENCH', {}).action], ['Composio', 'Change something in Composio']);
  assert.equal(describeCall('COMPOSIO_PROXY_EXECUTE', { toolkit_slug: 'github' }).app, 'GitHub');
  // the session log's app
  assert.equal(composioApp(MULTI, JSON.stringify(batch('GMAIL_FETCH_EMAILS'))), 'Gmail');
  assert.equal(composioApp('GITHUB_LIST_REPOSITORY_ISSUES', '{}'), 'GitHub');
  assert.equal(composioApp(MULTI, 'not json'), 'Composio');
  assert.equal(composioApp(undefined, undefined), 'Composio');
}

// ---------- the model's tools, with the real gate and a fake server ----------
{
  const ran = [];
  const ANN = { COMPOSIO_SEARCH_TOOLS: { readOnlyHint: true }, [MULTI]: { readOnlyHint: true } };
  const fakeMcp = {
    has: (n) => n === COMPOSIO, status: () => [], secret: async () => null,
    tool: async (server, name) => ({ name, annotations: (server === COMPOSIO ? ANN[name] : null) ?? null, execute: async (a) => { ran.push({ server, name, a }); return `ran ${name}`; } }),
    tools: async () => [],
  };
  const config = { composioOff: [], composioMore: [] };
  const c = createConnections({ mcp: fakeMcp, config: () => config, save: async () => {}, emit: () => {}, openUrl: () => {} });
  let asked = [];
  const answers = [];
  const make = (skip) => Object.fromEntries(createMcpTools({ mcp: fakeMcp, ask: async (o) => { asked.push(o); return answers.shift() ?? null; }, isYes, userName: 'Ken', checkCall: checkMcpCall, skipAllow: () => skip, gate: c.gate }).map((t) => [t.name, t]));
  const use = (T, tool, args, server = COMPOSIO) => T.use_connection.execute({ server, tool, args: JSON.stringify(args) });

  for (const skip of [false, true]) {
    const T = make(skip);
    // READ: no card, it runs (even unmarked, with prompts not skipped)
    asked = []; ran.length = 0;
    assert.match(await use(T, 'GMAIL_FETCH_EMAILS', { max_results: 5 }), /ran GMAIL_FETCH_EMAILS/);
    assert.match(await use(T, MULTI, batch('GMAIL_FETCH_EMAILS', 'GOOGLECALENDAR_EVENTS_LIST')), /ran COMPOSIO_MULTI/);
    assert.equal(asked.length, 0, `reads run with no card (skipAllow ${skip})`);
    assert.equal(ran.length, 2);

    // CHANGE: a card every time, prompts skipped or not; no answer or a no runs nothing
    for (const [tool, args, kind, app, action] of [
      ['GMAIL_SEND_EMAIL', { recipient_email: 'someone@example.test', subject: 'Hi', body: 'See you at 3' }, 'send', 'Gmail', 'Send an email in Gmail'],
      ['GMAIL_MOVE_TO_TRASH', { message_id: 'm1' }, 'delete', 'Gmail', 'Delete something in Gmail'],
      ['STRIPE_CREATE_PAYMENT_INTENT', { amount: 100 }, 'pay', 'Stripe', 'Make a payment in Stripe'],
      ['GITHUB_STAR_A_REPO', { owner: 'o', repo: 'r' }, 'other', 'GitHub', 'Update something in GitHub'],
      ['GMAIL_MARK_AS_READ', { message_id: 'm1' }, 'other', 'Gmail', 'Update something in Gmail'],
      [MULTI, batch('GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'), 'send', 'Gmail', '2 steps in Gmail'],
      [MULTI, { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {}, extra: 1 }] }, 'other', 'Composio', 'Change something in Composio'],
      ['COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: 'print(1)' }, 'other', 'Composio', 'Change something in Composio'],
    ]) {
      asked = []; ran.length = 0;
      answers.push(null);
      await assert.rejects(use(T, tool, args), /said no/, tool);
      answers.push(REVIEW_TIMED_OUT);
      await assert.rejects(use(T, tool, args), /didn't answer the review in time/, tool);
      assert.equal(ran.length, 0, `${tool}: nothing run without a yes`);
      assert.equal(asked.length, 2, `${tool}: a card each time (skipAllow ${skip})`);
      const r = asked[0].review;
      assert.deepEqual([r.kind, r.app, r.action], [kind, app, action], tool);
      assert.equal(r.risk, 'It can change, send or delete things.');
      answers.push('Allow');
      assert.match(await use(T, tool, args), new RegExp(`ran ${tool}`));
      assert.equal(ran.length, 1);
    }
    // the card shows the recipient and the words of a send
    asked = []; answers.push(null);
    await assert.rejects(use(T, 'GMAIL_SEND_EMAIL', { recipient_email: 'someone@example.test', body: 'See you at 3' }));
    assert.deepEqual([asked[0].review.target, asked[0].review.targetKind, asked[0].review.text], ['someone@example.test', 'recipient', 'See you at 3']);
    // a batch's one step: its own arguments on the card
    asked = []; answers.push(null);
    await assert.rejects(use(T, MULTI, { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { recipient_email: 'someone@example.test', body: 'Yo' } }] }));
    assert.deepEqual([asked[0].review.app, asked[0].review.target, asked[0].review.text], ['Gmail', 'someone@example.test', 'Yo']);

    // the lookups: as before (a search marked read-only runs; the schemas, unmarked, follow the Allow setting)
    asked = [];
    assert.match(await use(T, 'COMPOSIO_SEARCH_TOOLS', { queries: [{ use_case: 'read my email' }] }), /ran/);
    assert.equal(asked.length, 0);
    answers.push(null);
    if (skip) assert.match(await use(T, 'COMPOSIO_GET_TOOL_SCHEMAS', { tool_slugs: ['GMAIL_SEND_EMAIL'] }), /ran/);
    else await assert.rejects(use(T, 'COMPOSIO_GET_TOOL_SCHEMAS', { tool_slugs: ['GMAIL_SEND_EMAIL'] }), /said no/);
    answers.length = 0;

    // another server: Composio's rule doesn't apply (an unmarked tool asks unless prompts are skipped)
    asked = [];
    answers.push(null);
    if (skip) assert.match(await use(T, 'GMAIL_FETCH_EMAILS', {}, 'other'), /ran/);
    else { await assert.rejects(use(T, 'GMAIL_FETCH_EMAILS', {}, 'other'), /said no/); assert.equal(asked[0].review.app, 'other'); }
    answers.length = 0;
  }

  // a switched-off app: refused before anything, read or not
  config.composioOff = ['gmail'];
  const T = make(true);
  asked = []; ran.length = 0;
  await assert.rejects(use(T, 'GMAIL_FETCH_EMAILS', {}), /Gmail is switched off/);
  await assert.rejects(use(T, MULTI, batch('GMAIL_FETCH_EMAILS')), /Gmail is switched off/);
  assert.equal(asked.length + ran.length, 0);
}

console.log('composio-classify ok');
