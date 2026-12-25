// A Live call as Jarvis runs it: the glue between the Live brain (livebrain.mjs) and the rest of the app. A tap of the
// talk chord opens or hangs up the call (toggle), the helper's mic frames go in (pcm), her voice goes to the overlay's
// player as speech chunks, cutting in quiets it at once, captions become bubbles (yours in the listening bubble, hers
// as a reply in the agent stream, the same one Classic uses), and the tool tags show as in Classic. A failure hangs up
// and shows one card offering Classic. Overlay messages (through ui):
//   {kind:'live', state, hint}  connecting | listening | thinking | closed; hint: the listening bubble's words
//   {kind:'live', heard}        what they're saying, so far
//   {kind:'live', turn:true}    she's answering: the listening bubble makes way for her reply
// The helper hears {type:'live_capture', on} (through send) to start and stop the call's mic.
import { APP_NAME } from './identity.mjs';
import { $k, $t } from './i18n.mjs';
import { createGate } from './livegate.mjs';
import { toolLog } from './safety.mjs';

const ERRORS = {
  key: $k('Live mode needs a Gemini key. Add one on the Speaking page of the Balu panel, or switch to Classic.'),
  quota: $k('Gemini reached its usage limit or ran out of credit and the Live call stopped. You can go on in writing or in Classic mode.'),
  network: $k("I couldn't reach Gemini Live. Check the internet, or switch to Classic."),
  dropped: $k('The Live call dropped. Switch to Classic to keep talking?'),
  mic: $k("I can't use the microphone for the Live call. Switch to Classic?"),
  mic_permission: $k('macOS isn\'t letting me use the microphone for the Live call. Turn on {0} in the Privacy settings I just opened, or switch to Classic.'),
};
export const liveErrorText = (reason) => $t(ERRORS[reason] ?? ERRORS.dropped, APP_NAME);
export const SWITCH_TO_CLASSIC = $k('Switch to Classic'); // shown with $t; the answer comes back as 'yes' or null, not as a label
// Before the first Live call, once: what of the screen goes to Google in a call (Me ensina sends no screen).
export const LIVE_SCREEN_NOTICE = $k("In Live calls, when I look at your screen, screenshots and window text go to Google Gemini. On Gemini's free plan, Google may use this data.");
/**
 * The one-time card before the first Live call (createLiveCall's notice): true once seen() or after Continue, which
 * markSeen() keeps; Not now (or no answer) is false and the call doesn't open, so it shows again next time. A notice
 * (tools.mjs oneYesNoAtATime): a card, a new request or its bubble going closes it as a no; so does signal.
 */
export const liveScreenNotice = ({ ask, seen, markSeen }) => async (signal) => {
  if (seen()) return true;
  const yes = await ask({ placeholder: $t(LIVE_SCREEN_NOTICE), choices: [$t('Continue'), $t('Not now')], notice: true }, signal);
  if (yes !== 'yes') return false; // only Continue: Not now, no answer or a card that can't be seen is a no
  markSeen();
  return true;
};
// ponytail: how long held draw marks wait for her voice before drawing anyway (a walkthrough step waiting for a click
// gets no voice until after it). A guess: needs a calibration pass on a real call, with a real mic and speakers.
export const DRAW_HOLD_MS = 5000;
// ponytail: cutting in on her locally (story 10). Mic loudness (RMS, fraction of full scale) held this long while her
// reply plays holds it before Gemini's `interrupted` arrives. Only Gemini knows whether it was speech (a cough, a door
// or what echo cancellation leaves of her own voice are loud too), so without its `interrupted` within confirmMs she
// goes on from where she stopped, and the rest of that reply is left to Gemini. All three are guesses: calibrate them
// on the log's live_cut, live_cut_end and live_interrupted lines from real calls.
export const CUT_IN = { rms: 0.04, holdMs: 150, confirmMs: 1500 };
// After a hang-up, which cuts her voice off, the wake word waits this long for the last of it to leave the speakers, so
// her goodbye ("Very good, Jarvis signing off") can't open a new call.
export const WAKE_SETTLE_MS = 1000;
// A hung-up call gets a memory pass only when he said at least this many characters in it.
export const MIN_LEARN_CHARS = 20;
// A call nobody has spoken in for this long (neither of them, and nothing running in it) hangs up by itself (why 'idle').
export const LIVE_IDLE_MS = 2 * 60_000;

