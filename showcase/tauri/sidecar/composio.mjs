// Connections, part A (v2.0 dashboard): the user's own Composio account as one MCP server, `composio`, at
// connect.composio.dev/mcp with their key in the x-api-key header. The key lives only in the secret store (mcp.mjs keeps
// a SECRET_MARK in mcp.json); the dashboard only ever gets its last 4 characters. Each app (a Composio "toolkit": gmail,
// github…) can be switched off: its tools are then hidden from the model, and any call naming one of its tools, direct
// or through Composio's own meta tools (COMPOSIO_MULTI_EXECUTE_TOOL, the workbench…), is refused before it's sent.
// Every call the model makes still goes through mcp.mjs use_connection and safety.mjs (a review card, only a click says yes).
// The apps' state and sign-in links come from Composio's own MCP tool, only when the user clicks (nothing periodic).
import { $t } from './i18n.mjs';
import { mcpActionText, mcpReviewKind, riskyMcpName } from './safety.mjs';

export const COMPOSIO = 'composio';
export const COMPOSIO_URL = 'https://connect.composio.dev/mcp';
export const KEY_HEADER = 'x-api-key';
// The dashboard's list, in this order; the rest go in "More apps".
export const FEATURED = [
  ['gmail', 'Gmail'], ['googlecalendar', 'Google Calendar'], ['googledrive', 'Google Drive'], ['googledocs', 'Google Docs'],
  ['googlesheets', 'Google Sheets'], ['youtube', 'YouTube'], ['github', 'GitHub'],
];
const APP = /^[a-z0-9][a-z0-9_]{0,39}$/;
export const appId = (v) => { const s = typeof v === 'string' ? v.trim().toLowerCase() : ''; return APP.test(s) && s !== COMPOSIO ? s : null; };
const pretty = (id) => id.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export const appName = (id, seen = null) => FEATURED.find(([f]) => f === id)?.[1] ?? seen ?? pretty(id);

/** What the dashboard shows of a key: its last 4 characters only. */
export const maskKey = (k) => (typeof k === 'string' && k.length >= 4 ? `••••••••${k.slice(-4)}` : null);
/** A pasted key, trimmed, or null when it can't be one (printable, no spaces, 8 to 512 characters). */
export const cleanKey = (k) => { const s = typeof k === 'string' ? k.trim() : ''; return /^[\x21-\x7e]{8,512}$/.test(s) ? s : null; };

// ---------- the adapter: the only code that knows the shape of Composio's connections tool ----------
// docs.composio.dev/toolkits/meta-tools/manage_connections documents { toolkits: [slug], reinitiate_all } with a
// redirect_url for an app still to sign in; the live server has also been seen taking { toolkits: [{ name, action:
// 'list' | 'add' }] }. The per-app fields of its answer aren't documented, so they're read loosely (unverified).
export const MANAGE = 'COMPOSIO_MANAGE_CONNECTIONS';
// Composio's meta tools that only look things up (finding tools, reading their schemas); every other one acts.
const LOOKUPS = new Set(['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_GET_TOOL_SCHEMAS']);

/** The arguments for MANAGE, from the tool's own input schema. action: 'list' (state only) or 'add' (a sign-in link). */
export function manageArgs(schema, apps, action) {
  const items = schema?.properties?.toolkits?.items;
  if (items && (items.type === 'object' || items.properties)) return { toolkits: apps.map((name) => ({ name, action })) };
  return { toolkits: apps, ...(schema?.properties?.reinitiate_all ? { reinitiate_all: false } : {}) };
}

/** An MCP tool's result as text: gg gives a string, or { content: [{ type: 'text', text }] }. */
export function resultText(r) {
  if (typeof r === 'string') return r;
  const parts = Array.isArray(r) ? r : Array.isArray(r?.content) ? r.content : null;
  if (parts) return parts.map((p) => (typeof p === 'string' ? p : p?.type === 'text' ? p.text : '')).join('\n');
  try { return JSON.stringify(r ?? ''); } catch { return ''; }
}

