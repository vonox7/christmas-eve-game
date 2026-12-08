// Voices for the TV. Two engines:
//   gemini (default): Gemini text-to-speech with per-line moods. The story's lines come with the
//          game in voices/ (Opus), so playing needs no key. With GEMINI_API_KEY (paid) the
//          missing lines are made too; without it, a missing line is shown to read aloud.
//   macos  (VOICE_ENGINE=macos, free, offline): the Mac's own German voices via `say`.
//          Free "Premium"/"Enhanced" voices sound much better; they are downloaded once in
//          System Settings > Accessibility > Read & Speak (bun run check-keys says which).
// Upcoming lines are rendered ahead in the background, so most lines play instantly.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Voice as VoiceKind } from "./engine/types.ts";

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

// ------------------------------------------------------------------ macOS voices
export interface MacCast {
  /** Full voice name as `say -v '?'` lists it (a bare "Flo" would pick the English Flo). */
  voice: string;
  /** Words per minute. */
  rate: number;
}

/** Preferred German Mac voices per speaker, best first. Premium/Enhanced ones are free downloads. */
export const MAC_PREFS = {
  narrator: ["Anna (Premium)", "Petra (Premium)", "Anna (Enhanced)", "Petra (Enhanced)", "Anna"],
  gabriel: ["Yannick (Premium)", "Yannick (Enhanced)", "Markus (Premium)", "Markus (Enhanced)", "Reed", "Eddy", "Anna"],
  player: ["Petra (Premium)", "Petra (Enhanced)", "Helena (Premium)", "Helena (Enhanced)", "Sandy", "Anna"],
  herod: ["Viktor (Premium)", "Viktor (Enhanced)", "Martin (Premium)", "Martin (Enhanced)", "Rocko", "Anna"],
  donkey: ["Grandpa", "Rocko", "Anna"],
  woman: ["Helena (Premium)", "Helena (Enhanced)", "Petra (Premium)", "Petra (Enhanced)", "Shelley", "Grandma", "Anna"],
  innkeeper: ["Martin (Premium)", "Martin (Enhanced)", "Viktor (Premium)", "Viktor (Enhanced)", "Rocko", "Anna"],
  joseph: ["Markus (Premium)", "Markus (Enhanced)", "Yannick (Premium)", "Yannick (Enhanced)", "Eddy", "Anna"],
  // Shepherds and wise men: not Viktor, who is Herod in the same station as the wise men.
  other: ["Martin (Premium)", "Martin (Enhanced)", "Markus (Premium)", "Markus (Enhanced)", "Reed", "Anna"],
} as const;
const MAC_RATE = { narrator: 165, gabriel: 180, player: 185, character: 175 } as const;

export type MacRole = keyof typeof MAC_PREFS;

export function macRole(kind: VoiceKind, who = ""): MacRole {
  if (kind === "narrator" || kind === "gabriel" || kind === "player") return kind;
  if (/herodes/i.test(who)) return "herod";
  if (/esel/i.test(who)) return "donkey";
  if (/wirtin|maria|hanna|rahel|frau|hirtin|sterndeuterin/i.test(who)) return "woman";
  if (/wirt/i.test(who)) return "innkeeper";
  if (/josef/i.test(who)) return "joseph";
  return "other";
}

