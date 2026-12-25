// Which windows had a screen about money in them (presslock.mjs moneyScreen), so the lock still holds on the page a payment
// goes on to, whatever that one shows. In a file of its own: the app and a background agent are two processes. It holds each
// window's number, its app and a digest of the site: never an address, a title nor a word of the screen. A file that is
// there and can't be read, or written, counts as a mark: nobody knows what it has.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataPaths } from './datadir.mjs';

const MOST = 500, MAX_BYTES = 4 << 20;
const appOf = (read) => String(read?.window?.app ?? '').trim().toLowerCase();
const winsOf = (read) => [...new Set([read.window.id, ...(Array.isArray(read.windows) ? read.windows : []).map((w) => w?.id)])].filter(Number.isFinite);
/** A digest of the site an address is on; '' with none (an app's own window). */
function siteOf(url) {
  if (!url) return '';
  let site;
  try { const u = new URL(url); site = u.hostname.toLowerCase().replace(/^www\./, '') || u.protocol; } catch { site = String(url); }
  return createHash('sha256').update(site).digest('hex').slice(0, 16);
}
const isMark = (m) => !!m && Number.isFinite(m.win) && typeof m.app === 'string' && typeof m.site === 'string' && Array.isArray(m.wins);
const same = (a, b) => a.win === b.win && a.app === b.app && a.site === b.site;