const ACTIVE = /^(active|connected|enabled)$/i, BAD = /^(failed|expired|error|inactive|revoked|disabled)$/i;
const URL_KEYS = /^(redirect_?url|redirecturl|connect_?url|auth_?url|link|url)$/i, NAME_KEYS = /^(toolkit|toolkit_?slug|name|slug|app)$/i;
// What one app's part of the answer says: { state, url, error }.
function readOne(v) {
  let active = false, bad = null, url = null;
  const walk = (x, key, depth) => {
    if (depth > 6 || x == null) return;
    if (typeof x === 'string') {
      if (/^(status|state|connection_?status)$/i.test(key)) { if (ACTIVE.test(x)) active = true; else if (BAD.test(x)) bad ??= x.toLowerCase(); }
      if (URL_KEYS.test(key) && /^https:\/\/\S+$/.test(x)) url ??= x;
      return;
    }
    if (typeof x === 'boolean') { if (x && /^(is_?active|active|connected|has_active_connection)$/i.test(key)) active = true; return; }
    if (Array.isArray(x)) { for (const y of x) walk(y, key, depth + 1); return; }
    if (typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, k, depth + 1);
  };
  walk(v, '', 0);
  return { state: active ? 'connected' : bad ? 'error' : 'not_connected', url, ...(bad && !active ? { error: bad } : {}) };
}

/** MANAGE's answer → { [app]: { state, url, error? } } for the apps asked about. Throws when Composio says it failed. */
export function readConnections(result, apps) {
  const text = resultText(result);
  let j = null;
  try { j = JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; } }
  if (!j || typeof j !== 'object') return {};
  if (j.successful === false && !j.data) throw new Error(String(j.error ?? 'Composio said no').slice(0, 160));
  const data = j.data ?? j, res = data.results ?? data.toolkits ?? data.connections ?? data;
  const out = {}, want = new Set(apps);
  const put = (id, v) => { const a = appId(id); if (a && want.has(a)) out[a] = readOne(v); };
  if (Array.isArray(res)) {
    for (const item of res) {
      if (!item || typeof item !== 'object') continue;
      const key = Object.keys(item).find((k) => NAME_KEYS.test(k) && typeof item[k] === 'string');
      if (key) put(item[key], item);
    }
  } else if (res && typeof res === 'object') for (const [k, v] of Object.entries(res)) put(k, v);
  return out;
}

// ---------- apps switched off ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Free-text arguments that name the app they're for (Composio's search: use_case, known_fields…).
const TEXT_KEYS = /^(use_case|query|queries|q|search|known_fields|toolkit|toolkits|toolkit_slug|app|apps|name)$/i;
/** The switched-off app a call would reach, or null: the tool's own name (direct tools, GMAIL_SEND_EMAIL), a tool slug
 *  anywhere in its arguments (multi-execute's tools[].tool_slug, a workbench script), a toolkit named exactly, or
 *  named as a word in a search. */
export function offHit(tool, args, off) {
  const ids = (off ?? []).map(appId).filter(Boolean);
  if (!ids.length) return null;
  const slug = (s) => { const l = String(s).toLowerCase(); return ids.find((id) => new RegExp(`(^|[^a-z0-9])${esc(id)}_[a-z0-9]`).test(l)) ?? null; };
  const word = (s) => { const l = String(s).toLowerCase(); return ids.find((id) => new RegExp(`(^|[^a-z0-9])${esc(id)}([^a-z0-9]|$)`).test(l)) ?? null; };
  let hit = slug(tool);
  const walk = (x, key, depth) => {
    if (hit || depth > 8 || x == null) return;
    if (typeof x === 'string') { const l = x.trim().toLowerCase(); hit = ids.find((id) => l === id) ?? slug(x) ?? (TEXT_KEYS.test(key) ? word(x) : null); return; }
    if (Array.isArray(x)) { for (const y of x) walk(y, key, depth + 1); return; }
    if (typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, k, depth + 1);
  };
  walk(args, '', 0);
  return hit;
}

