// One place that words every error a person sees. explain() turns whatever went wrong into one short line that says
// what happened and what to do. The raw error never reaches the screen: it goes to the activity log and to Copy
// details. Causes Jarvis doesn't recognise keep their area's code in the line, so a report can be traced.
import { CLAUDE_LOGIN_HINT } from './claudelogin.mjs';
import { redact } from './diagnostics.mjs';
import { $k, $t, dateLocale } from './i18n.mjs';
import { dayGone, resetAt } from './limits.mjs';

/** The longest a line may be. */
export const MAX_LINE = 60;
/** The setup guide shows sign-in and key errors on one row of 430 px, about 7.8 px a character: this many fit, */
export const GUIDE_LINE = 55;
/** and this many with Copy details beside them on the same row. */
export const GUIDE_LINKED = 41;

const NET = /fetch failed|network|ENOTFOUND|EAI_AGAIN|ECONNRE(?:SET|FUSED)|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR|socket hang up|timed? ?out|error sending request|dns error|connection (?:refused|reset|closed)/i;
const DISK_FULL = /ENOSPC|no space left|os error 28|disk full|not enough (?:disk )?space/i;
// Out of money for real (OpenAI's insufficient_quota comes on a 429 too), versus a quota that comes back.
const NO_CREDIT = /insufficient_quota|credit balance|payment required|\b402\b|\btop.?up\b|out of credits?/i;
const QUOTA_HIT = /\b429\b|RESOURCE_EXHAUSTED|exceeded your current quota|free[_ ]?tier/i;
const FREE_TIER = /free[_ ]?tier/i;
const NO_ACCESS = /EACCES|EPERM|EROFS|permission denied|operation not permitted|read-only|os error (?:13|30)\b/i;

