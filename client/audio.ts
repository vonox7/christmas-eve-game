// Voice and sound on the TV laptop (Chrome): the server's rendered voices and small chimes.

export type VoiceKind = "narrator" | "gabriel" | "character" | "player";

// ------------------------------------------------------------------ text to speech
// Only the natural voices rendered on the server. No system voice: if a line has no voice
// (Gemini too slow or today's allowance used up), the TV asks someone to read it aloud.
let speakToken = {};
let current: HTMLAudioElement | null = null;
let serverVoice = true;

export type Spoken = "played" | "missing" | "cancelled";

export const tts = {
  rate: 1,
  /** Whether the server has a voice engine at all (set from the server state). */
  set server(on: boolean) { serverVoice = on; },
  /** Plays a line's voice from the laptop server (usually cached ahead of time). */
  async speak(text: string, kind: VoiceKind = "narrator", who = "", mood = ""): Promise<Spoken> {
    this.cancel();
    const token = (speakToken = {});
    if (!serverVoice) return "missing";
    const played = await new Promise<boolean>((resolve) => {
      const a = new Audio(`/speak?${new URLSearchParams({ kind, who, text, ...(mood ? { mood } : {}) })}`);
      current = a;
      a.playbackRate = this.rate;
      a.onended = () => resolve(true);
      a.onerror = () => resolve(false);
      a.play().catch(() => resolve(false));
    });
    if (current && speakToken === token) current = null;
    if (speakToken !== token) return "cancelled";
    return played ? "played" : "missing";
  },
  cancel() {
    speakToken = {};
    current?.pause();
    current = null;
  },
  pause(on: boolean) {
    if (on) current?.pause(); else void current?.play().catch(() => {});
  },
};

// ------------------------------------------------------------------ gameplay sounds
// No background music: sound only where it tells the players something.
let ctx: AudioContext | undefined;
let master: GainNode;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export function initAudio() {
  if (ctx) return;
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
}

/** Optional recording for the sing-along: public/music/<songId>.mp3. */
export async function songRecording(songId: string): Promise<HTMLAudioElement | null> {
  const file = `/music/${songId}.mp3`;
  const ok = await fetch(file, { method: "HEAD" }).then((r) => r.ok).catch(() => false);
  if (!ok) return null;
  const a = new Audio(file);
  a.volume = 0.8;
  void a.play();
  return a;
}

/**
 * "turn": someone steps forward. "done": everyone has answered.
 * "dice": the dice rattle. "good" / "bad": how the roll went.
 */
export function chime(kind: "turn" | "done" | "dice" | "good" | "bad") {
  if (!ctx) return;
  if (kind === "dice") return rattle();
  const notes = { turn: [76, 83], done: [72, 76, 79, 84], good: [72, 79, 84, 88], bad: [67, 63] }[kind];
  notes.forEach((m, i) => {
    const t = ctx!.currentTime + i * 0.11;
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = "sine";
    o.frequency.value = hz(m);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 1.5);
  });
}

/** Dice on a wooden table: a handful of short clicks, slowing down. */
function rattle() {
  const c = ctx!;
  let t = c.currentTime;
  for (let i = 0; i < 9; i++) {
    const len = Math.floor(c.sampleRate * 0.03);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2200 + Math.random() * 1200;
    const g = c.createGain();
    g.gain.value = 0.25 * (1 - i / 12);
    src.connect(bp).connect(g).connect(master);
    src.start(t);
    t += 0.05 + i * 0.022;
  }
}
