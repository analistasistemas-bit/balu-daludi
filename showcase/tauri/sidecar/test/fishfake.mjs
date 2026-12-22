// For tests that start the whole sidecar with a Fish Audio key (not a test itself): `--import` this and that sidecar asks
// about the account at BALU_FISH_FAKE (a local server) in place of Fish Audio, and its voice has nowhere to connect.
import { registerHooks } from 'node:module';

const REAL = "'https://api.fish.audio'", VOICE = "'wss://api.fish.audio/v1/tts/live'", fake = process.env.BALU_FISH_FAKE;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(fake ?? '')) throw new Error('fishfake: no local server');
registerHooks({
  load(url, context, nextLoad) {
    const out = nextLoad(url, context);
    if (!url.endsWith('/sidecar/fish.mjs')) return out;
    const src = String(out.source);
    if (!src.includes(REAL) || !src.includes(VOICE)) throw new Error('fishfake: the addresses are not where they were');
    return { ...out, source: src.replace(REAL, JSON.stringify(fake)).replace(VOICE, JSON.stringify(`${fake.replace('http', 'ws')}/voice`)) };
  },
});
delete process.env.NODE_OPTIONS;
