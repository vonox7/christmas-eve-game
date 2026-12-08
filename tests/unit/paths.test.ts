// Only emoji, music and the demo come from public/, by plain file name.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { COMPILED, publicFile } from "../../server/paths.ts";

test("public files by name, nothing else", () => {
  expect(COMPILED).toBe(false);
  expect(publicFile("/emoji/1f35e.png")).toBe(join(import.meta.dir, "..", "..", "public", "emoji", "1f35e.png"));
  expect(publicFile("/music/o_how_joyfully.mp3")).toEndWith(join("public", "music", "o_how_joyfully.mp3"));
  expect(publicFile("/demo.json")).toEndWith(join("public", "demo.json"));
  for (const bad of ["/emoji/../../package.json", "/emoji/a/b.png", "/package.json", "/emoji/", "/.env"]) expect(publicFile(bad)).toBeUndefined();
});