/** German voices installed on this Mac, as `say` names them. */
export function macVoices(): string[] {
  if (process.platform !== "darwin") return [];
  const out = Bun.spawnSync(["say", "-v", "?"]).stdout.toString();
  return out.split("\n").flatMap((l) => {
    const m = l.match(/^(.+?)\s+(de_[A-Z]{2})\s+#/);
    return m ? [m[1].trim()] : [];
  }).filter((n, i, all) => all.indexOf(n) === i);
}

/** The installed voice for a preferred name: "Anna" matches "Anna" or "Anna (German (Germany))". */
export function pickMacVoice(prefs: readonly string[], installed: string[]): string | undefined {
  for (const p of prefs) {
    const hit = installed.find((n) => n === p || n.startsWith(`${p} (German`));
    if (hit) return hit;
  }
  return installed.find((n) => /Premium|Enhanced/.test(n)) ?? installed[0];
}

/** Slower for solemn or tender lines, a bit faster for excited ones. `say` has no other mood control. */
export function macRate(kind: VoiceKind, mood = ""): number {
  const base = MAC_RATE[kind];
  if (/slow|solemn|reverent|tender|calm|whisper|moved|gentle/i.test(mood)) return Math.round(base * 0.88);
  if (/excited|cheerful|laugh|fast|hurried|proud|relieved/i.test(mood)) return Math.round(base * 1.08);
  return base;
}

export interface Line {
  text: string;
  kind: VoiceKind;
  who?: string;
  /** How this one line is spoken (Stimmung). */
  mood?: string;
}

/** "off": no server voice at all (demo recording, tests). */
export type Engine = "macos" | "gemini" | "off";

export interface VoiceOptions {
  /** Default: VOICE_ENGINE from .env, else macos. */
  engine?: Engine;
  /** macOS only: German voices to choose from (default: what this Mac has installed). */
  macVoices?: string[];
  apiKey?: string;
  model?: string;
  dir?: string;
  /** Injected for tests. */
  fetch?: typeof fetch;
  /** Parallel background renders. */
  concurrency?: number;
  /** Gemini: requests allowed per window (default GEMINI_RPM from .env, else 10: the "Tier 1" limit). */
  requestsPerMinute?: number;
  /** Length of that window (tests shorten it). */
  rateWindowMs?: number;
  /** Gemini: requests allowed per day (default GEMINI_RPD from .env, else 100: the "Tier 1" limit). */
  requestsPerDay?: number;
  /** Gemini: requests per day the automatic warm-up leaves for the game itself (default 40). */
  warmReserve?: number;
  /** Gemini: how long the TV waits for a line before showing it to be read aloud. */
  liveWaitMs?: number;
  /** Gemini: timeout of one request. */
  requestTimeoutMs?: number;
  /** Gemini: pause before retrying an overloaded request, times the attempt (tests shorten it). */
  retryBaseMs?: number;
}

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";

/** How long Gemini asks us to wait, in ms: "retry in 0.4s", "retry in 15h9m19s", "retry in 500ms". */
export function retryWait(message: string): number | undefined {
  const m = message.match(/retry in\s+((?:[\d.]+\s*(?:h|ms|m|s)\s*)+)/i);
  if (!m) return undefined;
  const unit = { h: 3600000, m: 60000, s: 1000, ms: 1 } as const;
  let ms = 0;
  for (const [, n, u] of m[1].matchAll(/([\d.]+)\s*(h|ms|m|s)/gi)) ms += Number(n) * unit[u.toLowerCase() as keyof typeof unit];
  return ms;
}

/** Gemini's daily limits start over at midnight Pacific time. */
const pacificDay = (t = Date.now()) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const clock = (t: number) => new Date(t).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });

/**
 * Gemini requests, kept on disk next to the voices: the server and `bun run prerender` share one
 * budget, and a restart does not forget that today's requests are used up.
 */
interface Usage {
  /** Pacific date the count belongs to. */
  day: string;
  /** Lines made that day. */
  count: number;
  /** When recent requests were sent (per-minute limit). */
  recent: number[];
  /** Gemini asked for a short pause (per-minute limit). */
  pausedUntil: number;
  /** Gemini said the daily limit is used up until then. */
  blockedUntil: number;
}

type Need = "live" | "ahead" | "warm";
const MAX_CHARS = 1500;

/**
 * Gemini's voices are kept as Opus at 40 kbit/s in WebM: a tenth of the WAV's size and hardly
 * different to listen to (tested on all lines against AAC, HE-AAC, MP3 and FLAC). Chrome plays it.
 * Making them needs ffmpeg (brew install ffmpeg); playing them does not.
 */
export const OPUS_ARGS = ["-c:a", "libopus", "-b:a", "40k", "-vbr", "on", "-compression_level", "10", "-application", "audio"];

