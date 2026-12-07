import { describe, expect, test } from "bun:test";
import { characterOf, hasPlaceholder, render } from "../../server/engine/template.ts";
import type { Player } from "../../server/engine/types.ts";

const P = (id: string, name: string, roleId?: string): Player => ({ id, name, roleId, connected: true, spoke: 0 });

describe("characterOf", () => {
  test("names figures with article where German needs one", () => {
    expect(characterOf(P("1", "Anna", "mary"))).toBe("Maria");
    expect(characterOf(P("1", "Ben", "shepherd"))).toBe("der Hirte");
    expect(characterOf(P("1", "Eva", "wise_woman"))).toBe("die Sterndeuterin");
    expect(characterOf(P("1", "Felix"))).toBe("Felix");
  });
});

describe("render", () => {
  const players = [P("1", "Anna", "mary"), P("2", "Ben", "joseph"), P("3", "Clara", "shepherdess")];
  test("fills role placeholders, capitalised at sentence start", () => {
    expect(render("{Mary} und {Joseph} gehen los.", players)).toBe("Maria und Josef gehen los.");
    // The shepherd group is played by the Hirtin here.
    expect(render("{Shepherd} schläft, sagt {shepherd}.", players)).toBe("Die Hirtin schläft, sagt die Hirtin.");
  });
  test("falls back to the classic figure when nobody plays the group", () => {
    expect(render("{magus} kommt.", players)).toBe("der Sterndeuter kommt.");
  });
  test("extra values and unknown placeholders", () => {
    expect(render("Danke, {name}!", players, { name: "Oma" })).toBe("Danke, Oma!");
    const out = render("Hallo {unknown}", players);
    expect(out).toBe("Hallo unknown");
    expect(hasPlaceholder(out)).toBe(false);
  });
  test("hasPlaceholder", () => {
    expect(hasPlaceholder("Hallo {name}")).toBe(true);
    expect(hasPlaceholder("Hallo {}")).toBe(false);
    expect(hasPlaceholder("Hallo Welt")).toBe(false);
  });
});
