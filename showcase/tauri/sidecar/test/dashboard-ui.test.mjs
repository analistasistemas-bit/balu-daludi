// The big window's Conversation, History and "Live" column (showcase/dashboard, v2.0 wave 3): the real index.html,
// review-card.js and dashboard.js run in a linkedom DOM inside node:vm, in their browser preview (sample data). It
// checks what goes back to the sidecar: a review card is answered only through review-card.js (yes only from a real
// click on Approve; Esc says no), Enter sends and Shift+Enter doesn't, History asks, searches (debounced), opens and
// deletes only after the confirm step; and that no "Jarvis" shows on screen. Wave 4: Connections (the Composio key is sent
// once and never stays on the page, only its mask shows; apps featured first, Connect, on/off, Refresh only on a click;
// "Ask before changing" on and locked) and Assistant (voices from the sidecar, Listen, the 2,000-character cap, Save and
// Discard). v2.1: Flows (plan, approve only by a real click, run after the estimate, edit, delete after a confirm). No
// browser, no app. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import ts from 'typescript'; // installed with ggcoder: reads the code's texts
import { LANG } from './windowlang.mjs';

const SHOW = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, SHOW), 'utf8');
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const html = read('dashboard/index.html'), js = read('dashboard/dashboard.js');

// ---------- static: one way to answer a card, and it's review-card.js's ----------
assert.match(html, /<script src="\.\.\/jarvis\/review-card\.js"><\/script>[\s\S]*<script src="dashboard\.js"><\/script>/, 'the review card loads before the page');
assert.equal([...js.matchAll(/type: 'answer'/g)].length, 1, 'the answer is sent in one place');
assert.match(js, /send\(\{ type: 'answer', id, text: yes && how === 'click' \? 'yes' : null, \.\.\.\(how === 'click' \? \{ via: 'click' \} : \{\}\) \}\);/, 'yes only from a click');
assert.equal([...js.matchAll(/\banswer\(/g)].length, 2, 'answer() is defined once and called once');
assert.match(js, /window\.BaluLive\?\.renderReview\(card, first, \$t, \(yes, how\) => answer\(first\.id, yes, how\)\);/, "it's called only from the card's own onAnswer");
for (const t of ['chat_send', 'talk', 'history_list', 'history_open', 'history_remove', 'history_retention']) assert.ok(js.includes(`type: '${t}'`), `sends ${t}`);
for (const k of ['chat', 'chat_add', 'chat_update', 'now', 'reviews', 'log', 'log_add', 'history', 'history_open', 'connections', 'assistant', 'home']) assert.ok(js.includes(`m?.kind === '${k}'`), `reads ${k}`);
for (const t of ['home_get', 'stats_reset', 'connections_get', 'composio_key_set', 'composio_key_remove', 'connection_connect', 'connection_toggle', 'connection_refresh', 'assistant_get', 'assistant_save', 'assistant_preview']) assert.ok(js.includes(`type: '${t}'`), `sends ${t}`);
// The voices come from the sidecar: none is written in the page's code (only in the preview's made-up sample).
const ui = js.slice(0, js.indexOf('  function sample('));
for (const v of ['Zephyr', 'Puck', 'Charon', 'Kore', 'Aoede', 'Leda', 'Sulafat']) assert.ok(!ui.includes(v), `no voice list in the page (${v})`);
// The key is sent once and is never kept: no timer, no storage, no log of it.
assert.equal([...js.matchAll(/type: 'composio_key_set'/g)].length, 1, 'the key is sent in one place');
assert.ok(!/localStorage|sessionStorage|indexedDB/.test(js), 'nothing kept in the browser');
assert.ok(!/console\.\w+\([^)]*\bkey\b(?!:)/.test(js.replace("JSON.stringify(m.type === 'composio_key_set' ? { ...m, key: '…' } : m)", '')), 'the key is never logged');

// ---------- static: every text in the dictionary (pt-BR.js) ----------
const ctx = {}; vm.runInNewContext(read('i18n/pt-BR.js'), ctx);
const DICT = { ...ctx.JARVIS_PT_BR };
const used = new Set();
const lit = (x) => {
  if (ts.isStringLiteralLike(x)) used.add(x.text);
  else if (ts.isConditionalExpression(x)) { lit(x.whenTrue); lit(x.whenFalse); } else if (ts.isParenthesizedExpression(x)) lit(x.expression);
  else if (ts.isBinaryExpression(x) && /^(\?\?|\|\|)$/.test(x.operatorToken.getText())) { lit(x.left); lit(x.right); }
};
(function go(n) {
  if (ts.isCallExpression(n) && /^\$[tk]$/.test(n.expression.getText()) && n.arguments[0]) lit(n.arguments[0]);
  if (ts.isCallExpression(n) && n.expression.getText() === '$n') { lit(n.arguments[1]); lit(n.arguments[2]); }
  ts.forEachChild(n, go);
})(ts.createSourceFile('dashboard.js', js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
const missing = [...used].filter((k) => !Object.hasOwn(DICT, k));
assert.deepEqual(missing, [], 'every text has its Portuguese one');
for (const k of used) assert.ok(!/jarvis/i.test(k) && !/jarvis/i.test(DICT[k]), `"${k}" says no Jarvis`);
assert.equal(DICT['Conversation'], 'Conversa'); assert.equal(DICT['History'], 'Histórico'); assert.equal(DICT['Always§keep'], 'Sempre');
assert.equal(DICT['Home'], 'Início'); assert.equal(DICT['Reset statistics'], 'Zerar estatísticas');

// ---------- the page, in a DOM ----------
function open(search) {
  const w = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  const page = {
    ...LANG,
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 1200, innerHeight: 760, devicePixelRatio: 1,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, URLSearchParams,
    location: { search }, console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }, document: w.document,
  };
  for (const k of ['Event', 'Node', 'HTMLElement']) page[k] = w.window[k];
  page.window = page; page.self = page;
  page.addEventListener = () => {}; page.removeEventListener = () => {};
  w.window.HTMLElement.prototype.focus = function () { w.document.__focus = this; };
  Object.defineProperty(w.document, 'activeElement', { configurable: true, get() { return this.__focus ?? null; } });
  const c = vm.createContext(page);
  for (const f of ['jarvis/live-status.js', 'jarvis/review-card.js', 'dashboard/dashboard.js']) vm.runInContext(read(f), c, { filename: f });
  const $ = (q) => w.document.querySelector(q), $$ = (q) => [...w.document.querySelectorAll(q)];
  const ev = (type, props = {}) => { const e = new page.Event(type, { bubbles: true, cancelable: true }); for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v }); return e; };
  const sent = (type) => JSON.parse(JSON.stringify(page.__sent.filter((m) => m.type === type))); // out of the page's realm
  return { page, w, $, $$, ev, sent };
}

