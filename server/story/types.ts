// The story as a graph: a fixed set of nodes, joined by edges, walked by the group's choices,
// the dice and the challenges. Nothing here is generated; every line is known in advance (so its
// voice can be prepared), and a test walks every possible path.
import type { Voice } from "../engine/types.ts";

export type ItemId =
  | "laterne" | "seil" | "decke" | "brot" | "wasser" | "honig" | "floete"
  | "feuerstein" | "salbe" | "stab" | "geld" | "wolle" | "kerze" | "datteln";

export type TraitId =
  | "joker" | "bible" | "grumbler" | "scaredy" | "foodie" | "dreamer" | "organizer"
  | "animal_lover" | "bargainer" | "sleepyhead" | "chatterbox" | "unlucky" | "stubborn";

export type RoleGroup = "mary" | "joseph" | "shepherd" | "magus";

export type Gender = "m" | "f";

/** A text that depends on the gender of the acting person's role ("der Hirte" / "die Hirtin"). */
export type Gendered = string | { m: string; f: string };

export interface Line {
  /** Who speaks: "Erzähler", "Gabriel" or a character ("Der Esel", "Wirtin Rahel" …). */
  who: string;
  voice: Voice;
  text: Gendered;
  mood?: string;
}

/** Conditions on the party, the acting person or the story so far. */
export type Cond =
  | { item: ItemId }
  | { trait: TraitId }
  | { group: RoleGroup }
  | { flag: string }
  | { players: number }
  | { actorItem: ItemId }
  | { actorTrait: TraitId }
  | { actorGroup: RoleGroup }
  | { not: Cond }
  | { any: Cond[] }
  | { all: Cond[] };

export type Effect =
  | { set: string }
  | { unset: string }
  /** Whoever carries this item uses it up (or gives it away). */
  | { lose: ItemId }
  /** Bad luck: the person carrying the most loses the last thing they packed. */
  | { loseOne: true }
  /** Someone finds or is given an item: the acting person, else whoever carries least (max 3). */
  | { gain: ItemId }
  /** A sentence for the keepsake story at the end. */
  | { log: Gendered };

/** What helps or hinders when someone tries something. */
export interface Help {
  /** Good side of these traits: two dice, the better one counts. */
  traits?: TraitId[];
  /** Bad side of these traits: two dice, the worse one counts. */
  hinder?: TraitId[];
  /** These roles get +1. */
  groups?: RoleGroup[];
  /** Using up one of these items makes it work for sure. */
  items?: ItemId[];
}

export interface Option {
  /** Shown on the phones (not read aloud). */
  label: Gendered;
  /** Shown in front of the label, e.g. "Sparfuchs" or "Seil": why this option is there. */
  tag?: string;
  if?: Cond;
  /** Read after the choice. */
  lines?: Line[];
  effects?: Effect[];
  next: string;
}

interface Base {
  id: string;
  /** Applied when the node is done (before the effects of the chosen branch). */
  effects?: Effect[];
}

export type StoryNode =
  | Base & { kind: "title"; chapter: number; title: string; subtitle: string; next: string }
  /** Gabriel introduces everyone with role and card. */
  | Base & { kind: "party"; next: string }
  | Base & { kind: "say"; lines: Line[]; next: string }
  /** The whole group decides. */
  | Base & { kind: "vote"; prompt: string; lines?: Line[]; options: Option[]; mark?: string }
  /**
   * Someone steps forward. With `group` and a player of that role, that player (no vote).
   * Otherwise the group picks a person: not the one from last time; with `fresh`, someone who
   * has not been picked yet in this chapter (if there is anyone left).
   */
  | Base & { kind: "spotlight"; prompt: string; group?: RoleGroup; fresh?: boolean; help?: Help; lines?: Line[]; next: string }
  /** The acting person tries something: one d6 (or two with advantage/disadvantage) against `need`. */
  | Base & { kind: "roll"; prompt: string; need: number; help: Help; lines?: Line[];
      /** Fixed dice instead of chance, one value per try (the practice round). */
      dice?: number[];
      success: string; fail: string; successLines?: Line[]; failLines?: Line[]; successEffects?: Effect[]; failEffects?: Effect[] }
  /** The acting person picks what to say; the character answers. */
  | Base & { kind: "dialogue"; prompt: string; character: string; lines?: Line[]; options: Option[] }
  /** A group challenge with up to three tries; after the third miss Gabriel helps (= fail branch). */
  | Base & { kind: "challenge"; challenge: ChallengeKey; success: string; fail: string; successEffects?: Effect[]; failEffects?: Effect[] }
  /** Decided by the story so far, nobody is asked. */
  | Base & { kind: "branch"; cases: { if: Cond; next: string }[]; else: string }
  | Base & { kind: "song"; song: "come_little_children" | "o_how_joyfully"; next: string }
  | Base & { kind: "verse"; verse: "annunciation" | "journey" | "inn" | "shepherds" | "star" | "manger" | "closing"; next: string }
  /** Everyone gives the child one of their things (or a song). */
  | Base & { kind: "gifts"; next: string }
  /** Gabriel blesses everyone. */
  | Base & { kind: "blessings"; next: string }
  | Base & { kind: "end" };

export type ChallengeKey = "candles" | "donkey" | "password" | "herding" | "sheepCount" | "choir" | "lantern" | "starPath";

/** One person in the story state. */
export interface Member {
  id: string;
  roleId: string;
  traitId: TraitId;
  items: ItemId[];
}

export interface StoryState {
  members: Member[];
  /** Story decisions that later chapters look at. */
  flags: string[];
  /** Who is acting now, and who acted the time before. */
  actor?: string;
  last?: string;
  /** Who has been picked (spotlight) in this chapter. */
  acted: string[];
  /** Sentences for the keepsake story. */
  log: string[];
  /** What everyone gave the child ("" = a song). */
  gifts: Record<string, ItemId | "">;
  /** Labels of the big decisions, per chapter (for the map on the TV). */
  marks: string[];
}

/** What happened at a node: the answer of the group, the dice, a challenge result. */
export type Outcome =
  | { kind: "next" }
  | { kind: "option"; index: number }
  | { kind: "actor"; id: string }
  /** actor: after a miss someone else may try again; then they are the acting person. */
  | { kind: "roll"; success: boolean; item?: { holder: string; item: ItemId }; actor?: string }
  | { kind: "challenge"; success: boolean }
  | { kind: "gifts"; gifts: Record<string, ItemId | ""> };
