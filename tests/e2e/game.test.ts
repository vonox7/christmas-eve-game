// Whole evenings, in-process, with bots that choose differently for every seed.
// `bun test` plays a sample of the sim matrix; STORY_FULL=1 (`bun run test:full`) plays all of it:
// 10 games each with 2, 3 and 4 players, 2 each with 5 and 6. `bun run sims` prints the details.
import { describe, expect, test } from "bun:test";
import { NODES } from "../../server/story/index.ts";
import { FULL_MATRIX, LIGHT_MATRIX, runMatrix, type SimResult } from "../helpers.ts";

const FULL = !!process.env.STORY_FULL;

describe("sim matrix", () => {
  let results: SimResult[] = [];
  test(`${FULL ? "full" : "light"} matrix: every game reaches the end, nobody gets stuck`, async () => {
    results = await runMatrix(FULL ? FULL_MATRIX : LIGHT_MATRIX);
    for (const r of results) expect(r.problems, `${r.players} players, seed ${r.seed}`).toEqual([]);
  }, 180000);
  test("different seeds take different ways", () => {
    const paths = new Set(results.map((r) => r.game.stats.path.join(">")));
    expect(paths.size).toBe(results.length);
    const visited = new Set(results.flatMap((r) => r.game.stats.path));
    console.log(`  ${results.length} games, ${visited.size} of ${NODES.length} nodes visited, ${results.reduce((a, r) => a + r.game.stats.rolls, 0)} rolls, ${results.reduce((a, r) => a + r.game.stats.itemsUsed, 0)} items used`);
    expect(visited.size).toBeGreaterThan(FULL ? 100 : 80);
  });
  test("an evening takes about half an hour", () => {
    for (const r of results) {
      const minutes = r.game.stats.estimatedMs / 60000;
      expect(minutes).toBeGreaterThan(18);
      expect(minutes).toBeLessThan(55);
    }
  });
});
