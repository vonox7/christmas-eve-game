import { roleById } from "../content/cast.ts";
import type { Player } from "./types.ts";
import { capitalize } from "./util.ts";

const ARTICLE: Record<string, string> = {
  mary: "", joseph: "", shepherd: "der", magus: "der", shepherdess: "die", wise_woman: "die", shepherd_boy: "der",
};

/** "Maria", "der Hirte", "die Sterndeuterin" … */
export function characterOf(p: Pick<Player, "roleId" | "name">): string {
  const role = roleById(p.roleId);
  if (!role) return p.name;
  const article = ARTICLE[role.id];
  return article ? `${article} ${role.name}` : role.name;
}

const DEFAULT_GROUP: Record<string, string> = { shepherd: "der Hirte", magus: "der Sterndeuter" };

/**
 * Resolve placeholders in a prepared text. Lower-case placeholder = as in mid-sentence,
 * capitalised = sentence start. Unknown placeholders lose their braces so nothing technical
 * is ever read aloud.
 */
export function render(text: string, players: Player[], extra: Record<string, string> = {}): string {
  const group = (g: string) => {
    const holder = players.find((p) => roleById(p.roleId)?.group === g);
    return holder ? characterOf(holder) : DEFAULT_GROUP[g] ?? g;
  };
  return text.replace(/\{([A-Za-zÄÖÜäöü_]+)\}/g, (_, key: string) => {
    const lower = key.toLowerCase();
    const cap = key[0] === key[0].toUpperCase();
    let v: string;
    if (lower in extra) v = extra[lower];
    else if (lower === "mary") v = "Maria";
    else if (lower === "joseph") v = "Josef";
    else if (lower === "shepherd" || lower === "magus") v = group(lower);
    else if (lower === "all") v = "ihr alle";
    else v = key;
    return cap ? capitalize(v) : v;
  });
}

/** True if a text still contains a placeholder (used by tests and as a guard for Claude output). */
export function hasPlaceholder(text: string): boolean {
  return /\{[A-Za-zÄÖÜäöü_]+\}/.test(text);
}
