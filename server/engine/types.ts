import type { AnyScript, StationId, StationScript } from "../content/scripts.ts";

export interface Player {
  id: string;
  name: string;
  photo?: string;
  roleId?: string;
  traitId?: string;
  /** Personality cards dealt to this player (draw three, keep one). */
  hand?: string[];
  bot?: boolean;
  connected: boolean;
  /** How often this player has spoken; used to spread speaking turns fairly. */
  spoke: number;
  /** Item packed in station 2, comes back at the manger. */
  item?: string;
}

export type Control = "vote" | "pack" | "beat" | "pass" | "guess" | "tap" | "find";

export interface TaskSpec {
  control: Control;
  prompt: string;
  /** Player ids that must answer. */
  assignees: string[];
  options?: string[];
  /** Button text for tap/beat. */
  label?: string;
  /** Taps needed per player for beat. */
  taps?: number;
  min?: number;
  max?: number;
  start?: number;
  /** For pass: who holds the lantern first. */
  holder?: string;
  timeoutMs?: number;
  /** Correct answer, revealed on the TV when the task is over (guess, find). */
  answer?: number;
  /** For the sheep counting: how many sheep the TV draws. */
  sheep?: number;
}

export interface TaskView extends TaskSpec {
  kind: "task";
  id: string;
  /** Who has finished (value hidden for votes until done). */
  done: string[];
  /** Beat taps so far per player; pass chain so far. */
  progress: Record<string, number>;
  chain?: string[];
  /** Filled when the task is over, for the TV reveal. */
  result?: { winner?: string; counts?: number[]; answer?: number; values?: Record<string, number | string> };
}

export type Current =
  | { kind: "lobby" }
  | { kind: "traits" }
  | { kind: "title"; id: string; title: string; subtitle: string; chapter: number }
  | { kind: "say"; id: string; who: string; voice: Voice; text: string; speakerId?: string; mood?: string }
  | { kind: "verse"; id: string; ref: string; text: string }
  | TaskView
  | { kind: "listen"; id: string; speaker: string; prompt: string; suggestions: string[]; partial: string; character: string }
  | { kind: "thinking"; id: string; text: string }
  | { kind: "mishear"; id: string; speaker: string; said: string; heard: string }
  | { kind: "song"; id: string; songId: string; title: string; verses: string[][]; /** Verse shown now (0-based). */ verse: number }
  | { kind: "blessing"; id: string; playerId: string; text: string }
  | { kind: "end"; id: string; title: string };

export type Voice = "narrator" | "gabriel" | "character" | "player";

/** A line the TV will (probably) read aloud soon; used to render voices ahead of time. */
export interface SpokenLine {
  text: string;
  kind: Voice;
  who?: string;
  /** How this line is spoken (Stimmung), on top of the speaker's voice. */
  mood?: string;
}

/** Everything the narrator needs to know about the game so far. */
export interface StoryContext {
  players: { id: string; name: string; role: string; trait?: { name: string; good: string; bad: string }; item?: string }[];
  memories: string[];
  notes: string;
  /** Short German log lines of what happened. */
  log: string[];
  keptMishears: string[];
  steerBack: boolean;
}

export interface SpeechRequest {
  stationId: StationId;
  character: string;
  situation: string;
  speakerId: string;
  said: string;
  mishear: boolean;
}

export interface SpeechResult {
  /** Gabriel's misheard version (equals `said` when no mishear was planned). */
  heard: string;
  replyKept: string;
  replyRepaired: string;
  moodKept?: string;
  moodRepaired?: string;
}

export interface WishResult {
  reply: string;
  blessing: string;
  mood?: string;
}

export interface Keepsake {
  title: string;
  story: string;
}

/** Narrator: the creative part. Every method must resolve (implementations fall back on errors). */
export interface Narrator {
  readonly name: string;
  station<K extends StationId>(id: K, ctx: StoryContext): Promise<StationScript<K>>;
  /** Start drafting a station in the background (downtime thinking). Optional. */
  prefetch?(id: StationId, ctx: StoryContext): Promise<StationScript | null> | void;
  speech(req: SpeechRequest, ctx: StoryContext): Promise<SpeechResult>;
  wish(playerId: string, said: string, ctx: StoryContext): Promise<WishResult>;
  keepsake(ctx: StoryContext, blessings: Record<string, string>): Promise<Keepsake>;
}

export type { AnyScript, StationId };