/**
 * The other voice (Classic's speaker) sends its messages through this: while a call is open its "stop" is dropped, since
 * the player is shared and it would throw away what she still has to say in the call.
 */
export const keepLiveVoice = (isOpen, ui, log = () => {}) => (m) => {
  if (m.stop && isOpen()) return log('live_stop_ignored', {});
  ui(m);
};

// RMS of a base64 16 kHz s16le mono frame, as a fraction of full scale, and its length in ms.
const frameLevel = (data) => {
  const b = Buffer.from(data, 'base64'), n = b.length >> 1;
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = b.readInt16LE(i * 2) / 32768; sum += v * v; }
  return { rms: n ? Math.sqrt(sum / n) : 0, ms: n / 16 };
};

/**
 * makeBrain(emit): a Live brain for one call (async: the key is looked up first). ask: the app's yes/no card.
 * toClassic: switches the voice mode to Classic. anim(name): a tool's tag, as Classic shows it. hangUpHint: how to hang
 * up, for the listening bubble (a value or a function). newTurn: each of their turns in the call starts a new request,
 * the way Classic starts one per message (per-turn Allows, freshness and the hold after send_agent). onEnd(messages,
 * why): at hang-up, what was said in the call as conversation messages (brain.mjs transcript's shape: his words, hers,
 * the tools and what they returned), for the memory pass Classic runs when a conversation ends; only when he said
 * enough (MIN_LEARN_CHARS), and never when the app quits. onSaid(who, text): each finished turn of the call as it's
 * kept ('user': his words, 'jarvis': hers), once, for the dashboard's conversation and the History (local only).
 * onHeard(text, from, over): his words so far this turn, as they come; from: where the ones after her last answer
 * started begin; over: the turn is complete (or the call ended), before onSaid.
 * notice(signal): awaited before a call opens (liveScreenNotice); false: the call doesn't open. trouble(reason,
 * message, how): a call that failed, before its card; true: told another way (sidekick.mjs liveTrouble). how: what
 * toggle was given, while they haven't said a word in that call. gate: what the voice's gate goes by (livegate.mjs
 * createGate: screenAsk, appAsk, claims, look, placed); without it there's none.
 */
