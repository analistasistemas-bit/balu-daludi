// A made-up ElevenLabs on localhost (not a test itself). `--import` this and that sidecar asks BALU_ELEVEN_FAKE in place
// of ElevenLabs; the test itself imports elevenServer. The bodies are the ones elevenlabs.io/docs shows; where it shows
// only the code, the code in the same shape.
import http from 'node:http';
import { registerHooks } from 'node:module';

const REAL = "'https://api.elevenlabs.io'", fake = process.env.BALU_ELEVEN_FAKE;
if (fake) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(fake)) throw new Error('elevenfake: no local server');
  registerHooks({
    load(url, context, nextLoad) {
      const out = nextLoad(url, context);
      if (!url.endsWith('/sidecar/elevenlabs.mjs')) return out;
      const src = String(out.source);
      if (!src.includes(REAL)) throw new Error('elevenfake: the address is not where it was');
      return { ...out, source: src.replace(REAL, JSON.stringify(fake)) };
    },
  });
  delete process.env.NODE_OPTIONS;
}

const refusal = (type, code, message) => ({ detail: { type, code, message, status: code, request_id: 'req_made_up', param: null } });
export const REFUSED = {
  key: [401, { detail: { status: 'invalid_api_key', message: 'Invalid API key' } }],
  permission: [403, refusal('authorization_error', 'insufficient_permissions', 'The API key is missing a permission')],
  credit: [402, refusal('payment_required', 'insufficient_credits', 'You have 3 credits remaining, while 12 credits are required')],
  quota: [401, { detail: { status: 'quota_exceeded', message: 'This request exceeds your quota' } }],
  busy: [429, refusal('rate_limit_error', 'rate_limit_exceeded', 'Too many requests')],
  paid: [403, refusal('authorization_error', 'voice_access_denied', 'You do not have access to this voice')],
  voice: [404, refusal('not_found', 'voice_not_found', 'A voice was not found')],
  unusual: [401, { detail: { status: 'detected_unusual_activity', message: 'Unusual activity detected. Free Tier usage disabled.' } }],
  refused: [401, refusal('authentication_error', 'some_code_of_theirs', 'Something about this account')],
  other: [500, refusal('internal_error', 'internal_server_error', 'Something broke at our end')],
};
/** The service's own words and numbers, which must never reach the person. */
export const THEIRS = /invalid_api_key|Invalid API key|insufficient_|missing a permission|credits remaining|quota_exceeded|exceeds your quota|rate_limit|Too many requests|access_denied|do not have access|voice was not found|voice_not_found|Something broke|unusual_activity|Unusual activity|Free Tier|some_code_of_theirs|about this account|req_made_up|\b(40[1-4]|429|500)\b/;
export const VOICES = [{ voice_id: 'voiceMarina01', name: 'Marina', category: 'professional' }, { voice_id: 'voiceCaio02', name: 'Caio', category: 'cloned' }];
export const ELDRIN = '6WwXjDDEMyNmFG95zycZ', GEORGE = 'JBFqnCBsd6RMkjVDRZzb';

/**
 * The server: { url, key, voices, list, speak, asked, spoken, close }. list, speak: a name in REFUSED, 'network' (it hangs
 * up), 'hold' (no answer until list or speak changes and go() is called; more: other keys that are good), 'endless' (speak: audio that never ends) or
 * null (it answers); speak may also be a function of the voice's id that gives one of them.
 */
export async function elevenServer({ key, voices = VOICES } = {}) {
  const f = { key, more: [], voices, list: null, speak: null, asked: 0, spoken: [], errors: [], open: 0, held: [] };
  const answer = (req, res, how, ok) => {
    const [code, body] = REFUSED[[f.key, ...f.more].includes(req.headers['xi-api-key']) ? how : 'key'] ?? [];
    if (code) return res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (how === 'network') return req.socket.destroy();
    ok();
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), say = url.pathname.match(/^\/v1\/text-to-speech\/([^/]+)\/stream$/)?.[1];
    let body = '';
    for await (const x of req) body += x;
    if (url.pathname === '/v2/voices' && req.method === 'GET') {
      f.asked++;
      if (f.list === 'hold') await new Promise((r) => f.held.push(r));
      return answer(req, res, f.list, () => {
        const from = Number(url.searchParams.get('next_page_token') || 0), size = Math.min(Number(url.searchParams.get('page_size') || 10), f.page ?? 100), more = from + size < f.voices.length;
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ voices: f.voices.slice(from, from + size), has_more: more, total_count: f.voices.length, next_page_token: more ? String(from + size) : null }));
      });
    }
    if (!say || req.method !== 'POST') { f.errors.push(`${req.method} ${req.url}`); return res.writeHead(404).end(); }
    if (f.speak === 'hold') await new Promise((r) => f.held.push(r));
    const how = typeof f.speak === 'function' ? f.speak(say) : f.speak, one = { voice: say, format: url.searchParams.get('output_format'), ...JSON.parse(body), how };
    f.spoken.push(one);
    answer(req, res, how, () => {
      f.open++; res.on('close', () => { f.open--; one.closed = true; });
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      const pcm = Buffer.alloc(4801, 9); // an odd length: a sample cut in half between two pieces
      res.write(pcm);
      if (how === 'endless') return;
      res.end(pcm.subarray(0, 4799));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); server.unref();
  f.url = `http://127.0.0.1:${server.address().port}`;
  f.env = { BALU_ELEVEN_FAKE: f.url, NODE_OPTIONS: `--import=${import.meta.url}` };
  f.go = () => f.held.splice(0).forEach((r) => r());
  f.close = () => { server.closeAllConnections(); server.close(); };
  return f;
}
