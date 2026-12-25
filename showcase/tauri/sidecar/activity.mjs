// What Jarvis is doing and has done, in plain words, for the panel: "Reading notes.md" while a tool runs,
// then "Read notes.md" in the recent list. Only names a file, app or site,
// never a path, a command or what was typed.
import { quoted } from './forget.mjs';
import { $t } from './i18n.mjs';

// Either slash, whatever the OS: a Windows path must never show in full on a Mac, or the other way round.
const base = (p) => String(p ?? '').split(/[\\/]+/).filter(Boolean).at(-1) || $t('a folder');
const host = (u) => { try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch { return $t('a page'); } };
const short = (s, n = 28) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const appOf = (t) => { t = String(t ?? '').trim(); return !t || t === 'screen' || t === 'front' || t === 'all' || t.startsWith('window:') ? '' : short(t, 20); };

// [while it runs, once it's done] for a tool call; null for the ones that aren't worth a line.
export function describe(name, args = {}) {
  switch (name) {
    case 'take_screenshot': { const a = appOf(args.target); return a ? [$t`Looking at ${a}`, $t`Looked at ${a}`] : [$t('Looking at your screen'), $t('Looked at your screen')]; }
    case 'list_windows': return [$t('Checking your windows'), $t('Checked your windows')];
    case 'read_window': { const a = appOf(args.target); return a ? [$t`Reading ${a}`, $t`Read ${a}`] : [$t('Reading a window'), $t('Read a window')]; }
    case 'act_in_app': { const a = appOf(args.target); return a ? [$t`Working in ${a}`, $t`Worked in ${a}`] : [$t('Working in an app'), $t('Worked in an app')]; }
    case 'draw': return (args.beats ?? []).length ? [$t('Drawing on your screen'), $t('Drew on your screen')] : [$t('Changing the drawing'), $t('Changed the drawing')];
    case 'see_photo': return args.url ? [$t`Looking at a picture on ${host(args.url)}`, $t`Looked at a picture on ${host(args.url)}`] : [$t('Looking at a picture'), $t('Looked at a picture')];
    case 'read_file': return [$t`Reading ${short(base(args.path))}`, $t`Read ${short(base(args.path))}`];
    case 'list_files': return [$t`Looking in ${short(base(args.dir))}`, $t`Looked in ${short(base(args.dir))}`];
    case 'search_files': return [$t('Searching your files'), $t('Searched your files')];
    case 'write_file': return [$t`Saving ${short(base(args.path))}`, $t`Saved ${short(base(args.path))}`];
    case 'run_command': return [$t('Running a command'), $t('Ran a command')];
    case 'web_fetch': return [$t`Opening ${host(args.url)}`, $t`Read ${host(args.url)}`];
    case 'web_search': return [$t('Searching the web'), $t('Searched the web')];
    case 'remember_commitment': return [$t('Adding a reminder'), $t('Added a reminder')];
    case 'update_commitment': return [$t('Updating a reminder'), $t('Updated a reminder')];
    case 'forget_fact': return [$t('Forgetting it'), $t('Forgot it')];
    case 'start_focus': return [$t('Starting a focus block'), $t('Started a focus block')];
    case 'stop_focus': return [$t('Ending the focus block'), $t('Ended the focus block')];
    case 'snooze_reminder': return [$t('Snoozing a reminder'), $t('Snoozed a reminder')];
    case 'use_skill': return [$t`Following ${short(args.name)}`, $t`Followed ${short(args.name)}`];
    case 'save_skill': return [$t`Learning ${short(args.name)}`, $t`Learned: ${short(args.name)}`];
    case 'forget_skill': return [$t('Forgetting a skill'), $t('Forgot a skill')];
    case 'add_connection': return args.name ? [$t`Connecting ${short(args.name)}`, $t`Connected ${short(args.name)}`] : [$t('Checking connections'), $t('Checked connections')];
    case 'remove_connection': return [$t`Removing ${short(args.name)}`, $t`Removed ${short(args.name)}`];
    case 'connection_tools': return [$t`Checking ${short(args.server)}`, $t`Checked ${short(args.server)}`];
    case 'use_connection': return [$t`Using ${short(args.server)}`, $t`Used ${short(args.server)}`];
    case 'schedule_job': return [$t`Scheduling ${short(args.title)}`, $t`Scheduled ${short(args.title)}`];
    case 'update_job': return args.action === 'run_now' ? [$t('Starting a job'), $t('Started a job')] : [$t('Updating a job'), $t('Updated a job')];
    case 'open': {
      const t = String(args.target ?? '');
      const what = /^https?:\/\//i.test(t) ? host(t) : short(base(t));
      return [$t`Opening ${what}`, $t`Opened ${what}`];
    }
    default: return null;
  }
}

// The recent list: newest first, at most `max` lines. A failed tool says so, and one
// they said no to says that instead (no: 'esc', 'timeout' for no answer, or anything else for a no given another way).
export function createActivity({ max = 12, now = () => Date.now() } = {}) {
  const recent = [];
  const running = new Map();
  const add = (kind, text) => { recent.unshift({ at: now(), kind, text }); recent.length = Math.min(recent.length, max); };
  return {
    recent,
    asked(text) { add('ask', short(text, 80)); },
    // A drawing handed part of the work on: said in the list like anything else it did.
    handoff(task) { add('did', $t`Handed off: ${short(task, 60)}`); },
    // A skill the learning pass kept, so nothing is learned silently.
    learned(name, updated = false) { add('did', updated ? $t`Improved: ${short(name, 60)}` : $t`Learned: ${short(name, 60)}`); },
    // A memory put right on its own (the memory pass): the old words and the new ones.
    replaced(old, text) { add('did', $t`I updated a memory: “${short(quoted(old), 60)}” to “${short(quoted(text), 60)}”`); },
    // Every tool is tracked, even ones with no line, so stopped() can say which never finished.
    start(id, name, args) { const d = describe(name, args); running.set(id, d); return d?.[0] ?? null; },
    end(id, isError, no = null) {
      const d = running.get(id); running.delete(id);
      if (!d) return;
      const [doing, done] = d.map((s) => s.charAt(0).toLowerCase() + s.slice(1));
      if (isError && no === 'timeout') add('late', $t`No answer: ${doing}`);
      else if (isError && no) add('no', no === 'esc' ? $t`Declined with Esc: ${doing}` : $t`Declined: ${doing}`);
      else add(isError ? 'bad' : 'did', isError ? $t`Couldn't finish: ${done}` : d[1]);
    },
    // What it's doing right now (the newest tool still running), or null.
    doing() { return [...running.values()].filter(Boolean).at(-1)?.[0] ?? null; },
    // The request ended: the ids of tools that never reported back (it was cancelled mid-call).
    stopped() { const left = [...running.keys()]; running.clear(); return left; },
  };
}