// Conversation: the sample chat, voice and typed, the action cards, and the field.
{
  const { page, $, $$, ev, sent } = open('?page=chat&reviews=2');
  await tick(40);
  assert.deepEqual(sent('dashboard'), [{ type: 'dashboard', action: 'open' }], 'asks for the chat, now, reviews and log');
  assert.equal($$('#chat-list > li').length, 11, 'the conversation');
  assert.ok($$('.from-user .via').length >= 4, 'your messages say how they came');
  assert.equal($$('.from-user .via svg rect[x="9"]').length, 2, 'two by voice (the mic)');
  assert.ok($('.act.is-ok .badge.is-ok') && $('.act.is-running .badge.is-running'), 'actions that worked and one running');
  const err = $('.act.is-error');
  assert.ok(err && err.querySelector('.act-reason').textContent.length > 20, 'the one that failed says why, plainly');
  assert.ok(err.querySelector('.badge.is-approved'), 'and that you approved it');
  assert.equal($$('.act-app').find((n) => n.textContent === 'Mac') != null, true, 'no app: "Mac"');
  // A reply as Balu speaks it: its text so far, in place.
  page.__dashboard({ kind: 'chat_add', id: 'c1', item: { id: 'n1', role: 'assistant', via: null, text: '', at: Date.now() } });
  page.__dashboard({ kind: 'chat_update', id: 'c1', itemId: 'n1', text: 'Half a' });
  page.__dashboard({ kind: 'chat_update', id: 'c1', itemId: 'n1', text: 'Half a sentence' });
  assert.equal($('#chat-list > li:last-child .bubble').textContent, 'Half a sentence', 'chat_update fills the last reply');
  assert.equal($$('#chat-list > li').length, 12, 'one item, not three');
  page.__dashboard({ kind: 'chat_add', id: 'other', item: { id: 'x', role: 'user', text: 'not this one' } });
  assert.equal($$('#chat-list > li').length, 12, "another conversation's item stays out");
  // Enter sends, Shift+Enter doesn't, empty doesn't.
  const input = $('#chat-input');
  input.value = 'first line';
  input.dispatchEvent(ev('keydown', { key: 'Enter', shiftKey: true }));
  assert.equal(sent('chat_send').length, 0, 'Shift+Enter is a new line');
  input.value = '   ';
  input.dispatchEvent(ev('keydown', { key: 'Enter' }));
  assert.equal(sent('chat_send').length, 0, 'nothing to send');
  input.value = 'Hello there'; input.dispatchEvent(ev('input'));
  input.dispatchEvent(ev('keydown', { key: 'Enter', isComposing: true }));
  assert.equal(sent('chat_send').length, 0, "Enter while composing an accent is the input method's");
  input.dispatchEvent(ev('keydown', { key: 'Enter' }));
  assert.deepEqual(sent('chat_send'), [{ type: 'chat_send', text: 'Hello there' }], 'Enter sends');
  assert.equal(input.value, '', 'and empties the field');
  $('#chat-talk').dispatchEvent(ev('click'));
  assert.deepEqual(sent('talk'), [{ type: 'talk' }], 'the mic talks');

  // Waiting for you: the first card in full, the other short, with the count.
  assert.ok($('#box-wait .wait-first.balu-review'), 'the first card, from review-card.js');
  assert.equal($('#box-wait .count').textContent, '2');
  assert.equal($$('#box-wait .wait-mini').length, 1, 'the other one, short');
  assert.match($('#box-wait .wait-first').textContent, /Agent/, 'a background agent says who asks');
  const card = () => $('#box-wait .wait-first');
  const yes = () => card().querySelector('.balu-review-yes'), no = () => card().querySelector('.balu-review-no');
  await tick(500); // past the card's arming time
  // Enter, Space, a click made by a script or by the keyboard: never a yes.
  card().dispatchEvent(ev('keydown', { key: 'Enter' }));
  card().dispatchEvent(ev('keydown', { key: ' ' }));
  yes().dispatchEvent(ev('click', { isTrusted: false, detail: 1 }));
  yes().dispatchEvent(ev('click', { isTrusted: true, detail: 0 }));
  assert.equal(sent('answer').length, 0, 'only a real click on Approve says yes');
  // Esc: no (and no "click").
  card().dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.deepEqual(sent('answer'), [{ type: 'answer', id: 'r1', text: null }], 'Esc says no');
  assert.equal($$('#box-wait .wait-mini').length, 0, 'the next one is in full now');
  await tick(500);
  yes().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('answer')[1], { type: 'answer', id: 'r2', text: 'yes', via: 'click' }, 'a real click on Approve: yes');
  assert.ok($('#box-wait .empty'), 'nothing waiting');
  await tick(200);
  // The log: newest first, with how it went and whether you approved.
  assert.equal($$('.log-row').length, 7, 'both answers are in the log');
  assert.ok($('.log-row .log-res.is-error') && $('.log-row .log-appr.no'), "errors and refusals show");
  // Don't, by click: no.
  page.__dashboard({ kind: 'reviews', items: [{ id: 'r9', kind: 'delete', action: 'Delete a file', app: 'Finder', target: 'notes.txt', targetKind: 'file' }] });
  no().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('answer')[2], { type: 'answer', id: 'r9', text: null, via: 'click' }, "Don't says no");
  // Stop everything.
  $('#stop').dispatchEvent(ev('click'));
  assert.deepEqual(sent('stop_all'), [{ type: 'stop_all', via: 'dashboard' }]);
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Conversation page');
}

