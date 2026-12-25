// The voice's gate in a Live call, between Gemini (livebrain.mjs) and the call (livecall.mjs). Gemini can't be made to use a
// tool nor to cancel a reply, so when they ask about their screen, or where something is in Balu, and she answers without
// looking, that answer is dropped here before anyone hears it: the picture or the exact path goes in, and she's asked again,
// once. Any other talk goes straight through: the same event, in the same call, with no wait and nothing kept.
import { placeNote } from './findapp.mjs';
import { $k, $t } from './i18n.mjs';

/** The gate's one switch: false, and every call runs as if there were no gate. */
export const LIVE_GATE = true;
// The longest a question that was recognised waits for its answer, from the first thing held back (or from their last
// words, when nothing came). The picture's own limit is shorter, so there's time left for the second answer.
export const GATE_MAX_MS = 5000;
export const GATE_LOOK_MS = 2500;
export const CANT_SEE = $k("I couldn't see your screen.");
const LOOKS = new Set(['take_screenshot', 'read_window', 'list_windows']); // her own looks at the screen (livebrain.mjs LOOKING)

/**
 * emit(event): the call's own handler. screenAsk(text), appAsk(text) → a place found or null, claims(text): the detectors
 * (screenask.mjs, appask.mjs). look(words, signal) → { text, image, app, layer } or null: Balu's own look. placed(hit): a
 * place was used. brain(): what pushes into the call (pushImage, pushNote). → { event, shown, stop }: event takes the
 * brain's events; shown(): a picture they chose went in; stop(): the call is over.
 */
