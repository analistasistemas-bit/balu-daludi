// The live status chip: whether I'm listening, paused, working the Mac or have voice off. A plain script (no build
// step) shared by the overlay (host.js), the panel's header and, later, the dashboard. The sidecar sends the status
// ({ state: 'listening' | 'paused' | 'controlling' | 'off', reason?, teaching?, since }, sidekick.mjs controlSync).
// teaching: Me ensina is on (teach.mjs); the chip says Teaching, unless it's working the Mac.
// told ({ text, at }): they tried to talk while it's paused and a question is open, so the chip says so for a moment, at
// the bottom of the screen, out of the question's way (the notice with its button comes once that's answered).
//   window.BaluLive.renderStatus(el, status, t): fills el with the chip (t translates, i18n.js $t); a status that
//   isn't one of these hides it.
(function () {
  const $k = (s) => s; // marks the texts for the dictionary (i18n.test.mjs); t says them
  const LABELS = { listening: $k('Listening§status'), paused: $k('Paused§status'), controlling: $k('Controlling the Mac'), off: $k('Voice off') };
  const TEACHING = $k('Teaching§status');
  // Why it's paused, as the chip's tooltip.
  const WHY = { silence: $k('Paused after a quiet while'), hotkey: $k('Paused with your shortcut'), panel: $k('Paused from the panel') };
  const TOLD_MS = 6000;
  // Daludi's palette: near-black glass, the green accents, muted grey when paused; controlling is the loud one.
  const CSS = `
.balu-live { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px 3px 7px; border: 1px solid #1E2A2E;
  border-radius: 999px; background: rgba(17, 21, 26, 0.92); color: #E6F1F0; font-family: inherit; font-weight: 600; font-size: 11px; line-height: 1.2; letter-spacing: 0.02em;
  white-space: nowrap; box-sizing: border-box; }
.balu-live[hidden] { display: none; }
.balu-live-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex: none; }
.balu-live.is-listening { color: #00F5C4; border-color: rgba(0, 194, 168, 0.45); }
.balu-live.is-listening .balu-live-dot { animation: balu-live-pulse 1.6s ease-in-out infinite; }
.balu-live.is-paused { color: #8A9896; border-color: #2A3236; background: rgba(5, 5, 5, 0.88); }
.balu-live.is-paused .balu-live-dot { width: 7px; height: 8px; border-radius: 0; background: none; border-inline: 2px solid currentColor; box-sizing: border-box; }
.balu-live.is-controlling { color: #050505; background: #00F5C4; border-color: #00F5C4; box-shadow: 0 0 0 2px rgba(0, 163, 140, 0.45), 0 0 14px rgba(0, 245, 196, 0.45); }
.balu-live.is-controlling .balu-live-dot { animation: balu-live-pulse 0.9s ease-in-out infinite; }
.balu-live.is-teaching { color: #00F5C4; border-color: #00F5C4; background: rgba(0, 61, 52, 0.92); }
#balu-live-chip.is-told { left: 50% !important; top: auto !important; bottom: 28px; padding: 7px 13px; font-size: 13px; color: #E6F1F0; border-color: #00F5C4; }
.balu-live.is-off { color: #6B7775; border-style: dashed; background: rgba(5, 5, 5, 0.88); }
.balu-live.is-off .balu-live-dot { background: none; border: 1.5px solid currentColor; box-sizing: border-box; }
@keyframes balu-live-pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .balu-live .balu-live-dot { animation: none !important; } }
`;
  function styled(doc) {
    if (doc.getElementById('balu-live-css')) return;
    const s = doc.createElement('style');
    s.id = 'balu-live-css'; s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }
  function renderStatus(el, status, t) {
    if (!el) return;
    const say = (s) => (typeof t === 'function' ? t(s) : s).replace(/§.*$/s, '');
    const doc = el.ownerDocument || document;
    styled(doc);
    const state = status && Object.hasOwn(LABELS, status.state) ? status.state : null;
    el.classList.add('balu-live');
    const teaching = !!state && !!status.teaching && state !== 'controlling';
    for (const k of Object.keys(LABELS)) el.classList.toggle(`is-${k}`, k === state && !teaching);
    el.classList.toggle('is-teaching', teaching);
    el.hidden = !state;
    if (!state) { el.replaceChildren(); el.removeAttribute('title'); return; }
    const told = status.told && Date.now() - status.told.at < TOLD_MS ? String(status.told.text) : '';
    el.classList.toggle('is-told', !!told);
    const dot = doc.createElement('span');
    dot.className = 'balu-live-dot'; dot.setAttribute('aria-hidden', 'true');
    const label = doc.createElement('span');
    label.className = 'balu-live-label'; label.textContent = !told ? say(teaching ? TEACHING : LABELS[state]) : state === 'controlling' ? `${say(LABELS[state])}. ${told}` : told;
    el.replaceChildren(dot, label);
    el.dataset.state = state;
    const why = state === 'paused' && !teaching && WHY[status.reason];
    if (why) el.title = say(why); else el.removeAttribute('title');
  }
  window.BaluLive = Object.assign(window.BaluLive || {}, { renderStatus, STATUS_LABELS: LABELS });
})();
