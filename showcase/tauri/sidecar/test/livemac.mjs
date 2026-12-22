// For tests of Live that start the whole sidecar on any computer: `--import` this and that sidecar takes itself for one
// where Live works, as on a Mac (hasLive in platform.mjs, the only place that says so). Nothing else about the platform
// changes, and nothing in the app reads this file or can turn Live on.
import { registerHooks } from 'node:module';

const HERE = "export const hasLive = (platform) => platform === 'darwin';";
registerHooks({
  load(url, context, nextLoad) {
    const out = nextLoad(url, context);
    if (!url.endsWith('/sidecar/platform.mjs')) return out;
    const src = String(out.source);
    if (!src.includes(HERE)) throw new Error('livemac: hasLive is not where it was');
    return { ...out, source: src.replace(HERE, 'export const hasLive = () => true;') };
  },
});
delete process.env.NODE_OPTIONS; // the sidecar only, not what it starts
