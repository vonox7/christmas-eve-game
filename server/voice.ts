// Voices for the TV: Gemini text-to-speech with per-line moods. The game only plays what is in
// public/voices/ (Opus, in git; the TV loads /voices/<key>.webm); a missing line is shown to read
// aloud. Only `bun run prerender` makes new lines (makeVoices, paid, needs GEMINI_API_KEY and ffmpeg).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { Voice as VoiceKind } from "./engine/types.ts";
import { VOICES } from "./paths.ts";

export interface Cast {
  /** Gemini voice id: native German voices from the voice library (GET /v1beta/voices?language_code=de-DE). */
  voice: string;
  /** Speaking style hint. English on purpose (Google's advice for best results); the text stays German. */
  style: string;
}

// The general Gemini voices (Puck, Sulafat, ...) are English voices: reading German, they sound
// English. The de-de-* voices are native German speakers. There are no Austrian voices, and
// Google advises against forcing an accent through the style, so the Austrian touch lives in
// the written words, not in the accent.
const CLEAR = "Native German speaker. Clear, natural pacing for older listeners.";

/** Who sounds how. Change voices here; the cache keys include voice and style. */
export function castFor(kind: VoiceKind, who = "", mood?: string): Cast {
  const base = baseCast(kind, who);
  // The mood shapes this one line; the speaker's own voice and character stay the same.
  return mood?.trim() ? { voice: base.voice, style: `${base.style} In this line: ${mood.trim()}.` } : base;
}

function baseCast(kind: VoiceKind, who: string): Cast {
  if (kind === "gabriel") return { voice: "de-de-podcaster-3", style: `The angel Gabriel: warm, cheerful, a little excited and slightly clumsy, solemn when announcing good news. ${CLEAR}` };
  if (kind === "narrator") return { voice: "de-de-storyteller-4", style: `A warm storyteller reading the Christmas story to a family on Christmas Eve: calm, gentle, a smile in the voice. ${CLEAR}` };
  if (kind === "player") return { voice: "de-de-csagent-11", style: `An eager family member calling out, friendly and a bit indignant. ${CLEAR}` };
  if (/herodes/i.test(who)) return { voice: "de-de-concierge-5", style: `King Herod: polite, smooth and royal, but clearly suspicious. Never threatening. ${CLEAR}` };
  if (/esel/i.test(who)) return { voice: "de-de-training-4", style: `A stubborn but good-natured donkey, slow and grumbling, comic. ${CLEAR}` };
  if (/wirtin|maria|hanna|rahel|frau|hirtin|sterndeuterin/i.test(who)) return { voice: "de-de-tutor-8", style: `A kind, warm woman speaking gently. ${CLEAR}` };
  if (/wirt/i.test(who)) return { voice: "de-de-training-3", style: `A busy, slightly grumpy innkeeper in a crowded town, comic but kind at heart. ${CLEAR}` };
  if (/josef/i.test(who)) return { voice: "de-de-storyteller-2", style: `Joseph, a kind and calm carpenter. ${CLEAR}` };
  return { voice: "de-de-csagent-3", style: `A friendly character in a Christmas play. ${CLEAR}` };
}

export interface Line {
  text: string;
  kind: VoiceKind;
  who?: string;
  /** How this one line is spoken (Stimmung). */
  mood?: string;
}

/** "off": no voices at all (demo recording, tests). */
export type Engine = "gemini" | "off";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODEL = () => process.env.GEMINI_TTS_MODEL ?? "gemini-3.8-flash-tts";
const MAX_CHARS = 1500;

