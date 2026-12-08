import { rolesFor } from "../server/content/cast.ts";
import { Bots, type BotOptions } from "../server/engine/bots.ts";
import { Game } from "../server/engine/game.ts";
import { makeClock, seededRng } from "../server/engine/util.ts";
import { ITEMS_EACH } from "../server/story/items.ts";

export const NAMES = ["Anna", "Ben", "Clara", "David", "Eva", "Felix", "Greta"];

export interface SimOptions {
  players: number;
  seed: number;
  /** Fraction of real time; 0.0005 runs a 40-minute game in about a second. */
  scale?: number;
  bots?: Partial<BotOptions>;
}

/** Plays one complete game with bots only (different choices for every seed) and returns it. */
export async function simulate(o: SimOptions): Promise<Game> {
  const clock = makeClock(o.scale ?? 0.0005);
  let bots: Bots | undefined;
  const game = new Game({ clock, rng: seededRng(o.seed), onChange: () => bots?.react() });
  bots = new Bots(game, { rng: seededRng(o.seed * 13 + 5), autoSong: true, ...o.bots });
  const roles = rolesFor(o.players);
  for (let i = 0; i < o.players; i++) {
    const p = game.addPlayer(NAMES[i], { bot: true });
    game.setRole(p.id, roles[i].id);
  }
  game.startTraits();
  // Wait for the bots to pick their cards and pack.
  for (let i = 0; i < 4000 && !game.allReady(); i++) await clock.sleep(50);
  if (!game.allReady()) throw new Error("Bots did not pick cards and items");
  await game.run();
  return game;
}

/** The sim matrix: 10 games each with 2, 3 and 4 players, 2 each with 5 and 6, every seed different. */
export const FULL_MATRIX: [players: number, games: number][] = [[2, 10], [3, 10], [4, 10], [5, 2], [6, 2]];
/** What `bun test` plays: a sample of the matrix (STORY_FULL=1 plays all of it). */
export const LIGHT_MATRIX: [players: number, games: number][] = [[2, 2], [3, 2], [4, 2], [5, 1], [6, 1], [7, 1]];

export interface SimResult { players: number; seed: number; game: Game; problems: string[] }

/** Everything that must hold after a whole evening. */
export function check(g: Game, players: number): string[] {
  const out: string[] = [];
  if (g.phase !== "end" || g.current.kind !== "end") out.push(`did not end (${g.phase}, ${g.current.kind})`);
  out.push(...g.stats.errors);
  if (g.stats.path.at(-1) !== "end") out.push(`path ends at ${g.stats.path.at(-1)}`);
  if (g.players.length !== players) out.push(`${g.players.length} players`);
  for (const p of g.players) {
    if (!p.roleId || !p.traitId) out.push(`${p.name} without role or card`);
    if (p.packed.length !== ITEMS_EACH) out.push(`${p.name} packed ${p.packed.length}`);
    if (p.items.length > 3) out.push(`${p.name} carries ${p.items.length}`);
    if (!g.blessings[p.id]) out.push(`${p.name} has no blessing`);
  }
  // Everyone does something in every chapter.
  for (let ch = 1; ch <= 6; ch++) for (const p of g.players) if (!g.stats.actsByChapter[ch]?.has(p.id)) out.push(`${p.name} did nothing in chapter ${ch}`);
  // Nothing technical is read aloud.
  for (const s of g.stats.spoken) if (/\{|\}|undefined|null|NaN|\[object/.test(s.text)) out.push(`odd line: ${s.text}`);
  if ((g.keepsake?.story.length ?? 0) < 100) out.push("keepsake too short");
  // The keepsake tells something from every chapter.
  for (const c of g.chapters) if (!c.lines.length) out.push(`keepsake says nothing about ${c.title}`);
  const minutes = g.stats.estimatedMs / 60000;
  if (minutes < 18 || minutes > 55) out.push(`estimated ${Math.round(minutes)} minutes`);
  return out;
}

/** Plays the matrix; seeds differ per game, so the bots choose differently every time. */
export async function runMatrix(matrix: [number, number][], onGame?: (r: SimResult) => void): Promise<SimResult[]> {
  const out: SimResult[] = [];
  for (const [players, games] of matrix) {
    for (let i = 0; i < games; i++) {
      const seed = 1000 * players + 37 * i + 1;
      const game = await simulate({ players, seed });
      const r = { players, seed, game, problems: check(game, players) };
      out.push(r);
      onGame?.(r);
    }
  }
  return out;
}
