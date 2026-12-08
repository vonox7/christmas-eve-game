// The whole story: all chapters as one graph, plus the texts that depend on the party
// (introductions, gifts, blessings).
import { ourTrait, roleById, traitById } from "../content/cast.ts";
import { capitalize } from "../engine/util.ts";
import { practice } from "./chapters/0-probe.ts";
import { chapter1 } from "./chapters/1-verkuendigung.ts";
import { chapter2 } from "./chapters/2-reise.ts";
import { chapter3 } from "./chapters/3-herberge.ts";
import { chapter4 } from "./chapters/4-hirten.ts";
import { chapter5 } from "./chapters/5-stern.ts";
import { chapter6 } from "./chapters/6-krippe.ts";
import { itemById, SONG_GIFT } from "./items.ts";
import type { Graph } from "./rules.ts";
import type { ItemId, StoryNode, TraitId } from "./types.ts";

export const NODES: StoryNode[] = [...chapter1.slice(0, 2), ...practice, ...chapter1.slice(2), ...chapter2, ...chapter3, ...chapter4, ...chapter5, ...chapter6];
export const START = "start";

export const GRAPH: Graph = Object.fromEntries(NODES.map((n) => [n.id, n]));

/** Gabriel's blessing for each card: second person, so it fits every role. */
export const BLESSINGS: Record<TraitId, string> = {
  joker: "Behalte dein Lachen. Es macht jede Herberge ein bisserl größer.",
  bible: "Bewahre die alten Worte im Herzen. Sie tragen auch durch dunkle Nächte.",
  grumbler: "Brumm ruhig weiter. Wer so anpackt wie du, darf das.",
  scaredy: "Du hast dich heute oft gefürchtet und bist trotzdem mitgegangen. Das ist Mut.",
  foodie: "Möge dein Tisch immer voll sein, und immer ein Platz frei für einen Gast.",
  dreamer: "Träum weiter. Die schönsten Wege beginnen in einem Traum.",
  organizer: "Mögen deine Pläne aufgehen, und wenn nicht, die Überraschungen schöner sein.",
  animal_lover: "Die Tiere haben dich heute erkannt. Mögen auch die Menschen so gut zu dir sein.",
  bargainer: "Du hast heute gut gehandelt. Möge dir das Wichtigste immer geschenkt werden.",
  sleepyhead: "Schlaf gut, wenn alles vorbei ist. Du hast es dir verdient.",
  chatterbox: "Erzähl weiter. Gute Nachrichten brauchen Menschen wie dich.",
  unlucky: "Möge das Glück dich öfter finden. Ein gutes Herz hast du ja schon.",
  stubborn: "Bleib dran, an allem, was dir wichtig ist. Aufgeben ist nichts für dich.",
};

/** Introduction of a player's character: role and card, no names (so it can be voiced ahead). */
export function revealLine(roleId: string | undefined, traitId: string | undefined): string {
  const role = roleById(roleId);
  const t = traitById(traitId);
  if (!role || !t) return "";
  return `${capitalize(role.the)}, ${ourTrait(traitId, roleId)}. ${t.good} Aber: ${t.bad}`;
}

export function giftLine(item: ItemId | ""): string {
  return item ? itemById(item)?.gift ?? SONG_GIFT : SONG_GIFT;
}

/** The diorama scene of each chapter. */
export const SCENES: Record<number, string> = { 1: "nazareth", 2: "road", 3: "town", 4: "field", 5: "desert", 6: "stable" };

export const CHAPTERS = NODES.filter((n) => n.kind === "title").map((n) => (n as Extract<StoryNode, { kind: "title" }>));