// ---------- read or change (Connections, part B) ----------
// A Composio app tool is named TOOLKIT_VERB_THING (GMAIL_FETCH_EMAILS, GMAIL_SEND_EMAIL); COMPOSIO_MULTI_EXECUTE_TOOL runs
// a list of them ({ tools: [{ tool_slug, arguments }] }). A call only READS when every app tool it runs has a word that
// reads in its name and none that acts (nor a destructive mark, nor a send/delete/pay… name for safety.mjs). Anything
// else (an unknown word or shape, another meta tool, a batch with one step that acts) CHANGES: a review card, always.
const READ_WORDS = new Set(['fetch', 'fetches', 'get', 'gets', 'list', 'lists', 'search', 'searches', 'find', 'finds', 'read', 'reads', 'retrieve', 'retrieves', 'query', 'lookup', 'look', 'view', 'show', 'describe', 'count', 'browse']);
const CHANGE_WORDS = new Set(('send sends create creates update updates delete deletes remove removes add adds set sets insert patch put post move moves ' +
  'modify edit write upload star unstar follow unfollow merge close reopen archive unarchive trash untrash mark unmark apply replace append clear copy ' +
  'duplicate share unshare invite reply forward pay charge refund cancel approve reject accept decline run execute trigger dispatch start stop enable ' +
  'disable lock unlock rename assign unassign subscribe unsubscribe import sync publish unpublish schedule reschedule transfer withdraw purchase buy ' +
  'deploy kill terminate destroy erase wipe drop purge truncate tweet react like unlike vote pin unpin mute unmute block unblock ban kick join leave restore ' +
  'revoke grant reset save store submit confirm generate convert resolve attach detach connect disconnect install uninstall login logout register rate empty ' +
  'compose new make mutate upsert increment decrement toggle flag snooze spam watch unwatch fork push').split(' '));
const SLUG = /^[a-z0-9]+(?:_[a-z0-9]+)+$/i;
const EXECUTE = 'COMPOSIO_MULTI_EXECUTE_TOOL';
const plainObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// App tools that only read though a word in their name says otherwise (block, run, star, "send as"…) or none says they
// read, by exact name. From each toolkit's page at docs.composio.dev/toolkits (December 2026), what each one does.
const KNOWN_READS = new Set(('NOTION_FETCH_ALL_BLOCK_CONTENTS NOTION_FETCH_BLOCK_CONTENTS NOTION_FETCH_BLOCK_METADATA NOTION_WHO_AM_I SLACK_TEST_AUTH SLACK_WHO_AM_I ' +
  'GMAIL_LIST_SEND_AS GMAIL_WHO_AM_I GOOGLECALENDAR_EVENTS_INSTANCES GOOGLEDRIVE_GET_REPLY GOOGLEDRIVE_GET_CHANGES_START_PAGE_TOKEN GOOGLESHEETS_AGGREGATE_COLUMN_DATA YOUTUBE_LOAD_CAPTIONS ' +
  'GITHUB_CHECK_IF_PULL_REQUEST_MERGED GITHUB_COMPARE_TWO_COMMITS GITHUB_GET_A_WORKFLOW_RUN GITHUB_GET_CHECK_RUN GITHUB_GET_WORKFLOW_RUN_JOB GITHUB_LIST_CHECK_RUN_ANNOTATIONS ' +
  'GITHUB_LIST_JOBS_FOR_A_WORKFLOW_RUN GITHUB_LIST_WORKFLOW_RUN_ARTIFACTS').split(' '));
/** 'read' when an app tool's name only reads (GMAIL_FETCH_EMAILS), else 'change' (Composio's own tools included). */
export function slugKind(slug) {
  const s = typeof slug === 'string' ? slug.trim() : '';
  if (KNOWN_READS.has(s)) return 'read';
  if (!SLUG.test(s) || /^composio_/i.test(s) || riskyMcpName(s)) return 'change';
  const w = s.toLowerCase().split('_');
  if (w.some((x) => CHANGE_WORDS.has(x))) return 'change';
  return w.slice(1).some((x) => READ_WORDS.has(x)) ? 'read' : 'change';
}
/** The app tools a call runs, [{ slug, args }], or null when that can't be told (another meta tool, an unknown shape). */
export function callSteps(tool, args) {
  const t = String(tool ?? '').trim();
  if (t.toUpperCase() === EXECUTE) {
    const list = plainObject(args) && Array.isArray(args.tools) ? args.tools : null;
    if (!list?.length) return null;
    const out = [];
    for (const x of list) {
      if (!plainObject(x) || typeof x.tool_slug !== 'string' || Object.keys(x).some((k) => k !== 'tool_slug' && k !== 'arguments')) return null;
      const a = x.arguments ?? {};
      if (!plainObject(a)) return null;
      out.push({ slug: x.tool_slug.trim(), args: a });
    }
    return out;
  }
  if (!SLUG.test(t) || /^composio_/i.test(t)) return null;
  return [{ slug: t, args: plainObject(args) ? args : {} }];
}
/** 'read' or 'change' for a Composio call (annotations: the called tool's own, read only for a direct app tool);
 *  null for Composio's lookups (finding tools, reading schemas), which keep their own rule. */
