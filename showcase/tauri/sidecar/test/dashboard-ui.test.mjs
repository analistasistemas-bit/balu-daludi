// The big window's Conversation, History and "Live" column (showcase/dashboard, v2.0 wave 3): the real index.html,
// review-card.js and dashboard.js run in a linkedom DOM inside node:vm, in their browser preview (sample data). It
// checks what goes back to the sidecar: a review card is answered only through review-card.js (yes only from a real
// click on Approve; Esc says no), Enter sends and Shift+Enter doesn't, History asks, searches (debounced), opens and
// deletes only after the confirm step; and that no "Jarvis" shows on screen. Wave 4: Connections (the Composio key is sent
// once and never stays on the page, only its mask shows; apps featured first, Connect, on/off, Refresh only on a click;
// "Ask before changing" on and locked) and Assistant (voices from the sidecar, Listen, the 2,000-character cap, Save and
// Discard). v2.1: Flows (plan, approve only by a real click, run after the estimate, edit, delete after a confirm) and
// Files (sent in pieces of 256 KB, checked against 50 MB first, Cancel, Ask goes to Conversation, delete after a
// confirm). No browser, no app. Run: npm test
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
assert.match(js, /send\(\{ type: 'answer', id, text: yes && how === 'click' \? 'yes' : null, \.\.\.\(how === 'click' \|\| \(how === 'esc' && !yes\) \? \{ via: how \} : \{\}\), \.\.\.\(typeof nonce === 'string' \? \{ nonce \} : \{\}\) \}\);/, 'yes only from a click, with the card\'s nonce (security review A-F6)');
assert.equal([...js.matchAll(/\banswer\(/g)].length, 2, 'answer() is defined once and called once');
assert.match(js, /window\.BaluLive\?\.renderReview\(card, first, \$t, \(yes, how\) => answer\(first\.id, yes, how, first\.nonce\)\);/, "it's called only from the card's own onAnswer");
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
function open(search, more = {}) {
  const w = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  const page = {
    ...LANG,
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 1200, innerHeight: 760, devicePixelRatio: 1,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    btoa, URL, location: { search }, console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }, document: w.document, ...more,
  };
  for (const k of ['Event', 'Node', 'HTMLElement']) page[k] = w.window[k];
  page.window = page; page.self = page;
  page.addEventListener = () => {}; page.removeEventListener = () => {};
  w.window.HTMLElement.prototype.focus = function () { w.document.__focus = this; };
  Object.defineProperty(w.document, 'activeElement', { configurable: true, get() { return this.__focus ?? null; } });
  const c = vm.createContext(page);
  for (const f of ['jarvis/markdown.js', 'jarvis/live-status.js', 'jarvis/review-card.js', 'dashboard/dashboard.js']) vm.runInContext(read(f), c, { filename: f });
  const $ = (q) => w.document.querySelector(q), $$ = (q) => [...w.document.querySelectorAll(q)];
  const ev = (type, props = {}) => { const e = new page.Event(type, { bubbles: true, cancelable: true }); for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v }); return e; };
  const sent = (type) => JSON.parse(JSON.stringify(page.__sent.filter((m) => m.type === type))); // out of the page's realm
  return { page, w, $, $$, ev, sent };
}

// Conversation: the sample chat, voice and typed, the action cards, and the field.
{
  const { page, $, $$, ev, sent } = open('?page=chat&reviews=2');
  await tick(40);
  assert.deepEqual(sent('dashboard'), [{ type: 'dashboard', action: 'open' }], "the shell's: the last state");
  assert.deepEqual(sent('home_get'), [{ type: 'home_get', open: true }], "the sidecar's: asks for the chat, now, reviews and log");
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
  // Esc: no (and never a "click").
  card().dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.deepEqual(sent('answer'), [{ type: 'answer', id: 'r1', text: null, via: 'esc' }], 'Esc says no, and that it was Esc');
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
  page.__dashboard({ kind: 'reviews', items: [{ id: 'r9', kind: 'delete', action: 'Delete a file', app: 'Finder', target: 'notes.txt', targetKind: 'file', nonce: 'ab'.repeat(16) }] });
  no().dispatchEvent(ev('click', { isTrusted: true, detail: 1 }));
  assert.deepEqual(sent('answer')[2], { type: 'answer', id: 'r9', text: null, via: 'click', nonce: 'ab'.repeat(16) }, "Don't says no, with the card's nonce");
  // Stop everything.
  $('#stop').dispatchEvent(ev('click'));
  assert.deepEqual(sent('stop_all'), [{ type: 'stop_all', via: 'dashboard' }]);
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Conversation page');
}