export function createGate({ emit, screenAsk = () => false, appAsk = () => null, claims = () => false, look = async () => null, placed = () => {}, brain, now = Date.now, timers = { set: setTimeout, clear: clearTimeout }, log = () => {}, on = LIVE_GATE }) {
  if (!on) return { event: emit, shown() {}, stop() {} };
  let text = '', from = 0, cutAt = 0; // their words this turn; where this request's begin; where they last cut in
  let r = null; // the request: { words, screen, app, ended, held, noted, over, photo, got, in, early, t0, timer, … }
  let reply = null; // her reply coming in: { at, id, out: some of it was let through (said: its words), drop, seen: it began after the picture }
  let skip = ''; // the words of it that were dropped (a caption is the whole reply so far)
  let did = {}, crop = false; // looked up by herself since her last reply; a picture they chose, for the next request
  const running = new Map(); // her tools at work: id → name
  let real = null, told = null; // the call's state, and the one the call was told

  const place = () => (r.app && (r.app.sure || r.ended) ? r.app : null); // not sure: only once they've finished talking
  const asked = () => !!(r.screen || place());
  const kind = () => (r.screen && place() ? 'both' : r.screen ? 'screen' : 'app');
  const holding = () => !!r?.held && !r.over;
  const consulted = () => (r.screen && did.screen) || (place() && did.app);
  const looking = () => [...running.values()].some((n) => LOOKS.has(n) || n === 'find_in_app');
  const tell = (state) => { if (told !== state) { told = state; emit({ type: 'state', state }); } };
  const sync = () => tell(real === 'speaking' && (!reply || reply.drop) ? 'listening' : real);
  const pass = (e) => { if (e.type === 'state') told = e.state; emit(e); };
  const request = () => ({ words: '', screen: false, app: null, crop });

  const finish = (how) => {
    if (!r || r.over) return;
    if (asked()) log('live_gate', { kind: kind(), how, ms: r.held || how === 'timeout' ? Math.round(now() - r.t0) : 0, app: r.got?.app ?? null, layer: r.got?.layer ?? null });
    r.over = true;
    timers.clear(r.timer); timers.clear(r.photoTimer);
    r.stop?.abort();
  };
  const clock = () => { timers.clear(r.timer); r.t0 = now(); r.timer = timers.set(late, GATE_MAX_MS); r.timer?.unref?.(); };
  // The time is up: whatever comes next goes through (never the answer dropped), and the honest line is shown and kept:
  // not seen, or seen and still no answer.
  function late() {
    if (!r || r.over) return;
    const hit = place(), line = [r.screen ? $t(r.in ? 'Hmm. Try again?' : CANT_SEE) : '', hit ? hit.results.places[0].path : ''].filter(Boolean).join(' ');
    finish('timeout');
    if (!looking()) { // else she's looking right now, and they can see it
      if (hit) placed(hit);
      emit({ type: 'caption', who: 'jarvis', text: line, done: true, gate: true });
    }
    sync();
  }

  function photo() {
    if (r.photo) return;
    const me = r; me.photo = 'taking'; me.stop = new AbortController();
    const done = (got) => {
      if (me.photo !== 'taking') return;
      timers.clear(me.photoTimer);
      me.photo = got?.image ? 'ready' : 'failed'; me.got = got?.image ? got : null;
      if (me !== r || me.over) return;
      show();
      if (me.held) note();
    };
    me.photoTimer = timers.set(() => { done(null); me.stop.abort(); }, GATE_LOOK_MS); me.photoTimer?.unref?.();
    try { Promise.resolve(look(me.words, me.stop.signal)).then(done, () => done(null)); } catch { done(null); }
  }
  const show = () => { if (r.screen && r.got && !r.in) { r.in = true; brain()?.pushImage(r.got.image.data, r.got.image.mediaType); } };

  // Her answer to a recognised question is coming, or already being heard (their words can be written down late).
  function judge() {
    if (!asked()) return;
    if (consulted()) return finish('looked');
    if (reply.seen && !place()) return finish('passed');
    hold();
  }
  function hold() {
    r.held = true; reply.drop = true; skip = reply.said ?? '';
    clock();
    if (reply.out) emit({ type: 'interrupted', gate: true }); // stops what they were hearing
    tell('thinking');
  }
  // Asks again, once: when the dropped answer is over and the picture is in (or won't come).
  function note() {
    if (r.noted || reply || looking() || r.photo === 'taking') return;
    r.noted = true;
    const hit = place();
    if (hit) placed(hit);
    brain()?.pushNote(`(From the app: they didn't hear your last answer, because it was given without looking. They asked: "${r.words}". ${[
      r.screen && (r.got ? r.got.text : 'Their screen could not be seen: say only that you couldn\'t see it, and nothing about what may be on it.'),
      hit && `${placeNote(hit)}.`,
    ].filter(Boolean).join(' ')} Answer now, only from this, in their language.)`);
  }

  function begin() {
    reply = { at: text.length, seen: !!r?.in && !r.early };
    if (!r || r.over) return;
    if (r.held) { if (r.noted) finish('redone'); else reply.drop = true; return; }
    r.ended = true;
    judge();
  }
  function ended() {
    const was = reply;
    reply = null; did = {};
    if (holding()) return note();
    if (was) { crop = false; if (r) { finish('passed'); r.over = true; } }
  }

  // Their words so far, already passed on.
  function hear() {
    if (!r || r.over || r.crop) return;
    if (r.held) { if (!r.noted) r.words = text.slice(from).trim(); return; }
    const fresh = text.slice(cutAt), words = text.slice(from);
    r.words = words.trim();
    r.screen = screenAsk(words) || (cutAt > from && screenAsk(fresh));
    const hit = appAsk(fresh);
    r.app = hit && placeNote(hit) ? hit : null;
    if (r.screen) { photo(); show(); }
    if (reply || consulted()) return judge();
    if (asked() && !running.size) clock(); else timers.clear(r.timer);
  }

  function event(e) {
    switch (e.type) {
      case 'turn': {
        const was = holding();
        finish('dropped');
        r = request(); text = ''; from = cutAt = 0;
        if (reply) reply.at = 0; // she's already answering: their words are written down late
        if (was) sync();
        return pass(e);
      }
      case 'state':
        real = e.state;
        if (e.state === 'closed') { stop(); return pass(e); }
        if (e.state === 'listening') ended();
        else if (e.state === 'speaking' && !reply) begin();
        else if (e.state === 'thinking' && r && !r.in) r.early = true; // thinking of an answer already, unless it's a tool
        return holding() ? tell('thinking') : pass(e);
      case 'audio':
        if (reply?.id && e.id !== reply.id) { if (reply.drop && holding()) reply.id = null; else ended(); } // another reply
        if (!reply) begin();
        reply.id = e.id;
        if (reply.drop) return;
        reply.out = true;
        return pass(e);
      case 'audioEnd':
        if (!reply?.drop) pass(e);
        return;
      case 'caption':
        if (e.who === 'user') {
          pass(e); text = e.text;
          if (e.done) { text = ''; from = cutAt = 0; } else hear();
          return;
        }
        if (!reply) begin();
        // The second net: she says what's on their screen, and nothing was looked at.
        if (!reply.drop && r && !r.over && !r.crop && !r.in && !did.any && r.words && claims(e.text)) { r.screen = true; photo(); hold(); }
        if (reply.drop) { skip = e.done ? '' : e.text; return; }
        reply.out = true; reply.said = e.text;
        if (skip && e.text.startsWith(skip)) { const rest = e.text.slice(skip.length).trimStart(); if (rest || e.done) pass({ ...e, text: rest }); } else pass(e);
        if (e.done) skip = '';
        return;
      case 'tool':
        running.set(e.id, e.name);
        if (r) { r.early = false; if (!r.held) timers.clear(r.timer); }
        return pass(e);
      case 'toolEnd': {
        const name = running.get(e.id) ?? e.name;
        running.delete(e.id);
        if (e.ok) { did.any = true; if (LOOKS.has(name)) did.screen = true; if (name === 'find_in_app') did.app = true; }
        pass(e);
        if (e.ok && reply?.drop && (LOOKS.has(name) || name === 'find_in_app') && (!r || r.over || consulted())) reply.drop = false; // what follows is from what she looked up
        if (!r || r.over || !asked()) return;
        if (consulted()) { finish('looked'); return sync(); }
        if (r.held) note(); else if (!reply && !running.size) clock();
        return;
      }
      case 'interrupted': { // they cut in: it all starts over, from the words after that reply began
        const at = reply ? reply.at : text.length;
        if (r && (r.over || asked())) from = at;
        finish('dropped');
        cutAt = at; skip = ''; did = {}; reply = null; r = request();
        return pass(e);
      }
      default:
        pass(e);
    }
  }
  function stop() { finish('dropped'); r = reply = null; text = skip = ''; did = {}; running.clear(); }

  return {
    event, stop,
    /** A picture they chose (a circled area, a crop) went into the call: it's what they mean, so nothing is held. */
    shown() { crop = true; if (r && !r.held && !r.over) { finish('looked'); r.over = r.crop = true; } },
  };
}