/** What actually gets spoken: no typographic quotes, bounded length. */
export function clean(text: string): string {
  return String(text ?? "").replace(/[„“”"»«]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
}

/** A line's file name: changes when its text, voice, style or the model change. */
export function voiceKey(line: Line, model = MODEL()): string {
  const cast = castFor(line.kind, line.who, line.mood);
  return createHash("sha1").update(JSON.stringify([model, cast.voice, cast.style, clean(line.text)])).digest("hex");
}

/** The voices the game plays: only what is in public/voices/. */
export class Voice {
  readonly engine: Engine;
  /** Off (VOICE_ENGINE=off), or there are no voices at all: every line is read aloud. */
  readonly enabled: boolean;
  readonly model: string;
  readonly stats = { hits: 0, missing: 0 };
  readonly dir: string;

  constructor(o: { engine?: Engine; dir?: string; model?: string } = {}) {
    this.engine = o.engine ?? (process.env.VOICE_ENGINE === "off" ? "off" : "gemini");
    this.model = o.model ?? MODEL();
    this.dir = o.dir ?? VOICES;
    this.enabled = this.engine !== "off" && this.shipped() > 0;
  }

  key(line: Line) { return voiceKey(line, this.model); }
  file(key: string) { return join(this.dir, `${key}.webm`); }

  /** How many voices there are. */
  shipped() {
    return existsSync(this.dir) ? readdirSync(this.dir).filter((f) => f.endsWith(".webm")).length : 0;
  }

  /** The file behind a /voices/ URL, or undefined for anything else. */
  fileFor(path: string): string | undefined {
    const m = path.match(/^\/voices\/([0-9a-f]{40})\.webm$/);
    return m ? this.file(m[1]) : undefined;
  }

  /** Whether a line has its voice. */
  cached(line: Line) { return existsSync(this.file(this.key(line))); }

  /** Where the TV loads the line's voice, or null: then the TV shows it to read aloud. */
  url(line: Line): string | null {
    const key = this.key(line);
    if (this.enabled && clean(line.text) && existsSync(this.file(key))) { this.stats.hits++; return `/voices/${key}.webm`; }
    this.stats.missing++;
    return null;
  }
}

/** How long Gemini asks us to wait, in ms: "retry in 0.4s", "retry in 15h9m19s", "retry in 500ms". */
export function retryWait(message: string): number | undefined {
  const m = message.match(/retry in\s+((?:[\d.]+\s*(?:h|ms|m|s)\s*)+)/i);
  if (!m) return undefined;
  const unit = { h: 3600000, m: 60000, s: 1000, ms: 1 } as const;
  let ms = 0;
  for (const [, n, u] of m[1].matchAll(/([\d.]+)\s*(h|ms|m|s)/gi)) ms += Number(n) * unit[u.toLowerCase() as keyof typeof unit];
  return ms;
}

/**
 * Gemini's voices are kept as Opus at 40 kbit/s in WebM: a tenth of the WAV's size and hardly
 * different to listen to (tested on all lines against AAC, HE-AAC, MP3 and FLAC). Chrome plays it.
 * Making them needs ffmpeg; playing them does not.
 */
export const OPUS_ARGS = ["-c:a", "libopus", "-b:a", "40k", "-vbr", "on", "-compression_level", "10", "-application", "audio"];

/** Turns a WAV into the Opus file the game plays. Returns the error text, or "" if it worked. */
export async function toOpus(wav: Uint8Array, out: string): Promise<string> {
  if (!Bun.which("ffmpeg")) return "ffmpeg is missing (on a Mac: brew install ffmpeg), it is needed to save Gemini voices";
  const proc = Bun.spawn(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "wav", "-i", "pipe:0", ...OPUS_ARGS, "-f", "webm", out], {
    stdin: wav, stdout: "ignore", stderr: "pipe",
  });
  return (await proc.exited) === 0 ? "" : `ffmpeg failed: ${(await new Response(proc.stderr).text()).trim().slice(0, 300)}`;
}

/** Gemini returns WAV; raw PCM (24 kHz mono s16le) is wrapped just in case. */
export function toWav(bytes: Uint8Array, sampleRate = 24000): Uint8Array {
  if (bytes.length >= 4 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF") return bytes;
  const header = new DataView(new ArrayBuffer(44));
  const str = (o: number, s: string) => [...s].forEach((c, i) => header.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); header.setUint32(4, 36 + bytes.length, true); str(8, "WAVE");
  str(12, "fmt "); header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true); header.setUint32(28, sampleRate * 2, true); header.setUint16(32, 2, true); header.setUint16(34, 16, true);
  str(36, "data"); header.setUint32(40, bytes.length, true);
  const out = new Uint8Array(44 + bytes.length);
  out.set(new Uint8Array(header.buffer), 0);
  out.set(bytes, 44);
  return out;
}

/** Finds the base64 audio in an Interactions API response. */
function audioFrom(json: any): string | undefined {
  for (const step of json?.steps ?? []) {
    if (step?.type !== "model_output") continue;
    for (const c of step.content ?? []) if (c?.type === "audio" && c.data) return c.data;
  }
  return json?.output_audio?.data;
}

const clock = (t: number) => new Date(t).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });

export interface MakeOptions {
  /** Default: GEMINI_API_KEY from .env. */
  apiKey?: string;
  model?: string;
  /** Where the voices go (default public/voices/). */
  dir?: string;
  /** Injected for tests. */
  fetch?: typeof fetch;
  /** Requests at the same time. */
  concurrency?: number;
  /** Requests allowed per window (default GEMINI_RPM from .env, else 10: the "Tier 1" limit). */
  requestsPerMinute?: number;
  /** Length of that window (tests shorten it). */
  rateWindowMs?: number;
  /** Timeout of one request. */
  requestTimeoutMs?: number;
  /** Pause before retrying an overloaded request, times the attempt (tests shorten it). */
  retryBaseMs?: number;
  /** Called after each line, for progress output. */
  onLine?: (r: MakeResult) => void;
}