export function createLiveCall({ makeBrain, ui, send, ask, toClassic, anim = () => null, hangUpHint = '', newTurn = () => {}, log = () => {}, inkStarted = () => {}, onEnd = () => {}, onSaid = () => {}, onHeard = () => {}, notice = null, paused = () => false, onPaused = () => {}, trouble = () => false, gate = { on: false }, holdMs = DRAW_HOLD_MS, cutIn = CUT_IN, idleMs = LIVE_IDLE_MS, now = Date.now }) {
  let guard = null; // the open call's gate
  let brain = null, call = 0, capturing = false, opening = false;
  let how = null; // toggle's { hello, … }, until they talk in the call or it's over
  let noticing = null, offer = null; // the questions up (AbortControllers): the first call's, and Switch to Classic
  // Hanging up a quiet call: active is when anything last happened in it (his words, hers, a tool).
  let active = 0, idleTimer = null;
  const stirred = () => { active = now(); };
  const idleCheck = () => {
    clearTimeout(idleTimer); idleTimer = null;
    if (!brain || !(idleMs > 0)) return;
    const left = active + idleMs - now();
    // Still talking or thinking (or her voice still playing): look again later.
    if (left <= 0 && brain.quiet?.() !== false && now() >= playEnd) { hangUp('idle'); return; }
    idleTimer = setTimeout(idleCheck, Math.max(left, 1000));
    idleTimer.unref?.();
  };
  let ready = false, pending = []; // ready: the call is up; pending: crops waiting for it
  let turn = null; // her reply on screen: { shown, speech }
  let request; // the request their turn started (newTurn's), for the log
  let speechId = null; // the reply audio playing now
  let playEnd = 0, wakeAfter = 0; // when her voice received so far ends playing; no wake opens a call before wakeAfter
  let loudMs = 0; // how long he's been loud
  let cut = null; // her reply held by a local cut, waiting for Gemini's word: { id, at, ended, chunks, timer }
  let lastCut = null; // the latest local cut: { id, at }. Its reply isn't cut locally again.
  const { confirmMs, ...loud } = { ...CUT_IN, ...cutIn };
  // draw in the call: its lines are said by her after the tool answers, so its overlay segments are held here (by
  // tool call id) and released when her voice after that answer starts. answered: the answer went out.
  const held = new Map(); // id → { segs: [ui message], answered, timer }
  // The call's words, for the memory pass at hang-up. A caption is the whole turn so far; kept: how much of it is in
  // messages already (a tool call keeps his words up to it, so his turn comes before the tool it led to).
  let messages = [], words = { user: { text: '', kept: 0 }, jarvis: { text: '', kept: 0 } };
  const keep = (who) => {
    const w = words[who], t = w.text.slice(w.kept).trim();
    w.kept = w.text.length;
    if (!t) return;
    messages.push(who === 'user' ? { role: 'user', content: t } : { role: 'assistant', content: [{ type: 'text', text: t }] });
    try { onSaid(who, t); } catch (err) { console.error('[live] said', err?.message); }
  };
  const keepAll = () => { keep('user'); keep('jarvis'); };
  let heardFrom = 0;
  const heard = (over = false) => { if (words.user.text) try { onHeard(words.user.text, heardFrom, over); } catch (err) { console.error('[live] heard', err?.message); } };
  const turnDone = (who) => { if (who === 'user') heard(true); keep(who); words[who] = { text: '', kept: 0 }; if (who === 'user') heardFrom = 0; };
  const release = (id, voiced) => {
    const h = held.get(id);
    if (!h) return;
    held.delete(id); clearTimeout(h.timer);
    for (const m of h.segs) ui(voiced ? m : { ...m, e: { ...m.e, beats: m.e.beats.map((b) => ({ ...b, voiced: false })) } });
  };
  const flushDraws = () => { for (const id of [...held.keys()]) release(id, false); };
  const holdTimer = (id) => { const h = held.get(id); clearTimeout(h.timer); h.timer = setTimeout(() => release(id, false), holdMs); };

  const capture = (on) => { if (capturing !== on) { capturing = on; send({ type: 'live_capture', on }); } };
  const startTurn = () => {
    if (turn) return;
    turn = { shown: '', speech: speechId };
    ui({ kind: 'live', turn: true });
    ui({ kind: 'agent', e: { type: 'start' } });
  };
  const endTurn = () => {
    if (!turn) return;
    ui({ kind: 'agent', e: { type: 'done', speech: turn.speech ?? undefined } });
    turn = null;
  };
  // A local cut is settled: 'timeout' (no word from Gemini: she goes on), or it was him ('interrupted', 'turn'), or
  // the held reply is over anyway ('next' reply, call 'closed'). The caller stops the player unless she goes on.
  const settleCut = (how) => {
    if (!cut) return;
    const { id, at, chunks, timer } = cut, ms = Math.round(now() - at);
    cut = null; clearTimeout(timer);
    if (how === 'timeout') { playEnd += ms; ui({ kind: 'speech', id, resume: true }); } else stats.dropped += chunks;
    if (how === 'interrupted' || how === 'turn') stats.confirmed++;
    log('live_cut_end', { how, ms, chunks });
  };
  const closed = () => {
    settleCut('closed'); lastCut = null; loudMs = 0;
    flushDraws();
    ready = false; pending = [];
    capture(false);
    ui({ kind: 'speech', stop: true });
    endTurn();
    speechId = null;
    ui({ kind: 'live', state: 'closed' });
  };

  // A picture they chose, into the call.
  const show = (d, m) => { if (!brain) return; guard?.shown(); brain.pushImage(d, m); };

  function onEvent(me, e) {
    if (me !== call) return; // a call already hung up
    if (e.gate) keep('user'); // the gate's own: what they said comes before it
    if (e.type !== 'state' && e.type !== 'audioEnd') stirred();
    switch (e.type) {
      case 'turn':
        stats.turns++; how = null;
        request = newTurn();
        if (cut?.ended) { settleCut('turn'); ui({ kind: 'speech', stop: true }); } // it was him, talking over her last words
        return;
      case 'state':
        if (e.state === 'closed') return; // closed() runs once, from hangUp or the error
        if (e.state !== 'connecting') { ready = true; for (const [d, m] of pending.splice(0)) show(d, m); }
        if (e.state === 'listening') { capture(true); flushDraws(); if (turn && !speechId) endTurn(); }
        if (e.state !== 'speaking') {
          const keys = typeof hangUpHint === 'function' ? hangUpHint() : hangUpHint, hello = e.state === 'listening' ? how?.hello : null;
          ui({ kind: 'live', state: e.state, hint: hello ? `${hello} ${keys.charAt(0).toUpperCase()}${keys.slice(1)}`.trim() : e.state === 'listening' ? $t`Live · Listening… ${keys}`.trim() : undefined, ...(hello ? { hello } : {}) });
        }
        return;
      case 'audio':
        stats.voice++;
        if (cut && e.id !== cut.id) { settleCut('next'); ui({ kind: 'speech', stop: true }); }
        if (cut) cut.chunks++;
        if (lastCut && e.id !== lastCut.id) lastCut = null;
        for (const [id, h] of [...held]) if (h.answered) release(id, true);
        speechId = e.id;
        playEnd = Math.max(playEnd, now()) + (Buffer.byteLength(e.pcm ?? '', 'base64') / 2 / (e.rate || 24000)) * 1000;
        if (turn) turn.speech ??= e.id;
        ui({ kind: 'speech', id: e.id, rate: e.rate, pcm: e.pcm });
        return;
      case 'audioEnd':
        flushDraws();
        ui({ kind: 'speech', id: e.id, end: true });
        if (speechId === e.id) speechId = null;
        if (cut?.id === e.id) cut.ended = true;
        return;
      case 'interrupted':
        log('live_interrupted', { sinceCutMs: lastCut ? Math.round(now() - lastCut.at) : null });
        settleCut('interrupted'); lastCut = null;
        turnDone('jarvis'); // her half-said reply
        flushDraws();
        ui({ kind: 'speech', stop: true });
        speechId = null;
        endTurn();
        return;
      case 'caption':
        if (e.who !== 'user' && !words.jarvis.text) heardFrom = words.user.text.length; // her answer starts
        words[e.who === 'user' ? 'user' : 'jarvis'].text = e.text;
        if (e.done) turnDone(e.who === 'user' ? 'user' : 'jarvis');
        if (e.who === 'user') stats.heard = Math.max(stats.heard, e.text.length);
        if (e.who === 'user' && !e.done) heard();
        if (e.who === 'user') { if (!e.done) ui({ kind: 'live', heard: e.text }); return; }
        startTurn();
        if (e.text.length > turn.shown.length && e.text.startsWith(turn.shown)) {
          ui({ kind: 'agent', e: { type: 'text', text: e.text.slice(turn.shown.length) } });
          turn.shown = e.text;
        }
        if (e.done) endTurn();
        return;
      case 'tool':
        log('tool', toolLog({ turn: request, id: e.id, name: e.name, args: e.args }));
        keepAll();
        messages.push({ role: 'assistant', content: [{ type: 'tool_call', name: e.name, args: e.args }] });
        startTurn();
        ui({ kind: 'agent', e: { type: 'tool', id: e.id, anim: anim(e.name) } });
        return;
      case 'toolEnd':
        messages.push({ role: 'tool', content: [{ content: String(e.output ?? ''), isError: !e.ok }] });
        // Cancelled or failed: what it held never draws (a cancelled drawing is taken off the overlay).
        if (held.has(e.id)) { if (e.ok) { held.get(e.id).answered = true; holdTimer(e.id); } else { clearTimeout(held.get(e.id).timer); held.delete(e.id); } }
        ui({ kind: 'agent', e: { type: 'tool_end', id: e.id, isError: !e.ok } });
        return;
      case 'error':
        fail(e.reason, e.message);
    }
  }

  // A call still being made: dropped before it opens (whatever it makes is stopped), and its crops with it.
  const dropOpening = () => { opening = false; call++; pending = []; ui({ kind: 'live', state: 'closed' }); };

  // What each call heard, for the log (no words, only counts and levels): mic seconds and level, Gemini's turns,
  // how many characters it transcribed from him, and how many chunks of her voice came back. cuts: local cuts, how many
  // were him, and the chunks that came while she was held and were never played.
  const newStats = () => ({ ms: 0, sq: 0, peak: 0, turns: 0, heard: 0, voice: 0, cuts: 0, confirmed: 0, dropped: 0 });
  let stats = newStats();
  const callStats = () => ({ micSecs: +(stats.ms / 1000).toFixed(1), micRms: +(stats.ms ? Math.sqrt(stats.sq / stats.ms) : 0).toFixed(4),
    micPeak: +stats.peak.toFixed(4), turns: stats.turns, heardChars: stats.heard, voiceChunks: stats.voice,
    cuts: stats.cuts, cutsConfirmed: stats.confirmed, droppedChunks: stats.dropped });

  /** Listening paused and no call open: none may open, whoever asked. Says so (onPaused), and a crop waiting for one is
   *  dropped, so the next call never gets it. True: blocked. */
  function blocked() {
    if (brain || opening || !paused()) return false;
    pending = [];
    onPaused();
    return true;
  }

  function hangUp(why = 'tap') {
    how = null;
    if (opening) { dropOpening(); return true; }
    // Paused, asleep, stopped or switched to Classic with the first call's question up: it closes, as a no.
    if (noticing) { noticing.abort(); noticing = null; pending = []; }
    if (!brain) return false;
    const b = brain;
    brain = null; call++;
    clearTimeout(idleTimer); idleTimer = null;
    guard?.stop(); guard = null;
    b.stop();
    playEnd = now(); // closed() stops her voice: what was still to play never will
    wakeAfter = playEnd + WAKE_SETTLE_MS;
    closed();
    log('live_end', { why, ...callStats() });
    heard(true); keepAll();
    const said = messages; messages = [];
    // Quitting cuts a pass off at exit (maybe after forgetting a fact, before adding its replacement); a call where he
    // said under ~20 characters ("Hey", "Stop") has nothing to learn.
    const letters = said.filter((m) => m.role === 'user').reduce((n, m) => n + m.content.length, 0);
    if (why !== 'quit' && letters >= MIN_LEARN_CHARS) {
      try { Promise.resolve(onEnd(said, why)).catch((err) => console.error('[live] memory pass', err?.message)); } catch (err) { console.error('[live] memory pass', err?.message); }
    }
    return true;
  }

  async function fail(reason, message) {
    const was = how;
    if (brain) { hangUp(reason); log('live_error', { reason, message: String(message ?? '').slice(0, 200) }); }
    how = null;
    if (trouble(reason, message, was)) return;
    const me = offer = new AbortController();
    const yes = await ask({ placeholder: liveErrorText(reason), choices: [$t(SWITCH_TO_CLASSIC), $t('Not now')], notice: true }, me.signal);
    if (offer === me) offer = null;
    if (yes === 'yes') toClassic(); // only its button: closed, covered or typed over is a no
  }

  return {
    get open() { return !!brain || opening; },
    /** The helper's mic is this call's. */
    get capturing() { return capturing; },
    /** Why a wake word can't open a call now (one is open, its question is up, or her last voice is still fading), or null. */
    wakeBlock() { return brain || opening ? 'open' : noticing ? 'asking' : now() < wakeAfter ? 'settling' : null; },
    wakeOk() { return !this.wakeBlock(); },
    /** Opens the call, or hangs up the open one. opts.hello: what the listening bubble says until they talk. */
    async toggle(opts = null) {
      if (brain) return hangUp('tap');
      if (opening) return hangUp('tap');
      if (noticing) return; // the first call's card is up: its answer opens the call or not
      if (blocked()) return;
      offer?.abort(); // a new call: the last one's Switch to Classic, ignored, goes
      if (notice) {
        const asked = noticing = new AbortController();
        let go = false;
        try { go = await notice(asked.signal); } finally { if (noticing === asked) noticing = null; }
        if (asked.signal.aborted) return; // hung up while it was asked
        if (!go) { pending = []; return; } // Not now: no call, and a crop waiting for it is dropped
      }
      const me = ++call;
      opening = true; how = opts;
      ui({ kind: 'live', state: 'connecting', hint: $t('Live · Connecting…') });
      let b;
      const mine = createGate({ brain: () => brain, now, log, ...gate, emit: (e) => onEvent(me, e) });
      try { b = await makeBrain(mine.event); } catch (err) {
        if (me !== call) return;
        dropOpening();
        return fail('network', err?.message);
      }
      if (me !== call) return b.stop(); // hung up (a mode switch, sleep) while it was being made
      opening = false;
      brain = b; guard = mine;
      stats = newStats();
      messages = []; heardFrom = 0; words = { user: { text: '', kept: 0 }, jarvis: { text: '', kept: 0 } };
      log('live_start', {});
      stirred(); idleCheck();
      await b.start();
    },
    hangUp, blocked,
    /** A problem outside the call itself (the helper's mic): hang up and show the card. */
    fail,
    pcm(data) {
      if (!brain) return;
      brain.pushAudio(data);
      const { rms, ms } = frameLevel(data);
      stats.ms += ms; stats.sq += rms * rms * ms; stats.peak = Math.max(stats.peak, rms);
      if (!speechId || cut || speechId === lastCut?.id) { loudMs = 0; return; }
      loudMs = rms >= loud.rms ? loudMs + ms : 0;
      if (loudMs < loud.holdMs) return;
      // He seems to be talking over her: hold her now; Gemini's `interrupted` follows and ends the turn.
      loudMs = 0; stats.cuts++;
      lastCut = { id: speechId, at: now() };
      cut = { ...lastCut, ended: false, chunks: 0, timer: setTimeout(() => settleCut('timeout'), confirmMs) };
      ui({ kind: 'speech', id: speechId, pause: true });
      log('live_cut', { rms: +rms.toFixed(4), leftMs: Math.round(Math.max(0, playEnd - now())) });
    },
    pushImage(data, mimeType) { show(data, mimeType); },
    /** A crop for the call: straight in when it is up, held until it is listening while it connects, and it opens a call when there is none. */
    async look(data, mimeType) {
      pending.push([data, mimeType]);
      if (!brain && !opening) await this.toggle();
      if (brain && ready) for (const [d, m] of pending.splice(0)) show(d, m);
    },
    /** draw's speak() while the call is open: the line is said by her after the tool answers ('later'). */
    say: () => (brain ? 'later' : false),
    /**
     * draw's overlay messages while the call is open: a segment is held until her voice for it (true: held). The tool
     * is told it started, so it answers and she can say the lines.
     */
    holdDraw(m) {
      if (!brain || m?.kind !== 'agent' || m.e?.type !== 'draw') return false;
      const { id, seg } = m.e;
      if (!held.has(id)) held.set(id, { segs: [], answered: false, timer: null });
      held.get(id).segs.push(m);
      holdTimer(id);
      setImmediate(() => inkStarted(id, seg)); // after draw starts waiting for it
      return true;
    },
    /** Busy: a call is open and something is going on in it (she's talking or thinking, or a tool runs). */
    busy: () => !!brain && !brain.quiet(),
    /** A background agent's news for the open call; false when there's no call to take it. */
    news(text) { if (!brain) return false; brain.news(text); return true; },
  };
}

