// Tauri host bridge. The shell calls __jarvisPtr(x, y) with the real cursor each frame and
// __jarvisHost(msg) with messages from the sidekick's brain (the gg-agent sidecar).
// The page answers through set_hot (click-through; set_hit_rects on Linux), set_typing (keyboard focus) and sidecar_send.
// A no-op outside Tauri.
(() => {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return;
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const typing = (on) => invoke('set_typing', { on }).catch(() => {});
  // Drawings (ink.js) talk to the sidecar (started, waits done, buttons, closed cards) and arm the shell's click watch.
  if (Jarvis.ink) { Jarvis.ink.send = send; Jarvis.ink.invoke = (cmd, args) => invoke(cmd, args).catch(() => {}); }
  // The voice player says when no sound comes out, for the log.
  if (Jarvis.voiceOut) Jarvis.voiceOut.report = (e) => send({ type: 'player', ...e });
  // The agents' corner (agent-home.js): Stop, Allow, file tiles and Open folder go to the sidecar.
  if (Jarvis.agentHome) Jarvis.agentHome.send = send;
  window.__jarvisClick = (x, y) => Jarvis.ink?.click(x, y);

  window.__jarvisSafe = (s) => Jarvis.setSafe?.(s);
  // macOS: the voice helper can draw the cursor-form sidekick while it just follows the cursor (agent.js nativeStep,
  // voice/buddy.swift). Not available (Windows, helper not running): the page keeps drawing it.
  let buddyOff = /Mac/.test(navigator.platform) ? 0 : Infinity;
  const buddyGone = (ms) => { buddyOff = performance.now() + ms; Jarvis.buddy.onEvent?.({ state: 'gone' }); };
  Jarvis.buddy = {
    onEvent: null,
    available: () => performance.now() > buddyOff,
    show: (msg) => invoke('buddy', { msg: { ...msg, on: true } }).then((ok) => { if (!ok) buddyGone(10000); }, () => buddyGone(60000)),
    hide: () => invoke('buddy', { msg: { on: false } }).catch(() => {}),
  };
  window.__jarvisBuddy = (m) => { Jarvis.wake?.(); Jarvis.buddy.onEvent?.(m); };
  // handsBusy: how many acts Jarvis has going in other apps (the chat's and agents' at once; they may take the real
  // cursor), so clicks always go through until the last one ends.
  let hot = null, cursor = null, handsBusy = 0;
  // Linux ("x11" or "wayland", set by the shell): clicks are let through by region instead (below).
  const LINUX = !!window.JARVIS_LINUX;
  const setHot = (h) => { if (!LINUX && h !== hot) { hot = h; invoke('set_hot', { hot: h }).catch(() => { hot = null; }); } };
  window.__jarvisPtr = (x, y, t) => {
    if (!window.Jarvis?.ptr) return;
    cursor = [x, y];
    Jarvis.ink?.ptr(x, y);
    Jarvis.askBar?.ptr(x, y);
    const h = Jarvis.ptr(x, y, t) || overReview(x, y) || overForgot(x, y) || over(rectOf(stripEl), x, y);
    setHot(h && !handsBusy && !Jarvis.game);
  };
  // The shell only sends the cursor when it moves, but what's under a resting cursor can change (an Allow button
  // grows into place there while a reply is spoken): look again a few times a second, or a click on it goes to the
  // app below until the mouse moves. Linux sends its click areas on a timer of its own (below).
  if (!LINUX) setInterval(() => { if (cursor && window.Jarvis?.ptr) setHot((Jarvis.ptr(cursor[0], cursor[1]) || overReview(cursor[0], cursor[1]) || overForgot(cursor[0], cursor[1]) || over(rectOf(stripEl), cursor[0], cursor[1])) && !handsBusy && !Jarvis.game); }, 120);
  // macOS: a fullscreen game is in front (fullscreen.rs). It holds the cursor, so every click is its own and the
  // Sidekick stops following the cursor (agent.js).
  window.__jarvisGame = (on) => { if (!window.Jarvis) return; Jarvis.game = !!on; if (on) setHot(false); };

  // Linux: click-through by region. On Wayland the cursor can't be followed over other apps, so instead of flipping
  // the whole window as the cursor comes and goes, the page says which rectangles take clicks (Jarvis, its
  // bubbles, cards and buttons) and the shell makes them the window's input shape. X11 sessions work the same way.
  if (LINUX) {
    let sent = '', sentAt = 0;
    setInterval(() => {
      if (!window.Jarvis?.hitTest) return;
      const rects = [];
      const grown = (r) => rects.push(Math.floor(r[0]) - 8, Math.floor(r[1]) - 8, Math.ceil(r[2]) + 16, Math.ceil(r[3]) + 16);
      for (const r of Jarvis.inkRects?.() ?? []) grown(r);
      const card = Jarvis.panelRect?.();
      if (card) grown(card);
      const bar = Jarvis.askBarRect?.();
      if (bar) grown(bar);
      for (const r of Jarvis.homeRects?.() ?? []) grown(r);
      const capsule = Jarvis.notchTakes?.() ? Jarvis.notchRect?.() : null;
      if (capsule) grown(capsule);
      const review = reviewRect();
      if (review) grown(review);
      const forgot = rectOf(forgotEl);
      if (forgot) grown(forgot);
      const line = rectOf(stripEl);
      if (line) grown(line);
      // Sampled a little past the canvas: hit areas can reach beyond what's drawn.
      const box = Jarvis.hitBox();
      if (box) rects.push(...Jarvis.hitRects(Jarvis.hitTest, [box[0] - 48, box[1] - 48, box[2] + 96, box[3] + 96]));
      const key = rects.join(','), now = performance.now();
      // Sent when it changes, and again every couple of seconds in case the window's shape was reset under it.
      if (key === sent && now - sentAt < 2000) return;
      sent = key; sentAt = now;
      invoke('set_hit_rects', { rects }).catch(() => { sent = ''; });
    }, 120);
  }

  let agent = null;
  const getAgent = () => (agent ??= Jarvis.tiles?.find((t) => t.creature?.agent)?.creature.agent ?? null);

  // ---------- typing: an input bubble, or the field beside the cursor ----------
  // The bubble (API keys, Approve/Decline, the area follow-up): a real (invisible) input collects keys, so paste, IME
  // and key repeat all just work. Type to ask (m.bar) shows its own field beside the cursor instead (ask-bar.js).
  const field = document.createElement('input');
  Object.assign(field.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
  // Its name is its look's (the sidecar's LOOKS, then the older looks someone may still have picked).
  const NAMES = {
    jarvis: 'Balu', hexa: 'Hexa', anel: 'Anel', bit: 'Bit', tuba: 'Tuba', mangue: 'Mangue', orbita: 'Órbita', holo: 'Holo',
    glayos: 'GlayOS', ultren: 'Ultren', sarah: 'Sarah', adrian: 'Adrian', rita: 'Rita X',
  };
  field.setAttribute('aria-label', $t('Message for Balu'));
  field.autocomplete = 'off'; field.spellcheck = false;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(field));
  if (document.body) document.body.appendChild(field);

  let ask = null;
  const bar = Jarvis.askBar;
  const focusField = () => { typing(true); setTimeout(() => (ask?.bar ? bar.focus() : field.focus()), 30); ask?.h.focus(true); };
  // Enter sends and Esc closes, in the bubble's hidden input and in the field (where Shift+Enter adds a line).
  const askKey = (e, text, lines = false) => {
    if (e.key === 'Enter' && !e.isComposing && !(lines && e.shiftKey)) { e.preventDefault(); finishAsk(text); }
    else if (e.key === 'Escape') { e.preventDefault(); finishAsk(null); }
  };
  // ---------- a key that says yes ----------
  // A question may come up while they type (here, or in another app), and a key meant for that must never say yes, so no
  // letter does. Only Enter or Space, on a button picked with Tab or an arrow once the question has been in view for
  // YES_SEEN_MS without a break, with no typing for YES_QUIET_MS before and after it: the yes waits, and any key, or the
  // question going, drops it. In doubt nothing is answered: it stays open.
  const YES_SEEN_MS = 1500, YES_QUIET_MS = 700;
  const PICKS = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'Shift']); // moving between the buttons isn't typing
  let typedAt = -Infinity, quietTyping = false; // quietTyping: before the key being handled
  let yes = null; // the one waiting: { t, code, up }
  const dropYes = () => { if (yes) clearTimeout(yes.t); yes = null; };
  const inView = (q) => !!q.since && q.h.shown() && performance.now() - q.since >= YES_SEEN_MS;
  const yesSoon = (e) => {
    const mine = ask;
    yes = { code: e.code, up: false, t: setTimeout(() => { const up = yes?.up; yes = null; if (up && ask === mine && inView(mine)) finishAsk('yes'); }, YES_QUIET_MS) };
  };
  addEventListener('keydown', (e) => {
    const now = performance.now();
    dropYes();
    quietTyping = now - typedAt >= YES_QUIET_MS;
    if (PICKS.has(e.key)) return;
    typedAt = now;
    if (ask?.sel >= 0 && e.key !== 'Enter' && e.key !== ' ') { ask.sel = -1; ask.h.select(-1); } // typing: not that button after all
  }, true);
  addEventListener('keyup', (e) => { if (yes?.code === e.code) yes.up = true; }, true); // still held down: not a yes
  // via 'click': a mouse click on a review card's Approve, the only yes a review takes (sidekick.mjs onAnswer), sent
  // back with the card's nonce. via 'esc': a review refused with Esc, so its line in Recent can say so.
  const finishAsk = (text, via) => {
    if (!ask) return;
    const { id, h, label, nonce, quiet } = ask;
    const ask0 = ask;
    ask = null;
    dropYes(); clearInterval(ask0.watch);
    if (label != null) field.setAttribute('aria-label', label);
    field.blur(); field.value = '';
    if (!quiet) typing(false); // never asked for: this would take the keyboard from the app they're in
    h.close();
    if (id) send({ type: 'answer', id, text, ...(via ? { via } : {}), ...(nonce ? { nonce } : {}) });
    // A typed request: the capsule comes out now, not when the brain gets round to starting the turn.
    if (id && text && ask0?.bar && notchOn()) N().begin();
  };
  const openAsk = (m) => {
    const a = getAgent();
    if (!a) return;
    if (ask) finishAsk(null);
    hideDeclined();
    if (m.review && window.BaluLive?.renderReview) { openReview(m); return; }
    if (m.bar && bar && !m.mask && !m.choices) {
      // What it's saying stays up while you type: only what's sent interrupts it.
      ask = { id: m.id, bar: true, h: { close: () => bar.close(), focus() {} }, choices: null, sel: -1, label: null };
      bar.open({
        placeholder: m.prompt || m.placeholder || '', value: m.value || '', label: field.getAttribute('aria-label'), cursor, body: bodyNow,
        onKey: (e) => askKey(e, bar.value, true), onPress: focusField, onLeft: () => finishAsk(null),
      });
      focusField();
      return;
    }
    endTalk();
    field.value = '';
    field.type = m.mask ? 'password' : 'text';
    // The question goes in the placeholder, so the bubble reads "Paste your access key…" until you type.
    const question = m.prompt || m.placeholder || '';
    // A yes/no: the first button answers yes, any other button no. The field only takes keys then (N, Esc, Tab, arrows, Enter, Space).
    const choices = Array.isArray(m.choices) && m.choices.length ? m.choices.map(String) : null;
    // A notice (listening is paused, Live's two questions) whose bubble goes any other way (replaced, hidden) closes
    // too, as a no. clickOnly (listening is paused): no key says yes, only a click on its first button. quiet (it came
    // late, they may be typing in another app by now): it never asks for the keyboard, so it has none to give back.
    const clickOnly = !!m.clickOnly, quiet = !!m.quiet;
    const onGone = m.notice ? () => { if (h && ask?.h === h) finishAsk(null); } : undefined;
    let h = null;
    h = capR() && choices && !m.mask
      ? N().prompt(question, choices, (i) => finishAsk(i === 0 ? 'yes' : null), onGone, clickOnly)
      : a.prompt({ placeholder: question, mask: m.mask, onPress: quiet ? undefined : focusField, choices, onChoose: (i) => finishAsk(i === 0 ? 'yes' : null), onGone });
    ask = { id: m.id, h, choices, sel: -1, label: null, clickOnly, quiet, since: 0 };
    // Since when it's been in view (0: it isn't), for the keys that say yes.
    if (choices) { const q = ask; q.watch = setInterval(() => { q.since = h.shown() ? q.since || performance.now() : 0; }, 50); }
    if (choices) { ask.label = field.getAttribute('aria-label'); field.setAttribute('aria-label', clickOnly ? question : $t`${question} Use Tab and Enter to pick a button, or N to decline.`); }
    if (!quiet) focusField();
  };
  // The bubble draws the caret where the field has it, so moving back to fix a word shows where typing goes.
  const syncField = () => ask && !ask.bar && !ask.choices && ask.h.set(field.value, field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd);
  field.addEventListener('input', syncField);
  field.addEventListener('select', syncField);
  field.addEventListener('keyup', syncField);
  field.addEventListener('keydown', (e) => {
    if (!ask || ask.bar) return;
    // A review card: keys only ever say no (Esc or N). Enter, Space, Y or S never approve it: only a click does.
    if (ask.review) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      e.preventDefault();
      const key = e.key.toLowerCase();
      if (key === 'escape') declinedByEsc(); else if (key === 'n') finishAsk(null);
      return;
    }
    if (ask.choices) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      e.preventDefault();
      const n = ask.choices.length, key = e.key.toLowerCase();
      if (key === 'n' || key === 'escape') finishAsk(null);
      else if (ask.clickOnly || !inView(ask)) return;
      else if (key === 'tab' || key === 'arrowright' || key === 'arrowleft') {
        if (!quietTyping) return;
        const back = key === 'arrowleft' || (key === 'tab' && e.shiftKey);
        ask.sel = ask.sel < 0 ? (back ? n - 1 : 0) : (ask.sel + (back ? n - 1 : 1)) % n;
        ask.h.select(ask.sel);
      } else if ((key === 'enter' || key === ' ') && ask.sel > 0) finishAsk(null);
      else if ((key === 'enter' || key === ' ') && ask.sel === 0 && quietTyping && !e.repeat && !e.shiftKey) yesSoon(e);
      return;
    }
    setTimeout(syncField, 0); // arrows, Home and End move the caret without an input event
    askKey(e, field.value);
  });
  field.addEventListener('blur', () => { dropYes(); ask?.h.focus(false); }); // typing elsewhere now: those keys aren't seen here

  // ---------- the review card (review-card.js): a risky step's details before it happens ----------
  // Send, delete, pay and the other steps that need a yes show what exactly will happen, where, on what and the exact
  // text. Only a mouse click on Approve says yes; Decline, Esc, typing, talking or no answer in two minutes (the
  // sidecar's timer) say no. It stays where it opened (beside me, beside the cursor when I'm not showing, or under the
  // capsule) so it can be clicked, and I hold still beside it.
  const reviewEl = document.createElement('div');
  reviewEl.id = 'balu-review-card';
  reviewEl.hidden = true;
  reviewEl.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483001;';
  document.body.appendChild(reviewEl);
  const rectOf = (e) => {
    if (e.hidden) return null;
    const r = e.getBoundingClientRect();
    return r.width && r.height ? [r.left, r.top, r.width, r.height] : null;
  };
  const over = (r, x, y) => !!r && x >= r[0] - 6 && y >= r[1] - 6 && x <= r[0] + r[2] + 6 && y <= r[1] + r[3] + 6;
  const reviewRect = () => rectOf(reviewEl);
  // Where I am (or am heading), what I'm saying there (thinking dots don't count: they go as the card opens), or null
  // when I'm not on screen.
  function bodyNow() {
    const a = getAgent();
    if (!a?.visible) return null;
    const p = a.pos, s = a.station, b = a.bubble;
    return { ...(s?.moving && !s.byCursor && s.x != null ? { x: s.x, y: s.y } : { x: p.x, y: p.y }), r: p.r, say: b?.x && !b.closing && b.kind !== 'thought' ? [b.x.x, b.y.x, b.w.x, b.h.x] : null };
  }
  Jarvis.holdStill = () => !reviewEl.hidden || !!bar?.isOpen;
  setInterval(() => bar?.look?.(), 200); // I may come up while the field is open
  const overReview = (x, y) => over(reviewRect(), x, y);

  // ---------- forgotten, with Undo (review-card.js forgotNotices) ----------
  // The newest one only, at the bottom of the screen, for a while (it waits while the mouse is on it). The big window's
  // Conversation keeps every one for as long as Undo works.
  const FORGOT_MS = 30_000;
  const forgotEl = document.createElement('div');
  forgotEl.id = 'balu-forgot'; forgotEl.hidden = true;
  forgotEl.setAttribute('role', 'status');
  forgotEl.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:2147483000;max-width:min(520px,calc(100vw - 24px));';
  document.body.appendChild(forgotEl);
  const overForgot = (x, y) => over(rectOf(forgotEl), x, y);
  let forgotTimer = null, forgotSeen = null;
  function onForgot(m) {
    const last = window.BaluLive?.forgotNotices?.(m, $t, (type, id) => { send({ type, ...(id ? { id } : {}) }); forgotEl.hidden = true; }).at(-1);
    if (last?.id === forgotSeen?.id && last?.at === forgotSeen?.at) return;
    clearInterval(forgotTimer);
    // One that went away, with an older one left: nothing new to show.
    const fresh = last && last.at > (forgotSeen?.at ?? 0);
    if (fresh) forgotSeen = last;
    forgotEl.hidden = !fresh;
    forgotEl.replaceChildren(...(fresh ? [last.el] : []));
    if (!fresh) return;
    let until = Date.now() + (last.el.querySelector('button') ? FORGOT_MS : 6000);
    forgotTimer = setInterval(() => {
      if (cursor && overForgot(cursor[0], cursor[1])) until = Math.max(until, Date.now() + 4000);
      if (Date.now() > until) { clearInterval(forgotTimer); forgotEl.hidden = true; }
    }, 500);
  }
  // ---------- the app's own line, with up to two buttons (sidekick.mjs showStrip) ----------
  // Listening is back, a Live call or the voice stopped: at the bottom of the screen, above the notice there, so it
  // never takes the place of a reply or a question. No key: only a real click on a button acts. It goes with its ×, by
  // itself after a while (not under the mouse), or when the sidecar says so. choices empty: only the line.
  const tall = (el) => (el.hidden ? 0 : el.offsetHeight + 8);
  const STRIP_MS = 45_000, STRIP_LINE_MS = 10_000;
  const stripEl = document.createElement('div');
  stripEl.id = 'balu-strip'; stripEl.hidden = true;
  stripEl.setAttribute('role', 'status');
  stripEl.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:2147483000;width:max-content;max-width:min(560px,calc(100vw - 24px));box-sizing:border-box;padding:12px 14px;border-radius:12px;background:#11151A;color:#E6F1F0;border:1px solid rgba(0,194,168,0.55);font:400 14px/1.45 "Inter",system-ui,sans-serif;';
  const stripCss = document.createElement('style');
  stripCss.append(`#balu-strip>p{margin:0;padding-inline-end:26px;overflow-wrap:anywhere;text-align:start}#balu-strip>div{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#balu-strip button{appearance:none;cursor:pointer;border:1px solid #00F5C4;background:transparent;color:#00F5C4;border-radius:9px;padding:7px 13px;font:600 13px/1.2 "Inter",system-ui,sans-serif}#balu-strip button:hover{background:#00F5C4;color:#050505}
#balu-strip>button{position:absolute;top:7px;inset-inline-end:7px;width:26px;height:26px;padding:0;border-color:transparent;color:#E6F1F0;font-size:17px;line-height:1}`);
  document.body.appendChild(stripCss);
  document.body.appendChild(stripEl);
  let stripTimer = null, stripId = null;
  function hideStrip(answer, via) {
    clearInterval(stripTimer);
    const id = stripId; stripId = null; stripEl.hidden = true;
    if (id && answer !== undefined) send({ type: 'answer', id, text: answer, ...(via ? { via } : {}) });
  }
  function onStrip(m) {
    if (m.gone) { if (m.id === stripId) hideStrip(); return; }
    hideStrip();
    stripId = m.id;
    const button = (label, answer, name) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.tabIndex = -1;
      if (name) b.setAttribute('aria-label', name);
      b.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays where it is
      b.addEventListener('click', (e) => { if (e.isTrusted && e.detail > 0) hideStrip(answer, 'click'); });
      return b;
    };
    const p = document.createElement('p'), row = document.createElement('div'), choices = (m.choices ?? []).map(String);
    p.textContent = m.text; p.dir = 'auto';
    row.append(...choices.map((c, i) => button(c, i)));
    stripEl.replaceChildren(p, ...(choices.length ? [row] : []), button('×', null, $t('Close')));
    const place = () => {
      stripEl.style.bottom = `${72 + tall(forgotEl)}px`;
      const q = Jarvis.askBarRect?.(), b = stripEl.getBoundingClientRect(); // over the field where they type, never on it
      if (q && q[0] < b.right && q[0] + q[2] > b.left && q[1] < b.bottom && q[1] + q[3] > b.top) stripEl.style.bottom = `${innerHeight - q[1] + 8}px`;
    };
    stripEl.hidden = false; place();
    let until = Date.now() + (choices.length ? STRIP_MS : STRIP_LINE_MS);
    stripTimer = setInterval(() => {
      place();
      if (cursor && over(rectOf(stripEl), cursor[0], cursor[1])) until = Math.max(until, Date.now() + 4000);
      if (Date.now() > until) hideStrip(null);
    }, 250);
  }
  // A review refused with Esc says so for a moment: Esc is caught whatever app they're in, so it may not have been meant
  // for the card. Above the notice there, if one shows; clicks go through it, and the next question takes it away.
  const ESC_MS = 4000;
  const escEl = document.createElement('div');
  escEl.id = 'balu-declined'; escEl.hidden = true;
  escEl.setAttribute('role', 'status');
  escEl.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 14px;border-radius:12px;background:#11151A;color:#E6F1F0;border:1px solid rgba(0,194,168,0.55);font:400 13px/1.4 "Inter",system-ui,sans-serif;pointer-events:none;';
  document.body.appendChild(escEl);
  let escTimer = null;
  const hideDeclined = () => { clearTimeout(escTimer); escEl.hidden = true; };
  function declinedByEsc() {
    finishAsk(null, 'esc');
    clearTimeout(escTimer);
    escEl.textContent = $t('Declined with Esc');
    escEl.style.bottom = `${72 + tall(forgotEl) + tall(stripEl)}px`;
    escEl.hidden = false;
    escTimer = setTimeout(hideDeclined, ESC_MS);
  }
  // stay: it changed size (See all), so it's only kept inside the screen.
  function placeReview(stay = false) {
    const w = reviewEl.offsetWidth || 380, h = reviewEl.offsetHeight || 260;
    const r = Jarvis.notch?.active ? Jarvis.notch.rect?.() : null;
    const me = r ? null : bodyNow();
    // Inside the visible screen; a card taller than that takes the menu bar's and the Dock's room too.
    const S = Jarvis.safe ?? { top: 0, right: 0, bottom: 0, left: 0 }, B = { l: S.left + 12, t: S.top + 12, r: innerWidth - S.right - 12, b: innerHeight - S.bottom - 12 };
    if (h > B.b - B.t) { B.t = 12; B.b = innerHeight - 12; }
    const covers = (x, y) => me && x < me.x + me.r && x + w > me.x - me.r && y < me.y + me.r && y + h > me.y - me.r;
    let x, y;
    if (stay) { x = parseFloat(reviewEl.style.left); y = parseFloat(reviewEl.style.top); }
    else if (r) { x = r[0] + r[2] / 2 - w / 2; y = r[1] + r[3] + 12; }
    else if (me) { x = me.x + me.r + 12; y = me.y - me.r; }
    else if (cursor) { x = cursor[0] + 18; y = cursor[1] + 18; if (x + w > innerWidth - 12) x = cursor[0] - w - 18; if (y + h > innerHeight - 12) y = cursor[1] - h - 18; }
    else { x = innerWidth / 2 - w / 2; y = innerHeight / 3 - h / 2; }
    x = Math.max(12, Math.min(innerWidth - w - 12, x)); y = Math.max(12, Math.min(innerHeight - h - 12, y));
    if (me && (!stay || covers(x, y))) [x, y] = Jarvis.besidePlace?.(me, [w, h], B, me.say) ?? [x, y];
    reviewEl.style.left = `${Math.round(x)}px`;
    reviewEl.style.top = `${Math.round(y)}px`;
  }
  function openReview(m) {
    endTalk();
    const h = { close: () => { reviewEl.hidden = true; reviewEl.replaceChildren(); }, focus() {}, set() {}, select() {} };
    ask = { id: m.id, h, choices: null, review: true, sel: -1, label: null, nonce: typeof m.review.nonce === 'string' ? m.review.nonce : null };
    window.BaluLive.renderReview(reviewEl, m.review, $t, (yes, how) => { if (ask?.h !== h) return; if (!yes && how === 'esc') declinedByEsc(); else finishAsk(yes && how === 'click' ? 'yes' : null, how === 'click' ? 'click' : undefined); });
    placeReview();
    Jarvis.sfx?.play('remind');
    focusField();
  }
  addEventListener('resize', () => { if (!reviewEl.hidden) placeReview(); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!reviewEl.hidden) placeReview(true); }).observe(reviewEl);

  // ---------- agent events -> body language ----------
  let speech = null, thought = null, nextMood = null, listen = null, heard = null, responding = false;
  // waveTurn: a spoken question whose "thinking" shows as dots beside the cursor (macOS), so the Sidekick
  // shows no thought cloud of its own. research: this turn's answer broke down into points, so it goes on the card.
  let hearing = false; // a voice take is open (the mic is on), so Esc can cancel it
  let waveTurn = false, research = false, heardText = false, spoken = '', fromWeb = false, listenTake = 0;
  // agentish: they asked for an agent, so the agents' corner hatches one instead of the thought cloud.
  let agentish = false;
  // An answer that turns into points (or cites sources) reads better on the card than in a bubble.
  const LISTY = /\n\s*(?:[-*•]|\d+[.)])\s+\S|\n\s*(?:sources?|fontes?)\s*:/i;
  const panel = () => {
    const p = Jarvis.panel;
    if (p && !p.onLink) p.onLink = (url) => send({ type: 'open_link', url });
    return p;
  };
  // The card opens just past the cursor and the Sidekick beside it.
  const near = () => (cursor ? { cursor, buddy: getAgent()?.pos } : null);
  const webStatus = (anim) => (anim.variant === 'fetch' && anim.detail ? $t`Reading ${anim.detail}` : $t('Searching the web'));
  const jobs = [];
  let current = null;
  const MOODS = { hype: 'happy', wave: 'happy', upset: 'annoyed', remind: 'concerned', motivate: 'determined' };
  // Notch mode (notch.js): the turn plays in the capsule at the notch instead of beside the cursor.
  const notchOn = () => !!Jarvis.notch?.enabled;
  // One place per setting: in notch mode everything (state and replies) is in the capsule.
  const capR = notchOn;
  const N = () => Jarvis.notch;
  if (Jarvis.notch) Jarvis.notch._busy = () => responding;
  const toolWords = (anim) => {
    if (anim.tool === 'web') return webStatus(anim);
    const w = [anim.label, anim.detail].filter(Boolean).join(' ');
    return w ? w[0].toUpperCase() + w.slice(1) : $t('Working');
  };
  const endTalk = () => { speech?.end(); thought?.end(); speech = thought = null; };
  // Auto-listen: a spoken question answered with a question. Once the bubble has typed it out and the voice has said
  // it, and a short pause, the mic opens hands-free. Anything the user does first drops it.
  let autoListen = null;
  const dropAutoListen = () => { if (autoListen) { clearInterval(autoListen.t); autoListen = null; } };
  function waitThenListen(l) {
    dropAutoListen();
    const t0 = Date.now(), me = { quietAt: 0 };
    me.t = setInterval(() => {
      if (autoListen !== me) return;
      if (Date.now() - t0 > 90_000 || ask) return dropAutoListen();
      const done = !getAgent()?.typing() && (Jarvis.voiceOut ? Jarvis.voiceOut.finished(l.speech) : true);
      if (!done) { me.quietAt = 0; return; }
      me.quietAt ||= Date.now();
      if (Date.now() - me.quietAt < 400) return;
      dropAutoListen();
      send({ type: 'auto_listen', turn: l.turn });
    }, 100);
    autoListen = me;
  }

  // Wake word: once a reply has been typed out and said, the sidecar may listen for "Hey Jarvis" again.
  let saidWatch = null;
  function reportSaid(rid) {
    clearInterval(saidWatch);
    const t0 = Date.now();
    saidWatch = setInterval(() => {
      const done = !getAgent()?.typing() && (Jarvis.voiceOut ? Jarvis.voiceOut.finished(rid) : true);
      if (!done && Date.now() - t0 < 90_000) return;
      clearInterval(saidWatch); saidWatch = null;
      send({ type: 'reply_said' });
    }, 200);
  }

  async function playTools() {
    if (current) return;
    while (jobs.length) {
      // Falling behind (lots of quick parallel calls): skip ones that already finished.
      while (jobs.length > 2 && jobs[0].result !== undefined) jobs.shift();
      const job = jobs.shift(), a = getAgent();
      if (!a) break;
      current = job;
      job.h = a.tool(job.anim.tool, { variant: job.anim.variant, label: job.anim.label, detail: job.anim.detail, live: true, rect: job.target, rectName: job.targetName });
      if (job.image) job.h.state.image = job.image;
      if (job.result !== undefined) job.h.done(!job.result);
      await job.h.closed;
      current = null;
    }
    // Every queued tool has finished but the turn is still going: keep a quiet thinking tag up until the next thing.
    if (responding && !notchOn() && !speech && !thought && !listen?.open && !research && !agentish && !Jarvis.ink?.playing) {
      thought = getAgent()?.think('', { stream: true, quiet: true }) ?? null;
    }
  }
  const settle = (id, isError) => {
    const job = current?.id === id ? current : jobs.find((j) => j.id === id);
    if (!job) return;
    job.result = isError;
    job.h?.done(!isError);
  };

  // While a drawing plays, the rest of the answer (its last line, the end of the turn) waits for it, so the reply's
  // bubble doesn't ride along on the drawing cursor. Drawings themselves, and a new request or an error, never wait.
  let deferred = null;
  const PASS = new Set(['draw', 'ink_clear', 'ink_stale', 'start', 'error', 'tool_target', 'tool_image', 'list_items']);
  function onAgent(e) {
    if (e.type === 'start' || e.type === 'error') flushDeferred();
    // Notch mode: the words and the end of the turn go to the capsule, never held behind a drawing.
    if (capR() && (e.type === 'text' || e.type === 'done') && !deferred) { agentEvent(e); return; }
    if (deferred && !PASS.has(e.type)) { deferred.push(e); return; }
    if (!PASS.has(e.type) && ['text', 'done', 'emote', 'trail'].includes(e.type) && Jarvis.ink?.playing) {
      deferred = [e];
      // Never held for good, even if a drawing gets stuck.
      Promise.race([Jarvis.ink.whenIdle(), new Promise((r) => setTimeout(r, 150_000))]).then(flushDeferred);
      return;
    }
    agentEvent(e);
  }
  function flushDeferred() { const q = deferred; deferred = null; for (const e of q ?? []) agentEvent(e); }
  function agentEvent(e) {
    const a = getAgent();
    if (!a) return;
    switch (e.type) {
      case 'start':
        dropAutoListen();
        // A new request: no tool of an earlier one is still running, whatever was missed (a cut-off call). Its tag
        // ends instead of staying up, with this request's tags queued behind it.
        for (const j of [current, ...jobs]) if (j && j.result === undefined) { j.result = false; j.h?.done(true); }
        // Nor is it still working in another app, even if that work's end was missed.
        a.hand?.end();
        responding = true;
        a.working?.(true);
        Jarvis.voiceOut?.warm?.();
        heard = null;
        research = false; fromWeb = false; spoken = '';
        agentish = !!e.agentish;
        if (agentish) {
          const p = a.visible ? [a.pos.x, a.pos.y - a.pos.r - 28] : cursor ? [cursor[0] + 30, cursor[1] + 26] : [innerWidth / 2, innerHeight / 3];
          Jarvis.agentHome?.hatch(p);
        } else if (notchOn()) N().begin();
        else if (!listen?.open && !waveTurn) thought = a.think('', { stream: true });
        break;
      case 'thinking':
        if (notchOn()) { if (!research && !agentish) N().think(e.text); break; }
        if (speech || listen?.open || research || agentish || (waveTurn && !a.visible)) break;
        if (!thought) thought = a.think('', { stream: true, quiet: true });
        thought.append(e.text);
        break;
      case 'text': {
        if (listen?.open) break;
        if (research) {
          if (research === 'looking') { research = 'writing'; panel()?.status($t('Writing it up')); }
          panel()?.append(e.text);
          break;
        }
        if (capR()) {
          // An answer that turns into points moves to the card, as it does from the bubble.
          if (LISTY.test(spoken + e.text)) {
            const so = (spoken + e.text).replace(/^\s+/, '');
            spoken = ''; research = 'writing';
            N().reset(); N().tool($t('Writing it up'));
            panel()?.open({ status: $t('Writing it up'), near: near() }).append(so);
            break;
          }
          nextMood = null;
          spoken += e.text;
          N().text(e.text);
          break;
        }
        if (speech && LISTY.test(spoken + e.text)) {
          // Move what's been said so far onto the card and carry on there.
          const so = (spoken + e.text).replace(/^\s+/, '');
          speech.end(); a.hush(); speech = null; spoken = '';
          research = 'writing';
          panel()?.open({ status: $t('Writing it up'), near: near() }).append(so);
          break;
        }
        let text = e.text;
        if (!speech) {
          // A fresh bubble never starts with the space that joins a follow-up turn.
          text = text.replace(/^\s+/, '');
          if (!text) break;
          // say() morphs an open thought cloud into the speech bubble, so drop the thought handle.
          thought = null;
          speech = a.say('', { stream: true, mood: nextMood });
          nextMood = null;
        }
        speech.append(text);
        spoken += text;
        break;
      }
      case 'tool':
        if (listen?.open) break;
        // Tools with nothing to show (listing commitments) don't interrupt the bubble.
        if (!e.anim) break;
        if (notchOn()) {
          if (e.anim.tool === 'web') { fromWeb = true; if (research) { research = 'looking'; panel()?.status(webStatus(e.anim)); break; } }
          N().tool(toolWords(e.anim));
          break;
        }
        endTalk();
        // The web: just the task tag ("searching the web"), and the answer is said in the bubble. The card is for an
        // answer that breaks down into points (LISTY), not every lookup; one already open this turn says what it checks.
        if (e.anim.tool === 'web') {
          fromWeb = true;
          if (research) { research = 'looking'; panel()?.status(webStatus(e.anim)); break; }
        }
        jobs.push({ id: e.id, anim: e.anim }); playTools();
        break;
      case 'tool_end':
        settle(e.id, e.isError);
        break;
      // A drawing's next segment (beats with their places already on screen), or clearing what's drawn.
      case 'draw':
        endTalk();
        if (notchOn()) N().yieldTo($t('Showing you'));
        Jarvis.ink?.play(e);
        break;
      case 'ink_clear': Jarvis.ink?.clear(e); break;
      case 'ink_stale': Jarvis.ink?.stale(); break;
      // A drawn list's items after the user added or edited one on the card.
      case 'list_items': Jarvis.ink?.listItems?.(e.part, e.items); break;
      case 'tool_target': {
        // The real window being captured, in global screen points → this overlay's coordinates.
        const job = current?.id === e.id ? current : jobs.find((j) => j.id === e.id);
        if (!job || !e.window?.bounds) break;
        const [x, y, w, h] = e.window.bounds, o = Jarvis.origin ?? { x: 0, y: 0 };
        const rect = [x - o.x, y - o.y, x - o.x + w, y - o.y + h];
        job.target = rect; job.targetName = e.window.app;
        job.h?.target(rect, e.window.app);
        break;
      }
      case 'tool_image': {
        // The shot it actually took: the screenshot prints it into its frame and onto the photo it carries back.
        const job = current?.id === e.id ? current : jobs.find((j) => j.id === e.id);
        if (!job || !e.src) break;
        const img = new Image();
        img.onload = () => { job.image = img; if (job.h?.state) job.h.state.image = img; };
        img.src = e.src;
        break;
      }
      // The parts of a "do this, then that" request, ticking off.
      case 'trail': a.cards?.trail(e); break;
      case 'emote':
        nextMood = MOODS[e.action] ?? null;
        if (!capR()) a.act(e.action);
        break;
      case 'done':
        responding = false;
        a.working?.(false);
        if (agentish) { agentish = false; Jarvis.agentHome?.hatchOff(); }
        if (research) panel()?.end(fromWeb ? $t('From the web') : $t('Answer'));
        research = waveTurn = false;
        endTalk();
        if (notchOn()) N().done({ speech: e.speech });
        if (e.listen) waitThenListen(e.listen);
        reportSaid(e.speech);
        break;
      case 'error':
        dropAutoListen();
        responding = false;
        a.working?.(false);
        if (agentish) { agentish = false; Jarvis.agentHome?.hatchOff(); }
        if (research) panel()?.fail(e.message);
        research = waveTurn = false;
        endTalk();
        reportSaid(e.speech);
        for (const j of [current, ...jobs]) if (j && j.result === undefined) settle(j.id, true);
        if (capR()) N().fail(e.message);
        else if (notchOn()) N().close();
        else a.say(e.message, { mood: 'concerned', notice: true });
        break;
    }
  }

  // ---------- voice (⌃⌥) ----------
  function onVoice(m) {
    // Windows: the pen trail while the talk keys are held (pen.js).
    if (m.type === 'ink') { Jarvis.pen?.(m); return; }
    const a = getAgent();
    if (!a) return;
    if ((m.type === 'state' && m.state !== 'listening') || m.type === 'final') hearing = false;
    if (m.type === 'state' && m.state === 'listening') {
      hearing = true;
      dropAutoListen();
      if (ask) finishAsk(null);
      endTalk();
      heard = null;
      panel()?.close();
      listenTake++;
      // Notch mode: the capsule listens (the cursor pill is switched off then, voice/wave.swift).
      if (notchOn()) {
        waveTurn = false;
        thought?.end(); thought = null;
        if (a.visible) a.hide();
        N().listen();
        Jarvis.sfx?.play('listen');
        return;
      }
      // macOS: the listening shows as voice bars beside the cursor, so the sidekick steps away until it answers.
      if (m.wave) {
        waveTurn = true;
        thought?.end(); thought = null;
        if (a.visible) a.hide();
        Jarvis.sfx?.play('listen');
        return;
      }
      listen = a.listen({ placeholder: m.mode === 'handsfree' ? $t('Listening… tap again to send') : $t('Listening…') });
    } else if (m.type === 'partial') { listen?.set(m.text); if (notchOn()) N().heard(m.text); }
    else if (m.type === 'level') { listen?.level(m.v); if (notchOn()) N().level(m.v); }
    else if (m.type === 'state' && m.state === 'processing') listen?.processing();
    else if (m.type === 'final') {
      heardText = true;
      if (notchOn()) { N().heard(m.text); N().think(); }
      // Keep what was heard on screen until the agent starts thinking.
      if (listen) { listen.set(m.text).processing(); heard = listen; listen = null; }
      Jarvis.sfx?.play('heard');
    } else if (m.type === 'state' && m.state === 'idle') {
      // Nothing was heard (or it was cancelled): no answer is coming for that talk.
      // Why (a mic without sound) may have been said just before: that line stays up to be read.
      if (m.cancelled || !heardText) { waveTurn = false; if (notchOn() && !responding && !N().telling) N().close(); }
      // Heard, but no turn ever started (or it never ended): don't leave 'Thinking' up for good.
      // Only for this take: a newer one (talking again within the 20 s) keeps its capsule.
      else if (notchOn()) { const take = listenTake; setTimeout(() => { if (take === listenTake && !responding && Jarvis.notch?.active) N().close(); }, 20000); }
      heardText = false;
      listen?.close(); listen = null;
      if (heard) { const h = heard; setTimeout(() => { if (heard === h) { h.close(); heard = null; } }, 4000); }
    }
  }

  // ---------- Live mode (a Gemini Live call) ----------
  // The call has its own listening bubble, never the voice helper's listening state, so an Allow that's open stays
  // open (in Classic, starting to talk closes it as a no). Her words come through the agent stream, as in Classic.
  // The bubble opens when the call does and again when they speak; between turns her reply stays up.
  // liveOn: a call is open or being made (Esc hangs it up, so Esc is held meanwhile).
  let liveHint = null, liveFresh = false, liveOn = false; // fresh: the bubble still says Connecting
  function onLive(m) {
    const a = getAgent();
    if (m.state) liveOn = m.state !== 'closed';
    if (m.turn) { liveFresh = false; if (!notchOn()) { listen?.close(); listen = null; } return; }
    if (m.state === 'closed') { liveFresh = false; listen?.close(); listen = null; if (notchOn() && !responding) N().close(); return; }
    if (m.hint) liveHint = m.hint;
    const open = () => { if (!listen && !ask) { endTalk(); listen = a.listen({ placeholder: liveHint ?? $t('Live · Listening…') }); } };
    if (m.heard != null) { liveFresh = false; if (notchOn()) N().heard(m.heard); else { open(); listen?.set(m.heard); } return; }
    if (m.state === 'connecting' || (m.state === 'listening' && liveFresh)) {
      liveFresh = m.state === 'connecting';
      if (notchOn()) { N().listen(); if (m.hello) N().heard(m.hello); return; }
      listen?.close(); listen = null; open();
    } else if (m.state === 'thinking') { if (notchOn()) N().think(); else listen?.processing(); }
  }

  // Moved to the screen the cursor is on: drop the sidekick from its old spot and hold messages until
  // the page has its new size and the cursor's new position, so it appears right beside the cursor.
  let held = null;
  const flush = () => {
    if (!held) return;
    const q = held.q; clearTimeout(held.t); held = null;
    dispatchEvent(new Event('resize')); // the screen's scale may differ even when its size doesn't
    for (const m of q) window.__jarvisHost(m);
  };
  window.__jarvisMoved = () => {
    dropAutoListen();
    const a = getAgent();
    if (ask) finishAsk(null);
    endTalk(); listen?.close(); listen = null;
    if (a?.visible) a.hide({ instant: true });
    Jarvis.notch?.close();
    if (held) return;
    held = { q: [], t: setTimeout(flush, 150) };
    addEventListener('resize', () => requestAnimationFrame(() => requestAnimationFrame(flush)), { once: true });
  };

  // ---------- live status (live-status.js) ----------
  // A small chip under me (or under the capsule): Listening, Paused, Controlling the Mac or Voice off. It shows for a
  // few seconds when the status changes, stays while I'm on screen and paused or off, and stays the whole time I'm
  // working the Mac or teaching (Me ensina; top of the screen when I'm not showing), so that's never a surprise. Clicks go through it.
  let liveStatus = null, liveFlashUntil = 0, liveRaf = 0;
  const liveChip = document.createElement('div');
  liveChip.id = 'balu-live-chip';
  liveChip.hidden = true;
  liveChip.setAttribute('aria-live', 'polite');
  liveChip.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;transform:translate(-50%,0);font-family:"Martian Mono",ui-monospace,monospace;';
  document.body.appendChild(liveChip);
  function placeLive() {
    liveRaf = 0;
    const s = liveStatus, a = getAgent();
    const want = !!s && (s.state === 'controlling' || s.teaching || performance.now() < liveFlashUntil || (!!a?.visible && s.state !== 'listening'));
    if (!want) { liveChip.hidden = true; return; }
    window.BaluLive?.renderStatus(liveChip, s, $t);
    const r = Jarvis.notch?.active ? Jarvis.notch.rect?.() : null;
    let x = innerWidth / 2, y = 14;
    if (a?.visible && !r) { const p = a.pos; x = p.x; y = p.y + (p.r || 24) + 10; }
    else if (r) { x = r[0] + r[2] / 2; y = r[1] + r[3] + 8; }
    x = Math.max(80, Math.min(innerWidth - 80, x)); y = Math.max(6, Math.min(innerHeight - 30, y));
    // Never over a card waiting for an answer (or the field): still under me if it only has to move over a little, else
    // under the card, above it or beside it.
    const hw = liveChip.offsetWidth / 2, h = liveChip.offsetHeight;
    for (const c of [reviewRect(), Jarvis.askBarRect?.()]) {
      if (!c || x + hw <= c[0] || x - hw >= c[0] + c[2] || y + h <= c[1] || y >= c[1] + c[3]) continue;
      const left = c[0] - 8 - hw, right = c[0] + c[2] + 8 + hw, near = x - left < right - x ? left : right;
      if (!r && Math.abs(near - x) <= 90 && near - hw >= 6 && near + hw <= innerWidth - 6) x = near;
      else if (c[1] + c[3] + 8 + h <= innerHeight - 6) y = c[1] + c[3] + 8;
      else if (c[1] - 8 - h >= 6 && !r) y = c[1] - 8 - h;
      else x = right + hw <= innerWidth - 6 ? right : left;
    }
    liveChip.style.left = `${Math.round(x)}px`;
    liveChip.style.top = `${Math.round(y)}px`;
    liveRaf = requestAnimationFrame(placeLive); // it follows me while it shows
  }
  const showLive = () => { if (!liveRaf) liveRaf = requestAnimationFrame(placeLive); };
  // Stop everything (Esc twice, or they took the mouse back while I worked the Mac): what I was doing ends, and I say so.
  function onStopped(via) {
    const a = getAgent();
    dropAutoListen();
    if (ask) finishAsk(null);
    responding = false; research = waveTurn = hearing = false;
    a.working?.(false);
    endTalk(); listen?.close(); listen = null;
    if (handsBusy) { handsBusy = 0; a.hand?.end(); }
    Jarvis.voiceOut?.stop();
    const text = via === 'user' ? $t("You moved the mouse, so I stopped. You're in control.") : $t('Stopped everything.');
    if (capR()) N().say(text); else a.say(text, { mood: 'happy', notice: true });
  }

  window.__jarvisHost = (m) => {
    Jarvis.wake?.(); // the frame loop naps while the sidekick is hidden
    if (m.kind === 'status') {
      // The first one (the overlay just started) only shows when it's news: paused, or working the Mac.
      const first = !liveStatus;
      liveStatus = m.status ?? null;
      liveFlashUntil = first && liveStatus?.state !== 'paused' ? 0 : performance.now() + 3500;
      showLive(); setTimeout(showLive, 3600);
      return;
    }
    if (m.kind === 'speech') { Jarvis.voiceOut?.handle(m); return; } // plays on, even while it changes screens
    if (held) { held.q.push(m); return; }
    if (m.kind === 'notch') { if (Jarvis.notch) { Jarvis.notch.enabled = !!m.on; if (m.style) Jarvis.notch.style = m.style; if (!m.on) Jarvis.notch.close(); } return; }
    // The app's language changed: what's drawn from here on is in the new one (a call that's open carries on).
    if (m.kind === 'lang') { JARVIS_I18N.set(m.lang); liveHint = null; field.setAttribute('aria-label', $t`Message for ${Jarvis.notch?.name ?? NAMES.jarvis}`); return; }
    if (m.kind === 'sound') { if (Jarvis.sfx) Jarvis.sfx.enabled = m.on; return; }
    if (m.kind === 'size') { for (const t of Jarvis.tiles ?? []) t.creature.setForm?.(m.size); return; }
    if (m.kind === 'look') {
      for (const t of Jarvis.tiles ?? []) t.creature.setLook?.(m.look);
      field.setAttribute('aria-label', $t`Message for ${NAMES[m.look] ?? NAMES.jarvis}`);
      if (Jarvis.notch) { Jarvis.notch.name = NAMES[m.look] ?? NAMES.jarvis; Jarvis.notch.look = m.look; }
      return;
    }
    if (!getAgent()) return;
    if (m.kind === 'agents') {
      // A launch flies out of the visible Jarvis (or from the cursor); the hatch, when there is one, wins.
      const a = getAgent();
      Jarvis.agentHome?.event(m.e, { from: a.visible ? [a.pos.x, a.pos.y] : cursor });
      return;
    }
    if (m.kind === 'hands') {
      // on/off: it is acting in another app. In between: where each step lands (global screen points) and when a
      // step takes the real cursor; the Sidekick hops there in its cursor form instead of chasing the cursor.
      const hand = getAgent().hand;
      if (m.step) {
        const [x, y, w, h] = m.step.bounds, o = Jarvis.origin ?? { x: 0, y: 0 }, px = x + w / 2 - o.x, py = y + h / 2 - o.y;
        // A spot on another display isn't this overlay's to show.
        if (px >= 0 && py >= 0 && px <= innerWidth && py <= innerHeight) { hand?.begin(); hand?.at(px, py); }
      } else if (m.borrow) hand?.begin();
      else if (m.on === true) { handsBusy++; setHot(false); }
      else if (m.on === false) { handsBusy = Math.max(0, handsBusy - 1); if (!handsBusy) hand?.end(); }
      showLive();
      return;
    }
    if (m.kind === 'greet') { getAgent().act('wave'); return; }
    if (m.kind === 'stopped') { onStopped(m.via); showLive(); return; }
    if (m.kind === 'intro') { if (capR()) N().say(m.text); else getAgent().intro(m.x, m.text); return; }
    if (m.kind === 'esc') { onEsc(); return; }
    if (m.kind === 'summon') {
      // ⌃⌥S toggles; the menu's Show Sidekick only ever shows.
      const a = getAgent();
      if (m.show || !a.visible) { if (a.show({ summoned: true })) a.act('wave'); }
      else {
        // Sent away mid-answer: it stops talking too, like Esc (#108).
        if (responding || Jarvis.voiceOut?.playing()) { send({ type: 'menu', id: 'stop', via: 'hide' }); Jarvis.voiceOut?.stop(); }
        a.hide();
      }
      return;
    }
    // Said in the middle of a turn, with its reply still to come: the first words of that reply, or it would go in a blink.
    if (m.kind === 'say' && m.first && responding && !ask && !listen?.open) { onAgent({ type: 'text', text: `${m.text} ` }); return; }
    if (m.kind === 'say') { if (!ask || ask.bar) { if (capR()) N().say(m.text); else getAgent().say(m.text, { mood: m.mood ?? null, notice: true }); } } // the field leaves the bubble free
    else if (m.kind === 'ask') openAsk(m);
    else if (m.kind === 'cancel_ask') { if (ask?.id === m.id) { ask.id = null; finishAsk(null); } }
    else if (m.kind === 'agent') onAgent(m.e);
    else if (m.kind === 'voice') onVoice(m);
    else if (m.kind === 'live') onLive(m);
    else if (m.kind === 'list') Jarvis.ink?.reminders(m);
    else if (m.kind === 'forgot') onForgot(m);
    else if (m.kind === 'strip') onStrip(m);
    else if (m.kind === 'said') reportSaid(m.speech); // a line of the app's own, being spoken
    else if (m.kind === 'front_window') Jarvis.sidebar?.front(m);
  };

  // ---------- Esc ----------
  // While it's on screen, Esc stops an answer (and the voice), or sends it away when it's idle. The shell holds a
  // global Esc only meanwhile (other apps don't get Esc while it does), so this overlay says when it's up.
  // A drawing counts while it plays and while its marks are still on the screen (frames, loops: Esc is their only
  // way out once Jarvis has gone). Cards left on screen have their own close button and don't hold Esc. The
  // reminders card does while it shows (it goes by itself in a few seconds).
  // A voice turn counts too: on macOS the sidekick steps away while the mic is on and until the answer shows.
  // So does a Live call, open or being made: Esc hangs it up, the same hang-up as a tap of the talk chord.
  const up = () => !!(liveOn || getAgent()?.visible || Jarvis.notch?.active || ask || Jarvis.panel?.isOpen || Jarvis.ink?.playing || Jarvis.ink?.loose || Jarvis.ink?.reminding || hearing || waveTurn || Jarvis.voiceOut?.playing());
  function onEsc() {
    dropAutoListen();
    const a = getAgent();
    // Hidden but still answering or working the Mac: the shell holds Esc then too (esc_guard), and Esc stops it.
    if (!a || !(up() || responding || handsBusy)) return;
    if (ask) { if (ask.review) declinedByEsc(); else finishAsk(null); return; }
    if (liveOn) { send({ type: 'live_hangup', via: 'esc' }); return; }
    if (hearing) { hearing = false; send({ type: 'listen_cancel' }); return; }
    if (responding || handsBusy || Jarvis.voiceOut?.playing()) { send({ type: 'menu', id: 'stop', via: 'esc' }); Jarvis.voiceOut?.stop(); return; }
    // A drawing on screen: Esc takes it all away (and the sidecar forgets its parts).
    if (Jarvis.ink?.busy) { Jarvis.ink.clear({ all: true }); send({ type: 'ink_cleared' }); return; }
    if (Jarvis.panel?.isOpen) Jarvis.panel.close();
    endTalk(); listen?.close(); listen = null;
    Jarvis.notch?.close();
    if (a.visible) a.hide();
  }
  let escUp = null;
  setInterval(() => {
    const on = up();
    if (on !== escUp) { escUp = on; invoke('esc_watch', { on }).catch(() => { escUp = null; }); }
  }, 150);

  // Start hidden in auto mode and tell the brain we're listening. It replies with the sound setting,
  // and a greeting wave unless the setup guide is about to open.
  const ready = () => {
    const a = getAgent();
    if (!a) return setTimeout(ready, 150);
    a.setAuto(true);
    a.hide({ instant: true });
    send({ type: 'ui_ready' });
  };
  ready();
})();