// Pause / Resume listening beside the status chip: a real button that sends the panel's toggle and says what the
// status says (no state of its own), hidden with voice off.
{
  assert.equal([...js.matchAll(/type: 'mic_pause_toggle'/g)].length, 1, 'the toggle is sent from one place');
  assert.match(html, /<header class="live-head">[\s\S]*id="live-status"[\s\S]*<button class="mic-pause" type="button" id="mic-pause" aria-pressed="false" hidden><\/button>[\s\S]*<\/header>/, 'a real button, in the Live header, after the chip');
  const { page, $, ev, sent } = open('?page=chat&reviews=0');
  await tick(40);
  const b = () => $('#mic-pause'), label = () => b().textContent.trim();
  assert.ok(!b().hidden && !b().disabled, 'listening: shown and enabled');
  assert.equal(label(), 'Pause listening');
  assert.equal(b().getAttribute('aria-pressed'), 'false');
  b().dispatchEvent(ev('click'));
  assert.deepEqual(sent('mic_pause_toggle'), [{ type: 'mic_pause_toggle', via: 'dashboard' }], 'sends the toggle, via the dashboard');
  assert.equal(label(), 'Pause listening', 'no local flip: it waits for the status');
  await tick(150);
  assert.equal(label(), 'Resume listening', 'the status came back paused');
  assert.equal(b().getAttribute('aria-pressed'), 'true');
  assert.equal($('#live-status').dataset.state, 'paused', 'and the chip agrees');
  // Whatever paused or resumed it (the panel, the shortcut, a quiet while): the button follows the status.
  page.__dashboard({ kind: 'status', status: { state: 'listening', since: Date.now() } });
  assert.equal(label(), 'Pause listening'); assert.equal(b().getAttribute('aria-pressed'), 'false');
  page.__dashboard({ kind: 'status', status: { state: 'paused', reason: 'panel', since: Date.now() } });
  assert.equal(label(), 'Resume listening'); assert.equal(b().getAttribute('aria-pressed'), 'true');
  // Working the Mac: still there and enabled (pausing is always safe).
  page.__dashboard({ kind: 'status', status: { state: 'controlling', since: Date.now() } });
  assert.ok(!b().hidden && !b().disabled, 'controlling: enabled');
  // Voice off: hidden and disabled, and a click sends nothing.
  page.__dashboard({ kind: 'status', status: { state: 'off', since: Date.now() } });
  assert.ok(b().hidden && b().disabled, 'voice off: hidden and disabled');
  b().dispatchEvent(ev('click'));
  assert.equal(sent('mic_pause_toggle').length, 1, 'nothing sent with voice off');
  page.__dashboard({ kind: 'status', status: { state: 'listening', since: Date.now() } });
  assert.ok(!b().hidden && !b().disabled, 'back on');
}
for (const [q, want, pressed] of [['?paused', 'Resume listening', 'true'], ['?controlling', 'Pause listening', 'false'], ['?voiceoff', null, null]]) {
  const { $ } = open(`?page=chat&reviews=0&${q.slice(1)}`);
  await tick(20);
  const b = $('#mic-pause');
  if (want == null) { assert.ok(b.hidden && b.disabled, `${q}: hidden`); continue; }
  assert.ok(!b.hidden && !b.disabled, `${q}: shown`);
  assert.equal(b.textContent.trim(), want, `${q}: says ${want}`);
  assert.equal(b.getAttribute('aria-pressed'), pressed);
}

// History: asked on open, searched as you type (once, after a pause), opened into Conversation, deleted only after the
// confirm step (Esc steps back), and how long to keep them.
{
  const { page, $, $$, ev, sent } = open('?page=history&reviews=0');
  await tick(200);
  assert.deepEqual(sent('history_list'), [{ type: 'history_list' }], 'the list is asked for');
  assert.equal($$('.hist-row').length, 7, 'newest first, with title and date');
  assert.match($('.hist-row .hist-sub').textContent, /Today/, 'the date');
  assert.ok($('.hist-row.is-current .badge.is-current'), 'the one open now');
  assert.deepEqual($$('#hist-keep input').filter((r) => r.checked).map((r) => r.value), ['90'], '90 days unless you pick another');
  const search = $('#hist-search');
  for (const s of ['w', 'we', 'weekend']) { search.value = s; search.dispatchEvent(ev('input')); }
  await tick(100);
  assert.equal(sent('history_list').length, 1, 'not on every key');
  await tick(400);
  assert.deepEqual(sent('history_list').at(-1), { type: 'history_list', query: 'weekend' }, 'the search, after a pause');
  assert.equal($$('.hist-row').length, 1, 'what it found');
  search.value = ''; search.dispatchEvent(ev('input')); await tick(500);
  // Delete: a confirm step first; Esc goes back.
  $$('.hist-row')[2].querySelector('.hist-del').dispatchEvent(ev('click'));
  assert.ok($('.hist-row.is-confirm'), 'asks first');
  assert.ok(page.document.activeElement?.classList.contains('hist-cancel'), 'Cancel has the focus');
  assert.equal(sent('history_remove').length, 0, 'nothing deleted yet');
  $('.hist-row.is-confirm').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!$('.hist-row.is-confirm'), 'Esc steps back');
  assert.equal(sent('history_remove').length, 0);
  $$('.hist-row')[2].querySelector('.hist-del').dispatchEvent(ev('click'));
  $('.hist-confirm').dispatchEvent(ev('click'));
  assert.deepEqual(sent('history_remove'), [{ type: 'history_remove', id: 'c3' }], 'deleted after the confirm');
  assert.equal($$('.hist-row').length, 6);
  $('#hist-keep input[value="0"]').checked = true;
  $('#hist-keep input[value="0"]').dispatchEvent(ev('change'));
  assert.deepEqual(sent('history_retention'), [{ type: 'history_retention', days: 0 }], 'keep them always');
  $$('.hist-open')[1].dispatchEvent(ev('click'));
  assert.deepEqual(sent('history_open'), [{ type: 'history_open', id: 'c2' }]);
  await tick(200);
  assert.ok($('#page-chat') && $$('#chat-list > li').length === 2, 'it opens in Conversation, to go on from there');
  assert.equal(page.document.activeElement?.id, 'chat-input', 'with the field ready');
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the History page');
}

