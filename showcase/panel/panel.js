// The panel that opens from the menu bar or tray icon: a sidebar of pages. Home (what's going on) and Memory,
// then a page per group of settings: Model, Appearance, Speaking, Listening, Shortcuts, General, Second brain, and What's new.
// The sidecar owns every value: it sends the whole state when the panel opens and after each change, and the
// panel sends back the same actions the menu used ({type:'menu', id}). Opened in a plain browser it shows a
// labelled preview with sample data instead.
(() => {
  'use strict';
  const APP = window.JARVIS_APP || 'Balu - Daludi'; // the app's name in its menus (main.rs app_name_js)
  const $ = (id) => document.getElementById(id);
  const DALUDI_URL = 'https://www.daludi.com.br'; // the header's Daludi logo opens it
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? preview();
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const hide = () => invoke('panel_hide').catch(() => {});
  // An action from the menu's list. away: it happens on the desktop, so the panel steps aside first.
  const act = (id, away = false) => { if (away) hide(); send({ type: 'menu', id }); };

  let state = null, tab = 'home', deferred = false;
  // What's open in the panel itself: a key field (provider id, 'fish' or 'gemini'), the row action waiting for its
  // Confirm, each long list's page (pg) and how many rows fit on one (per, measured), Memory's tab and its search.
  const ui = { key: null, conn: null, kind: {}, arm: null, add: { label: '', url: '', key: '', images: false }, addSent: null, pg: {}, per: {}, base: {}, rec: null, mtab: 'facts', remember: '', saving: null, lit: null, tabs: {}, q: '', bindShown: new Set(), sync: { asked: false, done: '' }, skip: false };
  let armTimer = 0;
  const disarm = () => { clearTimeout(armTimer); if (ui.arm) { ui.arm = null; return true; } return false; };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k.startsWith('aria-') || k === 'role' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...kids.flat().filter((c) => c != null && c !== false));
    return n;
  };
  const btn = (label, onclick, { kind = 'ghost', k, disabled, wide, aria, title } = {}) =>
    el('button', { className: `px btn ${kind}${wide ? ' wide' : ''}`, type: 'button', textContent: label, disabled, title, 'data-k': k, 'aria-label': aria, on: { click: onclick } });
  const link = (label, onclick, { k, danger, aria, disabled } = {}) =>
    el('button', { className: `link${danger ? ' danger' : ''}`, type: 'button', textContent: label, 'data-k': k, 'aria-label': aria, disabled, on: { click: onclick } });
  // A row's action, played out: the row steps out, then the action goes. Re-rendering brings the list in line.
  // A block opening in place grows into its room and fades in; closing, the reverse. Marked with data-anim (its id).
  const shown = (n) => !n.hidden && n.getClientRects().length > 0;
  function grow(n, open) {
    if (REDUCED.matches || !shown(n)) return Promise.resolve();
    const h = n.offsetHeight, gap = parseFloat(getComputedStyle(n.parentElement).rowGap) || 0;
    n.classList.remove('appear', 'vanish'); void n.offsetWidth; n.classList.add(open ? 'appear' : 'vanish');
    const shut = { height: '0px', marginTop: `${-gap}px` }, full = { height: `${h}px`, marginTop: '0px' };
    n.style.overflow = 'hidden';
    return n.animate(open ? [shut, full] : [full, shut], { duration: open ? 200 : 160, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: open ? 'none' : 'forwards' })
      .finished.catch(() => {}).then(() => { n.style.overflow = ''; if (open) n.classList.remove('appear'); });
  }
  // Closes the open block `id` (animated), then runs then().
  const shutBlock = (id, then) => { const n = document.querySelector(`.pane [data-anim="${CSS.escape(id)}"]`); return n && shown(n) ? grow(n, false).then(then) : then(); };
  // The key field under a row: opens (closing another first), or closes if it's the one open.
  function toggleKey(id) {
    const prev = ui.key;
    if (prev === id) return closeKey();
    const open = () => { ui.key = id; render(`key-${id}`); };
    return prev ? shutBlock(`key-${prev}`, open) : open();
  }
  function closeKey() {
    const id = ui.key;
    if (!id) return;
    shutBlock(`key-${id}`, () => { if (ui.key === id) { ui.key = null; render(`addkey:${id}`); } });
  }
  // A row being removed dissolves out, then leaves the list at once (the rows below step up as it goes, so no empty
  // gap waits for the sidecar). Until the new state drops it, every redraw keeps it out, so it never blinks back; if
  // the removal didn't happen after a few seconds, it returns.
  const gone = new Map(); // the row's action key → when to give up on it
  const rowOf = (k) => document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`)?.closest('li');
  const keepGone = () => { for (const [k, until] of gone) { if (Date.now() > until) gone.delete(k); else rowOf(k)?.classList.add('gone'); } };
  const leave = (from, id) => {
    const k = from.dataset.k, row = from.closest('li');
    if (k) gone.set(k, Date.now() + 4000);
    row?.classList.add('leaving');
    setTimeout(() => { row?.classList.add('gone'); act(id); }, REDUCED.matches ? 0 : 190);
    setTimeout(() => { if (k && gone.delete(k) && rowOf(k)) render(); }, 4100);
  };
  // Asks first in the same spot: the first press turns it into Confirm (for 4 s), the second does it.
  const armed = (label, yes, k, id, aria) => {
    const on = ui.arm === k;
    const b = el('button', { className: 'link danger arm', type: 'button', 'data-k': k, 'aria-pressed': String(on), 'aria-label': on ? $t`Confirm: ${aria}` : aria },
      el('span', { className: 'no', textContent: label, 'aria-hidden': 'true' }), el('span', { className: 'yes', textContent: yes, 'aria-hidden': 'true' }));
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); b.setAttribute('aria-pressed', 'false'); return leave(b, id); }
      clearTimeout(armTimer); ui.arm = k; render(k);
      armTimer = setTimeout(() => { if (ui.arm === k) { ui.arm = null; render(); } }, 4000);
    });
    return b;
  };
  // A row's tick (done), X (drop) or bin (forget) asks first, like Quit: pressed, it turns into Confirm in place while the
  // row's other button steps aside; pressed again it goes, left alone for 4 s it goes back.
  const PIX = {
    tick: [[0, 3], [1, 4], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1]],
    x: [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [6, 0], [5, 1], [4, 2], [2, 4], [1, 5], [0, 6]],
    bin: [[2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [1, 2], [5, 2], [1, 3], [3, 3], [5, 3], [1, 4], [3, 4], [5, 4], [1, 5], [3, 5], [5, 5], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6]],
  };
  const pix = (name) => `<svg viewBox="0 0 14 14" width="14" height="14" shape-rendering="crispEdges" fill="currentColor">${PIX[name].map(([x, y]) => `<rect x="${x * 2}" y="${y * 2}" width="2" height="2"/>`).join('')}</svg>`;
  // Asking, it has no tooltip: the word on it says what it does.
  const armIcon = (b, on) => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? $t`Confirm: ${b.dataset.aria}` : b.dataset.aria); if (on) b.removeAttribute('data-tip'); else b.dataset.tip = b.dataset.name; };
  const calmIcons = () => { for (const o of document.querySelectorAll('.pane .ibtn[aria-pressed="true"]')) armIcon(o, false); };
  function iconArmed(icon, tip, k, id, aria) {
    const no = el('span', { className: 'no', 'aria-hidden': 'true' });
    no.innerHTML = pix(icon);
    const b = el('button', { className: `link ibtn${icon === 'tick' ? '' : ' danger'}`, type: 'button', 'data-k': k, 'data-name': tip, 'data-aria': aria },
      no, el('span', { className: 'yes', textContent: $t('Confirm'), 'aria-hidden': 'true' }));
    armIcon(b, ui.arm === k);
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); return leave(b, id); }
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(k);
      const me = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`) ?? b;
      ui.arm = k; armIcon(me, true); hideTip();
      armTimer = setTimeout(() => { if (ui.arm !== k) return; ui.arm = null; const n = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`); if (n) armIcon(n, false); }, 4000);
    });
    return b;
  }
  // No title: the section is alone in its tab, which names it.
  const group = (title, desc, n, ...kids) => el('div', { className: 'group' },
    el('div', { className: 'ghead' }, title ? el('h2', {}, title, n != null ? el('span', { className: 'n', textContent: String(n) }) : null) : null, desc ? el('p', { textContent: desc }) : null),
    ...kids);
  // A page's tabs (Memory, Model, Appearance, Listening): one part of the page at a time. tabs: [id, label]; pick(id) switches.
  const tabRow = (label, panel, tabs, on, pick) => el('div', { className: 'tabs', role: 'tablist', 'aria-label': label }, tabs.map(([id, text]) => el('button', {
    className: 'tab', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(on === id), 'aria-controls': panel, tabIndex: on === id ? 0 : -1, 'data-k': `tab-${id}`,
    on: { click: () => { if (on !== id) { pick(id); disarm(); render(`tab-${id}`); } } },
  }, text)));
  // The tab picked on a page: the one kept from before when it's still offered, else the first.
  const pageTab = (page, tabs, first = tabs[0][0]) => (tabs.some(([id]) => id === ui.tabs[page]) ? ui.tabs[page] : first);
  const tabPanel = (id, on, ...kids) => el('div', { className: 'tabpanel', role: 'tabpanel', id, 'aria-labelledby': `tab-${on}` }, ...kids);
  // before: something of the row's own beside the switch (Adjust). disabled: it can't be switched now (the page says why).
  const toggle = (label, hint, on, onflip, k, { before = null, disabled } = {}) => {
    const sw = el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-labelledby': `lbl-${k}`, 'data-k': k, disabled, on: { click: onflip } });
    return el('div', { className: 'setting' }, el('span', { id: `lbl-${k}` }, label, hint ? el('small', { textContent: hint }) : null),
      before ? el('span', { className: 'row-btns' }, before, sw) : sw);
  };
  // One line that says what's missing and the button that sorts it out (Home's top, or in a list's place).
  const strip = (id, text, label, fix, disabled) => el('div', { className: 'strip', role: 'status', 'data-k': id, id },
    el('p', { textContent: text }), btn(label, fix, { k: `${id}-fix`, disabled }));
  // An empty list: what shows up here, and things to try that are only put in a field, never sent. With no AI, what's missing.
  const tryThis = (says, list) => el('div', { className: 'blank' }, el('p', { className: 'empty', textContent: says }),
    hasAi() ? el('ul', { className: 'tries', 'aria-label': $t('Examples') }, list.map(([id, text, pick]) => el('li', {},
      el('button', { className: 'eg', type: 'button', 'data-k': id, textContent: `“${text}”`, on: { click: pick } }))))
      : tab === 'home' ? null : noAi());
  const example = (id, text) => [`example:${id}`, text, () => act(`example:${id}`, true)];
  // Something to answer with: an account signed in, or a server on this computer.
  const hasAi = () => state.providers.some((p) => p.on);
  const noAi = (id = 'no-ai', text = $t('Connect an AI so I can answer.')) => strip(id, text, $t('Connect'), () => show('accounts'));
  // tips: { value: text } shown in a tooltip on hover or keyboard focus, and read out as the option's description.
  const picks = (label, list, value, pick, k, tips = null) => el('div', { className: 'picks', role: 'radiogroup', 'aria-label': label },
    list.map(([v, text]) => el('button', {
      className: 'px chord', type: 'button', role: 'radio', 'aria-checked': String(v === value), tabIndex: v === value ? 0 : -1, 'data-k': `${k}:${v}`,
      'data-tip': tips?.[v] ?? null, 'aria-describedby': tips?.[v] ? `tip-${k}-${v}` : null,
      on: { click: () => v !== value && pick(v) },
    }, el('span', { className: 'px cap', textContent: text }), tips?.[v] ? el('span', { className: 'sr-only', id: `tip-${k}-${v}`, textContent: tips[v] }) : null)));

  // ---- tooltip: one box, by whatever has a data-tip under the pointer or keyboard focus ----
  // It can be hovered (it sits right against its control), Esc closes it, and it never covers its control.
  let tipFor = null, tipTimer = 0;
  const tipBox = () => $('tip');
  function showTip(target, own = null) {
    clearTimeout(tipTimer);
    const t = tipBox(), text = own ?? target.dataset.tip;
    if (!text) return;
    if (tipFor !== target) { t.textContent = text; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
    tipFor = target; t.hidden = false;
    const r = target.getBoundingClientRect(), gut = 12;
    // Fit the text, up to 300px (or the window): a one-word tip gets a small card.
    t.style.maxWidth = `${Math.min(300, innerWidth - gut * 2)}px`;
    const w = t.offsetWidth, h = t.offsetHeight, below = r.bottom + 6 + h <= innerHeight - 8;
    const x = Math.round(Math.min(Math.max(r.left, gut), innerWidth - gut - w)), y = Math.round(below ? r.bottom + 6 : r.top - 6 - h);
    t.style.left = `${x}px`; t.style.top = `${y}px`;
    // The frame can be what "fixed" is measured from (its open/close effects): correct by where it actually landed.
    const at = t.getBoundingClientRect();
    t.style.left = `${x + (x - Math.round(at.left))}px`; t.style.top = `${y + (y - Math.round(at.top))}px`;
  }
  function hideTip(soon = false) {
    clearTimeout(tipTimer);
    if (soon) { tipTimer = setTimeout(() => hideTip(), 120); return; }
    tipFor = null; const t = tipBox(); if (t) t.hidden = true;
  }
  // A description cut to one line ("…") shows in full: on hover, and when its row's control has keyboard focus.
  const clipped = (n) => (n && n.scrollWidth > n.clientWidth ? n.textContent : null);
  document.addEventListener('pointerover', (e) => {
    const d = e.target.closest?.('.setting > span small, .ghead p');
    if (d) { const full = clipped(d); if (full) d.dataset.tip = full; else delete d.dataset.tip; }
  }, true);
  document.addEventListener('pointerover', (e) => { const x = e.target.closest?.('[data-tip]'); if (x) showTip(x); else if (e.target.closest?.('#tip')) clearTimeout(tipTimer); });
  document.addEventListener('pointerout', (e) => { if (e.target.closest?.('[data-tip], #tip') && !e.relatedTarget?.closest?.('[data-tip], #tip')) hideTip(true); });
  document.addEventListener('focusin', (e) => {
    const x = e.target.closest?.('[data-tip]');
    if (x && x.matches(':focus-visible')) return showTip(x);
    const full = !x && e.target.matches?.(':focus-visible') ? clipped(e.target.closest?.('.setting')?.querySelector(':scope > span small')) : null;
    if (full) showTip(e.target, full); else hideTip();
  });
  document.addEventListener('focusout', () => hideTip(true));

  const ago = (at) => {
    const s = Math.max(0, (Date.now() - at) / 1000);
    if (s < 45) return $t('now');
    if (s < 3600) return $t`${Math.round(s / 60)}m`;
    if (s < 86400) return $t`${Math.round(s / 3600)}h`;
    return new Date(at).toLocaleDateString(JARVIS_I18N.locale, { day: 'numeric', month: 'short' });
  };
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const tokens = (n) => (n >= 1000 ? $t`${(n / 1000).toLocaleString(JARVIS_I18N.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k` : String(n));
  // Why pick each voice model: a line under the choice, and more in its tooltip with the cost.
  const WHY = { 'drama-3': $t('More emotion. Slower, and costs more.'), 's2.1-pro': $t('Natural pace. Less emotion, costs less.') };
  const WHY_LONG = {
    'drama-3': $t('The most expressive: whispers, laughs and real excitement. It talks slower, with pauses between sentences.'),
    's2.1-pro': $t('A natural, quicker pace. Feelings only come through lightly.'),
  };
  const cents = (usd) => usd.toLocaleString(JARVIS_I18N.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // A spoken reply is about 200 characters (1 to 3 short sentences), so 100 replies are about 20,000. The offer's
  // last day is shown in Pacific time, as Fish states it (it ends Dec 1, 00:00 PT).
  const price = (c) => {
    const per100 = (perM) => $t`$${cents(perM * 0.02)}`;
    const promo = c.promo && Date.now() < Date.parse(c.promo.until)
      ? $t` (${per100(c.promo.perM)} until ${new Date(Date.parse(c.promo.until) - 1).toLocaleDateString(JARVIS_I18N.locale, { day: 'numeric', month: 'short', timeZone: 'America/Los_Angeles' })})` : '';
    return $t`$${c.perM} per million characters: about ${per100(c.perM)} per 100 replies${promo}. Billed to your Fish Audio account.`;
  };
  // Gemini's two: a reply is about 12 seconds of speech, so 100 replies are about 20 minutes.
  const GEMINI_WHY = { 'gemini-3.8-flash-lite-tts': $t('Quick. Costs less.'), 'gemini-3.8-flash-tts': $t('Studio quality. Costs more.') };
  const GEMINI_WHY_LONG = {
    'gemini-3.8-flash-lite-tts': $t('The quick, cheaper one: good for everyday replies.'),
    'gemini-3.8-flash-tts': $t("Google's best voice quality, with more feeling in it."),
  };
  const geminiPrice = (c) => $t`About $${cents(c.per10s * 120)} per 100 replies, billed to your Google AI Studio account (it has a free tier).`;
  // Keys joined the same way everywhere: "Control + Option".
  const spaced = (words) => String(words).replace(/(?<=[^\s+])\+(?=[^\s+])/g, ' + ');
  const where = () => (state?.os === 'mac' ? $t('your Keychain') : state?.os === 'win' ? $t('Windows, encrypted for your account') : state?.os === 'linux' ? $t('your keyring') : $t('this computer'));

  // ---------------------------------------------------------------- header
  function head() {
    const s = state.work;
    // The live status beside the name: listening, paused, controlling the Mac or voice off.
    window.BaluLive?.renderStatus($('head-live'), state.status, $t);
    liveFix();
    $('led').className = `led${s.state === 'ready' ? ' on' : s.state === 'busy' ? ' busy' : ''}`;
    const now = $('now');
    now.replaceChildren(el('b', { textContent: s.text }), state.model ? ` · ${state.model.name}` : s.state === 'off' ? $t(' · Sign in on the Model page') : '');
    now.title = now.textContent;
    $('title').textContent = APP;
    sideFoot();
    react();
    // The sidebar marks a page that needs you: no account to answer with.
    mark('model', s.state === 'off' ? $t('not signed in') : null);
  }
  // Beside the status when I'm not listening: the button that brings me back. Off for a reason other than their own
  // switch (a permission, a download, no hearing here), it says where to look instead of pretending to turn on.
  const hearNeeds = () => (state.permsMissing ?? []).find((p) => p === 'mic' || p === 'speech');
  function liveFix() {
    const s = state.status?.state, v = state.voice, b = $('head-fix');
    const [label, fix] = s === 'paused' ? [$t('Resume'), () => act('micpause')]
      : s !== 'off' ? [] : !v || v.on || v.download || hearNeeds() ? [$t('See why'), () => { ui.tabs.listening = 'talking'; show('listening', true); }] : [$t('Turn on'), () => act('voice')];
    b.hidden = !label; b.textContent = label ?? ''; b.onclick = fix ?? null;
  }
  // The foot of the sidebar, on every page: the version and, with in-app updates on (main.rs UPDATES_ENABLED), one
  // button for them, updated in place (not rebuilt) so it keeps focus. Nothing downloads before a click on it. "You are
  // up to date" shows for a few seconds after a check, then it's Check for updates again: the button never goes. A check
  // in the background that failed says nothing (its result has no code). With updates off: manual updates.
  const FRESH = 5000;
  let freshTimer = 0;
  // What the last look for updates came to, for the foot of the sidebar and General's Help.
  const updateSaid = (u) => (u.done || u.installing ? null : u.checking ? 'checking' : u.result?.ok === false && u.result.code ? 'failed'
    : !u.available && u.result?.ok && Date.now() - (u.result.at ?? 0) < FRESH ? 'fresh' : null);
  function sideFoot() {
    const u = state.update ?? {}, b = $('side-update'), v = u.available, version = `v${state.version}`;
    clearTimeout(freshTimer);
    b.hidden = !u.on;
    if (!u.on) { $('side-says').replaceChildren(`${version} · `, el('span', { textContent: $t('manual updates') })); return; }
    const out = v ? $t`Version ${v} is out` : version, said = updateSaid(u);
    const [says, label, aria, kind, off] =
      u.done ? [version, $t('Done§update'), $t`Balu ${u.done} is installed. Restarting`, 'ghost', true]
      : u.installing ? [out, $t('Updating…'), $t`Installing Balu ${v}`, 'ghost', true]
      : said === 'checking' ? [version, $t('Checking…§update'), $t('Checking for updates'), 'ghost', true]
      : said === 'failed' ? [$t('I could not update.'), $t('Try again'), $t('I could not update. Try again'), 'ghost', false]
      : v ? [out, u.page ? $t('Get it') : $t('Update'), u.page ? $t`Open the download page for Balu ${v}` : $t`Install Balu ${v} and restart`, 'primary', false]
      : said === 'fresh' ? [version, $t('You are up to date'), $t`Balu ${state.version} is up to date`, 'ghost', true]
      : [version, $t('Check for updates'), $t('Check for updates'), 'ghost', false];
    $('side-says').textContent = says;
    b.textContent = label; b.disabled = off; b.className = `px btn mini ${kind}`;
    b.setAttribute('aria-label', aria);
    b.title = said === 'failed' ? u.result.error ?? '' : '';
    if (said === 'fresh') freshTimer = setTimeout(() => { if (state) { sideFoot(); if (tab === 'general') render(); } }, FRESH - (Date.now() - u.result.at) + 50);
  }
  $('side-update').addEventListener('click', () => act(state?.update?.available ? 'install_update' : 'update'));
  // Expand: the big window (main.rs/dashboard.rs opens it and hides this panel).
  $('head-expand').addEventListener('click', () => send({ type: 'dashboard', action: 'expand' }));
  // Daludi's logo: its site in the browser, like the other links (open_link).
  $('brand').addEventListener('click', () => send({ type: 'open_link', url: DALUDI_URL }));
  // Quit asks first: the first press turns it into Confirm for 4 s, the second quits.
  const quitB = $('head-quit');
  let quitTimer = 0;
  const unarmQuit = () => { clearTimeout(quitTimer); quitB.setAttribute('aria-pressed', 'false'); quitB.setAttribute('aria-label', $t`Quit ${APP}`); };
  unarmQuit();
  quitB.addEventListener('click', () => {
    if (quitB.getAttribute('aria-pressed') === 'true') { unarmQuit(); act('quit'); return; }
    quitB.setAttribute('aria-pressed', 'true'); quitB.setAttribute('aria-label', $t`Confirm: quit ${APP}`);
    quitTimer = setTimeout(unarmQuit, 4000);
  });
  function mark(page, why) {
    const b = $(`nav-${page}`);
    b.classList.toggle('flag', !!why);
    let sr = b.querySelector('.sr-only');
    if (why && !sr) b.append(sr = el('span', { className: 'sr-only' }));
    if (sr) { if (why) sr.textContent = ` (${why})`; else sr.remove(); }
  }

  // ---------------------------------------------------------------- live Jarvis
  // The same LED renderer as on the desktop and in the setup guide, drawn small: one in the header (Jarvis
  // you have, reacting to what's going on) and one per look on the Appearance page. One loop draws them all,
  // only while the panel is up and each canvas is on screen.
  const LED = [[5, 5, 5], [0, 107, 94], [0, 194, 168], [0, 245, 196], [230, 241, 240]];
  const live = new Set();
  let pointer = null; // the cursor in page px, for their eyes
  addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('mouseleave', () => { pointer = null; });
  const ACT_SECS = { hype: 2.8, upset: 3.4, wave: 3.1, remind: 3.1, motivate: 3.1 };
  const POSES = {
    think: (t) => ({ arms: 1, tl: [-0.08, 0.5 + Math.sin(t * 2) * 0.03], tr: [0.98, 0.34], mouth: Math.sin(t * 0.9) > 0.6 ? 'o' : 'flat', brow: 'raised' }),
    concerned: () => ({ arms: 0.7, tl: [-0.45, 0.95], tr: [0.45, 0.95], mouth: 'frown', brow: 'raised' }),
  };
  // A Jarvis on a canvas of w×h CSS px: the one on screen at half scale (the app's unit, every dot half size), so
  // each size shows its own art (the full face, the small one, the pointer) at its real size next to the others.
  const ZOOM = 0.5, UNIT = 340;
  function liveJarvis(canvas, w, h, { look = 'jarvis', y = 0.56, form = 'default', top = 0, still = false } = {}) {
    if (!window.Jarvis?.ditherKit) return null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    const z = ZOOM, unit = UNIT;
    w /= z; h /= z;
    const env = {
      w, h, dpr, t: 0, unit, transparent: true, spawn: { x: w / 2, y: h * y },
      safe: { left: 0, right: 0, top: top / z, bottom: 0 }, mouse: { x: w / 2, y: h * y, inside: false, active: false }, sleepy: 0, reduced: REDUCED.matches,
    };
    let K = null, clock = 0, actUntil = 0;
    const me = {
      pose: null, look, form,
      kit: Jarvis.ditherKit({
        id: 'panel', label: 'Panel', matrix: true, pixel: 1.3, glow: 0.55, speed: 80, pal: LED,
        // busy: no acts of its own; pose: whatever's going on, except while it's acting something out.
        plugin: (kit) => { K = kit; return { busy: () => true, pose: () => (clock < actUntil ? null : POSES[me.pose]?.(clock) ?? null) }; },
      }).create(env),
      act(name) { if (!K || REDUCED.matches) return; K.startAct(name); actUntil = clock + (ACT_SECS[name] ?? 3); },
      setLook(l) { if (l === me.look) return; me.look = l; me.kit.setLook(l); },
      setForm(f) { if (f === me.form) return; me.form = f; me.kit.setForm(f); },
      appear(v = 'materialize') { me.kit.appear(REDUCED.matches ? 'crt' : v, w / 2, h * y); },
      step(dt) {
        clock += dt; env.t += dt; env.reduced = REDUCED.matches;
        // Eyes on the cursor, wherever it is in the panel; looking ahead when it's away.
        const r = canvas.getBoundingClientRect();
        if (pointer) Object.assign(env.mouse, { x: (pointer[0] - r.left) / z, y: (pointer[1] - r.top) / z, inside: true, active: true });
        else Object.assign(env.mouse, { x: w * 1.6, y: h * y, inside: true, active: true });
        me.kit.update(dt, env);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
        ctx.save(); me.kit.draw(ctx, env); ctx.restore();
      },
    };
    me.kit.setLook(look); me.kit.setForm(form); me.kit.resize(env);
    me.kit.mover.anchor = { x: w / 2, y: h * y, r: 1.5 };
    me.kit.vanish(null, true);
    if (still) { me.kit.appear('crt', w / 2, h * y); for (let i = 0; i < 30; i++) me.step(1 / 30); return me; } // drawn once, kept
    live.add({ me, canvas });
    return me;
  }
  let lastFrame = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(1 / 30, (now - (lastFrame || now)) / 1000); lastFrame = now;
    if (document.hidden || $('frame').classList.contains('shut')) return;
    for (const { me, canvas } of live) if (canvas.isConnected && canvas.offsetParent) me.step(dt);
  }
  requestAnimationFrame(loop);

  // The header's Jarvis: your look, reacting to what's going on. A short line beside it when something changes.
  // The same size and detail as the look tiles (fewer dots than that and the faces turn to noise).
  // It starts at the window's top edge, with room over its head for its speech bubble (a heart, a bolt); top keeps the
  // whole bubble inside.
  const avatar = liveJarvis($('avatar'), 100, 100, { y: 0.57, top: 14 });
  const QUIPS = { jarvis: $t('Balu here! What are we doing today?'), hexa: $t('Everything in order. Where do we start?'), anel: $t("Go ahead, I'm listening."), bit: $t('Bit online. Ready to compute!'), tuba: $t("Let's dive right in!"), mangue: $t("Sideways or straight ahead, we'll get there."), orbita: $t('All set for liftoff!'), holo: $t('Projection on. How can I help?') };
  let quipTimer = 0, seen = { look: null, update: null, opened: 0 };
  function quip(text, secs = 2.6) {
    const q = $('saying'), n = $('by');
    clearTimeout(quipTimer);
    q.textContent = text; q.classList.add('on'); n.classList.add('quiet');
    quipTimer = setTimeout(() => { q.classList.remove('on'); n.classList.remove('quiet'); }, secs * 1000);
  }
  function react() {
    if (!avatar) return;
    avatar.pose = state.busy ? 'think' : state.work.state === 'off' ? 'concerned' : null;
    if (seen.look && state.look !== seen.look) { avatar.setLook(state.look); avatar.act('wave'); quip(QUIPS[state.look] ?? $t('Hi!')); }
    else avatar.setLook(state.look);
    avatar.setForm(state.size);
    if (state.update.available && state.update.available !== seen.update && seen.look) { avatar.act('hype'); quip($t`Balu ${state.update.available} is here!`); }
    seen.look = state.look; seen.update = state.update.available;
  }

  // ---------------------------------------------------------------- Home
  // Teach me, beside Ask: opens the text field with "Teach me to " typed, to finish and send; nothing goes out and no
  // microphone opens. When it can't work now, what's missing and the button that sorts it out.
  function teachMe() {
    const need = state.tour?.conds?.claude === false ? 'claude' : state.lite ? 'lite' : state.teachNeeds;
    const above = homeStrip.perm && homeStrip.perm === state.teachNeeds;
    const [why, label, fix] = {
      claude: [$t('To teach on the screen, I need a Claude account.'), $t('Connect'), () => { show('accounts'); if (!state.loggingIn) act('login:anthropic'); }],
      lite: [$t('Lite mode is on and cannot teach on the screen.'), $t('Open Model'), () => { show('default'); render('lite'); }],
      screen: [$t`The ${$t('Screen recording')} permission is missing.`, $t('Fix'), () => act('teachfix')],
      accessibility: [$t`The ${$t('Accessibility')} permission is missing.`, $t('Fix'), () => act('teachfix')],
    }[need] ?? [$t('I show on the screen where to click, one step at a time.')];
    if (fix && above && need === state.teachNeeds) return [btn($t('Teach me'), null, { k: 'teach', disabled: true }), el('p', { className: 'teach-says need', id: 'teach-says' }, el('span', { textContent: $t('Teach me needs the permission above.') }))];
    return [
      btn($t('Teach me'), () => act('teach', true), { k: 'teach', disabled: !!fix || state.busy }),
      el('p', { className: `teach-says${fix ? ' need' : ''}`, id: 'teach-says' }, el('span', { textContent: why }), fix ? btn(label, fix, { kind: 'ghost mini', k: 'teach-fix' }) : null),
    ];
  }
  // What's missing, at the top of Home, one line at a time: an AI to answer with, then its usage limit, then a permission.
  const PERMS = { mic: $t('Microphone'), speech: $t('Speech recognition'), screen: $t('Screen recording'), accessibility: $t('Accessibility'), files: $t('Files and folders') };
  function homeStrip() {
    const id = 'home-strip', out = state.model && state.providers.find((p) => p.id === state.model.provider && !p.on);
    homeStrip.perm = null;
    if (out) return strip(id, $t`Your ${out.label} account signed out. Sign in again.`, $t('Sign in'), () => { show('accounts'); if (out.method === 'oauth' && !state.loggingIn) act(`login:${out.id}`); }, !!state.loggingIn);
    if (!hasAi()) return noAi(id);
    // With backup models on, the next one takes over by itself and says so.
    if (state.atLimit && !state.fallbacks?.on) return strip(id, state.atLimit, $t('Change AI'), () => show(state.atLimitHeavy ? 'hybrid' : accountsOn() > 1 ? 'default' : 'accounts'));
    const perm = homeStrip.perm = (state.permsMissing ?? []).find((p) => PERMS[p]) ?? null;
    return perm ? strip(id, $t`The ${PERMS[perm]} permission is missing.`, $t('Fix'), () => act(`permfix:${perm}`)) : null;
  }
  const accountsOn = () => state.providers.filter((p) => p.on).length;
  function home() {
    const mac = state.os === 'mac', top = homeStrip();
    return [
      top,
      tourBanner(),
      el('div', { className: 'group' },
        el('h2', { className: 'sr-only', textContent: $t('Actions') }),
        el('div', { className: 'actions' },
          // askKeys: the type-to-ask shortcut (a tap of two modifier keys), so it can be learnt from the button.
          btn($t('Ask'), () => act('ask', true), { kind: 'primary', k: 'ask', disabled: state.busy,
            aria: state.askKeys ? $t`Ask ${state.name}, or tap ${state.askKeys} anywhere` : $t`Ask ${state.name}`, title: state.askKeys ? $t`Or tap ${state.askKeys} anywhere` : null }),
          ...teachMe(),
          btn($t('Show list'), () => act('list', true), { k: 'list' }),
          state.snap ?? mac ? btn($t('Ask about an area§button'), () => act('snap', true), { k: 'snap', title: $t('Select a piece of the screen and ask about it.') }) : null,
          state.busy ? btn($t('Stop'), () => act('stop'), { k: 'stop' }) : btn($t('New chat'), () => act('new'), { k: 'new', disabled: !state.canNew, aria: $t('Start a new conversation') }),
          mac ? null : btn($t`Show ${state.name}`, () => act('show', true), { k: 'show' }))),
      recentList(),
    ].flat();
  }
  // What each sign beside a recent line means: its tooltip, and its name for a screen reader.
  const SIGNS = { ask: $t('You asked'), did: $t('I did it'), bad: $t('It did not work'), no: $t('Declined§sign'), late: $t('No answer§sign') };
  function recentList() {
    const { box, nav } = paged('recent', state.recent, (r) => el('li', { className: `item ${r.kind}` },
      el('span', { className: 'mark', role: 'img', 'aria-label': SIGNS[r.kind] ?? '', 'data-tip': SIGNS[r.kind] ?? null }),
      el('span', { className: 'text', dir: 'auto', textContent: r.kind === 'ask' ? `“${r.text}”` : r.text, title: r.text }),
      el('span', { className: 'meta', textContent: ago(r.at) })), { label: $t('Recent'), empty: tryThis($t('What you ask shows up here.'), [
      example('remind', $t('Remind me in 10 minutes to stretch.')), example('screen', $t('What is on my screen?'))]) });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('h2', { textContent: $t('Recent') })), box),
      foot(state.usage ? el('p', { className: 'usage', textContent: $n(state.usage.requests, 'Today: {0} request', 'Today: {0} requests'),
        'data-tip': $t`${tokens(state.usage.tokens)} tokens. These are pieces of words the AI read and wrote.` }) : null, nav),
    ];
  }

  // ---------------------------------------------------------------- pages of a long list
  // As many rows as fit (measured after drawing, see fit()), the rest a page away with the arrows in the footer.
  const EMPTY = $t('Nothing yet…');
  // pin: the index of a row that must stay in view (an open key field), whatever page that puts it on.
  function paged(key, items, row, { label, empty = EMPTY, id, pin = -1 } = {}) {
    const per = ui.per[key] ?? 8, pages = Math.max(1, Math.ceil(items.length / per));
    if (pin >= 0) ui.pg[key] = Math.floor(pin / per);
    const pg = ui.pg[key] = Math.min(Math.max(0, ui.pg[key] ?? 0), pages - 1);
    const shown = items.slice(pg * per, pg * per + per);
    const box = el('div', { className: 'pagebox', 'data-pager': key, id },
      shown.length ? el('ul', { className: 'list', 'aria-label': label }, shown.map(row)) : typeof empty === 'string' ? el('p', { className: 'empty', textContent: empty }) : empty);
    return { box, nav: pages > 1 ? pager(key, pg, pages, label) : null };
  }
  function pager(key, pg, pages, label) {
    const go = (d) => {
      ui.pg[key] = pg + d; ui.conn = null; ui.tourRow = null; disarm();
      // Keep focus on an arrow that still works at the end of the list.
      const edge = pg + d === 0 || pg + d === pages - 1;
      refresh(`${key}:${edge ? (d < 0 ? 'next' : 'prev') : d < 0 ? 'prev' : 'next'}`);
    };
    return el('div', { className: 'pager', role: 'group', 'aria-label': $t`${label}: page ${pg + 1} of ${pages}` },
      btn('‹', () => go(-1), { kind: 'ghost mini', k: `${key}:prev`, disabled: pg === 0, aria: $t('Previous page') }),
      el('span', { className: 'pnum', textContent: `${pg + 1} / ${pages}`, 'aria-hidden': 'true' }),
      btn('›', () => go(1), { kind: 'ghost mini', k: `${key}:next`, disabled: pg === pages - 1, aria: $t('Next page') }));
  }
  // The page's footer: something about the whole list on the left, the arrows on the right; none when both are empty.
  const foot = (left, nav, id) => (left || nav ? el('div', { className: 'pfoot', id }, el('div', { className: 'pfoot-l' }, left), nav) : null);
  // How many rows fit in each list's box now; true when that changed (so it's drawn again). A plain row sets the
  // size; a taller one (an open key field, a note under the row) takes its extra room off the page.
  function fit() {
    let changed = false;
    for (const box of document.querySelectorAll(`#pane-${tab} .pagebox`)) {
      const rows = [...box.querySelectorAll('.list > li')].filter((r) => r.offsetHeight > 0); // not one being removed (hidden)
      if (!rows.length || !box.clientHeight) continue;
      const read = (r) => r.classList.contains('long') && r.classList.contains('open'); // opened to its whole text: the box scrolls, the pages hold still
      const open = (r) => r.classList.contains('open') && !read(r);
      const shut = rows.filter((r) => !open(r) && !read(r));
      const unit = Math.min(...(shut.length ? shut : rows).map((r) => r.offsetHeight));
      const over = (list) => list.reduce((n, r) => n + Math.max(0, r.offsetHeight - unit), 0);
      // Regression: a taller row on one page (Ollama's note) made that page smaller, which moved every page and showed
      // rows twice. For the same box, the size without open rows only ever shrinks, so the pages hold still.
      const k = box.dataset.pager, h = box.clientHeight, seen = ui.base[k];
      let base = Math.floor((h - over(shut)) / unit);
      if (seen?.h === h && seen.unit === unit) base = Math.min(base, seen.n);
      ui.base[k] = { h, unit, n: base };
      const per = Math.max(3, base - Math.ceil(over(rows.filter(open)) / unit));
      if (per !== ui.per[box.dataset.pager]) { ui.per[box.dataset.pager] = per; changed = true; }
    }
    return changed;
  }

  // ---------------------------------------------------------------- Memory
  // Two tabs, What I remember and Commitments, each a page at a time; Get to know me at the end of the tab row.
  function memory() {
    const on = ui.mtab === 'commits' ? 'commits' : 'facts';
    return [
      el('div', { className: 'mhead' },
        tabRow($t('Memory'), 'mem-panel', [['facts', $t('What I remember')], ['commits', $t('Commitments')]], on, (id) => { ui.mtab = id; }),
        link($t('Get to know me'), () => act('intro', true), { k: 'intro', disabled: state.intro })),
      ...(on === 'commits' ? commitList() : factList()),
    ];
  }
  // ---------------------------------------------------------------- Abilities
  // What I can do beyond talking, a tab each: skills I know, apps I'm connected to, and what I do on my own.
  const ABILITY_TABS = [['skills', $t('Skills')], ['connections', $t('Connections')], ['routines', $t('Routines')]];
  function abilitiesPage() {
    const t = pageTab('abilities', ABILITY_TABS);
    const head = el('div', { className: 'mhead' }, tabRow($t('Abilities'), 'ab-panel', ABILITY_TABS, t, (id) => { ui.tabs.abilities = id; }));
    const { body, foot: end } = t === 'connections' ? connectionsTab() : t === 'routines' ? routinesTab() : skillList();
    return [head, tabPanel('ab-panel', t, ...body), end];
  }
  // How-tos I learned (by asking me to remember how, or on my own after a long task that worked). View opens the file;
  // Remove, like the other Abilities tabs (Forget is for what I remember about them).
  function skillList() {
    const k = state.skills ?? [];
    const { box, nav } = paged('skills', k, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.description }, x.name, el('small', { textContent: x.description })),
      el('span', { className: 'row-btns' },
        link($t('View'), () => act(`skill:view:${x.slug}`, true), { k: `skill:view:${x.slug}`, aria: $t`View the skill ${x.name}` }),
        x.readonly ? null : armed($t('Remove'), $t('Confirm'), `skill:forget:${x.slug}`, `skill:forget:${x.slug}`, $t`Remove the skill ${x.name}`))),
    { label: $t('Skills'), empty: tryThis($t('I learn a set of steps and repeat it when you ask.'), [example('skill', $t('Remember how to do this.'))]) });
    return { body: [el('div', { className: 'group paged' }, box)], foot: foot(k.length ? el('p', { className: 'usage', textContent: $n(k.length, '{0} skill', '{0} skills') }) : null, nav) };
  }
  // The field that saves a memory at once ("Say or type “remember that…”"), and under it what became of it.
  const FACT_MAX = 240;
  function rememberBox() {
    const input = el('input', { type: 'text', id: 'remember', maxLength: FACT_MAX, value: ui.remember, placeholder: $t('E.g. my meeting is every Tuesday'), 'aria-label': $t('Save a memory'), autocomplete: 'off', spellcheck: false });
    const sendIt = () => {
      input.focus();
      if (!ui.remember.trim() || ui.saving) return;
      ui.saving = { text: ui.remember, was: state.remember?.at };
      setTimeout(() => { ui.saving = null; ready(); }, 5000);
      ready(); act(`remember:${ui.remember.trim()}`);
    };
    const save = btn($t('Save§memory'), sendIt, { kind: 'primary', k: 'remember-save' }), hold = el('span', {}, save);
    const ready = () => { const b = document.querySelector('[data-k="remember-save"]') ?? save, empty = !ui.remember.trim(); b.disabled = empty || !!ui.saving; if (empty) b.parentElement.dataset.tip = $t('Write something first.'); else delete b.parentElement.dataset.tip; };
    input.addEventListener('input', () => { ui.remember = input.value; ready(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendIt(); if (!ui.remember.trim()) showTip(document.querySelector('[data-k="remember-save"]').parentElement); } });
    save.disabled = !ui.remember.trim() || !!ui.saving; if (!ui.remember.trim()) hold.dataset.tip = $t('Write something first.');
    return el('div', { className: 'remember', id: 'remember-box' },
      el('label', { htmlFor: 'remember', textContent: $t('Say or type “remember that…” and I keep it right away. Or write it here:') }),
      el('div', { className: 'keyform' }, el('span', { className: 'px field' }, input), hold), rememberSays());
  }
  function rememberSays() {
    const n = state.remember, good = ['saved', 'known', 'undone'].includes(n?.what);
    return el('p', { id: 'remember-says', role: 'status', className: `remember-says${n && !good ? ' bad' : ''}`, hidden: !n },
      n ? el('span', { dir: 'auto', textContent: n.line }) : null,
      n?.undo ? link($t('Undo'), () => act(`unsave:${n.id}`), { k: 'remember-undo', aria: $t`Undo: ${n.line}` }) : null);
  }
  // A new answer came: a saved one clears the field, and its row, at the top, stays lit for 2 seconds.
  function remembered(before) {
    const n = state.remember;
    if (!n || n.at === before) return;
    const sent = ui.saving?.text; ui.saving = null;
    if (['saved', 'known'].includes(n.what) && ui.remember === sent) { ui.remember = ''; const i = $('remember'); if (i) i.value = ''; }
    if (n.what !== 'saved') return;
    ui.pg.facts = 0; ui.q = ''; ui.lit = n.id;
    setTimeout(() => { if (ui.lit === n.id) ui.lit = null; document.querySelector('#facts-box .lit')?.classList.remove('lit'); }, 2000);
  }
  function factList() {
    const f = state.facts, q = ui.q.trim().toLowerCase();
    const hits = q ? f.filter((x) => x.text.toLowerCase().includes(q)) : f;
    const { box, nav } = paged('facts', hits, (x) => el('li', { className: `item mem${x.id === ui.lit ? ' lit' : ''}` },
      el('span', { className: 'text', dir: 'auto', textContent: x.text, title: x.text }),
      el('span', { className: 'row-btns icons' }, iconArmed('bin', $t('Forget'), `forget:${x.id}`, `forget:${x.id}`, $t`Forget: ${x.text}`))), { label: $t('What I remember'), empty: q ? $t`No match for "${ui.q.trim()}".` : tryThis($t('Tell me something and I keep it to help you better.'),
      [$t('I prefer meetings in the morning'), $t('My flight is on Friday')].map((x, i) => [`fact-try:${i}`, x, () => { ui.remember = x; const f = $('remember'); f.value = x; f.focus(); f.dispatchEvent(new Event('input')); }])), id: 'facts-box' });
    // Search once there's more than a page: it looks through all of them, and the pages follow the matches.
    const search = f.length > (ui.per.facts ?? 8) || q ? el('div', { className: 'find' }, el('span', { className: 'px field' },
      el('input', { type: 'search', id: 'find-facts', value: ui.q, placeholder: $t`Search ${f.length} memories`, 'aria-label': $t('Search what I remember'), autocomplete: 'off', spellcheck: false,
        on: { input: (e) => { ui.q = e.target.value; ui.pg.facts = 0; refreshFacts(); }, keydown: (e) => { if (e.key === 'Escape' && ui.q) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.q = ''; refreshFacts(); } } } }))) : null;
    return [
      el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-facts' }, rememberBox(), search, box),
      foot(f.length ? armed($t('Forget everything'), $n(f.length, 'Forget all {0}§one', 'Forget all {0}'), 'forget-all', 'forgetall:yes', $n(f.length, 'Forget the one thing I remember', 'Forget all {0} things I remember')) : null, nav, 'facts-foot'),
    ];
  }
  // Searching or saving redraws just the list, its footer and the answer, so the field keeps its focus and caret.
  function refreshFacts() {
    const [panel, ft] = factList(), box = $('facts-box');
    if (!box) return render();
    box.replaceWith(panel.querySelector('#facts-box'));
    const old = $('facts-foot');
    if (old && ft) old.replaceWith(ft); else if (old) old.remove(); else if (ft) $('mem-panel').after(ft);
    $('remember-says')?.replaceWith(rememberSays());
    const b = document.querySelector('[data-k="remember-save"]'); if (b) b.disabled = !ui.remember.trim() || !!ui.saving;
    keepGone();
    openable();
    if (fit()) refreshFacts();
  }
  function commitList() {
    const { box, nav } = paged('commits', state.commitments, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text lines', dir: 'auto', title: x.text }, el('span', { textContent: x.text }), x.when ? el('small', { className: x.overdue ? 'late' : '', textContent: x.overdue ? $t`Overdue · ${x.when}` : x.when }) : null),
      el('span', { className: 'row-btns icons' },
        iconArmed('tick', $t('Done'), `done:${x.id}`, `done:${x.id}`, $t`Done: ${x.text}`),
        iconArmed('x', $t('Drop'), `drop:${x.id}`, `drop:${x.id}`, $t`Drop: ${x.text}`))), { label: $t('Commitments') });
    const n = state.commitments.length;
    return [el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-commits' }, box), foot(n ? el('p', { className: 'usage', textContent: $t`${n} open` }) : null, nav)];
  }
  // A page arrow: the search field (if it has focus) is kept by redrawing only the list.
  const refresh = (focusKey) => (tab === 'memory' && ui.mtab === 'facts' && ['find-facts', 'remember'].includes(document.activeElement?.id) ? refreshFacts() : render(focusKey));

  // ---------------------------------------------------------------- Settings
  // A masked key field that opens in place. id: a provider, or a voice service ('fish', 'gemini', 'elevenlabs'). kinds: the kinds of key it takes
  // (Kimi and Xiaomi: a plan key or a pay-per-token key), picked above the field; onsave gets the kind's id.
  function keyForm(id, label, onsave, kinds = null) {
    const kind = kinds?.find((x) => x.id === ui.kind[id]) ?? kinds?.[0];
    const name = kind?.label ?? label;
    const input = el('input', { type: 'password', id: `key-${id}`, autocomplete: 'off', spellcheck: false, placeholder: $t`${name} key`, 'aria-label': $t`${name} access key`, maxLength: 1000 });
    const save = () => { const v = input.value.trim(); if (!v) return input.focus(); onsave(v, kind?.id); input.value = ''; closeKey(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } });
    const row = el('div', { className: 'keyform', hidden: ui.key !== id, 'data-anim': `key-${id}` }, el('span', { className: 'px field' }, input), btn($t('Save'), save, { k: `save:${id}` }));
    if (!kinds) return row;
    row.hidden = false; delete row.dataset.anim;
    return el('div', { className: 'keykinds', hidden: ui.key !== id, 'data-anim': `key-${id}` },
      picks($t`${label} key type`, kinds.map((x) => [x.id, x.label]), kind.id, (v) => { ui.kind[id] = v; render(`kind-${id}:${v}`); }, `kind-${id}`,
        Object.fromEntries(kinds.map((x) => [x.id, x.billing]))),
      row);
  }

  const signIn = (p) => link($t('Sign in'), () => act(`login:${p.id}`), { k: `login:${p.id}`, aria: $t`Sign in to ${p.label}`, disabled: !!state.loggingIn });
  const connect = (s) => link($t('Connect'), () => act(`local:connect:${s.id}`), { k: `local:connect:${s.id}`, aria: $t`Connect ${s.label}` });
  const addKey = (p) => link(ui.key === p.id ? $t('Cancel') : $t('Add key'), () => toggleKey(p.id), { k: `addkey:${p.id}`, aria: $t`Add ${p.label} access key` });

  // A connected account's key: replace it (saving under the same kind overwrites it), or add one next to a sign-in.
  const changeKey = (p) => link(ui.key === p.id ? $t('Cancel') : p.keySaved ? $t('Change key') : $t('Add key'), () => toggleKey(p.id),
    { k: `addkey:${p.id}`, aria: p.keySaved ? $t`Change the ${p.label} access key` : $t`Add ${p.label} access key` });

  // Settings, one page per concern.
  const SIZE_TIPS = { default: $t('My full size.'), small: $t('Half my size, so I take less of your screen.'), cursor: $t('I become a little arrow pointer, like your cursor.') };
  // The runnable models, one optgroup per signed-in provider, values 'provider:modelId'; `current` is the selected one ('' for none).
  const modelOptgroups = (current) => state.providers.filter((p) => p.on).map((p) => el('optgroup', { label: p.label },
    p.models.map((m) => el('option', { value: `${p.id}:${m.id}`, textContent: m.name, selected: `${p.id}:${m.id}` === current }))));
  // The model a 'provider:modelId' names (undefined when it isn't listed), and its display name (the raw id when it isn't).
  const findModel = (v) => {
    const i = v.indexOf(':');
    return i < 0 ? undefined : state.providers.find((p) => p.id === v.slice(0, i))?.models.find((x) => x.id === v.slice(i + 1));
  };
  const modelName = (v) => findModel(v)?.name ?? v;
  // A model select with a first option `first` (value ''), for the value `current`; onpick gets the select element.
  const modelSelect = (aria, k, current, first, onpick) => el('span', { className: 'px field select' },
    el('select', { 'aria-label': aria, 'data-k': k, on: { change: (e) => onpick(e.target) } },
      el('option', { value: '', textContent: first, selected: !current }),
      modelOptgroups(current)));
  // Effort: how hard a model thinks before it answers. A model's `levels` are the thinking levels it supports (none: it
  // can't think). The stops are Off, then those levels; the automatic value ('') starts at the app default, 'low'.
  const EFFORT_NAMES = { off: $t('Off§effort'), low: $t('Low'), medium: $t('Medium'), high: $t('High'), xhigh: $t('Extra'), max: $t('Max'), ultra: $t('Ultra') };
  const EFFORT_HINT = $t('Higher is smarter but slower.');
  const effortStops = (m) => (m?.levels?.length ? ['off', ...m.levels.filter((x) => x !== 'off')] : null);
  // Where a slider starts: the slot's level when its model has it, else low, else the model's lowest level.
  const effortStart = (stops, v) => stops.indexOf(stops.includes(v) ? v : stops.includes('low') ? 'low' : stops[1]);
  // Max and Ultra can take a minute before the first word (GPT-6.2 Sol on Max: 37-52 s), so the hint says so.
  const effortNote = (level) => (level === 'max' || level === 'ultra' ? $t('Much slower: answers can take a minute.') : EFFORT_HINT);
  const effortHint = () => el('p', { className: 'why wrap effort-hint', textContent: EFFORT_HINT });
  // The Effort slider for a slot ('default', a job kind, 'backup1' or 'backup2') running `value` ('provider:modelId').
  // Nothing when no model is chosen; a note when the model can't think. hint: show the explanation under it.
  function effortRow(slot, value, hint = false) {
    const m = findModel(value);
    if (!m) return null;
    const stops = effortStops(m);
    if (!stops) return el('p', { className: 'effort-none', textContent: $t("This model doesn't think.") });
    const ticks = el('div', { className: 'effort-ticks', 'aria-hidden': 'true' }, stops.map((s, i) => { const t = el('span', { textContent: EFFORT_NAMES[s] ?? s }); t.style.setProperty('--i', i); return t; }));
    ticks.style.setProperty('--n', stops.length);
    // Moving the thumb (input) highlights its stop; letting go (change) sends it.
    const hintEl = hint ? effortHint() : null;
    const show = (i) => {
      if (hintEl) hintEl.textContent = effortNote(stops[i]);
      range.style.setProperty('--p', i / (stops.length - 1));
      range.setAttribute('aria-valuetext', EFFORT_NAMES[stops[i]] ?? stops[i]);
      [...ticks.children].forEach((t, j) => t.classList.toggle('on', j === i));
    };
    const range = el('input', {
      type: 'range', className: 'effort-range', min: 0, max: stops.length - 1, step: 1, value: effortStart(stops, state.efforts?.[slot] ?? ''),
      'data-k': `effort_${slot}`, 'aria-label': $t`Effort for ${m.name}`,
      on: { input: (e) => show(Number(e.target.value)), change: (e) => act(`effort_${slot}:${stops[Number(e.target.value)]}`) },
    });
    show(Number(range.value));
    return el('div', { className: 'effort' }, el('p', { className: 'sub', textContent: $t('Effort') }), range, ticks, hintEl);
  }
  function modelPage() {
    const on = state.providers.filter((p) => p.on);
    const model = state.model ? `${state.model.provider}:${state.model.id}` : '';
    const select = on.length ? el('span', { className: 'px field select' },
      el('select', { 'aria-label': $t('Model'), 'data-k': 'model', on: { change: (e) => act(`model:${e.target.value}`) } },
        model ? null : el('option', { value: '', textContent: $t('Pick a model'), disabled: true, selected: true }),
        modelOptgroups(model))) : null;
    // The accounts, then each local server (Ollama, LM Studio, the ones added) and the Add a server row.
    const servers = state.localServers ?? [];
    if (ui.addSent != null && servers.length > ui.addSent) { ui.addSent = null; ui.add = { label: '', url: '', key: '', images: false }; if (ui.key === ADD) ui.key = null; }
    const accounts = [...state.providers.filter((p) => p.id !== 'local' && (p.on || p.method)), ...servers.map((x) => ({ ...x, server: true })), { id: ADD, add: true }];
    const { box, nav } = paged('accounts', accounts, (p) => (p.add ? addServerRow() : p.server ? serverRow(p) : el('li', { className: `acct${ui.key === p.id ? ' open' : ''}` },
      el('div', { className: 'setting' },
        // Connected: a lit dot by the name, its word in a tooltip (and for screen readers).
        el('span', { className: 'acct-name' }, p.label, p.on ? el('span', { className: 'led on', role: 'img', 'aria-label': p.method === 'local' ? $t('Connected') : $t('Signed in'), 'data-tip': p.method === 'local' ? $t('Connected') : $t('Signed in') }) : null),
        p.on ? el('span', { className: 'row-btns' },
          p.key ? changeKey(p) : null,
          ui.key === p.id ? null : armed(p.signedIn && !p.keySaved ? $t('Sign out') : $t('Remove'), $t('Confirm'), `signout:${p.id}`, `signout:${p.id}`, $t`Remove ${p.label} from Balu`))
          : state.loggingIn === p.id ? el('span', { className: 'waiting', textContent: $t('Signing in…') })
          : p.method === 'oauth' ? (p.key ? el('span', { className: 'links' }, signIn(p), addKey(p)) : signIn(p))
          : addKey(p)),
      p.method === 'key' || p.key ? keyForm(p.id, p.label, (key, kind) => send({ type: 'panel_key', provider: p.id, kind, key }), p.kinds) : null)),
    { label: $t('Accounts'), pin: accounts.findIndex((p) => p.id === (ui.key ?? ui.tourRow)) });
    // Three tabs: the AI that answers, the accounts, and Advanced, where each extra is a switch and, on, Adjust opens its
    // own view (with Back). With no account the page opens on Accounts.
    const views = { hybrid: hybridGroup, crew: subagentGroup, backups: fallbackGroup }, rows = advancedRows(!!on.length);
    let t = ui.tabs.model ?? (on.length ? 'default' : 'accounts');
    if (views[t] && !rows.find((x) => x.id === t)?.open) t = ui.tabs.model = 'advanced';
    const tab3 = views[t] ? 'advanced' : t;
    const head = el('div', { className: 'mhead' }, tabRow($t('Model'), 'model-panel', [['default', $t('Main AI')], ['accounts', $t('Accounts')], ['advanced', $t('Advanced')]], tab3, (id) => { ui.tabs.model = id; }));
    if (t === 'accounts') return [head, tabPanel('model-panel', t, el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('p', { textContent: $t('Sign in to use their models.') })), box)), foot(null, nav)];
    if (views[t]) {
      const { id, k, title } = rows.find((x) => x.id === t);
      return [head, tabPanel('model-panel', tab3,
        el('div', { className: 'viewhead' }, btn($t('Back'), () => { ui.tabs.model = 'advanced'; render(`adjust:${id}`); }, { kind: 'ghost mini', k: 'back', aria: $t('Back to Advanced') }), el('h2', { textContent: title })),
        views[t](k))];
    }
    if (t === 'advanced') {
      return [head, tabPanel('model-panel', t, group(null, $t('Extras for longer work. You can leave them off.'), null,
        rows.some((x) => !x.can) ? noAi('advanced-ai', $t('Connect an AI first.')) : null,
        ...rows.map((x) => toggle(x.title, x.hint, x.on, () => act(x.k), x.k, { disabled: !x.can,
          before: x.open ? link($t('Adjust'), () => { ui.tabs.model = x.id; render('back'); }, { k: `adjust:${x.id}`, aria: $t`Adjust ${x.title}` }) : null }))))];
    }
    return [head, tabPanel('model-panel', t, group(null, $t('Which AI answers you.'), null,
      select ?? noAi('model-ai', $t('No AI connected yet.')),
      effortRow('default', model, true),
      toggle($t('Lite mode'), $t('For a simpler computer or AI. I use fewer resources.'), state.lite, () => act('lite'), 'lite')))];
  }
  // Advanced's rows. can: it may be switched (an AI is connected; helpers also run on Codex alone); open: on, so Adjust shows.
  function advancedRows(ai) {
    const row = (id, k, title, hint, part, can) => (part ? { id, k, title, hint, on: !!part.on, can, open: can && !!part.on } : null);
    return [
      row('hybrid', 'hybrid', $t('AI per task'), $t('A fast AI to chat and another for each heavy job.'), state.hybrid, ai),
      row('crew', 'subagents', $t('Helpers'), $t('Do long jobs in the background and report back.'), state.subagents, ai || !!state.subagents?.codex?.ok),
      row('backups', 'backups', $t('Backup AI'), $t('Takes over when the main one hits its usage limit.'), state.fallbacks, ai),
    ].filter(Boolean);
  }
  // AI per task (hybrid): a fast default for chatting, and the jobs that switch to a model picked here, then back.
  // Each job's value is '' (the default model) or 'provider:modelId'. Its switch is in Advanced, like the two below.
  function hybridGroup() {
    const h = state.hybrid;
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: $t('A different model for each kind of job.') }),
        h.active ? el('p', { className: 'why', role: 'status', textContent: $t`Using ${modelName(h.active)} for this job` }) : null),
      el('p', { className: 'why', textContent: $t('Or name one: "use Opus for this".') }),
      el('div', { className: 'setting' },
        el('span', { id: 'lbl-heavyall' }, $t('Set all jobs to')),
        modelSelect($t('Set all jobs to'), 'heavyall', '', $t('Choose…'), (sel) => { if (sel.value) { act(`heavyall:${sel.value}`); sel.value = ''; } })),
      h.jobs.map((j) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-heavy-${j.kind}` }, j.label),
          modelSelect($t`${j.label} model`, `heavy_${j.kind}`, j.value, $t('Default model'), (sel) => act(`heavy_${j.kind}:${sel.value}`))),
        j.value ? effortRow(j.kind, j.value) : null)));
  }
  // If a limit is reached: up to two backup models, tried in order when a model hits its limit. state.fallbacks.slots are the first and second backup ('' or 'provider:modelId').
  function fallbackGroup() {
    const f = state.fallbacks;
    const slots = f.slots ?? ['', ''];
    const limits = (f.limited ?? []).map((x) => el('p', { className: 'why', role: 'status', textContent: x.until
      ? $t`${x.label} is at its limit until ${new Date(x.until).toLocaleTimeString(JARVIS_I18N.locale, { hour: 'numeric', minute: '2-digit' })}`
      : $t`${x.label} is at its limit; I'll try it again soon` }));
    const chain = state.model && slots.some(Boolean) ? $t`Order: ${[state.model.name, ...slots.filter(Boolean).map(modelName)].join(' → ')}` : null;
    const row = (i, label) => el('div', { className: 'slot' },
      el('div', { className: 'setting' },
        el('span', { id: `lbl-fallback-${i}` }, label),
        modelSelect(label, `fallback_${i}`, slots[i - 1] ?? '', $t('None'), (sel) => act(`fallback_${i}:${sel.value}`))),
      slots[i - 1] ? effortRow(`backup${i}`, slots[i - 1]) : null);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: $t('Up to two, tried in order.') }),
        limits,
        f.using ? el('p', { className: 'why', role: 'status', textContent: $t`Using ${modelName(f.using)} for now` }) : null),
      row(1, $t('First backup')),
      row(2, $t('Second backup')),
      chain ? el('p', { className: 'why wrap', textContent: chain }) : null);
  }
  // Helpers (subagents): specialists the chat hands background work to. Each runs on the model picked here; one with no model
  // follows the model hybrid models set for its kind of job (when those are on), else it is not on the crew.
  // The Codex (headless) engine for a subagent: its models, or one disabled option that says why it can't run here.
  const codexOptgroup = (cx, current) => el('optgroup', { label: $t('Codex (headless)') }, cx?.ok
    ? cx.models.map((m) => el('option', { value: `codex:${m.id}`, textContent: $t`${m.name} (Codex)`, selected: `codex:${m.id}` === current }))
    : [el('option', { value: '', disabled: true, textContent: $t`Codex unavailable: ${cx?.reason ?? $t('not checked yet.')}` })]);
  // A subagent's engine and model in one pick: a signed-in provider's model (API or Claude Code), or Codex.
  const crewSelect = (c, first, cx) => {
    const sel = modelSelect($t`${c.label} engine and model`, `crew_${c.id}`, c.value, first, (x) => act(`crew_${c.id}:${x.value}`));
    sel.querySelector('select').append(codexOptgroup(cx, c.value));
    return sel;
  };
  function subagentGroup() {
    const sa = state.subagents, hybridOn = !!(state.hybrid && state.hybrid.on);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: $t('Specialists I hand background work to.') }), el('p', { textContent: $t('Up to three at once. They report back.') })),
      el('div', { className: 'setting' },
        el('span', { id: 'lbl-delegate' }, $t('Hand off')),
        picks($t('Hand off'), [['ask', $t('When I ask')], ['auto', $t('On its own too')]], sa.delegate ?? 'ask', (x) => act(`delegate_${x}`), 'delegate')),
      el('p', { className: 'why wrap', textContent: sa.delegate === 'auto' ? $t('I also hand off long jobs myself.') : $t('Only when you ask for an agent.') }),
      sa.crew.map((c) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-crew-${c.id}` }, c.label, el('small', { className: 'wrap', textContent: c.via === 'hybrid' ? $t`${c.hint} Uses ${modelName(c.uses)}.` : c.hint })),
          crewSelect(c, hybridOn ? $t('Follow AI per task') : $t('Off§subagent'), sa.codex)),
        c.value ? effortRow(`sub_${c.id}`, c.value) : null)));
  }
  // A local server: connected (a lit dot) or not, its address if it was added, and why its models aren't in the
  // Model menu (not running, or none can see images). Ollama and LM Studio disconnect; added ones are removed.
  function serverRow(x) {
    const remove = armed(x.custom ? $t('Remove') : $t('Disconnect'), $t('Confirm'), `local:remove:${x.id}`, `local:remove:${x.id}`, x.custom ? $t`Remove ${x.label}` : $t`Disconnect ${x.label}`);
    return el('li', { className: 'acct' },
      el('div', { className: 'setting' },
        // An added server's address is in its name's tooltip, so every row stays one line.
        el('span', { className: 'acct-name' }, el('span', { className: 'acct-label', 'data-tip': x.baseUrl ?? null, tabIndex: x.baseUrl ? 0 : null, 'aria-describedby': x.baseUrl ? `addr-${x.id}` : null }, x.label, x.baseUrl ? el('span', { className: 'sr-only', id: `addr-${x.id}`, textContent: x.baseUrl }) : null),
          x.on ? el('span', { className: 'led on', role: 'img', 'aria-label': $t('Connected'), 'data-tip': $t('Connected') }) : null),
        el('span', { className: 'row-btns' }, x.on ? remove : x.custom ? el('span', { className: 'links' }, connect(x), remove) : connect(x))),
      x.note ? el('p', { className: 'empty note', textContent: x.note }) : null);
  }
  // Any other OpenAI-compatible server (llama.cpp, vLLM, oMLX…): a name, its address, a key if it needs one, and
  // whether its models can see images (most servers don't say). Saved once it answers; the sidecar says if it didn't.
  const ADD = 'local-add';
  function addServerRow() {
    const a = ui.add, open = ui.key === ADD;
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: a[prop], 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: { input: (e) => { a[prop] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } } } }));
    const save = () => {
      const label = a.label.trim(), url = a.url.trim();
      if (!label) return $(`${ADD}-name`)?.focus() ?? $(`key-${ADD}`)?.focus();
      if (!url) return $(`${ADD}-url`)?.focus();
      ui.addSent = (state.localServers ?? []).length;
      send({ type: 'panel_local_add', label, baseUrl: url, key: a.key.trim(), images: a.images });
    };
    return el('li', { className: `acct${open ? ' open' : ''}` },
      el('div', { className: 'setting' },
        el('span', { className: 'acct-label', 'data-tip': $t('llama.cpp, vLLM, oMLX or any OpenAI-compatible server.') }, $t('Another server')),
        el('span', { className: 'row-btns' }, link(open ? $t('Cancel') : $t('Add server'), () => toggleKey(ADD), { k: `addkey:${ADD}`, aria: open ? $t('Cancel adding a server') : $t('Add a server') }))),
      open ? el('div', { className: 'addserver', 'data-anim': `key-${ADD}` },
        el('div', { className: 'keyform' }, field(`key-${ADD}`, 'label', $t('Server name'), { placeholder: $t('Name'), max: 40 }), field(`${ADD}-url`, 'url', $t('Server address'), { placeholder: 'http://127.0.0.1:8080', max: 500 })),
        el('div', { className: 'keyform' }, field(`${ADD}-key`, 'key', $t('Access key (optional)'), { type: 'password', max: 1000 }), btn($t('Save'), save, { k: `save:${ADD}` })),
        toggle($t('Its models can see images'), $t('Most servers don\'t say, so tell me.'), a.images, () => { a.images = !a.images; render(`img:${ADD}`); }, `img:${ADD}`)) : null);
  }
  function appearancePage() {
    const tabs = [['look', $t('Look')], ['size', $t('Size')]], t = pageTab('appearance', tabs);
    const head = el('div', { className: 'mhead' }, tabRow($t('Appearance'), 'look-panel', tabs, t, (id) => { ui.tabs.appearance = id; }));
    return [head, tabPanel('look-panel', t, t === 'look'
      ? group(null, $t('Each look has its own name and voice.'), null, lookTiles())
      : group(null, $t('How big I am on your screen.'), null, sizeTiles()))];
  }
  // The sizes as still pictures of the look they have now, each drawn at that size.
  const stills = new Map(); // look:size → its canvas
  function sizeTiles() {
    return el('div', { className: 'looks', role: 'radiogroup', 'aria-label': $t('Size') }, state.sizes.map(([id, name]) => {
      const on = state.size === id, key = `${state.look}:${id}`;
      let cv = stills.get(key);
      if (!cv) { cv = el('canvas', { 'aria-hidden': 'true' }); liveJarvis(cv, 104, 92, { look: state.look, y: 0.6, top: 8, form: id, still: true }); stills.set(key, cv); }
      return el('button', { className: 'px looktile', type: 'button', role: 'radio', 'aria-checked': String(on), tabIndex: on ? 0 : -1, 'data-k': `size:${id}`,
        'data-tip': SIZE_TIPS[id] ?? null, 'aria-describedby': SIZE_TIPS[id] ? `tip-size-${id}` : null, on: { click: () => !on && act(`size:${id}`) } },
      cv, el('span', { className: 'name', textContent: name }), SIZE_TIPS[id] ? el('span', { className: 'sr-only', id: `tip-size-${id}`, textContent: SIZE_TIPS[id] }) : null);
    }));
  }
  // The looks as live tiles: each one's character, playing, at the size picked below. Kept between renders (a state update mustn't restart
  // them); hovering or focusing one makes it wave; picking it makes it cheer.
  const tiles = new Map();
  function lookTiles() {
    const g = tiles.get('_group') ?? el('div', { className: 'looks', role: 'radiogroup', 'aria-label': $t('Look') });
    tiles.set('_group', g);
    g.replaceChildren(...state.looks.map(([id, name]) => {
      let t = tiles.get(id);
      if (!t) {
        const cv = el('canvas', { 'aria-hidden': 'true' });
        const b = el('button', { className: 'px looktile', type: 'button', role: 'radio', 'data-k': `look:${id}` }, cv, el('span', { className: 'name', textContent: name }));
        const r = liveJarvis(cv, 104, 92, { look: id, y: 0.6, top: 8, form: state.size });
        t = { b, r, waved: 0 };
        const wave = () => { if (r && Date.now() - t.waved > 3500) { t.waved = Date.now(); r.act('wave'); } };
        b.addEventListener('pointerenter', wave);
        b.addEventListener('focus', () => b.matches(':focus-visible') && wave());
        b.addEventListener('click', () => { if (state.look !== id) { r?.act('hype'); act(`look:${id}`); } });
        tiles.set(id, t);
        r?.appear('crt');
      }
      t.r?.setForm(state.size);
      const on = state.look === id;
      t.b.setAttribute('aria-checked', String(on)); t.b.tabIndex = on ? 0 : -1;
      t.b.dataset.tip = on ? $t`I'm ${name} now.` : $t`Switch me to ${name}, with ${name}'s own voice.`;
      return t.b;
    }));
    return g;
  }
  // VoiceStudio on this computer: whether it's ready (or exactly why not), its engine, the voice, and Check again.
  function studioRows() {
    const vs = state.studio ?? { checking: true };
    const status = vs.checking ? $t('Checking VoiceStudio…') : vs.ok ? $t`Connected${vs.engine ? ` · ${vs.engine}` : ''}` : vs.message || $t("VoiceStudio isn't available.");
    const voices = vs.voices ?? [];
    return [
      el('div', { className: 'setting' },
        el('span', {}, 'VoiceStudio', el('small', { className: vs.ok || vs.checking ? '' : 'bad', textContent: status, role: vs.ok || vs.checking ? null : 'alert' })),
        el('span', { className: 'row-btns' }, link($t('Check again'), () => act('voicestudio_check'), { k: 'voicestudio_check', aria: $t('Check VoiceStudio again') }))),
      vs.ok ? el('div', { className: 'reveal', 'data-anim': 'studio-voice' },
        el('p', { className: 'sub', textContent: $t`Voice for ${state.name}` }),
        el('span', { className: 'px field select' },
          el('select', { 'aria-label': $t('VoiceStudio voice'), 'data-k': 'studiovoice', on: { change: (e) => act(`studiovoice:${e.target.value}`) } },
            el('option', { value: 'default', textContent: $t('Engine default'), selected: !vs.voice || !voices.some((x) => x.id === vs.voice) }),
            voices.map((x) => el('option', { value: x.id, textContent: x.name, selected: x.id === vs.voice })))),
        voices.length ? null : el('p', { className: 'why', textContent: $t('Save a voice in VoiceStudio (clone or design one) to pick it here.') }),
      ) : null,
    ];
  }
  const GEMINI_SAYS = $t("About the voice: on Gemini's free plan, Google may use what you say to it.");
  const geminiSays = () => el('p', { className: 'why wrap apart', textContent: GEMINI_SAYS });
  const TTS_NAMES = { fish: 'Fish Audio', gemini: 'Gemini', elevenlabs: 'ElevenLabs', voicestudio: 'VoiceStudio' };
  const addKeyToHear = (id) => (id === 'elevenlabs' ? $t('Add an ElevenLabs key to hear me talk.') : $t`Add a ${TTS_NAMES[id]} key to hear me talk.`);
  // ElevenLabs is paid: said before its key can be typed. Then the account's own voices (state.eleven), nothing else to pick.
  const ELEVEN_KEYS = 'https://elevenlabs.io/app/developers/api-keys';
  const elevenPays = () => el('p', { className: 'why wrap apart', textContent: $t('ElevenLabs charges for what I say, straight to your account there. The free plan covers a share each month and does not include voices from their library. See prices at elevenlabs.io/pricing.') });
  const elevenSteps = () => el('div', { className: 'reveal', 'data-anim': 'eleven-steps' },
    el('ol', { className: 'why wrap' }, [$t('Create an account at elevenlabs.io.'), $t('Open API Keys and create a key allowed to speak (Text to Speech) and see voices (Voices).'), $t('Copy the key and paste it here.')].map((x) => el('li', { textContent: x }))),
    el('span', { className: 'row-btns' }, link($t('Open API Keys'), () => send({ type: 'open_link', url: ELEVEN_KEYS }), { k: 'elevenkeys' })));
  function elevenVoices() {
    const e = state.eleven ?? { loading: true }, voices = e.voices ?? [], T = $t`Voice for ${state.name}`;
    // With no list, the block with the line that says why takes the list's name: the tour lights it.
    return el('div', { className: 'reveal', 'data-anim': 'eleven-voice', 'data-k': voices.length ? null : 'elevenvoice' },
      el('p', { className: 'sub', textContent: T }),
      e.loading ? el('p', { className: 'why', role: 'status', textContent: $t('Getting your voices…') }) : null,
      voices.length ? el('span', { className: 'px field select' },
        el('select', { 'aria-label': T, 'data-k': 'elevenvoice', on: { change: (x) => act(`elevenvoice:${x.target.value}`) } },
          voices.map((v) => el('option', { value: v.id, textContent: v.name, selected: v.id === e.voice })))) : null,
      e.note ? el('p', { className: `why wrap${e.why === 'empty' || e.why === 'hidden' ? '' : ' late'}`, role: 'status', textContent: e.note }) : null);
  }
  function speakingPage() {
    // The service that speaks, each with its own key: Fish Audio's voice is the look's and it has models to pick
    // from; Gemini has a list of voices and two models; ElevenLabs has the account's voices; VoiceStudio runs on this
    // computer and needs no key.
    const tts = TTS_NAMES[state.tts] ? state.tts : 'fish', T = TTS_NAMES[tts], local = tts === 'voicestudio', hasKey = local || !!state[`${tts}Key`];
    // Gemini can speak with the key the AI already has (the Model page), until the voice gets one of its own.
    const shared = tts === 'gemini' && hasKey && !!state.geminiShared;
    return [
      // Live works on a Mac only: elsewhere there is nothing to pick.
      ...(state.os !== 'mac' ? [] : [group($t('Voice mode'), $t('How I talk with you.'), null,
        picks($t('Voice mode'), [['classic', $t('Classic')], ['live', $t('Live')]], state.voiceMode ?? 'classic', (x) => act(`voicemode_${x}`), 'voicemode',
          { classic: $t('I listen, think, then speak, one sentence at a time.'), live: $t('Voice chat in real time.') }),
        el('p', { className: 'why', textContent: state.voiceMode === 'live' ? $t('Voice chat in real time.') : $t('I listen, think, then speak, one sentence at a time.') })),
        state.voiceMode === 'live' ? geminiSays() : null]),
      group($t('Spoken replies'), $t('Hear me as well as read me.'), null,
        picks($t('Replies'), [['text', $t('Text only')], ['voice', $t('Voice and text')]], state.replies, (x) => {
          if (x === 'voice' && !hasKey) { ui.key = tts; render(`key-${tts}`); note(addKeyToHear(tts)); return; }
          act(`replies:${x}`);
        }, 'replies', { text: $t('I answer in writing only.'), voice: $t`I say my answers out loud too, in the voice below${hasKey ? '' : `. Needs a ${T} key`}.` }),
        el('p', { className: 'sub', textContent: $t('Voice provider') }),
        picks($t('Voice provider'), Object.entries(TTS_NAMES), tts, (x) => {
          if (x !== 'voicestudio' && !state[`${x}Key`]) { ui.key = x; note(addKeyToHear(x)); } // its key field opens with it
          act(`tts:${x}`);
        }, 'tts', { fish: $t('A voice for each look, acted out with feeling. Billed to your Fish Audio account.'), gemini: $t("Google's voices: pick one of 30. Billed to your Google AI Studio account."), elevenlabs: $t('Natural voices. Paid, with a free share each month.'), voicestudio: $t('The free VoiceStudio app on this computer, in the engine and voices you set up there. Nothing leaves your computer.') }),
        tts === 'elevenlabs' ? elevenPays() : null,
        tts === 'elevenlabs' && hasKey ? elevenVoices() : null,
        tts === 'gemini' && !(state.os === 'mac' && state.voiceMode === 'live') ? geminiSays() : null,
        local ? el('div', { className: 'reveal', 'data-anim': 'studio' }, studioRows()) : null,
        local ? el('div', { className: 'reveal', 'data-anim': 'studio-speak' },
          el('p', { className: 'sub', textContent: $t('How much it speaks') }),
          picks($t('How much it speaks'), [['short', $t('Short')], ['medium', $t('Medium')], ['full', $t('Everything')]], state.voice?.studioSpeak ?? 'short', (x) => act(`studiospeak_${x}`), 'studiospeak'),
          el('p', { className: 'why wrap', textContent: $t('VoiceStudio is slow. The full answer always shows as text.') })) : null,
        tts === 'gemini' && hasKey && state.geminiVoices?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-voice' },
          el('p', { className: 'sub', textContent: $t`Voice for ${state.name}` }),
          el('span', { className: 'px field select' },
            el('select', { 'aria-label': $t('Gemini voice'), 'data-k': 'geminivoice', on: { change: (e) => act(`geminivoice:${e.target.value}`) } },
              state.geminiVoices.map((g) => el('option', { value: g.id, textContent: `${g.id} · ${g.style}`, selected: g.id === state.geminiVoice })))),
        ) : null,
        tts === 'gemini' && hasKey && state.geminiModels?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-model' },
          el('p', { className: 'sub', textContent: $t('Voice model') }),
          picks($t('Voice model'), state.geminiModels.map((c) => [c.id, c.name]), state.geminiModel, (x) => act(`geminimodel:${x}`), 'geminimodel',
            Object.fromEntries(state.geminiModels.map((c) => [c.id, `${GEMINI_WHY_LONG[c.id] ?? ''} ${geminiPrice(c)}`.trim()]))),
          el('p', { className: 'why', textContent: GEMINI_WHY[state.geminiModel] ?? '' }),
        ) : null,
        tts === 'fish' && state.replies === 'voice' && state.fishModels?.length ? el('div', { className: 'reveal', 'data-anim': 'fish-model' },
          el('p', { className: 'sub', textContent: $t('Voice model') }),
          picks($t('Voice model'), state.fishModels.map((c) => [c.id, c.name]), state.fishModel, (x) => act(`fishmodel:${x}`), 'fishmodel',
            Object.fromEntries(state.fishModels.map((c) => [c.id, `${WHY_LONG[c.id] ?? ''} ${price(c)}`.trim()]))),
          el('p', { className: `why${state.fishFree ? ' late' : ''}`, textContent: state.fishFree ? $t("No credit left, so it's on Fish's free tier") : WHY[state.fishModel] ?? '' }),
        ) : null,
        local ? null : el('div', { className: 'setting' },
          el('span', {}, $t`${T} key`, el('small', { textContent: shared ? $t('Shared with the Model page') : hasKey ? $t`Saved in ${where()}` : $t('Needed for spoken replies') })),
          el('span', { className: 'row-btns' },
            link(ui.key === tts ? $t('Cancel') : shared ? $t('Use another') : hasKey ? $t('Change') : $t('Add'), () => toggleKey(tts), { k: `addkey:${tts}`, aria: hasKey ? $t`Change the ${T} key` : tts === 'elevenlabs' ? $t('Add an ElevenLabs key') : $t`Add a ${T} key` }),
            hasKey && !shared && ui.key !== tts ? armed($t('Remove'), $t('Confirm'), `${tts}key-remove`, `${tts}key_remove`, $t`Remove the ${T} key`) : null)),
        tts === 'elevenlabs' && (!hasKey || ui.key === tts) ? elevenSteps() : null,
        local ? null : keyForm(tts, T, (key) => send({ type: `panel_${tts}key`, key }))),
    ];
  }
  // Which mic I listen on (from #59, by overspend1): automatic (the system's default, or on a Mac the built-in mic while
  // that's a Bluetooth headset, which would drop to call-quality sound), or one picked here, kept while it's unplugged.
  function micPicker(v) {
    if (!v.mics?.length) return null;
    const gone = v.mic && !v.mics.some((m) => m.id === v.mic);
    return el('div', { className: 'reveal', 'data-anim': 'mic' },
      el('p', { className: 'sub', textContent: $t('Microphone') }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': $t('Microphone'), 'data-k': 'mic', on: { change: (e) => act(`mic:${e.target.value}`) } },
          el('option', { value: '', textContent: v.micAuto ? $t`Automatic (${v.micAuto})` : $t('Automatic'), selected: !v.mic }),
          v.mics.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === v.mic })),
          gone ? el('option', { value: v.mic, textContent: $t('Picked mic (unplugged, using automatic)'), selected: true }) : null)));
  }
  // The language I listen for (macOS). 'auto' follows the Mac's own languages; a locale id names one. langOnline: true when
  // Apple's servers recognise it (the audio leaves this Mac); null when unknown, which is what Arabic and Hebrew do today.
  const SPEAK_LANGS = [['app', $t`Same as the app (${JARVIS_I18N.LANGS[JARVIS_I18N.lang]})`], ['auto', $t('Automatic (my Mac\'s languages)')], ['en-US', $t('English')], ['ar-SA', $t('العربية · Arabic')], ['he-IL', $t('עברית · Hebrew')],
    ['es-ES', $t('Español · Spanish')], ['fr-FR', $t('Français · French')], ['de-DE', $t('Deutsch · German')], ['it-IT', $t('Italiano · Italian')],
    ['pt-BR', $t('Português · Portuguese')], ['ja-JP', $t('日本語 · Japanese')], ['ko-KR', $t('한국어 · Korean')], ['zh-CN', $t('中文 · Chinese')], ['hi-IN', $t('हिन्दी · Hindi')]];
  const SPEAK_ONLINE = $t('This language goes to Apple\'s servers. Add it under Dictation in System Settings to keep it on this Mac.');
  // The Speak in select, shown on a Mac while voice control is on, with the online hint under it when it applies.
  function speakPicker(v) {
    const lang = v.lang ?? 'app';
    const online = v.langOnline === true || (['ar-SA', 'he-IL'].includes(lang) && v.langOnline == null);
    return el('div', { className: 'reveal', 'data-anim': 'speakin' },
      el('p', { className: 'sub', textContent: $t('Speak in') }),
      el('p', { className: 'why wrap', textContent: $t('The language you talk to me in.') }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': $t('Language I speak'), 'data-k': 'speechlang', on: { change: (e) => act(`speechlang:${e.target.value}`) } },
          SPEAK_LANGS.map(([code, label]) => el('option', { value: code, textContent: label, dir: 'auto', selected: code === lang })))),
      online ? el('p', { className: 'why wrap', role: 'status', textContent: SPEAK_ONLINE }) : null);
  }
  // Wayland: the commands to bind to keys in the desktop's settings (no app may hold its own shortcuts there).
  // A command shows only after copying it failed, so it can be copied by hand.
  const BIND_ROWS = [['talk', $t('Talk to me')], ['summon', $t('Show or hide me')], ['ask', $t('Ask me')], ['list', $t('Your list')], ['panel', $t('This panel')]];
  // Talking to me, and when the mic opens without a key.
  function listeningPage() {
    const v = state.voice;
    if (!v) return [group($t('Listening'), $t('Voice input isn’t available on this computer.'), null)];
    const needs = (hint) => (v.on ? hint : $t('Needs Voice control on'));
    const tabs = [['talking', $t('Talking')], ['handsfree', $t('Hands-free')]], t = pageTab('listening', tabs);
    const head = el('div', { className: 'mhead' }, tabRow($t('Listening'), 'listen-panel', tabs, t, (id) => { ui.tabs.listening = id; }));
    return [head, tabPanel('listen-panel', t, t === 'talking'
      ? group(null, $t('Speak instead of typing.'), null,
        hearNeeds() ? strip('hear-perm', $t`The ${PERMS[hearNeeds()]} permission is missing.`, $t('Fix'), () => act(`permfix:${hearNeeds()}`))
          : v.gone ? el('p', { className: 'why late', role: 'status', textContent: $t('The microphone stopped responding. Quit Balu and open it again.') }) : null,
        toggle($t('Voice control'), v.download
          ? (v.download.status === 'downloading' ? $t`Downloading the voice model… ${v.download.pct}%` : v.download.status === 'error' ? $t('The download failed') : $t`Needs a ${v.download.size} download`)
          : v.keys ? $t`Hold ${v.keys} to talk` : $t('Press your talk shortcut to talk'), v.on, () => act('voice'), 'voice'),
        v.download && v.download.status !== 'downloading' ? el('div', { className: 'links' }, link(v.download.status === 'error' ? $t('Retry the download') : $t`Download (${v.download.size})`, () => act('voicedl'), { k: 'voicedl' })) : null,
        toggle($t('Pause listening'), v.paused ? $t('Not listening: no wake word, talk keys or auto-listen.') : v.pauseKeys ? $t`Press ${v.pauseKeys} to pause or resume` : $t('Stops the wake word, talk keys and auto-listen'), v.paused, () => act('micpause'), 'micpause'),
        v.autoPauseChoices ? el('p', { className: 'sub', textContent: $t('Pause by itself after a quiet while') }) : null,
        v.autoPauseChoices ? picks($t('Pause by itself after a quiet while'), v.autoPauseChoices.map((m) => [String(m), m ? $t`${m} min` : $t('Never§pause')]), String(v.autoPause), (x) => act(`autopause:${x}`), 'autopause',
          Object.fromEntries(v.autoPauseChoices.map((m) => [String(m), !m ? $t('I keep listening until you pause it.') : v.wake ? $t`With voice on, the wake word off and nothing heard for ${m} minutes, I pause listening.` : $t`With voice on and nothing heard for ${m} minutes, I pause listening.`]))) : null,
        v.autoPauseChoices && v.wake ? el('p', { className: 'why wrap apart', textContent: v.wakeWord ? $t('Only counts with the wake word off. It’s on now, so silence doesn’t pause me.') : $t('Only counts with the wake word off.') }) : null,
        micPicker(v),
        v.mac ? toggle($t('Mute Mac while talking'), $t('Other sounds go quiet while you talk'), v.mute, () => act('mutetalk'), 'mutetalk') : null,
        v.mac && v.on ? speakPicker(v) : null)
      : group(null, $t('When the mic opens without a key.'), null,
        toggle($t('Auto-listen'), needs(v.listenEvery ? $t('Mic opens after every spoken reply.') : $t('Mic opens when I ask you something.')), v.autoListen, () => act('autolisten'), 'autolisten'),
        v.autoListen && v.listenChoices ? el('div', { className: 'reveal', 'data-anim': 'listen-more' },
          toggle($t('After every reply'), needs($t('Not just questions, so you can keep talking.')), v.listenEvery, () => act('listenevery'), 'listenevery'),
          el('p', { className: 'sub', textContent: $t('Mic waits for you') }),
          picks($t('Mic waits for you'), v.listenChoices.map((s) => [String(s), `${s} s`]), String(v.listenSecs), (x) => act(`listensecs:${x}`), 'listensecs')) : null,
        toggle($t('Listen after reminders'), needs($t('Mic opens after a reminder, so you can say “snooze 10 minutes”.')), v.snoozeListen, () => act('snoozelisten'), 'snoozelisten'),
        v.wake ? toggle($t('Wake word'), v.on ? $t`Say “Hey ${v.wakeName || 'Balu'}” to talk. The mic stays open while this is on.` : $t('Needs Voice control on. The mic stays open while this is on.'), v.wakeWord, () => act('wakeword'), 'wakeword') : null,
        v.wake ? el('div', { className: 'setting' }, el('span', {}, $t('Wake word name'), el('small', { textContent: $t`Hey ${v.wakeName || 'Balu'}` })),
          link($t('Change'), () => act('wakename'), { k: 'wakename', aria: $t('Change the wake word name') })) : null))];
  }
  // The keys that work from anywhere. On Wayland no app may hold its own, so it lists the commands to bind instead.
  const SHORTCUT_LABELS = { summon: $t('Show or hide me'), snap: $t('Ask about an area§button'), list: $t('Your list'), pause: $t('Pause listening') };
  function shortcutsPage() {
    const b = state.bind, sc = state.shortcuts, w = state.writeKeys;
    if (b) {
      return [group($t('Shortcuts'), $t('Add these as custom shortcuts in your keyboard settings, with any keys you like.'), null,
        BIND_ROWS.filter(([k]) => b[k]).map(([k, label]) => el('div', { className: 'setting' },
          el('span', {}, label, ui.bindShown.has(k) ? el('small', { className: 'cmd', textContent: b[k] }) : null),
          link($t('Copy'), () => send({ type: 'copy_bind', which: k }), { k: `bind-${k}`, aria: $t`Copy the command for ${label.toLowerCase()}` }))))];
    }
    if (!sc) return [group($t('Shortcuts'), $t('This computer doesn’t allow shortcuts that work from anywhere.'), null)];
    return [
      sc.talk ? group($t('Talk'), $t('Hold two keys to talk. Tap them to talk hands-free.'), null,
        picks($t('Talk keys'), sc.talk.pairs.map(([id, keys]) => [id, spaced(keys)]), sc.talk.value, (x) => act(`talk:${x}`), 'talk',
          Object.fromEntries(sc.talk.pairs.map(([id, keys]) => [id, $t`Hold ${spaced(keys)} to talk. If they’re your typing keys, the two swap.`])))) : null,
      sc.highlight ? Object.assign(group($t('Highlight'), $t('Hold two keys and move the cursor round something to show me.'), null,
        el('div', { className: 'setting' }, el('span', {}, sc.highlight.words ? spaced(sc.highlight.words) : $t('No keys'),
          el('small', { className: 'wrap', textContent: sc.highlight.note })))), { id: 'highlight-keys' }) : null, // no control in it: the tour finds it by this
      w ? group($t('Type to me'), $t('Tap two keys together to open a text box by the cursor.'), null,
        picks($t('Type-to-ask keys'), [...w.pairs.map(([id, keys]) => [id, spaced(keys)]), ['off', $t('Off§keys')]], w.value, (x) => act(`write:${x}`), 'write',
          Object.fromEntries([...w.pairs.map(([id, keys]) => [id, $t`Tap ${spaced(keys)} together, anywhere, to type to me.`]),
            ['off', $t('No tap opens the text box, so the keys stay free for other apps. The Ask button on Home still opens it.')]]))) : null,
      group($t('Other keys'), $t('Press Change, then the new keys. Esc cancels.'), null,
        sc.keys.map(({ id, words }) => {
          const rec = ui.rec === id, label = SHORTCUT_LABELS[id] ?? id;
          return el('div', { className: `setting${rec ? ' recording' : ''}` },
            el('span', {}, label, el('small', { textContent: rec ? $t('Press the new keys…') : spaced(words), 'aria-live': rec ? 'polite' : null })),
            link(rec ? $t('Cancel') : $t('Change'), () => { ui.rec = rec ? null : id; render(`rec-${id}`); }, { k: `rec-${id}`, aria: rec ? $t`Stop changing the keys for ${label.toLowerCase()}` : $t`Change the keys for ${label.toLowerCase()}` }));
        })),
    ];
  }
  // Things I do on my own through the day.
  function routinesTab() {
    const f = state.focus;
    return { body: [
      group(null, $t('Things I do on my own through the day.'), null,
        state.brief ? toggle($t('Morning briefing'), $t('The first time you talk to me each day, I start with what’s due.'), state.brief.on, () => act('morningbrief'), 'morningbrief') : null,
        state.brief?.on && state.brief.canTodoist ? toggle($t('Include Todoist'), $t('I read your Todoist window (opening it if needed). Stay signed in.'), state.brief.todoist, () => act('brieftodoist'), 'brieftodoist') : null,
        f ? el('div', { className: 'setting' },
          el('span', {}, f.until ? $t('Focus block running') : $t('Focus distractions'),
            el('small', { className: 'wrap', textContent: f.until ? $t`Until ${new Date(f.until).toLocaleTimeString(JARVIS_I18N.locale, { hour: 'numeric', minute: '2-digit' })}${f.task ? ` · ${f.task}` : ''}` : $t`Say “focus for 30 minutes”. I watch for: ${f.list.slice(0, 4).join(', ')}${f.list.length > 4 ? '…' : ''}` })),
          f.until ? link($t('Stop'), () => act('focusstop'), { k: 'focusstop', aria: $t('Stop the focus block') }) : link($t('Edit'), () => act('distractions'), { k: 'distractions', aria: $t('Edit the distraction list') })) : null),
      jobGroup(),
    ] };
  }
  // Work an agent does at set times. They're made by asking (schedule_job); here they're run, paused or removed.
  function jobGroup() {
    const jobs = state.jobs ?? [];
    return group($t('Scheduled jobs'), $t('Work an agent does for you at set times. Ask me to schedule one.'), jobs.length || null,
      jobs.length ? el('ul', { className: 'list', 'aria-label': $t('Scheduled jobs') }, jobs.map((j) => el('li', { className: 'item mem' },
        el('span', { className: 'text lines', dir: 'auto', title: j.title }, el('span', { textContent: j.title }),
          el('small', { textContent: `${j.next}${j.repeat ? ` · ↻ ${j.repeat}` : ''}` }),
          j.last ? el('small', { className: j.bad ? 'late' : '', textContent: j.last, title: j.last }) : null),
        el('span', { className: 'row-btns' },
          link($t('Run now'), () => act(`job:run:${j.id}`), { k: `job:run:${j.id}`, aria: $t`Run ${j.title} now` }),
          link(j.paused ? $t('Resume') : $t('Pause'), () => act(`job:${j.paused ? 'resume' : 'pause'}:${j.id}`), { k: `job:pause:${j.id}`, aria: j.paused ? $t`Resume ${j.title}` : $t`Pause ${j.title}` }),
          armed($t('Remove'), $t('Confirm'), `job:remove:${j.id}`, `job:remove:${j.id}`, $t`Remove ${j.title}`))))) : tryThis($t('Ask once and I do it at the set time.'), [
      example('weekly', $t('Every Monday at 9, look up news about my industry.')), example('daily', $t('Every day at 6 pm, remind me to close the register.'))]));
  }
  // Apps and services I use through their MCP servers. They're added by asking me (I find the server, ask before
  // connecting, and take any key in the chat input); here they're switched off, signed in to or removed. One tried
  // again (ui.conn) stays in view: its row gets shorter meanwhile, which can move the pages.
  const CONN_STATE = { connected: (x) => $n(x.toolCount, 'Connected · {0} tool', 'Connected · {0} tools'), 'needs-login': () => $t('Needs sign-in'), 'needs-key': (x) => $t`Needs a key${x.app ? ` (${x.app})` : ''}`,
    error: (x) => x.error ?? $t('Not connected yet'), off: () => $t('Off§connection'), connecting: () => $t('Connecting…'), idle: () => $t('Not connected yet') };
  function connectionsTab() {
    const list = state.connections ?? [];
    const { box, nav } = paged('connections', list, (x) => {
      const bad = x.state === 'error' || x.state === 'needs-key' || x.state === 'needs-login';
      return el('li', { className: 'acct' }, el('div', { className: 'setting' },
        el('span', { id: `lbl-mcp-${x.name}` }, el('span', { className: 'acct-name' }, x.name, x.state === 'connected' ? el('span', { className: 'led on', role: 'img', 'aria-label': $t('Connected'), 'data-tip': $t('Connected') }) : null),
          el('small', { className: bad ? 'late' : '', textContent: (CONN_STATE[x.state] ?? CONN_STATE.idle)(x), title: x.where })),
        el('span', { className: 'row-btns' },
          x.state === 'needs-login' ? link(x.expired ? $t('Reconnect') : $t('Connect'), () => act(`mcp:login:${x.name}`, true), { k: `mcp:login:${x.name}`, aria: x.expired ? $t`Reconnect ${x.name}` : $t`Connect ${x.name}` })
            : x.state === 'off' || x.state === 'idle' ? link($t('Connect'), () => { ui.conn = x.name; act(`mcp:on:${x.name}`); }, { k: `mcp:sw:${x.name}`, aria: $t`Connect ${x.name}` }) : null,
          // On, but not there (still trying, or it failed): the way out the switch was.
          x.enabled && !['connected', 'off', 'idle'].includes(x.state) ? link($t('Turn off'), () => act(`mcp:off:${x.name}`), { k: `mcp:off:${x.name}`, aria: $t`Turn off ${x.name}` }) : null,
          armed($t('Remove'), $t('Confirm'), `mcp:remove:${x.name}`, `mcp:remove:${x.name}`, $t`Remove the ${x.name} connection and its keys`),
          x.state === 'connected' ? el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': 'true', 'aria-labelledby': `lbl-mcp-${x.name}`, 'data-k': `mcp:sw:${x.name}`,
            on: { click: () => act(`mcp:off:${x.name}`) } }) : null)),
      x.state === 'error' ? el('span', { className: 'row-btns' },
        link($t('Try again'), () => { ui.conn = x.name; act(`mcp:on:${x.name}`); }, { k: `mcp:again:${x.name}`, aria: $t`Try to connect ${x.name} again` }),
        link($t('Copy details'), () => act(`mcp:details:${x.name}`), { k: `mcp:details:${x.name}`, aria: $t`Copy the error details of ${x.name}` })) : null);
    }, { label: $t('Connections'), empty: $t('No apps connected yet.'), pin: list.findIndex((x) => x.name === ui.conn) });
    return {
      body: [group(null, $t('Apps linked straight to me, like Linear and Notion. Gmail, Calendar and other Google apps are in the big window, under Connections.'), null, geminiSays()), el('div', { className: 'group paged' }, box)],
      foot: foot(btn($t('Connect an app'), () => act('askconnect', true), { k: 'askconnect' }), nav),
    };
  }
  // "Sync anyway" asks first, under its row: the sidecar counts what would go and shows it with a one-use key; only the
  // yes with that key removes anything (sidekick.mjs syncAnyway). asked: they pressed Sync anyway here and haven't said
  // no since; done: the last question answered, so a late update doesn't bring it back.
  const syncAsked = () => { const a = state?.sync?.ask; return a && ui.sync.asked && tab === 'general' && a.key !== ui.sync.done ? a : null; };
  // No, also by leaving the page or closing the panel; one nobody here asked for (or no longer) goes the same way.
  // Says if a question was on show.
  function syncNo() {
    const a = state?.sync?.ask, was = !!syncAsked();
    ui.sync.asked = false;
    if (a && a.key !== ui.sync.done) { ui.sync.done = a.key; act(`syncdrop:${a.key}`); }
    return was;
  }
  // A question under its row, k its buttons' names (kno, kyes). The second click of a double click is never a yes: the
  // question may have changed under it.
  const askBox = (k, text, [no, onNo], [yes, onYes]) => el('div', { className: 'askbox', role: 'group', 'aria-labelledby': `${k}-ask` },
    el('p', { id: `${k}-ask` }, text),
    el('span', { className: 'row-btns' }, btn(no, onNo, { k: `${k}no` }), link(yes, (e) => (e.detail > 1 ? render(`${k}no`) : onYes()), { k: `${k}yes`, danger: true })));
  function syncQuestion(a) {
    const no = () => { syncNo(); render('syncallow'); };
    const yes = () => { ui.sync.done = a.key; act(`syncallow:${a.key}`); render('syncrow'); };
    const what = !a.memories ? $n(a.reminders, '{0} reminder will be removed from all your synced computers.', '{0} reminders will be removed from all your synced computers.')
      : !a.reminders ? $n(a.memories, '{0} memory will be removed from all your synced computers.', '{0} memories will be removed from all your synced computers.')
        : $t`${$n(a.reminders, '{0} reminder', '{0} reminders')} and ${$n(a.memories, '{0} memory', '{0} memories')} will be removed from all your synced computers.`;
    return askBox('sync', `${what} ${$t('This cannot be undone.')}`, [$t('Cancel'), no], [$t('Remove and sync'), yes]);
  }
  // Skip Allow prompts asks before it goes on, under its row; off is direct. No: Not now, Esc, another page, closing the
  // panel, or the switch going on or away by itself.
  const skipAsked = () => ui.skip && !!state?.actions && !state.skipAllow;
  function skipNo() { const was = skipAsked(); ui.skip = false; return was; }
  function skipFlip() {
    if (state.skipAllow) return act('skipallow');
    ui.skip = true; render('skipno');
    document.querySelector('.askbox').scrollIntoView({ block: 'nearest' });
  }
  const skipQuestion = () => askBox('skip', $t('Turn on? I will stop asking on simple steps.'), [$t('Not now'), () => { skipNo(); render('skipallow'); }],
    [$t('Turn on'), () => { skipNo(); act('skipallow:on'); render('skipallow'); }]);
  // What I may do, and when I start.
  function generalPage() {
    const syncAsk = syncAsked();
    return [
      group($t('General'), $t('What I may do, and when I start.'), null,
        // The whole app's language: the windows draw again in it, and what I say and write follows.
        group($t('App language'), $t('My texts, my voice and my answers.'), null,
          picks($t('App language'), Object.entries(JARVIS_I18N.LANGS), JARVIS_I18N.lang, (x) => act(`applang:${x}`), 'applang')),
        toggle($t('Sound effects'), null, state.sound, () => act('sound'), 'sound'),
        state.notch != null ? group($t('Where I appear'), $t('Beside your cursor, or from the top of the screen.'), null,
          picks($t('Where I appear'), [['off', $t('Beside the cursor')], ['drop', $t('Capsule')], ...(state.notchReal ? [['spread', $t('Notch')]] : [])], state.notch, (x) => act(`notch_${x}`), 'notch',
            { off: $t('Everything beside your cursor, as usual.'), spread: $t('Everything in the notch, widening sideways.'), drop: state.notchReal ? $t('Everything in a capsule that drops from the notch.') : $t('Everything in a capsule at the top of the screen.') })) : null,
        state.gameMode != null ? toggle($t('Game mode'), $t('In a fullscreen game, I move to a panel at the edge of the screen.'), state.gameMode, () => act('gamemode'), 'gamemode') : null,
        toggle($t('Allow file edits and commands'), $t('Change files, run commands and use other apps'), state.actions, () => act('actions'), 'actions'),
        state.actions ? toggle($t('Skip Allow prompts'), $t('I do simple steps without asking. Sending, paying and deleting still need your click.'), state.skipAllow, skipFlip, 'skipallow') : null,
        skipAsked() ? skipQuestion() : null,
        state.learnSkills != null ? toggle($t('Learn skills'), $t('After a long task that worked, I keep the how-to for next time.'), state.learnSkills, () => act('learnskills'), 'learnskills') : null,
        state.login ? toggle($t('Open at login'), null, state.login.on, () => act('login'), 'login') : null,
        state.sync ? el('div', { className: 'setting' },
          // A double click's second press may land here as the question comes back: the focus stays on its Cancel.
          el('span', { tabIndex: -1, 'data-k': 'syncrow', on: { mousedown: (e) => { if (e.detail > 1) e.preventDefault(); } } }, $t('Sync memory'), el('small', { title: state.sync.dir, textContent: !state.sync.dir ? $t('Share reminders and memory with your other computer') : state.sync.error ? $t`Not syncing: ${state.sync.error}` : $t`Via ${state.sync.dir.split(/[\\/]/).filter(Boolean).pop()}${state.sync.at ? ` · ${new Date(state.sync.at).toLocaleTimeString(JARVIS_I18N.locale, { hour: 'numeric', minute: '2-digit' })}` : ''}` })),
          state.sync.dir ? [state.sync.paused && !syncAsk ? link($t('Sync anyway'), () => { ui.sync.asked = true; act('syncallow'); }, { k: 'syncallow', danger: true, aria: $t('Sync anyway, removing those items on every computer') }) : null,
            link($t('Stop'), () => act('syncstop'), { k: 'syncstop', aria: $t('Stop syncing memory') })] : link($t('Set up'), () => act('syncsetup'), { k: 'syncsetup', aria: $t('Set up memory sync') })) : null,
        syncAsk ? syncQuestion(syncAsk) : null),
      // Help (it was on the About page): the setup guide, the support files (logs) and a diagnostics file to send.
      group($t('Help'), null, null,
        el('div', { className: 'links' },
          link($t('Setup guide'), () => act('setup', true), { k: 'setup' }),
          // The guided tour (it offers to go on from where they left it) and the page of everything Balu does.
          tour ? link(tourT('tourTitle'), () => tour.begin('all'), { k: 'tour' }) : null,
          tour ? link(tourT('catalogTitle'), () => show('catalog'), { k: 'catalog' }) : null,
          // With in-app updates on: the manual check here too, and its answer beside it.
          state.update?.on && !state.update.available ? link($t('Check for updates'), () => act('update'), { k: 'update', disabled: state.update.checking || state.update.installing }) : null,
          state.update?.on && !state.update.available && updateSaid(state.update) ? el('span', { className: 'said', role: 'status', textContent: { checking: $t('Checking…§update'), failed: $t('I could not update.'), fresh: $t('You are up to date') }[updateSaid(state.update)] }) : null,
          link($t('Open support files'), () => act('logs'), { k: 'logs' }),
          link($t('Save diagnostics'), () => act('diagnostics'), { k: 'diagnostics', aria: $t('Save a diagnostics file to send when something goes wrong') }),
          // AGPL-3.0: where this app's source code is, opened in the browser like the other links (open_link).
          link($t('Source code'), () => send({ type: 'open_link', url: 'https://github.com/analistasistemas-bit/balu-daludi' }), { k: 'source' }),
          // Only once there is one: the latest error anyone saw, in full, for pasting into a report.
          state.problem ? link($t('Copy last error'), copyProblem, { k: 'copy-problem' }) : null)),
    ];
  }
  // ---------------------------------------------------------------- Second brain
  // A folder of their notes the chat works from (secondbrain.mjs): an existing one, its locations found by name and
  // any of them chosen by hand, or a new one made from a parent folder and a name. The sidecar checks every path
  // (inside the home folder) and says what's there; folders are chosen in the system's dialog (pick_folder, main.rs).
  // [key, name, what it's for, its default folder name, its technical name when that isn't the folder's]
  const SB_LOCS = [
    ['root', $t('Main folder'), $t('Holds the other folders and the rules'), null, 'AGENTS.md'],
    ['raw', $t('Original documents'), $t('I only read them, never change them'), '_raw'],
    ['context', $t('Summaries'), $t('Short texts I look at first'), '_context', '_context, wiki'],
    ['research', $t('Research'), $t('Write-ups built from the context'), '_research'],
    ['projects', $t('Projects'), $t('Each one self-contained'), 'projects'],
    ['agents', $t('Agents folder'), $t('Its skills/ folder is listed beside your skills'), '.agents'],
  ];
  const SB_STATUS = { found: $t('Found'), missing: $t('Missing'), 'will create': $t('Will create') };
  const sepOf = (p) => (/^[a-z]:\\/i.test(p) || (p.includes('\\') && !p.includes('/')) ? '\\' : '/');
  const joinPath = (dir, name) => (dir && name ? `${dir.replace(/[\\/]+$/, '')}${sepOf(dir)}${name}` : '');
  // The page's own copy of what's being set: the mode, the locations typed or found, the ones chosen by hand (never
  // refilled), the new one's parent and name, and the sidecar's last check (seq: only the latest answer counts).
  function sbInit() {
    const b = state.secondBrain ?? {}, saved = b.saved ?? {}, using = b.using ?? {};
    const form = Object.fromEntries(SB_LOCS.map(([k]) => [k, saved[k] || using[k] || '']));
    // A new one starts as ~/Desktop/<First> OS (the sidecar's name for it, the setup guide's default too); both can be changed.
    ui.sb = { savedKey: JSON.stringify(b.saved ?? null), mode: 'existing', form, over: new Set(SB_LOCS.map(([k]) => k).filter((k) => k !== 'root' && saved[k])), parent: b.home ? joinPath(b.home, 'Desktop') : '', name: b.name || 'Second Brain', status: null, found: {}, seq: 0, fill: false };
    ui.sb.start = b.saved ? JSON.stringify(form) : null; // what's saved: with nothing changed since, there's nothing to save
    if (form.root) sbCheck();
  }
  function sbCheck(fill = false) {
    const sb = ui.sb;
    sb.seq += 1; if (fill) sb.fill = true;
    send({ type: 'secondbrain', op: 'check', mode: sb.mode, form: sb.form, seq: sb.seq });
  }
  // Create: root is parent + name, and each location not chosen by hand is its default name in it.
  function sbDefaults() {
    const sb = ui.sb, root = joinPath(sb.parent, sb.name.trim());
    sb.form.root = root;
    for (const [k, , , name] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = root ? joinPath(root, name) : '';
  }
  function sbMode(m) {
    const sb = ui.sb;
    if (sb.mode === m) return;
    sb.mode = m; sb.over.clear(); sb.status = null;
    if (m === 'create') sbDefaults(); else { const b = state.secondBrain ?? {}; for (const [k] of SB_LOCS) sb.form[k] = b.saved?.[k] || b.using?.[k] || ''; }
    render(`sbmode:${m}`);
    if (sb.form.root) sbCheck(m === 'existing');
  }
  const pickFor = (title, start) => invoke('pick_folder', { title, start: start || state.secondBrain?.using?.root || null }).catch(() => null);
  async function sbChoose(k) {
    const sb = ui.sb, label = SB_LOCS.find(([x]) => x === k)[1];
    const dir = await pickFor(k === 'root' ? $t('Choose your second brain folder') : $t`Choose the folder: ${label}`, sb.form[k] || sb.form.root);
    if (!dir) return;
    sb.form[k] = dir;
    if (k === 'root') { for (const [x] of SB_LOCS) if (x !== 'root' && !sb.over.has(x)) sb.form[x] = ''; } else sb.over.add(k);
    render(`sbpick:${k}`); sbCheck(k === 'root');
  }
  async function sbParent() {
    const dir = await pickFor($t('Choose where to make your second brain'), ui.sb.parent);
    if (!dir) return;
    ui.sb.parent = dir; sbDefaults(); render('sbparent'); sbCheck();
  }
  // Back to what's found in the main folder (existing) or the default name (create).
  function sbAuto(k) {
    const sb = ui.sb;
    sb.over.delete(k);
    if (sb.mode === 'create') sbDefaults(); else sb.form[k] = sb.found?.[k] || '';
    render(`sbpick:${k}`); sbCheck();
  }
  let sbTimer = 0;
  function onBrain(m) {
    const sb = ui.sb;
    if (!sb) return;
    if (m.op === 'created') { ui.sb = null; return; } // the new state brings it in as the one in use
    if (m.op !== 'check' || m.seq !== sb.seq) return;
    sb.status = m.status; sb.found = m.found ?? {};
    if (sb.fill && sb.mode === 'existing') {
      sb.fill = false;
      for (const [k] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = sb.found[k] || '';
      return sbCheck();
    }
    if (tab === 'secondbrain') render();
  }
  // The technical name (AGENTS.md, wiki) is only in the name's tooltip.
  function sbRow(k, label, hint, name, tech = name) {
    const sb = ui.sb, st = sb.status?.[k], p = sb.form[k];
    const create = sb.mode === 'create', over = sb.over.has(k);
    const line = !p ? (k === 'root' ? (create ? $t('Choose a parent folder and a name') : $t('Choose a folder')) : create ? $t('Not made') : $t('None found in the main folder. I look again at each new chat.'))
      : st ? (st.status === 'bad' ? st.why : `${SB_STATUS[st.status] ?? ''}${over ? $t(' · chosen by hand') : ''}`) : $t('Checking…');
    const bad = st && p && (st.status === 'bad' || st.status === 'missing');
    return el('div', { className: 'setting' },
      el('span', { id: `lbl-sb-${k}` }, el('span', { textContent: label, 'data-tip': $t`${hint}. On disk: ${tech}` }), el('small', { title: p || hint, textContent: p || hint }),
        el('small', { className: `wrap${bad ? ' late' : st?.status === 'found' || st?.status === 'will create' ? ' ok' : ''}`, textContent: line }),
        st?.warn && p ? el('small', { className: 'wrap late', textContent: st.warn }) : null),
      el('span', { className: 'links' },
        over ? link(create ? $t('Default') : $t('Auto'), () => sbAuto(k), { k: `sbauto:${k}`, aria: create ? $t`${label}: back to the default name` : $t`${label}: back to what is found in the main folder` }) : null,
        create && k === 'root' ? null : link($t('Choose folder…'), () => sbChoose(k), { k: `sbpick:${k}`, aria: $t`Choose the folder: ${label}` })));
  }
  function secondBrainPage() {
    // Saved, cleared or made (the saved setting changed): start again from it.
    if (!ui.sb || ui.sb.savedKey !== JSON.stringify(state.secondBrain?.saved ?? null)) sbInit();
    const sb = ui.sb, b = state.secondBrain ?? {}, create = sb.mode === 'create';
    const nameField = el('span', { className: 'px field' }, el('input', {
      id: 'sb-name', value: sb.name, placeholder: $t('Second brain'), 'aria-label': $t('Name of the new second brain folder'), type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 80,
      on: { input: (e) => { sb.name = e.target.value.replace(/[\\/:]/g, ''); sbDefaults(); clearTimeout(sbTimer); sbTimer = setTimeout(() => sbCheck(), 250); } } }));
    const using = b.using?.root;
    const same = !sb.form.root || (!create && JSON.stringify(sb.form) === sb.start);
    const save = () => send({ type: 'secondbrain', op: create ? 'create' : 'save', form: sb.form });
    return [
      group($t('Second brain'), $t('A folder of your notes I work from: its rules, files and skills.'), null,
        el('div', { className: 'setting' },
          el('span', {}, $t('In use'), el('small', { title: using || '', textContent: using || (b.missing ? $t`Can't find ${b.saved?.root}` : $t('None yet')) }),
            b.found?.length ? el('small', { className: 'wrap', textContent: $t`Found: ${b.found.join(', ')}` }) : null),
          b.saved ? link($t('Clear'), () => act('secondbrainclear'), { k: 'secondbrainclear', aria: $t('Stop using the second brain folder') }) : null),
        picks($t('How to start'), [['existing', $t('Use an existing folder')], ['create', $t('Create a new one')]], sb.mode, sbMode, 'sbmode',
          { existing: $t('Choose its folder; I find the rest by name.'), create: $t('Pick where and a name; I make the folders and starter files.') })),
      create ? group($t('New one'), $t('Made with the rules and the starter files. Nothing there already is written over.'), null,
        el('div', { className: 'setting' },
          el('span', {}, $t('Parent folder'), el('small', { title: sb.parent, textContent: sb.parent || $t('Where to make it') })),
          link($t('Choose folder…'), sbParent, { k: 'sbparent', aria: $t('Choose the folder to make the second brain in') })),
        el('div', { className: 'keyform' }, nameField)) : null,
      group($t('Locations'), $t('Outside the main folder is fine while it is in your home folder.'), null, SB_LOCS.map((l) => sbRow(...l))),
      foot(el('span', { className: 'links' },
        el('span', { 'data-tip': same ? $t('Nothing to save yet.') : null }, btn(create ? $t('Create') : $t('Save'), save, { k: 'sbsave', kind: 'primary', disabled: same || !sb.form.root || SB_LOCS.some(([k]) => sb.status?.[k]?.status === 'bad') }))), null),
    ];
  }
  // ---------------------------------------------------------------- What's new
  // One change per row, from whatsnew.json (written with each commit): this update's first, lit, then the rest.
  // This update: everything since the version they updated from (whatsNewFrom), else this version's own.
  // {wake} in one is the name that wakes me, as in the tour's words.
  let news = null;
  fetch(JARVIS_I18N.lang === 'en' ? 'whatsnew.json' : `whatsnew.${JARVIS_I18N.lang}.json`).then((r) => (r.ok ? r : fetch('whatsnew.json'))).then((r) => r.json()).then((d) => { news = Array.isArray(d?.updates) ? d.updates : []; })
    .catch(() => { news = []; }).finally(() => { if (state && tab === 'whatsnew') render(); });
  const KIND = { new: $t('New'), improved: $t('Improved'), fixed: $t('Fixed'), removed: $t('Removed') };
  const later = (a, b) => {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };
  function whatsNewPage() {
    if (!news) return [];
    const said = (t) => t.replaceAll('{wake}', () => state.voice?.wakeName || 'Balu');
    const from = state.whatsNewFrom, now = state.version;
    const fresh = (u) => u.version == null || (from ? later(u.version, from) && !later(u.version, now) : u.version === now);
    const all = news.filter((u) => u.version == null || !later('1.0.0', u.version)).flatMap((u) => (u.items ?? []).filter((it) => !it.mac || state.os === 'mac').map((it) => ({ ...it, version: u.version, date: u.date, fresh: fresh(u) })));
    all.sort((a, b) => b.fresh - a.fresh);
    const lit = all.filter((r) => r.fresh).length;
    const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(JARVIS_I18N.locale, { day: 'numeric', month: 'short', year: 'numeric' });
    const { box, nav } = paged('whatsnew', all, (r) => el('li', { className: `item wn${r.fresh ? ' fresh' : ''}` },
        el('div', { className: 'wn-top' },
          el('span', { className: 'wn-title', textContent: said(r.title) }),
          el('span', { className: `wn-kind k-${r.kind}`, textContent: KIND[r.kind] ?? r.kind })),
        el('span', { className: 'wn-date', textContent: `${day(r.date)} · ${r.version ? `v${r.version}` : $t('Not out yet')}` }),
        el('p', { className: 'wn-text', textContent: said(r.text) }),
        r.fresh ? el('span', { className: 'sr-only', textContent: $t('In this update.') }) : null),
    { label: $t("What's new"), empty: $t('Nothing here yet.') });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' },
        el('h2', {}, $t("What's new"), el('span', { className: 'n', textContent: `v${now}` })),
        el('p', { textContent: lit ? $n(lit, "The lit one is what's new in this update.", "The lit {0} are what's new in this update.") : $t('Everything I changed lately, newest first.') })), box),
      foot(el('p', { className: 'usage', textContent: $t('Based on Jarvis v0.2.12, by EricTechPro (AGPL-3.0).') }), nav),
    ];
  }

  // ---------------------------------------------------------------- guided tour and What Balu does
  // The engine and its words are shared with the big window (tour.js, ../i18n/tutorial.js); the panel gives it its
  // pages and the Expand button's own message (at the Expand step it goes on in the big window). Without them, nothing.
  const tour = window.BaluTour?.create({
    win: 'panel', send, state: () => state,
    // 'page', 'page:tab', or 'page:tab:row' for a row of a long list, whatever page of it that's on. On the page that is open
    // already, another tab of it is only a redraw.
    goPage: (p) => {
      const [page, sub, row] = String(p).split(':'), own = page === 'abilities' || page === 'model'; // show() opens the tabs of these by name
      const mem = page !== 'memory' ? null : sub === 'commits' ? 'commits' : 'facts';
      const turned = page === tab && (mem ? ui.mtab !== mem : !!sub && !own && ui.tabs[page] !== sub);
      ui.tourRow = row ?? null;
      if (mem) ui.mtab = mem; else if (sub && !own) ui.tabs[page] = sub;
      if (turned) render(); else show(own && sub ? sub : page);
      if (row) refresh();
    },
    openCatalog: () => show('catalog'),
  }) ?? null;
  const tourT = (k, ...a) => (tour ? tour.t(k, ...a) : k);
  const tourBanner = () => tour?.banner() ?? null;
  function catalogPage() {
    $('pane-catalog').setAttribute('aria-label', tourT('catalogTitle'));
    return tour ? [tour.catalog()] : [];
  }

  // ---------------------------------------------------------------- render
  const PANES = { home, memory, abilities: abilitiesPage, model: modelPage, appearance: appearancePage, speaking: speakingPage, listening: listeningPage, shortcuts: shortcutsPage, general: generalPage, secondbrain: secondBrainPage, whatsnew: whatsNewPage, catalog: catalogPage };
  // A list row is two lines at most: one with more opens on a click or Enter, and closes the same way. ui.row: the open one.
  const isCut = (n) => n && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1);
  function openable() {
    for (const text of document.querySelectorAll(`#pane-${tab} .item .text, #pane-${tab} .item .wn-text`)) {
      const li = text.closest('li'), k = `row:${text.textContent}`, open = ui.row === k;
      li.classList.toggle('open', open);
      if (!open && !isCut(text) && ![...text.children].some(isCut)) continue;
      li.classList.add('long'); text.dataset.k = k; text.removeAttribute('title');
      text.tabIndex = 0; text.setAttribute('role', 'button'); text.setAttribute('aria-expanded', String(open));
    }
  }
  const flipRow = (text) => { ui.row = ui.row === text.dataset.k ? null : text.dataset.k; render(text.dataset.k); };
  document.addEventListener('click', (e) => {
    const li = e.target.closest?.('.pane .item.long');
    if (li && !e.target.closest('button, a, input') && !String(getSelection())) flipRow(li.querySelector('[aria-expanded]'));
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.pane .item.long [aria-expanded]')) { e.preventDefault(); flipRow(e.target); }
  });
  // A page with more under the edge fades out at its foot, until the end of it is in view.
  const below = () => {
    const pane = $(`pane-${tab}`);
    for (const n of [pane, pane.querySelector('.pagebox')]) n?.classList.toggle('below', n.scrollHeight - n.scrollTop - n.clientHeight > 4 && getComputedStyle(n).overflowY !== 'hidden');
  };
  document.querySelector('.body').addEventListener('scroll', below, { capture: true, passive: true });
  // focusKey: what to focus after (a data-k, or an element id); otherwise whatever had focus keeps it.
  function render(focusKey, animate = false) {
    if (!state) return;
    const active = document.activeElement;
    // Never rebuild under someone typing a key: catch up when they leave the field.
    if (!focusKey && !animate && active?.tagName === 'INPUT' && active.closest('.pane')) {
      deferred = true;
      if (active.id === 'remember') refreshFacts(); // what they just saved shows at once
      return;
    }
    deferred = false;
    const keep = focusKey ?? active?.dataset?.k ?? (active?.id?.startsWith('key-') ? active.id : null);
    hideTip();
    const scroll = $('pane-' + tab).closest('.body').scrollTop;
    head();
    const pane = $(`pane-${tab}`);
    const same = render.tab === tab; render.tab = tab;
    const before = new Set([...pane.querySelectorAll('[data-anim]')].filter(shown).map((n) => n.dataset.anim));
    // A page with a list fits it to the room left and pages it; any other page scrolls.
    const draw = () => { pane.replaceChildren(...PANES[tab]().flat().filter(Boolean));
    pane.classList.toggle('paged', !!pane.querySelector('.pagebox')); keepGone(); openable(); };
    draw();
    // Lists show as many rows as fit: drawn once to measure, again if a different number fits.
    if (fit()) draw();
    pane.closest('.body').scrollTop = scroll;
    if (same && !animate) for (const n of pane.querySelectorAll('[data-anim]')) if (shown(n) && !before.has(n.dataset.anim)) grow(n, true);
    // Rows fill in one after another (a page's worth; the rest come with the last), only when it opens or
    // the tab changes, never on the updates that arrive while it's open.
    pane.classList.toggle('enter', animate);
    if (animate) {
      let i = 0;
      for (const n of pane.children) { n.style.setProperty('--i', Math.min(i++, 10)); for (const li of n.querySelectorAll('.list > li')) li.style.setProperty('--i', Math.min(i++, 10)); }
      clearTimeout(render.t); render.t = setTimeout(() => pane.classList.remove('enter'), 600);
    }
    below();
    if (keep) (document.querySelector(`.pane [data-k="${CSS.escape(keep)}"]`) ?? document.getElementById(keep))?.focus();
    tour?.place(); // the page was drawn again: the lit place follows it
  }
  document.addEventListener('focusout', (e) => { if (deferred && e.target.tagName === 'INPUT') setTimeout(() => deferred && render(), 0); });
  // The window changes size with the screen it opens on: as many rows as fit there.
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && render(), 120); });

  // copy: the app has the full error behind this line; Copy details puts it on the clipboard (and the note stays
  // up longer, to leave time to press it).
  const copyProblem = () => send({ type: 'copy_problem', from: 'panel' });
  let noteTimer = 0;
  function note(text, bad = false, copy = false) {
    const n = $('note');
    n.replaceChildren(el('span', { textContent: text, title: text }), ...(copy ? [link($t('Copy details'), copyProblem, { k: 'note-copy' })] : []));
    n.removeAttribute('title'); n.className = `note${bad ? ' bad' : ''}`; n.hidden = false; below(); // it takes the page's last lines
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; below(); }, copy ? 20000 : bad ? 9000 : 5000);
  }

  // ---------------------------------------------------------------- sidebar and keys
  // The sidebar's pages; What Balu does has no button (General's Help and the tour open it).
  const navi = (t) => $(`nav-${t}`);
  const TABS = Object.keys(PANES).filter((t) => navi(t));
  // Model's own addresses, old ones among them (each extra had a tab until 1.2.0).
  const MODEL_PARTS = { default: 'default', accounts: 'accounts', advanced: 'advanced', hybrid: 'hybrid', crew: 'crew', subagents: 'crew', backups: 'backups' };
  function show(name, focus = false) {
    let part = MODEL_PARTS[name];
    if (part) name = 'model';
    // Opened by its name, Model starts again: on the main AI, or on Accounts with none connected.
    else if ((name === 'model' || name === 'settings') && tab !== 'model') ui.tabs.model = null;
    if (part) { if (part === ui.tabs.model) part = null; else ui.tabs.model = part; }
    // Pages that became Abilities tabs (and Memory's old Skills tab) open that tab.
    if (ABILITY_TABS.some(([id]) => id === name)) { part = ui.tabs.abilities !== name; ui.tabs.abilities = name; name = 'abilities'; }
    if (!PANES[name]) name = name === 'settings' ? 'model' : 'home';
    const changed = name !== tab;
    if (!changed && !focus && !part) return;
    syncNo(); skipNo(); tab = name;
    disarm(); ui.key = null; ui.conn = null; ui.rec = null; ui.row = null;
    for (const t of Object.keys(PANES)) {
      if (t === name) navi(t)?.setAttribute('aria-current', 'page'); else navi(t)?.removeAttribute('aria-current');
      $(`pane-${t}`).hidden = t !== name;
    }
    $('pane-' + name).closest('.body').scrollTop = 0;
    if (name === 'catalog' && changed) send({ type: 'tour', action: 'catalog' });
    if (name === 'speaking' && changed) act('speaking_open');
    render(null, changed);
    const t = navi(name);
    if (changed && t) { t.classList.remove('ping'); void t.offsetWidth; t.classList.add('ping'); }
    if (focus) (t ?? $('pane-' + name).querySelector('input, button'))?.focus();
  }
  // Opened from outside on a page, and on a tab inside it: Model's (or its old names), Abilities', Memory's, Listening's.
  function openAt(name, sub) {
    if (sub && name === 'memory') ui.mtab = sub === 'commits' ? 'commits' : 'facts';
    if (sub && ['listening', 'appearance'].includes(name)) ui.tabs[name] = sub;
    const inside = name === 'abilities' ? ABILITY_TABS.some(([id]) => id === sub) : (name === 'model' || name === 'settings') && Object.hasOwn(MODEL_PARTS, sub ?? '');
    show(inside ? sub : name, true);
  }
  document.querySelector('.side').addEventListener('animationend', (e) => e.target.classList.remove('ping'));
  for (const t of TABS) navi(t).addEventListener('click', () => show(t));
  // Up and down walk the sidebar (Home and End jump to its ends); Tab goes on into the page.
  document.querySelector('.side').addEventListener('keydown', (e) => {
    const i = TABS.indexOf(e.target.dataset?.page);
    if (i < 0) return;
    const n = TABS.length;
    const j = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j >= 0) { e.preventDefault(); show(TABS[j], true); }
  });
  // Changing a shortcut on the Shortcuts page: the next key with Control, Option (Alt) or Command (Win) is the new one.
  const KEY_CODE = /^(Key[A-Z]|Digit\d|F\d{1,2}|Space|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;
  document.addEventListener('keydown', (e) => {
    const which = ui.rec;
    if (!which) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') { ui.rec = null; render(`rec-${which}`); return; }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || !KEY_CODE.test(e.code)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
    if (!mods.some((x) => x !== 'Shift')) { note(state.os === 'mac' ? $t('Hold Control, Option or Command too.') : $t('Hold Ctrl or Alt too.'), true); return; }
    ui.rec = null;
    act(`shortcut:${which}:${[...mods, e.code].join('+')}`);
    render(`rec-${which}`);
  }, true);
  // Radio groups: arrows move the choice, like the setup guide's.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && tipFor) { e.preventDefault(); hideTip(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) { const was = ui.arm; if (ui.key) closeKey(); else if (syncNo()) render('syncallow'); else if (skipNo()) render('skipallow'); else if (disarm()) render(was ?? undefined); else hide(); return; }
    const tl = e.target.closest?.('[role="tablist"]');
    if (tl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const all = [...tl.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target);
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]?.click();
      return;
    }
    const g = e.target.closest?.('[role="radiogroup"]');
    if (!g || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = [...g.querySelectorAll('[role="radio"]')], i = all.indexOf(e.target);
    const next = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    next?.click();
    // Focus follows the choice (the group may be redrawn when the new state arrives).
    const k = next?.dataset.k;
    if (k) { next.focus(); setTimeout(() => document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(), 200); }
  });
  // The recent list's "2m ago" stays true while it's open.
  setInterval(() => { if (tab === 'home' && !document.hidden) render(); }, 30000);

  // Switching on and off. main.rs calls these as it shows the window and before it hides it. One listener, and it
  // only acts on the animation that's playing now: a close cut short (the window hides on the last frame, which
  // pauses it) must never finish later and blank the panel it just reopened.
  const body = $('frame');
  body.addEventListener('animationend', (e) => {
    if (e.target !== body) return;
    if (e.animationName === 'crt-on' && body.classList.contains('opening')) body.classList.remove('opening');
    else if (e.animationName === 'crt-off' && body.classList.contains('shutting')) { body.classList.remove('shutting'); body.classList.add('shut'); }
  });
  window.__panelOpen = (fromBottom = false) => {
    body.classList.remove('shut', 'shutting', 'opening');
    // Jarvis switches on with the panel, and waves if it's been a while.
    if (avatar) { avatar.kit.vanish(null, true); setTimeout(() => { avatar.appear(); if (Date.now() - seen.opened > 10 * 60e3) setTimeout(() => avatar.act('wave'), 500); seen.opened = Date.now(); }, REDUCED.matches ? 0 : 120); }
    body.classList.toggle('from-bottom', !!fromBottom);
    if (tab === 'speaking') act('speaking_open'); // back on the page it was left on
    if (REDUCED.matches) return render(null, false);
    void body.offsetWidth;
    body.classList.add('opening');
    render(null, true);
  };
  window.__panelShut = () => {
    disarm(); syncNo(); skipNo(); ui.key = null; unarmQuit();
    body.classList.remove('opening');
    if (REDUCED.matches) { body.classList.add('shut'); return; }
    body.classList.add('shutting');
  };
  // A click anywhere else puts an armed Confirm back.
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#head-quit')) unarmQuit();
    if (ui.arm && !e.target.closest?.('.arm[aria-pressed="true"], .ibtn[aria-pressed="true"]')) {
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(); // a tick or X goes back in place, so it can ease back
    }
  }, true);

  const KEPT_TAB = new URLSearchParams(location.search).get('tab');
  window.__panel = (m) => {
    if (m.kind === 'state') {
      if (m.state.appLang && JARVIS_I18N.reload(m.state.appLang, { tab })) return; // the language changed: draw again in it
      const first = !state, asked = syncAsked(), said = state?.remember?.at; state = m.state;
      remembered(said);
      if (ui.arm && !document.querySelector(`[data-k="${CSS.escape(ui.arm)}"]`)) ui.arm = null;
      if (!state.sync?.paused) ui.sync.asked = false;
      const ask = syncAsked();
      if (!ask && state.sync?.ask) syncNo();
      if (!skipAsked()) ui.skip = false;
      // The question comes up with Cancel focused; gone by itself, its focus goes to the row.
      const fresh = ask && ask.key !== asked?.key;
      render(fresh ? 'syncno' : asked && !ask && document.activeElement?.closest('.askbox') ? 'syncrow' : null, first);
      if (fresh) document.querySelector('.askbox').scrollIntoView({ block: 'nearest' });
      if (first && !m.state.tab && KEPT_TAB) show(KEPT_TAB, true); // back where the language was changed
      if (m.state.tab) openAt(m.state.tab, m.state.sub); // opened for a reason (asked with nothing signed in: the Model page)
      tour?.update(state); // after the page is drawn, so the lit place is there
    }
    else if (m.kind === 'note') note(m.text, m.bad, m.copy);
    else if (m.kind === 'brain') onBrain(m);
    else if (m.kind === 'copied' && m.which === 'problem') note(m.ok ? $t('Copied the error details. Paste them into your report.') : $t("Couldn't copy the error details. Try Save diagnostics."), !m.ok);
    else if (m.kind === 'copied') {
      if (!m.ok && state?.bind?.[m.which]) { ui.bindShown.add(m.which); render(`bind-${m.which}`); }
      note(m.ok ? $t('Copied. Paste it into a new custom shortcut.') : $t("Couldn't copy it. Select the command and copy it instead."), !m.ok);
    }
  };
  send({ type: 'panel_open' });
  // The first show: the window was made hidden, so the switch-on is played here (main.rs's call may land
  // before this script has run).
  window.__panelOpen();

  // ---------------------------------------------------------------- browser preview
  function preview() {
    document.title = $t('Balu panel (preview with sample data)');
    const at = Date.now(), q = new URLSearchParams(location.search);
    const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
    const s = {
      version: '1.0.0', os: /Win/.test(navigator.platform) ? 'win' : 'mac',
      work: { state: 'ready', text: $t('Ready') }, busy: false, canNew: true,
      // The live status chip: ?paused, ?controlling or ?voiceoff to see the others.
      status: { state: q.has('controlling') ? 'controlling' : q.has('paused') ? 'paused' : q.has('voiceoff') ? 'off' : 'listening', ...(q.has('paused') ? { reason: 'silence' } : {}), since: Date.now() },
      model: { provider: 'anthropic', id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', providerLabel: 'Anthropic' },
      providers: [
        { id: 'anthropic', label: 'Anthropic', on: true, method: 'oauth', key: true, signedIn: true, models: [{ id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', levels: CLAUDE_LEVELS }, { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', levels: CLAUDE_LEVELS }] },
        { id: 'openai', label: 'OpenAI', on: false, method: 'oauth', key: true, models: [] },
        { id: 'gemini', label: 'Gemini', on: true, method: 'key', key: true, keySaved: true, models: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', levels: ['high'] }] },
        { id: 'moonshot', label: 'Kimi (Moonshot)', on: false, method: 'key', models: [], kinds: [
          { id: 'kimi-code', label: 'Kimi Code', billing: $t('Uses your Kimi Code plan. Create the key in the Kimi Code Console.') },
          { id: 'moonshot', label: 'Moonshot', billing: $t('Pay-per-token from platform.moonshot.ai.') }] },
        { id: 'local', label: $t('Local models'), on: q.has('local'), method: 'local', models: q.has('local') ? [{ id: 'local/ollama/qwen3-vl:8b', name: 'qwen3-vl:8b (Ollama)', levels: [] }] : [] },
        ...['xAI', 'GLM (Z.ai)', 'MiniMax', 'Xiaomi', 'DeepSeek', 'Sakana', 'OpenRouter', 'Hugging Face'].map((label) => ({ id: label.toLowerCase().replace(/\W/g, ''), label, on: false, method: 'key', models: [] })),
      ],
      // ?local: Ollama connected, LM Studio not running, and an added server whose models can't see images.
      localServers: [
        { id: 'ollama', label: 'Ollama', custom: false, baseUrl: null, on: q.has('local'), note: '' },
        { id: 'lmstudio', label: 'LM Studio', custom: false, baseUrl: null, on: q.has('local'), note: q.has('local') ? $t("LM Studio isn't running.") : '' },
        ...(q.has('local') ? [{ id: 'gpu-box', label: $t('GPU box'), custom: true, baseUrl: 'http://192.168.1.40:8000/v1', on: true, note: $t('None marked as seeing images. Re-add to change.') }] : []),
      ],
      loggingIn: null,
      recent: [
        { at: at - 20e3, kind: 'did', text: $t('Saved to memory') },
        { at: at - 25e3, kind: 'did', text: $t('Searched the web') },
        { at: at - 30e3, kind: 'ask', text: $t("what's a good name for the new release?") },
        { at: at - 9 * 60e3, kind: 'bad', text: $t("Couldn't finish: read budget.xlsx") },
        { at: at - 9.2 * 60e3, kind: 'did', text: $t('Looked at your screen') },
        { at: at - 9.4 * 60e3, kind: 'ask', text: $t('what does this error mean') },
      ],
      usage: { requests: 14, tokens: 31240 },
      facts: [{ id: 'f1', text: $t('Prefers short answers in the morning') }, { id: 'f2', text: $t('Working on the Balu 1.0 launch, due end of month') }, { id: 'f3', text: $t('Has a cat called Miso') }],
      commitments: [{ id: 'c1', text: $t('Send the launch email'), when: $t('Fri 7 Nov, 10:00'), overdue: false }, { id: 'c2', text: $t('Book the dentist'), when: $t('Mon 3 Nov, 09:00'), overdue: true }],
      jobs: [{ id: 'j1a2b3c', title: $t('Tech news'), paused: false, next: $t('Thu 6 Nov, 08:00'), repeat: $t('weekdays'), last: $t('Last: Summed up 6 stories on AI chips and a Mac update'), bad: false },
        { id: 'j4d5e6f', title: $t('Tidy Downloads'), paused: true, next: $t('Paused'), repeat: $t('Fri'), last: $t("Didn't run: Allow File Edits & Commands is off"), bad: true }],
      skills: [{ slug: 'export-figma-frames', name: $t('Export Figma frames'), description: $t('When they want frames out of Figma as PNGs at 2x.') },
        { slug: 'weekly-invoice', name: $t('Weekly invoice'), description: $t('When making the Friday invoice in Numbers from the hours sheet.') }], learnSkills: true,
      connections: [{ name: 'linear', remote: true, where: 'https://mcp.linear.app/mcp', enabled: true, state: 'connected', toolCount: 23, error: null },
        { name: 'notion', remote: true, where: 'https://mcp.notion.com/mcp', enabled: true, state: 'needs-login', toolCount: 0, error: $t('Requires login.') },
        { name: 'everything', remote: false, where: 'npx -y @modelcontextprotocol/server-everything', enabled: true, state: 'error', toolCount: 0, error: $t("It needs a program this computer doesn't have.") },
        { name: 'files', remote: false, where: 'npx -y @modelcontextprotocol/server-filesystem ~/Desktop', enabled: false, state: 'off', toolCount: 0, error: null }],
      name: 'Balu', look: 'jarvis', looks: [['jarvis', 'Balu'], ['hexa', 'Hexa'], ['anel', 'Anel'], ['bit', 'Bit'], ['tuba', 'Tuba'], ['mangue', 'Mangue'], ['orbita', 'Órbita'], ['holo', 'Holo']],
      size: 'default', sizes: [['default', $t('Default')], ['small', $t('Small')], ['cursor', $t('Cursor')]],
      replies: 'voice', fishKey: true, fishModel: 'drama-3', fishFree: false,
      // ?tts=gemini: Gemini as the voice, its key saved.
      tts: new URLSearchParams(location.search).get('tts') === 'gemini' ? 'gemini' : 'fish', geminiKey: new URLSearchParams(location.search).get('tts') === 'gemini', geminiVoice: 'Kore',
      geminiVoices: [['Zephyr', $t('Bright')], ['Puck', $t('Upbeat')], ['Charon', $t('Informative')], ['Kore', $t('Firm')]].map(([id, style]) => ({ id, style })),
      // &shared: speaking with the AI's Gemini key, none saved for the voice.
      geminiShared: new URLSearchParams(location.search).has('shared'), geminiModel: 'gemini-3.8-flash-lite-tts',
      geminiModels: [{ id: 'gemini-3.8-flash-lite-tts', name: 'Flash Lite', per10s: 0.0015 }, { id: 'gemini-3.8-flash-tts', name: 'Flash', per10s: 0.00225 }],
      fishModels: [{ id: 'drama-3', name: 'Drama 3', perM: 50, promo: { perM: 10, until: '2026-12-01T08:00:00Z' } }, { id: 's2.1-pro', name: 'S2.1 Pro', perM: 15 }],
      // Hybrid models: a job on a model picked here (the sidecar sends these; active is the one a heavy job is on right now).
      hybrid: { on: true, jobs: [
        { kind: 'code', label: $t('Coding and commands'), value: '' },
        { kind: 'computer', label: $t('Computer use'), value: 'anthropic:claude-sonnet-5' },
        { kind: 'web', label: $t('Web research'), value: '' },
        { kind: 'draw', label: $t('Drawing'), value: '' },
        { kind: 'agents', label: $t('Background agents'), value: '' } ], active: '' },
      // Subagents: Scout has its own model, Builder follows hybrid's coding model (none set here, so it is off the crew).
      subagents: { on: true, delegate: 'auto', crew: [
        { id: 'scout', label: $t('Scout'), hint: $t('Web research.'), value: 'gemini:gemini-3.8-flash', via: 'own', uses: 'gemini:gemini-3.8-flash' },
        { id: 'builder', label: $t('Builder'), hint: $t('Code, pages and scripts.'), value: '', via: 'hybrid', uses: 'anthropic:claude-sonnet-5' },
        { id: 'writer', label: $t('Writer'), hint: $t('Documents, slides and copy.'), value: '', via: '', uses: '' } ] },
      // If a limit is reached: backups 1 and 2 (the Gemini model is free while Claude is at its limit, so it's in use).
      fallbacks: { on: true, slots: ['gemini:gemini-3.8-flash', ''], limited: [{ label: 'Claude', until: at + 40 * 60e3 }], using: 'gemini:gemini-3.8-flash' },
      // Effort per slot: '' is automatic (low); computer use is set to High, and backup 1 (Gemini, which only thinks at High) too.
      efforts: { default: '', computer: 'high', code: '', agents: '', draw: '', web: '', backup1: 'high', backup2: '' },
      voice: { on: !q.has('voiceoff'), paused: q.has('paused'), autoPause: 10, autoPauseChoices: [0, 5, 10, 30], pauseKeys: 'Control + Option + M', keys: 'Control + Option', ready: true, mac: true, lang: 'auto', langOnline: null, studioSpeak: 'short', mute: true, autoListen: q.has('listen'), listenEvery: false, listenSecs: 8, listenChoices: [3, 5, 8, 10, 15], mics: [{ id: 'BuiltIn', name: 'MacBook Pro Microphone' }, { id: 'airpods', name: 'AirPods Pro' }], mic: '', micAuto: 'MacBook Pro Microphone', wake: !q.has('nowake'), wakeWord: false, wakeName: 'Balu', download: null }, askKeys: '⌥⌘', brief: { on: true, todoist: false, canTodoist: true }, focus: { until: null, task: '', list: ['YouTube', 'Reddit', 'X', 'Steam', 'Netflix'], custom: false }, sync: { dir: '', at: null, error: null, paused: false }, secondBrain: { saved: null, using: null, missing: false, found: [], home: '/Users/you' }, shortcuts: { talk: { value: 'control+option', pairs: [['control+option', 'Control+Option'], ['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] }, keys: [{ id: 'summon', words: 'Control+Option+S' }, { id: 'snap', words: 'Control+Option+A' }, { id: 'list', words: 'Control+Option+L' }, { id: 'pause', words: 'Control+Option+M' }], highlight: { value: 'control+command', words: 'Control+Command', note: $t`Hold ${'Control+Command'} and circle part of the screen.` } }, writeKeys: { value: 'option+command', pairs: [['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] },
      sound: true, notch: q.has('notch') || q.has('capsule') ? 'drop' : 'off', notchReal: q.has('notch'), gameMode: true,
      // ?allow: file edits and commands on (?allow=skip: Skip Allow prompts too).
      actions: q.has('allow'), skipAllow: q.get('allow') === 'skip', login: { on: true },
      // ?updates=on: the update button at the foot of the sidebar (without it: manual updates).
      update: { on: q.get('updates') === 'on', available: q.has('update') && q.get('update') !== 'failed' ? '1.0.1' : null, installing: false, checking: false, result: null },
      intro: false,
      // The guided tour: ?tour=welcome or ?tour=update shows the opening card, ?resume (or ?resume=<step>) offers to go on from a step, ?tournew has 2 new items.
      tour: { active: false, stepId: null, resumeStep: q.has('resume') ? q.get('resume') || 'geral-permitir' : null, seen: [], offer: q.get('tour') || null, newCount: q.has('tournew') ? 2 : 0, lang: JARVIS_I18N.lang === 'en' ? 'en' : 'pt',
        conds: { snap: true, circle: true, hotkeys: !q.has('nokeys'), wake: false, hands: true, notLite: true, bridge: false, updater: q.get('updates') === 'on', live: false, claude: true, facts: true, chats: true, flows: true, flowResult: true },
        keys: { talk: 'Control + Option', write: 'Option + Command', ask: 'Option + Command', list: 'Control + Option + L', snap: 'Control + Option + A', pause: 'Control + Option + M', summon: 'Control + Option + S', circle: 'Control + Command' }, platform: 'mac', hint: false },
    };
    if (q.has('busy')) Object.assign(s, { busy: true, work: { state: 'busy', text: $t('Reading notes.md') } });
    if (q.has('empty')) Object.assign(s, { recent: [], facts: [], commitments: [], jobs: [], skills: [], connections: [], usage: null });
    if (q.has('many')) {
      const things = [$t('Prefers short answers'), $t('Drinks oat flat whites'), $t('Works late on Thursdays'), $t('Has a cat called Miso'), $t('Training for a 10k in March'), $t('Learning Japanese'), $t('Uses Figma for design'), $t('Ships on Fridays'), $t('Allergic to peanuts'), $t('Sister is called Ana')];
      s.facts = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}`, text: `${things[i % things.length]}${i >= things.length ? ` (${Math.floor(i / things.length) + 1})` : ''}` }));
      s.commitments = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, text: $t`Follow up on item ${i + 1}`, when: $t('Fri 7 Nov, 10:00'), overdue: i < 2 }));
      s.recent = Array.from({ length: 30 }, (_, i) => ({ ...s.recent[i % s.recent.length], at: at - i * 70e3 }));
    }
    // ?problem: an error was shown earlier (General's Help gets Copy last error). ?note=bad: a failed save, with Copy details.
    // ?update=failed: the last check for updates failed (the button's tooltip says why); ?installing: one is going in.
    if (q.has('problem') || q.get('note') === 'bad') s.problem = { code: 'E30', at };
    if (q.get('note') === 'bad') setTimeout(() => window.__panel({ kind: 'note', text: $t("That key didn't save (E30). Try again."), bad: true, copy: true }), 400);
    if (q.get('update') === 'failed') s.update.result = { ok: false, code: 'E44', error: $t("Couldn't check for updates. Check your internet.") };
    if (q.has('checking')) s.update.checking = true;
    if (q.has('installing')) Object.assign(s.update, { available: '1.0.1', installing: true });
    // ?studio: VoiceStudio is the voice provider (?studio=off: it isn't running; ?studio=engine: its engine isn't ready; ?studio=empty: no saved voices).
    const STUDIO = {
      on: { ok: true, engine: 'OmniVoice', voices: [{ id: 'a642d572', name: 'Ben' }, { id: 'fa08aff1', name: 'British · Female · Young Adult · High' }], voice: 'fa08aff1' },
      empty: { ok: true, engine: 'KittenTTS', voices: [], voice: null },
      off: { ok: false, reason: 'offline', message: $t('Run VoiceStudio first.') },
      engine: { ok: false, reason: 'engine', message: $t("VoiceStudio's voice engine isn't ready (CosyVoice): not installed. Pick or install an engine in VoiceStudio, then press Check again.") },
    };
    if (q.has('studio')) Object.assign(s, { tts: 'voicestudio', studio: STUDIO[q.get('studio')] ?? STUDIO.on });
    // ?eleven: ElevenLabs is the voice provider, its key saved (?eleven=nokey, loading, empty, or why it can't speak: key, permission, hidden, standard, paid, credit, busy, network).
    const ELEVEN_WHY = {
      key: $t`That key didn't work. Copy it again from ${'elevenlabs.io'} and retry.`, permission: $t('The key is valid but is not allowed to speak. On the ElevenLabs site, turn on Text to Speech for this key and try again.'),
      hidden: $t('The key works but does not let me see your voices. I will use a default voice.'), empty: $t('No voices in your account. Add one on the ElevenLabs site.'), paid: $t('This voice needs a paid ElevenLabs plan. Pick another.'),
      standard: $t('ElevenLabs does not let your account use my default voice, so I keep answering in writing. On their site, turn on Voices for this key, then pick one of your voices here.'),
      credit: $t('Your ElevenLabs credit ran out. I keep answering in writing.'), busy: $t('ElevenLabs got too many requests just now. Try again in a moment.'), network: $t('With no internet, I have no voice. I keep answering in writing.'),
    };
    const elevenDemo = (why) => ({ loading: why === 'loading', voices: ['loading', 'empty', 'hidden', 'standard'].includes(why) ? [] : [{ id: 'v1', name: 'Marina' }, { id: 'v2', name: 'Caio' }], voice: ['loading', 'empty', 'hidden', 'standard'].includes(why) ? null : 'v1', why: ELEVEN_WHY[why] ? why : null, note: ELEVEN_WHY[why] ?? '' });
    if (q.has('eleven')) Object.assign(s, { tts: 'elevenlabs', elevenlabsKey: q.get('eleven') !== 'nokey', eleven: elevenDemo(q.get('eleven')) });
    // ?teach=claude, lite, screen or accessibility: what Teach me still needs.
    if (q.has('teach')) { const t = q.get('teach'); s.tour.conds.claude = t !== 'claude'; if (t === 'lite') s.lite = true; else if (t !== 'claude') s.teachNeeds = t; }
    // ?noai: nothing connected. ?signedout: the main AI's account is gone. ?limit: the main AI is at its limit. ?perms=mic,screen: what the Mac refused.
    if (q.has('noai')) { s.providers.forEach((p) => { p.on = false; p.signedIn = false; }); s.model = null; }
    if (q.has('signedout')) Object.assign(s.providers[0], { on: false, signedIn: false });
    if (q.has('limit')) { s.atLimit = $t("This AI's limit for the day ran out. Use another one."); s.fallbacks.on = false; }
    if (q.get('perms')) s.permsMissing = q.get('perms').split(',');
    if (q.has('gone')) { s.voice.gone = true; s.status = { state: 'off', since: at }; }
    if (q.has('live')) s.voiceMode = 'live';
    if (q.has('extrasoff')) s.hybrid.on = s.subagents.on = s.fallbacks.on = false;
    if (q.has('fishfree')) s.fishFree = true;
    if (q.has('uptodate')) s.update.result = { ok: true, at: Date.now() + 60e3 };
    // ?v=0.1.36&from=0.1.35: What's new as it looks just after updating from one version to the other.
    if (q.get('v')) s.version = q.get('v');
    if (q.get('from')) s.whatsNewFrom = q.get('from');
    if (q.get('tab')) setTimeout(() => { if (q.get('mtab')) ui.mtab = q.get('mtab'); if (q.get('atab')) ui.tabs.abilities = q.get('atab'); show(q.get('tab')); }, 0);
    setTimeout(() => window.__panel({ kind: 'state', state: s }), 0);
    return async (cmd, args) => {
      if (cmd === 'pick_folder') return '/Users/you/Documents/Notes';
      if (cmd !== 'sidecar_send') return null;
      console.log('[preview] would send', JSON.stringify(args.msg));
      // A look change comes back as new state, as from the sidecar, so Jarvis's reaction can be seen.
      if (args.msg?.type === 'copy_problem' || String(args.msg?.id).startsWith('mcp:details:')) setTimeout(() => window.__panel({ kind: 'copied', which: 'problem', ok: q.get('copy') !== 'fail' }), 150);
      const id = args.msg?.id ?? '';
      if (id.startsWith('size:')) { s.size = id.slice(5); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('tts:')) { s.tts = id.slice(4); s.studio = s.tts === 'voicestudio' ? STUDIO[q.get('studio')] ?? STUDIO.on : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('elevenvoice:') && s.eleven) { s.eleven.voice = id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('studiovoice:') && s.studio) { s.studio.voice = id.slice(12) === 'default' ? null : id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'secondbrainclear') { s.secondBrain = { saved: null, using: null, missing: false, found: [] }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // The Second brain page's checks and saves, answered with sample results (everything there, or to be made).
      const sbm = args.msg;
      if (sbm?.type === 'secondbrain' && sbm.op === 'check') {
        const status = Object.fromEntries(Object.entries(sbm.form).map(([k, v]) => [k, v ? { path: v, status: sbm.mode === 'create' ? 'will create' : 'found' } : { path: '', status: 'unset' }]));
        const r = sbm.form.root, found = r && sbm.mode !== 'create' ? { raw: `${r}/_raw`, context: `${r}/_context`, research: '', projects: `${r}/projects`, agents: `${r}/.agents` } : {};
        setTimeout(() => window.__panel({ kind: 'brain', op: 'check', seq: sbm.seq, status, found }), 80);
      }
      if (sbm?.type === 'secondbrain' && (sbm.op === 'save' || sbm.op === 'create')) {
        s.secondBrain = { saved: { ...sbm.form }, using: { ...sbm.form }, missing: false, found: [$t('original documents'), $t('summaries'), $t('projects'), $t('skills')] };
        setTimeout(() => window.__panel({ kind: 'state', state: s }), 120);
      }
      // The tour's messages, kept as the sidecar would: where it is, and closed with the opening card gone.
      const tm = args.msg;
      if (tm?.type === 'tour' && tm.action === 'start') Object.assign(s.tour, { active: true, stepId: tm.stepId, offer: null });
      if (tm?.type === 'tour' && tm.action === 'step') s.tour.stepId = tm.stepId;
      if (tm?.type === 'tour' && tm.action === 'seen') s.tour.seen.push(tm.menu);
      if (tm?.type === 'tour' && tm.action === 'close') { Object.assign(s.tour, { active: false, offer: null, resumeStep: tm.reason === 'done' ? null : s.tour.stepId, stepId: null, newCount: 0 }); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'actions') { s.actions = !s.actions; s.skipAllow &&= s.actions; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (/^skipallow(:on)?$/.test(id)) { s.skipAllow = id === 'skipallow:on'; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'lite') { s.lite = !s.lite; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'hybrid') { s.hybrid.on = !s.hybrid.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'subagents') { s.subagents.on = !s.subagents.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'micpause') { s.voice.paused = !s.voice.paused; s.status = { state: s.voice.paused ? 'paused' : 'listening', since: Date.now() }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'voice') { s.voice.on = !s.voice.on; s.status = { state: s.voice.on ? 'listening' : 'off', since: Date.now() }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      const mcp = /^mcp:(on|off|login):(.+)$/.exec(id), conn = mcp && s.connections.find((x) => x.name === mcp[2]);
      if (conn) { Object.assign(conn, mcp[1] === 'off' ? { enabled: false, state: 'off', toolCount: 0 } : { enabled: true, state: 'connected', toolCount: 9, error: null, expired: false }); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'backups') { s.fallbacks.on = !s.fallbacks.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('effort_')) { const at = id.indexOf(':'); s.efforts[id.slice(7, at)] = id.slice(at + 1); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && ['autolisten', 'listenevery'].includes(id)) { const k = id === 'autolisten' ? 'autoListen' : 'listenEvery'; s.voice[k] = !s.voice[k]; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('applang:')) { s.appLang = id.slice(8); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('speechlang:')) { s.voice.lang = id.slice(11); s.voice.langOnline = ['ar-SA', 'he-IL'].includes(s.voice.lang) ? true : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('listensecs:')) { s.voice.listenSecs = Number(id.slice(11)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // Removing a row (a skill, connection, job, fact or commitment) comes back as new state, as from the sidecar.
      const gone = [[/^skill:forget:(.+)$/, 'skills', (x, v) => x.slug === v], [/^mcp:remove:(.+)$/, 'connections', (x, v) => x.name === v], [/^job:remove:(.+)$/, 'jobs', (x, v) => x.id === v],
        [/^forget:(.+)$/, 'facts', (x, v) => x.id === v], [/^(?:done|drop):(.+)$/, 'commitments', (x, v) => x.id === v]].find(([re]) => re.test(id));
      if (id.startsWith('remember:')) { const f = { id: `f${Date.now()}`, text: id.slice(9) }; s.facts = [f, ...s.facts]; s.remember = { what: 'saved', id: f.id, line: $t('Saved: “{0}”.', f.text), at: Date.now(), undo: true }; setTimeout(() => window.__panel({ kind: 'state', state: { ...s } }), 120); }
      if (id.startsWith('unsave:')) { s.facts = s.facts.filter((x) => x.id !== id.slice(7)); s.remember = { what: 'undone', line: $t('Undone. I did not keep it.'), at: Date.now() }; setTimeout(() => window.__panel({ kind: 'state', state: { ...s } }), 120); }
      if (gone) { const v = id.match(gone[0])[1]; s[gone[1]] = s[gone[1]].filter((x) => !gone[2](x, v)); setTimeout(() => window.__panel({ kind: 'state', state: s }), Number(q.get('lag') ?? 120)); }
      if (id.startsWith('look:')) { s.look = id.slice(5); s.name = s.looks.find(([v]) => v === s.look)?.[1] ?? s.name; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      return null;
    };
  }
})();
