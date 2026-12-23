// The review card: before a risky step (send, delete, pay, or another one that needs a yes), what exactly will happen,
// where, on what, and the exact text. A plain script (no build step) shared by the overlay (host.js) and, later, the
// dashboard's "Live" column; it knows nothing about either, only the element it fills and the answer it reports.
// The sidecar sends the review with the ask (safety.mjs makeReview, sidekick.mjs showAsk):
//   { id, kind: 'send'|'delete'|'pay'|'other', action, app, target?, targetKind?, targetMore?, text?, textKind?, textMore?, risk?,
//     draft? (the text in the field now, which the new one would replace: on a row of its own),
//     agent? (the background agent whose step it is, by its title: shown first, so it's clear who asks),
//     items? (the memories it asks to forget, forget.mjs: the first five, and See all shows every one) }
// The text and the target are whole, character for character what runs: they scroll (the bar always shows) and "See all"
// makes the card large. Characters that don't show (control, zero-width, text direction…) show as their code. With
// targetMore or textMore (too big to show, safety.mjs REVIEW_MAX) the card says so and Approve is off.
//   window.BaluLive.renderReview(el, review, t, onAnswer): fills el with the card (t translates, i18n.js $t) and
//   returns it. onAnswer(approved, how): approved is true only for a real mouse click on Approve (how 'click'); Decline
//   gives (false, 'click'), Esc (false, 'esc'). Enter, Space and typing never approve. A missing review empties el.
(function () {
  const $k = (s) => s; // marks the texts for the dictionary (i18n.test.mjs); t says them
  const TITLES = {
    send: $k('Review before sending'), delete: $k('Review before deleting'), pay: $k('Review before paying'), other: $k('Review before I go ahead'),
  };
  const TARGETS = {
    button: $k('Button§review'), file: $k('File§review'), folder: $k('Folder§review'), recipient: $k('To§review'), url: $k('Link§review'), item: $k('What§review'),
  };
  const TEXTS = { message: $k('Message§review'), command: $k('Command§review'), content: $k('Content§review'), details: $k('Details§review') };
  const DRAFT = $k('Draft that will be replaced');
  const AGENT = $k('Agent§review'), WHERE = $k('Where§review'), APPROVE = $k('Approve'), DECLINE = $k('Decline');
  const MORE = $k('+{0} more characters not shown'), WARN = $k('Check carefully: this may not be undoable.');
  const ALL = $k('See all§review'), LESS = $k('See less§review'), CODES = $k('The marked codes are characters that normally don\'t show.');
  const TOO_BIG = $k("This is too big to show in full, so it can't be approved. Ask for it in smaller parts.");
  const HINT = $k('Only a click on Approve confirms. To decline, click Decline or press Esc.');
  const ITEMS = 5, AND_MORE = $k('and {0} more'), ALL_ITEMS = $k('See all§memories'); // the list of memories
  // A click this soon after the card shows is one that was already on its way: it doesn't count.
  const ARM_MS = 450;
  // What doesn't show, or shows as a plain space: a run of one is marked together. Line breaks and tabs show as they are,
  // and so do the joiners inside an emoji.
  const HIDDEN = /((?:\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]?\u200D)+\p{Extended_Pictographic}\uFE0F?|\p{Extended_Pictographic}\uFE0F|[#*0-9]\uFE0F\u20E3)|(?![\n\t])([\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u00A0\u1680\u2000-\u200A\u202F\u205F])\2*/gu;
  // Daludi's palette: card #11151A on #050505, text #E6F1F0, the green accents for send and other; delete (coral) and
  // pay (amber) are the warning ones. Every text and button pair passes WCAG AA on its background.
  const CSS = `
.balu-review { --rv-accent: #00F5C4; --rv-accent-2: #00C2A8; --rv-edge: rgba(0, 194, 168, 0.55); --rv-tint: rgba(0, 245, 196, 0.08);
  box-sizing: border-box; width: min(380px, calc(100vw - 24px)); padding: 14px 16px 12px; border-radius: 14px;
  background: #11151A; color: #E6F1F0; border: 1px solid var(--rv-edge); border-top: 3px solid var(--rv-accent);
  box-shadow: 0 0 0 1px rgba(5, 5, 5, 0.9), 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 22px var(--rv-tint);
  font-family: "Inter", "Sora", system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 13px; line-height: 1.4; text-align: start; }
.balu-review[hidden] { display: none; }
/* Never taller than the screen: the details give way and scroll, the buttons stay whole. */
.balu-review:not([hidden]) { display: flex; flex-direction: column; max-height: calc(100vh - 24px); }
.balu-review > * { flex: none; }
.balu-review.is-delete { --rv-accent: #FF6B6B; --rv-accent-2: #FF8A80; --rv-edge: rgba(255, 107, 107, 0.6); --rv-tint: rgba(255, 107, 107, 0.12); }
.balu-review.is-pay { --rv-accent: #FFB547; --rv-accent-2: #FFC870; --rv-edge: rgba(255, 181, 71, 0.6); --rv-tint: rgba(255, 181, 71, 0.12); }
.balu-review-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.balu-review-mark { flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center;
  background: var(--rv-accent); color: #050505; font: 800 13px/1 "Sora", "Inter", system-ui, sans-serif; }
.balu-review-title { flex: 1 1 auto; min-width: 0; font: 600 14px/1.25 "Sora", "Inter", system-ui, sans-serif; color: var(--rv-accent); }
.balu-review-action { font-weight: 600; font-size: 14px; color: #E6F1F0; margin: 2px 0 8px; max-height: 58px; overflow: auto; overflow-wrap: anywhere; }
/* The details scroll, all of them together (a very long title or warning, on its own). The bar always shows (styled, so it doesn't hide as the Mac's own does). */
.balu-review > .balu-review-rows { flex: 0 1 auto; min-height: 56px; }
.balu-review-rows { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 5px 10px; margin: 0 0 10px; max-height: 240px; overflow: auto; overscroll-behavior: contain; scrollbar-width: auto; scrollbar-color: auto; }
:is(.balu-review-rows, .balu-review-action, .balu-review-risk)::-webkit-scrollbar { width: 10px; height: 10px; }
:is(.balu-review-rows, .balu-review-action, .balu-review-risk)::-webkit-scrollbar-track { background: #1A2027; border-radius: 5px; }
:is(.balu-review-rows, .balu-review-action, .balu-review-risk)::-webkit-scrollbar-thumb { background: #6B7C7A; border-radius: 5px; border: 2px solid #1A2027; }
:is(.balu-review-rows, .balu-review-action, .balu-review-risk)::-webkit-scrollbar-thumb:hover { background: #9FB0AE; }
.balu-review-rows dt { color: #9FB0AE; font-size: 12px; padding-top: 1px; white-space: nowrap; }
.balu-review-rows dd { margin: 0; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; color: #E6F1F0; }
.balu-review-text { margin: 0; padding: 7px 9px; border-radius: 8px; background: #050505;
  border: 1px solid #26323A; color: #E6F1F0; font: 400 12.5px/1.45 "Martian Mono", ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.balu-review-draft { border-style: dashed; color: #9FB0AE; }
.balu-review-more, .balu-review-rows dd.balu-review-more { display: block; margin-top: 3px; color: #9FB0AE; font-size: 11.5px; }
.balu-review-rows dd.balu-review-more { grid-column: 1 / -1; margin: 0; }
.balu-review-code { display: inline-block; margin: 0 1px; padding: 0 4px; border-radius: 4px; background: #FFB547; color: #050505; font: 600 10.5px/1.5 ui-monospace, Menlo, monospace; white-space: nowrap; }
.balu-review-risk { margin: 0 0 10px; padding: 7px 9px; border-radius: 8px; background: var(--rv-tint); border-inline-start: 3px solid var(--rv-accent);
  color: #E6F1F0; font-size: 12.5px; max-height: 72px; overflow: auto; }
/* The memories it asks to forget, one per line, across the whole card. */
.balu-review-rows dd.balu-review-list { grid-column: 1 / -1; }
.balu-review-list ul { margin: 0; padding: 0; list-style: none; }
.balu-review-list li { padding: 6px 9px; border: 1px solid #26323A; border-radius: 8px; background: #050505; }
.balu-review-list li + li { margin-top: 5px; }
.balu-review-list [hidden], .balu-review-rest[hidden] { display: none; }
/* Under the list, not in it: how many more there are always shows. */
.balu-review-rest { margin: -5px 0 9px; color: #9FB0AE; font-size: 11.5px; }
.balu-review-buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.balu-review-buttons button { appearance: none; cursor: pointer; border-radius: 9px; padding: 7px 16px; font: 600 13px/1.2 "Inter", system-ui, sans-serif; }
.balu-review-no { background: transparent; color: #E6F1F0; border: 1px solid #3A4650; }
.balu-review-no:hover { background: #1A2027; }
.balu-review-yes { background: var(--rv-accent); color: #050505; border: 1px solid var(--rv-accent); }
.balu-review-yes:hover { background: var(--rv-accent-2); }
.balu-review-yes:disabled { background: #26323A; border-color: #26323A; color: #9FB0AE; cursor: not-allowed; }
.balu-review-buttons .balu-review-all { margin-inline-end: auto; padding: 7px 4px; background: transparent; border: 0; color: var(--rv-accent); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
.balu-review-all[hidden] { display: none; }
/* See all: the card large, the details with all the room left. */
.balu-review.is-open:not([hidden]) { width: min(860px, calc(100vw - 24px)); }
.balu-review.is-open > .balu-review-rows { max-height: none; }
.balu-review.is-open > :is(.balu-review-action, .balu-review-risk) { max-height: 22vh; }
.balu-review-hint { margin-top: 8px; color: #9FB0AE; font-size: 11px; }
`;
  function styled(doc) {
    if (doc.getElementById('balu-review-css')) return;
    const s = doc.createElement('style');
    s.id = 'balu-review-css'; s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }
  const KINDS = ['send', 'delete', 'pay', 'other'];
  const MARKS = { send: '↗', delete: '!', pay: '$', other: '?' };
  function renderReview(el, review, t, onAnswer) {
    if (!el) return el;
    const say = (s, ...args) => {
      let out = (typeof t === 'function' ? t(s) : s).replace(/§.*$/s, '');
      args.forEach((a, i) => { out = out.split(`{${i}}`).join(String(a)); });
      return out;
    };
    const doc = el.ownerDocument || document;
    styled(doc);
    el.classList.add('balu-review'); el.classList.remove('is-open');
    const kind = review && KINDS.includes(review.kind) ? review.kind : 'other';
    for (const k of KINDS) el.classList.toggle(`is-${k}`, !!review && k === kind);
    el.hidden = !review;
    if (!review) { el.replaceChildren(); el.onkeydown = null; return el; }
    let codes = false;
    const fill = (n, text) => {
      const s = String(text), out = [];
      let at = 0;
      for (const m of s.matchAll(HIDDEN)) {
        if (!m[2]) continue; // an emoji
        const c = doc.createElement('span'), times = m[0].length / m[2].length;
        c.className = 'balu-review-code';
        c.textContent = `U+${m[2].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}${times > 1 ? ` ×${times}` : ''}`;
        out.push(s.slice(at, m.index), c); at = m.index + m[0].length;
      }
      if (out.length) { codes = true; n.append(...out, s.slice(at)); } else n.textContent = s;
      return n;
    };
    const node = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) fill(n, text); return n; };
    let shownAt = performance.now(); // or since it last changed size
    let answered = false;
    const answer = (yes, how) => { if (answered) return; answered = true; if (typeof onAnswer === 'function') onAnswer(!!yes, how); };

    const head = node('div', 'balu-review-head');
    const mark = node('span', 'balu-review-mark', MARKS[kind]); mark.setAttribute('aria-hidden', 'true');
    const title = node('span', 'balu-review-title', say(TITLES[kind]));
    title.id = `balu-review-title-${review.id ?? 'x'}`;
    head.append(mark, title);
    const parts = [head];
    if (review.action) parts.push(node('div', 'balu-review-action', String(review.action)));
    const rows = node('dl', 'balu-review-rows');
    const row = (label, value) => { rows.append(node('dt', null, label)); const dd = node('dd'); if (value instanceof Node) dd.append(value); else fill(dd, value); rows.append(dd); return dd; };
    if (review.agent) row(say(AGENT), String(review.agent));
    if (review.app) row(say(WHERE), String(review.app));
    if (review.target) {
      const dd = row(say(TARGETS[review.targetKind] ?? TARGETS.item), String(review.target));
      if (review.targetMore > 0) dd.append(node('span', 'balu-review-more', say(MORE, review.targetMore)));
    }
    if (review.text != null && review.text !== '') {
      const box = node('div');
      box.append(node('pre', 'balu-review-text', String(review.text)));
      if (review.textMore > 0) box.append(node('span', 'balu-review-more', say(MORE, review.textMore)));
      row(say(TEXTS[review.textKind] ?? (kind === 'send' ? TEXTS.message : TEXTS.details)), box);
    }
    if (review.draft) row(say(DRAFT), node('pre', 'balu-review-text balu-review-draft', String(review.draft)));
    // The memories it asks to forget: five, and how many more there are until See all.
    const items = Array.isArray(review.items) ? review.items : [], long = items.length > ITEMS;
    let showItems = () => {}, rest = null;
    if (items.length) {
      const list = node('ul'), lines = items.map((x) => { const li = node('li', null, x); li.dir = 'auto'; return li; });
      rest = node('div', 'balu-review-rest', say(AND_MORE, items.length - ITEMS));
      showItems = (open) => { lines.forEach((li, i) => { li.hidden = !open && i >= ITEMS; }); rest.hidden = open || !long; };
      list.append(...lines); showItems(false);
      const dd = node('dd', 'balu-review-list'); dd.append(list); rows.append(dd);
    }
    if (codes) rows.append(node('dd', 'balu-review-more', say(CODES)));
    if (rows.childNodes.length) parts.push(rows);
    if (rest) parts.push(rest);
    const risk = [review.risk, kind === 'delete' || kind === 'pay' ? say(WARN) : ''].filter(Boolean).join(' ');
    const tooBig = review.targetMore > 0 || review.textMore > 0;
    if (tooBig || risk) parts.push(node('div', 'balu-review-risk', tooBig ? say(TOO_BIG) : risk)); // one note, so the buttons fit
    const buttons = node('div', 'balu-review-buttons');
    const no = node('button', 'balu-review-no', say(DECLINE));
    const yes = node('button', 'balu-review-yes', say(APPROVE));
    for (const b of [no, yes]) { b.type = 'button'; b.tabIndex = -1; } // never reached with Tab, so Enter or Space can't press them
    no.dataset.answer = 'no'; yes.dataset.answer = 'yes';
    yes.disabled = tooBig;
    // See all: only there when something doesn't fit. The card changes size under the mouse, so for a moment a second
    // click (a double click) approves nothing.
    const all = node('button', 'balu-review-all', say(long ? ALL_ITEMS : ALL));
    all.type = 'button';
    all.setAttribute('aria-expanded', 'false');
    const fit = () => { all.hidden = !long && !el.classList.contains('is-open') && ![...el.children].some((c) => c.scrollHeight > c.clientHeight + 1); };
    all.addEventListener('mousedown', (e) => e.preventDefault()); // the focus stays where it is (the overlay's keys)
    all.addEventListener('click', () => {
      const open = !el.classList.contains('is-open');
      el.classList.toggle('is-open', open);
      showItems(open);
      all.textContent = say(open ? LESS : long ? ALL_ITEMS : ALL); all.setAttribute('aria-expanded', String(open));
      shownAt = performance.now(); fit();
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(rows);
    // Only a real click (mouse, touchpad, pen): one made by the keyboard has detail 0, one made by a script isn't trusted.
    const real = (e) => e.isTrusted === true && e.detail > 0;
    yes.addEventListener('click', (e) => { e.preventDefault(); if (!real(e) || performance.now() - shownAt < ARM_MS) return; if (!tooBig) answer(true, 'click'); });
    no.addEventListener('click', (e) => { e.preventDefault(); answer(false, 'click'); });
    // Keys: Esc says no (a press, not the key held down: that would go on to the next card); Enter and Space do nothing here.
    el.onkeydown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) answer(false, 'esc'); }
      else if ((e.key === 'Enter' || e.key === ' ') && e.target !== all) e.preventDefault();
    };
    buttons.append(all, no, yes);
    parts.push(buttons, node('div', 'balu-review-hint', say(HINT)));
    el.replaceChildren(...parts);
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-labelledby', title.id);
    el.dataset.kind = kind;
    return el;
  }
  // ---------- the notice after forgetting ----------
  // Beside the mascot (host.js) and in the big window's Conversation (dashboard.js). m, from the sidecar (sidekick.mjs
  // sendForgot): { items: [{ id, text, at }] (forgotten, or just saved with saved: true, each with
  // Undo while it lasts), note: { what, at, text? } | null } (text: a line of its own, already in their language).
  const FORGOT = $k('Forgotten: “{0}”.'), UNDO = $k('Undo'), MISSING = $k('I could not find that memory.'), SEE = $k('See what I remember'), BACK = $k('I remember it again.'), SAVED = $k('Saved: “{0}”.');
  const NOTICE_CSS = `
.balu-forgot { box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 9px 10px 9px 14px; border-radius: 12px;
  background: #11151A; color: #E6F1F0; border: 1px solid rgba(0, 194, 168, 0.55); font: 400 13px/1.4 "Inter", system-ui, sans-serif; text-align: start; }
.balu-forgot > span { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.balu-forgot > button { flex: none; appearance: none; cursor: pointer; padding: 6px 12px; border-radius: 9px; border: 1px solid #00F5C4; background: transparent; color: #00F5C4; font: 600 13px/1.2 "Inter", system-ui, sans-serif; }
.balu-forgot > button:hover, .balu-forgot > button:focus-visible { background: #00F5C4; color: #050505; }
`;
  /** One notice per memory forgotten, then the note, oldest first: [{ id, at, el }]. act(type, id): a button's message. */
  function forgotNotices(m, t, act, doc = document) {
    if (!doc.getElementById('balu-forgot-css')) { const s = doc.createElement('style'); s.id = 'balu-forgot-css'; s.textContent = NOTICE_CSS; (doc.head || doc.documentElement).appendChild(s); }
    const box = (text, label, press) => {
      const el = doc.createElement('div'), span = doc.createElement('span');
      el.className = 'balu-forgot'; span.textContent = text; span.dir = 'auto'; el.append(span);
      if (label) { const b = doc.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', (e) => { e.preventDefault(); b.disabled = true; press(); }); el.append(b); }
      return el;
    };
    const out = (m?.items ?? []).map((f) => ({ id: `forgot:${f.id}`, at: f.at, el: box(t(f.saved ? SAVED : FORGOT, f.text), t(UNDO), () => act('forget_undo', f.id)) }));
    if (m?.note?.what === 'missing') out.push({ id: `missing:${m.note.at}`, at: m.note.at, el: box(t(MISSING), t(SEE), () => act('see_memory')) });
    if (m?.note?.what === 'back') out.push({ id: `back:${m.note.at}`, at: m.note.at, el: box(t(BACK)) });
    if (m?.note?.text) out.push({ id: `${m.note.what}:${m.note.at}`, at: m.note.at, el: m.note.what === 'full' ? box(m.note.text, t(SEE), () => act('see_memory')) : box(m.note.text) });
    return out.sort((a, b) => a.at - b.at);
  }
  window.BaluLive = Object.assign(window.BaluLive || {}, { renderReview, forgotNotices, REVIEW_TITLES: TITLES });
})();
