// Jarvis's own brain inside a Gemini Live call (live.mjs): the same prompt Classic builds, plus a few lines for talking
// out loud, and the same tools. The tools are declared to Gemini here, in one place, and every call Gemini makes runs
// through that tool's own execute, so Allow prompts, allowActions, skipAllow and read-only folders work as in Classic.
// Everything else (the hotkey, playback, captions, the panel) stays with the caller, which hears it through emit():
// every live.mjs event except toolCall/toolCancel (handled here), plus
//   {type:'tool', id, name, args}      a tool started (args as Gemini sent them)
//   {type:'toolEnd', id, name, ok, output}  it finished (ok false: it failed, was refused or was cancelled); output: its
//                                      answer's text or error (none when cancelled)
// A cancelled call (they cut in) is aborted and gets no answer. A picture in a tool's result (a screenshot) goes into
// the call as an image, its text as the answer; a slow tool's result may carry the Live API's scheduling ('SILENT':
// taken in without talking about it). news() holds a background agent's report until the call is quiet.
import { resolveToolSchema } from '@kenkaiiii/gg-ai';
import { unknownToolMessage } from '@kenkaiiii/gg-agent';
import { createLive, val } from './live.mjs';
import { SLOW_TOOLS } from './tools.mjs';

// Privacy (Gemini's free tier: Google may use what it gets). What comes from a connected app (e-mail, a sheet, a doc,
// the calendar, any MCP or Composio connection) never goes to Gemini: these tools are never declared to it, and
// app requests go to Claude through ask_claude_apps (liveclaude.mjs), which shows the answer on screen and hands
// Gemini only a neutral line. CONNECTION_TOOLS: the ones kept from Gemini; APP_CONTENT_TOOLS: the ones whose results
// carry app content (scrubPrivate takes them out of a conversation before it goes to Gemini or into memory).
export const APPS_TOOL = 'ask_claude_apps';
export const CONNECTION_TOOLS = new Set(['use_connection', 'connection_tools']);
export const APP_CONTENT_TOOLS = new Set(['use_connection']);
/** The tools Gemini may have: all but the connection ones. */
export const geminiTools = (tools) => tools.filter((t) => !CONNECTION_TOOLS.has(t.name));
/** Is this model one of Google's (on its own API or through a router such as OpenRouter)? A local model never is. */
export const isGoogleModel = (provider, model) => provider === 'gemini' || (provider !== 'local' && /(^|[/:])gemini/i.test(String(model ?? '')));
export const KEPT_OFF = '[content from a connected app: kept off this model]';
/**
 * A conversation with what came from connected apps taken out: in each request (a user message up to the next one),
 * from its first app-content tool call on, tool results and the assistant's text are replaced by KEPT_OFF and tool
 * call arguments emptied (a reply or a tool call may repeat that content). Tool call names and ids stay, so the
 * calls and results still pair up. Messages without it are returned as they were (the same objects).
 */
export function scrubPrivate(messages, names = APP_CONTENT_TOOLS) {
  let tainted = false, changed = false;
  const out = messages.map((m) => {
    if (m.role === 'user') { tainted = false; return m; }
    if (m.role === 'assistant' && Array.isArray(m.content)) {
      let touched = false;
      const content = m.content.map((p) => {
        if (p.type === 'tool_call' && names.has(p.name)) tainted = true;
        if (!tainted) return p;
        touched = true;
        return p.type === 'text' ? { ...p, text: KEPT_OFF } : p.type === 'tool_call' ? { ...p, args: {} } : p.type === 'thinking' ? null : p;
      }).filter(Boolean);
      if (!touched) return m;
      changed = true;
      return { ...m, content };
    }
    if (m.role === 'assistant' && tainted) { changed = true; return { ...m, content: KEPT_OFF }; }
    if (m.role === 'tool' && tainted) { changed = true; return { ...m, content: m.content.map((r) => ({ ...r, content: KEPT_OFF })) }; }
    return m;
  });
  return changed ? out : messages;
}

export const liveGuidance = (language = 'Brazilian Portuguese') => `You're in a live voice call: everything you say is heard out loud, the moment you say it, and they can cut in any time. Talk like on the phone: one to three short sentences, plain words, contractions. No markdown, lists, emoji, links, code, file paths, bracketed cues or tags like [happy]: they'd be read aloud. Name the site, file or app instead. Before anything slow (the web, a page, an app, a command), say a short beat in their language, like "On it, one sec.", and keep talking with them while it runs. Looking at their screen is quick: look first and say nothing about it until you have the result, then only what it shows. You don't know what's on their screen until you look in this request; never answer that from what you saw or said before. When a result comes back, tell them briefly. Never say you don't know something about them before looking it up with your tools (their second brain, if they have one). Reply in the language they're speaking and keep that one language for the whole call: never switch because a bit of audio was unclear or sounded foreign, only when they clearly switch themselves. If you're not sure, use ${language}.`;

// Looking at the screen blocks the call: free to talk meanwhile, she'd say what's on it before seeing it.
const LOOKING = new Set(['take_screenshot', 'read_window', 'list_windows']);
const LIVE_SLOW = new Set([...SLOW_TOOLS].filter((name) => !LOOKING.has(name)));
/** The tools as Live function declarations: [{functionDeclarations}] for the session's config.tools. gemini-live-1 takes
 *  a tool with no behavior as NON_BLOCKING, so the quick ones say BLOCKING: she waits for their answer before talking. */
