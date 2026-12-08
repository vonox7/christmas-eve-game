import type { ItemId } from "../story/types.ts";

export interface Player {
  id: string;
  name: string;
  roleId?: string;
  traitId?: string;
  /** Personality cards dealt to this player (draw three, keep one). */
  hand?: string[];
  /** The two things this player packed before the story (saved; the story starts from these). */
  packed: ItemId[];
  /** What this player carries right now (follows the story; not saved). */
  items: ItemId[];
  bot?: boolean;
  connected: boolean;
}

/** Mama and Papa get a plain phone: only their own decisions, no menu, no Weiter. */
export function isSimple(name: string): boolean {
  return /^(mama|papa)$/i.test(name.trim());
}

export type Control =
  | "vote" | "beat" | "pass" | "guess" | "tap" | "sync" | "secret" | "route"
  /** Everyone guards one side of the field and sends the dog when a sheep runs that way. */
  | "herd"
  /** The group picks a person (options are names, `people` their ids). */
  | "spotlight"
  /** The acting person taps "Würfeln". */
  | "roll"
  /** Use an item for a sure success, or roll the dice. */
  | "item"
  /** The acting person picks what to say. */
  | "dialogue"
  /** Everyone picks a gift from their own bag (`own`). */
  | "gift";

export interface TaskSpec {
  control: Control;
  prompt: string;
  /** Player ids that must answer. */
  assignees: string[];
  options?: string[];
  /** Small label in front of an option: why it is there ("Seil", "Sparfuchs"). */
  tags?: (string | undefined)[];
  /** Button text for tap/beat/roll. */
  label?: string;
  /** Taps needed per player for beat. */
  taps?: number;
  min?: number;
  max?: number;
  start?: number;
  /** For pass: who holds the lantern first. */
  holder?: string;
  timeoutMs?: number;
  /** Correct answer, revealed on the TV when the task is over (guess, secret). */
  answer?: number;
  /** For the sheep counting: how many sheep the TV draws, and how far off a guess may be. */
  sheep?: number;
  range?: number;
  /** For beat: the whole group shares one goal and has this long (game ms); the TV counts down. */
  limitMs?: number;
  /** For herd: the field, who guards which side, and the sheep. */
  herd?: Herd;
  /** For secret: who knows the secret word (not an assignee) and the word itself. */
  secret?: { holder: string; word: string };
  /** For route: the correct sequence (indices into options) and the turn order. */
  route?: number[];
  turns?: string[];
  /** For sync: taps count as together when they lie within this window (game ms). */
  windowMs?: number;
  /** Attempt number of a challenge (1-based) and its maximum, for the screens. */
  attempt?: number;
  attempts?: number;
  /** For spotlight: the person behind each option, and whether their card, role or bag helps. */
  people?: string[];
  marks?: ("up" | "down" | "")[];
  /** For spotlight: why each person gets ▲ or ▼ ("▲ Tierfreundin"), "" when nothing applies. */
  why?: string[];
  /** Who acts (roll, item, dialogue): shown on the TV. */
  actor?: string;
  /** For dialogue: who is spoken to. */
  character?: string;
  /** For roll and item: what is needed and what helps. */
  roll?: RollInfo;
  /** For gift: each player's own choices (the last one is always "a song"). */
  own?: Record<string, string[]>;
}

export interface RollInfo {
  need: number;
  /** adv: two dice, the better counts; dis: two dice, the worse counts. */
  mode: "adv" | "dis" | "normal";
  bonus: number;
  /** Why: "Träumerin", "Hirte +1" … */
  reasons: string[];
}

export interface HerdSheep {
  side: number;
  /** wait: in the pen · run: running to its side · back: the dog brought it back · gone: got away. */
  state: "wait" | "run" | "back" | "gone";
  /** Whose dog brought it back. */
  by?: string;
}

export interface Herd {
  /** Side names in order: Links, Rechts, Hinten, Vorne (as many as there are players, 2 to 4). */
  sides: string[];
  /** Which side each player guards (with more than four players, sides are shared). */
  guard: Record<string, number>;
  sheep: HerdSheep[];
  /** When each sheep starts to run, in game ms after the start. */
  at: number[];
  /** How long a running sheep needs to the edge of the field (game ms; real ms for the TV). */
  runMs: number;
  runRealMs: number;
  /** Per sheep: how long it runs compared to runMs (later sheep are quicker, 0.5 = twice as fast). */
  pace?: number[];
  /** After a tap the dog needs this long before it can run again (game ms; real ms for phones). */
  restMs: number;
  restRealMs: number;
  /** How many sheep may get away. */
  allowed: number;
}

export interface TaskView extends TaskSpec {
  kind: "task";
  id: string;
  /** Who has finished (value hidden for votes until done). */
  done: string[];
  /** Beat taps so far per player; pass chain so far. */
  progress: Record<string, number>;
  chain?: string[];
  /** For route: directions entered so far. */
  entries?: number[];
  /** For beat with a limit: when time runs out (epoch ms; moves on while paused). */
  endsAt?: number;
  /** Filled when the task is over, for the TV reveal. success is set for challenges. */
  result?: {
    winner?: string; counts?: number[]; answer?: number; values?: Record<string, number | string>;
    success?: boolean; rescued?: boolean;
    /** For roll: the dice and the value that counts. */
    dice?: number[]; value?: number;
  };
}

export type Current =
  | { kind: "lobby" }
  | { kind: "traits" }
  | { kind: "title"; id: string; title: string; subtitle: string; chapter: number; scene: string; marks: string[] }
  | { kind: "say"; id: string; who: string; voice: Voice; text: string; speakerId?: string; mood?: string;
      /** Nobody's voice reads this line: someone reads it aloud and a helper taps Weiter. */
      readAloud?: boolean }
  | { kind: "verse"; id: string; ref: string; text: string; readAloud?: boolean }
  | TaskView
  | { kind: "dice"; id: string; actor: string; dice: number[]; roll: RollInfo; value: number; success: boolean; prompt: string;
      /** An item was used instead of the dice. */
      item?: { holder: string; name: string; icon: string } }
  /** Someone steps forward (chosen by the group, or by their role). */
  /** Someone steps forward; with item, the group chose what their item can do. */
  | { kind: "turn"; id: string; actor: string; prompt: string; item?: { icon: string; name: string } }
  | { kind: "memo"; id: string; prompt: string; items: string[] }
  | { kind: "song"; id: string; songId: string; title: string; verses: string[][]; /** Verse shown now (0-based). */ verse: number }
  | { kind: "blessing"; id: string; playerId: string; text: string; readAloud?: boolean }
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

export interface Keepsake {
  title: string;
  story: string;
}
