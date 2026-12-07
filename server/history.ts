// Memory across evenings: which station variants, mishears, replies and jokes were already used,
// so a second round (or next Christmas) does not repeat them. Stored in state/history.json.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pick, type Rng } from "./engine/util.ts";

/** How many keys per category are remembered. */
const KEEP = 400;

export class History {
  private used: Record<string, string[]> = {};

  /** Without a file the history lives in memory only (tests, demo). */
  constructor(private file?: string) {
    if (file && existsSync(file)) {
      try { this.used = JSON.parse(readFileSync(file, "utf8")).used ?? {}; } catch { this.used = {}; }
    }
  }

  /** Keys of a category, oldest first. */
  list(category: string): string[] {
    return [...(this.used[category] ?? [])];
  }

  seen(category: string, key: string): boolean {
    return (this.used[category] ?? []).includes(key);
  }

  mark(category: string, key: string) {
    const list = (this.used[category] ?? []).filter((k) => k !== key);
    list.push(key);
    this.used[category] = list.slice(-KEEP);
    this.save();
  }

  /**
   * Picks an item nobody has heard yet; when all were used, the one used longest ago.
   * Marks the pick as used.
   */
  fresh<T>(category: string, items: readonly T[], rng: Rng, keyOf: (item: T) => string = (x) => String(x)): T {
    if (!items.length) throw new Error("fresh() needs at least one item");
    const used = this.used[category] ?? [];
    const unused = items.filter((x) => !used.includes(keyOf(x)));
    const choice = unused.length
      ? pick(rng, unused)
      : [...items].sort((a, b) => used.indexOf(keyOf(a)) - used.indexOf(keyOf(b)))[0];
    this.mark(category, keyOf(choice));
    return choice;
  }

  private save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ used: this.used }, null, 1));
    renameSync(tmp, this.file);
  }
}

/** Short stable key for a text (used to remember long lines). */
export function textKey(text: string): string {
  return String(Bun.hash(text.trim().toLowerCase()).toString(36));
}