export interface MakeResult {
  made: number;
  failed: number;
  /** Lines still missing (Gemini's daily limit, or failures). */
  left: number;
  /** Gemini said the day's allowance is used up until then ("" if not). */
  dayLimitUntil: string;
}

/**
 * Makes the missing voices with Gemini (paid), a few at a time. Nothing is counted or kept on
 * disk about Gemini's limits: it stays under the per-minute limit, pauses when Gemini says "too
 * fast", and stops when Gemini says the day's allowance is used up.
 */
export async function makeVoices(lines: Line[], o: MakeOptions = {}): Promise<MakeResult> {
  const apiKey = o.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  const model = o.model ?? MODEL();
  const dir = o.dir ?? VOICES;
  const doFetch = o.fetch ?? fetch;
  const file = (key: string) => join(dir, `${key}.webm`);
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");
  mkdirSync(dir, { recursive: true });

  const todo = new Map<string, Line>();
  for (const line of lines) {
    const key = voiceKey(line, model);
    if (clean(line.text) && !existsSync(file(key))) todo.set(key, line);
  }
  const queue = [...todo];
  const result: MakeResult = { made: 0, failed: 0, left: queue.length, dayLimitUntil: "" };
  const window = o.rateWindowMs ?? 60000;
  const perWindow = Math.max(1, (o.requestsPerMinute ?? (Number(process.env.GEMINI_RPM) || 10)) - 1);
  const recent: number[] = [];
  let pausedUntil = 0;
  let blockedUntil = 0;

  /** Waits for a free request under the per-minute limit; false once the day is used up. */
  const slot = async () => {
    for (;;) {
      if (blockedUntil) return false;
      const now = Date.now();
      while (recent.length && now - recent[0] >= window) recent.shift();
      const wait = Math.max(pausedUntil - now, recent.length >= perWindow ? recent[0] + window - now : 0);
      if (wait <= 0) { recent.push(now); return true; }
      await Bun.sleep(Math.min(wait, 250));
    }
  };

  const one = async (key: string, line: Line): Promise<boolean> => {
    const cast = castFor(line.kind, line.who, line.mood);
    const body = JSON.stringify({
      model,
      input: [{ type: "user_input", content: [{ type: "text", text: clean(line.text), annotations: [{ type: "speech_metadata", style: cast.style }] }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: cast.voice }] },
    });
    const fail = (why: string) => { result.failed++; console.warn(`[voice] ${line.kind}/${line.who ?? ""} failed: ${why}`); return false; };
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!(await slot())) return false;
      try {
        const res = await doFetch(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body,
          signal: AbortSignal.timeout(o.requestTimeoutMs ?? 30000),
        });
        if (!res.ok) {
          const msg = (await res.text()).slice(0, 300);
          if (res.status === 429) {
            const wait = retryWait(msg) ?? 10000;
            if (/per day|daily/i.test(msg) || wait > 5 * 60000) {
              // The daily limit: stop; whatever is missing comes next time.
              blockedUntil ||= Date.now() + wait;
              result.dayLimitUntil = clock(blockedUntil);
              return false;
            }
            // Over the per-minute limit: pause all requests for as long as Gemini asks, then retry.
            pausedUntil = Math.max(pausedUntil, Date.now() + wait);
            continue;
          }
          if (res.status >= 500) { await Bun.sleep((o.retryBaseMs ?? 800) * (attempt + 1)); continue; }
          return fail(`${res.status} ${msg}`);
        }
        const data = audioFrom(await res.json());
        if (!data) return fail("no audio in the response");
        const tmp = `${file(key)}.${process.pid}.tmp`;
        const err = await toOpus(toWav(Buffer.from(data, "base64")), tmp);
        if (err) return fail(err);
        renameSync(tmp, file(key));
        return true;
      } catch (e) {
        if (e instanceof Error && e.name === "TimeoutError") continue;
        return fail(e instanceof Error ? e.message : String(e));
      }
    }
    return fail("still refused after 4 attempts");
  };

  const worker = async () => {
    for (let next = queue.shift(); next && !blockedUntil; next = queue.shift()) {
      if (await one(...next)) { result.made++; result.left--; }
      o.onLine?.(result);
    }
  };
  await Promise.all(Array.from({ length: o.concurrency ?? 3 }, worker));
  return result;
}
