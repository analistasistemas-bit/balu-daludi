// The big window (v2.0 dashboard): the menu (Home, Conversation, History, Connections, Assistant and Collapse), the
// page in the middle and the "Live" column on every page (status, now, waiting for you, session log, Stop everything).
// The sidecar owns every value, as for the panel: it sends the whole state ({ kind: 'state', state }) and the
// dashboard's own messages (chat, chat_add, chat_update, now, reviews, log, log_add, history, history_open, connections,
// assistant, home) through window.__dashboard, and this window sends its actions back through the same bridge (sidecar_send).
// Opened in a plain browser it shows a preview with sample data instead
// (?page=chat&lang=en&paused|controlling|voiceoff&reviews=0..2&empty; ?page=home&empty; ?page=connections&nokey; ?page=assistant).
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

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k.startsWith('aria-') || k === 'role' || k === 'for' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...kids.flat().filter((c) => c != null && c !== false));
    return n;
  };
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
    chart: '<path d="M4 20h16"/><path d="M7 16v-4M12 16V7M17 16v-7"/>',
    reset: '<path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M5 4.5V9h4.5"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    resume: '<path d="M8 5.5v13l10.5-6.5z"/>',
  };

  // The menu's pages, in order: its label and the one line under the title.
  const PAGES = {
    home: { label: $k('Home'), lead: null },
    chat: { label: $k('Conversation'), lead: null },
    history: { label: $k('History'), lead: $k('Your conversations stay on this computer, in the app\'s folder.') },
    connections: { label: $k('Connections'), lead: $k('Connect your apps with your own Composio key. You sign in on each service\'s own page; Balu never sees your passwords.') },
    assistant: { label: $k('Assistant'), lead: $k('How Balu sounds and talks to you. Changes apply from the next reply, no restart.') },
  };
  const q = new URLSearchParams(location.search);
  const startPage = q.get('page') ?? q.get('tab');
  let state = null, page = Object.hasOwn(PAGES, startPage) ? startPage : 'home';

  // What the sidecar sent: the conversation now (its last 200 items), what Balu is doing, the cards waiting for a click,
  // this session's log, and the history list (null until it comes).
  const MAX = 200;
  let chat = { id: null, items: [] }, now = null, reviews = [], log = [], hist = null, retention = 90;
  let draft = '', stick = true, histQuery = '', histTimer = 0, confirmId = null, shownReview = null;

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
    if (id === 'home') { homeConfirm = false; homeNote = ''; }
    for (const b of nav.querySelectorAll('.navi')) { if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    drawPage();
    if (id === 'history') askHistory();
    else if (id === 'home') send({ type: 'home_get' });
    else if (id === 'connections') send({ type: 'connections_get' });
    else if (id === 'assistant') send({ type: 'assistant_get' });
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
    else homePage(sec);
    center.replaceChildren(sec);
    if (page === 'chat') toBottom(true);
  }

  // ---------------------------------------------------------------- Conversation
  // Large messages in order: what you said (a mic for speech, keys for typed text), Balu's replies (the last one grows
  // while it speaks) and a short card for each action. Below, the field, Send and the mic, as in the compact panel.
  const RESULTS = { ok: $k('Done§action'), error: $k("Didn't work"), running: $k('Running…'), cancelled: $k('Cancelled§action') };
  const RESULT_ICONS = { ok: ICONS.check, error: ICONS.alert, running: ICONS.run, cancelled: ICONS.cross };
  const appOf = (a) => (a?.app ? String(a.app) : 'Mac');
  function approvedBadge(approved) {
    if (approved === true) return el('span', { className: 'badge is-approved' }, icon(ICONS.shield), el('span', { textContent: $t('Approved by you') }));
    if (approved === false) return el('span', { className: 'badge is-refused' }, icon(ICONS.cross), el('span', { textContent: $t('Not approved') }));
    return null;
  }
  function itemNode(it) {
    const time = el('time', { className: 'msg-time', textContent: clock(it.at), dateTime: iso(it.at) });
    if (it.role === 'action') {
      const a = it.action ?? {}, res = Object.hasOwn(RESULTS, a.result) ? a.result : 'running';
      return el('li', { className: `msg act is-${res}`, 'data-id': it.id },
        el('div', { className: 'act-card' },
          el('span', { className: 'act-icon', 'aria-hidden': 'true' }, icon(ICONS.action)),
          el('div', { className: 'act-body' },
            el('p', { className: 'act-what', textContent: a.what || it.text || '' }),
            el('p', { className: 'act-meta' }, el('span', { className: 'act-app', textContent: appOf(a) }), el('span', { className: 'dot', 'aria-hidden': 'true', textContent: '·' }), time),
            res === 'error' && a.reason ? el('p', { className: 'act-reason', textContent: String(a.reason) }) : null),
          el('div', { className: 'act-badges' },
            el('span', { className: `badge is-${res}` }, icon(RESULT_ICONS[res]), el('span', { textContent: $t(RESULTS[res]) })),
            approvedBadge(a.approved))));
    }
    const user = it.role === 'user';
    const via = user && it.via === 'voice' ? el('span', { className: 'via', title: $t('Said by voice') }, icon(ICONS.mic), el('span', { className: 'sr-only', textContent: $t('Said by voice') }))
      : user && it.via === 'text' ? el('span', { className: 'via', title: $t('Typed') }, icon(ICONS.keys), el('span', { className: 'sr-only', textContent: $t('Typed') }))
        : null;
    return el('li', { className: `msg ${user ? 'from-user' : 'from-balu'}`, 'data-id': it.id },
      el('div', { className: 'msg-meta' }, el('span', { className: 'who', textContent: user ? $t('You§chat') : state?.name || 'Balu' }), via, time),
      el('div', { className: 'bubble', textContent: it.text ?? '' }));
  }
  function chatPage(sec) {
    const list = el('ol', { className: 'chat-list', id: 'chat-list', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions text', 'aria-label': $t('Messages') }, chat.items.map(itemNode));
    const scroller = el('div', { className: 'chat-scroll', id: 'chat-scroll', tabIndex: 0, 'aria-label': $t('Conversation'), on: { scroll: onChatScroll } },
      list, el('p', { className: 'chat-empty', id: 'chat-empty', hidden: chat.items.length > 0, textContent: $t('Say something or type below. The conversation shows up here.') }));
    const jump = el('button', { className: 'chat-jump', id: 'chat-jump', type: 'button', hidden: true, on: { click: () => { toBottom(true); $('chat-input')?.focus(); } } },
      icon(ICONS.down), el('span', { textContent: $t('New messages') }));
    const input = el('textarea', { className: 'chat-input', id: 'chat-input', rows: 1, value: draft, placeholder: $t('Type a message'), 'aria-label': $t('Message to {0}', state?.name || 'Balu'), 'aria-describedby': 'chat-keys',
      on: { input: () => { draft = input.value; grow(input); }, keydown: onChatKey } });
    const form = el('form', { className: 'composer', id: 'composer', on: { submit: (e) => { e.preventDefault(); sendChat(); } } },
      el('button', { className: 'mic', id: 'chat-talk', type: 'button', title: $t('Talk'), 'aria-label': $t('Talk'), on: { click: () => send({ type: 'talk' }) } }, icon(ICONS.mic)),
      input,
      el('button', { className: 'send', id: 'chat-send', type: 'submit', 'aria-label': $t('Send') }, el('span', { textContent: $t('Send') }), icon(ICONS.send)));
    sec.append(el('div', { className: 'chat-wrap' }, scroller, jump), form, el('p', { className: 'chat-keys', id: 'chat-keys', textContent: $t('Enter sends. Shift+Enter starts a new line.') }));
    requestAnimationFrame(() => grow(input));
  }
  const grow = (t) => { t.style.height = 'auto'; t.style.height = `${Math.min(160, t.scrollHeight)}px`; };
  // Enter sends; Shift+Enter is a new line; while an accent or a CJK word is being composed, Enter is the input method's.
  function onChatKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); sendChat(); }
  }
  function sendChat() {
    const input = $('chat-input'), text = (input?.value ?? draft).trim();
    if (!text) return;
    send({ type: 'chat_send', text });
    draft = ''; if (input) { input.value = ''; grow(input); input.focus(); }
    toBottom(true);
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
    while (chat.items.length > MAX) { const gone = chat.items.shift(); list?.querySelector(`[data-id="${CSS.escape(String(gone.id))}"]`)?.remove(); }
    if ($('chat-empty')) $('chat-empty').hidden = chat.items.length > 0;
    toBottom(false);
  }
  // The reply Balu is speaking: its text so far replaces what's shown (the item may not exist yet).
  function updateItem(itemId, text) {
    let it = chat.items.find((x) => x.id === itemId);
    if (!it) { putItem({ id: itemId, role: 'assistant', via: null, text, at: Date.now() }); return; }
    it.text = text;
    const b = $('chat-list')?.querySelector(`[data-id="${CSS.escape(String(itemId))}"] .bubble`);
    if (b) b.textContent = text ?? '';
    toBottom(false);
  }

  // ---------------------------------------------------------------- History
  // The conversations, newest first: search (as you type), open (it goes on in Conversation), delete (after a confirm
  // step here on the page) and how long they're kept (30 days, 90 days or always; 90 unless you pick another).
  const KEEP = [[30, $k('30 days')], [90, $k('90 days')], [0, $k('Always§keep')]];
  function historyPage(sec) {
    const search = el('input', { className: 'hist-search', id: 'hist-search', type: 'search', value: histQuery, placeholder: $t('Search by a word'), 'aria-label': $t('Search conversations'), autocomplete: 'off', spellcheck: false,
      on: { input: () => { histQuery = search.value; clearTimeout(histTimer); histTimer = setTimeout(askHistory, 250); }, keydown: (e) => { if (e.key === 'Escape' && search.value) { search.value = ''; histQuery = ''; askHistory(); } } } });
    const keep = el('fieldset', { className: 'keep', id: 'hist-keep' }, el('legend', { textContent: $t('Keep conversations for') }),
      el('div', { className: 'keep-opts' }, KEEP.map(([days, label]) => el('label', { className: 'keep-opt' },
        el('input', { type: 'radio', name: 'keep', value: String(days), checked: days === retention, on: { change: () => { retention = days; send({ type: 'history_retention', days }); } } }),
        el('span', { textContent: $t(label) })))));
    sec.append(
      el('div', { className: 'hist-tools' }, el('div', { className: 'search-box' }, icon(ICONS.search), search), keep),
      el('ul', { className: 'hist-list', id: 'hist-list', 'aria-label': $t('Conversations') }),
      el('p', { className: 'hist-note', id: 'hist-note', role: 'status' }));
    drawHistoryList();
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
            el('button', { className: 'btn ghost hist-cancel', type: 'button', textContent: $t('Cancel'), on: { click: cancel } }),
            el('button', { className: 'btn danger hist-confirm', type: 'button', on: { click: () => removeConversation(h.id) } }, icon(ICONS.trash), el('span', { textContent: $t('Delete§history') }))));
      }
      const current = chat.id != null && h.id === chat.id;
      return el('li', { className: `hist-row${current ? ' is-current' : ''}`, 'data-id': h.id },
        el('button', { className: 'hist-open', type: 'button', 'aria-label': $t('Open "{0}"', title), on: { click: () => send({ type: 'history_open', id: h.id }) } },
          el('span', { className: 'hist-title', textContent: title }),
          el('span', { className: 'hist-sub' },
            el('time', { textContent: when(h.updatedAt ?? h.startedAt), dateTime: iso(h.updatedAt ?? h.startedAt) }),
            Number.isFinite(h.count) ? el('span', { textContent: $n(h.count, '{0} message', '{0} messages') }) : null,
            current ? el('span', { className: 'badge is-current', textContent: $t('Open now') }) : null)),
        el('button', { className: 'hist-del', type: 'button', title: $t('Delete§history'), 'aria-label': $t('Delete "{0}"', title), on: { click: () => { confirmId = h.id; drawHistoryList(); $('hist-list').querySelector('.hist-cancel')?.focus(); } } }, icon(ICONS.trash)));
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
  let home = null, homeConfirm = false, homeNote = '';
  const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const dayOf = (date) => { const [y, m, d] = String(date).split('-').map(Number); return new Date(y, m - 1, d); };
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // The chart's top: a round number above the busiest day (its middle line is a whole number too).
  const niceMax = (n) => { if (n <= 4) return 4; const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= n); };
  function greeting(name) {
    const h = new Date().getHours();
    const key = h >= 5 && h < 12 ? $k('Good morning, {0}') : h >= 12 && h < 18 ? $k('Good afternoon, {0}') : $k('Good evening, {0}');
    return $t(key, name || '').replace(/[,\s]+$/, '');
  }
  function homePage(sec) {
    if (!home) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    const t = home.totals, none = home.days.every((d) => !count(d.voice) && !count(d.text));
    sec.append(
      el('p', { className: 'home-hello', id: 'home-hello', textContent: greeting(home.name) }),
      el('p', { className: 'page-lead', textContent: $t('Counted on this computer, from your History. Nothing is sent anywhere.') }),
      el('ul', { className: 'stats', id: 'home-stats' }, STATS.map(([k, label, hint]) => el('li', { className: `card stat is-${k}`, 'data-stat': k },
        el('span', { className: 'stat-n', textContent: count(t[k]).toLocaleString(loc()) }),
        el('span', { className: 'stat-label', textContent: $t(label) }),
        el('span', { className: 'stat-hint', textContent: $t(hint) })))),
      chartCard(home.days, none),
      resetRow(none && STATS.every(([k]) => !count(t[k]))));
  }
  function chartCard(days, none) {
    const top = niceMax(Math.max(0, ...days.map((d) => count(d.voice) + count(d.text)))), today = dayKey(new Date());
    const pct = (n) => `${Math.round((n / top) * 1000) / 10}%`;
    const cols = days.map((d) => {
      const v = count(d.voice), x = count(d.text), date = dayOf(d.date), label = date.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
      const bar = el('span', { className: 'bar' }, el('span', { className: 'seg is-voice' }), el('span', { className: 'seg is-text' }));
      bar.setAttribute('style', `height: ${pct(v + x)}`);
      bar.children[0].setAttribute('style', `flex-grow: ${v}`); bar.children[1].setAttribute('style', `flex-grow: ${x}`);
      return el('li', { className: `col${d.date === today ? ' is-today' : ''}`, 'data-date': d.date, title: $t('{0}: {1} by voice, {2} typed', label, v, x) },
        el('span', { className: 'col-plot' }, v + x ? el('span', { className: 'col-n', textContent: String(v + x) }) : null, bar),
        el('span', { className: 'col-day', textContent: date.toLocaleDateString(loc(), { weekday: 'short' }).replace(/\.$/, '').slice(0, 3) }),
        el('span', { className: 'col-date', textContent: String(date.getDate()) }));
    });
    const legend = (k, label) => el('li', { className: `key is-${k}` }, el('span', { className: 'swatch', 'aria-hidden': 'true' }), el('span', { textContent: $t(label) }));
    return el('section', { className: 'card chart-card', id: 'home-chart', 'aria-labelledby': 'chart-title' },
      el('div', { className: 'chart-head' },
        el('h2', { className: 'card-title', id: 'chart-title' }, icon(ICONS.chart), el('span', { textContent: $t('Last 14 days') })),
        el('ul', { className: 'legend', 'aria-hidden': 'true' }, legend('voice', 'Voice'), legend('text', 'Text'))),
      el('p', { className: 'card-hint', textContent: $t('Your messages each day, by voice and typed.') }),
      el('div', { className: 'chart', 'aria-hidden': 'true' },
        el('div', { className: 'chart-axis' }, el('span', { textContent: String(top) }), el('span', { textContent: String(top / 2) }), el('span', { textContent: '0' })),
        el('ol', { className: 'chart-cols' }, cols),
        none ? el('p', { className: 'chart-empty', id: 'chart-empty', textContent: $t('Nothing in these 14 days yet. Talk or type to Balu and it shows up here.') }) : null),
      // The same numbers for a screen reader.
      el('table', { className: 'sr-only', id: 'chart-table' },
        el('caption', { textContent: $t('Last 14 days') }),
        el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: $t('Day') }), el('th', { scope: 'col', textContent: $t('Voice') }), el('th', { scope: 'col', textContent: $t('Text') }))),
        el('tbody', {}, days.map((d) => el('tr', {}, el('th', { scope: 'row', textContent: dayOf(d.date).toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' }) }),
          el('td', { textContent: String(count(d.voice)) }), el('td', { textContent: String(count(d.text)) }))))));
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
    const note = homeNote ? $t(homeNote) : since != null ? $t('Counting since {0}.', `${new Date(since).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}, ${clock(since)}`) : '';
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
    home = { name: String(m.name ?? ''), totals: m.totals && typeof m.totals === 'object' ? m.totals : {}, days: (Array.isArray(m.days) ? m.days : []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).slice(-14), since: m.since ?? null };
    redraw('home');
  }

  // A page drawn again from what came in, keeping the focus and, in a text field, the caret where it was.
  function redraw(id) {
    if (page !== id) return;
    const a = document.activeElement, fid = a?.id, sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
    drawPage();
    const b = fid && $(fid);
    if (!b) return;
    b.focus();
    if (sel && sel[0] != null && typeof b.setSelectionRange === 'function') try { b.setSelectionRange(...sel); } catch {}
  }
  // An on/off switch: a button that says whether it's on (Enter and Space flip it).
  const toggle = (props, on) => el('button', { type: 'button', role: 'switch', ...props, className: `switch ${props.className ?? ''}`.trim(), 'aria-checked': on ? 'true' : 'false' },
    el('span', { className: 'knob', 'aria-hidden': 'true' }));

  // ---------------------------------------------------------------- Connections
  // Your own Composio key (the sidecar keeps it only in the Mac's Keychain; this page sees just its last 4 characters)
  // and the apps: the featured ones first, the rest under "More apps". Each app shows its state, turns on and off, and
  // Connect (Reconnect after an error) opens the service's own sign-in in the browser. "Ask before changing" is always
  // on in v2.0. Refresh asks for the apps' state only when you click it (nothing periodic).
  const FEATURED = ['gmail', 'googlecalendar', 'googledrive', 'googledocs', 'googlesheets', 'youtube', 'github'];
  const APP_STATES = { connected: $k('Connected'), not_connected: $k('Not connected'), off: $k('Off§connection'), error: $k('Error§connection') };
  let conns = null, moreOpen = false, keySaving = false, refreshing = false, connNote = '';
  // Only ever bullets and the last 4 characters, whatever comes in.
  const maskOf = (m) => `••••••••${String(m ?? '').replace(/[•*·\s]/g, '').slice(-4)}`;
  function connectionsPage(sec) {
    const hasKey = !!conns?.key?.set;
    sec.append(
      el('p', { className: 'conn-privacy', id: 'conn-privacy' }, icon(ICONS.info), el('span', { textContent: $t("On Gemini's free plan, Google may use what you say.") })),
      el('p', { className: 'form-error', id: 'conn-error', role: 'alert', hidden: !conns?.error, textContent: conns?.error ? String(conns.error) : '' }),
      conns ? keyCard(hasKey) : el('p', { className: 'hist-note', textContent: $t('Loading…') }),
      askCard(),
      conns ? appsCard(hasKey) : null,
      el('p', { className: 'conn-note', id: 'conn-note', role: 'status', textContent: connNote ? $t(connNote) : '' }));
  }
  function keyCard(hasKey) {
    const head = el('h2', { className: 'card-title', id: 'key-title' }, icon(ICONS.key), el('span', { textContent: $t('Your Composio key') }));
    if (hasKey) {
      return el('section', { className: 'card conn-key is-set', id: 'conn-key', 'aria-labelledby': 'key-title' }, head,
        el('div', { className: 'key-row' },
          el('code', { className: 'key-mask', id: 'key-mask', textContent: maskOf(conns.key.masked), 'aria-label': $t('Saved key, ending in {0}', maskOf(conns.key.masked).slice(-4)) }),
          el('span', { className: 'key-where' }, icon(ICONS.lock), el('span', { textContent: $t("Kept only in your Mac's Keychain.") })),
          el('button', { className: 'btn ghost key-remove', id: 'key-remove', type: 'button', on: { click: removeKey } }, icon(ICONS.trash), el('span', { textContent: $t('Remove§key') }))));
    }
    const input = el('input', { className: 'key-input', id: 'key-input', type: 'password', autocomplete: 'off', spellcheck: false, placeholder: $t('Paste your key here'), 'aria-describedby': 'key-steps' });
    return el('section', { className: 'card conn-key', id: 'conn-key', 'aria-labelledby': 'key-title' }, head,
      el('ol', { className: 'key-steps', id: 'key-steps' },
        el('li', { textContent: $t('Create a free Composio account of your own at composio.dev.') }),
        el('li', { textContent: $t('In your project settings, open API Keys and create a key.') }),
        el('li', { textContent: $t("Paste it below and click Save. It stays only in your Mac's Keychain.") })),
      el('form', { className: 'key-form', id: 'key-form', autocomplete: 'off', on: { submit: saveKey } },
        el('label', { className: 'sr-only', for: 'key-input', textContent: $t('Composio key') }), input,
        el('button', { className: 'btn primary', id: 'key-save', type: 'submit', disabled: keySaving },
          el('span', { textContent: keySaving ? $t('Saving…') : $t('Save') }))));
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
    keySaving = true; connNote = '';
    const b = $('key-save');
    if (b) { b.disabled = true; b.replaceChildren(el('span', { textContent: $t('Saving…') })); }
  }
  function removeKey() {
    send({ type: 'composio_key_remove' });
    if (conns) conns.key = { set: false, masked: null };
    connNote = $k('Key removed.');
    redraw('connections');
    $('key-input')?.focus();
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
    const busy = refreshing || !!conns?.busy;
    const list = (items, id) => el('ul', { className: 'app-list', id, 'aria-label': $t('Apps') }, items.map((a) => appRow(a, hasKey)));
    return el('section', { className: 'card conn-apps', id: 'conn-apps', 'aria-labelledby': 'apps-title' },
      el('div', { className: 'apps-head' },
        el('h2', { className: 'card-title', id: 'apps-title', textContent: $t('Apps') }),
        el('button', { className: 'btn ghost apps-refresh', id: 'apps-refresh', type: 'button', disabled: busy || !hasKey, 'aria-busy': busy ? 'true' : null, on: { click: refreshApps } },
          icon(ICONS.refresh), el('span', { textContent: busy ? $t('Refreshing…') : $t('Refresh') }))),
      hasKey ? null : el('p', { className: 'card-hint', id: 'apps-nokey', textContent: $t('Save your key above to connect apps. Balu works normally without them.') }),
      list(featured, 'app-list'),
      more.length ? el('details', { className: 'more-apps', id: 'more-apps', open: moreOpen, on: { toggle: (e) => { moreOpen = e.currentTarget.open; } } },
        el('summary', { id: 'more-sum' }, el('span', { textContent: $t('More apps') }), el('span', { className: 'count', textContent: String(more.length) })),
        list(more, 'app-more')) : null);
  }
  function appRow(a, hasKey) {
    const st = Object.hasOwn(APP_STATES, a.state) ? a.state : 'not_connected', name = String(a.name || a.id);
    const go = st === 'error' ? $t('Reconnect') : st === 'not_connected' ? $t('Connect') : null;
    const goName = st === 'error' ? $t('Reconnect {0}', name) : $t('Connect {0}', name);
    return el('li', { className: `app-row is-${st}`, 'data-app': a.id },
      el('div', { className: 'app-main' },
        el('span', { className: 'app-name', textContent: name }),
        st === 'error' && a.error ? el('span', { className: 'app-error', textContent: String(a.error) }) : null),
      el('span', { className: `chip is-${st}`, textContent: $t(APP_STATES[st]) }),
      el('div', { className: 'app-go' }, go ? el('button', { className: `btn ${st === 'error' ? 'warn' : 'ghost'} app-connect`, type: 'button', disabled: !hasKey, 'aria-label': goName, on: { click: () => connectApp(a) } }, icon(ICONS.open), el('span', { textContent: go })) : null),
      toggle({ className: 'app-switch', disabled: !hasKey, 'aria-label': $t('Use {0}', name), on: { click: () => toggleApp(a) } }, !!a.on));
  }
  function connectApp(a) {
    send({ type: 'connection_connect', app: a.id });
    connNote = $k('The sign-in page opens in your browser. Come back here when you are done.');
    const n = $('conn-note'); if (n) n.textContent = $t(connNote);
  }
  function toggleApp(a) {
    a.on = !a.on;
    send({ type: 'connection_toggle', app: a.id, on: a.on });
    const b = $('center').querySelector(`[data-app="${CSS.escape(String(a.id))}"] .app-switch`);
    if (b) b.setAttribute('aria-checked', a.on ? 'true' : 'false');
  }
  function refreshApps() {
    send({ type: 'connection_refresh' });
    refreshing = true;
    redraw('connections');
  }
  function gotConnections(m) {
    conns = { key: { set: !!m.key?.set, masked: m.key?.set ? maskOf(m.key.masked) : null }, apps: Array.isArray(m.apps) ? m.apps : [], askBeforeChange: true, busy: !!m.busy, error: m.error ?? null };
    if (keySaving) { keySaving = false; if (conns.key.set) connNote = $k('Key saved.'); }
    if (!m.busy) refreshing = false;
    redraw('connections');
  }

  // ---------------------------------------------------------------- Assistant
  // The voice (from the list the sidecar sends, never one written here) with Listen, the language Balu speaks, the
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
  function assistantPage(sec) {
    if (!asst || !form) { sec.append(el('p', { className: 'hist-note', textContent: $t('Loading…') })); return; }
    const voices = (Array.isArray(asst.voices) ? asst.voices : []).filter((v) => v && v.id != null);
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
        el('div', { className: 'field' },
          el('label', { className: 'field-label', for: 'as-voice', textContent: $t('Voice') }),
          el('div', { className: 'voice-row' }, select,
            el('button', { className: 'btn ghost', id: 'as-listen', type: 'button', disabled: !form.voice || !!asst.previewing, 'aria-busy': asst.previewing ? 'true' : null, on: { click: () => send({ type: 'assistant_preview', voice: form.voice }) } },
              icon(ICONS.speaker), el('span', { textContent: asst.previewing ? $t('Playing…') : $t('Listen§voice') }))),
          voices.length ? null : el('p', { className: 'card-hint', textContent: $t('No voices to pick from right now.') })),
        el('fieldset', { className: 'keep field', id: 'as-lang' }, el('legend', { className: 'field-label', textContent: $t('Language Balu speaks') }),
          el('div', { className: 'keep-opts' }, SPEAK.map(([id, label]) => el('label', { className: 'keep-opt' },
            el('input', { type: 'radio', name: 'as-lang', value: id, checked: form.lang === id, on: { change: () => { form.lang = id; syncAssistant(); } } }),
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
        el('button', { className: 'btn ghost', id: 'as-discard', type: 'button', disabled: !dirty || asstSaving, on: { click: discardAssistant } }, el('span', { textContent: $t('Discard') })),
        el('button', { className: 'btn primary', id: 'as-save', type: 'button', disabled: !dirty || asstSaving, on: { click: saveAssistant } }, el('span', { textContent: asstSaving ? $t('Saving…') : $t('Save') }))));
  }
  // The counter, the greeting switch and whether Save and Discard can be used, after each change (no redraw: the caret stays).
  function syncAssistant(quiet) {
    if (!form || page !== 'assistant') return;
    const dirty = changed(), max = capOf(), n = form.personality.length, c = $('as-count');
    if (c) { c.textContent = `${n}/${max}`; c.setAttribute('aria-label', $t('{0} of {1} characters', n, max)); c.classList.toggle('is-full', n >= max); }
    $('as-greet')?.setAttribute('aria-checked', form.greeting ? 'true' : 'false');
    if ($('as-listen') && !asst?.previewing) $('as-listen').disabled = !form.voice;
    if ($('as-save')) $('as-save').disabled = !dirty || asstSaving;
    if ($('as-discard')) $('as-discard').disabled = !dirty || asstSaving;
    if (!quiet && asstNote && dirty) { asstNote = ''; if ($('as-note')) $('as-note').textContent = ''; }
  }
  function saveAssistant() {
    if (!changed() || asstSaving) return;
    const { voice, lang, greeting } = form;
    send({ type: 'assistant_save', voice, lang, personality: form.personality.slice(0, capOf()), greeting });
    asstSaving = true; asstNote = '';
    const b = $('as-save');
    if (b) b.replaceChildren(el('span', { textContent: $t('Saving…') }));
    syncAssistant(true);
  }
  function discardAssistant() {
    if (!asst) return;
    form = fromAsst(asst); asstNote = $k('Changes discarded.');
    redraw('assistant');
    $('as-voice')?.focus();
  }
  // What the sidecar sent: it becomes what Discard goes back to. Your unsaved changes stay unless it's the answer to Save.
  function gotAssistant(m) {
    const before = asst ? fromAsst(asst) : null, keep = !!form && !!before && !same(form, before) && !asstSaving;
    asst = { voices: Array.isArray(m.voices) ? m.voices : [], voice: m.voice, lang: m.lang, personality: m.personality, greeting: m.greeting, maxPersonality: m.maxPersonality, previewing: !!m.previewing, error: m.error ?? null };
    if (asstSaving) { asstSaving = false; asstNote = m.error ? '' : $k('Saved. It applies from the next reply.'); }
    if (!keep) form = fromAsst(asst);
    redraw('assistant');
  }

  // ---------------------------------------------------------------- the "Live" column
  const box = (id, title, empty) => $(id).replaceChildren(el('h3', { id: `h-${id.slice(4)}`, textContent: $t(title) }), el('p', { className: 'empty', textContent: $t(empty) }));
  function drawLive() {
    $('live-title').textContent = $t('Live§dashboard');
    drawNow(); drawWait(true); drawLog();
    $('stop').replaceChildren(el('span', { className: 'sq', 'aria-hidden': 'true' }), el('span', { textContent: $t('Stop everything') }));
    $('stop-why').textContent = $t('Cancels the current action, empties the queue and pauses listening.');
    drawStatus();
  }
  const drawStatus = () => { window.BaluLive?.renderStatus($('live-status'), state?.status, $t); drawMic(); };
  $('stop').addEventListener('click', () => send(STOP_ALL));
  // Pause / Resume listening, beside the chip. It keeps no state of its own: what it says comes from the status the
  // sidecar sends to the panel and here, so both always match. Voice off (or no status yet): hidden. While I'm working
  // the Mac the status doesn't say, so the panel's own state does (voice.paused); pausing is always safe, so it stays on.
  function drawMic() {
    const b = $('mic-pause'), st = state?.status?.state;
    const on = st === 'listening' || st === 'paused' || st === 'controlling';
    const paused = st === 'paused' || (st === 'controlling' && state?.voice?.paused === true);
    b.hidden = !on; b.disabled = !on;
    b.setAttribute('aria-pressed', String(paused));
    b.replaceChildren(icon(paused ? ICONS.resume : ICONS.pause), el('span', { textContent: paused ? $t('Resume listening') : $t('Pause listening') }));
  }
  $('mic-pause').addEventListener('click', () => { if (!$('mic-pause').disabled) send(MIC_PAUSE); });

  function drawNow() {
    if (!now) { box('box-now', $k('Now§live'), $k('Nothing going on right now.')); return; }
    $('box-now').replaceChildren(el('h3', { id: 'h-now', textContent: $t('Now§live') }),
      el('p', { className: 'now' }, el('span', { className: 'pulse', 'aria-hidden': 'true' }), el('span', { textContent: String(now) })));
  }
  // Waiting for you: the first card in full (review-card.js: only a mouse click on Approve says yes; Esc or Don't says
  // no), the others below it, short, with how many there are.
  function drawWait(force) {
    const b = $('box-wait'), first = reviews[0] ?? null;
    if (!first) { shownReview = null; box('box-wait', $k('Waiting for you'), $k('Nothing waiting for your approval.')); return; }
    const had = !!document.activeElement && b.contains(document.activeElement);
    if (!force && shownReview === first.id && b.querySelector('.wait-first')) { drawRest(); return; }
    shownReview = first.id;
    const card = el('div', { className: 'wait-first', tabIndex: 0 });
    window.BaluLive?.renderReview(card, first, $t, (yes, how) => answer(first.id, yes, how));
    b.replaceChildren(el('h3', { id: 'h-wait' }, el('span', { textContent: $t('Waiting for you') }), el('span', { className: 'count', textContent: String(reviews.length), 'aria-label': $n(reviews.length, '{0} waiting', '{0} waiting') })),
      card, el('div', { className: 'wait-rest', id: 'wait-rest' }));
    drawRest();
    if (had) card.focus();
  }
  function drawRest() {
    const rest = reviews.slice(1), r = $('wait-rest');
    if (!r) return;
    r.replaceChildren(...(rest.length ? [
      el('p', { className: 'wait-more', textContent: $n(rest.length, '{0} more after this one', '{0} more after this one') }),
      el('ul', { className: 'wait-list' }, rest.map((v) => el('li', { className: `wait-mini is-${v.kind ?? 'other'}`, title: [v.action, v.agent, v.app].filter(Boolean).join(' · ') },
        el('span', { className: 'mini-what', textContent: v.action || $t(window.BaluLive?.REVIEW_TITLES?.[v.kind] ?? 'Review before I go ahead') }),
        el('span', { className: 'mini-sub', textContent: [v.agent ? $t('Agent: {0}', v.agent) : null, v.app].filter(Boolean).join(' · ') })))),
    ] : []));
  }
  // The answer, as the assistant's: yes only from a click on Approve; Esc and Don't say no.
  function answer(id, yes, how) {
    send({ type: 'answer', id, text: yes && how === 'click' ? 'yes' : null, ...(how === 'click' ? { via: 'click' } : {}) });
    reviews = reviews.filter((v) => v.id !== id);
    drawWait(true);
  }

  // The session log, newest first: when, what, where, how it went and whether you approved it.
  const LOG_RESULTS = { ok: $k('Done§action'), error: $k("Didn't work"), cancelled: $k('Cancelled§action') };
  function drawLog() {
    if (!log.length) { box('box-log', $k('Session log'), $k('No actions in this session yet.')); return; }
    $('box-log').replaceChildren(el('h3', { id: 'h-log', textContent: $t('Session log') }),
      el('ol', { className: 'log-list', reversed: true }, [...log].reverse().map((l) => {
        const res = Object.hasOwn(LOG_RESULTS, l.result) ? l.result : 'ok';
        return el('li', { className: `log-row is-${res}` },
          el('time', { className: 'log-time', textContent: clock(l.at), dateTime: iso(l.at) }),
          el('span', { className: 'log-main' },
            el('span', { className: 'log-what', textContent: l.what ?? '' }),
            el('span', { className: 'log-sub' }, el('span', { textContent: appOf(l) }),
              el('span', { className: `log-res is-${res}`, textContent: $t(LOG_RESULTS[res]) }),
              l.approved === true ? el('span', { className: 'log-appr', textContent: $t('Approved§log') }) : l.approved === false ? el('span', { className: 'log-appr no', textContent: $t('Not approved') }) : null)));
      })));
  }

  // Esc: nothing here closes, stops or collapses (Esc twice is the app-wide stop, handled by the shell).
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); });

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
  }
  // From the sidecar: the whole state, and the dashboard's own messages. A language change redraws every text in place
  // (no reload: nothing is lost, not even what you were typing).
  window.__dashboard = (m) => {
    if (m?.kind === 'state' && m.state) {
      const first = !state; state = m.state;
      const lang = m.state.appLang ? JARVIS_I18N.known(m.state.appLang) : JARVIS_I18N.lang;
      if (lang !== JARVIS_I18N.lang) { JARVIS_I18N.set(lang); drawAll(); }
      else drawStatus();
      if (state.name) $('name').textContent = state.name;
      const l = state.look || 'jarvis'; // the default look's id (Balu)
      if (!me) me = mascot($('mascot'), 120, 88, l); else if (l !== look) me.setLook(l);
      look = l;
      if (first && Object.hasOwn(PAGES, m.state.page ?? '')) show(m.state.page);
    } else if (m?.kind === 'status') { if (state) state.status = m.status; else state = { status: m.status }; drawStatus(); }
    else if (m?.kind === 'chat') {
      chat = { id: m.id ?? null, items: Array.isArray(m.items) ? m.items.slice(-MAX) : [] };
      if (page === 'chat') drawPage(); else if (page === 'history') drawHistoryList();
    } else if (m?.kind === 'chat_add') {
      if (m.id != null && chat.id != null && m.id !== chat.id) return; // another conversation's: a 'chat' brings the new one
      if (chat.id == null) chat.id = m.id ?? null;
      putItem(m.item);
    } else if (m?.kind === 'chat_update') {
      if (m.id != null && chat.id != null && m.id !== chat.id) return;
      updateItem(m.itemId, m.text);
    } else if (m?.kind === 'history_open') {
      chat = { id: m.id ?? null, items: Array.isArray(m.items) ? m.items.slice(-MAX) : [] };
      show('chat');
      $('chat-input')?.focus();
    } else if (m?.kind === 'now') { now = m.text || null; drawNow(); }
    else if (m?.kind === 'reviews') { reviews = Array.isArray(m.items) ? m.items.filter((v) => v && v.id != null) : []; drawWait(false); }
    else if (m?.kind === 'log') { log = Array.isArray(m.items) ? m.items.slice(-MAX) : []; drawLog(); }
    else if (m?.kind === 'log_add' && m.item) { log.push(m.item); if (log.length > MAX) log.shift(); drawLog(); }
    else if (m?.kind === 'connections' || m?.type === 'connections') gotConnections(m);
    else if (m?.kind === 'assistant' || m?.type === 'assistant') gotAssistant(m);
    else if (m?.kind === 'home' || m?.type === 'home') gotHome(m);
    else if (m?.kind === 'history') {
      // An answer to a search you've since changed is skipped (the newer one is on its way).
      if (m.query != null && String(m.query).trim() !== histQuery.trim()) return;
      hist = { items: Array.isArray(m.items) ? m.items : [] };
      if ([0, 30, 90].includes(m.retention)) retention = m.retention;
      if (confirmId != null && !hist.items.some((h) => h.id === confirmId)) confirmId = null;
      if (page === 'history') { for (const r of document.querySelectorAll('#hist-keep input')) r.checked = Number(r.value) === retention; drawHistoryList(); }
    }
  };
  drawAll();
  send({ type: 'dashboard', action: 'open' });
  if (page === 'history') askHistory();
  else if (page === 'connections') send({ type: 'connections_get' });
  else if (page === 'assistant') send({ type: 'assistant_get' });

  // ---------------------------------------------------------------- browser preview
  // Sample data, like the panel's preview: ?paused, ?controlling or ?voiceoff for the other statuses, ?look=hexa,
  // ?reviews=0, 1 or 2 cards waiting (2 unless said), ?empty for a fresh start, ?nokey for Connections before a Composio
  // key is saved. Everything in it is made up (no real key: the preview keeps only a mask, as the sidecar does).
  function preview() {
    const p = new URLSearchParams(location.search);
    const s = {
      version: '2.0.0', name: 'Balu', look: p.get('look') ?? 'jarvis', appLang: p.get('lang') ?? JARVIS_I18N.lang,
      status: { state: p.has('controlling') ? 'controlling' : p.has('paused') ? 'paused' : p.has('voiceoff') ? 'off' : 'listening', ...(p.has('paused') ? { reason: 'silence' } : {}), since: Date.now() },
      voice: { on: !p.has('voiceoff'), paused: p.has('paused') },
    };
    const S = sample((p.get('lang') ?? JARVIS_I18N.lang) === 'en' ? 'en' : 'pt-BR', p.has('empty'));
    const say = (m, ms = 0) => setTimeout(() => window.__dashboard(m), ms);
    const push = (ms = 0) => say({ kind: 'state', state: { ...s } }, ms);
    const fold = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    let queue = S.reviews.slice(0, Math.max(0, Math.min(2, Number(p.get('reviews') ?? 2)))), keep = 90, n = 0;
    const C = { key: p.has('nokey') ? { set: false, masked: null } : { set: true, masked: '••••••••k3Q9' }, apps: p.has('nokey') ? S.apps.filter((a) => a.featured).map((a) => ({ ...a, on: true, state: 'not_connected' })) : S.apps, askBeforeChange: true };
    const A = { ...S.assistant }, H = { ...S.home };
    const conn = (ms, more = {}) => say({ kind: 'connections', ...JSON.parse(JSON.stringify(C)), ...more }, ms);
    const asst = (ms, more = {}) => say({ kind: 'assistant', ...JSON.parse(JSON.stringify(A)), ...more }, ms);
    const app = (id) => C.apps.find((a) => a.id === id);
    window.__sent = [];
    push();
    return async (cmd, args) => {
      if (cmd !== 'sidecar_send') return null;
      const m = args.msg;
      window.__sent.push(m);
      console.log('[preview] would send', JSON.stringify(m.type === 'composio_key_set' ? { ...m, key: '…' } : m));
      if (m.type === 'dashboard' && m.action === 'open') {
        say({ kind: 'chat', id: S.current, items: S.chat }, 10); say({ kind: 'now', text: S.now }, 10);
        say({ kind: 'reviews', items: queue }, 10); say({ kind: 'log', items: S.log }, 10);
        conn(10); asst(10); say({ ...H }, 10);
      } else if (m.type === 'home_get') say({ ...H }, 60);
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
      else if (m.type === 'assistant_get') asst(80);
      else if (m.type === 'assistant_save') { Object.assign(A, { voice: m.voice, lang: m.lang, personality: String(m.personality).slice(0, 2000), greeting: m.greeting }); asst(300); }
      else if (m.type === 'assistant_preview') { asst(0, { previewing: true }); asst(1800); }
      else if (m.type === 'mic_pause_toggle' && s.voice.on) {
        s.voice = { ...s.voice, paused: !s.voice.paused };
        if (s.status.state !== 'controlling') s.status = s.voice.paused ? { state: 'paused', reason: m.via, since: Date.now() } : { state: 'listening', since: Date.now() };
        push(80);
      } else if (m.type === 'stop_all') {
        s.voice = { ...s.voice, paused: true };
        s.status = { state: 'paused', reason: 'stop', since: Date.now() }; push(120);
        queue = []; say({ kind: 'reviews', items: [] }, 120); say({ kind: 'now', text: null }, 120);
      } else if (m.type === 'answer') {
        const r = queue.find((v) => v.id === m.id);
        queue = queue.filter((v) => v.id !== m.id);
        say({ kind: 'reviews', items: queue }, 80);
        if (r) say({ kind: 'log_add', item: { at: Date.now(), what: r.action, app: r.app, result: m.text === 'yes' ? 'ok' : 'cancelled', approved: m.text === 'yes' } }, 120);
      } else if (m.type === 'chat_send') {
        const id = `p${++n}`;
        say({ kind: 'chat_add', id: S.current, item: { id: `${id}u`, role: 'user', via: 'text', text: m.text, at: Date.now() } }, 60);
        const words = S.reply.split(' ');
        words.forEach((_, i) => say({ kind: 'chat_update', id: S.current, itemId: `${id}a`, text: words.slice(0, i + 1).join(' ') }, 500 + i * 90));
      } else if (m.type === 'talk') {
        say({ kind: 'now', text: S.listening }, 60); say({ kind: 'now', text: S.now }, 2500);
      } else if (m.type === 'history_list') {
        const want = fold(m.query ?? '');
        say({ kind: 'history', items: S.history.filter((h) => !want || fold(h.title).includes(want)), retention: keep, ...(m.query ? { query: m.query } : {}) }, 120);
      } else if (m.type === 'history_open') {
        const h = S.history.find((x) => x.id === m.id);
        S.current = m.id;
        say({ kind: 'history_open', id: m.id, items: m.id === 'c1' ? S.chat : [
          { id: `${m.id}-1`, role: 'user', via: 'voice', text: h?.title ?? '', at: h?.startedAt },
          { id: `${m.id}-2`, role: 'assistant', via: null, text: S.reopened, at: (h?.startedAt ?? 0) + 4000 }] }, 120);
      } else if (m.type === 'history_remove') S.history = S.history.filter((h) => h.id !== m.id);
      else if (m.type === 'history_retention') keep = m.days;
      return null;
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
    return { apps, assistant, home, current: empty ? null : 'c1', chat, now: empty ? null : T.now, reviews: empty ? [] : [T.rv1, T.rv2].map(({ body, ...r }) => ({ ...r, text: body })), log, history, listening: T.listening, reply: T.reply, reopened: T.reopened };
  }
})();
