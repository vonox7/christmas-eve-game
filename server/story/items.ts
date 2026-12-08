// The things a party can carry. Everyone packs one before the story; each exists only once,
// and each is needed in at least three scenes that every game passes through.
import type { ItemId } from "./types.ts";

export interface Item {
  id: ItemId;
  /** "Seil" */
  name: string;
  /** "das Seil" */
  the: string;
  /** "dein Seil" */
  your: string;
  icon: string;
  /** Shown when packing. */
  info: string;
  /** Read at the manger when someone gives it to the child. */
  gift: string;
}

export const ITEMS: Item[] = [
  { id: "laterne", name: "Laterne", the: "die Laterne", your: "deine Laterne", icon: "🏮", info: "Leuchtet in dunklen Gassen.", gift: "Eine Laterne für das Kind. Damit es nie im Dunkeln sein muss." },
  { id: "seil", name: "Seil", the: "das Seil", your: "dein Seil", icon: "🪢", info: "Hält, was man festbindet.", gift: "Ein Seil. Das Kind greift danach und lässt nicht mehr los." },
  { id: "decke", name: "Decke", the: "die Decke", your: "deine Decke", icon: "🧣", info: "Warm in kalten Nächten.", gift: "Eine warme Decke. Maria legt sie gleich über die Krippe." },
  { id: "brot", name: "Brot", the: "das Brot", your: "dein Brot", icon: "🍞", info: "Ein ganzer Laib, frisch.", gift: "Ein Laib Brot, für die müden Eltern. Josef bedankt sich mit vollem Mund." },
  { id: "wasser", name: "Wasserschlauch", the: "den Wasserschlauch", your: "deinen Wasserschlauch", icon: "💧", info: "Frisches Wasser für unterwegs.", gift: "Frisches Wasser, damit Maria nach der langen Reise trinken kann." },
  { id: "honig", name: "Honigtopf", the: "den Honigtopf", your: "deinen Honigtopf", icon: "🍯", info: "Süß. Nicht nur Bären mögen das.", gift: "Ein Topf Honig. Der Ochs schnuppert neugierig daran." },
  { id: "floete", name: "Flöte", the: "die Flöte", your: "deine Flöte", icon: "🎶", info: "Für ein Lied am Feuer.", gift: "Eine Flöte. Ein leises Lied, und das Kind schläft ein." },
  { id: "feuerstein", name: "Feuerstein", the: "den Feuerstein", your: "deinen Feuerstein", icon: "🔥", info: "Macht Funken für ein Feuer.", gift: "Ein Feuerstein. Bald brennt ein kleines Feuer im Stall." },
  { id: "salbe", name: "Salbe", the: "die Salbe", your: "deine Salbe", icon: "🌿", info: "Hilft bei Kratzern und wunden Füßen.", gift: "Eine duftende Salbe, fast so kostbar wie Myrrhe." },
  { id: "stab", name: "Hirtenstab", the: "den Hirtenstab", your: "deinen Hirtenstab", icon: "🦯", info: "Zum Stützen und zum Schafe-Zusammenhalten.", gift: "Ein Hirtenstab. Für später, wenn das Kind selbst einmal Hirte ist." },
  { id: "geld", name: "Geldbeutel", the: "den Geldbeutel", your: "deinen Geldbeutel", icon: "👛", info: "Ein paar Silberlinge.", gift: "Ein Beutel Silberlinge, für die Reise, die der Familie noch bevorsteht." },
  { id: "wolle", name: "Wollknäuel", the: "das Wollknäuel", your: "dein Wollknäuel", icon: "🧶", info: "Weich. Daraus wird einmal etwas.", gift: "Ein Knäuel Wolle. Maria strickt dem Kind daraus ein Hauberl." },
  { id: "kerze", name: "Kerze", the: "die Kerze", your: "deine Kerze", icon: "🕯️", info: "Ein kleines Licht.", gift: "Eine Kerze. Ihr Licht macht den Stall ganz warm." },
  { id: "datteln", name: "Datteln", the: "die Datteln", your: "deine Datteln", icon: "🌴", info: "Süß und sättigend.", gift: "Ein Sackerl Datteln. Der Esel schaut sehnsüchtig herüber." },
];

/** Line for someone who has nothing left to give. */
export const SONG_GIFT = "Kein Ding mehr in der Tasche, aber ein Lied. Ganz leise, nur für das Kind.";

export const ITEMS_EACH = 1;
export const MAX_ITEMS = 3;

export function itemById(id: string | undefined): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

export function itemName(id: string): string {
  return itemById(id)?.name ?? id;
}