export function createMarks({ file = () => path.join(dataPaths().dir, 'money-windows.json') } = {}) {
  let mine = []; // this process's own, should the file not be written
  let chain = null; // after a press of Balu's on one of them: { turn, app, wins, led (is it still where that led?) }, for the site it leads to
  let unsaved = false; // the last one couldn't be written: another process doesn't know of it
  // doubt: 'spoiled' (what's there isn't a list: a new one takes its place) or 'shut' (it can't be read now).
  function saved() {
    let text;
    try {
      const st = fs.lstatSync(file());
      if (!st.isFile() || st.size > MAX_BYTES) return { list: [], doubt: 'spoiled' };
      text = fs.readFileSync(file(), 'utf8');
    } catch (err) { return { list: [], doubt: err?.code === 'ENOENT' ? '' : 'shut' }; }
    try { return { list: JSON.parse(text).filter(isMark), doubt: '' }; } catch { return { list: [], doubt: 'spoiled' }; }
  }
  const all = (list = saved().list) => [...list, ...mine.filter((m) => !list.some((x) => same(x, m)))];
  const marked = (read) => { const win = read.window.id, app = appOf(read), site = siteOf(read.url); return all().some((m) => m.app === app && (m.win === win ? !m.site || !site || m.site === site : !m.wins.includes(win) && m.site === site)); };
  const led = (read, turn) => !!chain && chain.turn === turn && chain.app === appOf(read) && (read.window.id === chain.win || !chain.wins.includes(read.window.id));
  function save(list) {
    const f = file(), tmp = `${f}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, JSON.stringify(list.slice(-MOST)), { mode: 0o600 });
      fs.renameSync(tmp, f);
      unsaved = false;
    } catch { unsaved = true; try { fs.rmSync(tmp, { force: true }); } catch { /* nothing there */ } } // (`mine` still has them)
  }
  /** Another app is in front, or worked in: a window with no address is only known until then. */
  function sawApp(name) {
    const app = String(name ?? '').trim().toLowerCase(), gone = (m) => !m.site && m.app !== app;
    if (!app) return;
    if (chain && !chain.site && chain.app !== app) chain = null;
    const { list, doubt } = saved(), known = all(list);
    if (!known.some(gone)) return;
    mine = mine.filter((m) => !gone(m));
    if (!doubt) save(known.filter((m) => !gone(m)));
  }
  /** This window has a screen about money in it. */
  function add(read) {
    if (!Number.isFinite(read?.window?.id)) return;
    const m = { win: read.window.id, app: appOf(read), site: siteOf(read.url), wins: winsOf(read) }, { list, doubt } = saved();
    if (!mine.some((x) => same(x, m))) mine = [...mine.slice(-MOST), m];
    if (doubt !== 'shut' && !list.some((x) => same(x, m))) save(all(list));
  }
  return {
    sawApp,
    add,
    /** Does a payment's mark hold for this window, as it was just read? The page a press there led to gets one of its own. */
    holds(read, turn) {
      if (!Number.isFinite(read?.window?.id)) return false;
      if (led(read, turn)) { if (chain.led) add(read); return true; }
      return unsaved || !!saved().doubt || marked(read);
    },
    /** Balu presses something there: where it leads, in this request, is still the payment. */
    pressed(read, turn) { if (Number.isFinite(read?.window?.id)) chain = { turn, win: read.window.id, app: appOf(read), site: siteOf(read.url), wins: winsOf(read), led: marked(read) }; },
    /** Another tab isn't where it led: it asks in this request, with no mark of its own. */
    aside() { if (chain) chain.led = false; },
    /** The window a payment's press was in, when nobody has looked yet at where it led. */
    toSee: (turn) => (chain?.led && chain.turn === turn ? chain.win : null),
    /** An address opened on purpose isn't where the payment led. */
    leave() { chain = null; },
  };
}

/**
 * One card of the lock at a time, in the app and its background agents: while it waits for an answer, and until its press is
 * done, nobody else types or presses anything. In a file too, with a number and nothing else: whoever has it keeps touching
 * it, so one left behind (its process gone, or silent for a while) holds nobody. Each card has a name of its own, and only
 * who holds the claim to clear that very one takes it away, moved aside and looked at first: nobody clears a newer one.
 */
let cardHere = null; // the one open in this process
const BEAT_MS = 700, SILENT_MS = 3500, CLAIM_MS = 60_000, EMPTY_MS = 2000;
export function createCard({ file = () => path.join(dataPaths().dir, 'money-card.json') } = {}) {
  let watched = null; // { mark, since }: another process's, as it was last seen to change
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (err) { return err?.code === 'EPERM'; } };
  const gone = (f) => { try { fs.rmSync(f, { recursive: true, force: true }); } catch { /* it stays */ } };
  /** Which card a file is: its own name, or, with none in it, the file itself. */
  function nameOf(f) {
    let st, own;
    try { st = fs.statSync(f); } catch { return null; }
    try { own = /^\d+ ([0-9a-f]{12})$/.exec(fs.readFileSync(f, 'utf8').slice(0, 200))?.[1]; } catch { /* a folder, or it can't be read */ }
    return own ?? `${st.ino}-${Math.trunc(st.mtimeMs)}`;
  }
  /** Takes away the card with this name, if it's still the one there. The claim to it is made only once: another one, only after the claim of a process that died (one with nothing to read in it was left as it was written). */
  function clear(name) {
    const f = file(), claims = [];
    for (let n = 0; n < 20; n++) {
      const c = `${f}.${name}.${n}`;
      claims.push(c);
      try { fs.writeFileSync(c, String(process.pid), { mode: 0o600, flag: 'wx' }); break; } catch (err) { if (err?.code !== 'EEXIST') throw err; }
      let pid = 0;
      try { pid = +fs.readFileSync(c, 'utf8'); } catch { /* it can't be read */ }
      try { if ((!pid || alive(pid)) && Date.now() - fs.statSync(c).mtimeMs < (pid ? CLAIM_MS : EMPTY_MS)) return false; } catch { return false; }
      if (n === 19) return false;
    }
    try {
      if (nameOf(f) !== name) return false;
      const aside = `${f}.${name}.old`;
      fs.renameSync(f, aside);
      if (nameOf(aside) === name) { gone(aside); return true; }
      try { fs.linkSync(aside, f); } catch { /* another one is there by now */ }
      gone(aside);
      return false;
    } finally { claims.forEach(gone); }
  }
  /** The one another process has open now, or null. */
  function theirs() {
    let text, at;
    try { text = fs.readFileSync(file(), 'utf8').slice(0, 200); at = fs.statSync(file()).mtimeMs; } catch { watched = null; return null; }
    const mark = `${text} ${at}`, pid = +/^(\d+) /.exec(text)?.[1];
    if (watched?.mark !== mark) watched = { mark, since: performance.now() };
    return pid === process.pid || (pid && !alive(pid)) || performance.now() - watched.since > SILENT_MS ? null : text || 'new'; // (empty: being written)
  }
  return {
    /** Has somebody else a card open? mine: what take gave, if anything. */
    busy: (mine = null) => (cardHere ? cardHere !== mine : !!theirs()),
    /** Takes it: what ends it, or null (somebody else has it). */
    take() {
      if (cardHere || theirs()) return null;
      const f = file(), text = `${process.pid} ${randomBytes(6).toString('hex')}`, isMine = () => { try { return fs.readFileSync(f, 'utf8') === text; } catch { return false; } };
      let beat = null;
      try {
        fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
        const old = nameOf(f);
        if (old && (theirs() || !clear(old))) return null; // (left behind, or not: somebody else is at it)
        try { fs.writeFileSync(f, text, { mode: 0o600, flag: 'wx' }); } catch (err) { if (err?.code === 'EEXIST') return null; throw err; }
        if (!isMine()) return null;
        beat = setInterval(() => { if (isMine()) try { const now = new Date(); fs.utimesSync(f, now, now); } catch { /* the next one */ } }, BEAT_MS);
        beat.unref?.();
      } catch { /* no file: it still holds in this process, and each press is looked at again after its yes */ }
      const end = () => { if (cardHere !== end) return; cardHere = null; clearInterval(beat); if (isMine()) try { clear(text.split(' ')[1]); } catch { /* silent from here on */ } };
      return (cardHere = end);
    },
  };
}
