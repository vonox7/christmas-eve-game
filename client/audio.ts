// Voice and sound on the TV laptop (Chrome): German text-to-speech, speech recognition via the
// laptop microphone, a quiet procedural pad and small chimes.

export type VoiceKind = "narrator" | "gabriel" | "character" | "player";

// ------------------------------------------------------------------ text to speech
const synth = window.speechSynthesis;
let voices: SpeechSynthesisVoice[] = [];
const loadVoices = () => { voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("de")); };
loadVoices();
synth.onvoiceschanged = loadVoices;

const PREFS: Record<VoiceKind, string[]> = {
  narrator: ["Anna (Premium)", "Anna (Enhanced)", "Petra (Premium)", "Anna", "Petra", "Google Deutsch", "Helena"],
  gabriel: ["Markus (Premium)", "Yannick (Premium)", "Markus", "Yannick", "Google Deutsch", "Martin"],
  character: ["Yannick (Premium)", "Viktor", "Yannick", "Markus", "Google Deutsch", "Anna"],
  player: ["Petra (Premium)", "Helena", "Petra", "Anna", "Google Deutsch"],
};
const STYLE: Record<VoiceKind, [rate: number, pitch: number]> = { narrator: [0.95, 1], gabriel: [0.93, 1.08], character: [0.98, 0.88], player: [1, 1.05] };

function voiceFor(kind: VoiceKind): SpeechSynthesisVoice | undefined {
  for (const name of PREFS[kind]) {
    const v = voices.find((x) => x.name === name) ?? voices.find((x) => x.name.startsWith(name));
    if (v) return v;
  }
  return voices[0]; // German only (filtered above), or undefined
}

let speakToken = {};
let current: HTMLAudioElement | null = null;
let serverVoice = true;

/** Fallback only: a German system voice. Never an English one reading German text. */
function speakSystem(text: string, kind: VoiceKind, token: object, rate: number): Promise<void> {
  const v = voiceFor(kind);
  if (!v) return new Promise((r) => setTimeout(r, 1200 + text.length * 60)); // stay silent, keep the pace
  const parts = text.replace(/[„“”"»«]/g, "").match(/[^.!?…]+[.!?…]*\s*/g) ?? [text];
  const [r0, pitch] = STYLE[kind] ?? STYLE.narrator;
  return parts.reduce<Promise<void>>((prev, part) => prev.then(() => new Promise<void>((resolve) => {
    if (speakToken !== token || !part.trim()) return resolve();
    const u = new SpeechSynthesisUtterance(part.trim());
    u.lang = "de-DE";
    u.voice = v;
    u.rate = r0 * rate;
    u.pitch = pitch;
    const guard = setTimeout(resolve, 2500 + part.length * 110);
    u.onend = u.onerror = () => { clearTimeout(guard); resolve(); };
    synth.speak(u);
  })), Promise.resolve());
}

export const tts = {
  rate: 1,
  /** Use the natural server voices (set from the server state). */
  set server(on: boolean) { serverVoice = on; },
  /**
   * Reads a line aloud with the natural voice rendered on the laptop server (usually cached
   * ahead of time). Resolves true when finished, false if cancelled.
   */
  async speak(text: string, kind: VoiceKind = "narrator", who = "", mood = ""): Promise<boolean> {
    this.cancel();
    const token = (speakToken = {});
    let played = false;
    if (serverVoice) {
      played = await new Promise<boolean>((resolve) => {
        const a = new Audio(`/speak?${new URLSearchParams({ kind, who, text, ...(mood ? { mood } : {}) })}`);
        current = a;
        a.playbackRate = this.rate;
        a.onended = () => resolve(true);
        a.onerror = () => resolve(false);
        a.play().catch(() => resolve(false));
      });
      if (current && speakToken === token) current = null;
    }
    if (!played && speakToken === token) await speakSystem(text, kind, token, this.rate);
    return speakToken === token;
  },
  cancel() {
    speakToken = {};
    current?.pause();
    current = null;
    synth.cancel();
  },
  pause(on: boolean) {
    if (on) { current?.pause(); synth.pause(); } else { void current?.play().catch(() => {}); synth.resume(); }
  },
};

// ------------------------------------------------------------------ speech recognition (Chrome)
interface RecResult { isFinal: boolean; 0: { transcript: string } }
interface RecEvent { resultIndex: number; results: ArrayLike<RecResult> }
interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: (e: RecEvent) => void; onerror: (e: { error: string }) => void; onend: () => void;
  start(): void; stop(): void; abort(): void;
}
const Recognition = (window as unknown as { webkitSpeechRecognition: new () => Rec }).webkitSpeechRecognition;

/**
 * Listens on the laptop microphone until the speaker pauses.
 * onPartial while talking, onFinal once (possibly empty). Returns a stop function.
 */
export function recognize(o: { onPartial: (t: string) => void; onFinal: (t: string) => void; onError?: (e: string) => void; maxMs?: number; silenceMs?: number }): () => void {
  const maxMs = o.maxMs ?? 30000, silenceMs = o.silenceMs ?? 1800;
  let finalText = "", interim = "", done = false;
  let silence: ReturnType<typeof setTimeout> | undefined;
  const started = Date.now();
  let rec: Rec;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(silence);
    clearTimeout(hard);
    try { rec.stop(); } catch { /* already stopped */ }
    o.onFinal(`${finalText} ${interim}`.trim());
  };
  const startRec = () => {
    rec = new Recognition();
    rec.lang = "de-AT";
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += (finalText ? " " : "") + r[0].transcript.trim();
        else interim += r[0].transcript;
      }
      o.onPartial(`${finalText} ${interim}`.trim());
      clearTimeout(silence);
      silence = setTimeout(finish, silenceMs);
    };
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { o.onError?.(e.error); done = true; } };
    // Chrome ends recognition after a stretch of silence: restart until someone spoke or time is up.
    rec.onend = () => {
      if (done) return;
      if (finalText || interim || Date.now() - started >= maxMs) return finish();
      startRec();
    };
    rec.start();
  };
  const hard = setTimeout(finish, maxMs);
  startRec();
  return () => { clearTimeout(hard); clearTimeout(silence); done = true; try { rec.abort(); } catch { /* fine */ } };
}

/** Ask for the microphone once at the start, so nobody sees a permission prompt mid-story. */
export async function warmUpMicrophone(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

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
 * "start": someone's turn to speak, the microphone is open.
 * "done": everyone has answered.
 * "mishear": Gabriel's reception crackles.
 */
export function chime(kind: "start" | "done" | "mishear") {
  if (!ctx) return;
  if (kind === "mishear") return crackle();
  const notes = { start: [76, 83], done: [72, 76, 79, 84] }[kind];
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

/** Radio static for a mishear: short noise bursts through a band-pass. */
function crackle() {
  const c = ctx!;
  const len = Math.floor(c.sampleRate * 0.9);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.sin(i / 900) > 0.2 ? 1 : 0.15);
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1800;
  bp.Q.value = 0.8;
  const g = c.createGain();
  g.gain.setValueAtTime(0.18, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.9);
  src.connect(bp).connect(g).connect(master);
  src.start();
}