/** Turns a WAV into the Opus file the cache keeps. Returns the error text, or "" if it worked. */
export async function toOpus(wav: Uint8Array, out: string): Promise<string> {
  if (!Bun.which("ffmpeg")) return "ffmpeg is missing (brew install ffmpeg), it is needed to save Gemini voices";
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

export class Voice {
  readonly engine: Engine;
  /** Voices can be played: Gemini's shipped lines, or Mac voices. */
  readonly enabled: boolean;
  /** New lines can be made: Gemini with a key, or Mac voices. Without it only shipped lines play. */
  readonly canMake: boolean;
  readonly model: string;
  /** What the startup line and the /voices page show. */
  readonly label: string;
  /** German macOS voices found on this Mac (the voices, or Gemini's stand-in when it is too slow). */
  readonly installed: string[] = [];
  readonly stats = { hits: 0, rendered: 0, failed: 0, skipped: 0, ahead: 0, missing: 0, rateWaits: 0, liveMs: [] as number[] };
  private dir: string;
  private fetch: typeof fetch;
  private inflight = new Map<string, Promise<string | null>>();
  private queue: { line: Line; key: string }[] = [];
  /** Lines that might come up some evening (warm-up at server start); only rendered when nothing else waits. */
  private warmQueue: { line: Line; key: string }[] = [];
  private running = 0;
  /** Wakes the warm-up again once Gemini's daily limit is over. */
  private wakeTimer: ReturnType<typeof setTimeout> | undefined;
  private warnedUntil = 0;

  constructor(private o: VoiceOptions = {}) {
    const env = process.env.VOICE_ENGINE;
    this.engine = o.engine ?? (env === "macos" || env === "off" ? env : "gemini");
    this.model = o.model ?? process.env.GEMINI_TTS_MODEL ?? "gemini-3.8-flash-tts";
    // Gemini's voices come with the game (voices/, in git): they cost money and the daily limit.
    // Mac voices are quick to make again, so they go to a temporary folder macOS clears by itself.
    this.dir = o.dir ?? (this.engine === "gemini" ? join(import.meta.dir, "..", "voices") : join(tmpdir(), "reise-nach-bethlehem-voices"));
    this.fetch = o.fetch ?? fetch;
    mkdirSync(this.dir, { recursive: true });
    if (this.engine === "off") {
      this.enabled = this.canMake = false;
      this.label = "off";
    } else if (this.engine === "macos") {
      this.installed = o.macVoices ?? macVoices();
      this.enabled = this.canMake = this.installed.length > 0;
      this.label = "macOS voices (free, offline)";
    } else {
      const key = o.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
      this.o.apiKey = key;
      this.canMake = !!key;
      this.enabled = this.canMake || this.shipped() > 0;
      this.label = this.canMake
        ? `Gemini (${this.model}), a line without voice is shown to read aloud`
        : `Gemini, ${this.shipped()} lines from voices/ (no GEMINI_API_KEY: a missing line is shown to read aloud)`;
    }
  }

  key(line: Line): string {
    return this.keyFor(this.engine, line);
  }

  private keyFor(engine: Engine, line: Line): string {
    const id = engine === "macos"
      ? ["macos", this.macCast(line).voice, this.macCast(line).rate]
      : [this.model, castFor(line.kind, line.who, line.mood).voice, castFor(line.kind, line.who, line.mood).style];
    return createHash("sha1").update(JSON.stringify([...id, clean(line.text)])).digest("hex");
  }

  /** Which Mac voice and speed a line gets. */
  macCast(line: Line): MacCast {
    return { voice: pickMacVoice(MAC_PREFS[macRole(line.kind, line.who)], this.installed) ?? "Anna", rate: macRate(line.kind, line.mood) };
  }

  /** Gemini's voices are kept as Opus (see OPUS_ARGS); Mac voices are quick to make, so they stay WAV. */
  get ext() { return this.engine === "gemini" ? "webm" : "wav"; }

  file(key: string) {
    return join(this.dir, `${key}.${this.ext}`);
  }

  /** How many voices are on disk. */
  shipped() {
    return readdirSync(this.dir).filter((f) => f.endsWith(`.${this.ext}`)).length;
  }

  /** Whether a line's voice is already on disk. */
  cached(line: Line) {
    return existsSync(this.file(this.key(line)));
  }

  /** Path to the audio for a line (cached or rendered now), or null if it cannot be made. */
  async get(line: Line): Promise<string | null> {
    const key = this.key(line);
    if (existsSync(this.file(key))) { this.stats.hits++; return this.file(key); }
    // Jump the queue: a live line beats background work.
    this.queue = this.queue.filter((q) => q.key !== key);
    this.warmQueue = this.warmQueue.filter((q) => q.key !== key);
    const started = Date.now();
    const job = this.render(line, key, "live");
    // Gemini gets a few seconds; after that (or when today's allowance is used up) the TV shows
    // the line to be read aloud. Gemini keeps working on it, so a repeat gets the voice.
    const out = this.engine === "gemini"
      ? await Promise.race([job, Bun.sleep(this.o.liveWaitMs ?? 10000).then(() => null)])
      : await job;
    if (out) { this.stats.liveMs.push(Date.now() - started); return out; }
    this.stats.missing++;
    return null;
  }

  /** Renders lines in the background, a few at a time, in the order they will be spoken. */
  ahead(lines: Line[]) {
    this.enqueue(lines, this.queue);
  }

  /**
   * Lines that are likely in any evening (fixed texts, prepared stations). Rendered once and kept
   * on disk, so on the evening itself almost everything is ready. Game lines always go first.
   */
  warm(lines: Line[]) {
    this.enqueue(lines, this.warmQueue);
  }

  private enqueue(lines: Line[], into: { line: Line; key: string }[]) {
    if (!this.canMake) return;
    for (const line of lines) {
      if (!clean(line.text)) continue;
      const key = this.key(line);
      if (existsSync(this.file(key)) || this.inflight.has(key) || this.queue.some((q) => q.key === key) || into.some((q) => q.key === key)) continue;
      into.push({ line, key });
    }
    this.pump();
  }

  /** What the voice renderer is doing, for the TV's status line. */
  status() {
    const u = this.engine === "gemini" ? this.usage() : undefined;
    return {
      engine: this.engine, queued: this.queue.length, warming: this.warmQueue.length, running: this.running,
      rendered: this.stats.rendered, hits: this.stats.hits, missing: this.stats.missing, failed: this.stats.failed,
      waitingForLimit: u ? Math.max(0, Math.round((u.pausedUntil - Date.now()) / 1000)) : 0,
      today: u?.count ?? 0, perDay: this.perDay,
      dayLimitUntil: u && u.blockedUntil > Date.now() ? clock(u.blockedUntil) : u && u.count >= this.perDay ? "midnight PT" : "",
    };
  }

  /** Resolves when the background queue is empty, or only waits for tomorrow's Gemini allowance. */
  async idle(includeWarm = false) {
    while (this.queue.length || this.running || (includeWarm && this.warmQueue.length && this.dayLeft("warm"))) await Bun.sleep(20);
  }

  /** Lines of the warm-up that are not in the cache yet. */
  get warmLeft() { return this.warmQueue.length; }

  // ---------------------------------------------------------------- Gemini's limits

  private get perDay() { return this.o.requestsPerDay ?? (Number(process.env.GEMINI_RPD) || 100); }
  private get usageFile() { return join(this.dir, "gemini-usage.json"); }

  private usage(): Usage {
    let u: Partial<Usage> = {};
    try { u = JSON.parse(readFileSync(this.usageFile, "utf8")); } catch { /* none yet */ }
    const day = pacificDay();
    return { day, count: u.day === day ? (u.count ?? 0) : 0, recent: u.recent ?? [], pausedUntil: u.pausedUntil ?? 0, blockedUntil: u.blockedUntil ?? 0 };
  }

  private saveUsage(u: Usage) {
    const tmp = `${this.usageFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(u));
    renameSync(tmp, this.usageFile);
  }

  /** Whether today's Gemini allowance still has room; the warm-up leaves some for the game. */
  private dayLeft(need: Need): boolean {
    if (this.engine !== "gemini") return true;
    const u = this.usage();
    if (u.blockedUntil > Date.now()) return false;
    return u.count < (need === "warm" ? this.perDay - (this.o.warmReserve ?? 40) : this.perDay);
  }

  private pump() {
    while (this.running < (this.o.concurrency ?? 3) && (this.queue.length || this.warmQueue.length)) {
      const need: Need = this.queue.length ? "ahead" : "warm";
      // Warm-up waits for tomorrow's allowance instead of using up what the game needs.
      if (need === "warm" && !this.dayLeft("warm")) return this.wakeLater();
      const { line, key } = (need === "ahead" ? this.queue : this.warmQueue).shift()!;
      this.running++;
      this.stats.ahead++;
      this.render(line, key, need).finally(() => { this.running--; this.pump(); });
    }
  }

  private wakeLater() {
    if (this.wakeTimer) return;
    const until = this.usage().blockedUntil - Date.now();
    this.wakeTimer = setTimeout(() => { this.wakeTimer = undefined; this.pump(); }, Math.min(Math.max(until, 60000), 30 * 60000));
    this.wakeTimer.unref?.();
  }

  private render(line: Line, key: string, need: Need): Promise<string | null> {
    if (!this.canMake) return Promise.resolve(null);
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const job = (this.engine === "macos" ? this.sayMac(line, key) : this.gemini(line, key, need)).finally(() => this.inflight.delete(key));
    this.inflight.set(key, job);
    return job;
  }

  private async sayMac(line: Line, key: string): Promise<string | null> {
    const { voice, rate } = this.macCast(line);
    const tmp = `${this.file(key)}.${process.pid}.tmp.wav`;
    // The text goes in through stdin, so nothing in it can be read as an option.
    const proc = Bun.spawn(["say", "-v", voice, "-r", String(rate), "-o", tmp, "--file-format=WAVE", "--data-format=LEI16@24000", "-f", "-"], {
      stdin: new TextEncoder().encode(clean(line.text)), stdout: "ignore", stderr: "pipe",
    });
    if ((await proc.exited) !== 0 || !existsSync(tmp)) {
      this.stats.failed++;
      console.warn(`[voice] say ${voice} failed: ${(await new Response(proc.stderr).text()).trim()}`);
      return null;
    }
    renameSync(tmp, this.file(key));
    this.stats.rendered++;
    return this.file(key);
  }

  /**
   * Waits for a free request under Gemini's per-minute limit. Background work keeps a little room
   * for lines the TV needs right now. Returns false if the wait would pass the deadline.
   */
  private async slot(need: Need, deadline: number): Promise<"ok" | "late" | "day"> {
    const window = this.o.rateWindowMs ?? 60000;
    const perWindow = this.o.requestsPerMinute ?? (Number(process.env.GEMINI_RPM) || 10);
    const limit = Math.max(1, need === "live" ? perWindow - 1 : perWindow - 3);
    let waited = false;
    for (;;) {
      if (!this.dayLeft(need)) return "day";
      const now = Date.now();
      const u = this.usage();
      u.recent = u.recent.filter((t) => now - t < window);
      const full = u.recent.length >= limit ? u.recent[u.recent.length - limit] + window - now : 0;
      const wait = Math.max(u.pausedUntil - now, full);
      if (wait <= 0) { u.recent.push(now); this.saveUsage(u); return "ok"; }
      if (now + wait > deadline) return "late";
      if (!waited) { waited = true; this.stats.rateWaits++; }
      await Bun.sleep(Math.min(wait, 250));
    }
  }

  private async gemini(line: Line, key: string, need: Need): Promise<string | null> {
    const live = need === "live";
    const cast = castFor(line.kind, line.who, line.mood);
    const body = {
      model: this.model,
      input: [{ type: "user_input", content: [{ type: "text", text: clean(line.text), annotations: [{ type: "speech_metadata", style: cast.style }] }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: cast.voice }] },
    };
    // A live line may wait a little; background lines wait as long as it takes.
    const deadline = Date.now() + (live ? (this.o.liveWaitMs ?? 10000) : 15 * 60000);
    const fail = (why: string) => {
      this.stats.failed++;
      console.warn(`[voice] ${line.kind}/${line.who ?? ""} failed: ${why}`);
      return null;
    };
    for (let attempt = 0; attempt < 4; attempt++) {
      const slot = await this.slot(need, deadline);
      // Today's allowance is used up: the TV shows the line to read aloud; no retries until tomorrow.
      if (slot === "day") { this.stats.skipped++; return null; }
      if (slot === "late") return live ? null : fail("rate limit wait too long");
      try {
        const res = await this.fetch(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.o.apiKey! },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.o.requestTimeoutMs ?? 30000),
        });
        if (!res.ok) {
          const msg = (await res.text()).slice(0, 300);
          if (res.status === 429) {
            const wait = retryWait(msg) ?? 10000;
            const u = this.usage();
            if (/per day|daily/i.test(msg) || wait > 5 * 60000) {
              // The daily limit: no more requests until Gemini allows them again.
              u.blockedUntil = Math.max(u.blockedUntil, Date.now() + wait);
              this.saveUsage(u);
              if (Date.now() > this.warnedUntil) {
                this.warnedUntil = u.blockedUntil;
                console.warn(`[voice] Gemini's daily limit is used up until ${clock(u.blockedUntil)}; until then the TV shows new lines to read aloud.`);
              }
              this.stats.skipped++;
              return null;
            }
            // Over the per-minute limit: pause all requests for as long as Gemini asks, then retry.
            u.pausedUntil = Math.max(u.pausedUntil, Date.now() + wait);
            this.saveUsage(u);
            continue;
          }
          if (res.status >= 500) { await Bun.sleep((this.o.retryBaseMs ?? 800) * (attempt + 1)); continue; }
          return fail(`${res.status} ${msg}`);
        }
        const data = audioFrom(await res.json());
        if (!data) return fail("no audio in the response");
        const tmp = `${this.file(key)}.${process.pid}.tmp`;
        const err = await toOpus(toWav(Buffer.from(data, "base64")), tmp);
        if (err) return fail(err);
        renameSync(tmp, this.file(key));
        const u = this.usage();
        u.count++;
        this.saveUsage(u);
        this.stats.rendered++;
        return this.file(key);
      } catch (e) {
        if (e instanceof Error && e.name === "TimeoutError") continue;
        return fail(e instanceof Error ? e.message : String(e));
      }
    }
    return fail("still refused after 4 attempts");
  }
}

