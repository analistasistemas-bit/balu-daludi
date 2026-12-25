// Spoken replies through ElevenLabs' text-to-speech, with the user's own key (paid: billed to their account there).
// Each sentence is its own streaming request, a couple at a time, handed on in the order said, as with Gemini, whose
// queue this is. Raw 16-bit mono PCM at 24 kHz. Facts from elevenlabs.io/docs (Dec 2026); nothing the service says is
// ever shown: every refusal becomes one of our own reasons (elevenWhy) and its sentence (elevenText).
import { GeminiVoice } from './gemini.mjs';
import { $t } from './i18n.mjs';
import { CUE } from './speech.mjs';

export const ELEVEN_API = 'https://api.elevenlabs.io';
export const ELEVEN_SITE = 'elevenlabs.io';
// The quick one, with Portuguese. There is nothing to pick.
export const ELEVEN_MODEL = 'eleven_flash_v2_5';
export const ELEVEN_RATE = 24000;
// The free plan makes few at once (2 to 4, by its own pages).
const MAX_IN_FLIGHT = 2;
// For a key that can't list the voices: Eldrin, one of the voices they keep, which the API gives to paid plans only,
// then George, a default voice that accounts made before March 2026 have and that they retire after December 31, 2026.
const STANDARD_VOICES = ['6WwXjDDEMyNmFG95zycZ', 'JBFqnCBsd6RMkjVDRZzb'];

// This model reads its text word for word, so the voice cues ("[warm] Hello") are taken out.
const LEAD = /^\s*\[[a-z]+(?:[ ,-]+[a-z]+){0,3}\]\s*/; // a free description at the start ("[quietly proud]")
export const plain = (text) => String(text ?? '').replace(LEAD, '').replace(CUE, '').replace(/\s{2,}/g, ' ').trim();

const KEY_CODES = ['invalid_api_key', 'missing_api_key', 'invalid_authorization_header']; // theirs for a wrong key
/**
 * Why it was refused, from the status and the body ({ detail: { code, status, message } }; older answers have no code):
 * 'key', 'permission', 'credit', 'busy', 'paid' (a voice of a paid plan), 'voice' (no such voice), 'unusual' (the free plan
 * blocked on this network: the key is fine), 'refused' (a 401 whose code we don't know: not the key's fault) or 'other'.
 */
export function elevenWhy(status, body) {
  let d = null;
  try { d = JSON.parse(body)?.detail; } catch {}
  const codes = [d?.code, d?.status].filter((x) => x && typeof x === 'string'), is = (...c) => codes.some((x) => c.includes(x));
  if (is('detected_unusual_activity')) return 'unusual'; // first: its message speaks of free users too
  if (is('insufficient_credits', 'quota_exceeded')) return 'credit';
  // Which one a library voice gets on the free plan isn't written anywhere, so its words count too.
  if (is('voice_access_denied', 'subscription_required', 'feature_not_available', 'paid_plan_required') || /library voice|free users?\b/i.test(d?.message ?? '')) return 'paid';
  if (is('insufficient_permissions', 'missing_permissions')) return 'permission';
  if (is('voice_not_found')) return 'voice';
  if (status === 401 && codes.length && !is(...KEY_CODES)) return 'refused';
  return { 401: 'key', 402: 'credit', 429: 'busy' }[status] ?? 'other';
}

/** What we say for each reason. The rest ('voice', 'other') has no sentence of its own. */
export function elevenText(why) {
  switch (why) {
    case 'key': return $t`That key didn't work. Copy it again from ${ELEVEN_SITE} and retry.`;
    case 'permission': return $t('The key is valid but is not allowed to speak. On the ElevenLabs site, turn on Text to Speech for this key and try again.');
    case 'hidden': return $t('The key works but does not let me see your voices. I will use a default voice.');
    case 'empty': return $t('No voices in your account. Add one on the ElevenLabs site.');
    case 'paid': return $t('This voice needs a paid ElevenLabs plan. Pick another.');
    case 'standard': return $t('ElevenLabs does not let your account use my default voice, so I keep answering in writing. On their site, turn on Voices for this key, then pick one of your voices here.');
    case 'credit': return $t('Your ElevenLabs credit ran out. I keep answering in writing.');
    case 'unusual': return $t('ElevenLabs blocked the free plan on this network. Turn off your VPN, try another internet connection or use a paid plan. I keep answering in writing.');
    case 'refused': return $t('ElevenLabs refused just now. Try again in a little while. I keep answering in writing.');
    case 'busy': return $t('ElevenLabs got too many requests just now. Try again in a moment.');
    case 'network': return $t('With no internet, I have no voice. I keep answering in writing.');
    default: return $t("My voice isn't working right now, so replies are text for now.");
  }
}

