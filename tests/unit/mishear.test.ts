import { describe, expect, test } from "bun:test";
import { offlineMishear } from "../../server/content/mishear.ts";
import { seededRng } from "../../server/engine/util.ts";

describe("offline mishear", () => {
  test("replaces a known word and keeps punctuation", () => {
    const r = offlineMishear("Habt ihr noch ein Zimmer?", seededRng(1));
    expect(r.heard).toBe("Habt ihr noch ein Zimmermann?");
    expect(r.from).toBe("Zimmer");
    expect(r.to).toBe("Zimmermann");
  });
  test("always changes the sentence", () => {
    const rng = seededRng(3);
    for (const s of ["Wir kommen in Frieden.", "Hallo zusammen", "Ich schenke dir Myrrhe!", "Okay."]) {
      expect(offlineMishear(s, rng).heard).not.toBe(s);
    }
  });
  test("unknown words get a funny tail before the final punctuation", () => {
    const r = offlineMishear("Okay.", () => 0);
    expect(r.heard).toBe("Okay mit Senf.");
  });
  test("silence becomes static", () => {
    expect(offlineMishear("  ", seededRng(1)).heard).toContain("Rauschen");
  });
  test("is deterministic for the same seed", () => {
    const s = "Der Stern über dem Stall leuchtet hell in der Nacht.";
    expect(offlineMishear(s, seededRng(9)).heard).toBe(offlineMishear(s, seededRng(9)).heard);
  });
  test("never produces unkind words", () => {
    const rough = /grippe|gicht|sau\b|dumm|krank|tod|blöd/i;
    const words = "zimmer stern esel krippe engel weg herberge schafe schaf gold myrrhe weihrauch licht kind platz bitte bett brot haus tür könig stall wirt geld bethlehem nacht himmel hirten hirte freude friede frieden danke heu decke laterne honig sohn nachricht reise wunder segen glück liebe mann frau baby wiege essen wasser schnell gerne ja nein gut warm kalt".split(" ");
    for (const w of words) expect(offlineMishear(w, () => 0).heard).not.toMatch(rough);
  });
});