/** What actually gets spoken: no typographic quotes, bounded length. */
export function clean(text: string): string {
  return String(text ?? "").replace(/[„“”"»«]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
}

/** Saves a WAV (helper for the voice test script). */
export function saveWav(path: string, bytes: Uint8Array) {
  writeFileSync(path, bytes);
}

/** Sample lines for the voice showcase page (/voices): one per speaker, as they come up in the game. */
export const SAMPLES: (Line & { when: string })[] = [
  { kind: "narrator", when: "Erzählt die Geschichte, liest die Bibelverse", text: "Nazareth, an einem stillen Abend. Maria kehrt den Hof, und hoch oben im Himmel sucht ein Engel verzweifelt nach Empfang." },
  { kind: "gabriel", who: "Gabriel", when: "Spielleiter: fragt, wer etwas tut, und kommentiert die Würfel", text: "Fürchte dich nicht, Maria! Hallo? Hört man mich? Die Verbindung hier unten ist furchtbar." },
  { kind: "gabriel", who: "Gabriel", when: "Derselbe Engel nach einem Würfelwurf, mit Stimmung", mood: "excited, cheering", text: "Eine Sechs! Der Esel ist so beeindruckt, dass er freiwillig weitergeht." },
  { kind: "gabriel", who: "Gabriel", when: "Derselbe Engel, andere Stimmung: der Segen am Ende", mood: "tender and solemn, slow and warm", text: "Mögen dir die Worte nie ausgehen, besonders die guten. Und möge im neuen Jahr jemand zuhören, wenn du sie sagst." },
  { kind: "character", who: "Josef", when: "Josef, flüsternd", mood: "whispering, so as not to wake the baby", text: "Psst. Er schläft endlich. Bitte jetzt keine Engel mehr, nur für fünf Minuten." },
  { kind: "character", who: "Der Esel", when: "Der Esel auf dem Weg nach Bethlehem", text: "Noch ein Hügel? Ich bin ein Esel, kein Kamel. Na gut. Aber nur, weil Weihnachten ist." },
  { kind: "character", who: "Wirt Ezechiel", when: "Der Wirt in Bethlehem", text: "Ein Zimmer? Heute? Ganz Bethlehem ist voll bis unters Dach! Höchstens noch der Stall hinten." },
  { kind: "character", who: "Wirtin Rahel", when: "Die freundliche Wirtin", text: "Ach, ihr Armen, kommt herein. Im Stall ist es warm, und das Heu ist frisch." },
  { kind: "character", who: "König Herodes", when: "Herodes bei den Sterndeutern", text: "Ein neuer König, sagt ihr? Wie reizend. Sagt mir doch Bescheid, wenn ihr ihn gefunden habt." },
];
