import { rolesFor } from "../server/content/cast.ts";
import { Bots, type BotOptions } from "../server/engine/bots.ts";
import { Game, type FamilyConfig } from "../server/engine/game.ts";
import type { Narrator } from "../server/engine/types.ts";
import { makeClock, seededRng } from "../server/engine/util.ts";
import { OfflineNarrator } from "../server/narrator/offline.ts";

export const NAMES = ["Anna", "Ben", "Clara", "David", "Eva", "Felix", "Greta"];

export interface SimOptions {
  players: number;
  seed: number;
  narrator?: Narrator;
  /** Fraction of real time; 0.0005 runs a 25-minute game in under a second plus narrator time. */
  scale?: number;
  bots?: Partial<BotOptions>;
  config?: FamilyConfig;
}

/** Plays one complete game with bots only and returns the finished game. */
export async function simulate(o: SimOptions): Promise<Game> {
  const rng = seededRng(o.seed);
  const clock = makeClock(o.scale ?? 0.0005);
  let bots: Bots | undefined;
  const game = new Game({
    narrator: o.narrator ?? new OfflineNarrator(seededRng(o.seed * 7 + 1)),
    clock,
    rng,
    config: o.config,
    onChange: () => bots?.react(),
  });
  bots = new Bots(game, { rng: seededRng(o.seed * 13 + 5), speakForEveryone: true, autoSong: true, bibleRate: 0.08, ...o.bots });
  const roles = rolesFor(o.players);
  for (let i = 0; i < o.players; i++) {
    const p = game.addPlayer(NAMES[i], { bot: true });
    game.setRole(p.id, roles[i].id);
  }
  game.startTraits();
  // Wait for bots to pick their cards.
  for (let i = 0; i < 2000 && !game.allTraitsPicked(); i++) await clock.sleep(50);
  if (!game.allTraitsPicked()) throw new Error("Bots haben keine Karten gewählt");
  await game.run();
  return game;
}