// Each cause: [code, how to spot it (in the error's summary, or from the error itself), the line, offer Copy details].
// The first match wins. `where: 'model'` on a line means the fix is on the panel's Model page.
const AREAS = {
  'sign-in': {
    guide: true,
    code: 'E10',
    unknown: () => $t("Sign-in didn't work (E10). Try again."),
    known: [
      ['E11', /cancell?ed|AbortError/i, () => $t('Sign-in cancelled.')],
      ['E12', (e, s) => e?.name === 'ChatGPTPlanNotEnabledError' || /plan use isn't enabled|access_denied/i.test(s), () => $t("ChatGPT plans can't be used here. Use an access key.")],
      ['E13', /invalid_grant/i, (c) => $t`${c.who} sign-in didn't finish. Try again.`, true],
      ['E14', /invalid_client|different app registration|didn't finish registering/i, (c) => $t`${c.who} setup didn't finish. Try again.`, true],
      ['E15', /didn't come back from the browser|closed without a callback|No callback URL|Could not complete the sign-in|local sign-in listener/i, (c) => $t`${c.who} didn't come back from the browser. Try again.`],
      ['E16', /different ChatGPT account/i, () => $t('That was a different ChatGPT account. Try again.')],
      ['E17', /ID token|signing keys|state mismatch|no authorization code|missing tokens/i, (c) => $t`${c.who}'s answer looked wrong. Try again.`, true],
      ['E18', /sign-in didn't finish/i, (c) => $t`${c.who} sign-in didn't finish. Try again.`],
      ['E19', DISK_FULL, () => $t('Not enough disk space to sign in. Free some up.')],
      ['E1A', NET, (c) => $t`Can't reach ${c.who}. Check your internet.`],
    ],
  },
  reply: {
    code: 'E20',
    unknown: () => $t('Something went wrong (E20). Ask me again.'),
    known: [
      ['E21', /Claude Code is updating/i, () => $t('Claude Code is updating. Ask me again in a minute.')],
      // Claude Code with no usable sign-in ("Not logged in · Please run /login"): only Claude says "/login".
      ['E22', CLAUDE_LOGIN_HINT, () => $t('Sign in to your Claude account.'), false, 'model'],
      ['E22', /not logged in|NotLoggedIn|\b401\b|unauthori[sz]ed|invalid_grant|token refresh failed|authentication_error|(?:invalid|incorrect).{0,6}api.?key/i, (c) => $t`My ${c.who} login stopped working. Sign in again.`, false, 'model'],
      // The day's allowance: no time is promised (Google's own wait of a few seconds isn't when it's back).
      ['E24', (e, s) => /quota|limit|\b429\b/i.test(s) && !NO_CREDIT.test(s) && dayGone(e, s), () => $t("This AI's limit for the day ran out. Use another one."), false, 'model'],
      // Google's free tier says "check your plan and billing details" on a 429: a limit for now, not an empty account.
      ['E24', (e, s) => FREE_TIER.test(s) && !NO_CREDIT.test(s), () => $t("Google's free limit ran out. Use Claude or try again later."), false, 'model'],
      ['E23', (e, s) => NO_CREDIT.test(s) || (/billing/i.test(s) && !QUOTA_HIT.test(s)), () => $t('This account is out of credit. Top up or switch model.'), false, 'model'],
      ['E24', /usage.?limit|quota|rate.?limit|\b429\b|too many requests/i, (c) => (c.button ? `${$t("I hit this AI's usage limit.")} ${c.back}`.trim() : c.back ? $t`I hit this AI's usage limit. ${c.back} Change it in Model.` : $t("I hit this AI's usage limit. Change it in Model."))], // it says where, so no 'model'
      ['E25', /context.{0,20}(?:length|window)|prompt is too long|too many tokens|maximum context|exceeds the available context/i, () => $t('This chat got too long. Start a new one.')],
      ['E26', /model_not_found|model.{0,40}(?:not found|does not exist|not available|not supported)/i, () => $t("That model isn't available. Pick another one."), false, 'model'],
      // A model on this computer (Ollama, LM Studio) that didn't load or ran out of memory (#107). Before E28: Ollama's
      // "timed out waiting for llama runner to start" isn't the internet.
      ['E2A', /failed to load model|error loading model|model (?:is )?unloaded|no models? (?:are )?loaded|llama runner|requires more system memory|out of (?:video |device )?memory|insufficient memory/i, () => $t("The model didn't load. Check its app or pick a smaller one."), false, 'model'],
      ['E27', /overloaded|\b5(?:0[0234]|29)\b|service unavailable|bad gateway|internal server error/i, (c) => $t`${c.who} is having trouble right now. Try again soon.`],
      ['E28', NET, (c) => $t`Can't reach ${c.who}. Check your internet.`],
      // The provider's own filter cut the answer off (Anthropic: "Output blocked by content filtering policy").
      ['E29', /content.?filter|content (?:management )?policy|blocked by .{0,30}(?:filter|policy)/i, (c) => $t`${c.who}'s filter stopped that answer. Ask another way.`],
    ],
  },
  key: {
    guide: true,
    code: 'E30',
    unknown: () => $t("That key didn't save (E30). Try again."),
    known: [
      ['E31', /secret-tool isn't installed/i, () => $t('Install secret-tool (libsecret), then try again.')],
      ['E32', /keyring|keychain|could not protect the key|secret service/i, (c) => (c.store ? $t`${c.store} didn't save the key. Try again.` : $t("The key didn't save safely. Try again.")), true],
      ['E33', /\b40[13]\b|unauthori[sz]ed|(?:invalid|incorrect|bad).{0,6}(?:api.?)?key|refused/i, () => $t("That key didn't work. Copy it again and retry.")],
      ['E34', DISK_FULL, () => $t('Not enough disk space to save the key. Free some up.')],
      ['E35', NO_ACCESS, () => $t("The key didn't save to disk. Try again."), true],
      ['E36', NET, () => $t("Can't check the key. Check your internet.")],
    ],
  },
  update: {
    code: 'E40',
    unknown: () => $t("The update didn't work (E40). Try again later."),
    known: [
      ['E41', /signature|minisign/i, () => $t("The update didn't pass its safety check. Try again later."), true],
      ['E42', DISK_FULL, () => $t('Not enough disk space for the update. Free some up.')],
      ['E43', NO_ACCESS, () => $t("I couldn't replace the app. Reinstall it from GitHub."), true],
      ['E44', /valid release JSON|platform .{0,40}not found|\b404\b/i, () => $t("Couldn't check for updates. Check your internet.")],
      ['E45', NET, () => $t("The update didn't download. Check your internet.")],
    ],
  },
  hearing: {
    code: 'E50',
    unknown: () => $t("I couldn't hear that (E50). Try again."),
    known: [
      ['E51', /onnx|parakeet|voice model|model (?:file|load|missing|not found)/i, () => $t("My voice model didn't load. Restart Balu."), true],
      ['E52', NET, () => $t('Speech recognition needs the internet. Try again.')],
    ],
  },
  screen: {
    code: 'E60',
    unknown: () => $t("That screenshot didn't work (E60). Try again."),
    known: [
      ['E61', /screen recording|not authori[sz]ed|permission|denied/i, () => $t('I need Screen Recording permission for that.')],
      ['E62', /timed? ?out|didn't answer/i, () => $t('The screenshot took too long. Try again.')],
    ],
  },
  diagnostics: {
    code: 'E70',
    unknown: () => $t("The diagnostics file didn't save (E70). Try again."),
    known: [
      ['E71', DISK_FULL, () => $t('Not enough disk space for the diagnostics file.')],
      ['E72', NO_ACCESS, () => $t("I couldn't write the diagnostics file there.")],
    ],
  },
  // An app on the Abilities page's Connections tab (an MCP server): the program it runs, or its address.
  connection: {
    code: 'E80',
    unknown: () => $t("This connection didn't work (E80). Try again."),
    known: [
      ['E81', /ENOENT|command not found|not recogni[sz]ed as/i, () => $t("It needs a program this computer doesn't have."), true],
      ['E82', /\b40[13]\b|unauthori[sz]ed|forbidden|access_denied|invalid_(?:grant|client|token)|(?:invalid|incorrect|bad|expired).{0,12}(?:token|credentials?|password|api.?key)/i, () => $t("It didn't accept the key or sign-in. Connect it again."), true],
      ['E83', /\b429\b|rate.?limit|too many requests/i, () => $t('It hit a usage limit. Try again later.'), true],
      ['E84', /(?<!E)timed? ?out|-32001|took too long/i, () => $t('It took too long to answer. Try again.'), true],
      // "Connection closed" is a program here that stopped, not the internet.
      ['E85', (e, s) => NET.test(s.replace(/connection closed/gi, '')), () => $t("I can't reach it. Check your internet."), true],
    ],
  },
};
export const AREA_NAMES = Object.keys(AREAS);

// A name for a line (a provider, the key store): ours, but anything that isn't one short plain phrase is left out.
const name = (v, fallback) => (typeof v === 'string' && /^[A-Za-z][\w .()-]{0,23}$/.test(v) ? v : fallback);
const THE_AI = $k('the AI');
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// When a usage limit ends, only if the provider's own error says so (never a guess): "It is back at 15:30.", with the
// day when it isn't today. '' when it isn't known.
const DAYS = [$k('on Sunday'), $k('on Monday'), $k('on Tuesday'), $k('on Wednesday'), $k('on Thursday'), $k('on Friday'), $k('on Saturday')];
function backWords(at, now = Date.now()) {
  if (!Number.isFinite(at) || at <= now) return '';
  const d = new Date(at), time = d.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date(now).toDateString()) return $t`It is back at ${time}.`;
  const day = at - now < 6 * 864e5 ? $t(DAYS[d.getDay()]) : $t`on ${d.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' })}`;
  return $t`It is back ${day} at ${time}.`;
}

// A long name would wrap the row: say the line without one.
const limit = (a, copy) => (!a.guide ? MAX_LINE : copy ? GUIDE_LINKED : GUIDE_LINE);
const fitter = (ctx) => {
  const c = { who: name(ctx.who, $t(THE_AI)), store: $t(name(ctx.store, '')), button: ctx.button === true };
  return (line, max, back = '') => { const t = line({ ...c, back }); return upper(back || t.length <= max ? t : line({ who: $t(THE_AI), store: '' })); };
};

const FIELDS = ['code', 'reason', 'status', 'detail', 'returning', 'retried', 'callbackToExchangeMs'];
// What went wrong, in full: each error in the chain as "Name: message [fields]", then the stack. Patterns read the
// summary only (a stack is file paths, which match words by accident).
function describe(err) {
  if (err == null || err === '') return { summary: 'unknown error', raw: 'unknown error' };
  if (typeof err !== 'object') { const s = String(err); return { summary: s.slice(0, 2000), raw: s.slice(0, 6000) }; }
  const parts = [];
  for (let e = err, n = 0; e != null && n < 4; e = e.cause, n++) {
    if (typeof e !== 'object') { parts.push(String(e)); break; }
    const fields = FIELDS.filter((k) => e[k] != null && e[k] !== '' && typeof e[k] !== 'object').map((k) => `${k}=${e[k]}`).join(' ');
    parts.push(`${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message ?? ''}${fields ? ` [${fields}]` : ''}`);
  }
  const summary = (parts.join(' <- ') || 'unknown error').slice(0, 2000);
  const stack = typeof err.stack === 'string' ? err.stack.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 12).join('\n') : '';
  return { summary, raw: `${summary}${stack ? `\n${stack}` : ''}`.slice(0, 6000) };
}

/**
 * The line to show for an error. area: one of AREA_NAMES. ctx: { who: the provider's name, store: where keys are kept, button: a limit's
 * line has a button to change the AI, so it doesn't say where }.
 * Returns { code, text, known, copy, where, raw }: text is one line of at most MAX_LINE characters (fewer where the
 * setup guide shows it, more only for when a usage limit ends) built only from the table above; copy says whether to offer Copy details; raw is the full error, for the log and Copy details.
 */
export function explain(area, err, ctx = {}) {
  const a = AREAS[area] ?? AREAS.reply;
  const { summary, raw } = describe(err);
  const fit = fitter(ctx);
  for (const [code, spot, line, copy = false, where = null] of a.known) {
    if (typeof spot === 'function' ? spot(err, summary) : spot.test(summary)) return { code, text: fit(line, limit(a, copy), code === 'E24' ? backWords(resetAt(err, summary)) : ''), known: true, copy, where, raw };
  }
  return { code: a.code, text: fit(a.unknown, limit(a, true)), known: false, copy: true, where: null, raw };
}

// A tool step that failed (the action card's reason): the tool's own words are for the model and the log, often
// English and technical (ENOENT, 401, JSON, a stack), so the card says one short plain line by what kind of failure it
// was. The first match wins; anything else is just "It didn't work."
const TOOL_SIGNED_OUT = /\b40[13]\b|unauthori[sz]ed|unauthenticated|forbidden|invalid.{0,12}(?:token|credentials?|grant|api.?key)|(?:token|session|credentials?).{0,12}(?:expired|revoked)|sign in again|log ?in again|re-?auth|no (?:active )?connected account|not connected|needs-login|requires? (?:auth|login)/i;
const TOOL_NO_ACCESS = /EACCES|EPERM|EROFS|permission denied|operation not permitted|not permitted|not allowed to|apple ?events|-1743|assistive access|accessibility|screen recording|privacy/i;
const TOOL_NOT_FOUND = /ENOENT|ENOTDIR|\b404\b|not found|no such (?:file|directory)|does ?n[o']t exist|can(?:no|')t find|could ?n[o']t find/i;
const TOOL_LIMIT = /\b429\b|rate.?limit|too many requests|quota|usage.?limit|RESOURCE_EXHAUSTED/i;
/** The action card's line for a failed tool step: what kind of failure, in the app's language (never the raw text). */
export function toolErrorText(raw, platform = process.platform) {
  const s = typeof raw === 'string' ? raw : (() => { try { return JSON.stringify(raw ?? ''); } catch { return String(raw); } })();
  if (/switched off in Connections/i.test(s)) return $t('That app is switched off in Connections.');
  if (/blocked for safety/i.test(s)) return $t('I blocked that for safety.');
  if (TOOL_SIGNED_OUT.test(s) && !/permission denied|operation not permitted|apple ?events|-1743/i.test(s)) return $t('The connection needs you to sign in again in Connections.');
  if (TOOL_NO_ACCESS.test(s)) return platform === 'darwin' ? $t("I'm not allowed to do that. Check the permission in System Settings.") : $t("I'm not allowed to do that.");
  if (TOOL_LIMIT.test(s)) return $t('It hit a usage limit. Try again later.');
  if (NET.test(s) || /deadline exceeded|took too long|didn't answer in time/i.test(s)) return $t("It didn't answer in time. Try again.");
  if (TOOL_NOT_FOUND.test(s)) return $t("I couldn't find it.");
  return $t("It didn't work.");
}

/** Every line there is, as worded for `ctx`: [{ area, code, text, copy, max }]. For checking them all at once. */
export function everyLine(ctx = {}) {
  const fit = fitter(ctx);
  return Object.entries(AREAS).flatMap(([area, a]) => [
    { area, code: a.code, text: fit(a.unknown, limit(a, true)), copy: true, max: limit(a, true) },
    ...a.known.map(([code, , line, copy = false]) => ({ area, code, text: fit(line, limit(a, copy)), copy, max: limit(a, copy) })),
  ]);
}

/** What Copy details puts on the clipboard: enough to trace the error, with keys, tokens and names scrubbed. */
export function detailsText(problem, { version = '0.0.0', os = '' } = {}, scrub = {}) {
  const at = new Date(problem?.at ?? Date.now()).toISOString();
  return redact([
    `Balu error ${problem?.code ?? '?'} (${problem?.area ?? '?'})`,
    `Version: ${version}`,
    `OS: ${os}`,
    `Time: ${at}`,
    `Shown: ${problem?.text ?? ''}`,
    '',
    String(problem?.raw ?? 'unknown error').slice(0, 6000),
  ].join('\n'), scrub);
}