// No AI: what was typed stays in the field, by Enter and by Send, and the notice with its button is there too.
for (const lang of ['en', 'pt-BR']) for (const how of ['Enter', 'Send']) for (const started of [false, true]) {
  const { page, $, ev, sent } = open(`?page=chat&reviews=0&nobrain&lang=${lang}${started ? '' : '&empty'}`), label = `${lang}, ${how}, ${started ? 'signed out midway' : 'never connected'}`;
  await tick(120); // drawn again in its language
  const input = $('#chat-input'), press = () => (how === 'Enter' ? input.dispatchEvent(ev('keydown', { key: 'Enter' })) : $('#composer').dispatchEvent(ev('submit')));
  const items = page.document.querySelectorAll('#chat-list > li').length;
  assert.equal(items > 0, started);
  input.value = 'keep this'; input.dispatchEvent(ev('input'));
  press(); await tick(120); press(); await tick(120);
  assert.equal($('#chat-input').value, 'keep this', `${label}: still in the field, once`);
  assert.equal(page.document.querySelectorAll('#chat-list > li').length, items, `${label}: not in the conversation`);
  const bars = ['chat-none', 'chat-notice'].map((id) => $(`#${id}`)).filter((b) => !b.closest('[hidden]'));
  assert.deepEqual(bars.map((b) => [b.id, b.querySelector('button').textContent]), [[started ? 'chat-notice' : 'chat-none', lang === 'en' ? 'Connect' : 'Conectar']], `${label}: one notice`);
  // The sidecar answered it all the same ("remember that…" needs no AI): now it goes, and only if it's still the same.
  const add = (id, text) => page.__dashboard({ kind: 'chat_add', id: 'c1', item: { id, role: 'user', via: 'text', text, at: Date.now() } });
  add('c1:90', 'keep this');
  assert.equal(input.value, '', `${label}: taken`);
  assert.ok(!$('#chat-notice').hidden && !$('#chat-notice').closest('[hidden]'), `${label}: the notice is over the field once there is a message`);
  input.value = 'two'; input.dispatchEvent(ev('input')); press();
  input.value = 'two and more'; input.dispatchEvent(ev('input')); add('c1:91', 'two');
  assert.equal(input.value, 'two and more', `${label}: what was changed since stays`);
  assert.equal(sent('chat_send').length, 3);
  await tick(120); // its last state: the language is the same for every page here
}
LANG.JARVIS_I18N.set('en');
// The page thought there was an AI and the sidecar had none (chat_refused): the words come back, over nothing typed since.
{
  const { page, $, ev, sent } = open('?page=chat&reviews=0');
  await tick(40);
  const input = $('#chat-input'), items = page.document.querySelectorAll('#chat-list > li').length;
  const type = (t) => { input.value = t; input.dispatchEvent(ev('input')); };
  const go = (t) => { type(t); input.dispatchEvent(ev('keydown', { key: 'Enter' })); assert.equal(input.value, '', 'sent as always'); };
  const no = (text) => page.__dashboard({ kind: 'chat_refused', text });
  go('first'); no('first'); assert.equal(input.value, 'first');
  no('first'); assert.equal(input.value, 'first', 'once');
  go('sim'); type('assim mesmo'); no('sim'); assert.equal(input.value, 'sim\nassim mesmo', 'and what was typed since stays');
  const long = 'x'.repeat(4500); go(long); no(long.slice(0, 4000)); assert.equal(input.value, long, 'whole, past what the sidecar takes');
  // On another page when it comes back: there on return.
  go('from far'); $('#nav-home').dispatchEvent(ev('click')); no('from far'); $('#nav-chat').dispatchEvent(ev('click'));
  assert.equal($('#chat-input').value, 'from far');
  assert.equal(page.document.querySelectorAll('#chat-list > li').length, items, 'none of it in the conversation');
  assert.equal(sent('chat_send').length, 4);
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
  await tick(200);
  // 30 days would delete one (41 days old): it asks first, and only Delete, with the question's key, deletes it.
  const pick = (days) => { const r = $(`#hist-keep input[value="${days}"]`); r.checked = true; r.dispatchEvent(ev('change')); };
  const kept = () => $$('#hist-keep input').filter((r) => r.checked).map((r) => r.value).join();
  pick(30); await tick(200);
  assert.equal($('#keep-ask').textContent, '1 conversation will be deleted. No messages in more than 30 days. This cannot be undone.');
  assert.equal(page.document.activeElement?.id, 'keep-cancel', 'Cancel has the focus');
  assert.equal($$('.hist-row').length, 6, 'nothing deleted yet');
  $('#keep-confirm').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!$('#keep-confirm') && kept() === '0', 'Esc keeps the period in use');
  assert.equal(typeof sent('history_retention').at(-1).cancel, 'string', 'and drops the question');
  await tick(200); pick(30); await tick(200);
  $('#keep-yes').dispatchEvent(ev('click')); await tick(200);
  assert.deepEqual(Object.keys(sent('history_retention').at(-1)), ['type', 'days', 'confirm']);
  assert.ok(!$('#keep-confirm') && kept() === '30' && $$('.hist-row').length === 5, 'deleted, and 30 days in use');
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
  assert.deepEqual(sent('home_get').filter((m) => !m.open), [{ type: 'home_get' }], 'asks for the numbers');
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
// Home when the numbers never come (the sidecar couldn't count them): "Loading…" only for a few seconds (5 s; 40 ms
// here), then the fresh start's zeros with a short note, and it asks once more. The real numbers replace it later.
{
  const fast = (f, ms, ...a) => setTimeout(f, ms >= 5000 ? 40 : ms, ...a);
  const { page, $, $$, ev, sent } = open('?page=home&nohome&reviews=0', { setTimeout: fast });
  await tick(10);
  assert.match($('#page-home').textContent, /Loading…/, 'Loading… at first');
  assert.equal(sent('home_get').filter((m) => !m.open).length, 0);
  await tick(100);
  assert.ok(!/Loading…/.test($('#page-home').textContent), 'not Loading… forever');
  assert.match($('#home-hello').textContent, /^Good (morning|afternoon|evening)$/, 'a greeting, with no name');
  assert.deepEqual($$('#home-stats .stat-n').map((x) => x.textContent), ['0', '0', '0'], 'zeros, as on a fresh start');
  assert.equal($$('.chart-cols > .col').length, 14, '14 empty days');
  assert.ok($('#chart-empty') && $('#home-reset').disabled, 'the empty chart, nothing to reset');
  assert.equal($('#home-note').textContent, "The numbers haven't loaded yet. They show up here when they arrive.", 'says so');
  assert.deepEqual(sent('home_get').filter((m) => !m.open), [{ type: 'home_get' }], 'asks once more');
  // Away and back: no Loading… again, and it asks.
  $('#nav-history').dispatchEvent(ev('click')); $('#nav-home').dispatchEvent(ev('click'));
  assert.ok($('#home-stats') && sent('home_get').filter((m) => !m.open).length === 2);
  // The real numbers, late: they replace it, and the note goes.
  page.__dashboard({ type: 'home', name: 'Ana', totals: { conversations: 3, messages: 9, approved: 1 }, days: [], since: null });
  assert.deepEqual($$('#home-stats .stat-n').map((x) => x.textContent), ['3', '9', '1']);
  assert.match($('#home-hello').textContent, /, Ana$/);
  assert.equal($('#home-note').textContent, '');
  assert.ok(!$('#home-reset').disabled);
  await tick(100);
  assert.deepEqual($$('#home-stats .stat-n').map((x) => x.textContent), ['3', '9', '1'], 'the zeros never come back');
}
// Numbers in time: no note, no second ask.
{
  const fast = (f, ms, ...a) => setTimeout(f, ms >= 5000 ? 40 : ms, ...a);
  const { $, sent } = open('?page=home&reviews=0', { setTimeout: fast });
  await tick(150);
  assert.equal($('#home-note').textContent, '');
  assert.equal(sent('home_get').filter((m) => !m.open).length, 0, 'the opening brought them');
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
  // Remove asks first (composio-remove.test.mjs clicks through it in a real Chrome); only Delete removes.
  $('#key-remove').dispatchEvent(ev('click'));
  assert.equal(sent('composio_key_remove').length, 0, 'one click only asks');
  assert.equal(page.document.activeElement?.id, 'key-del-no', 'Cancel focused');
  $('#key-del-yes').dispatchEvent(ev('click'));
  assert.deepEqual(sent('composio_key_remove'), [{ type: 'composio_key_remove' }], 'removed on Delete');
  assert.equal($('#conn-note').textContent, 'Saving…');
  await tick(200);
  assert.ok($('#key-input') && !$('#key-mask'), 'back to pasting a key');
  assert.equal(page.document.activeElement?.id, 'key-input');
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
  // No list at all (no Live call on this computer): no such field, and Save says nothing of a voice.
  page.__dashboard({ kind: 'assistant', lang: 'en', personality: '', greeting: true, maxPersonality: 2000 });
  assert.ok(!$('#as-voice') && !$('#as-listen') && $('#as-form').children[0].id === 'as-lang', 'it starts at the language');
  const t3 = $('#as-personality'); t3.value = 'Dry.'; t3.dispatchEvent(ev('input'));
  $('#as-save').dispatchEvent(ev('click'));
  assert.deepEqual(sent('assistant_save').at(-1), { type: 'assistant_save', lang: 'en', personality: 'Dry.', greeting: true });
  await tick(400);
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
  assert.match(js, /flowSave\(f, \{ type: 'flow_approve', id: f\.id, via: 'click' \}/);
  assert.match(js, /clickOnly\(key, \(\) => approveFlow\(f\)\)/, 'and only through the click guard');
  for (const t of ['flows_get', 'flow_plan', 'flow_approve', 'flow_pause', 'flow_resume', 'flow_run', 'flow_edit', 'flow_delete']) assert.ok(js.includes(`type: '${t}'`), `sends ${t}`);
  const { page, $, $$, ev, sent } = open('?page=flows&reviews=0');
  await tick(200);
  assert.deepEqual($$('.navi').map((b) => b.dataset.page), ['home', 'chat', 'history', 'flows', 'files', 'connections', 'assistant'], 'Flows right after History');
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
  assert.equal($('#flow-note').textContent, 'Saving…');
  await tick(200);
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
  assert.ok($('#flow-text') && !$('#flow-plan').disabled && !$('#flow-error'));
}

// Files (v2.1): the list, adding one in 256 KB pieces with a bar and Cancel, the 50 MB check before anything goes,
// Ask (then Conversation) and Delete (asks first), all from the keyboard.
{
  for (const t of ['files_get', 'file_chunk', 'file_done', 'file_cancel', 'file_ask', 'file_delete']) assert.ok(js.includes(`type: '${t}'`), `sends ${t}`);
  assert.ok(!/__TAURI__\.(fs|dialog)|plugin-(fs|dialog)/.test(js), 'the page reads the file itself: no fs or dialog plugin');
  const { page, $, $$, ev, sent } = open('?page=files&reviews=0');
  await tick(200);
  assert.deepEqual($$('.navi').map((b) => b.dataset.page).slice(3, 5), ['flows', 'files'], 'Files right after Flows');
  assert.equal($('#nav-files').getAttribute('aria-current'), 'page');
  assert.equal($('#nav-files').textContent, 'Files');
  assert.ok($('#nav-files svg'), 'with its icon');
  assert.deepEqual(sent('files_get'), [{ type: 'files_get' }], 'the files are asked for');
  assert.equal($('#file-privacy').textContent, 'Questions about files go to Claude through your subscription. Never to Gemini.', 'where questions go, always in sight');
  assert.equal($('#file-limit').textContent, 'Up to 50 MB per file. It stays only on this computer.', 'the limit, in sight');
  assert.match($('#file-use').textContent, /^Files: 4 of 50\. Space: 6[.,]1 MB of 500 MB\.$/); // the number as the system writes it
  assert.ok($('#file-choose') && !$('#file-choose').disabled && $('#file-choose').type === 'button');
  assert.equal($('.file-drop'), null, 'no "drop it here" text: dropping does not work in the app');
  const row = (id) => $(`.file[data-id="${id}"]`);
  assert.deepEqual($$('#file-list > .file').map((r) => r.dataset.id), ['fl_s1', 'fl_s2', 'fl_s3', 'fl_s4'], 'four files');
  assert.equal(row('fl_s1').querySelector('.file-title').textContent, 'Lease agreement 2026.pdf');
  assert.equal(row('fl_s1').querySelector('.file-kind').textContent, 'PDF');
  assert.match(row('fl_s1').querySelector('.file-size').textContent, /^2[.,]4 MB$/);
  assert.ok(row('fl_s1').querySelector('time.file-date').textContent.length > 2, 'when it was added');
  assert.equal(row('fl_s2').querySelector('.file-kind').textContent, 'Text');
  assert.equal(row('fl_s2').querySelector('.file-size').textContent, '18 KB');
  assert.equal(row('fl_s3').querySelector('.file-kind').textContent, 'Image');
  assert.equal(row('fl_s4').querySelector('.file-kind').textContent, 'Other');
  assert.deepEqual($$('.file-warn').map((n) => n.closest('.file').dataset.id), ['fl_s4'], 'only the unknown type is warned about');
  assert.equal(row('fl_s4').querySelector('.file-warn').textContent, 'Balu may not be able to read this type.');
  assert.equal(row('fl_s1').querySelector('.file-ask').getAttribute('aria-label'), 'Ask about "Lease agreement 2026.pdf"');
  assert.equal(row('fl_s1').querySelector('.file-del').getAttribute('aria-label'), 'Delete "Lease agreement 2026.pdf"');
  for (const b of $$('.file button')) assert.ok(!b.hasAttribute('tabindex') && b.localName === 'button', 'every button reached with Tab');

  // Add one: pieces of at most 256 KB, in order, name, size and type on the first; the bar while it goes; then done.
  const pick = $('#file-pick');
  assert.ok(pick && pick.getAttribute('type') === 'file' && pick.hasAttribute('multiple') && pick.hasAttribute('hidden') && !pick.closest('#center'), 'the picker sits outside the page');
  $('#file-choose').dispatchEvent(ev('click')); // opens the system's picker (nothing to see here)
  const choose = (list) => { Object.defineProperty(pick, 'files', { configurable: true, value: list }); pick.dispatchEvent(ev('change')); };
  const bytes = new Uint8Array(600 * 1024).map((_, i) => (i * 7) % 251);
  choose([new File([bytes], 'notes.txt', { type: 'text/plain' })]);
  await tick(5);
  assert.ok($('#file-up') && $('#file-bar').getAttribute('role') === 'progressbar', 'the bar');
  assert.equal($('#file-up-name').textContent, 'notes.txt');
  assert.equal($('#file-bar').getAttribute('aria-label'), 'Sending "notes.txt"');
  assert.ok(!$('#file-choose'), 'one at a time');
  assert.equal(page.document.activeElement?.id, 'file-cancel', 'Cancel has the focus');
  const until = async (ok, what) => { for (let i = 0; i < 200 && !ok(); i++) await tick(10); assert.ok(ok(), what); };
  await until(() => sent('file_done').length === 1, 'the last piece, then file_done');
  const chunks = sent('file_chunk');
  assert.equal(chunks.length, 3, '600 KB: three pieces');
  assert.deepEqual(chunks.map((c) => c.seq), [0, 1, 2], 'in order');
  assert.ok(chunks.every((c) => c.upload === chunks[0].upload && /^up\w+$/.test(c.upload)), 'one upload id');
  assert.deepEqual([chunks[0].type, chunks[0].name, chunks[0].size, chunks[0].mime], ['file_chunk', 'notes.txt', 600 * 1024, 'text/plain'], 'name, size and the file type (as mime) on the first');
  assert.ok(!('name' in chunks[1]) && !('size' in chunks[2]), 'only on the first');
  const raw = chunks.map((c) => Buffer.from(c.data, 'base64'));
  assert.ok(raw.every((b) => b.length <= 256 * 1024), 'none over 256 KB');
  assert.ok(Buffer.concat(raw).equals(Buffer.from(bytes)), 'the bytes as they are');
  assert.deepEqual(sent('file_done'), [{ type: 'file_done', upload: chunks[0].upload }]);
  assert.equal($('#file-up-pct').textContent, 'Saving…');
  await until(() => !$('#file-up') && $('#file-choose'), 'done: the button is back');
  assert.equal($('#file-note').textContent, 'Added "notes.txt".');
  assert.equal($$('#file-list > .file')[0].querySelector('.file-title').textContent, 'notes.txt', 'on the list');

  // Over 50 MB, or empty: refused here, nothing sent.
  const big = { name: 'video.mov', size: 51 * 1024 * 1024, type: 'video/quicktime', slice() { throw new Error('read'); } };
  choose([big, new File([], 'blank.txt')]);
  await tick(20);
  assert.equal(sent('file_chunk').length, 3, 'no piece of either');
  assert.equal($('#file-error').textContent, '"blank.txt" is empty.', 'the last problem shows');
  choose([big]);
  await tick(20);
  assert.equal($('#file-error').textContent, '"video.mov" is over 50 MB. Pick a smaller file.');
  assert.ok(!$('#file-error').hidden);
  assert.equal(sent('file_chunk').length, 3);

  // Cancel stops it (and Esc does too); the focus goes back to the button.
  choose([new File([new Uint8Array(4 * 1024 * 1024)], 'long.pdf', { type: 'application/pdf' })]);
  await tick(60);
  const at = sent('file_chunk').length;
  assert.ok(at > 3 && $('#file-bar'), 'going');
  assert.match($('#file-up-sub').textContent, /^\d.* of 4 MB$/);
  $('#file-cancel').dispatchEvent(ev('click'));
  const id = sent('file_chunk').at(-1).upload;
  assert.deepEqual(sent('file_cancel'), [{ type: 'file_cancel', upload: id }]);
  assert.ok(!$('#file-up') && $('#file-choose'));
  assert.equal($('#file-note').textContent, 'Sending cancelled.');
  assert.equal(page.document.activeElement?.id, 'file-choose', 'the focus, back on the button');
  await tick(100);
  assert.ok(sent('file_chunk').length <= at + 1, 'no more pieces');
  assert.equal(sent('file_done').length, 1);
  choose([new File([new Uint8Array(4 * 1024 * 1024)], 'again.pdf')]);
  await tick(40);
  $('#file-up').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.equal(sent('file_cancel').length, 2, 'Esc cancels');
  await tick(60);

  // An error from the sidecar for the file going: it shows, and the button is back.
  choose([new File([new Uint8Array(10)], 'x.txt')]);
  await tick(5);
  const up = sent('file_chunk').at(-1).upload;
  page.__dashboard({ type: 'files', files: [], max: { size: 50 * 1024 * 1024, count: 50, total: 500 * 1024 * 1024 }, used: 0, upload: { upload: up, received: 0, error: 'No space left on the disk.' } });
  assert.equal($('#file-error').textContent, 'No space left on the disk.');
  assert.ok(!$('#file-up') && $('#file-choose'));
  await tick(500); // the preview's own answers settle
  const n = sent('file_chunk').length;
  choose([]); // nothing picked: nothing happens
  await tick(20);
  assert.equal(sent('file_chunk').length, n);
  $('#nav-flows').dispatchEvent(ev('click')); $('#nav-files').dispatchEvent(ev('click'));
  await tick(200);
  assert.ok($$('#file-list > .file').length >= 5, 'the list comes back from the sidecar');

  // A drop on the box adds it, as the picker does.
  const box = $('#file-add');
  box.dispatchEvent(ev('dragenter', { dataTransfer: { types: ['Files'], files: [] } }));
  assert.ok(box.classList.contains('is-over'), 'the box shows it can take it');
  const before = sent('file_chunk').length;
  box.dispatchEvent(ev('drop', { dataTransfer: { types: ['Files'], files: [new File([new Uint8Array(100)], 'dropped.md')] } }));
  assert.ok(!$('#file-add').classList.contains('is-over'));
  await until(() => /dropped/.test($('#file-note').textContent), 'added');
  assert.equal(sent('file_chunk').length, before + 1);
  assert.equal(sent('file_chunk').at(-1).name, 'dropped.md');
  assert.equal($('#file-note').textContent, 'Added "dropped.md".');

  // Ask: Esc steps back; an empty question isn't sent; Enter sends file_ask and you go to Conversation.
  row('fl_s1').querySelector('.file-ask').dispatchEvent(ev('click'));
  assert.ok($('#file-askbox') && row('fl_s1').querySelector('#file-askbox'), 'the field, on the row');
  assert.equal(page.document.activeElement?.id, 'file-q', 'the field has the focus');
  assert.equal($('label[for="file-q"]').textContent, 'Your question');
  assert.equal($('#file-q-hint').textContent, 'The answer shows up in Conversation.');
  $('#file-askbox').dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!$('#file-askbox'), 'Esc steps back');
  assert.ok(page.document.activeElement?.classList.contains('file-ask'), 'the focus, back on Ask');
  row('fl_s1').querySelector('.file-ask').dispatchEvent(ev('click'));
  $('#file-askbox').dispatchEvent(ev('submit'));
  assert.equal(sent('file_ask').length, 0, 'nothing to ask');
  $('#file-q').value = '  What are the main points? '; $('#file-q').dispatchEvent(ev('input'));
  $('#file-askbox').dispatchEvent(ev('submit'));
  assert.deepEqual(sent('file_ask'), [{ type: 'file_ask', ids: ['fl_s1'], question: 'What are the main points?', via: 'text' }], 'file_ask');
  assert.equal($('#nav-chat').getAttribute('aria-current'), 'page', 'to Conversation');
  assert.equal(page.document.activeElement?.id, 'chat-input');
  await tick(200);
  assert.match($('#chat-list > li:last-child').textContent, /About Lease agreement 2026\.pdf: What are the main points\?/, 'the question, in Conversation');
  $('#nav-files').dispatchEvent(ev('click'));
  await tick(100);
  assert.ok(row('fl_s1').querySelector('.badge.is-running')?.textContent.includes('Claude is reading it…'), 'Claude reading it');
  assert.ok($$('.file-ask').every((b) => b.disabled), 'one question at a time');
  await tick(2600);
  assert.ok(!row('fl_s1').querySelector('.badge.is-running') && $$('.file-ask').every((b) => !b.disabled), 'done');

  // Delete: asks first, on the row; Cancel and Esc step back; then file_delete.
  row('fl_s4').querySelector('.file-del').dispatchEvent(ev('click'));
  const ask = () => row('fl_s4').querySelector('.flow-ask.is-delete');
  assert.ok(ask(), 'asks first');
  assert.match(ask().textContent, /Delete "Renovation budget\.xlsx"\? The file is removed from this computer and cannot be undone\./);
  assert.ok(page.document.activeElement?.classList.contains('file-cancel'), 'Cancel has the focus');
  assert.equal(sent('file_delete').length, 0, 'nothing deleted yet');
  row('fl_s4').querySelector('.file-cancel').dispatchEvent(ev('click'));
  assert.ok(!ask() && page.document.activeElement?.classList.contains('file-del'), 'Cancel steps back, the focus on Delete');
  row('fl_s4').querySelector('.file-del').dispatchEvent(ev('click'));
  ask().dispatchEvent(ev('keydown', { key: 'Escape' }));
  assert.ok(!ask(), 'Esc steps back');
  row('fl_s4').querySelector('.file-del').dispatchEvent(ev('click'));
  row('fl_s4').querySelector('.file-del-yes').dispatchEvent(ev('click'));
  assert.deepEqual(sent('file_delete'), [{ type: 'file_delete', id: 'fl_s4' }], 'deleted after the confirm');
  assert.ok(!row('fl_s4'));
  assert.equal($('#file-note').textContent, 'File deleted.');
  assert.ok(page.document.activeElement?.closest('.file'), 'the focus stays on the list');

  // A full list: the button is off and says why.
  page.__dashboard({ type: 'files', files: Array.from({ length: 3 }, (_, i) => ({ id: `z${i}`, name: `z${i}.txt`, size: 10, kind: 'text', addedAt: Date.now() })), max: { size: 1024, count: 3, total: 4096 }, used: 30 });
  assert.ok($('#file-choose').disabled && /You have 3 files, the most there can be/.test($('#file-use').textContent), 'at the limit');
  assert.equal($('#file-limit').textContent, 'Up to 1 KB per file. It stays only on this computer.', 'the limit the sidecar says');
  assert.ok(!/jarvis/i.test(page.document.body.textContent), 'no "Jarvis" on the Files page');
}
// Files on a fresh start: the empty state, and the button to add the first one.
{
  const { $, $$, sent } = open('?page=files&empty&reviews=0');
  await tick(200);
  assert.deepEqual(sent('files_get'), [{ type: 'files_get' }]);
  assert.equal($$('.file').length, 0);
  assert.ok(!$('#file-list'));
  assert.equal($('#file-empty').textContent, 'No files yet. Add one above and ask Balu about it.');
  assert.ok($('#file-choose') && !$('#file-choose').disabled && $('#file-error').hidden);
  assert.match($('#file-privacy').textContent, /Never to Gemini/);
}

console.log('dashboard ui tests: passed');
process.exit(0); // the preview's timers would keep it running
