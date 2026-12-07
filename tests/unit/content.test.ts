// House rules for the content: German, kind, and never "Stille Nacht".
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROLES, TRAITS } from "../../server/content/cast.ts";
import { SONGS, VERSES } from "../../server/content/bible.ts";
import { FALLBACK, LINES, STATION_IDS, TRAIT_LINES } from "../../server/content/scripts.ts";

const ROOT = join(import.meta.dir, "..", "..");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe("content", () => {
  test("no Stille Nacht anywhere in the game", () => {
    for (const f of [...files(join(ROOT, "server")), ...files(join(ROOT, "client"))]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/stille\s+nacht/i);
    }
    expect(Object.keys(SONGS).sort()).toEqual(["come_little_children", "o_how_joyfully"]);
  });
  test("13 personalities, each with a good and a weak side and colour lines", () => {
    expect(TRAITS).toHaveLength(13);
    for (const t of TRAITS) {
      expect(t.good.length).toBeGreaterThan(10);
      expect(t.bad.length).toBeGreaterThan(10);
      expect(TRAIT_LINES[t.id]?.length, t.id).toBeGreaterThanOrEqual(1);
    }
  });
  test("seven roles, the classic four first", () => {
    expect(ROLES.map((r) => r.id).slice(0, 4)).toEqual(["mary", "joseph", "shepherd", "magus"]);
    expect(ROLES).toHaveLength(7);
  });
  test("every station has at least two hand-written variants and a verse", () => {
    for (const id of STATION_IDS) expect(FALLBACK[id].length, id).toBeGreaterThanOrEqual(2);
    expect(Object.keys(VERSES).length).toBeGreaterThanOrEqual(7);
  });
  test("texts read aloud have no stage directions or emoji", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => { if (typeof v === "string") strings.push(v); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
    walk([FALLBACK, LINES, TRAIT_LINES, VERSES]);
    expect(strings.length).toBeGreaterThan(100);
    for (const s of strings) {
      expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(s).not.toMatch(/[\[\]()*]/);
    }
  });
});
