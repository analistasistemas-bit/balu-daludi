// The big window (v2.0 dashboard), its base: the menu (Home, Conversation, History, Connections, Assistant and
// Collapse), the page in the middle and the "Live" column on every page (status, now, waiting for you, session log,
// Stop everything). The pages are placeholders for now; later parts fill them.
// The sidecar owns every value, as for the panel: it sends the whole state ({ kind: 'state', state }) through
// window.__dashboard, and this window sends its actions back through the same bridge (sidecar_send). Opened in a plain
// browser it shows a preview with sample data instead (?page=chat&lang=en&paused|controlling|voiceoff).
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
  };

  // The menu's pages, in order: its label and the one line saying what's coming there.
  const PAGES = {
    home: { label: $k('Home'), lead: $k('Your numbers and the last 14 days of use, by voice and by text, will show up here.') },
    chat: { label: $k('Conversation'), lead: $k('The conversation in large, with your speech transcribed and a card for each action, will show up here.') },
    history: { label: $k('History'), lead: $k('Your past conversations, with search, will show up here. They stay on this computer.') },
    connections: { label: $k('Connections'), lead: $k("Here you'll connect your apps with your own Composio key.") },
    assistant: { label: $k('Assistant'), lead: $k('Voice, language, personality and the greeting will be set here.') },
  };
  const q = new URLSearchParams(location.search);
  const startPage = q.get('page') ?? q.get('tab');
  let state = null, page = Object.hasOwn(PAGES, startPage) ? startPage : 'home';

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
    for (const b of nav.querySelectorAll('.navi')) { if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    drawPage();
  }
  function drawPage() {
    const p = PAGES[page];
    $('center').replaceChildren(el('section', { className: 'page', id: `page-${page}`, 'aria-labelledby': 'page-title' },
      el('h1', { className: 'page-title', id: 'page-title', textContent: $t(p.label) }),
      el('p', { className: 'page-lead', textContent: $t(p.lead) }),
      el('div', { className: 'soon', 'aria-hidden': 'true' }, el('span', { className: 'soon-mark', textContent: $t('Coming soon') }))));
  }

  // ---------------------------------------------------------------- the "Live" column
  const box = (id, title, empty) => $(id).replaceChildren(el('h3', { id: `h-${id.slice(4)}`, textContent: $t(title) }), el('p', { className: 'empty', textContent: $t(empty) }));
  function drawLive() {
    $('live-title').textContent = $t('Live§dashboard');
    box('box-now', $k('Now§live'), $k('Nothing going on right now.'));
    // Each one will be a review card (../jarvis/review-card.js), with Approve and Don't.
    box('box-wait', $k('Waiting for you'), $k('Nothing waiting for your approval.'));
    box('box-log', $k('Session log'), $k('No actions in this session yet.'));
    $('stop').replaceChildren(el('span', { className: 'sq', 'aria-hidden': 'true' }), el('span', { textContent: $t('Stop everything') }));
    $('stop-why').textContent = $t('Cancels the current action, empties the queue and pauses listening.');
    drawStatus();
  }
  const drawStatus = () => window.BaluLive?.renderStatus($('live-status'), state?.status, $t);
  $('stop').addEventListener('click', () => send(STOP_ALL));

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
    drawMenu(); drawPage(); drawLive();
  }
  // From the sidecar: the whole state. A language change redraws every text in place (no reload: nothing is lost).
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
  };
  drawAll();
  send({ type: 'dashboard', action: 'open' });

  // ---------------------------------------------------------------- browser preview
  // Sample data, like the panel's preview: ?paused, ?controlling or ?voiceoff for the other statuses, ?look=hexa.
  function preview() {
    const p = new URLSearchParams(location.search);
    const s = {
      version: '2.0.0', name: 'Balu', look: p.get('look') ?? 'jarvis', appLang: p.get('lang') ?? JARVIS_I18N.lang,
      status: { state: p.has('controlling') ? 'controlling' : p.has('paused') ? 'paused' : p.has('voiceoff') ? 'off' : 'listening', ...(p.has('paused') ? { reason: 'silence' } : {}), since: Date.now() },
    };
    const push = (ms = 0) => setTimeout(() => window.__dashboard({ kind: 'state', state: { ...s } }), ms);
    window.__sent = [];
    push();
    return async (cmd, args) => {
      if (cmd !== 'sidecar_send') return null;
      window.__sent.push(args.msg);
      console.log('[preview] would send', JSON.stringify(args.msg));
      if (args.msg.type === 'stop_all') { s.status = { state: 'paused', reason: 'stop', since: Date.now() }; push(120); }
      return null;
    };
  }
})();