/**
 * Holding the highlight keys (⌃⌘) in Live (the voice helper's live_open): open the call right away, so she listens
 * while the circle is drawn. quiet runs first, to stop a Classic reply. An open call is left as it is (a hold never
 * hangs up). True: a call was opened.
 */
export async function openForHighlight(call, { quiet = () => {} } = {}) {
  if (call.open) { heldOpen.delete(call); return false; }
  heldOpen.add(call);
  quiet();
  await call.toggle();
  return true;
}

// The calls the latest highlight hold opened (openForHighlight), so a shortcut caught later hangs up only those.
const heldOpen = new WeakSet();

/**
 * The highlight hold was a shortcut after all (a slow ⌃⌘Q, a ⌃⌘-click; the voice helper's live_cancel): hang up the
 * call that hold opened, even while it's still connecting. A call that was already open is left alone. True: hung up.
 */
export function cancelHighlightOpen(call) {
  if (!heldOpen.has(call)) return false;
  heldOpen.delete(call);
  return call.hangUp('shortcut');
}

/**
 * A circle drawn with the highlight keys in a call (the voice helper's live_look): the circled shot goes in as a look, the
 * same as ⌃⌥A's crop, so it opens a call when there is none. prepare/read/remove: the file steps (sidekick passes
 * fitImage and node:fs); the file is the helper's temp shot and is removed either way. quiet: run before a call opens,
 * to stop a Classic reply still streaming or speaking. False: no area to look at, or listening is paused (blocked).
 */
export async function lookAtArea(call, area, { prepare = async () => {}, read, remove = () => {}, quiet = () => {} }) {
  const file = area?.file;
  if (typeof file !== 'string' || !file) return false;
  try {
    if (call.blocked()) return false;
    if (!call.open) quiet(); // opening a call: stop a Classic reply first, the same as a tap of the talk chord
    await prepare(file);
    await call.look(await read(file), 'image/png');
    return true;
  } finally { remove(file); }
}