/**
 * Is the key good, and which voices does the account have? Never throws and costs nothing. { ok: true, credit: null,
 * voices: [{ id, name, own }] } (voices: null when the key may not list them) or { ok: false, reason }. That it may
 * speak only shows when it does (the speaker's probe).
 */
export async function elevenAccount(key, { fetchImpl = fetch, timeout = 6000 } = {}) {
  const voices = [];
  let next = '';
  for (let page = 0; page < 5; page++) {
    let r, body;
    try {
      r = await fetchImpl(`${ELEVEN_API}/v2/voices?page_size=100${next && `&next_page_token=${encodeURIComponent(next)}`}`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(timeout) });
      body = await r.text();
    } catch { return { ok: false, reason: 'network' }; }
    if (!r.ok) {
      const why = elevenWhy(r.status, body);
      return why === 'permission' ? { ok: true, credit: null, voices: null } : { ok: false, reason: why };
    }
    let m = null;
    try { m = JSON.parse(body); } catch {}
    for (const v of m?.voices ?? []) {
      if (!/^[\w-]{1,64}$/.test(v?.voice_id ?? '')) continue;
      voices.push({ id: v.voice_id, name: String(v.name ?? '').trim().slice(0, 80) || v.voice_id, own: ['generated', 'cloned', 'premade'].includes(v.category) });
    }
    next = m?.has_more ? String(m.next_page_token ?? '') : '';
    if (!next) break;
  }
  return { ok: true, credit: null, voices };
}

/** One reply's voice: GeminiVoice's say/end/abort and its queue. voice: null for a standard one. Errors carry why. */
export class ElevenVoice extends GeminiVoice {
  constructor(o) { super({ maxInFlight: MAX_IN_FLIGHT, ...o, voice: o.voice || null }); }

  say(text) { super.say(plain(text)); }

  // The sentence's request, on the voice picked, or on the first standard one the account may use.
  async ask(text) {
    let err = null;
    for (const voice of this.voice ? [this.voice] : STANDARD_VOICES) {
      let r;
      try {
        r = await this.fetchImpl(`${ELEVEN_API}/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=pcm_${ELEVEN_RATE}`, {
          method: 'POST', headers: { 'xi-api-key': this.key, 'content-type': 'application/json' }, body: JSON.stringify({ text, model_id: this.model }), signal: this.stopper.signal,
        });
      } catch { throw Object.assign(new Error('ElevenLabs: no connection'), { why: 'network' }); }
      if (r.ok) { if (this.state !== 'done') this.voice = voice; return r; }
      const why = elevenWhy(r.status, await r.text().catch(() => ''));
      if (!err || why !== 'voice') err = Object.assign(new Error(`ElevenLabs: ${r.status} ${why}`), { status: r.status, why });
      if (!['paid', 'voice'].includes(why)) break;
    }
    if (!this.voice && ['paid', 'voice'].includes(err.why)) err.why = 'standard'; // none of ours: picking another isn't possible
    throw err;
  }

  async run(job) {
    job.state = 'running';
    const arm = () => { clearTimeout(job.timer); job.timer = setTimeout(() => this.fail(Object.assign(new Error('ElevenLabs stopped sending audio'), { why: 'other' })), this.audioTimeout); };
    arm();
    try {
      const parts = (await this.ask(job.text)).body.getReader();
      let got = false;
      for (;;) {
        const { done, value } = await parts.read().catch(() => { throw Object.assign(new Error('ElevenLabs: the connection dropped'), { why: 'network' }); });
        if (this.state === 'done') return;
        if (done) break;
        const pcm = this.whole(job, Buffer.from(value));
        if (!pcm.length) continue;
        got = true; arm();
        job.chunks.push(pcm);
        this.drain();
      }
      if (!got) throw Object.assign(new Error('ElevenLabs sent no audio'), { why: 'other' });
    } catch (e) {
      return this.fail(e);
    }
    clearTimeout(job.timer);
    job.state = 'done';
    this.pump();
    this.drain();
  }
}