export function liveDeclarations(tools, slow = LIVE_SLOW) {
  const functionDeclarations = [];
  for (const t of tools) {
    let schema;
    try { schema = resolveToolSchema(t); } catch { continue; } // unconvertible schema: left out
    functionDeclarations.push({ name: t.name, description: t.description, parametersJsonSchema: schema, behavior: slow.has(t.name) ? 'NON_BLOCKING' : 'BLOCKING' });
  }
  return [{ functionDeclarations }];
}

const stripNulls = (v) => (Array.isArray(v) ? v.map(stripNulls)
  : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, stripNulls(x)])) : v);
const parse = (tool, args) => {
  try { return tool.parameters.parse(args); } catch (first) {
    try { return tool.parameters.parse(stripNulls(args)); } catch { throw first; }
  }
};

// A locale's English name ('pt-BR' → 'Brazilian Portuguese'); undefined for 'auto'.
const langName = (code) => {
  if (!code || code === 'auto') return undefined;
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; }
};
// A chosen speech language (a locale like 'ar-SA'), as a prompt line; '' for 'auto'.
export const langLine = (code) => (langName(code) ? `\nThey've set their language to ${langName(code)}: reply in it unless they speak another.` : '');

/**
 * tools: the tool array (or a function returning it, read on every connect and call). system: a function returning the
 * prompt Classic would send (personality, memory, second brain, focus, crew). The rest goes to createLive (key, model,
 * voice, connect). speechLang: 'auto' or a locale like 'ar-SA' (a value or a function, read on every connect); a locale
 * is named in the prompt and sent as speechConfig.languageCode (live.mjs), which sets the voice's accent.
 */
export function createLiveBrain({ emit, tools: allTools, system, slow = new Set([...LIVE_SLOW, APPS_TOOL]), speechLang = 'auto', ...liveOpts }) {
  const tools = () => geminiTools(val(allTools)); // never the connection ones (above), whatever the caller passes
  const running = new Map(); // call id → AbortController
  const held = []; // agent news waiting for a quiet moment
  const quiet = () => live.state === 'listening' && !running.size;
  const flush = () => { while (held.length && quiet()) live.pushNote(held.shift()); };
  const live = createLive({
    ...liveOpts,
    languageCode: speechLang,
    systemInstruction: () => `${val(system) ?? ''}\n\n${liveGuidance(langName(val(speechLang)))}${langLine(val(speechLang))}`,
    tools: () => liveDeclarations(val(tools), slow),
    emit: (e) => {
      if (e.type === 'toolCall') return batch(e.calls);
      if (e.type === 'toolCancel') return e.ids.forEach((id) => running.get(id)?.abort());
      emit(e);
      if (e.type === 'state') flush();
    },
  });

  // Parallel calls in one turn are answered together, one toolResponse per kind once the last of that kind is done:
  // one per result made her answer once per result. The quick (blocking) ones and the slow (NON_BLOCKING) ones go
  // separately, so a slow one never holds back what Gemini is waiting on. toolEnd fires as the answer goes out. A
  // cancelled call is dropped at once (its tool may ignore the abort) and gets no answer.
  function batch(calls) {
    for (const group of [calls.filter((c) => !slow.has(c.name)), calls.filter((c) => slow.has(c.name))]) if (group.length) answer(group);
  }
  async function answer(group) {
    const done = (await Promise.all(group.map(run))).filter(Boolean);
    for (const { id, name, ok, response } of done) emit({ type: 'toolEnd', id, name, ok, output: response.output ?? response.error });
    if (done.length) live.respond(done.map(({ id, name, response, scheduling }) => ({ id, name, response, ...(scheduling ? { scheduling } : {}) })));
    flush();
  }

  async function run({ id, name, args }) {
    const ac = new AbortController();
    running.set(id, ac);
    emit({ type: 'tool', id, name, args });
    const cancelled = new Promise((res) => ac.signal.addEventListener('abort', () => res(null), { once: true }));
    const work = (async () => {
      let response, scheduling, ok = false;
      try {
        const tool = val(tools).find((t) => t.name === name);
        if (!tool) throw new Error(unknownToolMessage(name, val(tools).map((t) => t.name)));
        const raw = await tool.execute(parse(tool, args), { signal: ac.signal, toolCallId: id });
        const content = typeof raw === 'string' ? raw : raw?.content ?? '';
        const parts = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
        for (const b of parts) if (b.type === 'image' && !ac.signal.aborted) live.pushImage(b.data, b.mediaType);
        const text = parts.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        response = { output: text };
        scheduling = raw?.scheduling;
        ok = true;
      } catch (err) {
        response = { error: err?.message || String(err) };
      }
      running.delete(id);
      if (ac.signal.aborted) flush();
      return ac.signal.aborted ? null : { id, name, ok, response, scheduling };
    })();
    const r = await Promise.race([work, cancelled]);
    if (!r) emit({ type: 'toolEnd', id, name, ok: false });
    return r;
  }

  return {
    get state() { return live.state; },
    start: () => live.start(),
    stop() {
      live.stop();
      held.length = 0;
      for (const ac of running.values()) ac.abort();
    },
    /** True when nothing is going on in the call: she isn't talking or thinking and no tool is running. */
    quiet,
    /** A background agent's news (newsDesk's enqueue text): into the call now if quiet, else at the next quiet moment. */
    news(text) { held.push(String(text)); flush(); },
    pushAudio: (pcm) => live.pushAudio(pcm),
    pushImage: (data, mimeType) => live.pushImage(data, mimeType),
    /** A line for her to answer now (livegate.mjs). */
    pushNote: (text) => live.pushNote(text),
  };
}
