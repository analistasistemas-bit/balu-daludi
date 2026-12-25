// The big window (v2.0 dashboard): the menu (Home, Conversation, History, Flows, Files, Connections, Assistant and Collapse), the
// page in the middle and the "Live" column on every page (status, now, waiting for you, session log, Stop everything).
// The sidecar owns every value, as for the panel: it sends the whole state ({ kind: 'state', state }) and the
// dashboard's own messages (chat, chat_add, chat_update, now, reviews, log, log_add, history, history_open, connections,
// assistant, home, flows, files, bridge) through window.__dashboard, and this window sends its actions back through the same bridge (sidecar_send).
// Opened in a plain browser it shows a preview with sample data instead
// (?page=chat&lang=en&paused|controlling|voiceoff|teaching|download&reviews=0..2&empty; ?page=home&empty|nohome|nobrain|signedout|noperm|limit|many; ?page=flows&empty|flowpaused; ?page=files&empty;
// ?page=connections&nokey, &bridge for the hidden OpenBot team section; ?page=assistant&nogemini; the tour's words also change with &os=windows|linux and &live).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? preview();
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  // Collapse: back to the compact panel (the big window's part 2 handles it).
  const COLLAPSE = { type: 'dashboard', action: 'collapse' };
  // Stop everything: the same as Esc twice (sidekick.mjs stopAll): the action now ends, the queue empties, listening pauses.
  const STOP_ALL = { type: 'stop_all', via: 'dashboard' };
  // Pause or resume listening: the panel's switch and the pause shortcut (sidekick.mjs setMicPaused, saved and broadcast).
  const MIC_PAUSE = { type: 'mic_pause_toggle', via: 'dashboard' };

  // Children without the empty ones: append and replaceChildren would write null as the text "null".
  const filled = (...kids) => kids.flat().filter((c) => c != null && c !== false);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k.startsWith('aria-') || k === 'role' || k === 'for' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...filled(...kids));
    return n;
  };
  // Balu's own words with their bold, lists, code and links (jarvis/markdown.js): elements and text only, never HTML.
  // A link opens in the browser, on the person's click alone, and says where it goes when its words say another address.
  function link(sp) {
    const go = (e) => { e.preventDefault(); if (e.type === 'click' && e.isTrusted) send({ type: 'open_link', url: sp.href }); };
    const a = el('a', { className: 'md-link', href: sp.href, title: sp.href, on: { click: go, auxclick: go } }, spansOf(sp.c));
    a.draggable = false;
    return sp.to ? [a, el('span', { className: 'md-to', textContent: ` (${sp.to})` })] : [a];
  }
  const spansOf = (list) => list.flatMap((sp) => (sp.t === 'text' ? [document.createTextNode(sp.s)] : sp.t === 'code' ? [el('code', { textContent: sp.s })]
    : sp.t === 'a' ? link(sp) : [el(sp.t === 'b' ? 'strong' : sp.t === 'i' ? 'em' : 's', {}, spansOf(sp.c))]));
  const listOf = (b) => el(b.t, { ...(b.t === 'ol' ? { start: b.start } : {}) }, b.items.map((it) => el('li', { dir: 'auto' }, spansOf(it.c), it.sub ? listOf(it.sub) : null)));
  const blockOf = (b) => (b.items ? listOf(b)
    : b.t === 'h' ? el('h4', { dir: 'auto' }, spansOf(b.c))
      : b.t === 'code' ? el('pre', { tabIndex: 0 }, el('code', { textContent: b.s }))
        : b.t === 'hr' ? el('hr')
          : b.t === 'quote' ? el('blockquote', {}, b.c.map(blockOf))
            : b.t === 'table' ? el('div', { className: 'md-table', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, b.head.map((c) => el('th', { scope: 'col' }, spansOf(c))))), el('tbody', {}, b.rows.map((r) => el('tr', {}, r.map((c) => el('td', {}, spansOf(c))))))))
              : el('p', { dir: 'auto' }, spansOf(b.c)));
  // Only the blocks that changed are drawn again, so a reply still being written doesn't flicker.
  function putText(box, text, partial = false) {
    const all = window.Jarvis.md.chat(text, { partial }), was = box.drawn ?? [], now = all.map((b) => JSON.stringify(b));
    all.forEach((b, i) => { if (was[i] === now[i]) return; if (box.children[i]) box.children[i].replaceWith(blockOf(b)); else box.append(blockOf(b)); });
    while (box.children.length > all.length) box.lastElementChild.remove();
    box.drawn = now;
    return box;
  }
  // Line icons, drawn in the text's colour.
  const SVG = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const icon = (d) => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = SVG(d); return s.firstChild; };
  const ICONS = {
    home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6 10v9h12v-9"/>',
    chat: '<path d="M5 6h14v9H10l-4 3.5V15H5z"/>',
    history: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
    connections: '<path d="M10 14a4 4 0 0 1 0-5.6l2-2a4 4 0 0 1 5.6 5.6l-1 1"/><path d="M14 10a4 4 0 0 1 0 5.6l-2 2a4 4 0 0 1-5.6-5.6l1-1"/>',
    assistant: '<path d="M5 7h9M18 7h1M5 17h3M12 17h7"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    collapse: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14 9l-3 3 3 3"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    keys: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
    send: '<path d="M5 12h13M13 6l6 6-6 6"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    cross: '<path d="M7 7l10 10M17 7 7 17"/>',
    alert: '<path d="M12 4 21 19H3z"/><path d="M12 10v4M12 16.5v.01"/>',
    run: '<circle cx="12" cy="12" r="8" stroke-dasharray="4 3"/>',
    action: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    shield: '<path d="M12 3.5 19 6v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.01"/>',
    refresh: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4.5V9h-4.5"/>',
    open: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 14v5H5V7h5"/>',
    key: '<circle cx="8" cy="15" r="3.5"/><path d="m10.5 12.5 8-8M16 7l2 2M14 9l2 2"/>',
    speaker: '<path d="M5 10v4h3l4 3.5v-11L8 10z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    chart: '<path d="M4 20h16"/><path d="M7 16v-4M12 16V7M17 16v-7"/>',
    reset: '<path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M5 4.5V9h4.5"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    resume: '<path d="M8 5.5v13l10.5-6.5z"/>',
    flows: '<rect x="3.5" y="4" width="7" height="5" rx="1.5"/><rect x="13.5" y="15" width="7" height="5" rx="1.5"/><path d="M7 9v4a2.5 2.5 0 0 0 2.5 2.5h4"/>',
    edit: '<path d="M5 19h4L19.5 8.5l-4-4L5 15z"/><path d="m13.5 6.5 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    files: '<path d="M6.5 3.5H14l4 4v13H6.5z"/><path d="M14 3.5V8h4"/><path d="M9.5 12.5h5M9.5 16h5"/>',
    file: '<path d="M6.5 3.5H14l4 4v13H6.5z"/><path d="M14 3.5V8h4"/>',
    image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.5-4.5 3 3 2.5-2.5 4 4"/>',
    upload: '<path d="M12 15V5M7.5 9.5 12 5l4.5 4.5"/><path d="M5 15v4h14v-4"/>',
  };

  // The menu's pages, in order: its label and the one line under the title.
  const PAGES = {
    home: { label: $k('Home'), lead: null },
    chat: { label: $k('Conversation'), lead: null },
    history: { label: $k('History'), lead: $k('Your conversations stay on this computer, in the app\'s folder.') },
    flows: { label: $k('Flows'), lead: $k('Tasks of a few steps that Balu does for you, now or on a schedule. Each one waits for your click before it turns on.') },
    files: { label: $k('Files'), lead: $k('Add a file and ask Balu about it.') },
    connections: { label: $k('Connections'), lead: $k('Your apps come through Composio, a service that bridges them. You sign in on each one\'s page, and I never see your passwords. Linear and Notion can also be linked in the panel, under Abilities.') },
    assistant: { label: $k('Assistant'), lead: $k('How Balu sounds and talks to you. Changes apply from the next reply, no restart.') },
  };
  const q = new URLSearchParams(location.search);
  const startPage = q.get('page') ?? q.get('tab');
  let state = null, page = Object.hasOwn(PAGES, startPage) ? startPage : 'home';

  // What the sidecar sent: the conversation now (its last 200 items), what Balu is doing, the cards waiting for a click,
  // this session's log, and the history list (null until it comes).
  const MAX = 200;
  let room = MAX; // how many items the conversation holds here: all of them once earlier ones were asked for
  let chat = { id: null, items: [] }, now = null, reviews = [], log = [], hist = null, retention = 90, forgot = null;
  let draft = '', stick = true, histQuery = '', histTimer = 0, confirmId = null, shownReview = null;
  let limit = null; // the AI in use hit its limit: the line about it, until the next request
  let keepWant = null, keepAsk = null; // the period picked and not in use yet, and the sidecar's question about it

  // Times and dates, in the app's language.
  const loc = () => JARVIS_I18N.locale;
  const clock = (at) => (Number.isFinite(at) ? new Date(at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' }) : '');
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  function when(at) {
    if (!Number.isFinite(at)) return '';
    const d = new Date(at), days = Math.round((day0(new Date()) - day0(d)) / 864e5);
    if (days === 0) return $t('Today, {0}', clock(at));
    if (days === 1) return $t('Yesterday, {0}', clock(at));
    const same = d.getFullYear() === new Date().getFullYear();
    return `${d.toLocaleDateString(loc(), { day: 'numeric', month: 'short', ...(same ? {} : { year: 'numeric' }) })}, ${clock(at)}`;
  }
  const iso = (at) => (Number.isFinite(at) ? new Date(at).toISOString() : null);

  // ---------------------------------------------------------------- menu
  const nav = $('nav');
  function drawMenu() {
    $('menu').setAttribute('aria-label', $t('Main menu'));
    nav.replaceChildren(...Object.entries(PAGES).map(([id, p]) => el('li', {},
      el('button', { className: 'navi', type: 'button', id: `nav-${id}`, 'data-page': id, 'aria-controls': 'center', 'aria-current': id === page ? 'page' : null, on: { click: () => show(id) } },
        icon(ICONS[id]), el('span', { textContent: $t(p.label) })))));
    const c = $('collapse');
    c.replaceChildren(icon(ICONS.collapse), el('span', { textContent: $t('Collapse') }));
    c.setAttribute('aria-label', $t('Collapse to the compact panel'));
  }
  // Collapse in the middle of the guided tour: the tour is closed first ('collapse', so it can be taken up again later),
  // then the window collapses as always (the listener below, added after this one).
  $('collapse').addEventListener('click', () => { if (tour && (tour.open || state?.tour?.active)) tour.close('collapse'); });
  $('collapse').addEventListener('click', () => send(COLLAPSE));
  // Up and Down (Home, End) move along the menu; Tab leaves it; Enter or Space opens the page.
  nav.addEventListener('keydown', (e) => {
    const all = [...nav.querySelectorAll('.navi')], i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    all[(to + all.length) % all.length].focus();
  });

  // ---------------------------------------------------------------- the page in the middle
  function show(id) {
    if (!Object.hasOwn(PAGES, id)) id = 'home';
    page = id;
    dropKeep(); keyDel = false;
    if (id === 'home') { homeConfirm = false; homeNote = ''; }
    for (const b of nav.querySelectorAll('.navi')) { if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    drawPage();
    if (id === 'history') askHistory();
    else if (id === 'home') { send({ type: 'home_get' }); waitHome(); }
    else if (id === 'connections') { send({ type: 'connections_get' }); send({ type: 'bridge_get' }); }
    else if (id === 'assistant') send({ type: 'assistant_get' });
    else if (id === 'flows') send({ type: 'flows_get' });
    else if (id === 'files') send({ type: 'files_get' });
  }
  function drawPage() {
    const p = PAGES[page], center = $('center');
    center.classList.toggle('is-chat', page === 'chat');
    const head = [el('h1', { className: 'page-title', id: 'page-title', textContent: $t(p.label) }), p.lead && el('p', { className: 'page-lead', textContent: $t(p.lead) })];
    const sec = el('section', { className: `page page-${page}`, id: `page-${page}`, 'aria-labelledby': 'page-title' }, head);
    if (page === 'chat') chatPage(sec);
    else if (page === 'history') historyPage(sec);
    else if (page === 'connections') connectionsPage(sec);
    else if (page === 'assistant') assistantPage(sec);
    else if (page === 'flows') flowsPage(sec);
    else if (page === 'files') filesPage(sec);
    else homePage(sec);
    center.replaceChildren(sec);
    drawNotice();
    if (page === 'flows') foldResults();
    if (page === 'chat') toBottom(true);
  }

  // ---------------------------------------------------------------- one thing to sort out
  // A strip with its button, one at a time: no AI connected, an account that signed out, the AI's limit, a permission
  // that's missing. At the top of Home; in Conversation, the first two show in the middle while it's empty and over the
  // field once it isn't, and the limit always over the field. The button opens where it's sorted out (sidekick.mjs
  // onFix), and the strip goes on its own once it is.
  const ACCOUNTS = { anthropic: 'Claude', openai: 'ChatGPT' };
  const PERMS = { mic: $k('Microphone'), speech: $k('Speech recognition'), screen: $k('Screen recording'), accessibility: $k('Accessibility'), files: $k('Your files') };
  const missing = (id) => Array.isArray(state?.permsMissing) && state.permsMissing.includes(id);
  const deaf = () => state?.voice?.on === true && (missing('mic') || missing('speech')); // voice on, and nothing it says gets here
  function noticeNow() {
    const all = Array.isArray(state?.providers) ? state.providers : null; // not here yet: nothing is said to be missing
    const mine = all?.find((p) => p.id === state.model?.provider);
    if (mine && !mine.on && mine.method !== 'local') return { what: 'account', text: $t('Your {0} account signed out. Sign in again.', ACCOUNTS[mine.id] ?? mine.label), go: $t('Sign in') };
    if (all && !all.some((p) => p.on)) return { what: 'account', none: true, text: $t('Connect an AI so I can answer.'), go: $t('Connect') };
    if (limit) return { what: 'ai', text: limit, go: $t('Change AI') };
    const id = Object.keys(PERMS).find((k) => missing(k) && (state.voice?.on !== false || (k !== 'mic' && k !== 'speech')));
    return id ? { what: 'permission', id, text: $t('The {0} permission is missing.', $t(PERMS[id])), go: $t('Fix') } : null;
  }
  const fix = (what, id) => send({ type: 'fix', what, ...(id ? { id } : {}), via: 'click' });
  const noticeBar = (n) => [icon(ICONS.alert), el('p', { className: 'notice-text', textContent: n.text }),
    el('button', { className: 'btn primary notice-go', 'data-k': 'notice-go', type: 'button', textContent: n.go, on: { click: () => fix(n.what, n.id) } })];
  const noticeBox = (id) => el('div', { className: 'notice-bar', id, role: 'status', hidden: true });
  // Two things to ask, for a page with nothing in it: a click puts the words in Conversation's field, and never sends them.
  const START = {
    home: [$k('What you ask shows up here.'), $k('Remind me in 10 minutes to stretch.'), $k('What is on my screen?')],
    chat: [$k('Type or speak. I answer here.'), $k('Sum up what is open on my screen.'), $k('Write an email asking for more time.')],
  };
  const startBox = (id) => el('div', { className: 'start', id: `${id}-start` }, el('p', { className: 'start-line', textContent: $t(START[id][0]) }),
    el('div', { className: 'start-asks' }, START[id].slice(1).map((x) => el('button', { className: 'start-ask', 'data-k': 'start-ask', type: 'button', textContent: $t(x), on: { click: () => putAsk($t(x)) } }))));
  function putAsk(text) {
    const known = Object.values(START).flatMap((l) => l.slice(1)).some((x) => $t(x) === draft.trim());
    draft = draft.trim() && !known ? `${draft.trimEnd()}\n${text}` : text; // what you were writing stays
    if (page !== 'chat') show('chat');
    const i = $('chat-input');
    i.value = draft; grow(i); i.focus(); i.setSelectionRange(draft.length, draft.length);
  }
  // Only what changed is drawn again: a strip already there keeps the focus.
  function drawNotice() {
    const n = noticeNow(), put = (b, x) => {
      const sig = x ? JSON.stringify(x) : '';
      if (!b || (b.dataset.sig ?? '') === sig) return;
      b.dataset.sig = sig; b.hidden = !x; b.replaceChildren(...(x ? noticeBar(x) : []));
    };
    const off = n?.what === 'account'; // nothing answers: the strip takes the place of the examples
    put($('home-notice'), n);
    put($('chat-notice'), n?.what === 'ai' || (off && chat.items.length) ? n : null);
    if (stick && page === 'chat') toBottom(); // the strip took room from the messages: the last one stays in view
    put($('chat-none'), off ? n : null);
    for (const a of $('center').querySelectorAll('.start-asks')) a.hidden = off;
  }
  // Back from the Mac's settings, where a permission may be on by now: looked at again.
  window.addEventListener('focus', () => { if (deaf() || noticeNow()?.what === 'permission') send({ type: 'home_get' }); });

  // ---------------------------------------------------------------- Conversation
  // Large messages in order: what you said (a mic for speech, keys for typed text), Balu's replies (the last one grows
  // while it speaks) and a short card for each action. Below, the field, Send and the mic, as in the compact panel.
  const RESULTS = { ok: $k('Done§action'), error: $k("Didn't work"), running: $k('Running…'), cancelled: $k('Cancelled§action'), refused: $k('Declined§sign') };
  const RESULT_ICONS = { ok: ICONS.check, error: ICONS.alert, running: ICONS.run, cancelled: ICONS.cross, refused: ICONS.cross };
  const appOf = (a) => (a?.app ? String(a.app) : 'Mac');
  function approvedBadge(approved) {
    if (approved === true) return el('span', { className: 'badge is-approved' }, icon(ICONS.shield), el('span', { textContent: $t('Approved by you') }));
    return null;
  }
  function itemNode(it) {
    const time = el('time', { className: 'msg-time', textContent: clock(it.at), dateTime: iso(it.at) });
    if (it.role === 'action') {
      const a = it.action ?? {}, no = a.approved === false; // a no to its card (or no answer) isn't a failure
      const res = no ? 'refused' : Object.hasOwn(RESULTS, a.result) ? a.result : 'running';
      return el('li', { className: `msg act is-${res}`, 'data-id': it.id },
        el('div', { className: 'act-card' },
          el('span', { className: 'act-icon', 'aria-hidden': 'true' }, icon(ICONS.action)),
          el('div', { className: 'act-body' },
            el('p', { className: 'act-what', textContent: a.what || it.text || '' }),
            el('p', { className: 'act-meta' }, el('span', { className: 'act-app', textContent: appOf(a) }), el('span', { className: 'dot', 'aria-hidden': 'true', textContent: '·' }), time),
            (no || res === 'error') && a.reason ? el('p', { className: 'act-reason', textContent: String(a.reason) }) : null),
          el('div', { className: 'act-badges' },
            el('span', { className: `badge is-${res}` }, icon(RESULT_ICONS[res]), el('span', { textContent: no && a.unanswered ? $t('No answer§sign') : $t(RESULTS[res]) })),
            approvedBadge(a.approved))));
    }
    const user = it.role === 'user';
    const via = user && it.via === 'voice' ? el('span', { className: 'via', title: $t('Said by voice') }, icon(ICONS.mic), el('span', { className: 'sr-only', textContent: $t('Said by voice') }))
      : user && it.via === 'text' ? el('span', { className: 'via', title: $t('Typed') }, icon(ICONS.keys), el('span', { className: 'sr-only', textContent: $t('Typed') }))
        : null;
    return el('li', { className: `msg ${user ? 'from-user' : 'from-balu'}`, 'data-id': it.id },
      el('div', { className: 'msg-meta' }, el('span', { className: 'who', textContent: user ? $t('You§chat') : state?.name || 'Balu' }), via, time),
      user ? el('div', { className: 'bubble', textContent: it.text ?? '' }) : putText(el('div', { className: 'bubble is-md' }), it.text, it.partial));
  }
  function chatPage(sec) {
    const list = el('ol', { className: 'chat-list', id: 'chat-list', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions text', 'aria-label': $t('Messages') }, chat.items.map(itemNode));
    const scroller = el('div', { className: 'chat-scroll', id: 'chat-scroll', tabIndex: 0, 'aria-label': $t('Conversation'), on: { scroll: onChatScroll } },
      el('button', { className: 'btn ghost chat-more', id: 'chat-more', type: 'button', hidden: !earlier(), on: { click: askEarlier } }, icon(ICONS.history), el('span', { textContent: $t('Show earlier messages') })),
      list, el('div', { className: 'chat-empty', id: 'chat-empty', hidden: chat.items.length > 0 }, startBox('chat'), noticeBox('chat-none')));
    const jump = el('button', { className: 'chat-jump', id: 'chat-jump', type: 'button', hidden: true, on: { click: () => { toBottom(true); $('chat-input')?.focus(); } } },
      icon(ICONS.down), el('span', { textContent: $t('New messages') }));
    const input = el('textarea', { className: 'chat-input', id: 'chat-input', rows: 1, value: draft, placeholder: $t('Type a message'), 'aria-label': $t('Message to {0}', state?.name || 'Balu'), 'aria-describedby': 'chat-keys',
      on: { input: () => { draft = input.value; grow(input); }, keydown: onChatKey } });
    const form = el('form', { className: 'composer', id: 'composer', on: { submit: (e) => { e.preventDefault(); sendChat(); } } },
      el('button', { className: 'mic', id: 'chat-talk', type: 'button', title: $t('Talk'), 'aria-label': $t('Talk'), on: { click: () => send({ type: 'talk' }) } }, icon(ICONS.mic)),
      input,
      el('button', { className: 'send', id: 'chat-send', type: 'submit', 'aria-label': $t('Send') }, el('span', { textContent: $t('Send') }), icon(ICONS.send)));
    sec.append(el('div', { className: 'chat-wrap' }, scroller, jump), noticeBox('chat-notice'), form, el('p', { className: 'chat-keys', id: 'chat-keys', textContent: $t('Enter sends. Shift+Enter starts a new line.') }));
    drawForgot(list);
    requestAnimationFrame(() => grow(input));
  }
  // What was just forgotten, with Undo, among the messages by time (review-card.js forgotNotices). Never kept: it goes
  // when Undo does.
  function drawForgot(list = $('chat-list')) {
    if (!list) return;
    list.querySelectorAll('.msg.notice').forEach((n) => n.remove());
    for (const n of window.BaluLive.forgotNotices(forgot, $t, (type, id) => send({ type, ...(id ? { id } : {}) }))) {
      const later = chat.items.find((it) => it.at > n.at), li = el('li', { className: 'msg notice', 'data-forgot': n.id }, n.el);
      list.insertBefore(li, later ? list.querySelector(`[data-id="${CSS.escape(String(later.id))}"]`) : null);
    }
  }
  const grow = (t) => { t.style.height = 'auto'; t.style.height = `${Math.min(160, t.scrollHeight)}px`; };
  // Enter sends; Shift+Enter is a new line; while an accent or a CJK word is being composed, Enter is the input method's.
  function onChatKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); sendChat(); }
  }
  // With no AI connected the words stay in the field: they go once the conversation has them (the sidecar answers a few
  // things on its own). If it had no AI after all (chat_refused), they come back, before anything typed since.
  let last = '', kept = null; // the last text sent; the one still in the field
  function sendChat() {
    const input = $('chat-input'), text = (input?.value ?? draft).trim();
    if (!text) return;
    const all = Array.isArray(state?.providers) ? state.providers : null;
    kept = all && !all.some((p) => p.on) ? text : null; last = text;
    send({ type: 'chat_send', text });
    if (kept === null) setDraft('');
    input?.focus();
    toBottom(true);
  }
  function setDraft(text) {
    const input = $('chat-input');
    draft = text; if (input) { input.value = text; grow(input); }
  }
  function takenChat(it) {
    if (kept === null || it?.role !== 'user' || it.text !== kept.slice(0, 4000).trim()) return;
    if (draft.trim() === kept) setDraft('');
    kept = null;
  }
  function refusedChat(cut) { // cut: at most 4000 characters of it
    const text = last.startsWith(cut) ? last : cut, input = $('chat-input');
    if (!text || text === kept || `\n${draft.trim()}\n`.includes(`\n${text}\n`)) return; // still there
    const at = input?.selectionStart ?? 0, before = draft.trim() ? `${text}\n` : text;
    setDraft(draft.trim() ? before + draft : text);
    if (input && document.activeElement === input) input.setSelectionRange?.(before.length + at, before.length + at);
  }
  // The newest stays in view unless you scrolled up to read; then a button takes you back down.
  function onChatScroll() {
    const s = $('chat-scroll');
    stick = s.scrollHeight - s.scrollTop - s.clientHeight < 48;
    if (stick) $('chat-jump').hidden = true;
  }
  function toBottom(force) {
    const s = $('chat-scroll');
    if (!s) return;
    if (force) stick = true;
    if (stick) { s.scrollTop = s.scrollHeight; $('chat-jump').hidden = true; } else $('chat-jump').hidden = false;
  }
  // The window gets the last 200 messages. An item's id ends in its number in the conversation: the first one's says how
  // many came before it, and those come 200 at a time when asked for, with what's being read staying in place.
  const earlier = () => Number(/:(\d+)$/.exec(String(chat.items[0]?.id ?? ''))?.[1] ?? 0);
  function askEarlier() { $('chat-more').disabled = true; send({ type: 'history_open', id: chat.id, before: earlier() }); }
  // A message shown on its own (a flow's result): earlier ones are asked for until it's here.
  let finding = null, found = null; // found: { id, at }, shown again if the conversation is redrawn right after (just opened)
  function openItem(id) {
    if (String(id).startsWith(`${chat.id}:`)) findItem(id);
    else { finding = id; send({ type: 'history_open', id: String(id).split(':')[0] }); }
  }
  function findItem(id) {
    if (page !== 'chat') show('chat');
    const li = $('chat-list').querySelector(`[data-id="${CSS.escape(String(id))}"]`), n = Number(/:(\d+)$/.exec(String(id))?.[1]);
    finding = null;
    if (!li) { if (n < earlier()) { finding = id; askEarlier(); } return; }
    found = { id, at: Date.now() };
    stick = false;
    li.scrollIntoView({ block: 'start' });
    li.classList.add('is-found');
    li.tabIndex = -1; li.focus({ preventScroll: true });
  }
  function gotEarlier(m) {
    const have = new Set(chat.items.map((x) => x.id)), items = m.id === chat.id && Array.isArray(m.items) ? m.items.filter((x) => x?.id != null && !have.has(x.id)) : [];
    const list = $('chat-list'), s = $('chat-scroll'), from = s ? s.scrollHeight - s.scrollTop : 0, more = $('chat-more'), had = more && document.activeElement === more;
    room = Infinity; chat.items.unshift(...items);
    if (!list) return;
    list.prepend(...items.map(itemNode));
    more.disabled = false; more.hidden = !earlier();
    drawForgot();
    s.scrollTop = s.scrollHeight - from;
    if (had && more.hidden) s.focus({ preventScroll: true });
    if (finding && items.length) findItem(finding);
  }
  // New and changed items go in place (the field, your selection and the scroll stay as they are).
  function putItem(it) {
    if (!it || it.id == null) return;
    const i = chat.items.findIndex((x) => x.id === it.id);
    if (i >= 0) chat.items[i] = it; else chat.items.push(it);
    const list = $('chat-list');
    if (list) {
      const old = list.querySelector(`[data-id="${CSS.escape(String(it.id))}"]`);
      if (old) old.replaceWith(itemNode(it)); else list.append(itemNode(it));
    }
    while (chat.items.length > room) { const gone = chat.items.shift(); list?.querySelector(`[data-id="${CSS.escape(String(gone.id))}"]`)?.remove(); }
    if ($('chat-more')) $('chat-more').hidden = !earlier();
    if ($('chat-empty')) $('chat-empty').hidden = chat.items.length > 0;
    if (chat.items.length === 1) drawNotice(); // the notice was in the empty page
    toBottom(false);
  }
  // The reply Balu is speaking: its text so far replaces what's shown (the item may not exist yet).
  function updateItem(itemId, text) {
    let it = chat.items.find((x) => x.id === itemId);
    if (!it) { putItem({ id: itemId, role: 'assistant', via: null, text, at: Date.now(), partial: true }); return; }
    it.text = text; it.partial = true;
    const b = $('chat-list')?.querySelector(`[data-id="${CSS.escape(String(itemId))}"] .bubble`);
    if (b) putText(b, text, true);
    toBottom(false);
  }

  // ---------------------------------------------------------------- History
  // The conversations, newest first: search (as you type), open (it goes on in Conversation), delete (after a confirm
  // step here on the page) and how long they're kept (30 days, 90 days or always; 90 unless you pick another). A period
  // that would delete conversations asks first, here too: the sidecar counts them and changes nothing until Delete sends
  // its question's key back. Meanwhile the period in use stays checked; picking it is Cancel.
  const KEEP = [[30, $k('30 days')], [90, $k('90 days')], [0, $k('Always§keep')]];
  function historyPage(sec) {
    const search = el('input', { className: 'hist-search', id: 'hist-search', type: 'search', value: histQuery, placeholder: $t('Search by a word'), 'aria-label': $t('Search conversations'), autocomplete: 'off', spellcheck: false,
      on: { input: () => { histQuery = search.value; keepScope(); clearTimeout(histTimer); histTimer = setTimeout(askHistory, 250); }, keydown: (e) => { if (e.key === 'Escape' && search.value) { search.value = ''; histQuery = ''; keepScope(); askHistory(); } } } });
    const keep = el('fieldset', { className: 'keep', id: 'hist-keep' }, el('legend', { textContent: $t('Keep conversations for') }),
      el('div', { className: 'keep-opts' }, KEEP.map(([days, label]) => el('label', { className: 'keep-opt' },
        el('input', { type: 'radio', name: 'keep', 'data-k': `keep:${days}`, value: String(days), checked: days === retention, on: { change: () => pickKeep(days), click: () => { if (days === retention && keepWant != null) pickKeep(days); } } }),
        el('span', { textContent: $t(label) })))));
    sec.append(
      el('div', { className: 'hist-tools' }, el('div', { className: 'search-box' }, icon(ICONS.search), search), keep),
      ...(keepAsk ? [keepBox()] : []),
      el('ul', { className: 'hist-list', id: 'hist-list', 'aria-label': $t('Conversations') }),
      el('p', { className: 'hist-note', id: 'hist-note', role: 'status' }));
    drawHistoryList();
  }
  const keepRadios = () => [...document.querySelectorAll('#hist-keep input')];
  const checkKeep = () => { for (const r of keepRadios()) r.checked = Number(r.value) === retention; };
  function pickKeep(days) {
    keepWant = days;
    drawKeep(null); checkKeep();
    send({ type: 'history_retention', days });
  }
  // No to the question, or the page left with it open. One still on its way is dropped when it comes (gotKeep).
  function dropKeep() {
    if (keepAsk) send({ type: 'history_retention', cancel: keepAsk.key });
    keepWant = null;
    drawKeep(null);
  }
  $('collapse').addEventListener('click', dropKeep, true); // before the window collapses
  const keepCount = () => $n(keepAsk.count, '{0} conversation will be deleted.', '{0} conversations will be deleted.');
  // With a search on, the list shows fewer than the question counts: it says so.
  const scopeText = () => (histQuery.trim() ? ` ${$t('This counts your whole History, not just the search.')}` : '');
  const keepScope = () => { const n = $('keep-scope'); if (n) n.textContent = scopeText(); };
  function keepBox() {
    const { days, key } = keepAsk;
    const cancel = () => { dropKeep(); keepRadios().find((r) => r.checked)?.focus(); };
    const yes = (e) => {
      if (e.detail > 1) { $('keep-cancel').focus(); return; } // the second click of a double-click: a new question may have just come up under it
      send({ type: 'history_retention', days, confirm: key }); askHistory();
    };
    return el('div', { className: 'flow-ask is-delete', id: 'keep-confirm', role: 'group', 'aria-labelledby': 'keep-ask', on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
      el('p', { className: 'hist-ask', id: 'keep-ask' }, el('strong', { id: 'keep-count', textContent: keepCount() }), ' ', el('span', { textContent: $t('No messages in more than {0} days. This cannot be undone.', days) }),
        el('span', { id: 'keep-scope', textContent: scopeText() })),
      el('div', { className: 'hist-ask-buttons' },
        el('button', { className: 'btn ghost', id: 'keep-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
        el('button', { className: 'btn danger', id: 'keep-yes', type: 'button', on: { click: yes } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
  }
  // The question, put up (Cancel gets the focus) or taken down; the same one again only has its count brought up to date.
  function drawKeep(ask) {
    const old = $('keep-confirm'), same = old && ask?.key === keepAsk?.key;
    keepAsk = ask;
    if (same) { if ($('keep-count').textContent !== keepCount()) $('keep-count').textContent = keepCount(); return; }
    old?.remove();
    if (!ask) return;
    document.querySelector('.hist-tools').after(keepBox());
    $('keep-cancel').focus();
  }
  // The period in use and the question, with each History that comes.
  function gotKeep(m) {
    if ([0, 30, 90].includes(m.retention)) retention = m.retention;
    if (keepWant === retention) keepWant = null;
    if (m.ask !== undefined) {
      const mine = m.ask && page === 'history' && m.ask.days === keepWant, inside = $('keep-confirm')?.contains(document.activeElement);
      if (m.ask && !mine) send({ type: 'history_retention', cancel: m.ask.key }); // came late: the page was left, or another period picked
      drawKeep(mine ? m.ask : null);
      checkKeep();
      if (inside && !keepAsk) keepRadios().find((r) => r.checked)?.focus();
    } else checkKeep();
  }
  function askHistory() {
    const query = histQuery.trim();
    send({ type: 'history_list', ...(query ? { query } : {}) });
  }
  function drawHistoryList() {
    const list = $('hist-list'), note = $('hist-note');
    if (!list) return;
    const items = hist?.items ?? null, query = histQuery.trim();
    note.textContent = items == null ? $t('Loading…') : items.length ? '' : query ? $t('No conversation has "{0}".', query) : $t('No conversations yet. They show up here after you talk to Balu.');
    note.hidden = !note.textContent;
    list.replaceChildren(...(items ?? []).map((h) => {
      const title = h.title || $t('Untitled conversation');
      if (h.id === confirmId) {
        const cancel = () => { confirmId = null; drawHistoryList(); $('hist-list').querySelector(`[data-id="${CSS.escape(String(h.id))}"] .hist-del`)?.focus(); };
        return el('li', { className: 'hist-row is-confirm', 'data-id': h.id, role: 'group', 'aria-labelledby': `hc-${h.id}`, on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
          el('p', { className: 'hist-ask', id: `hc-${h.id}` }, el('strong', { textContent: $t('Delete "{0}"?', title) }), ' ', el('span', { textContent: $t('It is removed from this computer and cannot be undone.') })),
          el('div', { className: 'hist-ask-buttons' },
            el('button', { className: 'btn ghost hist-cancel', 'data-k': 'hist-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
            el('button', { className: 'btn danger hist-confirm', 'data-k': 'hist-confirm', type: 'button', on: { click: () => removeConversation(h.id) } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
      }
      const current = chat.id != null && h.id === chat.id;
      return el('li', { className: `hist-row${current ? ' is-current' : ''}`, 'data-id': h.id },
        el('button', { className: 'hist-open', 'data-k': 'hist-open', type: 'button', 'aria-label': $t('Open "{0}"', title), on: { click: () => send({ type: 'history_open', id: h.id }) } },
          el('span', { className: 'hist-title', textContent: title }),
          el('span', { className: 'hist-sub' },
            el('time', { textContent: when(h.updatedAt ?? h.startedAt), dateTime: iso(h.updatedAt ?? h.startedAt) }),
            Number.isFinite(h.count) ? el('span', { textContent: $n(h.count, '{0} message', '{0} messages') }) : null,
            current ? el('span', { className: 'badge is-current', textContent: $t('Open now') }) : null)),
        el('button', { className: 'hist-del', 'data-k': 'hist-del', type: 'button', title: $t('Delete§history'), 'aria-label': $t('Delete "{0}"', title), on: { click: () => { confirmId = h.id; drawHistoryList(); $('hist-list').querySelector('.hist-cancel')?.focus(); } } }, icon(ICONS.trash)));
    }));
  }
  function removeConversation(id) {
    send({ type: 'history_remove', id });
    const rows = hist?.items ?? [], i = rows.findIndex((h) => h.id === id);
    if (hist) hist.items = rows.filter((h) => h.id !== id);
    confirmId = null;
    drawHistoryList();
    const next = $('hist-list')?.querySelectorAll('.hist-open')[Math.max(0, Math.min(i, (hist?.items.length ?? 0) - 1))];
    (next ?? $('hist-search'))?.focus();
    $('hist-note').hidden = false; $('hist-note').textContent = $t('Conversation deleted.');
    askHistory();
  }

  // ---------------------------------------------------------------- Home
  // A greeting for the time of day, three numbers and the last 14 days, yours by voice and typed, as stacked bars drawn
  // here with plain elements (no library, nothing loaded). The sidecar counts it all from the History's own files on
  // this computer, so the numbers match the History, and approved actions are the log's "Approved" ones (approved with
  // a click on the review card). "Reset statistics" asks first, here on the page, as deleting a conversation does; the
  // conversations themselves stay.
  const STATS = [['conversations', $k('Conversations'), $k('Kept in your History')], ['messages', $k('Messages'), $k("Yours and Balu's")], ['approved', $k('Approved actions'), $k('Approved with your click')]];
  let home = null, homeConfirm = false, homeNote = '', homeWait = 0;
  // If the numbers don't come (the sidecar couldn't count them), the page doesn't stay on "Loading…": after a few
  // seconds it shows what a fresh start shows, all zeros, with a short note, and asks once more. The real numbers
  // replace it whenever they arrive.
  const HOME_WAIT = 5000;
  const LATE = $k("The numbers haven't loaded yet. They show up here when they arrive.");
  function emptyDays() {
    const d = new Date(); d.setHours(12, 0, 0, 0);
    return Array.from({ length: 14 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() - 13 + i); return { date: dayKey(x), voice: 0, text: 0 }; });
  }
  function waitHome() {
    if (home || homeWait) return;
    homeWait = setTimeout(() => {
      homeWait = 0;
      if (home) return;
      home = { name: '', totals: {}, days: emptyDays(), since: null, late: true };
      redraw('home');
      send({ type: 'home_get' });
    }, HOME_WAIT);
  }
  const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const dayOf = (date) => { const [y, m, d] = String(date).split('-').map(Number); return new Date(y, m - 1, d); };
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // The chart's top: a round number above the busiest day (its middle line is a whole number too).
  // A number too long to read (100,000 on) is written short, 123K, with all of it on hover.
  const LONG = 1e5;
  const full = (n) => (n < LONG ? String(n) : n.toLocaleString(loc()));
  const short = (n, small = String) => (n < LONG ? small(n) : n.toLocaleString(loc(), { notation: 'compact', maximumSignificantDigits: 3 }));
  const niceMax = (n) => { if (n <= 4) return 4; const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= n); };
  function greeting(name) {
    const h = new Date().getHours();
    const key = h >= 5 && h < 12 ? $k('Good morning, {0}') : h >= 12 && h < 18 ? $k('Good afternoon, {0}') : $k('Good evening, {0}');
    return $t(key, name || '').replace(/[,\s]+$/, '');
  }
  function homePage(sec) {
    sec.append(noticeBox('home-notice'));
    if (!home) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    const t = home.totals, none = home.days.every((d) => !count(d.voice) && !count(d.text)), fresh = none && !home.late && STATS.every(([k]) => !count(t[k]));
    sec.append(...filled(
      el('p', { className: 'home-hello', id: 'home-hello', textContent: greeting(home.name) }),
      el('p', { className: 'page-lead', textContent: $t('Counted on this computer, from your History. Nothing is sent anywhere.') }),
      fresh ? startBox('home') : null,
      el('ul', { className: 'stats', id: 'home-stats' }, STATS.map(([k, label, hint]) => el('li', { className: `card stat is-${k}`, 'data-stat': k },
        el('span', { className: 'stat-n', title: count(t[k]) < LONG ? null : full(count(t[k])), textContent: short(count(t[k]), (n) => n.toLocaleString(loc())) }),
        el('span', { className: 'stat-label', textContent: $t(label) }),
        el('span', { className: 'stat-hint', textContent: $t(hint) })))),
      chartCard(home.days, none, fresh),
      resetRow(none && STATS.every(([k]) => !count(t[k])))));
  }
  function chartCard(days, none, fresh) {
    const top = niceMax(Math.max(0, ...days.map((d) => count(d.voice) + count(d.text)))), today = dayKey(new Date());
    const pct = (n) => `${Math.round((n / top) * 1000) / 10}%`;
    const cols = days.map((d) => {
      const v = count(d.voice), x = count(d.text), date = dayOf(d.date), label = date.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
      const day = date.toLocaleDateString(loc(), { weekday: 'short' }).replace(/\.$/, '').slice(0, 3);
      const bar = el('span', { className: 'bar' }, el('span', { className: 'seg is-voice' }), el('span', { className: 'seg is-text' }));
      bar.setAttribute('style', `height: ${pct(v + x)}`);
      bar.children[0].setAttribute('style', `flex-grow: ${v}`); bar.children[1].setAttribute('style', `flex-grow: ${x}`);
      return el('li', { className: `col${d.date === today ? ' is-today' : ''}`, 'data-date': d.date, title: x === 1 ? $t('{0}: {1} by voice, {2} typed§one', label, full(v), full(x)) : $t('{0}: {1} by voice, {2} typed', label, full(v), full(x)) },
        el('span', { className: 'col-plot' }, v + x ? el('span', { className: 'col-n', textContent: short(v + x) }) : null, bar),
        el('span', { className: 'col-day' }, day.slice(0, 1), el('span', { className: 'col-rest', textContent: day.slice(1) })), // a narrow chart keeps the letter (dashboard.css)
        el('span', { className: 'col-date', textContent: String(date.getDate()) }));
    });
    const digits = Math.max(...days.map((d) => String(count(d.voice) + count(d.text)).length)); // long numbers stand up where they'd touch (dashboard.css)
    const legend = (k, label) => el('li', { className: `key is-${k}` }, el('span', { className: 'swatch', 'aria-hidden': 'true' }), el('span', { textContent: $t(label) }));
    return el('section', { className: 'card chart-card', id: 'home-chart', 'aria-labelledby': 'chart-title' },
      el('div', { className: 'chart-head' },
        el('h2', { className: 'card-title', id: 'chart-title' }, icon(ICONS.chart), el('span', { textContent: $t('Last 14 days') })),
        el('ul', { className: 'legend', 'aria-hidden': 'true' }, legend('voice', 'Voice'), legend('text', 'Text'))),
      el('p', { className: 'card-hint', textContent: $t('Your messages each day, by voice and typed.') }),
      el('div', { className: `chart n-${Math.min(digits, 6)}`, 'aria-hidden': 'true' },
        el('div', { className: 'chart-axis' }, el('span', { textContent: short(top) }), el('span', { textContent: short(top / 2) }), el('span', { textContent: '0' })),
        el('ol', { className: 'chart-cols' }, cols),
        none ? el('p', { className: 'chart-empty', id: 'chart-empty', textContent: fresh ? $t('Nothing in these 14 days yet.') : $t('Nothing in these 14 days yet. Talk or type to Balu and it shows up here.') }) : null),
      // The same numbers for a screen reader.
      el('table', { className: 'sr-only', id: 'chart-table' },
        el('caption', { textContent: $t('Last 14 days') }),
        el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: $t('Day') }), el('th', { scope: 'col', textContent: $t('Voice') }), el('th', { scope: 'col', textContent: $t('Text') }))),
        el('tbody', {}, days.map((d) => el('tr', {}, el('th', { scope: 'row', textContent: dayOf(d.date).toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' }) }),
          el('td', { textContent: full(count(d.voice)) }), el('td', { textContent: full(count(d.text)) }))))));
  }
  function resetRow(zero) {
    if (homeConfirm) {
      const cancel = () => { homeConfirm = false; redraw('home'); $('home-reset')?.focus(); };
      return el('div', { className: 'home-reset is-confirm', id: 'home-confirm', role: 'group', 'aria-labelledby': 'home-ask', on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
        el('p', { className: 'hist-ask', id: 'home-ask' }, el('strong', { textContent: $t('Reset the statistics?') }), ' ', el('span', { textContent: $t('The numbers and the chart start again from zero. Your conversations stay in History.') })),
        el('div', { className: 'hist-ask-buttons' },
          el('button', { className: 'btn ghost', id: 'home-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
          el('button', { className: 'btn danger', id: 'home-yes', type: 'button', on: { click: resetStats } }, icon(ICONS.reset), el('span', { textContent: $t('Reset§stats') }))));
    }
    const since = Number.isFinite(home.since) ? home.since : null;
    const note = homeNote ? $t(homeNote) : home.late ? $t(LATE) : since != null ? $t('Counting since {0}.', `${new Date(since).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}, ${clock(since)}`) : '';
    return el('div', { className: 'home-reset' },
      el('p', { className: 'home-note', id: 'home-note', role: 'status', textContent: note }),
      el('button', { className: 'btn ghost', id: 'home-reset', type: 'button', disabled: zero, on: { click: () => { homeConfirm = true; homeNote = ''; redraw('home'); $('home-cancel')?.focus(); } } },
        icon(ICONS.reset), el('span', { textContent: $t('Reset statistics') })));
  }
  function resetStats() {
    send({ type: 'stats_reset' });
    homeConfirm = false; homeNote = $k('Statistics reset.');
    redraw('home');
    const b = $('home-reset');
    (b && !b.disabled ? b : $('center'))?.focus();
  }
  function gotHome(m) {
    clearTimeout(homeWait); homeWait = 0;
    const totals = m.totals && typeof m.totals === 'object' ? m.totals : {};
    const was = JSON.stringify(home);
    const days = (Array.isArray(m.days) ? m.days : []).filter((d) => d && typeof d === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).slice(-14);
    home = { name: String(m.name ?? ''), totals: Object.fromEntries(STATS.map(([k]) => [k, count(totals[k])])), days: days.length ? days : emptyDays(), since: Number.isFinite(m.since) ? m.since : null };
    if (JSON.stringify(home) !== was || $('home-hello')?.textContent !== greeting(home.name)) redraw('home'); // the same numbers: nothing under a click is replaced
  }

  // A page drawn again from what came in, keeping the focus and, in a text field, the caret where it was.
  function redraw(id) {
    if (page !== id) return;
    const a = document.activeElement, fid = a?.id, sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
    const n = $('center').querySelector('.told')?.getBoundingClientRect(), c = $('center').getBoundingClientRect(), seen = !!n && n.bottom > c.top && n.top < c.bottom;
    drawPage();
    const b = fid && $(fid);
    if (b) b.focus();
    if (b && sel && sel[0] != null && typeof b.setSelectionRange === 'function') try { b.setSelectionRange(...sel); } catch {}
    if (seen) showTold();
  }
  // The answer to a click, in the card that was clicked (Connections, Flows): what went wrong, or else the note.
  const told = (id, note, error) => (error ? el('p', { className: 'form-error told', id: `${id}-error`, role: 'alert', textContent: String(error) })
    : note ? el('p', { className: 'conn-note told', id: `${id}-note`, role: 'status', textContent: $t(note) }) : null);
  const showTold = () => $('center').querySelector('.told')?.scrollIntoView?.({ block: 'nearest' });
  // An on/off switch: a button that says whether it's on (Enter and Space flip it).
  const toggle = (props, on) => el('button', { type: 'button', role: 'switch', ...props, className: `switch ${props.className ?? ''}`.trim(), 'aria-checked': on ? 'true' : 'false' },
    el('span', { className: 'knob', 'aria-hidden': 'true' }));

  // ---------------------------------------------------------------- Connections
  // Your own Composio key (the sidecar keeps it only in the Mac's Keychain; this page sees just its last 4 characters)
  // and the apps: the featured ones first, the rest under "More apps". Each app shows its state, turns on and off, and
  // Connect (Reconnect after an error) opens the service's own sign-in in the browser. "Ask before changing" is always
  // on in v2.0. The apps' state is asked for when you click Refresh and, after Connect, on its own for a few minutes (the
  // sign-in happens in the browser, which tells us nothing): when you come back to this window and every SIGN_EVERY, until
  // the app is connected or something fails. Never before a Connect, nor while the window can't be seen.
  const FEATURED = ['gmail', 'googlecalendar', 'googledrive', 'googledocs', 'googlesheets', 'youtube', 'github'];
  const APP_STATES = { connected: $k('Connected'), not_connected: $k('Not connected'), off: $k('Off§connection'), error: $k('Error§connection') };
  let conns = null, moreOpen = false, keyWait = null, refreshing = false, connNote = '', connAt = null, keyDel = false; // keyDel: Remove asks first
  const SIGN_EVERY = 20e3, SIGN_FOR = 5 * 60e3, SIGN_GAP = 5e3;
  let signing = new Set(), signTimer = 0, signUntil = 0, signAsked = 0; // the apps whose sign-in is open in the browser
  // connAt: where the last click was ('key', 'apps', an app's id, or null for none), so its answer shows there.
  const connSay = (at) => (connAt === at ? told('conn', connNote, conns?.error) : null);
  const connTell = (at, note = '') => { connAt = at; connNote = note; keyWait = null; if (conns) conns.error = null; };
  // Saving or removing the key: "Saving…" until the key is there or gone, or an error comes; no answer in KEY_MS is one
  // too (long: checking a key goes to Composio). A late answer still counts.
  const NO_ANSWER = $k("Balu didn't answer, so this may not have been saved. Try again."), KEY_MS = 90e3;
  const keyBusy = () => !!keyWait && !keyWait.late;
  function waitKey(set, note) {
    const w = keyWait = { set, note, late: false };
    setTimeout(() => { if (keyWait !== w) return; w.late = true; connNote = ''; if (conns) conns.error = $t(NO_ANSWER); redraw('connections'); if (page === 'connections') showTold(); }, KEY_MS);
  }
  // Only ever bullets and the last 4 characters, whatever comes in.
  const maskOf = (m) => `••••••••${String(m ?? '').replace(/[•*·\s]/g, '').slice(-4)}`;
  function connectionsPage(sec) {
    const hasKey = !!conns?.key?.set;
    sec.append(...filled(
      el('p', { className: 'conn-privacy', id: 'conn-privacy' }, icon(ICONS.info), el('span', { textContent: $t("About the voice: on Gemini's free plan, Google may use what you say to it.") })),
      connSay(null),
      conns ? keyCard(hasKey) : el('p', { className: 'hist-note', textContent: $t('Loading…') }),
      askCard(),
      conns ? appsCard(hasKey) : null,
      bridge ? bridgeCard() : null));
  }
  function keyCard(hasKey) {
    const head = el('h2', { className: 'card-title', id: 'key-title' }, icon(ICONS.key), el('span', { textContent: $t('Your Composio key') }));
    if (hasKey) {
      return el('section', { className: 'card conn-key is-set', id: 'conn-key', 'aria-labelledby': 'key-title' }, head,
        keyDel ? bridgeAsk('key-del', $t('Delete the key for {0}?', 'Composio'), $t('Delete§history'), () => { keyDel = false; redraw('connections'); $('key-remove')?.focus(); }, removeKey, $t('Connected apps stop working until you paste the key again.')) : el('div', { className: 'key-row' },
          el('code', { className: 'key-mask', id: 'key-mask', textContent: maskOf(conns.key.masked), 'aria-label': $t('Saved key, ending in {0}', maskOf(conns.key.masked).slice(-4)) }),
          el('span', { className: 'key-where' }, icon(ICONS.lock), el('span', { textContent: $t("Kept only in your Mac's Keychain.") })),
          el('button', { className: 'btn ghost key-remove', id: 'key-remove', type: 'button', on: { click: () => { if (keyBusy()) return; keyDel = true; connTell('key'); redraw('connections'); $('key-del-no')?.focus(); } } }, icon(ICONS.trash), el('span', { textContent: $t('Remove§key') }))), connSay('key'));
    }
    const input = el('input', { className: 'key-input', id: 'key-input', type: 'password', autocomplete: 'off', spellcheck: false, placeholder: $t('Paste your key here'), 'aria-describedby': 'key-steps' });
    return el('section', { className: 'card conn-key', id: 'conn-key', 'aria-labelledby': 'key-title' }, head,
      el('ol', { className: 'key-steps', id: 'key-steps' },
        el('li', { textContent: $t('Create a free Composio account of your own at composio.dev.') }),
        el('li', { textContent: $t('In your project settings, open API Keys and create a key.') }),
        el('li', { textContent: $t("Paste it below and click Save. It stays only in your Mac's Keychain.") })),
      el('form', { className: 'key-form', id: 'key-form', autocomplete: 'off', on: { submit: saveKey } },
        el('label', { className: 'sr-only', for: 'key-input', textContent: $t('Composio key') }), input,
        el('button', { className: 'btn primary', id: 'key-save', type: 'submit', disabled: keyBusy() },
          el('span', { textContent: keyBusy() ? $t('Saving…') : $t('Save') }))), connSay('key'));
  }
  // The key goes to the sidecar once and the field is emptied at once: it isn't kept here or shown anywhere.
  function saveKey(e) {
    e?.preventDefault();
    const input = $('key-input');
    if (!input) return;
    const key = input.value.trim();
    input.value = '';
    if (!key) { input.focus(); return; }
    send({ type: 'composio_key_set', key });
    connTell('key'); waitKey(true, $k('Key saved.'));
    const b = $('key-save');
    if (b) { b.disabled = true; b.replaceChildren(el('span', { textContent: $t('Saving…') })); }
  }
  function removeKey() {
    send({ type: 'composio_key_remove' });
    keyDel = false;
    connTell('key', $k('Saving…')); waitKey(false, $k('Key removed.'));
    redraw('connections');
    $('key-remove')?.focus();
    showTold();
  }
  function askCard() {
    return el('section', { className: 'card ask-lock', id: 'ask-lock', 'aria-labelledby': 'ask-name' },
      el('div', { className: 'ask-text' },
        el('h2', { className: 'card-title', id: 'ask-name' }, icon(ICONS.lock), el('span', { textContent: $t('Ask before changing') })),
        el('p', { className: 'card-hint', id: 'ask-why', textContent: $t('Always on in this version: anything that changes your apps waits for your click.') })),
      toggle({ id: 'ask-switch', className: 'is-locked', disabled: true, 'aria-disabled': 'true', 'aria-labelledby': 'ask-name', 'aria-describedby': 'ask-why' }, true));
  }
  function appsCard(hasKey) {
    const apps = (Array.isArray(conns?.apps) ? conns.apps : []).filter((a) => a && a.id != null);
    const rank = (a) => { const i = FEATURED.indexOf(a.id); return i < 0 ? FEATURED.length : i; };
    const featured = apps.filter((a) => a.featured).sort((a, b) => rank(a) - rank(b)), more = apps.filter((a) => !a.featured);
    const busy = refreshing || !!conns?.busy || !!conns?.asking;
    const list = (items, id) => el('ul', { className: 'app-list', id, 'aria-label': $t('Apps') }, items.map((a) => appRow(a, hasKey)));
    return el('section', { className: 'card conn-apps', id: 'conn-apps', 'aria-labelledby': 'apps-title' },
      el('div', { className: 'apps-head' },
        el('h2', { className: 'card-title', id: 'apps-title', textContent: $t('Apps') }),
        el('button', { className: 'btn ghost apps-refresh', id: 'apps-refresh', type: 'button', disabled: busy || !hasKey, 'aria-busy': busy ? 'true' : null, on: { click: refreshApps } },
          icon(ICONS.refresh), el('span', { textContent: busy ? $t('Refreshing…') : $t('Refresh') }))),
      connSay('apps'),
      hasKey ? null : el('p', { className: 'card-hint', id: 'apps-nokey', textContent: $t('Save your key above to connect apps. Balu works normally without them.') }),
      list(featured, 'app-list'),
      more.length ? el('details', { className: 'more-apps', id: 'more-apps', open: moreOpen, on: { toggle: (e) => { moreOpen = e.currentTarget.open; } } },
        el('summary', { id: 'more-sum' }, el('span', { textContent: $t('More apps') }), el('span', { className: 'count', textContent: String(more.length) })),
        list(more, 'app-more')) : null);
  }
  // One thing to do per app: Connect, Reconnect, or its switch. Only a connected app has one, also when it was turned off
  // (to turn it back on); without a key nothing is connected.
  function appRow(a, hasKey) {
    const st = Object.hasOwn(APP_STATES, a.state) && (hasKey || a.state !== 'off') ? a.state : 'not_connected', name = String(a.name || a.id);
    const go = st === 'error' ? $t('Reconnect') : st === 'not_connected' ? $t('Connect') : null;
    const goName = st === 'error' ? $t('Reconnect {0}', name) : $t('Connect {0}', name);
    return el('li', { className: `app-row is-${st}`, 'data-app': a.id },
      el('div', { className: 'app-main' },
        el('span', { className: 'app-name', textContent: name }),
        st === 'error' && a.error ? el('span', { className: 'app-error', textContent: String(a.error) }) : null),
      el('span', { className: `chip is-${st}`, textContent: $t(APP_STATES[st]) }),
      el('div', { className: 'app-go' }, go ? el('button', { className: `btn ${st === 'error' ? 'warn' : 'ghost'} app-connect`, id: `connect-${a.id}`, type: 'button', disabled: !hasKey, 'aria-label': goName, on: { click: () => connectApp(a) } }, icon(ICONS.open), el('span', { textContent: go }))
        : toggle({ className: 'app-switch', 'data-k': 'app-switch', 'aria-label': $t('Use {0}', name), on: { click: () => toggleApp(a) } }, !!a.on)),
      connSay(a.id));
  }
  function connectApp(a) {
    send({ type: 'connection_connect', app: a.id });
    connTell(a.id, $k('The sign-in page opens in your browser. Come back here when you are done.'));
    signing.add(a.id); signAsked = Date.now(); signUntil = signAsked + SIGN_FOR; signTimer ||= setInterval(checkSignIn, SIGN_EVERY);
    redraw('connections');
    showTold();
  }
  function checkSignIn() {
    if (!signing.size || document.hidden || conns?.busy || Date.now() - signAsked < SIGN_GAP) return;
    signAsked = Date.now();
    send({ type: 'connection_refresh' });
    if (signAsked >= signUntil) signingLeft(() => false); // time's up: that was the last one
  }
  const signingLeft = (still) => { signing = new Set([...signing].filter(still)); if (!signing.size) { clearInterval(signTimer); signTimer = 0; } };
  addEventListener('focus', checkSignIn);
  document.addEventListener('visibilitychange', checkSignIn);
  function toggleApp(a) {
    a.on = !a.on; connTell(a.id);
    send({ type: 'connection_toggle', app: a.id, on: a.on });
    const b = $('center').querySelector(`[data-app="${CSS.escape(String(a.id))}"] .app-switch`);
    if (b) b.setAttribute('aria-checked', a.on ? 'true' : 'false');
  }
  function refreshApps() {
    send({ type: 'connection_refresh' });
    refreshing = true; connTell('apps');
    redraw('connections');
  }
  // News while the mouse button is down waits for it to come up: drawing the page again in between would lose the click.
  let pressing = false; const waiting = [];
  const pressed = () => setTimeout(() => { pressing = false; for (const m of waiting.splice(0)) gotConnections(m); });
  addEventListener('pointerdown', () => { pressing = true; }, true);
  for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { if (pressing) pressed(); }, true);
  function gotConnections(m) {
    if (pressing) { waiting.push(m); return; }
    const unasked = !!conns?.asking && !m.asking; // found out as the page opened: told in the Apps card, and nothing moves
    const failed = !!m.error && m.error !== conns?.error && !unasked;
    if (unasked && m.error) connAt ??= 'apps';
    conns = { key: { set: !!m.key?.set, masked: m.key?.set ? maskOf(m.key.masked) : null }, apps: Array.isArray(m.apps) ? m.apps : [], askBeforeChange: true, busy: !!m.busy, asking: !!m.asking, error: m.error ?? null };
    const w = keyWait, done = !!w && !m.busy && conns.key.set === w.set, answered = done || (!!w && !m.busy && !!conns.error);
    if (answered) { keyWait = null; connNote = done ? w.note : ''; } else if (w?.late && !m.busy) conns.error = $t(NO_ANSWER);
    const left = done && !w.set && document.activeElement?.id === 'key-remove';
    if (!m.busy) { refreshing = false; signingLeft((id) => !m.error && conns.key.set && ['not_connected', 'error'].includes(conns.apps.find((a) => a?.id === id)?.state)); }
    if (!conns.key.set) keyDel = false;
    if (connAt && !['key', 'apps'].includes(connAt)) {
      const app = conns.apps.find((a) => a?.id === connAt);
      if (!app) connAt = null;
      if (conns.error || !app || app.state === 'connected') connNote = ''; // signed in: its chip says so
    }
    redraw('connections');
    if (left) $('key-input')?.focus();
    if (answered || failed) showTold();
  }

  // ---------------------------------------------------------------- OpenBot team (hidden)
  // Only with "openbotBridge": true in settings.json (set by hand). Until the sidecar sends a 'bridge' message nothing of
  // it exists here; bridge_get on opening Connections is ignored by a sidecar without the flag. Two places a request can
  // go: an https address and a key that only goes out (never filled in or shown, just "Key saved"), and an on/off switch
  // that only a real click flips. Below, the last requests; the answer comes in OpenBot, not here.
  const BRIDGE_TO = { maestro: 'Maestro', hermes: 'Hermes' };
  const BRIDGE_RESULTS = { sent: $k('Sent§bridge'), failed: $k('Failed§bridge'), refused: $k('Refused§bridge') };
  const BRIDGE_CHIPS = { sent: 'is-connected', failed: 'is-error', refused: 'is-off' };
  let bridge = null, bridgeUrl = {}, bridgeBad = {}, bridgeSaving = null, bridgeDel = null, bridgeClear = false;
  // https only, nothing after "?" (a key could hide there), no user or password, not the key itself. The sidecar checks again.
  function bridgeUrlOk(u, key) {
    if (/[?\s]/.test(u) || (key && u.includes(key))) return false;
    try { const x = new URL(u); return x.protocol === 'https:' && !!x.hostname && !x.username && !x.password; } catch { return false; }
  }
  const bridgeAt = (h) => (typeof h.at === 'string' ? Date.parse(h.at) : Number(h.at));
  const bridgeTarget = (to) => bridge?.targets.find((t) => t.to === to) ?? { to, url: '', hasKey: false, on: false };
  function bridgeCard() {
    return el('section', { className: 'card conn-bridge', id: 'conn-bridge', 'aria-labelledby': 'bridge-title' },
      el('h2', { className: 'card-title', id: 'bridge-title' }, icon(ICONS.send), el('span', { textContent: $t('OpenBot team') })),
      el('p', { className: 'card-hint', id: 'bridge-where', textContent: $t('The answer arrives in OpenBot, not here.') }),
      el('p', { className: 'card-hint', id: 'bridge-how', textContent: $t('Off when saved. Turning on takes a mouse click.') }),
      bridge.error ? el('p', { className: 'form-error', id: 'bridge-error', role: 'alert', textContent: bridge.error }) : null,
      Object.keys(BRIDGE_TO).map((to) => bridgeRow(bridgeTarget(to))),
      bridgeHistory());
  }
  function bridgeRow(t) {
    const to = t.to, name = BRIDGE_TO[to], id = `bridge-${to}`;
    const url = el('input', { className: 'key-input bridge-url', id: `${id}-url`, type: 'url', value: bridgeUrl[to] ?? t.url, autocomplete: 'off', spellcheck: false, placeholder: $t('Address (https)'), 'aria-label': $t('Address for {0}', name), on: { input: () => { bridgeUrl[to] = url.value; } } });
    const key = el('input', { className: 'key-input bridge-key', id: `${id}-key`, type: 'password', autocomplete: 'off', spellcheck: false, placeholder: $t('Paste your key here'), 'aria-label': $t('Key for {0}', name) });
    const saving = bridgeSaving === to;
    return el('div', { className: 'bridge-target', id, role: 'group', 'aria-labelledby': `${id}-name`, 'data-to': to },
      el('div', { className: 'bridge-head' },
        el('h3', { className: 'app-name', id: `${id}-name`, textContent: name }),
        // Only a real mouse click (as Approve in Flows): not reached with Tab, Enter and Space do nothing.
        toggle({ className: 'bridge-switch', id: `${id}-on`, tabIndex: -1, disabled: !t.on && (!t.hasKey || !t.url), 'aria-label': $t('Use {0}', name), 'aria-describedby': 'bridge-how',
          on: clickOnly(arm(`bridge:${to}:${t.on}`), () => toggleBridge(t)) }, t.on)),
      to === 'hermes' ? el('p', { className: 'card-hint', textContent: $t('Only when you ask for Hermes.') }) : null,
      el('form', { className: 'key-form bridge-form', autocomplete: 'off', on: { submit: (e) => { e.preventDefault(); saveBridge(to); } } },
        url, key,
        el('button', { className: 'btn primary bridge-save', id: `${id}-save`, type: 'submit', disabled: saving }, el('span', { textContent: saving ? $t('Saving…') : $t('Save') }))),
      bridgeBad[to] ? el('p', { className: 'form-error', id: `${id}-bad`, role: 'alert', textContent: $t('Use an https address, with no "?".') }) : null,
      !t.hasKey ? null
        : bridgeDel === to ? bridgeAsk(`${id}-del`, $t('Delete the key for {0}?', name), $t('Delete§history'), () => { bridgeDel = null; redraw('connections'); $(`${id}-forget`)?.focus(); }, () => forgetBridge(to))
          : el('div', { className: 'key-row' },
            el('span', { className: 'key-where', id: `${id}-has` }, icon(ICONS.lock), el('span', { textContent: $t('Key saved') })),
            el('button', { className: 'btn ghost key-remove bridge-forget', id: `${id}-forget`, type: 'button', on: { click: () => { bridgeDel = to; redraw('connections'); $(`${id}-del-no`)?.focus(); } } }, icon(ICONS.trash), el('span', { textContent: $t('Delete key') }))));
  }
  // Asks first, on the row (as Delete in Files), for the Composio key too; Esc is Cancel, and the second click of a double
  // click on the button that asked isn't a yes.
  function bridgeAsk(id, question, yes, cancel, go, note) {
    return el('div', { className: 'flow-ask is-delete', role: 'group', 'aria-labelledby': `${id}-q`, 'aria-describedby': note ? `${id}-note` : null, on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
      el('p', { className: 'hist-ask', id: `${id}-q` }, el('strong', { textContent: question })),
      note ? el('p', { className: 'hist-ask', id: `${id}-note` }, el('span', { textContent: note })) : null,
      el('div', { className: 'hist-ask-buttons' },
        el('button', { className: 'btn ghost', id: `${id}-no`, type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
        el('button', { className: 'btn danger', id: `${id}-yes`, type: 'button', on: { click: (e) => { if (e.detail > 1) $(`${id}-no`).focus(); else go(); } } }, icon(ICONS.trash), el('span', { textContent: yes }))));
  }
  function bridgeHistory() {
    const items = bridge.history.slice().sort((a, b) => (bridgeAt(b) || 0) - (bridgeAt(a) || 0)); // newest first
    return el('div', { className: 'bridge-hist' },
      el('h3', { className: 'flow-list-title', id: 'bridge-hist-title', textContent: $t('Requests sent') }),
      items.length ? el('ul', { className: 'app-list bridge-list', id: 'bridge-list', 'aria-labelledby': 'bridge-hist-title' }, items.map((h) => {
        const st = Object.hasOwn(BRIDGE_RESULTS, h.status) ? h.status : 'failed';
        const at = bridgeAt(h);
        return el('li', { className: `bridge-item is-${st}`, 'data-id': h.id },
          el('div', { className: 'app-main' },
            el('span', { className: 'bridge-text', textContent: String(h.text ?? '') }),
            el('span', { className: 'card-hint' }, el('time', { textContent: when(at), dateTime: iso(at) }), ' · ', BRIDGE_TO[h.to] ?? String(h.to ?? ''))),
          el('span', { className: `chip ${BRIDGE_CHIPS[st]}`, textContent: $t(BRIDGE_RESULTS[st]) + (st === 'failed' && Number.isFinite(h.code) ? ` (${h.code})` : '') }));
      })) : el('p', { className: 'card-hint', id: 'bridge-none', textContent: $t('No requests yet.') }),
      !items.length ? null
        : bridgeClear ? bridgeAsk('bridge-clear', $t('Clear the request history?'), $t('Clear'), () => { bridgeClear = false; redraw('connections'); $('bridge-clear-btn')?.focus(); }, clearBridge)
          : el('div', { className: 'flow-buttons' }, el('button', { className: 'btn ghost', id: 'bridge-clear-btn', type: 'button', on: { click: () => { bridgeClear = true; redraw('connections'); $('bridge-clear-no')?.focus(); } } }, icon(ICONS.trash), el('span', { textContent: $t('Clear history') }))));
  }
  // The key goes once and the field is emptied at once, whatever happens next.
  function saveBridge(to) {
    const u = $(`bridge-${to}-url`), k = $(`bridge-${to}-key`);
    const url = (u?.value ?? '').trim(), key = (k?.value ?? '').trim();
    if (k) k.value = '';
    if (url && !bridgeUrlOk(url, key)) { bridgeBad[to] = true; redraw('connections'); $(`bridge-${to}-url`)?.focus(); return; }
    bridgeBad[to] = false;
    if (!url && !key) { redraw('connections'); u?.focus(); return; }
    send({ type: 'bridge_save', to, ...(url ? { url } : {}), ...(key ? { key } : {}) });
    bridgeSaving = to;
    redraw('connections');
  }
  function forgetBridge(to) {
    send({ type: 'bridge_forget', to });
    const t = bridgeTarget(to);
    t.hasKey = false; t.on = false; bridgeDel = null;
    redraw('connections');
    $(`bridge-${to}-key`)?.focus();
  }
  function toggleBridge(t) {
    send({ type: 'bridge_toggle', to: t.to, on: !t.on, via: 'click' });
    t.on = !t.on;
    redraw('connections');
  }
  function clearBridge() {
    send({ type: 'bridge_clear' });
    bridge.history = []; bridgeClear = false;
    redraw('connections');
    $('bridge-where')?.focus();
  }
  // Only these fields are kept (a key never comes, and none would be kept if it did).
  function gotBridge(m) {
    bridge = {
      targets: (Array.isArray(m.targets) ? m.targets : []).filter((t) => t && Object.hasOwn(BRIDGE_TO, t.to))
        .map((t) => ({ to: t.to, url: typeof t.url === 'string' ? t.url : '', hasKey: t.hasKey === true, on: t.on === true })),
      history: (Array.isArray(m.history) ? m.history : []).filter((h) => h && typeof h === 'object'),
      limits: m.limits ?? null, error: m.error ? String(m.error) : null,
    };
    if (bridgeSaving) { delete bridgeUrl[bridgeSaving]; bridgeSaving = null; }
    if (!bridge.history.length) bridgeClear = false;
    if (bridgeDel && !bridgeTarget(bridgeDel).hasKey) bridgeDel = null;
    redraw('connections');
  }

  // ---------------------------------------------------------------- Assistant
  // The voice of the Live call (from the list the sidecar sends, never one written here; no list, no Live on this
  // computer: no such field) with Listen, the language Balu speaks, the
  // personality in your own words (up to 2,000 characters), the greeting when the app opens. Save sends it all; Discard
  // goes back to what the sidecar last sent. Both wait until something changed.
  const CAP = 2000;
  const SPEAK = [['pt-BR', $k('Português · Portuguese')], ['en', $k('English')]];
  let asst = null, form = null, asstSaving = false, asstNote = '';
  const speakLang = (l) => (/^en\b/i.test(String(l ?? '')) ? 'en' : 'pt-BR');
  const capOf = () => Math.max(1, Math.min(CAP, Number(asst?.maxPersonality) || CAP));
  const fromAsst = (a) => ({ voice: String(a?.voice ?? ''), lang: speakLang(a?.lang), personality: String(a?.personality ?? '').slice(0, capOf()), greeting: a?.greeting !== false });
  const same = (x, y) => !!x && !!y && x.voice === y.voice && x.lang === y.lang && x.personality === y.personality && x.greeting === y.greeting;
  const changed = () => !!asst && !!form && !same(form, fromAsst(asst));
  const idle = (dirty) => (dirty || asstSaving ? null : $t('Nothing to save yet.')); // why Save and Discard are off
  function assistantPage(sec) {
    if (!asst || !form) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    const voices = (asst.voices ?? []).filter((v) => v && v.id != null);
    const known = voices.some((v) => String(v.id) === form.voice);
    const select = el('select', { className: 'as-select', id: 'as-voice', disabled: !voices.length, on: { change: () => { form.voice = select.value; syncAssistant(); } } },
      !known && form.voice ? el('option', { value: form.voice, textContent: form.voice, selected: true }) : null,
      voices.map((v) => el('option', { value: String(v.id), selected: String(v.id) === form.voice, textContent: v.note ? `${v.label ?? v.id} · ${v.note}` : String(v.label ?? v.id) })));
    const max = capOf(), dirty = changed();
    const text = el('textarea', { className: 'as-text', id: 'as-personality', rows: 7, maxLength: max, value: form.personality, placeholder: $t('For example: talk in a light, direct way, with short answers.'), 'aria-describedby': 'as-personality-hint as-count',
      on: { input: () => { if (text.value.length > max) text.value = text.value.slice(0, max); form.personality = text.value; syncAssistant(); } } });
    sec.append(
      el('p', { className: 'form-error', id: 'as-error', role: 'alert', hidden: !asst.error, textContent: asst.error ? String(asst.error) : '' }),
      el('section', { className: 'card as-form', id: 'as-form', 'aria-label': $t('Assistant') },
        asst.voices && el('div', { className: 'field' },
          el('label', { className: 'field-label', for: 'as-voice', textContent: $t('Voice') }),
          el('div', { className: 'voice-row' }, select,
            el('button', { className: 'btn ghost', id: 'as-listen', type: 'button', disabled: !form.voice || !!asst.previewing, 'aria-busy': asst.previewing ? 'true' : null, on: { click: () => send({ type: 'assistant_preview', voice: form.voice }) } },
              icon(ICONS.speaker), el('span', { textContent: asst.previewing ? $t('Playing…') : $t('Listen§voice') }))),
          voices.length ? null : el('p', { className: 'card-hint', textContent: $t('No voices to pick from right now.') })),
        el('fieldset', { className: 'keep field', id: 'as-lang' }, el('legend', { className: 'field-label', textContent: $t('Language Balu speaks') }),
          el('div', { className: 'keep-opts' }, SPEAK.map(([id, label]) => el('label', { className: 'keep-opt' },
            el('input', { type: 'radio', name: 'as-lang', 'data-k': `as-lang:${id}`, value: id, checked: form.lang === id, on: { change: () => { form.lang = id; syncAssistant(); } } }),
            el('span', { textContent: $t(label) }))))),
        el('div', { className: 'field' },
          el('label', { className: 'field-label', for: 'as-personality', textContent: $t('Personality') }),
          el('p', { className: 'card-hint', id: 'as-personality-hint', textContent: $t('In your own words: how Balu should talk to you.') }),
          text,
          el('p', { className: `as-count${form.personality.length >= max ? ' is-full' : ''}`, id: 'as-count', 'aria-label': $t('{0} of {1} characters', form.personality.length, max), textContent: `${form.personality.length}/${max}` })),
        el('div', { className: 'field greet-row' },
          el('div', {},
            el('span', { className: 'field-label', id: 'as-greet-label', textContent: $t('Greeting when the app opens') }),
            el('p', { className: 'card-hint', id: 'as-greet-hint', textContent: $t('Balu says hello when you open the app.') })),
          toggle({ id: 'as-greet', 'aria-labelledby': 'as-greet-label', 'aria-describedby': 'as-greet-hint', on: { click: () => { form.greeting = !form.greeting; syncAssistant(); } } }, form.greeting))),
      el('div', { className: 'form-actions' },
        el('p', { className: 'conn-note', id: 'as-note', role: 'status', textContent: asstNote ? $t(asstNote) : '' }),
        el('button', { className: 'btn ghost', id: 'as-discard', type: 'button', disabled: !dirty || asstSaving, title: idle(dirty), on: { click: discardAssistant } }, el('span', { textContent: $t('Discard') })),
        el('button', { className: 'btn primary', id: 'as-save', type: 'button', disabled: !dirty || asstSaving, title: idle(dirty), on: { click: saveAssistant } }, el('span', { textContent: asstSaving ? $t('Saving…') : $t('Save') }))));
  }
  // The counter, the greeting switch and whether Save and Discard can be used, after each change (no redraw: the caret stays).
  function syncAssistant(quiet) {
    if (!form || page !== 'assistant') return;
    const dirty = changed(), max = capOf(), n = form.personality.length, c = $('as-count');
    if (c) { c.textContent = `${n}/${max}`; c.setAttribute('aria-label', $t('{0} of {1} characters', n, max)); c.classList.toggle('is-full', n >= max); }
    $('as-greet')?.setAttribute('aria-checked', form.greeting ? 'true' : 'false');
    if ($('as-listen') && !asst?.previewing) $('as-listen').disabled = !form.voice;
    for (const b of [$('as-save'), $('as-discard')]) if (b) { b.disabled = !dirty || asstSaving; b.title = idle(dirty) ?? ''; }
    if (!quiet && asstNote && dirty) { asstNote = ''; if ($('as-note')) $('as-note').textContent = ''; }
  }
  function saveAssistant() {
    if (!changed() || asstSaving) return;
    const { voice, lang, greeting } = form;
    send({ type: 'assistant_save', ...(asst.voices ? { voice } : {}), lang, personality: form.personality.slice(0, capOf()), greeting });
    asstSaving = true; asstNote = '';
    const b = $('as-save');
    if (b) b.replaceChildren(el('span', { textContent: $t('Saving…') }));
    syncAssistant(true);
  }
  function discardAssistant() {
    if (!asst) return;
    form = fromAsst(asst); asstNote = $k('Changes discarded.');
    redraw('assistant');
    ($('as-voice') ?? $('as-personality'))?.focus();
  }
  // What the sidecar sent: it becomes what Discard goes back to. Your unsaved changes stay unless it's the answer to Save.
  function gotAssistant(m) {
    const before = asst ? fromAsst(asst) : null, keep = !!form && !!before && !same(form, before) && !asstSaving;
    asst = { voices: Array.isArray(m.voices) ? m.voices : null, voice: m.voice, lang: m.lang, personality: m.personality, greeting: m.greeting, maxPersonality: m.maxPersonality, previewing: !!m.previewing, error: m.error ?? null };
    if (asstSaving) { asstSaving = false; asstNote = m.error ? '' : $k('Saved. It applies from the next reply.'); }
    if (!keep) form = fromAsst(asst);
    redraw('assistant');
  }

  // ---------------------------------------------------------------- Flows
  // A task of a few steps, said in your own words ("every Monday at 8, read my unread emails and send me a summary"):
  // the sidecar asks Claude for the plan and it comes back as a draft, with its steps (the ones that change something
  // say so) and what it will take. It turns on only with a real mouse click on "Approve and turn on", as a review card's
  // Approve: the keyboard, a script, voice or typed text never do (the sidecar ignores it without via 'click' too). "Run
  // now" shows the estimate first and runs after another click; Resume is a click too. Editing an approved flow sends
  // it back to draft. Delete asks first, here on the page. Steps that change something still ask on a review card.
  const FLOW_STATES = { draft: $k('Draft§flow'), active: $k('Active§flow'), paused: $k('Paused§status') };
  const RUN_RESULTS = { ok: $k('Done§action'), stopped: $k('Stopped'), waiting: $k('Waiting for your approval'), error: $k("Didn't work") };
  const RUN_ICONS = { ok: ICONS.check, stopped: ICONS.cross, waiting: ICONS.shield, error: ICONS.alert };
  let flows = null, flowsMax = 20, flowsMaxSteps = 10, flowsBusy = null, flowsError = null;
  let flowText = '', flowWhen = '', planning = false, flowNote = '', flowAt = null, flowGone = 0, flowEdit = null, flowAsk = null;
  // flowAt: where the last click was (a flow's id, 'gone' for one just deleted, null for New flow), so its answer shows there.
  const flowSay = (at) => (flowAt === at ? told('flow', flowNote, flowsError) : null);
  const flowTell = (at, note = '') => { flowAt = at; flowNote = note; flowsError = null; flowWait = null; };
  // A click that changes a flow: "Saving…" until the flow comes back changed (`ok`; undefined: it's gone), then `note`.
  // An error, or no answer in `ms`, says so instead; a late answer still counts.
  let flowWait = null;
  const flowSaving = (f) => flowWait?.id === f.id && !flowWait.late;
  function flowSave(f, msg, note, ok, ms = 10e3) {
    send(msg);
    flowTell(f.id, $k('Saving…'));
    const w = flowWait = { id: f.id, at: flows.findIndex((x) => x.id === f.id), note, ok, late: false };
    setTimeout(() => { if (flowWait !== w) return; w.late = true; flowNote = ''; flowsError = $t(NO_ANSWER); redraw('flows'); if (page === 'flows') showTold(); }, ms);
    redraw('flows');
    showTold();
  }
  // The review card's own guard (review-card.js): only a real click (mouse, touchpad, pen). One made by the keyboard
  // (Enter, Space) has detail 0 and one made by a script isn't trusted; and none in the first moment after it shows.
  const ARM_MS = 450;
  const realClick = (e) => e.isTrusted === true && e.detail > 0;
  const shownAt = new Map();
  const arm = (key) => { if (!shownAt.has(key)) shownAt.set(key, performance.now()); return key; };
  const clickOnly = (key, go) => ({
    click: (e) => { e.preventDefault(); if (!realClick(e) || performance.now() - (shownAt.get(key) ?? Infinity) < ARM_MS) return; go(); },
    keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') e.preventDefault(); },
  });
  const flowById = (id) => (flows ?? []).find((f) => f.id === id) ?? null;
  const stepsOf = (f) => (Array.isArray(f?.steps) ? f.steps : []).filter((s) => s && typeof s.text === 'string');
  const whenOf = (f) => (f?.schedule && typeof f.schedule === 'object' ? String(f.schedule.label ?? '') : '');
  function flowsPage(sec) {
    const full = !!flows && flows.length >= flowsMax, busy = planning || flowsBusy === 'plan';
    sec.append(newFlowCard(full, busy));
    if (busy) sec.append(el('p', { className: 'flow-planning', id: 'flow-planning', role: 'status' }, el('span', { className: 'pulse', 'aria-hidden': 'true' }), el('span', { textContent: $t('Balu is building the plan with Claude…') })));
    if (!flows) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    sec.append(el('h2', { className: 'flow-list-title', id: 'flow-list-title', textContent: $t('Your flows') }));
    const gone = flowSay('gone');
    if (!flows.length) { sec.append(...filled(gone), el('p', { className: 'flow-empty', id: 'flow-empty', 'data-k': 'flow-list', textContent: $t('No flows yet. Describe one above: Balu builds the plan and you turn it on with a click.') })); return; }
    sec.append(el('ul', { className: 'flow-list', id: 'flow-list', 'data-k': 'flow-list', 'aria-labelledby': 'flow-list-title' }, gone ? flows.map(flowCard).toSpliced(flowGone, 0, el('li', {}, gone)) : flows.map(flowCard)));
  }
  function newFlowCard(full, busy) {
    const text = el('textarea', { className: 'as-text flow-text', id: 'flow-text', rows: 3, value: flowText, disabled: full, placeholder: $t('For example: read my unread emails and send me a summary.'), 'aria-describedby': 'flow-new-hint',
      on: { input: () => { flowText = text.value; }, keydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); planFlow(); } } } });
    const when = el('input', { className: 'key-input flow-when', id: 'flow-when', type: 'text', value: flowWhen, disabled: full, autocomplete: 'off', placeholder: $t('For example: every Monday at 8'),
      on: { input: () => { flowWhen = when.value; } } });
    return el('section', { className: 'card flow-new', id: 'flow-new', 'aria-labelledby': 'flow-new-title' },
      el('h2', { className: 'card-title', id: 'flow-new-title' }, icon(ICONS.flows), el('span', { textContent: $t('New flow') })),
      el('form', { className: 'flow-form', id: 'flow-form', autocomplete: 'off', on: { submit: (e) => { e.preventDefault(); planFlow(); } } },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'flow-text', textContent: $t('Describe the flow') }), text),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'flow-when', textContent: $t('When (optional)') }), when),
        el('div', { className: 'flow-form-foot' },
          el('p', { className: 'card-hint', id: 'flow-new-hint', textContent: full ? $t('You have {0} flows, the most there can be. Delete one to make another.', flowsMax) : $t('Balu plans the steps with Claude. Nothing runs until you approve it with a click.') }),
          el('button', { className: 'btn primary', id: 'flow-plan', type: 'submit', disabled: full || busy, 'aria-busy': busy ? 'true' : null },
            icon(ICONS.flows), el('span', { textContent: busy ? $t('Building the plan…') : $t('Build the plan') })))), flowSay(null));
  }
  function planFlow() {
    const text = flowText.trim(), when = flowWhen.trim();
    if (planning || flowsBusy === 'plan' || (flows && flows.length >= flowsMax)) return;
    if (!text) { $('flow-text')?.focus(); return; }
    send({ type: 'flow_plan', text, ...(when ? { schedule: when } : {}) });
    planning = true; flowTell(null);
    redraw('flows');
  }
  function flowCard(f) {
    const st = Object.hasOwn(FLOW_STATES, f.state) ? f.state : 'draft', title = String(f.title || f.text || $t('Untitled flow'));
    const sched = whenOf(f), running = flowsBusy != null && flowsBusy === f.id, steps = stepsOf(f), editing = flowEdit?.id === f.id;
    const last = f.lastRun && typeof f.lastRun === 'object' ? f.lastRun : null, res = last && Object.hasOwn(RUN_RESULTS, last.result) ? last.result : 'ok';
    const tid = `ft-${f.id}`;
    const card = el('li', { className: `card flow is-${st}${running ? ' is-running' : ''}`, 'data-id': f.id, 'aria-labelledby': tid },
      el('div', { className: 'flow-head' },
        el('div', { className: 'flow-name' },
          el('h3', { className: 'flow-title', id: tid, textContent: title }),
          el('p', { className: 'flow-sub' }, icon(ICONS.history), el('span', { textContent: sched || $t('Only when you run it') }))),
        el('div', { className: 'flow-chips' },
          running ? el('span', { className: 'badge is-running' }, icon(ICONS.run), el('span', { textContent: $t('Running…') })) : null,
          el('span', { className: `chip is-${st}`, textContent: $t(FLOW_STATES[st]) }))),
      last ? el('p', { className: 'flow-last' },
        el('span', { textContent: $t('Last run: {0}', when(last.at)) }),
        el('span', { className: `badge is-${res}` }, icon(RUN_ICONS[res]), el('span', { textContent: $t(RUN_RESULTS[res]) })),
        last.note && typeof last.text !== 'boolean' ? el('span', { className: 'flow-last-note', textContent: String(last.note) }) : null) : null);
    if (editing) { card.append(...filled(editForm(f), flowSay(f.id))); return card; }
    card.append(...filled(resultNode(f, running)));
    const list = el('ol', { className: 'flow-steps', 'aria-label': $t('Steps') }, steps.map((s) => el('li', { className: s.change ? 'is-change' : null },
      el('span', { className: 'step-text', textContent: s.text }),
      s.app ? el('span', { className: 'step-app', textContent: String(s.app) }) : null,
      s.change ? el('span', { className: 'badge is-asks' }, icon(ICONS.shield), el('span', { textContent: $t('asks for approval') })) : null)));
    if (st === 'draft') card.append(list, estimateNode(f, `fe-est-${f.id}`));
    else card.append(el('details', { className: 'flow-more' }, el('summary', { textContent: $n(steps.length, '{0} step', '{0} steps') }), list));
    card.append(...filled(flowAsk?.id === f.id ? askNode(f, title) : actionsNode(f, st, running), flowSay(f.id)));
    return card;
  }
  // What the last run found, or how it is going or ended (runs from before 1.3.0 have no `text`: nothing shown). A
  // result starts with its first 3 lines, and stays, with its time, when a later run doesn't make it to the end.
  const openResults = new Set(); // the flows whose whole result is shown
  let resultCopied = null; // { id, ok }: the last Copy, said on its card
  function runLine(f, running) {
    const l = f.lastRun;
    if (running) return f.asking ? $t('Stopped, waiting for your Approve in Live, on the right.') : $t('Running now. The result shows up here when it is done.');
    if (typeof l?.text !== 'boolean' || l.text) return '';
    if (l.result === 'ok') return $t('It finished with no text to show. The steps are just below.');
    if (l.result === 'stopped') return $t('You stopped it before the end.');
    return l.result === 'waiting' ? String(l.note || $t(RUN_RESULTS.waiting)) : $t('It did not work: {0}', String(l.note || $t(RUN_RESULTS.error)));
  }
  function resultNode(f, running) {
    const r = f.lastResult && typeof f.lastResult.text === 'string' && f.lastResult.text.trim() ? f.lastResult : null, line = runLine(f, running);
    if (!r && !line) return null;
    const open = openResults.has(f.id), tid = `fr-${f.id}`, copied = resultCopied?.id === f.id ? resultCopied : null;
    const see = () => { if (open) openResults.delete(f.id); else openResults.add(f.id); redraw('flows'); };
    return el('div', { className: 'flow-result', 'data-k': `flow-result:${f.id}`, role: 'group', 'aria-labelledby': `${tid}-t` },
      el('p', { className: 'flow-result-head' }, el('span', { className: 'flow-result-title', id: `${tid}-t`, textContent: $t('Last result') }), r ? el('time', { dateTime: iso(r.at), textContent: when(r.at) }) : null),
      line ? el('p', { className: `flow-result-line${!running && f.lastRun?.result === 'error' ? ' is-error' : ''}`, textContent: line }) : null,
      r ? putText(el('div', { className: `flow-result-text is-md${open ? '' : ' is-folded'}`, id: tid }), r.text) : null,
      r ? el('div', { className: 'flow-buttons' },
        el('button', { className: 'btn ghost flow-see', id: `fb-see-${f.id}`, type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': tid, on: { click: see } }, el('span', { textContent: open ? $t('Show less') : $t('See all') })),
        el('button', { className: 'btn ghost flow-copy', id: `fb-copy-${f.id}`, type: 'button', on: { click: () => copyResult(f.id, window.Jarvis.md.clean(r.text)) } }, icon(ICONS.copy), el('span', { textContent: $t('Copy') })),
        r.item ? el('button', { className: 'btn ghost flow-chat', id: `fb-chat-${f.id}`, type: 'button', on: { click: () => openItem(r.item) } }, icon(ICONS.chat), el('span', { textContent: $t('Open in Conversation') })) : null,
        el('span', { className: 'flow-copied', role: 'status', textContent: copied ? (copied.ok ? $t('Copied') : $t("Couldn't copy. Select the text and copy it.")) : '' })) : null);
  }
  // "See all" only where there's more than the 3 lines.
  function foldResults() {
    for (const t of $('center').querySelectorAll('.flow-result-text.is-folded')) {
      t.parentNode.querySelector('.flow-see').hidden = t.scrollHeight <= t.clientHeight + 2;
      const end = t.getBoundingClientRect().bottom;
      for (const a of t.querySelectorAll('a, pre, .md-table')) a.tabIndex = a.getBoundingClientRect().top >= end - 2 ? -1 : 0; // Tab skips what isn't shown
    }
  }
  addEventListener('resize', foldResults);
  async function copyResult(id, text) {
    const mine = resultCopied = { id, ok: await copyText(text) };
    redraw('flows');
    setTimeout(() => { if (resultCopied === mine) { resultCopied = null; redraw('flows'); } }, 4000);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* the webview didn't allow it */ }
    const t = el('textarea', { className: 'sr-only', value: text }), had = document.activeElement;
    document.body.append(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    t.remove(); had?.focus?.();
    return ok;
  }
  // What it will take: the steps, how many ask for your click, about how many requests to Claude and minutes, the apps.
  // No money is ever shown: it runs on your Claude subscription (no paid API), and Composio bills by your own plan.
  function estimateNode(f, id) {
    const e = f.estimate && typeof f.estimate === 'object' ? f.estimate : {}, steps = stepsOf(f);
    const num = (v, d) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : d);
    const n = num(e.steps, steps.length), changes = num(e.changes, steps.filter((s) => s.change).length), asks = num(e.claudeRequests, n + 1), mins = Math.max(1, Math.ceil(Number.isFinite(e.minutes) ? e.minutes : 1));
    const apps = (Array.isArray(e.apps) ? e.apps : []).filter(Boolean).map(String);
    return el('div', { className: 'flow-est', id, role: 'group', 'aria-labelledby': `${id}-t` },
      el('h4', { className: 'est-title', id: `${id}-t`, textContent: $t('Estimated cost') }),
      el('ul', { className: 'est-list' },
        el('li', { textContent: $n(n, '{0} step', '{0} steps') }),
        el('li', { className: changes ? 'is-asks' : null, textContent: $n(changes, '{0} asks for approval', '{0} ask for approval') }),
        el('li', { textContent: $n(asks, 'About {0} Claude request', 'About {0} Claude requests') }),
        el('li', { textContent: $n(mins, 'About {0} minute', 'About {0} minutes') }),
        el('li', { textContent: apps.length ? $t('Apps: {0}', apps.join(', ')) : $t('No connected apps') })),
      el('p', { className: 'est-cost' }, icon(ICONS.info),
        el('span', { textContent: [$t("No extra charge: it uses your Claude subscription's limit."), apps.length ? $t('Connected apps follow your Composio plan.') : ''].filter(Boolean).join(' ') })));
  }
  function actionsNode(f, st, running) {
    const sig = JSON.stringify([f.title, f.steps, f.schedule, f.approvedAt]), b = [];
    if (st === 'draft') {
      const key = arm(`approve:${f.id}:${sig}`);
      // Never reached with Tab (as the review card's Approve), so Enter or Space can't press it.
      b.push(el('button', { className: 'btn primary flow-approve', 'data-k': 'flow-approve', type: 'button', tabIndex: -1, 'aria-describedby': `fh-${f.id}`, on: clickOnly(key, () => approveFlow(f)) }, icon(ICONS.check), el('span', { textContent: $t('Approve and turn on') })));
    } else {
      b.push(el('button', { className: 'btn primary flow-run', id: `fb-run-${f.id}`, type: 'button', disabled: running, on: { click: () => { flowAsk = { id: f.id, kind: 'run' }; flowTell(f.id); redraw('flows'); focusIn(f.id, '.flow-cancel'); } } }, icon(ICONS.resume), el('span', { textContent: $t('Run now§flow') })));
      if (st === 'active') b.push(el('button', { className: 'btn ghost flow-pause', id: `fb-pause-${f.id}`, type: 'button', on: { click: () => flowSave(f, { type: 'flow_pause', id: f.id }, $k('Flow paused. It runs again only after you resume it.'), (g) => g?.state === 'paused') } }, icon(ICONS.pause), el('span', { textContent: $t('Pause') })));
      else b.push(el('button', { className: 'btn ghost flow-resume', 'data-k': 'flow-resume', type: 'button', tabIndex: -1, 'aria-describedby': `fh-${f.id}`, on: clickOnly(arm(`resume:${f.id}:${sig}`), () => flowSave(f, { type: 'flow_resume', id: f.id, via: 'click' }, $k('Flow resumed.'), (g) => g?.state === 'active')) }, icon(ICONS.resume), el('span', { textContent: $t('Resume') })));
    }
    b.push(el('button', { className: 'btn ghost flow-edit', id: `fb-edit-${f.id}`, type: 'button', on: { click: () => startEdit(f) } }, icon(ICONS.edit), el('span', { textContent: $t('Edit') })),
      el('button', { className: 'btn ghost flow-del', id: `fb-del-${f.id}`, type: 'button', on: { click: () => { flowAsk = { id: f.id, kind: 'delete' }; flowTell(f.id); redraw('flows'); focusIn(f.id, '.flow-cancel'); } } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') })));
    const click = st === 'draft' || st === 'paused';
    return el('div', { className: 'flow-actions' }, el('div', { className: 'flow-buttons' }, b),
      click ? el('p', { className: 'card-hint flow-hint', id: `fh-${f.id}`, textContent: st === 'draft' ? $t('Only a mouse click turns it on. Voice, typing and keys never do.') : $t('Only a mouse click resumes it.') }) : null);
  }
  // The step before Run now (the estimate, then a click) and before Delete. Esc and Cancel step back.
  function askNode(f, title) {
    const cancel = () => { const kind = flowAsk?.kind; flowAsk = null; redraw('flows'); focusIn(f.id, kind === 'run' ? '.flow-run' : '.flow-del'); };
    const keys = { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } };
    const cancelB = el('button', { className: 'btn ghost flow-cancel', id: `fb-cancel-${f.id}`, type: 'button', textContent: $t('Cancel'), on: { click: cancel } });
    if (flowAsk.kind === 'run') {
      const key = arm(`run:${f.id}:${flowAsk.at ??= performance.now()}`);
      return el('div', { className: 'flow-ask is-run', role: 'group', 'aria-labelledby': `fa-${f.id}`, on: keys },
        el('p', { className: 'hist-ask', id: `fa-${f.id}` }, el('strong', { textContent: $t('Run "{0}" now?', title) }), ' ', el('span', { textContent: $t('Steps that change something still ask for your approval.') })),
        estimateNode(f, `fr-est-${f.id}`),
        el('div', { className: 'hist-ask-buttons' }, cancelB,
          el('button', { className: 'btn primary flow-run-yes', 'data-k': 'flow-run-yes', type: 'button', tabIndex: -1, on: clickOnly(key, () => runFlow(f)) }, icon(ICONS.resume), el('span', { textContent: $t('Run now§flow') }))),
        el('p', { className: 'card-hint', textContent: $t('Click Run now with the mouse to start it.') }));
    }
    return el('div', { className: 'flow-ask is-delete', role: 'group', 'aria-labelledby': `fa-${f.id}`, on: keys },
      el('p', { className: 'hist-ask', id: `fa-${f.id}` }, el('strong', { textContent: $t('Delete "{0}"?', title) }), ' ', el('span', { textContent: $t('The flow is removed from this computer and cannot be undone.') })),
      el('div', { className: 'hist-ask-buttons' }, cancelB,
        el('button', { className: 'btn danger flow-del-yes', 'data-k': 'flow-del-yes', type: 'button', on: { click: () => deleteFlow(f) } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
  }
  const focusIn = (id, sel) => $('flow-list')?.querySelector(`[data-id="${CSS.escape(String(id))}"] ${sel}`)?.focus();
  function approveFlow(f) {
    flowSave(f, { type: 'flow_approve', id: f.id, via: 'click' }, whenOf(f) ? $k('Flow on. It runs on its schedule.') : $k('Flow on. Run it whenever you like.'), (g) => g?.state === 'active');
  }
  function runFlow(f) {
    send({ type: 'flow_run', id: f.id, via: 'click' });
    flowAsk = null; flowTell(f.id, $k('Running. Follow it in Live, on the right. The result shows up on this card.'));
    redraw('flows');
    focusIn(f.id, '.flow-run');
    showTold();
  }
  function deleteFlow(f) {
    flowAsk = null;
    flowSave(f, { type: 'flow_delete', id: f.id }, $k('Flow deleted.'), (g) => !g);
    focusIn(f.id, '.flow-del');
  }
  // Edit: title, steps (add, remove, reword) and the schedule, in place. Saving sends only what changed; an approved
  // flow goes back to draft and needs your click again.
  function startEdit(f) {
    flowEdit = { id: f.id, title: String(f.title ?? ''), steps: stepsOf(f).map((s) => ({ id: s.id ?? null, text: s.text })), when: whenOf(f) };
    flowAsk = null; flowTell(f.id);
    redraw('flows');
    $('fe-title')?.focus();
  }
  function editForm(f) {
    const E = flowEdit, max = flowsMaxSteps, inert = flowSaving(f); // while it saves, what's written stays as it was sent
    const title = el('input', { className: 'key-input', id: 'fe-title', type: 'text', value: E.title, autocomplete: 'off', on: { input: () => { E.title = title.value; } } });
    const when = el('input', { className: 'key-input', id: 'fe-when', type: 'text', value: E.when, autocomplete: 'off', placeholder: $t('For example: every Monday at 8'), on: { input: () => { E.when = when.value; } } });
    const steps = E.steps.map((s, i) => {
      const t = el('input', { className: 'key-input', id: `fe-step-${i}`, type: 'text', value: s.text, autocomplete: 'off', 'aria-label': $t('Step {0}', i + 1), on: { input: () => { s.text = t.value; } } });
      return el('li', { className: 'fe-step' }, t,
        el('button', { className: 'hist-del fe-remove', 'data-k': 'fe-remove', type: 'button', disabled: E.steps.length <= 1, title: $t('Remove step {0}', i + 1), 'aria-label': $t('Remove step {0}', i + 1),
          on: { click: () => { E.steps.splice(i, 1); redraw('flows'); $(`fe-step-${Math.min(i, E.steps.length - 1)}`)?.focus(); } } }, icon(ICONS.trash)));
    });
    return el('form', { className: 'flow-editor', id: 'flow-edit', autocomplete: 'off', 'aria-label': $t('Edit "{0}"', String(f.title ?? '')),
      on: { submit: (e) => { e.preventDefault(); saveEdit(f); }, keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancelEdit(f); } } } },
      el('div', { className: 'field', inert }, el('label', { className: 'field-label', for: 'fe-title', textContent: $t('Title') }), title),
      el('fieldset', { className: 'field fe-steps', inert }, el('legend', { className: 'field-label', textContent: $t('Steps') }),
        el('ol', { className: 'fe-list' }, steps),
        el('button', { className: 'btn ghost fe-add', id: 'fe-add', type: 'button', disabled: E.steps.length >= max, on: { click: () => { E.steps.push({ id: null, text: '' }); redraw('flows'); $(`fe-step-${E.steps.length - 1}`)?.focus(); } } },
          icon(ICONS.plus), el('span', { textContent: $t('Add a step') }))),
      el('div', { className: 'field', inert }, el('label', { className: 'field-label', for: 'fe-when', textContent: $t('When (optional)') }), when),
      f.state === 'draft' ? null : el('p', { className: 'card-hint', id: 'fe-back', textContent: $t('Saving turns it back into a draft. It needs your click again.') }),
      el('div', { className: 'hist-ask-buttons' },
        el('button', { className: 'btn ghost', id: 'fe-cancel', type: 'button', textContent: $t('Cancel'), on: { click: () => cancelEdit(f) } }),
        el('button', { className: 'btn primary', id: 'fe-save', type: 'submit' }, el('span', { textContent: $t('Save changes') }))));
  }
  function cancelEdit(f) { flowEdit = null; redraw('flows'); focusIn(f.id, '.flow-edit'); }
  function saveEdit(f) {
    if (flowSaving(f)) return;
    const E = flowEdit, steps = E.steps.map((s) => ({ ...(s.id != null ? { id: s.id } : {}), text: s.text.trim() })).filter((s) => s.text);
    if (!steps.length) { $('fe-step-0')?.focus(); return; }
    const before = stepsOf(f).map((s) => ({ ...(s.id != null ? { id: s.id } : {}), text: s.text })), title = E.title.trim(), when = E.when.trim();
    const msg = { type: 'flow_edit', id: f.id };
    if (title && title !== String(f.title ?? '')) msg.title = title;
    if (JSON.stringify(steps) !== JSON.stringify(before)) msg.steps = steps.slice(0, flowsMaxSteps);
    if (when !== whenOf(f)) msg.schedule = when || null;
    if (Object.keys(msg).length === 2) { flowEdit = null; redraw('flows'); focusIn(f.id, '.flow-edit'); return; }
    // The form stays, with what was written, until it's saved. A new time goes to Claude first ('plan', up to 2 minutes).
    const texts = (list) => JSON.stringify(list.map((s) => s.text.slice(0, 500)));
    let read = !msg.schedule;
    flowSave(f, msg, f.state === 'draft' ? $k('Changes saved.') : $k('Changes saved. The flow is a draft again: approve it with a click.'),
      (g) => (flowsBusy === 'plan' ? !(read = true) : read) && g?.state === 'draft' && (msg.schedule !== null || !whenOf(g)) && (!msg.title || g.title === msg.title.slice(0, 80)) && (!msg.steps || texts(stepsOf(g)) === texts(msg.steps)), msg.schedule ? 150e3 : undefined);
    $('fe-save')?.focus();
  }
  function gotFlows(m) {
    const ran = flowsBusy, failed = !!m.error && String(m.error) !== flowsError;
    flows = (Array.isArray(m.flows) ? m.flows : []).filter((f) => f && f.id != null);
    if (Number.isFinite(m.max) && m.max > 0) flowsMax = m.max;
    if (Number.isFinite(m.maxSteps) && m.maxSteps > 0) flowsMaxSteps = m.maxSteps;
    flowsBusy = m.busy ?? null; flowsError = m.error ? String(m.error) : null;
    const planned = planning && flowsBusy !== 'plan';
    if (planned) {
      planning = false;
      flowAt = null;
      if (!flowsError) { flowText = ''; flowWhen = ''; flowNote = $k('The plan is ready below. Check it and turn it on with a click.'); }
    }
    if (flowsError || (ran === flowAt && flowsBusy !== ran && flowAt)) flowNote = ''; // it failed, or the run is over: the card says how it went
    const w = flowWait, done = !!w && !flowsError && w.ok(flowById(w.id)), had = document.activeElement;
    if (done) {
      flowNote = w.note;
      if (!flowById(w.id)) { flowAt = 'gone'; flowGone = w.at; }
      if (flowEdit?.id === w.id) flowEdit = null;
    } else if (w?.late && !flowsError) flowsError = $t(NO_ANSWER);
    if (done || m.error) flowWait = null;
    if (flowAt && flowAt !== 'gone' && !flowById(flowAt)) { flowAt = null; flowNote = ''; }
    if (flowEdit && !flowById(flowEdit.id)) flowEdit = null;
    if (flowAsk) { const f = flowById(flowAsk.id); if (!f || (flowAsk.kind === 'run' && f.state === 'draft')) flowAsk = null; }
    redraw('flows');
    // The button that was clicked went away with the answer: the focus goes to the flow, or to the next one.
    if (done && page === 'flows' && had !== document.body && document.activeElement === document.body) {
      const f = flowById(w.id) ?? flows[Math.min(w.at, flows.length - 1)];
      if (f) focusIn(f.id, f.id !== w.id ? 'button:not([tabindex="-1"])' : f.state === 'draft' ? '.flow-edit' : '.flow-run'); else $('flow-text')?.focus();
    }
    if (planned || failed || done) showTold();
  }

  // ---------------------------------------------------------------- Files
  // Files you ask Balu about. They stay only on this computer (the app's data folder, files/); questions about them go
  // to Claude through your subscription, never to Gemini (the note at the top says so, always). Adding one: the button
  // opens the system's picker. The shell's own drop handler is on in this window (Tauri's default: dashboard.rs doesn't
  // turn it off), so in the app a dropped file never reaches the page and the box says only "Choose a file"; in a
  // browser (the preview) dropping on the box still works, unannounced. The page reads the file and sends it in pieces
  // (file_chunk, up to 256 KB each, base64; the file's own type goes as `mime`, `type` being the message's) through
  // sidecar_send, one after another, then file_done; Cancel sends file_cancel. Over 50 MB (or the count or space left)
  // is refused here before anything is sent, and the sidecar checks again. Ask opens a field: Enter sends file_ask and you go to Conversation, where the answer comes. Delete asks first,
  // on the row. Everything works from the keyboard (nothing here needs a mouse click).
  const CHUNK = 256 * 1024;
  const FILE_KINDS = { text: $k('Text'), pdf: null, image: $k('Image'), other: $k('Other§file') };
  const KIND_ICONS = { text: ICONS.files, pdf: ICONS.file, image: ICONS.image, other: ICONS.file };
  // In the app the shell takes dropped files (see above); outside it, the page does.
  const DROP = !TAURI;
  let files = null, filesMax = { size: 50 * 1024 * 1024, count: 50, total: 500 * 1024 * 1024 }, filesUsed = 0, filesBusy = null, filesError = null;
  let filesSig = '', fileProblem = null, fileNote = null, fileAsk = null, fileDel = null, upload = null, upQueue = [], upTimer = 0;
  // A size as people read it: 18 KB, 2.4 MB, 500 MB.
  function sizeOf(n) {
    n = Number.isFinite(n) && n > 0 ? n : 0;
    const [v, u] = n < 1024 ? [n, 'B'] : n < 1024 ** 2 ? [n / 1024, 'KB'] : n < 1024 ** 3 ? [n / 1024 ** 2, 'MB'] : [n / 1024 ** 3, 'GB'];
    return `${(u === 'B' || v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString(loc())} ${u}`;
  }
  const kindOf = (f) => (Object.hasOwn(FILE_KINDS, f?.kind) ? f.kind : 'other');
  const kindName = (k) => (k === 'pdf' ? 'PDF' : $t(FILE_KINDS[k]));
  const fileById = (id) => (files ?? []).find((f) => f.id === id) ?? null;
  const said = (x) => (Array.isArray(x) ? $t(...x) : x ? String(x) : '');
  function filesPage(sec) {
    const err = said(fileProblem) || (filesError ? String(filesError) : '');
    sec.append(
      el('p', { className: 'file-privacy', id: 'file-privacy' }, icon(ICONS.shield), el('span', { textContent: $t('Questions about files go to Claude through your subscription. Never to Gemini.') })),
      el('p', { className: 'form-error', id: 'file-error', role: 'alert', hidden: !err, textContent: err }),
      addCard(),
      el('p', { className: 'conn-note', id: 'file-note', role: 'status', textContent: said(fileNote) }));
    if (!files) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    sec.append(el('h2', { className: 'flow-list-title', id: 'file-list-title', textContent: $t('Your files') }));
    if (!files.length) { sec.append(el('p', { className: 'flow-empty', id: 'file-empty', textContent: $t('No files yet. Add one above and ask Balu about it.') })); return; }
    sec.append(el('ul', { className: 'file-list', id: 'file-list', 'aria-labelledby': 'file-list-title' }, files.map(fileRow)));
  }
  function addCard() {
    const full = !!files && files.length >= filesMax.count;
    const drop = DROP ? {
      dragenter: (e) => { if (hasFiles(e)) { e.preventDefault(); e.currentTarget.classList.add('is-over'); } },
      dragover: (e) => { if (hasFiles(e)) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; } },
      dragleave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('is-over'); },
      drop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('is-over'); addFiles(e.dataTransfer?.files); },
    } : null;
    return el('section', { className: `card file-add${upload ? ' is-busy' : ''}`, id: 'file-add', 'aria-labelledby': 'file-add-title', on: drop },
      el('h2', { className: 'card-title', id: 'file-add-title' }, icon(ICONS.upload), el('span', { textContent: $t('Add a file') })),
      el('p', { className: 'card-hint file-limit', id: 'file-limit', textContent: $t('Up to {0} per file. It stays only on this computer.', sizeOf(filesMax.size)) }),
      upload ? upNode() : el('div', { className: 'file-pick-row' },
        el('button', { className: 'btn primary', id: 'file-choose', type: 'button', disabled: full, 'aria-describedby': 'file-limit file-use', on: { click: () => { $('file-pick').value = ''; $('file-pick').click(); } } },
          icon(ICONS.plus), el('span', { textContent: $t('Choose a file') }))),
      el('p', { className: 'card-hint file-use', id: 'file-use', textContent: full ? $t('You have {0} files, the most there can be. Delete one to add another.', filesMax.count)
        : $t('Files: {0} of {1}. Space: {2} of {3}.', files ? files.length : 0, filesMax.count, sizeOf(filesUsed), sizeOf(filesMax.total)) }));
  }
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  // Outside the box a dropped file would replace the page in a browser: there it's refused.
  if (DROP) document.addEventListener('dragover', (e) => { if (hasFiles(e) && !e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
  if (DROP) document.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });
  $('file-pick')?.addEventListener('change', (e) => addFiles(e.target.files));
  // The progress while a file goes: its name, how much, a bar and Cancel (Esc too).
  function upNode() {
    const pct = upPct();
    return el('div', { className: 'file-up', id: 'file-up', role: 'group', 'aria-labelledby': 'file-up-name', on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancelUpload(); } } } },
      el('p', { className: 'file-up-line' },
        el('span', { className: 'file-up-name', id: 'file-up-name', textContent: upload.name }),
        el('span', { className: 'file-up-pct', id: 'file-up-pct', textContent: upload.saving ? $t('Saving…') : `${pct}%` })),
      el('div', { className: 'file-bar', id: 'file-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': $t('Sending "{0}"', upload.name) },
        fill(pct)),
      el('div', { className: 'file-up-foot' },
        el('p', { className: 'card-hint', id: 'file-up-sub', textContent: upSub() }),
        el('button', { className: 'btn ghost', id: 'file-cancel', type: 'button', disabled: upload.saving, on: { click: cancelUpload } }, icon(ICONS.cross), el('span', { textContent: $t('Cancel') }))));
  }
  const fill = (pct) => { const f = el('span', { className: 'file-bar-fill', id: 'file-bar-fill' }); f.setAttribute('style', `width: ${pct}%`); return f; };
  const upPct = () => (upload.size ? Math.min(100, Math.floor((upload.sent / upload.size) * 100)) : 100);
  const upSub = () => [$t('{0} of {1}', sizeOf(upload.sent), sizeOf(upload.size)), upQueue.length ? $n(upQueue.length, '{0} more file waiting', '{0} more files waiting') : ''].filter(Boolean).join(' · ');
  // Each piece moves the bar in place (no redraw: the focus stays on Cancel).
  function drawUpload() {
    if (page !== 'files' || !upload) return;
    const pct = upPct(), bar = $('file-bar');
    if (!bar) { redraw('files'); return; }
    bar.setAttribute('aria-valuenow', String(pct));
    $('file-bar-fill').setAttribute('style', `width: ${pct}%`);
    $('file-up-pct').textContent = upload.saving ? $t('Saving…') : `${pct}%`;
    $('file-up-sub').textContent = upSub();
    $('file-cancel').disabled = upload.saving;
  }
  // From the picker or a drop: in line, one at a time.
  function addFiles(list) {
    const got = [...(list ?? [])].filter((f) => f && typeof f.slice === 'function');
    if (!got.length) return;
    fileProblem = null; fileNote = null; filesError = null;
    upQueue.push(...got);
    if (upload) drawUpload(); else nextUpload();
  }
  // Checked here before anything is sent (the sidecar checks again): the size, how many and the space left.
  function refuse(f) {
    const name = String(f.name || '');
    if (!(f.size > 0)) return [$k('"{0}" is empty.'), name];
    if (f.size > filesMax.size) return [$k('"{0}" is over {1}. Pick a smaller file.'), name, sizeOf(filesMax.size)];
    if (files && files.length >= filesMax.count) return [$k('You have {0} files, the most there can be. Delete one to add another.'), filesMax.count];
    if (filesUsed + f.size > filesMax.total) return [$k('No room for "{0}": files can use {1} in all. Delete one to make room.'), name, sizeOf(filesMax.total)];
    return null;
  }
  async function nextUpload() {
    if (upload) return;
    const f = upQueue.shift();
    if (!f) return;
    const no = refuse(f);
    if (no) { fileProblem = no; redraw('files'); nextUpload(); return; }
    const id = `up${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, me = { id, name: String(f.name || ''), size: f.size, sent: 0, saving: false };
    upload = me;
    redraw('files');
    // The button that picked it is gone: the focus, if it was there (or nowhere), goes to Cancel.
    const a = document.activeElement;
    if (page === 'files' && (!a || a === document.body || !a.isConnected)) $('file-cancel')?.focus();
    try {
      for (let seq = 0, at = 0; at < f.size; seq++, at += CHUNK) {
        const data = b64(await f.slice(at, Math.min(f.size, at + CHUNK)).arrayBuffer());
        if (upload !== me) return; // cancelled
        await send({ type: 'file_chunk', upload: id, seq, data, ...(seq === 0 ? { name: me.name, size: f.size, mime: String(f.type || '') } : {}) });
        if (upload !== me) return;
        me.sent = Math.min(f.size, at + CHUNK);
        drawUpload();
      }
    } catch {
      if (upload !== me) return;
      send({ type: 'file_cancel', upload: id });
      endUpload([$k('Could not read "{0}". Try again.'), me.name]);
      return;
    }
    me.saving = true;
    drawUpload();
    send({ type: 'file_done', upload: id });
    // The sidecar answers with upload.done (or error); if it never does, say so and ask for the list again.
    clearTimeout(upTimer);
    upTimer = setTimeout(() => { if (upload === me) { endUpload([$k('Sending "{0}" did not finish. Try again.'), me.name]); send({ type: 'files_get' }); } }, 60e3);
  }
  const b64 = (buf) => {
    const u = new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  // The file now is done (or not): the next one in line goes, and the focus, if it was on Cancel, goes to the button.
  function endUpload(problem, note) {
    clearTimeout(upTimer);
    const had = document.activeElement?.id === 'file-cancel';
    upload = null;
    if (problem) fileProblem = problem;
    if (note) fileNote = note;
    if (problem && !note) fileNote = null;
    redraw('files');
    if (had && page === 'files') $('file-choose')?.focus();
    nextUpload();
  }
  function cancelUpload() {
    if (!upload || upload.saving) return;
    send({ type: 'file_cancel', upload: upload.id });
    upQueue = [];
    endUpload(null, [$k('Sending cancelled.')]);
  }
  function fileRow(f) {
    const k = kindOf(f), name = String(f.name || f.id), nid = `fn-${f.id}`, busy = filesBusy != null && filesBusy === f.id;
    const row = el('li', { className: `card file is-${k}${busy ? ' is-busy' : ''}`, 'data-id': f.id, 'aria-labelledby': nid },
      el('div', { className: 'file-head' },
        el('span', { className: 'file-icon', 'aria-hidden': 'true' }, icon(KIND_ICONS[k])),
        el('div', { className: 'file-name' },
          el('h3', { className: 'file-title', id: nid, textContent: name }),
          el('p', { className: 'file-meta' },
            el('span', { className: 'file-kind', textContent: kindName(k) }),
            el('span', { className: 'dot', 'aria-hidden': 'true', textContent: '·' }),
            el('span', { className: 'file-size', textContent: sizeOf(f.size) }),
            el('span', { className: 'dot', 'aria-hidden': 'true', textContent: '·' }),
            el('time', { className: 'file-date', textContent: when(f.addedAt), dateTime: iso(f.addedAt) }))),
        busy ? el('span', { className: 'badge is-running' }, icon(ICONS.run), el('span', { textContent: $t('Claude is reading it…') })) : null),
      k === 'other' ? el('p', { className: 'file-warn' }, icon(ICONS.info), el('span', { textContent: $t('Balu may not be able to read this type.') })) : null);
    if (fileAsk?.id === f.id) row.append(askForm(f, name));
    else if (fileDel === f.id) row.append(delNode(f, name));
    else row.append(el('div', { className: 'flow-buttons file-buttons' },
      el('button', { className: 'btn primary file-ask', 'data-k': 'file-ask', type: 'button', disabled: filesBusy != null, 'aria-label': $t('Ask about "{0}"', name), on: { click: () => openAsk(f) } }, icon(ICONS.chat), el('span', { textContent: $t('Ask') })),
      el('button', { className: 'btn ghost file-del', 'data-k': 'file-del', type: 'button', disabled: busy, 'aria-label': $t('Delete "{0}"', name), on: { click: () => { fileDel = f.id; fileAsk = null; fileNote = null; redraw('files'); fileFocus(f.id, '.file-cancel'); } } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
    return row;
  }
  const fileFocus = (id, sel) => $('file-list')?.querySelector(`[data-id="${CSS.escape(String(id))}"] ${sel}`)?.focus();
  function openAsk(f) {
    fileAsk = { id: f.id, text: '' }; fileDel = null; fileNote = null; fileProblem = null;
    redraw('files');
    $('file-q')?.focus();
  }
  // The question: Enter or Send sends it, Esc or Cancel steps back.
  function askForm(f, name) {
    const cancel = () => { fileAsk = null; redraw('files'); fileFocus(f.id, '.file-ask'); };
    const input = el('input', { className: 'key-input file-q', id: 'file-q', type: 'text', value: fileAsk.text, autocomplete: 'off', maxLength: 2000, placeholder: $t('For example: what are the main points?'), 'aria-describedby': 'file-q-hint',
      on: { input: () => { fileAsk.text = input.value; } } });
    return el('form', { className: 'flow-ask file-askbox', id: 'file-askbox', autocomplete: 'off', 'aria-label': $t('Ask about "{0}"', name),
      on: { submit: (e) => { e.preventDefault(); askFile(f); }, keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
      el('label', { className: 'field-label', for: 'file-q', textContent: $t('Your question') }),
      input,
      el('div', { className: 'file-ask-foot' },
        el('p', { className: 'card-hint', id: 'file-q-hint', textContent: $t('The answer shows up in Conversation.') }),
        el('div', { className: 'hist-ask-buttons' },
          el('button', { className: 'btn ghost file-cancel', id: 'file-q-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
          el('button', { className: 'btn primary', id: 'file-q-send', type: 'submit', disabled: filesBusy != null }, el('span', { textContent: $t('Send') }), icon(ICONS.send)))));
  }
  function askFile(f) {
    const question = String(fileAsk?.text ?? '').trim();
    if (!question) { $('file-q')?.focus(); return; }
    if (filesBusy != null) return;
    send({ type: 'file_ask', ids: [f.id], question, via: 'text' });
    fileAsk = null;
    show('chat');
    $('chat-input')?.focus();
  }
  function delNode(f, name) {
    const cancel = () => { fileDel = null; redraw('files'); fileFocus(f.id, '.file-del'); };
    return el('div', { className: 'flow-ask is-delete', role: 'group', 'aria-labelledby': `fd-${f.id}`, on: { keydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } } } },
      el('p', { className: 'hist-ask', id: `fd-${f.id}` }, el('strong', { textContent: $t('Delete "{0}"?', name) }), ' ', el('span', { textContent: $t('The file is removed from this computer and cannot be undone.') })),
      el('div', { className: 'hist-ask-buttons' },
        el('button', { className: 'btn ghost file-cancel', 'data-k': 'file-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
        el('button', { className: 'btn danger file-del-yes', 'data-k': 'file-del-yes', type: 'button', on: { click: () => deleteFile(f) } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
  }
  function deleteFile(f) {
    send({ type: 'file_delete', id: f.id });
    const i = files.findIndex((x) => x.id === f.id);
    files = files.filter((x) => x.id !== f.id);
    filesUsed = Math.max(0, filesUsed - (Number(f.size) || 0));
    fileDel = null; fileProblem = null; fileNote = [$k('File deleted.')];
    redraw('files');
    const next = files[Math.min(i, files.length - 1)];
    if (next) { fileFocus(next.id, '.file-ask'); if (!document.activeElement?.closest?.('.file')) fileFocus(next.id, '.file-del'); } else $('file-choose')?.focus();
  }
  function gotFiles(m) {
    files = (Array.isArray(m.files) ? m.files : []).filter((f) => f && f.id != null);
    const mx = m.max && typeof m.max === 'object' ? m.max : {};
    for (const k of ['size', 'count', 'total']) if (Number.isFinite(mx[k]) && mx[k] > 0) filesMax[k] = mx[k];
    filesUsed = Number.isFinite(m.used) && m.used >= 0 ? m.used : files.reduce((n, f) => n + (Number(f.size) || 0), 0);
    filesBusy = m.busy ?? null;
    filesError = m.error ? String(m.error) : null;
    const sig = JSON.stringify([files, filesMax, filesUsed, filesBusy, filesError]), same = sig === filesSig;
    filesSig = sig;
    if (fileAsk && !fileById(fileAsk.id)) fileAsk = null;
    if (fileDel != null && !fileById(fileDel)) fileDel = null;
    const u = m.upload && typeof m.upload === 'object' ? m.upload : null;
    if (u && upload && u.upload === upload.id) {
      // The sidecar has dropped the piece it had; the ones still in line wait for you to pick them again.
      if (u.error) { upQueue = []; endUpload(String(u.error)); return; }
      if (u.done) { endUpload(null, [$k('Added "{0}".'), upload.name]); return; }
      if (same) return; // only how much has arrived: the bar is the page's own count
    }
    redraw('files');
  }

  // ---------------------------------------------------------------- the "Live" column
  const box = (id, title, empty) => $(id).replaceChildren(el('h3', { id: `h-${id.slice(4)}`, textContent: $t(title) }), el('p', { className: 'empty', textContent: $t(empty) }));
  function drawLive() {
    $('live-title').textContent = $t('Live§dashboard'); $('live-sub').textContent = $t('What I am doing now.');
    drawNow(); drawWait(true); drawLog();
    $('stop').replaceChildren(el('span', { className: 'sq', 'aria-hidden': 'true' }), el('span', { textContent: $t('Stop everything') }));
    $('stop-why').textContent = $t('Cancels the current action, empties the queue and pauses listening.');
    drawStatus();
  }
  // Voice on without the microphone's permission hears nothing: it shows as off, with the way to why.
  function drawStatus() {
    const st = state?.status, quiet = deaf() && (st?.state === 'listening' || st?.state === 'paused') && !st.teaching;
    if (quiet) window.BaluLive?.renderStatus($('live-status'), { state: 'off' }, $t);
    else window.BaluLive?.renderStatus($('live-status'), state?.status, $t);
    drawMic(quiet ? 'off' : st?.state);
  }
  $('stop').addEventListener('click', () => send(STOP_ALL));
  // Pause / Resume listening, beside the chip. It keeps no state of its own: what it says comes from the status the
  // sidecar sends to the panel and here, so both always match. Voice off (or no status yet): hidden. While I'm working
  // the Mac the status doesn't say, so the panel's own state does (voice.paused); pausing is always safe, so it stays on.
  // Voice off by you: Turn voice on. Off for another reason (a permission, a file): See why, the panel's Listening page.
  function drawMic(st) {
    const b = $('mic-pause'), v = $('voice-fix');
    const on = st === 'listening' || st === 'paused' || st === 'controlling';
    const paused = st === 'paused' || (st === 'controlling' && state?.voice?.paused === true);
    b.hidden = !on; b.disabled = !on;
    b.setAttribute('aria-pressed', String(paused));
    b.replaceChildren(icon(paused ? ICONS.resume : ICONS.pause), el('span', { textContent: paused ? $t('Resume listening') : $t('Pause listening') }));
    const had = document.activeElement === v || document.activeElement === b, what = state?.voice?.on === false ? 'voice' : 'listening';
    v.hidden = st !== 'off'; v.dataset.what = what;
    v.replaceChildren(icon(what === 'voice' ? ICONS.mic : ICONS.info), el('span', { textContent: what === 'voice' ? $t('Turn voice on') : $t('See why') }));
    if (had && document.activeElement?.hidden) (v.hidden ? b : v).focus(); // the one that took its place
  }
  $('voice-fix').addEventListener('click', () => fix($('voice-fix').dataset.what));
  $('mic-pause').addEventListener('click', () => { if (!$('mic-pause').disabled) send(MIC_PAUSE); });

  function drawNow() {
    drawStop();
    if (!now) { box('box-now', $k('Now§live'), $k('Nothing going on right now.')); return; }
    $('box-now').replaceChildren(el('h3', { id: 'h-now', textContent: $t('Now§live') }),
      el('p', { className: 'now' }, el('span', { className: 'pulse', 'aria-hidden': 'true' }), el('span', { textContent: String(now) })));
  }
  // Stop everything fills up only while there's something to stop; at rest it's an outline, and still pauses listening.
  const drawStop = () => $('stop').classList.toggle('is-busy', !!now || reviews.length > 0 || state?.status?.state === 'controlling');
  // Waiting for you: the first card in full (review-card.js: only a mouse click on Approve says yes; Esc or Decline
  // says no), the others below it, short, with how many there are. The number is of all of them, always. While the first card
  // stays, others coming or going never redraw it, and its buttons stay where they are (holdCard).
  const waitSaid = el('p', { className: 'sr-only', id: 'wait-said', role: 'status' }); // the new number, for screen readers
  $('live').append(waitSaid);
  let waitCount = 0;
  const countText = () => $n(reviews.length, '{0} waiting', '{0} waiting');
  function drawWait(force) {
    const b = $('box-wait'), first = reviews[0] ?? null;
    drawStop();
    if (reviews.length !== waitCount) {
      waitCount = reviews.length;
      waitSaid.textContent = waitCount ? `${$t('Waiting for you')}: ${waitCount}` : $t('Nothing waiting for your approval.');
    }
    if (!first) { shownReview = null; box('box-wait', $k('Waiting for you'), $k('Nothing waiting for your approval.')); return; }
    const had = !!document.activeElement && b.contains(document.activeElement);
    const open = b.querySelector('.wait-first');
    if (!force && shownReview === first.id && open) {
      const c = b.querySelector('h3 .count');
      if (c.textContent !== String(reviews.length)) { holdCard(open); c.textContent = String(reviews.length); c.setAttribute('aria-label', countText()); }
      drawRest(); tightCard(open);
      return;
    }
    shownReview = first.id;
    const card = el('div', { className: `wait-first${reviews.length > 1 ? ' is-many' : ''}`, tabIndex: 0 });
    window.BaluLive?.renderReview(card, first, $t, (yes, how) => answer(first.id, yes, how, first.nonce));
    // See all covers the page: a field left behind it doesn't keep the keys (Esc says no there too).
    card.addEventListener('click', () => { if (card.classList.contains('is-open') && !card.contains(document.activeElement)) card.focus(); });
    b.replaceChildren(el('h3', { id: 'h-wait' }, el('span', { textContent: $t('Waiting for you') }), el('span', { className: 'count', textContent: String(reviews.length), 'aria-label': countText() })),
      card, el('div', { className: 'wait-rest', id: 'wait-rest' }));
    drawRest();
    if (had) card.focus();
  }
  // The column is laid out for the card alone or with others (is-many) when the card is drawn. When that changes under an
  // open card, the card keeps its height (is-held). Drawn alone and with no room left below it, "N more after this one"
  // takes the place of the card's hint, under the buttons (is-tight).
  function holdCard(card) {
    const has = (c) => card.classList.contains(c);
    if (has('is-held')) { if (!has('is-many') && reviews.length < 2) card.classList.remove('is-held', 'is-tight'); return; }
    if (has('is-open')) { card.classList.toggle('is-many', reviews.length > 1); return; } // See all covers the column
    card.style.setProperty('--held', getComputedStyle(card).height);
    card.classList.add('is-held');
  }
  function tightCard(card) {
    const more = $('wait-rest').querySelector('.wait-more'), hint = card.querySelector('.balu-review-hint');
    if (!more || !hint || !card.matches('.is-held:not(.is-many, .is-tight, .is-open)')) return;
    if (more.getBoundingClientRect().bottom <= $('wait-rest').getBoundingClientRect().bottom) return;
    const css = getComputedStyle(hint);
    card.style.setProperty('--held', `${parseFloat(getComputedStyle(card).height) - parseFloat(css.height) - parseFloat(css.marginTop)}px`);
    card.classList.add('is-tight');
  }
  window.addEventListener('resize', () => { // another size: laid out again
    const card = $('box-wait').querySelector('.wait-first.is-held');
    if (card) { card.classList.remove('is-held', 'is-tight'); card.classList.toggle('is-many', reviews.length > 1); }
  });
  function drawRest() {
    const rest = reviews.slice(1), r = $('wait-rest');
    if (!r) return;
    const at = document.activeElement?.closest?.('.wait-mini')?.dataset.id;
    for (const id of miniOpen) if (!rest.some((v) => String(v.id) === id)) miniOpen.delete(id);
    r.replaceChildren(...(rest.length ? [
      el('p', { className: 'wait-more', textContent: $n(rest.length, '{0} more after this one', '{0} more after this one') }),
      el('ul', { className: 'wait-list' }, rest.map((v) => el('li', { className: `wait-mini is-${v.kind ?? 'other'}`, 'data-id': v.id, title: [v.action, v.agent, v.app].filter(Boolean).join(' · ') }, el('div', { className: 'mini-row' },
        el('span', { className: 'mini-what', textContent: v.action || $t(window.BaluLive?.REVIEW_TITLES?.[v.kind] ?? 'Review before I go ahead') }),
        el('span', { className: 'mini-sub', textContent: [v.agent ? $t('Agent: {0}', v.agent) : null, v.app].filter(Boolean).join(' · ') }))))),
    ] : []));
    foldMinis();
    if (at) [...r.querySelectorAll('.wait-mini')].find((n) => n.dataset.id === at)?.firstChild.focus();
  }
  // A request in line shows two lines; with more to read, a click (or Enter) opens it, and another closes it.
  const miniOpen = new Set();
  function foldMinis() {
    for (const li of document.querySelectorAll('.wait-mini')) {
      const row = li.firstChild, open = miniOpen.has(li.dataset.id);
      li.classList.toggle('is-open', open);
      const cut = open || [...row.children].some((n) => n.scrollHeight > n.clientHeight + 1);
      row.classList.toggle('is-cut', cut);
      if (cut) { row.tabIndex = 0; row.setAttribute('role', 'button'); row.setAttribute('aria-expanded', String(open)); }
      else for (const a of ['tabindex', 'role', 'aria-expanded']) row.removeAttribute(a);
    }
  }
  function flipMini(e) {
    const row = e.target.closest?.('.mini-row.is-cut'), id = row?.parentNode.dataset.id;
    if (!row) return;
    e.preventDefault();
    if (!miniOpen.delete(id)) miniOpen.add(id);
    foldMinis();
  }
  $('box-wait').addEventListener('click', flipMini);
  $('box-wait').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) flipMini(e); });
  // The answer, as the assistant's: yes only from a click on Approve, sent back with the card's nonce; Esc and Decline say no.
  function answer(id, yes, how, nonce) {
    send({ type: 'answer', id, text: yes && how === 'click' ? 'yes' : null, ...(how === 'click' || (how === 'esc' && !yes) ? { via: how } : {}), ...(typeof nonce === 'string' ? { nonce } : {}) });
    reviews = reviews.filter((v) => v.id !== id);
    drawWait(true);
  }

  // What just happened, newest first: when, what, where, and how it went: approved by you or declined, too.
  const LOG_RESULTS = { ok: $k('Done§action'), error: $k("Didn't work"), cancelled: $k('Cancelled§action') };
  function drawLog() {
    if (!log.length) { box('box-log', $k('What just happened'), $k('Nothing yet in this session.')); return; }
    $('box-log').replaceChildren(el('h3', { id: 'h-log', textContent: $t('What just happened') }),
      el('ol', { className: 'log-list', reversed: true }, [...log].reverse().map((l) => {
        const res = Object.hasOwn(LOG_RESULTS, l.result) ? l.result : 'ok';
        return el('li', { className: `log-row is-${res}` },
          el('time', { className: 'log-time', textContent: clock(l.at), dateTime: iso(l.at) }),
          el('span', { className: 'log-main' },
            el('span', { className: 'log-what', textContent: l.what ?? '' }),
            el('span', { className: 'log-sub' }, el('span', { textContent: appOf(l) }),
              l.approved === false ? el('span', { className: 'log-appr no', textContent: l.unanswered ? $t('No answer§sign') : $t('Declined§sign') }) : el('span', { className: `log-res is-${res}`, textContent: $t(LOG_RESULTS[res]) }),
              l.approved === true ? el('span', { className: 'log-appr', textContent: $t('Approved§log') }) : null)));
      })));
  }

  // A fade at the foot of whatever scrolls, only while there's more below (dashboard.css .has-more).
  const SCROLLS = '#center:not(.is-chat), #chat-scroll, .live-box.log, #wait-rest, #nav';
  let looking = 0;
  function drawMore() {
    looking = 0;
    foldMinis();
    for (const n of document.querySelectorAll(SCROLLS)) n.classList.toggle('has-more', n.scrollHeight - n.scrollTop - n.clientHeight > 4);
  }
  const lookMore = () => { looking ||= requestAnimationFrame(drawMore); };
  document.addEventListener('scroll', lookMore, { capture: true, passive: true });
  window.addEventListener('resize', lookMore);
  document.fonts?.ready.then(lookMore);
  if (window.MutationObserver) new MutationObserver(lookMore).observe($('dash'), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open', 'style'] });

  // Esc says no to the card on top wherever the focus is, as it does on the card itself (review-card.js): one press, one
  // card (a key held down does no more). It keeps its own job, and answers nothing, while you type in a field or pick
  // from a list, and while a question of the page, a search or the guided tour is open.
  const TYPED = 'textarea, select, [contenteditable], input:not([type="radio"], [type="checkbox"], [type="button"], [type="submit"])';
  const askingHere = () => !!document.querySelector('#center :is(.flow-ask, .is-confirm)') || (page === 'history' && !!histQuery.trim()) || !!(tour && (tour.open || state?.tour?.active));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    if (document.activeElement?.matches(TYPED) || askingHere()) return;
    $('box-wait').querySelector('.wait-first')?.onkeydown?.(e);
  });
  // Esc: nothing here closes, stops or collapses (Esc twice is the app-wide stop, handled by the shell).
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); });

  // ---------------------------------------------------------------- guided tour
  // The engine and its words are the panel's (../panel/tour.js, ../i18n/tutorial.js). This window picks the tour up from
  // state.tour at a step of a menu of its own, handed over by the panel, and lights its own places (#nav-chat, #live,
  // #stop…). A step of the panel's (Back from the first one here) collapses back to it (tour.js).
  // While a card is up, Esc closes only the tour: tour.js hears it first (on the window, capturing) and stops it there;
  // with the app's global Esc held, the shell hands it to this window instead (voice.rs tour_esc).
  const tour = window.BaluTour?.create({
    win: 'dashboard', send, state: () => state,
    goPage: (p) => { const id = String(p).split(':')[0]; if (Object.hasOwn(PAGES, id) && id !== page) show(id); },
  }) ?? null;
  // With a request waiting, a low window has no room for Now or for the log (dashboard.css): no step for a box that isn't
  // there. Asked again whenever that may have changed: what came in, or the window's size.
  let hides = '';
  const hidden = (id) => window.getComputedStyle?.($(id))?.display === 'none';
  function tourUpdate() {
    const now = { nowHidden: hidden('box-now'), logHidden: hidden('box-log') };
    hides = JSON.stringify(now);
    tour?.update({ ...state, ...(state.tour ? { tour: { ...state.tour, conds: { ...state.tour.conds, ...now } } } : {}) });
  }
  function tourFollow() {
    if (!tour || !state) return;
    if (hides === JSON.stringify({ nowHidden: hidden('box-now'), logHidden: hidden('box-log') })) tour.place(); else tourUpdate();
  }
  addEventListener('resize', tourFollow);

  // ---------------------------------------------------------------- the mascot
  // The panel header's drawing (10-dither.js), your look, at the top of the menu. Decorative.
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const LED = [[5, 5, 5], [0, 107, 94], [0, 194, 168], [0, 245, 196], [230, 241, 240]];
  let pointer = null;
  addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('mouseleave', () => { pointer = null; });
  function mascot(canvas, w, h, look) {
    if (!window.Jarvis?.ditherKit) return null;
    const dpr = Math.min(2, devicePixelRatio || 1), z = 0.5, y = 0.55;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    w /= z; h /= z;
    const env = { w, h, dpr, t: 0, unit: 340, transparent: true, spawn: { x: w / 2, y: h * y }, safe: { left: 0, right: 0, top: 0, bottom: 0 },
      mouse: { x: w / 2, y: h * y, inside: false, active: false }, sleepy: 0, reduced: REDUCED.matches };
    const kit = Jarvis.ditherKit({ id: 'dashboard', label: $t('Dashboard'), matrix: true, pixel: 1.3, glow: 0.55, speed: 80, pal: LED,
      plugin: () => ({ busy: () => true, pose: () => null }) }).create(env);
    kit.setLook(look); kit.resize(env);
    kit.mover.anchor = { x: w / 2, y: h * y, r: 1.5 };
    kit.vanish(null, true);
    setTimeout(() => kit.appear(REDUCED.matches ? 'crt' : 'materialize', w / 2, h * y), 120);
    let last = 0;
    const loop = (now) => {
      requestAnimationFrame(loop);
      const dt = Math.min(1 / 30, (now - (last || now)) / 1000); last = now;
      if (document.hidden) return;
      env.t += dt; env.reduced = REDUCED.matches;
      const r = canvas.getBoundingClientRect();
      if (pointer) Object.assign(env.mouse, { x: (pointer[0] - r.left) / z, y: (pointer[1] - r.top) / z, inside: true, active: true });
      else Object.assign(env.mouse, { x: w * 1.6, y: h * y, inside: true, active: true });
      kit.update(dt, env);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
      ctx.save(); kit.draw(ctx, env); ctx.restore();
    };
    requestAnimationFrame(loop);
    return { setLook: (l) => kit.setLook(l) };
  }
  let me = null, look = null;

  // ---------------------------------------------------------------- everything, in the language in use
  function drawAll() {
    document.documentElement.lang = JARVIS_I18N.lang;
    document.title = TAURI ? $t('Balu - Daludi') : $t('Balu - Daludi (preview with sample data)');
    const focus = document.activeElement?.id;
    drawMenu(); drawPage(); drawLive();
    if (focus && $(focus)) $(focus).focus();
    tour?.place(); // the menu was drawn again: the lit place follows it
  }
  // From the sidecar: the whole state, and the dashboard's own messages. A language change redraws every text in place
  // (no reload: nothing is lost, not even what you were typing).
  window.__dashboard = (m) => {
    if (m?.kind === 'state' && m.state) {
      const first = !state; state = m.state;
      const lang = m.state.appLang ? JARVIS_I18N.known(m.state.appLang) : JARVIS_I18N.lang;
      if (lang !== JARVIS_I18N.lang) { JARVIS_I18N.set(lang); drawAll(); }
      else { drawStatus(); drawStop(); drawNotice(); }
      if (state.name) $('name').textContent = state.name;
      const l = state.look || 'jarvis'; // the default look's id (Balu)
      if (!me) me = mascot($('mascot'), 120, 88, l); else if (l !== look) me.setLook(l);
      look = l;
      if (first && Object.hasOwn(PAGES, m.state.page ?? '')) show(m.state.page);
      tourUpdate(); // after the page is drawn, so the lit place is there
    } else if (m?.kind === 'status') { if (state) state.status = m.status; else state = { status: m.status }; drawStatus(); drawStop(); }
    else if (m?.kind === 'limit') { limit = m.text ? String(m.text) : null; drawNotice(); }
    else if (m?.kind === 'chat') {
      chat = { id: m.id ?? null, items: Array.isArray(m.items) ? m.items.slice(-MAX) : [] }; room = MAX;
      if (page === 'chat') drawPage(); else if (page === 'history') drawHistoryList();
      if (page === 'chat' && found?.id.startsWith(`${chat.id}:`) && Date.now() - found.at < 3000) findItem(found.id);
    } else if (m?.kind === 'chat_add') {
      if (m.id != null && chat.id != null && m.id !== chat.id) return; // another conversation's: a 'chat' brings the new one
      if (chat.id == null) chat.id = m.id ?? null;
      putItem(m.item); takenChat(m.item);
    } else if (m?.kind === 'chat_refused') { refusedChat(String(m.text ?? ''));
    } else if (m?.kind === 'chat_update') {
      if (m.id != null && chat.id != null && m.id !== chat.id) return;
      updateItem(m.itemId, m.text);
    } else if (m?.kind === 'chat_earlier') { gotEarlier(m);
    } else if (m?.kind === 'history_open') {
      chat = { id: m.id ?? null, items: Array.isArray(m.items) ? m.items.slice(-MAX) : [] }; room = MAX;
      show('chat');
      $('chat-input')?.focus();
      if (finding?.startsWith(`${chat.id}:`)) findItem(finding);
    } else if (m?.kind === 'now') { now = m.text || null; drawNow(); }
    else if (m?.kind === 'reviews') { reviews = Array.isArray(m.items) ? m.items.filter((v) => v && v.id != null) : []; drawWait(false); }
    else if (m?.kind === 'forgot') { forgot = m; drawForgot(); toBottom(false); }
    else if (m?.kind === 'log') { log = Array.isArray(m.items) ? m.items.slice(-MAX) : []; drawLog(); }
    else if (m?.kind === 'log_add' && m.item) { log.push(m.item); if (log.length > MAX) log.shift(); drawLog(); }
    else if (m?.kind === 'connections' || m?.type === 'connections') gotConnections(m);
    else if (m?.kind === 'assistant' || m?.type === 'assistant') gotAssistant(m);
    else if (m?.kind === 'home' || m?.type === 'home') gotHome(m);
    else if (m?.kind === 'flows' || m?.type === 'flows') gotFlows(m);
    else if (m?.kind === 'files' || m?.type === 'files') gotFiles(m);
    else if (m?.kind === 'bridge' || m?.type === 'bridge') gotBridge(m);
    else if (m?.kind === 'history') {
      gotKeep(m);
      // An answer to a search you've since changed is skipped (the newer one is on its way).
      if (m.query != null && String(m.query).trim() !== histQuery.trim()) return;
      hist = { items: Array.isArray(m.items) ? m.items : [] };
      if (confirmId != null && !hist.items.some((h) => h.id === confirmId)) confirmId = null;
      if (page === 'history') drawHistoryList();
    }
    if (m?.kind !== 'state') tourFollow(); // what it brought may have moved the lit place
  };
  drawAll();
  send({ type: 'dashboard', action: 'open' }); // the shell's: the last state again
  send({ type: 'home_get', open: true }); // the sidecar's: the conversation, the requests waiting, the log and every page
  if (page === 'history') askHistory();
  else if (page === 'connections') { send({ type: 'connections_get' }); send({ type: 'bridge_get' }); }
  else if (page === 'assistant') send({ type: 'assistant_get' });
  else if (page === 'flows') send({ type: 'flows_get' });
  else if (page === 'files') send({ type: 'files_get' });
  else if (page === 'home') waitHome();

  // ---------------------------------------------------------------- browser preview
  // Sample data, like the panel's preview: ?paused, ?controlling or ?voiceoff for the other statuses, ?look=hexa,
  // ?reviews=0, 1 or 2 cards waiting (2 unless said), ?empty for a fresh start, ?nokey for Connections before a Composio
  // key is saved, ?bridge for the hidden OpenBot team section on Connections, ?nohome for a sidecar that never sends the Home numbers,
  // ?nobrain for no AI connected, ?noperm (or ?noperm=mic) for a permission that's missing, ?limit for the AI's limit, ?teaching
  // for a lesson going on, ?flowpaused for the active flow paused, ?os=windows or linux for the tour's words there, ?live for
  // Live in the tour's words, ?nogemini for no Gemini key, ?signedout for the AI's account signed out (another one is in),
  // ?download (or ?download=downloading or error) for a voice model that isn't here yet, ?many for very long numbers and words. Everything in it is made up (no real key: the preview keeps only a mask, as the sidecar does).
  function preview() {
    const p = new URLSearchParams(location.search);
    const s = {
      version: '2.0.0', name: 'Balu', look: p.get('look') ?? 'jarvis', appLang: p.get('lang') ?? JARVIS_I18N.lang,
      status: { state: p.has('controlling') ? 'controlling' : p.has('paused') ? 'paused' : p.has('voiceoff') ? 'off' : 'listening', ...(p.has('teaching') ? { teaching: true } : {}), ...(p.has('paused') ? { reason: 'silence' } : {}), since: Date.now() },
      voice: { on: !p.has('voiceoff'), paused: p.has('paused'), ...(p.has('download') ? { download: { status: p.get('download') || 'missing', size: '640 MB', pct: 40 } } : {}) },
      geminiKey: !p.has('nogemini'),
      providers: [{ id: 'anthropic', label: 'Anthropic', on: !p.has('nobrain') && !p.has('signedout'), method: 'oauth' }, { id: 'openai', label: 'OpenAI', on: p.has('signedout'), method: 'oauth' }, { id: 'local', label: 'Ollama', on: false, method: 'local' }],
      model: p.has('nobrain') ? null : { provider: 'anthropic', id: 'claude-sonnet-5', name: 'Claude Sonnet 5', providerLabel: 'Anthropic' },
      permsMissing: p.has('noperm') ? [p.get('noperm') || 'screen'] : [],
      // ?tour=<step>: the guided tour going on here at that step, as handed over by the panel.
      tour: { active: p.has('tour'), stepId: p.get('tour'), resumeStep: null, seen: [], offer: null, newCount: 0, lang: (p.get('lang') ?? JARVIS_I18N.lang) === 'en' ? 'en' : 'pt',
        conds: { snap: true, circle: true, hotkeys: true, wake: false, hands: true, notLite: true, bridge: false, gameMode: false, notch: false, updater: false, live: p.has('live'), claude: !p.has('nobrain'), mac: !p.has('os') || p.get('os') === 'mac', facts: !p.has('empty') },
        keys: { talk: 'Control + Option', write: 'Option + Command', list: 'Control + Option + L', snap: 'Control + Option + A', pause: 'Control + Option + M', summon: 'Control + Option + S' }, platform: p.get('os') ?? 'mac', hint: false },
    };
    const S = sample((p.get('lang') ?? JARVIS_I18N.lang) === 'en' ? 'en' : 'pt-BR', p.has('empty'));
    if ((p.get('os') ?? 'mac') !== 'mac') S.assistant.voices = []; // Live's voices are the Mac's
    if (p.has('many')) {
      for (const d of S.home.days) { d.voice *= 123456; d.text *= 98765; }
      S.home.totals = { conversations: 12345, messages: 98765432, approved: 1234567 };
      if (S.reviews[1]) S.reviews[1].action += `: ${S.reviews[1].text}`;
    }
    const say = (m, ms = 0) => setTimeout(() => window.__dashboard(m), ms);
    // The tour's conditions as the sidecar's tourConds() has them, from what is on show here.
    const conds = () => {
      const on = F.filter((f) => f.state !== 'draft'), st = s.status.state, used = H.days.some((d) => d.voice + d.text > 0), brain = s.providers.some((x) => x.on);
      const out = !!s.model && brain && !s.providers.some((x) => x.id === s.model.provider && x.on);
      const deaf = s.voice.on && s.permsMissing.some((x) => x === 'mic' || x === 'speech');
      return { ...s.tour.conds, bridge: p.has('bridge'), claude: s.providers[0].on, account: brain, signedOut: out, strip: !brain || out || s.permsMissing.length > 0, chats: S.chat.length > 0, actionCard: S.chat.some((x) => x.role === 'action'),
        homeUse: used, homeNumbers: used || Object.values(H.totals).some((x) => x > 0), history: S.history.length > 0, files: FL.length > 0,
        flows: F.length > 0, flowResult: F.some((f) => f.lastResult), flowDraft: on.length < F.length, flowOn: on.length > 0, flowHeld: on[0]?.state === 'paused',
        composioKey: C.key.set, moreApps: C.apps.some((a) => !a.featured),
        statusTeaching: !!s.status.teaching && st !== 'controlling', statusWorking: st === 'controlling', showsOff: st === 'off' || (deaf && !s.status.teaching && st !== 'controlling'),
        busy: !!S.now, waiting: queue.length > 0, logged: S.log.length > 0, aiLimit: p.has('limit'), voiceOn: s.voice.on, paused: s.voice.paused };
    };
    const push = (ms = 0) => { s.tour = { ...s.tour, conds: conds() }; say({ kind: 'state', state: { ...s } }, ms); };
    const fold = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    let queue = S.reviews.slice(0, Math.max(0, Math.min(2, Number(p.get('reviews') ?? 2)))), keep = 90, keepQ = null, n = 0;
    const histOut = (query) => {
      const want = fold(query ?? '');
      say({ kind: 'history', items: S.history.filter((h) => !want || fold(h.title).includes(want)), retention: keep, ask: keepQ && { ...keepQ }, ...(query ? { query } : {}) }, 120);
    };
    const C = { key: p.has('nokey') ? { set: false, masked: null } : { set: true, masked: '••••••••k3Q9' }, apps: p.has('nokey') ? S.apps.filter((a) => a.featured).map((a) => ({ ...a, on: true, state: 'not_connected' })) : S.apps, askBeforeChange: true };
    const A = { ...S.assistant }, H = { ...S.home };
    let F = S.flows.map((f) => ({ ...JSON.parse(JSON.stringify(f)), ...(p.has('flowpaused') && f.state === 'active' ? { state: 'paused' } : {}) })), fn = 0;
    const flowsOut = (ms, more = {}) => say({ type: 'flows', flows: JSON.parse(JSON.stringify(F)), max: 20, maxSteps: 10, ...more }, ms);
    const flow = (id) => F.find((f) => f.id === id);
    // Files: kept in memory; the pieces arrive a little apart, as through the app.
    let FL = S.files.map((f) => ({ ...f })), fbusy = null, fln = 0;
    const ups = new Map();
    const filesOut = (ms, more = {}) => say({ type: 'files', files: JSON.parse(JSON.stringify(FL)), max: { size: 50 * 1024 * 1024, count: 50, total: 500 * 1024 * 1024 }, used: FL.reduce((t, f) => t + f.size, 0), busy: fbusy, ...more }, ms);
    const kindByName = (x) => (/\.pdf$/i.test(x) ? 'pdf' : /\.(png|jpe?g|gif|webp|heic)$/i.test(x) ? 'image' : /\.(txt|md|csv|json|html?|log)$/i.test(x) ? 'text' : 'other');
    const conn = (ms, more = {}) => say({ kind: 'connections', ...JSON.parse(JSON.stringify(C)), ...more }, ms);
    const asst = (ms, more = {}) => say({ kind: 'assistant', ...JSON.parse(JSON.stringify(A)), ...more }, ms);
    const app = (id) => C.apps.find((a) => a.id === id);
    // The hidden OpenBot team section: only with ?bridge (without it, as a sidecar without the flag, bridge_get gets nothing).
    // No address in the sample (this file holds none): type one to try Save and the switch.
    const ago = (min) => Date.now() - min * 60e3;
    const BT = (p.get('lang') ?? JARVIS_I18N.lang) === 'en' ? ["Prepare the week's summary for Monday.", 'Open the budget spreadsheet on the Mac.', 'Check that the site is up.']
      : ['Preparar o resumo da semana para segunda.', 'Abrir a planilha de orçamento no Mac.', 'Ver se o site está no ar.'];
    const B = {
      targets: [{ to: 'maestro', url: '', hasKey: true, on: false }, { to: 'hermes', url: '', hasKey: false, on: false }],
      history: [
        { id: 'b1', to: 'maestro', text: BT[0], at: ago(60 * 26), status: 'sent', code: 200 },
        { id: 'b2', to: 'hermes', text: BT[1], at: ago(90), status: 'failed', code: 502 },
        { id: 'b3', to: 'maestro', text: BT[2], at: ago(12), status: 'refused', code: null },
      ],
      limits: { perHour: 10, maxText: 2000 },
    };
    const bridgeOut = (ms) => { if (p.has('bridge')) say({ type: 'bridge', ...JSON.parse(JSON.stringify(B)) }, ms); };
    const target = (to) => B.targets.find((t) => t.to === to);
    window.__sent = [];
    push();
    const got = async (cmd, args) => {
      if (cmd !== 'sidecar_send') return null;
      const m = args.msg;
      window.__sent.push(m);
      console.log('[preview] would send', JSON.stringify(m.type === 'composio_key_set' || m.type === 'bridge_save' ? { ...m, key: '…' } : m.type === 'file_chunk' ? { ...m, data: `(${m.data.length} chars)` } : m));
      // The tour's messages, kept as the sidecar would (step, and closed with where it was kept to take up again).
      if (m.type === 'tour' && m.action === 'start') { Object.assign(s.tour, { active: true, stepId: m.stepId, offer: null }); push(60); }
      else if (m.type === 'tour' && m.action === 'step') { s.tour = { ...s.tour, stepId: m.stepId }; push(60); }
      else if (m.type === 'tour' && m.action === 'close') { s.tour = { ...s.tour, active: false, resumeStep: m.reason === 'done' ? null : s.tour.stepId, stepId: null }; push(60); }
      if (m.type === 'dashboard' && m.action === 'open') {
        say({ kind: 'chat', id: S.current, items: S.chat }, 10); say({ kind: 'now', text: S.now }, 10);
        say({ kind: 'reviews', items: queue }, 10); say({ kind: 'log', items: S.log }, 10);
        if (p.has('limit')) say({ kind: 'limit', text: S.limit }, 10);
        conn(10); asst(10); if (!p.has('nohome')) say({ ...H }, 10); flowsOut(10); filesOut(10);
      } else if (m.type === 'home_get') { if (!p.has('nohome')) say({ ...H }, 60); }
      else if (m.type === 'stats_reset') {
        Object.assign(H, { totals: { conversations: 0, messages: 0, approved: 0 }, days: H.days.map((d) => ({ ...d, voice: 0, text: 0 })), since: Date.now() });
        say({ ...H }, 120);
      } else if (m.type === 'connections_get') conn(80);
      else if (m.type === 'composio_key_set') {
        C.key = { set: true, masked: `••••••••${String(m.key).slice(-4)}` };
        if (!C.apps.some((a) => !a.featured)) C.apps = S.apps.map((a) => ({ ...a, on: true, state: 'not_connected', error: undefined }));
        conn(400);
      } else if (m.type === 'composio_key_remove') {
        C.key = { set: false, masked: null }; C.apps = S.apps.filter((a) => a.featured).map((a) => ({ ...a, on: true, state: 'not_connected', error: undefined })); conn(120);
      } else if (m.type === 'connection_connect') {
        const a = app(m.app); if (a) { a.state = 'connected'; a.on = true; delete a.error; } conn(1500);
      } else if (m.type === 'connection_toggle') {
        const a = app(m.app);
        if (a && !m.on) { a.on = false; if (a.state !== 'off') a.was = a.state; a.state = 'off'; } else if (a) { a.on = true; a.state = a.was ?? 'connected'; }
        conn(120);
      } else if (m.type === 'connection_refresh') { conn(0, { busy: true }); conn(900); }
      else if (m.type === 'bridge_get') bridgeOut(80);
      else if (m.type === 'bridge_save' && target(m.to)) { const t = target(m.to); if (m.url) t.url = m.url; if (m.key) t.hasKey = true; t.on = false; bridgeOut(300); }
      else if (m.type === 'bridge_forget' && target(m.to)) { Object.assign(target(m.to), { hasKey: false, on: false }); bridgeOut(100); }
      else if (m.type === 'bridge_toggle' && m.via === 'click' && target(m.to)) { const t = target(m.to); t.on = !!m.on && t.hasKey && !!t.url; bridgeOut(100); }
      else if (m.type === 'bridge_clear') { B.history = []; bridgeOut(100); }
      else if (m.type === 'assistant_get') asst(80);
      else if (m.type === 'assistant_save') { Object.assign(A, { voice: m.voice, lang: m.lang, personality: String(m.personality).slice(0, 2000), greeting: m.greeting }); asst(300); }
      else if (m.type === 'assistant_preview') { asst(0, { previewing: true }); asst(1800); }
      else if (m.type === 'mic_pause_toggle' && s.voice.on) {
        s.voice = { ...s.voice, paused: !s.voice.paused };
        if (s.status.state !== 'controlling') s.status = s.voice.paused ? { state: 'paused', reason: m.via, since: Date.now() } : { state: 'listening', since: Date.now() };
        push(80);
      } else if (m.type === 'fix') {
        if (m.what === 'voice') { s.voice = { on: true, paused: false }; s.status = { state: 'listening', since: Date.now() }; push(80); }
        else if (m.what === 'permission') { s.permsMissing = s.permsMissing.filter((x) => x !== m.id); push(400); }
        else if (m.what === 'account') { s.providers = s.providers.map((x, i) => (i ? x : { ...x, on: true })); push(400); }
      } else if (m.type === 'stop_all') {
        s.voice = { ...s.voice, paused: true };
        s.status = { state: 'paused', reason: 'stop', since: Date.now() }; push(120);
        queue = []; S.now = null; say({ kind: 'reviews', items: [] }, 120); say({ kind: 'now', text: null }, 120); push(120);
      } else if (m.type === 'answer') {
        const r = queue.find((v) => v.id === m.id);
        queue = queue.filter((v) => v.id !== m.id);
        say({ kind: 'reviews', items: queue }, 80);
        if (r) say({ kind: 'log_add', item: { at: Date.now(), what: r.action, app: r.app, result: m.text === 'yes' ? 'ok' : 'cancelled', approved: m.text === 'yes' } }, 120);
      } else if (m.type === 'chat_send' && !s.providers.some((x) => x.on)) { push(60); say({ kind: 'chat_refused', text: m.text }, 60);
      } else if (m.type === 'chat_send') {
        const id = `p${++n}`;
        say({ kind: 'chat_add', id: S.current, item: { id: `${id}u`, role: 'user', via: 'text', text: m.text, at: Date.now() } }, 60);
        const words = S.reply.split(' ');
        words.forEach((_, i) => say({ kind: 'chat_update', id: S.current, itemId: `${id}a`, text: words.slice(0, i + 1).join(' ') }, 500 + i * 90));
      } else if (m.type === 'talk') {
        say({ kind: 'now', text: S.listening }, 60); say({ kind: 'now', text: S.now }, 2500);
      } else if (m.type === 'history_list') histOut(m.query);
      else if (m.type === 'history_open') {
        const h = S.history.find((x) => x.id === m.id);
        S.current = m.id;
        say({ kind: 'history_open', id: m.id, items: m.id === 'c1' ? S.chat : [
          { id: `${m.id}-1`, role: 'user', via: 'voice', text: h?.title ?? '', at: h?.startedAt },
          { id: `${m.id}-2`, role: 'assistant', via: null, text: S.reopened, at: (h?.startedAt ?? 0) + 4000 }] }, 120);
      } else if (m.type === 'history_remove') S.history = S.history.filter((h) => h.id !== m.id);
      else if (m.type === 'history_retention') {
        // As the sidecar: a period that would delete conversations asks first, and only that question's key deletes them.
        const old = (h) => !!m.days && h.updatedAt < Date.now() - m.days * 864e5, count = S.history.filter(old).length;
        if (m.cancel) { if (m.cancel === keepQ?.key) keepQ = null; }
        else if (m.confirm ? m.confirm === keepQ?.key && m.days === keepQ.days : !count || m.days === keep) { S.history = S.history.filter((h) => !(m.confirm && old(h))); keep = m.days; keepQ = null; }
        else if (!m.confirm) keepQ = { days: m.days, count, key: `k${++n}` };
        histOut();
      }
      else if (m.type === 'flows_get') flowsOut(60);
      else if (m.type === 'flow_plan') {
        // A made-up plan: the sidecar asks Claude for the real one.
        flowsOut(0, { busy: 'plan' });
        const id = `f${++fn + 10}`, steps = S.planSteps.map((x, i) => ({ id: `${id}s${i + 1}`, ...x }));
        F.unshift({ id, title: String(m.text).slice(0, 60), text: m.text, steps, schedule: m.schedule ? { repeat: null, due: null, label: m.schedule } : null, state: 'draft', approvedAt: null,
          estimate: { steps: steps.length, changes: steps.filter((x) => x.change).length, claudeRequests: steps.length + 1, minutes: 2, apps: ['Gmail'] }, lastRun: null, runs: [] });
        flowsOut(1400);
      } else if (m.type === 'flow_approve' && m.via === 'click') { const f = flow(m.id); if (f?.state === 'draft') Object.assign(f, { state: 'active', approvedAt: Date.now() }); flowsOut(100); }
      else if (m.type === 'flow_pause') { const f = flow(m.id); if (f && f.state === 'active') f.state = 'paused'; flowsOut(100); }
      else if (m.type === 'flow_resume' && m.via === 'click') { const f = flow(m.id); if (f && f.state === 'paused') f.state = 'active'; flowsOut(100); }
      else if (m.type === 'flow_run' && m.via === 'click') {
        const f = flow(m.id);
        if (f && f.state !== 'draft') { flowsOut(60, { busy: f.id }); f.lastRun = { at: Date.now(), result: 'ok', note: '' }; flowsOut(2000); }
      } else if (m.type === 'flow_edit') {
        const f = flow(m.id);
        if (f) {
          if (m.title) f.title = m.title;
          if (m.steps) f.steps = m.steps.map((x, i) => ({ id: x.id ?? `${f.id}e${i}`, ...x, change: f.steps.find((y) => y.id === x.id)?.change ?? true, app: f.steps.find((y) => y.id === x.id)?.app ?? null }));
          if ('schedule' in m) f.schedule = m.schedule ? { repeat: null, due: null, label: m.schedule } : null;
          Object.assign(f, { state: 'draft', approvedAt: null });
          f.estimate = { ...f.estimate, steps: f.steps.length, changes: f.steps.filter((x) => x.change).length, claudeRequests: f.steps.length + 1 };
        }
        flowsOut(100);
      } else if (m.type === 'flow_delete') { F = F.filter((f) => f.id !== m.id); flowsOut(100); }
      else if (m.type === 'files_get') filesOut(60);
      else if (m.type === 'file_chunk') {
        await new Promise((r) => setTimeout(r, 25));
        const u = ups.get(m.upload) ?? { name: m.name, size: m.size, type: m.mime, got: 0, seq: 0 };
        if (m.seq !== u.seq) { ups.delete(m.upload); filesOut(0, { upload: { upload: m.upload, received: u.got, error: 'Piece out of order.' } }); return null; }
        u.got += Math.floor((String(m.data).length * 3) / 4) - (String(m.data).match(/=*$/)[0].length); u.seq++;
        ups.set(m.upload, u);
        if (u.seq % 8 === 0) filesOut(0, { upload: { upload: m.upload, received: u.got } });
      } else if (m.type === 'file_done') {
        const u = ups.get(m.upload); ups.delete(m.upload);
        if (u && u.got === u.size) FL.unshift({ id: `fl_p${++fln}`, name: u.name, size: u.size, type: u.type, kind: kindByName(u.name), addedAt: Date.now(), lastAskedAt: null });
        filesOut(300, { upload: { upload: m.upload, received: u?.got ?? 0, ...(u && u.got === u.size ? { done: true } : { error: 'The file arrived incomplete.' }) } });
      } else if (m.type === 'file_cancel') ups.delete(m.upload);
      else if (m.type === 'file_delete') { FL = FL.filter((f) => f.id !== m.id); filesOut(100); }
      else if (m.type === 'file_ask') {
        // The sidecar asks Claude; here, a made-up answer in Conversation.
        const f = FL.find((x) => x.id === m.ids?.[0]), id = `q${++n}`;
        if (!f) return null;
        fbusy = f.id; f.lastAskedAt = Date.now(); filesOut(0);
        say({ kind: 'chat_add', id: S.current, item: { id: `${id}u`, role: 'user', via: 'text', text: `${S.about} ${f.name}: ${m.question}`, at: Date.now() } }, 60);
        const words = S.fileAnswer.split(' ');
        words.forEach((_, i) => say({ kind: 'chat_update', id: S.current, itemId: `${id}a`, text: words.slice(0, i + 1).join(' ') }, 900 + i * 90));
        setTimeout(() => { fbusy = null; filesOut(0); }, 900 + words.length * 90);
      }
      return null;
    };
    // What was done changed what the tour says (a list emptied, a flow turned on): its state again, as the sidecar does.
    return async (cmd, args) => {
      const out = await got(cmd, args);
      if (s.tour.active && JSON.stringify(conds()) !== JSON.stringify(s.tour.conds)) push(150);
      return out;
    };
  }
  // The preview's made-up conversation, in the window's language: speech and typing, one action that worked, one that
  // didn't (and isn't tried again), one running, two cards waiting (one from a background agent), a log and a history.
  function sample(lang, empty) {
    const t0 = new Date(); t0.setHours(14, 2, 0, 0);
    const at = (min) => t0.getTime() + min * 60e3, ago = (days, h = 10, m = 0) => { const d = new Date(t0); d.setDate(d.getDate() - days); d.setHours(h, m); return d.getTime(); };
    const pt = lang === 'pt-BR';
    const T = pt ? {
      u1: 'Balu, o que tenho na agenda amanhã?', a1: 'Ler a agenda de amanhã', b1: 'Amanhã você tem três compromissos: reunião de equipe às 9h, almoço às 12h30 e a revisão do projeto às 16h.',
      u2: 'Manda um e-mail para a equipe avisando que a revisão vai começar 15 minutos mais tarde.', a2: 'Enviar e-mail para equipe@exemplo.com', b2: 'Enviado. Avisei a equipe que a revisão começa às 16h15.',
      u3: 'Agora cria uma pasta Relatórios na área de trabalho e move para ela os PDFs de dezembro da pasta Downloads.', a3: 'Mover 12 arquivos PDF para a pasta Relatórios',
      r3: 'Não tenho permissão para abrir a pasta Downloads. Libere o acesso em Ajustes do Sistema > Privacidade e Segurança > Arquivos e Pastas.',
      b3: 'Não consegui mover os arquivos: falta permissão para abrir a pasta Downloads. Não vou tentar de novo sozinho; quando você liberar o acesso, é só pedir.',
      u4: 'Tá bom. E salva o link do relatório final: exemplo.com/relatorios/2026/dezembro/resumo-final-versao-definitiva-revisada-pela-equipe.pdf', a4: 'Ler a lista de notas',
      now: 'Lendo a lista de notas', listening: 'Ouvindo você', reply: 'Certo, anotado. Mais alguma coisa?', reopened: 'Claro! Vamos continuar de onde paramos.',
      rv1: { id: 'r1', kind: 'other', agent: 'Organizar downloads', action: 'Rodar um comando no Terminal', app: 'Terminal', body: 'find ~/Downloads -maxdepth 1 -name "*.pdf" -newermt 2026-12-01 -exec mv -n {} ~/Desktop/Relatorios/ \\; && ls -la ~/Desktop/Relatorios/', textKind: 'command' },
      rv2: { id: 'r2', kind: 'send', action: 'Enviar mensagem no canal da equipe', app: 'Slack', target: '#geral', targetKind: 'recipient', body: 'Bom dia, pessoal! A revisão do projeto foi para 16h15.', textKind: 'message' },
      l5: 'Apagar 3 rascunhos antigos', l6: 'Abrir o Finder',
      fl: [['Resumo semanal dos e-mails', 'Toda segunda às 8, lê meus e-mails não lidos e me manda um resumo', 'Toda segunda às 08:00'],
        ['Conferir a planilha de gastos', 'Toda sexta às 17h, confere a planilha de gastos e avisa a equipe no Slack', 'Toda sexta às 17:00']],
      fs: ['Buscar os e-mails não lidos da última semana', 'Escrever um resumo curto, uma linha por e-mail', 'Salvar o resumo como documento no Google Docs', 'Enviar o resumo para você por e-mail'],
      fs2: ['Ler a planilha de gastos de dezembro', 'Comparar com o mês passado e achar o que mudou', 'Postar um aviso no canal da equipe no Slack'],
      fnote: 'O passo 3 pede sua aprovação em Aguardando você.', fres: '**Gastos de dezembro:** R$ 3.120, 8% a mais que em novembro.\n\n- Mercado subiu R$ 180\n- Energia caiu R$ 45\n- Uma assinatura nova de R$ 90',
      fplan: ['Ler o que você pediu e juntar o que precisa', 'Fazer a tarefa', 'Mandar o resultado por e-mail'],
      files: ['Contrato de aluguel 2026.pdf', 'Notas da reunião de segunda.txt', 'Foto do quadro branco.jpg', 'Orçamento da reforma.xlsx'], about: 'Sobre',
      limit: 'Cheguei ao limite de uso desta IA. Volta às 15:40.',
      fanswer: 'Os pontos principais: prazo de 12 meses, reajuste anual pelo IPCA e aviso de 30 dias para sair.',
      h: ['Agenda de amanhã e e-mail para a equipe', 'Resumo das notas da reunião', 'Planilha de gastos de novembro', 'Ideias para o fim de semana', 'Rascunho de post sobre produtividade', 'Lembretes da semana', 'Organizar a pasta Downloads'],
    } : {
      u1: "Balu, what's on my calendar tomorrow?", a1: "Read tomorrow's calendar", b1: 'Tomorrow you have three events: team meeting at 9 am, lunch at 12:30 pm and the project review at 4 pm.',
      u2: "Email the team that the review will start 15 minutes late.", a2: 'Send an email to team@example.com', b2: 'Sent. I told the team the review starts at 4:15 pm.',
      u3: "Now make a Reports folder on the desktop and move December's PDFs from Downloads into it.", a3: 'Move 12 PDF files to the Reports folder',
      r3: "I'm not allowed to open the Downloads folder. Allow it in System Settings > Privacy & Security > Files and Folders.",
      b3: "I couldn't move the files: I'm not allowed to open the Downloads folder. I won't try again on my own; once you allow it, just ask.",
      u4: "OK. And save the final report's link: example.com/reports/2026/december/final-summary-definitive-version-reviewed-by-the-team.pdf", a4: 'Read the notes list',
      now: 'Reading the notes list', listening: 'Listening to you', reply: 'Got it, noted. Anything else?', reopened: "Sure! Let's pick up where we left off.",
      rv1: { id: 'r1', kind: 'other', agent: 'Tidy up downloads', action: 'Run a command in Terminal', app: 'Terminal', body: 'find ~/Downloads -maxdepth 1 -name "*.pdf" -newermt 2026-12-01 -exec mv -n {} ~/Desktop/Reports/ \\; && ls -la ~/Desktop/Reports/', textKind: 'command' },
      rv2: { id: 'r2', kind: 'send', action: "Send a message to the team's channel", app: 'Slack', target: '#general', targetKind: 'recipient', body: 'Morning, everyone! The project review moved to 4:15 pm.', textKind: 'message' },
      l5: 'Delete 3 old drafts', l6: 'Open Finder',
      fl: [['Weekly email summary', 'Every Monday at 8, read my unread emails and send me a summary', 'Every Monday at 8:00 am'],
        ['Check the expenses sheet', "Every Friday at 5 pm, check the expenses sheet and tell the team on Slack", 'Every Friday at 5:00 pm']],
      fs: ["Find last week's unread emails", 'Write a short summary, one line per email', 'Save the summary as a Google Docs document', 'Send the summary to you by email'],
      fs2: ["Read December's expenses sheet", 'Compare it with last month and find what changed', "Post a note in the team's Slack channel"],
      fnote: 'Step 3 asks for your approval in Waiting for you.', fres: '**December expenses:** $620, 8% more than in November.\n\n- Groceries went up $36\n- Power went down $9\n- One new $18 subscription',
      fplan: ['Read what you asked for and gather what it needs', 'Do the task', 'Send you the result by email'],
      files: ['Lease agreement 2026.pdf', "Monday's meeting notes.txt", 'Whiteboard photo.jpg', 'Renovation budget.xlsx'], about: 'About',
      limit: "I hit this AI's usage limit. It is back at 3:40 PM.",
      fanswer: 'The main points: a 12-month term, a yearly rent adjustment and 30 days notice to leave.',
      h: ["Tomorrow's calendar and an email to the team", 'Summary of the meeting notes', "November's expenses sheet", 'Ideas for the weekend', 'Draft post about productivity', "This week's reminders", 'Tidy up the Downloads folder'],
    };
    const act = (id, min, what, app, result, approved, reason) => ({ id, role: 'action', via: null, text: what, at: at(min), action: { what, app, result, approved, ...(reason ? { reason } : {}) } });
    const chat = empty ? [] : [
      { id: 'm1', role: 'user', via: 'voice', text: T.u1, at: at(0) },
      act('m2', 0.2, T.a1, pt ? 'Google Agenda' : 'Google Calendar', 'ok', null),
      { id: 'm3', role: 'assistant', via: null, text: T.b1, at: at(0.4) },
      { id: 'm4', role: 'user', via: 'text', text: T.u2, at: at(2) },
      act('m5', 2.5, T.a2, 'Gmail', 'ok', true),
      { id: 'm6', role: 'assistant', via: null, text: T.b2, at: at(2.6) },
      { id: 'm7', role: 'user', via: 'voice', text: T.u3, at: at(4) },
      act('m8', 4.6, T.a3, null, 'error', true, T.r3),
      { id: 'm9', role: 'assistant', via: null, text: T.b3, at: at(4.7) },
      { id: 'm10', role: 'user', via: 'text', text: T.u4, at: at(6) },
      act('m11', 6.1, T.a4, pt ? 'Notas' : 'Notes', 'running', null),
    ];
    const log = empty ? [] : [
      { at: at(0.2), what: T.a1, app: pt ? 'Google Agenda' : 'Google Calendar', result: 'ok', approved: null },
      { at: at(2.5), what: T.a2, app: 'Gmail', result: 'ok', approved: true },
      { at: at(4.6), what: T.a3, app: null, result: 'error', approved: true },
      { at: at(5.2), what: T.l5, app: 'Gmail', result: 'cancelled', approved: false },
      { at: at(5.6), what: T.l6, app: null, result: 'ok', approved: null },
    ];
    const when = [[at(6), at(0)], [ago(1, 17, 40)], [ago(3, 9, 15)], [ago(6, 20, 5)], [ago(12, 11, 30)], [ago(20, 8, 50)], [ago(41, 16, 10)]];
    const history = empty ? [] : T.h.map((title, i) => ({ id: `c${i + 1}`, title, startedAt: when[i][1] ?? when[i][0] - 9e5, updatedAt: when[i][0], count: [11, 8, 14, 6, 9, 4, 12][i] }));
    // Home: the History's numbers (7 conversations, 64 messages) and your messages a day for 14 days, by voice and typed
    // (today's are the sample chat's: 2 and 2).
    const voice = [2, 0, 3, 1, 4, 0, 0, 5, 2, 3, 1, 6, 1, 2], typed = [1, 2, 0, 2, 1, 0, 0, 3, 4, 1, 2, 2, 3, 2];
    const days = voice.map((v, i) => { const d = new Date(t0); d.setDate(d.getDate() - 13 + i); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, voice: empty ? 0 : v, text: empty ? 0 : typed[i] }; });
    const home = { type: 'home', name: 'Ana', totals: { conversations: history.length, messages: history.reduce((n, h) => n + h.count, 0), approved: empty ? 0 : 5 }, days, since: null };
    // Connections: the featured apps first, the others for "More apps"; a mix of states (one with an error).
    const featured = [['gmail', 'Gmail', 'connected'], ['googlecalendar', pt ? 'Google Agenda' : 'Google Calendar', 'connected'], ['googledrive', 'Google Drive', 'off'],
      ['googledocs', 'Google Docs', 'not_connected'], ['googlesheets', 'Google Sheets', 'error'], ['youtube', 'YouTube', 'not_connected'], ['github', 'GitHub', 'connected']];
    const others = [['notion', 'Notion', 'connected'], ['slack', 'Slack', 'not_connected'], ['linear', 'Linear', 'off'], ['trello', 'Trello', 'not_connected'],
      ['dropbox', 'Dropbox', 'not_connected'], ['outlook', 'Outlook', 'error'], ['todoist', 'Todoist', 'not_connected'], ['hubspot', 'HubSpot', 'not_connected']];
    const expired = pt ? 'O acesso expirou. Conecte de novo.' : 'Access expired. Connect again.';
    const apps = [...featured.map((a) => [...a, true]), ...others.map((a) => [...a, false])].map(([id, name, st, f]) => ({ id, name, featured: f, on: st !== 'off', state: st, ...(st === 'error' ? { error: expired } : {}) }));
    // Assistant: a few of Gemini Live's voices (the real list comes from the sidecar), and a personality.
    const notes = pt ? ['Brilhante', 'Animada', 'Informativa', 'Firme', 'Leve', 'Jovem', 'Acolhedora', 'Amigável'] : ['Bright', 'Upbeat', 'Informative', 'Firm', 'Breezy', 'Youthful', 'Warm', 'Friendly'];
    const voices = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Aoede', 'Leda', 'Sulafat', 'Achird'].map((id, i) => ({ id, label: id, note: notes[i] }));
    const personality = pt ? 'Fale comigo de um jeito leve e direto, com respostas curtas. Quando eu pedir algo do trabalho, confirme o que entendeu antes de agir. Pode me chamar pelo primeiro nome.'
      : "Talk to me in a light, direct way, with short answers. When I ask for something work-related, confirm what you understood before acting. Call me by my first name.";
    const assistant = { voices, voice: 'Aoede', lang: 'pt-BR', personality, greeting: true, maxPersonality: 2000 };
    // Flows: a draft of 4 steps (2 change something) and an active one on a schedule whose last run waits for a click.
    // Built from T, as the review cards' text: no sample sentence is written straight into a property shown on screen.
    const stepsOf = (id, list, change, apps) => list.map((x, i) => ({ id: `${id}s${i + 1}`, text: x, change: change[i], app: apps[i] }));
    const f1 = stepsOf('f1', T.fs, [false, false, true, true], ['Gmail', null, 'Google Docs', 'Gmail']);
    const f2 = stepsOf('f2', T.fs2, [false, false, true], ['Google Sheets', null, 'Slack']);
    const flow = (id, [name, ask, when], steps, state, more) => ({ id, title: name, text: ask, steps, schedule: { repeat: 'weekly', due: null, label: when }, state, approvedAt: null,
      estimate: { steps: steps.length, changes: steps.filter((x) => x.change).length, claudeRequests: steps.length + 1, minutes: steps.length - 1, apps: [...new Set(steps.map((x) => x.app).filter(Boolean))] }, lastRun: null, runs: [], ...more });
    const ran = { at: ago(3, 17, 0), result: 'waiting', note: T.fnote };
    const flows = empty ? [] : [flow('f1', T.fl[0], f1, 'draft'), flow('f2', T.fl[1], f2, 'active', { approvedAt: ago(10), lastRun: ran, runs: [ran], lastResult: { at: ago(10, 17, 0), text: T.fres } })];
    const planSteps = T.fplan.map((x, i) => ({ text: x, change: i === 2, app: i === 2 ? 'Gmail' : null }));
    // Files: a PDF, a text, a photo and a spreadsheet (a kind Balu may not read), newest first.
    const fileKinds = [['pdf', 'application/pdf', 2516582, ago(0, 9, 40)], ['text', 'text/plain', 18432, ago(1, 16, 5)], ['image', 'image/jpeg', 3250585, ago(4, 11, 20)],
      ['other', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 655360, ago(9, 15, 0)]];
    const files = empty ? [] : T.files.map((name, i) => ({ id: `fl_s${i + 1}`, name, kind: fileKinds[i][0], type: fileKinds[i][1], size: fileKinds[i][2], addedAt: fileKinds[i][3], lastAskedAt: null }));
    return { files, limit: T.limit, about: T.about, fileAnswer: T.fanswer, flows, planSteps, apps, assistant, home, current: empty ? null : 'c1', chat, now: empty ? null : T.now, reviews: empty ? [] : [T.rv1, T.rv2].map(({ body, ...r }) => ({ ...r, text: body })), log, history, listening: T.listening, reply: T.reply, reopened: T.reopened };
  }
})();