export function classifyCall(tool, args, annotations = null) {
  const t = String(tool ?? '').trim().toUpperCase();
  if (LOOKUPS.has(t)) return null;
  if (t !== EXECUTE && annotations?.destructiveHint === true) return 'change';
  const steps = callSteps(tool, args);
  return steps && steps.every((s) => slugKind(s.slug) === 'read') ? 'read' : 'change';
}
// The app (toolkit) of a slug: GOOGLECALENDAR_CREATE_EVENT → Google Calendar. What it does comes from safety.mjs
// mcpActionText, in the app's language ("Create something in Google Calendar"), never the slug's own English words.
const slugApp = (slug) => { const l = slug.toLowerCase(); const f = FEATURED.find(([id]) => l.startsWith(`${id}_`)); return f ? f[1] : appName(appId(l.split('_')[0]) ?? 'composio'); };
const KIND_ORDER = ['delete', 'pay', 'send'];
const CHANGE_RISK = () => $t('It can change, send or delete things.');
const parsed = (a) => { if (typeof a !== 'string') return a; try { return JSON.parse(a); } catch { return null; } };
/** What a Composio call does, for its review card and the session log: { kind, action, app, args, risk } (args: the one
 *  app tool's own arguments, or all of them). The app names come from the toolkits (Gmail; "Gmail, GitHub" for a batch). */
export function describeCall(tool, args) {
  const a = parsed(args), steps = callSteps(tool, a);
  if (!steps) {
    const kit = plainObject(a) && typeof a.toolkit_slug === 'string' ? appId(a.toolkit_slug) : null;
    const app = kit ? appName(kit) : 'Composio';
    return { kind: mcpReviewKind(tool), action: mcpActionText(tool, app), app, args: plainObject(a) ? a : {}, ...(LOOKUPS.has(String(tool ?? '').trim().toUpperCase()) ? {} : { risk: CHANGE_RISK() }) };
  }
  const acting = steps.filter((s) => slugKind(s.slug) !== 'read'), kinds = (acting.length ? acting : steps).map((s) => mcpReviewKind(s.slug));
  const app = [...new Set(steps.map((s) => slugApp(s.slug)))].join(', ');
  return {
    kind: KIND_ORDER.find((k) => kinds.includes(k)) ?? 'other',
    action: steps.length === 1 ? mcpActionText(steps[0].slug, app) : $t`${steps.length} steps in ${app}`,
    app,
    args: steps.length === 1 ? steps[0].args : a,
    ...(acting.length ? { risk: CHANGE_RISK() } : {}),
  };
}
/** The app(s) a Composio call works in, for the session log: Gmail, or Composio when it can't be told. args: object or JSON text. */
export const composioApp = (tool, args) => { try { return describeCall(tool, args).app; } catch { return 'Composio'; } };

