// Full playthroughs, in-process, with bots and the offline narrator.
// Five seeds × every player count from 2 to 7. Finds stuck steps, missing turns and broken text.
import { describe, expect, test } from "bun:test";
import { STATION_IDS } from "../../server/content/scripts.ts";
import { hasPlaceholder } from "../../server/engine/template.ts";
import { simulate } from "../helpers.ts";

const SEEDS = [1, 2, 3, 4, 5];
const COUNTS = [2, 3, 4, 5, 6, 7];

describe("full game", () => {
  for (const players of COUNTS) {
    for (const seed of SEEDS) {
      test(`${players} players, seed ${seed}`, async () => {
        const g = await simulate({ players, seed });

        expect(g.phase).toBe("end");
        expect(g.current.kind).toBe("end");
        expect(g.stats.errors).toEqual([]);

        // Everyone takes part in every station.
        for (const id of STATION_IDS) {
          const acted = g.stats.actsByStation[id];
          expect(acted, `station ${id}`).toBeDefined();
          for (const p of g.players) expect(acted.has(p.id), `${p.name} acted in ${id}`).toBe(true);
        }

        // The running gag: one planned mishear in each of stations 1–5, none at the manger.
        // (A bot may answer exactly what offline mishearing cannot change, so allow at most one miss.)
        const gags = STATION_IDS.slice(0, 5).filter((id) => g.stats.mishearsByStation[id] === 1).length;
        expect(gags).toBeGreaterThanOrEqual(4);
        expect(g.stats.mishearsByStation.manger ?? 0).toBe(0);

        // Everyone speaks at least once (the manger wish), and turns are spread fairly.
        const spoken = g.players.map((p) => g.stats.speechesByPlayer[p.id] ?? 0);
        expect(Math.min(...spoken)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...spoken) - Math.min(...spoken)).toBeLessThanOrEqual(3);

        // Every player has a role, a personality, a packed item and a blessing.
        for (const p of g.players) {
          expect(p.roleId).toBeTruthy();
          expect(p.traitId).toBeTruthy();
          expect(p.item).toBeTruthy();
          expect(g.blessings[p.id]?.length).toBeGreaterThan(10);
        }
        expect(new Set(g.players.map((p) => p.traitId)).size).toBe(players);

        // Nothing technical is read aloud.
        for (const s of g.stats.spoken) {
          expect(hasPlaceholder(s.text), s.text).toBe(false);
          expect(s.text).not.toMatch(/undefined|null|NaN|\[object/);
        }
        expect(g.keepsake?.story.length).toBeGreaterThan(100);
      });
    }
  }
});

describe("evening length", () => {
  test("estimated duration fits the evening", async () => {
    const minutes: Record<number, number> = {};
    for (const players of COUNTS) {
      const g = await simulate({ players, seed: 11 });
      minutes[players] = g.stats.estimatedMs / 60000;
    }
    console.log("Estimated play time (minutes) by player count:", Object.fromEntries(Object.entries(minutes).map(([k, v]) => [k, Math.round(v)])));
    expect(minutes[4]).toBeGreaterThan(15);
    expect(minutes[4]).toBeLessThan(32);
    expect(minutes[2]).toBeGreaterThan(10);
    expect(minutes[7]).toBeLessThan(42);
  });
});
