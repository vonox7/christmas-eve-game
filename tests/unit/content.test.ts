// House rules for the content: German, kind, and never "Stille Nacht".
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROLES, TRAITS } from "../../server/content/cast.ts";
import { SONGS, VERSES } from "../../server/content/bible.ts";
import { CHALLENGES, HIDING_PLACES, PASSWORDS } from "../../server/content/challenges.ts";
import { BLESSINGS, NODES } from "../../server/story/index.ts";
import { ITEMS, SONG_GIFT } from "../../server/story/items.ts";

const ROOT = join(import.meta.dir, "..", "..");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

/** Server files, without the graph checker (it names the forbidden words to reject them). */
const gameFiles = () => files(join(ROOT, "server")).filter((f) => !f.endsWith("story/check.ts"));

/** Every spoken line ({who, voice, text}) somewhere in a value, deep. */
function lines(v: unknown, out: unknown[] = []): unknown[] {
  if (Array.isArray(v)) v.forEach((x) => lines(x, out));
  else if (v && typeof v === "object") {
    if ("voice" in v && "text" in v) out.push((v as { text: unknown }).text);
    else Object.values(v).forEach((x) => lines(x, out));
  }
  return out;
}

/** Every string in a value, deep. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

describe("content", () => {
  test("no Stille Nacht anywhere in the game", () => {
    for (const f of [...gameFiles(), ...files(join(ROOT, "client"))]) {
      expect(/stille\s+nacht/i.test(readFileSync(f, "utf8")), f).toBe(false);
    }
    expect(Object.keys(SONGS).sort()).toEqual(["come_little_children", "o_how_joyfully"]);
  });
  test("no Schlagobers jokes and no mishears any more", () => {
    for (const f of gameFiles()) {
      expect(/schlagobers|sahne|verhört/i.test(readFileSync(f, "utf8")), f).toBe(false);
    }
  });
  test("13 personalities, each with a good and a weak side and a blessing", () => {
    expect(TRAITS).toHaveLength(13);
    for (const t of TRAITS) {
      expect(t.good.length).toBeGreaterThan(10);
      expect(t.bad.length).toBeGreaterThan(10);
      expect(BLESSINGS[t.id as keyof typeof BLESSINGS]?.length, t.id).toBeGreaterThan(20);
    }
  });
  test("seven roles, the classic four first, each a man or a woman", () => {
    expect(ROLES.map((r) => r.id).slice(0, 4)).toEqual(["mary", "joseph", "shepherd", "magus"]);
    expect(ROLES).toHaveLength(7);
    for (const r of ROLES) expect(["m", "f"]).toContain(r.gender);
  });
  test("enough things to pack for seven, each with an icon and a short info", () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(14);
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    for (const i of ITEMS) {
      expect(i.icon).toMatch(/\p{Extended_Pictographic}/u);
      expect(i.info.length, i.id).toBeGreaterThan(10);
    }
  });
  test("texts read aloud have no stage directions or emoji", () => {
    const spoken = strings([
      lines(NODES),
      CHALLENGES, BLESSINGS, VERSES, SONG_GIFT, HIDING_PLACES, PASSWORDS,
    ]);
    expect(spoken.length).toBeGreaterThan(200);
    for (const s of spoken) {
      expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(s, s).not.toMatch(/[\[\]()*]/);
    }
    expect(Object.keys(VERSES).length).toBeGreaterThanOrEqual(6);
  });
});