// Home: a greeting, the 3 numbers (the same as the History's: 7 conversations, 64 messages), 14 days by voice and typed,
// and "Reset statistics" only after the confirm step (Esc steps back). Nothing on the page is fetched or kept.
{
  const { page, $, $$, ev, sent } = open('?page=home&reviews=0');
  await tick(200);
  assert.deepEqual(sent('dashboard'), [{ type: 'dashboard', action: 'open' }], 'the numbers come with the opening');
  assert.match($('#home-hello').textContent, /^Good (morning|afternoon|evening), Ana$/, 'a greeting with the name, for the time of day');
  const n = Object.fromEntries($$('#home-stats [data-stat]').map((c) => [c.dataset.stat, c.querySelector('.stat-n').textContent]));
  assert.deepEqual(n, { conversations: '7', messages: '64', approved: '5' }, 'conversations, messages, approved actions');
  const cols = $$('.chart-cols > .col');
  assert.equal(cols.length, 14, '14 days');
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.equal(cols.at(-1).dataset.date, today, 'today last');
  assert.ok(cols.at(-1).classList.contains('is-today'));
  assert.match(cols.at(-1).querySelector('.is-voice').getAttribute('style'), /flex-grow: 2\b/, 'voice');
  assert.match(cols.at(-1).querySelector('.is-text').getAttribute('style'), /flex-grow: 2\b/, 'typed, stacked on it');
  assert.match(cols[5].getAttribute('title'), /: 0 by voice, 0 typed$/, 'a day with nothing');
  assert.equal($$('#chart-table tbody tr').length, 14, 'the same numbers for a screen reader');
  assert.ok(!$('#chart-empty'), 'not empty');
  // Back on Home from another page, it asks again.
  $('#nav-history').dispatchEvent(ev('click')); $('#nav-home').dispatchEvent(ev('click'));
  assert.deepEqual(sent('home_get'), [{ type: 'home_get' }], 'asks for the numbers');
  await tick(200);
  // Reset: asks first; Esc and Cancel step back without sending anything.
  $('#home-reset').dispatchEvent(ev('click'));
  assert.ok($('#home-confirm'), 'asks first');
  assert.match($('#home-ask').textContent, /conversations stay in History/, 'says the conversations stay');
  assert.equal(page.document.activeElement?.id, 'home-cancel', 'Cancel has the focus');
  $('#home-confirm').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!$('#home-confirm') && $('#home-reset'), 'Esc steps back');
  $('#home-reset').dispatchEvent(ev('click')); $('#home-cancel').dispatchEvent(ev('click'));
  assert.ok(!$('#home-confirm'));
  assert.equal(sent('stats_reset').length, 0, 'nothing reset yet');
  $('#home-reset').dispatchEvent(ev('click')); $('#home-yes').dispatchEvent(ev('click'));
  assert.deepEqual(sent('stats_reset'), [{ type: 'stats_reset' }], 'reset after the confirm');
  await tick(300);
  assert.deepEqual($$('#home-stats .stat-n').map((x) => x.textContent), ['0', '0', '0'], 'the numbers start again');
  assert.ok($('#chart-empty'), 'the chart is empty');
  assert.equal($('#home-note').textContent, 'Statistics reset.');
  assert.ok($('#home-reset').disabled, 'nothing left to reset');
  // A Home from the sidecar after a reset says since when.
  page.__dashboard({ type: 'home', name: 'Ana', totals: { conversations: 1, messages: 2, approved: 0 }, days: [], since: Date.now() });
  $('#nav-history').dispatchEvent(ev('click')); $('#nav-home').dispatchEvent(ev('click'));
  assert.match($('#home-note').textContent, /^Counting since /);
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on Home');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|https?:\/\//.test(js.slice(js.indexOf('// ---------------------------------------------------------------- Home'), js.indexOf('  // A page drawn again'))), 'Home loads nothing from anywhere');
}
// Home on a fresh start: zeros and the empty chart, nothing to reset.
{
  const { $, $$ } = open('?page=home&empty&reviews=0');
  await tick(200);
  assert.deepEqual($$('#home-stats .stat-n').map((x) => x.textContent), ['0', '0', '0']);
  assert.equal($$('.chart-cols > .col').length, 14, 'still 14 days, all zero');
  assert.ok($('#chart-empty') && $('#home-reset').disabled);
}

