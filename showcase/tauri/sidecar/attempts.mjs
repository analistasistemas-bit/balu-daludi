// The Connections tab's waits (panel, Abilities): connecting an app takes at most about a minute on screen. After that
// the row says so, with Try again, and the attempt goes on underneath: when it answers, late(name) takes the result, so
// the app turns to Connected on its own. This is the client mcp.mjs talks to (its `manager`): each attempt has a gg
// client of its own (shared: false, or gg hands the new one the program the old one started), so an old one, replaced by
// Try again or switched off, can't touch the new one's result.
export const CONNECT_MS = 60000;
const TIMED_OUT = 'timed out: no answer yet';

// load: async () => a new gg MCPClientManager. late(name): connect it again (mcp.setEnabled); it gets the answer that
// came. changed(): some attempt began or ended, or its minute did.
export function createAttempts({ load, limit = CONNECT_MS, late = async () => {}, changed = () => {} }) {
  const last = new Map(); // name → its newest attempt
  let common = null;
  const shared = () => (common ??= load());
  const close = (a) => a.client?.then((c) => c.dispose()).catch(() => {});
  const told = () => setImmediate(changed); // after mcp.mjs kept the result

  function start(cfg) {
    const a = { cfg: JSON.stringify(cfg), over: false, gone: false, landed: null }, before = last.get(cfg.name);
    a.shown = new Promise((r) => { a.say = (v) => { clearTimeout(a.timer); a.over = true; r(v); told(); }; });
    a.timer = setTimeout(() => a.say({ name: cfg.name, ok: false, toolCount: 0, tools: [], error: TIMED_OUT }), limit);
    last.set(cfg.name, a);
    if (before) { before.say(a.shown); close(before); } // whoever still waits for the old one gets the new one's answer
    told(); // Connecting…
    a.client = load();
    a.client.then((c) => c.connectAllDetailed([{ ...cfg, shared: false }])).then(([r]) => r, (e) => ({ name: cfg.name, ok: false, toolCount: 0, tools: [], error: String(e?.message ?? e) })).then(async (r) => {
      if (last.get(cfg.name) !== a || a.gone) return close(a); // replaced or switched off meanwhile
      if (!a.over) return a.say(r);
      a.landed = r;
      try { await late(cfg.name); } catch {}
      a.landed = null;
      changed();
    });
    return a.shown;
  }

  return {
    connectAllDetailed: (cfgs) => Promise.all(cfgs.map((cfg) => {
      const a = last.get(cfg.name);
      return a?.landed && a.cfg === JSON.stringify(cfg) ? a.landed : start(cfg);
    })),
    async disconnect(name) {
      await (await common)?.disconnect(name); // a sign-in's
      const a = last.get(name);
      if (!a || a.landed) return; // landed: late() is taking it
      a.gone = true;
      await close(a);
    },
    probe: async (cfg) => (await shared()).probe(cfg),
    login: async (cfg, onUrl) => (await shared()).login(cfg, onUrl),
    dispose: async () => { for (const a of last.values()) clearTimeout(a.timer); await Promise.all([...last.values()].map(close)); await (await common)?.dispose(); },
  };
}