// ---------- the dashboard's Connections page ----------
// mcp: createMcp's. config(): the settings (composioOff: switched-off apps; composioMore: apps signed in from "More
// apps"), save(): writes them. emit(msg): to the dashboard. openUrl(url): the browser. url: Composio's address.
export function createConnections({ mcp, config, save, emit, openUrl, url = COMPOSIO_URL, log = () => {} }) {
  const seen = new Map(); // app → { state, error } from the last Refresh (or Connect); empty when Balu starts
  let masked, busy = false, refreshing = null;
  const off = () => (Array.isArray(config().composioOff) ? config().composioOff.map(appId).filter(Boolean) : []);
  const more = () => (Array.isArray(config().composioMore) ? config().composioMore.map(appId).filter(Boolean) : []);
  const ids = () => [...new Set([...FEATURED.map(([id]) => id), ...more(), ...seen.keys(), ...off()])];
  const hasKey = () => mcp.has(COMPOSIO);

  async function state(extra = {}) {
    const set = hasKey();
    if (!set) masked = null;
    else if (masked === undefined || masked === null) masked = maskKey(await mcp.secret(COMPOSIO, 'headers', KEY_HEADER).catch(() => null));
    const no = new Set(off());
    const apps = ids().map((id) => {
      const on = !no.has(id), s = seen.get(id);
      const st = !on ? 'off' : set && s ? s.state : 'not_connected';
      return { id, name: appName(id), featured: FEATURED.some(([f]) => f === id), on, state: st, ...(st === 'error' ? { error: s?.error ? $t`Composio says: ${s.error}` : $t('Something went wrong with this app.') } : {}) };
    });
    let error = extra.error;
    if (!error && set) {
      const s = mcp.status().find((x) => x.name === COMPOSIO);
      if (s?.state === 'needs-key') error = $t('Your Composio key is missing from the secret store. Paste it again.');
      else if (s?.state === 'needs-login' || s?.state === 'error') error = $t("Composio isn't answering. Check the key, or try Refresh in a moment.");
    }
    return { type: 'connections', key: { set, masked: set ? masked ?? null : null }, apps, askBeforeChange: true, ...(busy ? { busy: true } : {}), ...(extra.asking ? { asking: true } : {}), ...(error ? { error } : {}) };
  }
  const send = async (extra) => emit(await state(extra));

  // Asks Composio about these apps (one call) and keeps what it says. → the answer per app.
  async function ask(apps, action) {
    const t = await mcp.tool(COMPOSIO, MANAGE);
    const got = readConnections(await t.execute(manageArgs(t.rawInputSchema, apps, action), {}), apps);
    for (const [id, v] of Object.entries(got)) seen.set(id, { state: v.state, error: v.error ?? null });
    return got;
  }
  async function refresh() {
    const apps = ids().filter((id) => !off().includes(id));
    if (!apps.length) return null;
    try { await ask(apps, 'list'); log('composio_refresh', { ok: true, apps: apps.length }); return null; } catch (e) {
      log('composio_refresh', { ok: false, why: String(e?.message ?? e).slice(0, 120) });
      return $t("Couldn't get the apps' state from Composio. Try again in a moment.");
    }
  }
  // One thing at a time: a click while busy just gets the state again, but one during a refresh waits for it (after
  // Connect the page asks for some on its own, and a click must not get lost in one).
  const work = async (fn) => {
    if (refreshing && fn !== refresh) await refreshing;
    if (busy) return send();
    busy = true; await send();
    let error = null;
    try { error = await fn(); } catch (e) { log('composio', { why: String(e?.message ?? e).slice(0, 120) }); error = $t('Something went wrong. Try again in a moment.'); }
    busy = false;
    return send(error ? { error } : {});
  };
  // The same with no click on Refresh: the page isn't busy, so nothing clicked meanwhile is lost (a change to the key or a
  // Connect waits for it, as above). When Composio itself isn't answering, state() says why better.
  const peek = () => (busy ? send() : (refreshing ??= (async () => {
    await send({ asking: true });
    const error = await refresh(), down = ['needs-key', 'needs-login', 'error'].includes(mcp.status().find((x) => x.name === COMPOSIO)?.state);
    return send(error && !down ? { error } : {});
  })().finally(() => { refreshing = null; })));

  const handlers = {
    // The page opened. Nothing asked yet since Balu started: asked now, or connected apps would show as not connected, with no switch.
    connections_get: () => (hasKey() && !seen.size && ids().some((id) => !off().includes(id)) ? peek() : send()),
    connection_refresh: () => (hasKey() ? (refreshing ??= work(refresh).finally(() => { refreshing = null; })) : send({ error: $t('Paste your Composio key first.') })),
    composio_key_set: (m) => {
      const key = cleanKey(m.key);
      if (!key) return send({ error: $t("That doesn't look like a Composio key.") });
      return work(async () => {
        if (hasKey()) await mcp.remove(COMPOSIO);
        seen.clear(); masked = null;
        let r;
        try { r = await mcp.add({ name: COMPOSIO, url, transport: 'http', secretHeaders: { [KEY_HEADER]: key } }); } catch (e) {
          log('composio_key', { ok: false, why: 'store' });
          if (hasKey()) await mcp.remove(COMPOSIO).catch(() => {});
          return $t("I couldn't keep the key safely, so it wasn't saved.");
        }
        masked = maskKey(key);
        log('composio_key', { ok: !!r?.ok });
        if (r?.requiresAuth) { await mcp.remove(COMPOSIO).catch(() => {}); masked = null; return $t("Composio didn't accept that key. Check it and paste it again."); }
        if (!r?.ok) return $t("The key is saved, but Composio isn't answering right now. Try Refresh in a moment.");
        return refresh();
      });
    },
    composio_key_remove: () => work(async () => {
      await mcp.remove(COMPOSIO, { sure: true }).catch(() => {});
      if (hasKey()) { log('composio_key', { removed: false }); return $t("I couldn't remove the key. Try again in a moment."); }
      masked = null; seen.clear(); log('composio_key', { removed: true }); return null;
    }),
    connection_toggle: async (m) => {
      const id = appId(m.app);
      if (!id) return send();
      const now = new Set(off());
      if (m.on === false) now.add(id); else now.delete(id);
      config().composioOff = [...now];
      if (!FEATURED.some(([f]) => f === id) && !more().includes(id)) config().composioMore = [...more(), id];
      await save();
      // Turned back on and not asked about since Balu started: asked now, so it shows as it is.
      return m.on !== false && hasKey() && !seen.has(id) ? peek() : send();
    },
    connection_connect: (m) => {
      const id = appId(m.app);
      if (!id) return send();
      if (!hasKey()) return send({ error: $t('Paste your Composio key first.') });
      return work(async () => {
        if (!FEATURED.some(([f]) => f === id) && !more().includes(id)) { config().composioMore = [...more(), id]; await save(); }
        let got;
        try { got = (await ask([id], 'add'))[id]; } catch (e) { log('composio_connect', { ok: false, why: String(e?.message ?? e).slice(0, 120) }); return $t`Couldn't get a sign-in link for ${appName(id)} from Composio. Try again in a moment.`; }
        if (got?.url) { openUrl(got.url); log('composio_connect', { ok: true }); return null; }
        if (got?.state === 'connected') return null;
        return $t`Composio didn't send a sign-in link for ${appName(id)}.`;
      });
    },
  };

  return {
    handles: (type) => Object.hasOwn(handlers, type),
    handle: (m) => handlers[m.type](m),
    send,
    state,
    /** For mcp.mjs createMcpTools: switched-off apps' tools are hidden and their calls refused; every Composio call but
     *  its two lookups and the ones that only read (classifyCall) asks, even if marked read-only or with Allow prompts
     *  skipped ("Ask before changing" is locked on). */
    gate: {
      hidden: (server, tool) => server === COMPOSIO && !!offHit(tool, null, off()),
      blocked: (server, tool, args) => {
        if (server !== COMPOSIO) return null;
        const id = offHit(tool, args, off());
        return id ? `${appName(id)} is switched off in Connections, so its tools can't be used (not even through Composio's own tools). Tell the user in a few words; they can switch it on there.` : null;
      },
      alwaysAsk: (server, tool) => server === COMPOSIO && !LOOKUPS.has(String(tool).toUpperCase()),
      // Part B: a call that only reads runs with no card; every other one keeps alwaysAsk's card, which says what it
      // does and in which app.
      reads: (server, tool, args, annotations) => server === COMPOSIO && classifyCall(tool, args, annotations) === 'read',
      describe: (server, tool, args) => (server === COMPOSIO ? describeCall(tool, args) : null),
    },
    /** A line for the model's live state about switched-off apps ('' when none). */
    liveText: () => { const o = off(); return hasKey() && o.length ? `- ${COMPOSIO}: switched off by the user in Connections, never use them: ${o.map((id) => appName(id)).join(', ')}` : ''; },
  };
}