// Connections, before a key: how to get one (3 lines), a password field, the featured apps not connected yet, the lock.
const FEATURED = ['gmail', 'googlecalendar', 'googledrive', 'googledocs', 'googlesheets', 'youtube', 'github'];
const KEY = 'fake-composio-test-key-0000-wxyz'; // made up: never a real key
{
  const { page, w, $, $$, ev, sent } = open('?page=connections&nokey&reviews=0');
  await tick(200);
  assert.deepEqual(sent('connections_get'), [{ type: 'connections_get' }], 'asked for when the page opens');
  assert.equal($$('#key-steps li').length, 3, 'three short lines on getting a key');
  assert.match($('#key-steps').textContent, /Composio/);
  const input = $('#key-input');
  assert.equal(input.getAttribute('type') ?? input.type, 'password', 'the key field hides what you paste');
  assert.ok(!$('#key-mask') && !$('#key-remove'), 'nothing to remove yet');
  assert.deepEqual($$('#app-list .app-row').map((r) => r.getAttribute('data-app')), FEATURED, 'the featured apps, in order');
  assert.ok($$('.app-row').every((r) => r.querySelector('.chip.is-not_connected')), 'not connected');
  assert.ok($$('.app-connect').every((b) => b.disabled) && $$('.app-switch').every((b) => b.disabled), 'nothing to connect without a key');
  assert.ok(!$('#more-apps'), 'no "More apps" without a key');
  assert.match($('#conn-privacy').textContent, /Gemini's free plan, Google may use what you say/, "the one-line notice on Gemini's free plan");
  // Ask before changing: on, locked, with why; a click does nothing.
  const lock = $('#ask-switch'), before = page.__sent.length;
  assert.equal(lock.getAttribute('role'), 'switch');
  assert.equal(lock.getAttribute('aria-checked'), 'true', 'on');
  assert.ok(lock.disabled && lock.getAttribute('aria-disabled') === 'true', 'locked');
  assert.ok($('#ask-name svg rect'), 'with the lock icon');
  assert.match($('#ask-why').textContent, /waits for your click/, 'and a short reason');
  lock.dispatchEvent(ev('click'));
  assert.equal(page.__sent.length, before, 'it cannot be turned off');
  assert.equal(lock.getAttribute('aria-checked'), 'true');
  // An empty field sends nothing; the key is sent once, and the field is emptied at once.
  $('#key-form').dispatchEvent(ev('submit'));
  assert.equal(sent('composio_key_set').length, 0, 'no key, nothing sent');
  input.value = `  ${KEY} `; input.dispatchEvent(ev('input'));
  $('#key-form').dispatchEvent(ev('submit'));
  assert.deepEqual(sent('composio_key_set'), [{ type: 'composio_key_set', key: KEY }], 'the key, trimmed');
  const nowhere = () => {
    assert.ok(!w.document.documentElement.outerHTML.includes(KEY) && !w.document.documentElement.outerHTML.includes(KEY.slice(0, 12)), 'the key is not in the page');
    for (const f of w.document.querySelectorAll('input, textarea')) assert.ok(!String(f.value ?? '').includes(KEY.slice(0, 12)), 'nor in a field');
  };
  assert.equal(input.value, '', 'the field is emptied right away');
  nowhere();
  assert.ok($('#key-save').disabled, 'Save waits for the answer');
  await tick(600);
  assert.equal($('#key-mask').textContent, '••••••••wxyz', 'only the mask shows');
  assert.ok(!$('#key-input'), 'the field is gone');
  nowhere();
  assert.match($('#conn-note').textContent, /Key saved/);
  assert.ok($('#more-apps'), 'the other apps under "More apps"');
  // Remove: one click.
  $('#key-remove').dispatchEvent(ev('click'));
  assert.deepEqual(sent('composio_key_remove'), [{ type: 'composio_key_remove' }], 'removed with one click');
  assert.ok($('#key-input') && !$('#key-mask'), 'back to pasting a key');
  assert.equal(page.document.activeElement?.id, 'key-input');
  await tick(200);
  nowhere();
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Connections page');
}

// Connections, with a key: the mask, the states, Connect and Reconnect, on and off, "More apps", Refresh on a click.
{
  const { page, $, $$, ev, sent } = open('?page=connections&reviews=0');
  await tick(200);
  assert.equal($('#key-mask').textContent, '••••••••k3Q9');
  assert.deepEqual($$('#app-list .app-row').map((r) => r.getAttribute('data-app')), FEATURED, 'featured first, in order');
  const row = (id) => $(`.app-row[data-app="${id}"]`);
  assert.equal(row('gmail').querySelector('.chip').textContent, 'Connected');
  assert.equal(row('googledrive').querySelector('.chip').textContent, 'Off');
  assert.equal(row('googledocs').querySelector('.chip').textContent, 'Not connected');
  assert.equal(row('googlesheets').querySelector('.chip').textContent, 'Error');
  assert.equal(row('googlesheets').querySelector('.app-connect').textContent, 'Reconnect', 'an error offers Reconnect');
  assert.ok(row('googlesheets').querySelector('.app-error').textContent.length > 5, 'and says what went wrong');
  assert.equal(row('googledocs').querySelector('.app-connect').textContent, 'Connect');
  assert.ok(!row('gmail').querySelector('.app-connect'), 'connected: nothing to connect');
  assert.equal(row('googledrive').querySelector('.app-switch').getAttribute('aria-checked'), 'false', 'off');
  assert.equal(row('gmail').querySelector('.app-switch').getAttribute('aria-label'), 'Use Gmail');
  const more = $('#more-apps');
  assert.ok(more && !more.open, '"More apps" starts folded');
  assert.equal(more.querySelectorAll('.app-row').length, 8, 'with the rest');
  assert.equal($$('#app-list .app-row').length, 7);
  row('googledocs').querySelector('.app-connect').dispatchEvent(ev('click'));
  assert.deepEqual(sent('connection_connect'), [{ type: 'connection_connect', app: 'googledocs' }], 'Connect');
  assert.match($('#conn-note').textContent, /browser/, 'the sign-in is in the browser');
  row('gmail').querySelector('.app-switch').dispatchEvent(ev('click'));
  assert.deepEqual(sent('connection_toggle'), [{ type: 'connection_toggle', app: 'gmail', on: false }], 'turned off');
  assert.equal(row('gmail').querySelector('.app-switch').getAttribute('aria-checked'), 'false');
  await tick(200);
  assert.equal(row('gmail').querySelector('.chip').textContent, 'Off');
  row('googledrive').querySelector('.app-switch').dispatchEvent(ev('click'));
  assert.deepEqual(sent('connection_toggle')[1], { type: 'connection_toggle', app: 'googledrive', on: true }, 'turned on');
  await tick(200);
  assert.equal(sent('connection_refresh').length, 0, 'no refresh on its own');
  $('#apps-refresh').dispatchEvent(ev('click'));
  assert.deepEqual(sent('connection_refresh'), [{ type: 'connection_refresh' }], 'Refresh, on a click');
  assert.ok($('#apps-refresh').disabled && /Refreshing/.test($('#apps-refresh').textContent), 'while it refreshes');
  await tick(1100);
  assert.ok(!$('#apps-refresh').disabled, 'done');
  assert.equal(sent('connection_refresh').length, 1, 'and nothing periodic');
  assert.equal(sent('connections_get').length, 1);
  // The mask is all that shows, even if more came in.
  page.__dashboard({ kind: 'connections', key: { set: true, masked: 'abcdefgh1234' }, apps: [], askBeforeChange: true });
  assert.equal($('#key-mask').textContent, '••••••••1234', 'never more than the last 4');
  page.__dashboard({ kind: 'connections', key: { set: true, masked: '••••••••1234' }, apps: [], askBeforeChange: true, error: 'Composio did not answer.' });
  assert.equal($('#conn-error').textContent, 'Composio did not answer.', 'an error shows');
  assert.ok(!$('#conn-error').hidden);
  assert.equal($('#ask-switch').getAttribute('aria-checked'), 'true', 'still on and locked');
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Connections page');
}

// Assistant: voices from the sidecar, Listen, language, the personality's 2,000 cap with a counter, the greeting,
// Save and Discard (only after a change; Discard goes back to what came last).
{
  const { page, $, $$, ev, sent } = open('?page=assistant&reviews=0');
  await tick(200);
  assert.deepEqual(sent('assistant_get'), [{ type: 'assistant_get' }], 'asked for when the page opens');
  const text = () => $('#as-personality'), save = () => $('#as-save'), discard = () => $('#as-discard');
  assert.equal($$('#as-voice option').length, 8, "the sidecar's voices");
  assert.equal($$('#as-voice option').find((o) => o.selected)?.value, 'Aoede', 'the one in use');
  assert.equal($$('#as-lang input').find((r) => r.checked)?.value, 'pt-BR', 'Portuguese unless you pick English');
  assert.equal($('#as-greet').getAttribute('aria-checked'), 'true', 'the greeting is on');
  assert.ok(save().disabled && discard().disabled, 'nothing changed: Save and Discard wait');
  const original = text().value;
  assert.ok(original.length > 20 && $('#as-count').textContent === `${original.length}/2000`, 'the counter');
  // Listen.
  $('#as-listen').dispatchEvent(ev('click'));
  assert.deepEqual(sent('assistant_preview'), [{ type: 'assistant_preview', voice: 'Aoede' }], 'Listen plays the chosen voice');
  await tick(100);
  assert.ok($('#as-listen').disabled && /Playing/.test($('#as-listen').textContent), 'while it plays');
  // The cap: 2,000 characters, even pasted.
  assert.equal(Number(text().maxLength ?? text().getAttribute('maxlength')), 2000);
  text().value = 'a'.repeat(2600); text().dispatchEvent(ev('input'));
  assert.equal(text().value.length, 2000, 'cut at 2,000');
  assert.equal($('#as-count').textContent, '2000/2000');
  assert.ok($('#as-count').classList.contains('is-full'));
  assert.ok(!save().disabled && !discard().disabled, 'a change: Save and Discard');
  // An update from the sidecar (the preview ended) keeps what you're writing.
  await tick(1900);
  assert.ok(!$('#as-listen').disabled, 'Listen again');
  assert.equal($('#as-personality').value.length, 2000, 'your change stays');
  // Discard: back to what came last.
  discard().dispatchEvent(ev('click'));
  assert.equal($('#as-personality').value, original, 'Discard restores it');
  assert.equal($('#as-count').textContent, `${original.length}/2000`);
  assert.ok($('#as-save').disabled && $('#as-discard').disabled, 'nothing changed now');
  assert.equal(sent('assistant_save').length, 0, 'nothing saved');
  // Change everything and save.
  const v = $('#as-voice');
  for (const o of $$('#as-voice option')) o.selected = o.value === 'Kore';
  if (v.value !== 'Kore') Object.defineProperty(v, 'value', { configurable: true, value: 'Kore' });
  v.dispatchEvent(ev('change'));
  const en = $('#as-lang input[value="en"]'); en.checked = true; en.dispatchEvent(ev('change'));
  $('#as-greet').dispatchEvent(ev('click'));
  assert.equal($('#as-greet').getAttribute('aria-checked'), 'false', 'the greeting off');
  const t2 = $('#as-personality'); t2.value = 'Short and kind.'; t2.dispatchEvent(ev('input'));
  assert.ok(!$('#as-save').disabled);
  $('#as-save').dispatchEvent(ev('click'));
  assert.deepEqual(sent('assistant_save'), [{ type: 'assistant_save', voice: 'Kore', lang: 'en', personality: 'Short and kind.', greeting: false }], 'Save sends it all');
  assert.ok($('#as-save').disabled, 'once');
  await tick(400);
  assert.match($('#as-note').textContent, /Saved/, 'saved');
  assert.ok($('#as-save').disabled && $('#as-discard').disabled, 'and nothing left to save');
  assert.equal($('#as-personality').value, 'Short and kind.');
  // What the sidecar says went wrong shows; an empty voice list says so.
  page.__dashboard({ kind: 'assistant', voices: [], voice: 'Kore', lang: 'en', personality: '', greeting: true, maxPersonality: 2000, error: 'Add a Gemini key to hear a voice.' });
  assert.equal($('#as-error').textContent, 'Add a Gemini key to hear a voice.');
  assert.ok(!$('#as-error').hidden);
  assert.ok($('#as-voice').disabled || $$('#as-voice option').length === 1, 'no voices to pick from');
  // Even if the sidecar allowed more, the page keeps 2,000.
  page.__dashboard({ kind: 'assistant', voices: [{ id: 'Kore', label: 'Kore' }], voice: 'Kore', lang: 'en', personality: 'b'.repeat(2500), greeting: true, maxPersonality: 5000 });
  assert.equal($('#as-personality').value.length, 2000, 'never more than 2,000');
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Assistant page');
}

// Flows: in the menu after History; a plan asked for in your words (flow_plan); a draft with its numbered steps (the
// ones that change something say they ask for approval) and the estimate; "Approve and turn on" only from a real mouse
// click (as a review card's Approve: never the keyboard, a script or a click right as it shows), with via 'click';
// Run now shows the estimate before a click sends flow_run; Pause, and Resume by a click; Edit sends only what changed;
// Delete asks first; the error and empty states.
{
  assert.match(js, /const realClick = \(e\) => e\.isTrusted === true && e\.detail > 0;/, "the review card's guard");
  assert.equal([...js.matchAll(/type: 'flow_approve'/g)].length - [...js.slice(js.indexOf('  function preview(')).matchAll(/type: 'flow_approve'/g)].length, 1, 'approve is sent in one place');
  assert.match(js, /send\(\{ type: 'flow_approve', id: f\.id, via: 'click' \}\);/);
  assert.match(js, /clickOnly\(key, \(\) => approveFlow\(f\)\)/, 'and only through the click guard');
  for (const t of ['flows_get', 'flow_plan', 'flow_approve', 'flow_pause', 'flow_resume', 'flow_run', 'flow_edit', 'flow_delete']) assert.ok(js.includes(`type: '${t}'`), `sends ${t}`);
  const { page, $, $$, ev, sent } = open('?page=flows&reviews=0');
  await tick(200);
  assert.deepEqual($$('.navi').map((b) => b.dataset.page), ['home', 'chat', 'history', 'flows', 'connections', 'assistant'], 'Flows right after History');
  assert.equal($('#nav-flows').getAttribute('aria-current'), 'page');
  assert.equal($('#nav-flows').textContent, 'Flows');
  assert.ok($('#nav-flows svg'), 'with its icon');
  assert.deepEqual(sent('flows_get'), [{ type: 'flows_get' }], 'the flows are asked for');
  const card = (id) => $(`.flow[data-id="${id}"]`);
  assert.equal($$('#flow-list > .flow').length, 2, 'two flows');
  assert.equal(card('f1').querySelector('.chip').textContent, 'Draft');
  assert.equal(card('f1').querySelectorAll('.flow-steps > li').length, 4, 'the draft: 4 numbered steps');
  assert.equal(card('f1').querySelectorAll('.flow-steps > li.is-change .badge.is-asks').length, 2, '2 ask for approval');
  assert.equal(card('f1').querySelector('.badge.is-asks').textContent, 'asks for approval');
  const est = card('f1').querySelector('.flow-est').textContent;
  for (const x of ['4 steps', '2 ask for approval', 'About 5 Claude requests', 'About 3 minutes', 'Apps: Gmail, Google Docs']) assert.ok(est.includes(x), `the estimate says ${x}`);
  assert.match(est, /No extra charge: it uses your Claude subscription's limit\. Connected apps follow your Composio plan\./, 'the honest cost line');
  assert.ok(!/[$€£]|R\$|\d+[.,]\d{2}\b/.test(est), 'no money made up');
  assert.match(card('f1').querySelector('.flow-sub').textContent, /Every Monday/);
  assert.equal(card('f2').querySelector('.chip').textContent, 'Active');
  assert.match(card('f2').querySelector('.flow-sub').textContent, /Every Friday/, 'its schedule');
  assert.match(card('f2').querySelector('.flow-last').textContent, /^Last run: .*Waiting for your approval/, 'its last run and how it went');
  assert.ok(card('f2').querySelector('.badge.is-waiting'));
  assert.ok(!card('f2').querySelector('.flow-approve') && card('f1').querySelector('.flow-approve') && !card('f1').querySelector('.flow-run'), 'drafts approve, active ones run');

  // Build the plan: nothing without words; then flow_plan with the schedule, busy while Claude plans.
  $('#flow-form').dispatchEvent(ev('submit'));
  assert.equal(sent('flow_plan').length, 0, 'nothing to plan');
  $('#flow-text').value = '  Every day, tidy my inbox '; $('#flow-text').dispatchEvent(ev('input'));
  $('#flow-when').value = 'every day at 9'; $('#flow-when').dispatchEvent(ev('input'));
  $('#flow-form').dispatchEvent(ev('submit'));
  assert.deepEqual(sent('flow_plan'), [{ type: 'flow_plan', text: 'Every day, tidy my inbox', schedule: 'every day at 9' }], 'flow_plan, with the schedule');
  assert.ok($('#flow-plan').disabled && $('#flow-plan').getAttribute('aria-busy') === 'true' && $('#flow-planning'), 'busy while it plans');
  $('#flow-form').dispatchEvent(ev('submit'));
  assert.equal(sent('flow_plan').length, 1, 'once');
  await tick(1600);
  assert.equal($$('#flow-list > .flow').length, 3, 'the new draft');
  assert.ok(!$('#flow-planning') && !$('#flow-plan').disabled, 'not busy any more');
  assert.equal($('#flow-text').value, '', 'the field is emptied');
  assert.match($('#flow-note').textContent, /plan is ready/);

  // Approve: the keyboard, a script, or a click as it shows never; a real click does, with via 'click'.
  const approve = () => card('f1').querySelector('.flow-approve');
  assert.equal(approve().tabIndex, -1, 'never reached with Tab');
  approve().dispatchEvent(ev('keydown', { key: 'Enter' }));
  approve().dispatchEvent(ev('keydown', { key: ' ' }));
  approve().dispatchEvent(ev('click', { isTrusted: true, detail: 0 }));
  approve().dispatchEvent(ev('click', { isTrusted: false, detail: 1 }));
  approve().dispatchEvent(ev('click'));
  assert.equal(sent('flow_approve').length, 0, 'Enter, Space, a keyboard click or a script: no');
  approve().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('flow_approve'), [{ type: 'flow_approve', id: 'f1', via: 'click' }], 'a real mouse click');
  await tick(200);
  assert.equal(card('f1').querySelector('.chip').textContent, 'Active', 'on');
  assert.match($('#flow-note').textContent, /Flow on/);

  // Run now: the estimate first, then a real click.
  card('f2').querySelector('.flow-run').dispatchEvent(ev('click'));
  assert.equal(sent('flow_run').length, 0, 'not yet');
  const ask = () => card('f2').querySelector('.flow-ask.is-run');
  assert.ok(ask() && ask().querySelector('.flow-est'), 'the estimate shows before it runs');
  assert.match(ask().querySelector('.flow-est').textContent, /About 4 Claude requests.*Apps: Google Sheets, Slack/);
  assert.match(ask().textContent, /Run "Check the expenses sheet" now\?/);
  assert.ok(page.document.activeElement?.classList.contains('flow-cancel'), 'Cancel has the focus');
  ask().dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!ask() && card('f2').querySelector('.flow-run'), 'Esc steps back');
  card('f2').querySelector('.flow-run').dispatchEvent(ev('click'));
  const yes = () => card('f2').querySelector('.flow-run-yes');
  yes().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.equal(sent('flow_run').length, 0, 'not in the first moment');
  await tick(500);
  yes().dispatchEvent(ev('keydown', { key: 'Enter' }));
  yes().dispatchEvent(ev('click', { isTrusted: true, detail: 0 }));
  assert.equal(sent('flow_run').length, 0, 'not from the keyboard');
  yes().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('flow_run'), [{ type: 'flow_run', id: 'f2', via: 'click' }], 'runs after the click');
  await tick(150);
  assert.ok(card('f2').querySelector('.badge.is-running') && card('f2').querySelector('.flow-run').disabled, 'running');
  await tick(2100);

  // Pause, then Resume by a click only.
  card('f2').querySelector('.flow-pause').dispatchEvent(ev('click'));
  assert.deepEqual(sent('flow_pause'), [{ type: 'flow_pause', id: 'f2' }]);
  await tick(200);
  assert.equal(card('f2').querySelector('.chip').textContent, 'Paused');
  const resume = () => card('f2').querySelector('.flow-resume');
  await tick(500);
  resume().dispatchEvent(ev('keydown', { key: 'Enter' }));
  resume().dispatchEvent(ev('click', { isTrusted: true, detail: 0 }));
  assert.equal(sent('flow_resume').length, 0, 'not from the keyboard');
  resume().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('flow_resume'), [{ type: 'flow_resume', id: 'f2', via: 'click' }]);
  await tick(200);
  assert.equal(card('f2').querySelector('.chip').textContent, 'Active');

  // Edit: in place; Esc steps back; Save sends only what changed, and an active flow goes back to draft.
  card('f2').querySelector('.flow-edit').dispatchEvent(ev('click'));
  assert.ok($('#flow-edit') && $('#fe-back'), 'the form, and it says it goes back to draft');
  assert.equal($('#fe-title').value, 'Check the expenses sheet');
  assert.equal($$('.fe-step').length, 3);
  $('#flow-edit').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!$('#flow-edit'), 'Esc steps back');
  assert.equal(sent('flow_edit').length, 0);
  card('f2').querySelector('.flow-edit').dispatchEvent(ev('click'));
  $('#flow-edit').dispatchEvent(ev('submit'));
  assert.equal(sent('flow_edit').length, 0, 'nothing changed, nothing sent');
  card('f2').querySelector('.flow-edit').dispatchEvent(ev('click'));
  $('#fe-title').value = 'Expenses check'; $('#fe-title').dispatchEvent(ev('input'));
  $$('.fe-remove')[1].dispatchEvent(ev('click'));
  $('#fe-add').dispatchEvent(ev('click'));
  $('#fe-step-2').value = 'Email me the result'; $('#fe-step-2').dispatchEvent(ev('input'));
  $('#flow-edit').dispatchEvent(ev('submit'));
  assert.deepEqual(sent('flow_edit'), [{ type: 'flow_edit', id: 'f2', title: 'Expenses check', steps: [{ id: 'f2s1', text: "Read December's expenses sheet" }, { id: 'f2s3', text: "Post a note in the team's Slack channel" }, { text: 'Email me the result' }] }], 'flow_edit with what changed');
  await tick(200);
  assert.equal(card('f2').querySelector('.chip').textContent, 'Draft', 'back to draft');
  assert.ok(card('f2').querySelector('.flow-approve'), 'it needs your click again');

  // Delete: asks first; Cancel and Esc step back.
  card('f1').querySelector('.flow-del').dispatchEvent(ev('click'));
  assert.ok(card('f1').querySelector('.flow-ask.is-delete'), 'asks first');
  assert.match(card('f1').querySelector('.flow-ask').textContent, /Delete "Weekly email summary"\?/);
  assert.equal(sent('flow_delete').length, 0, 'nothing deleted yet');
  card('f1').querySelector('.flow-cancel').dispatchEvent(ev('click'));
  assert.ok(!card('f1').querySelector('.flow-ask'));
  card('f1').querySelector('.flow-del').dispatchEvent(ev('click'));
  card('f1').querySelector('.flow-ask').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!card('f1').querySelector('.flow-ask'), 'Esc steps back');
  card('f1').querySelector('.flow-del').dispatchEvent(ev('click'));
  card('f1').querySelector('.flow-del-yes').dispatchEvent(ev('click'));
  assert.deepEqual(sent('flow_delete'), [{ type: 'flow_delete', id: 'f1' }], 'deleted after the confirm');
  assert.ok(!card('f1'));
  assert.equal($('#flow-note').textContent, 'Flow deleted.');

  // An error from the sidecar shows (and keeps what you wrote); then no flows at all.
  $('#flow-text').value = 'Something'; $('#flow-text').dispatchEvent(ev('input'));
  page.__dashboard({ type: 'flows', flows: [], max: 20, maxSteps: 10, error: 'Sign in to Claude to plan flows.' });
  assert.equal($('#flow-error').textContent, 'Sign in to Claude to plan flows.');
  assert.ok(!$('#flow-error').hidden);
  assert.equal($('#flow-text').value, 'Something');
  assert.ok($('#flow-empty') && !$('#flow-list'), 'the empty state');
  // A full list can't plan another.
  page.__dashboard({ type: 'flows', flows: Array.from({ length: 2 }, (_, i) => ({ id: `x${i}`, title: `T${i}`, steps: [], state: 'draft' })), max: 2 });
  assert.ok($('#flow-plan').disabled && /the most there can be/.test($('#flow-new-hint').textContent), 'at the limit');
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Flows page');
}
// Flows on a fresh start: the empty state, and the field to make the first one.
{
  const { $, $$, sent } = open('?page=flows&empty&reviews=0');
  await tick(200);
  assert.deepEqual(sent('flows_get'), [{ type: 'flows_get' }]);
  assert.equal($$('.flow').length, 0);
  assert.match($('#flow-empty').textContent, /No flows yet/);
  assert.ok($('#flow-text') && !$('#flow-plan').disabled && $('#flow-error').hidden);
}

console.log('dashboard ui tests: passed');
process.exit(0); // the preview's timers would keep it running
