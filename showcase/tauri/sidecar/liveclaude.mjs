// Claude inside a Live call: Gemini hears and talks, and hands what needs real thinking (analysis, comparing, planning,
// long or careful text) to Claude through ask_claude. The tool doesn't block the call (SLOW_TOOLS, so NON_BLOCKING): they
// keep talking while Claude works, and talking over her doesn't stop it. What stops it: cancel_claude, a new question,
// hanging up. Claude runs on the app's own "Sign in with Claude" (claudecode.mjs), never on an API key, and when it isn't
// signed in or fails the tool says so: no other model answers in its place.
import { getModel } from '@kenkaiiii/gg-core';
import { z } from 'zod';
import { agentEvents } from './agentstream.mjs';
import { ClaudeCodeAgent } from './claudecode.mjs';

// The quickest Claude: in a call the wait is what's felt. settings.json's liveClaudeModel picks another (claude-sonnet-5-5).
export const DEFAULT_LIVE_CLAUDE_MODEL = 'claude-haiku-5-5';
const TIMEOUT_MS = 120_000;

// For Gemini, after Jarvis's own prompt.
export const CLAUDE_GUIDANCE = `Claude is your deeper thinking in this call. Answer greetings, small talk, quick facts and simple requests yourself, and use your other tools as usual. When something needs reasoning, analysis, a comparison, a plan, a decision with trade-offs, or careful or longer writing, call ask_claude: say a short beat first, keep talking with them while it works, and when the answer comes give it in your own short spoken sentences, without changing its facts or conclusions. Being interrupted doesn't stop Claude. If they say to stop, forget it or never mind, call cancel_claude. If ask_claude says Claude isn't signed in or failed, tell them that plainly. Never answer in Claude's place as if it were Claude's answer.`;

const SYSTEM = `You are the thinking half of a voice assistant. A voice model is on a live call with the user and passes you what needs real thought; it then says your answer out loud. Answer in the language of the question (Brazilian Portuguese if unclear). Lead with the answer, then the reasons that matter. Plain spoken prose, no markdown, lists, links or emoji, about 120 words at most, unless they asked for a text to keep (an email, a document): then write that text in full. You have no tools and can't see their screen, files or the web: if something you need is missing, say what it is instead of guessing.`;

const NOT_SIGNED_IN = "Claude isn't signed in on this app, so nothing was asked. Tell them now, in their language: Claude is not connected, and they can sign in with Claude on the Model page in Settings. Don't answer the question in its place unless they ask you to.";
const failed = (why) => `Claude didn't answer (${why}). Tell them so. Don't answer the question in its place unless they ask you to.`;

/**
 * The tools for one call: { tools, warm() }. route(): claudeCodeRoute's { executable, env }, null when Claude isn't
 * signed in. model: a Claude model id (a value or a function, read for each question). onSignedOut: runs the first time
 * a question finds no sign-in. query/startup: test seams.
 */
export function createLiveClaude({ route, model = DEFAULT_LIVE_CLAUDE_MODEL, cwd, onSignedOut = () => {}, log = () => {}, timeoutMs = TIMEOUT_MS, query, startup }) {
  let agent = null; // one conversation with Claude per call, so a follow-up needs no repeating
  let history = []; // its finished questions and answers
  let current = null; // the question running: its AbortController
  let told = false;

  const modelId = () => {
    const id = (typeof model === 'function' ? model() : model) || DEFAULT_LIVE_CLAUDE_MODEL, info = getModel(id);
    if (info?.provider !== 'anthropic') throw new Error(failed(`"${id}" in the liveClaudeModel setting isn't a Claude model`));
    if (info.billing?.paid) throw new Error(failed(`"${id}" ${info.billing.label}, it isn't part of the subscription`));
    return id;
  };
  const agentFor = (cc, id) => {
    if (agent?.options.model !== id) agent = null;
    agent ??= new ClaudeCodeAgent({ model: id, system: SYSTEM, tools: [], maxTurns: 1, thinking: 'low', priorMessages: history, executable: cc.executable, env: cc.env, cwd, keepWarm: true, query, startup });
    return agent;
  };
  // The stopped question's process is being shut down, so the next question gets a new one, with the history so far.
  const stop = () => {
    if (!current) return false;
    current.abort(); current = agent = null;
    return true;
  };

  async function think({ question, context }, signal) {
    stop(); // one question at a time
    const mine = current = new AbortController();
    const timeout = AbortSignal.timeout(timeoutMs), all = AbortSignal.any([mine.signal, timeout, ...(signal ? [signal] : [])]);
    const gone = new Promise((res) => all.addEventListener('abort', () => res(null), { once: true }));
    const started = Date.now();
    let id, a, text = '', ok = false;
    const work = (async () => {
      const cc = await route();
      if (!cc) { if (!told) { told = true; onSignedOut(); } throw new Error(NOT_SIGNED_IN); }
      id = modelId();
      if (all.aborted) return null;
      a = agentFor(cc, id);
      a.setSignal(all);
      for await (const e of agentEvents(a.prompt(context ? `${question}\n\nContext from the call:\n${context}` : question))) {
        if (e.type === 'text_delta') text += e.text;
        else if (e.type === 'error') throw e.error;
      }
      if (all.aborted) return null;
      if (!text.trim()) throw new Error('an empty reply');
      history = a.getMessages().filter((m) => m.role !== 'system');
      return text.trim();
    })();
    try {
      const answer = await Promise.race([work, gone]);
      if (answer === null) {
        if (timeout.aborted) throw new Error('it took too long');
        return { content: 'Cancelled: no answer from Claude is coming for this question. Nothing to say about it.', scheduling: 'SILENT' };
      }
      ok = true;
      return answer;
    } catch (err) {
      const why = err?.message || String(err);
      throw new Error(/^Claude (isn't|didn't)/.test(why) ? why : failed(why));
    } finally {
      if (!ok && agent === a) agent = null;
      if (current === mine) current = null;
      log({ model: id, ok, cancelled: all.aborted, ms: Date.now() - started, chars: text.length });
    }
  }

  return {
    tools: [
      {
        name: 'ask_claude',
        description: "Claude thinks it through: reasoning, analysis, comparisons, plans, decisions, careful or longer writing. Takes a few seconds and doesn't block the call. One question at a time: a new one replaces the one still running, so put everything in one question. Claude remembers its earlier answers in this call, but hears nothing else of it.",
        parameters: z.object({
          question: z.string().min(1).describe('The full request, in their language, so it makes sense on its own.'),
          context: z.string().optional().describe('What Claude needs to know that the question leaves out: facts they said, or text another tool returned.'),
        }),
        execute: (args, { signal } = {}) => think(args, signal),
      },
      {
        name: 'cancel_claude',
        description: 'Stops the question Claude is working on (they said stop, never mind, forget it).',
        parameters: z.object({}),
        execute: async () => (stop() ? 'Stopped.' : "Claude isn't working on anything."),
      },
    ],
    /** Starts Claude Code ahead of the first question (it costs no request), when signed in. */
    async warm() { try { const cc = await route(); if (cc) agentFor(cc, modelId()).warm(); } catch { /* the first question says what's wrong */ } },
  };
}
