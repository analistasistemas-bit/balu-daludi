// The review card: before a risky step (send, delete, pay, or another one that needs a yes), what exactly will happen,
// where, on what, and the exact text. A plain script (no build step) shared by the overlay (host.js) and, later, the
// dashboard's "Live" column; it knows nothing about either, only the element it fills and the answer it reports.
// The sidecar sends the review with the ask (safety.mjs makeReview, sidekick.mjs showAsk):
//   { id, kind: 'send'|'delete'|'pay'|'other', action, app, target?, targetKind?, targetMore?, text?, textKind?, textMore?, risk?,
//     agent? (the background agent whose step it is, by its title: shown first, so it's clear who asks) }
//   window.BaluLive.renderReview(el, review, t, onAnswer): fills el with the card (t translates, i18n.js $t) and
//   returns it. onAnswer(approved, how): approved is true only for a real mouse click on Approve (how 'click'); Don't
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
  const AGENT = $k('Agent§review'), WHERE = $k('Where§review'), APPROVE = $k('Approve'), DONT = $k("Don't§review");
  const MORE = $k('+{0} more characters not shown'), WARN = $k('Check carefully: this may not be undoable.');
  const HINT = $k("Only a click on Approve says yes. Esc or Don't says no.");
  // A click this soon after the card shows is one that was already on its way: it doesn't count.
  const ARM_MS = 450;
  // Daludi's palette: card #11151A on #050505, text #E6F1F0, the green accents for send and other; delete (coral) and
  // pay (amber) are the warning ones. Every text and button pair passes WCAG AA on its background.
  const CSS = `
.balu-review { --rv-accent: #00F5C4; --rv-accent-2: #00C2A8; --rv-edge: rgba(0, 194, 168, 0.55); --rv-tint: rgba(0, 245, 196, 0.08);
  box-sizing: border-box; width: min(380px, calc(100vw - 24px)); padding: 14px 16px 12px; border-radius: 14px;
  background: #11151A; color: #E6F1F0; border: 1px solid var(--rv-edge); border-top: 3px solid var(--rv-accent);
  box-shadow: 0 0 0 1px rgba(5, 5, 5, 0.9), 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 22px var(--rv-tint);
  font-family: "Inter", "Sora", system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 13px; line-height: 1.4; text-align: start; }
.balu-review[hidden] { display: none; }
.balu-review.is-delete { --rv-accent: #FF6B6B; --rv-accent-2: #FF8A80; --rv-edge: rgba(255, 107, 107, 0.6); --rv-tint: rgba(255, 107, 107, 0.12); }
.balu-review.is-pay { --rv-accent: #FFB547; --rv-accent-2: #FFC870; --rv-edge: rgba(255, 181, 71, 0.6); --rv-tint: rgba(255, 181, 71, 0.12); }
.balu-review-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.balu-review-mark { flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center;
  background: var(--rv-accent); color: #050505; font: 800 13px/1 "Sora", "Inter", system-ui, sans-serif; }
.balu-review-title { flex: 1 1 auto; min-width: 0; font: 600 14px/1.25 "Sora", "Inter", system-ui, sans-serif; color: var(--rv-accent); }
.balu-review-action { font-weight: 600; font-size: 14px; color: #E6F1F0; margin: 2px 0 8px; overflow-wrap: anywhere; }
.balu-review-rows { display: grid; grid-template-columns: auto 1fr; gap: 5px 10px; margin: 0 0 10px; }
.balu-review-rows dt { color: #9FB0AE; font-size: 12px; padding-top: 1px; white-space: nowrap; }
.balu-review-rows dd { margin: 0; min-width: 0; overflow-wrap: anywhere; color: #E6F1F0; }
.balu-review-text { margin: 0; padding: 7px 9px; max-height: 150px; overflow: auto; border-radius: 8px; background: #050505;
  border: 1px solid #26323A; color: #E6F1F0; font: 400 12.5px/1.45 "Martian Mono", ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.balu-review-more { display: block; margin-top: 3px; color: #9FB0AE; font-size: 11.5px; }
.balu-review-risk { margin: 0 0 10px; padding: 7px 9px; border-radius: 8px; background: var(--rv-tint); border-inline-start: 3px solid var(--rv-accent);
  color: #E6F1F0; font-size: 12.5px; }
.balu-review-buttons { display: flex; justify-content: flex-end; gap: 8px; }
.balu-review-buttons button { appearance: none; cursor: pointer; border-radius: 9px; padding: 7px 16px; font: 600 13px/1.2 "Inter", system-ui, sans-serif; }
.balu-review-no { background: transparent; color: #E6F1F0; border: 1px solid #3A4650; }
.balu-review-no:hover { background: #1A2027; }
.balu-review-yes { background: var(--rv-accent); color: #050505; border: 1px solid var(--rv-accent); }
.balu-review-yes:hover { background: var(--rv-accent-2); }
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
    el.classList.add('balu-review');
    const kind = review && KINDS.includes(review.kind) ? review.kind : 'other';
    for (const k of KINDS) el.classList.toggle(`is-${k}`, !!review && k === kind);
    el.hidden = !review;
    if (!review) { el.replaceChildren(); el.onkeydown = null; return el; }
    const node = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const shownAt = performance.now();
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
    const row = (label, value) => { rows.append(node('dt', null, label)); const dd = node('dd'); if (value instanceof Node) dd.append(value); else dd.textContent = value; rows.append(dd); return dd; };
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
    if (rows.childNodes.length) parts.push(rows);
    const risk = [review.risk, kind === 'delete' || kind === 'pay' ? say(WARN) : ''].filter(Boolean).join(' ');
    if (risk) parts.push(node('div', 'balu-review-risk', risk));
    const buttons = node('div', 'balu-review-buttons');
    const no = node('button', 'balu-review-no', say(DONT));
    const yes = node('button', 'balu-review-yes', say(APPROVE));
    for (const b of [no, yes]) { b.type = 'button'; b.tabIndex = -1; } // never reached with Tab, so Enter or Space can't press them
    no.dataset.answer = 'no'; yes.dataset.answer = 'yes';
    // Only a real click (mouse, touchpad, pen): one made by the keyboard has detail 0, one made by a script isn't trusted.
    const real = (e) => e.isTrusted === true && e.detail > 0;
    yes.addEventListener('click', (e) => { e.preventDefault(); if (!real(e) || performance.now() - shownAt < ARM_MS) return; answer(true, 'click'); });
    no.addEventListener('click', (e) => { e.preventDefault(); answer(false, 'click'); });
    // Keys: Esc says no; Enter and Space do nothing here.
    el.onkeydown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); answer(false, 'esc'); }
      else if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
    };
    buttons.append(no, yes);
    parts.push(buttons, node('div', 'balu-review-hint', say(HINT)));
    el.replaceChildren(...parts);
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-labelledby', title.id);
    el.dataset.kind = kind;
    return el;
  }
  window.BaluLive = Object.assign(window.BaluLive || {}, { renderReview, REVIEW_TITLES: TITLES });
})();
