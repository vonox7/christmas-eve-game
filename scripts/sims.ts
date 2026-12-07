// The sim matrix: 10 bot games each with 2, 3 and 4 players and 2 each with 5 and 6, every one
// with a different seed (so different choices, people, dice and items). Free: no voices, no API.
// Prints each game's way through the chapters and fails if any game gets stuck.
//   bun run sims
import { NODES } from "../server/story/index.ts";
import { FULL_MATRIX, runMatrix } from "../tests/helpers.ts";

process.env.VOICE_ENGINE = "off";
const started = Date.now();
const results = await runMatrix(FULL_MATRIX, (r) => {
  const g = r.game;
  const marks = g.story.marks.map((m) => m.split(": ")[1]).join(" · ");
  console.log(`${r.problems.length ? "✗" : "✓"} ${r.players} players, seed ${String(r.seed).padEnd(5)} ${String(g.stats.path.length).padStart(3)} nodes, ${String(Math.round(g.stats.estimatedMs / 60000)).padStart(2)} min, ${g.stats.rolls} rolls, ${g.stats.itemsUsed} items used, flags: ${g.story.flags.join(" ")}`);
  console.log(`    ${marks}`);
  for (const p of r.problems) console.log(`    PROBLEM: ${p}`);
});
const visited = new Set(results.flatMap((r) => r.game.stats.path));
const paths = new Set(results.map((r) => r.game.stats.path.join(">")));
const bad = results.filter((r) => r.problems.length);
console.log(`\n${results.length} games in ${((Date.now() - started) / 1000).toFixed(1)} s: ${results.length - bad.length} reached the end cleanly, ${paths.size} different ways, ${visited.size} of ${NODES.length} nodes visited.`);
const never = NODES.map((n) => n.id).filter((id) => !visited.has(id));
if (never.length) console.log(`Not visited in these games (the exhaustive test covers them): ${never.join(", ")}`);
process.exit(bad.length ? 1 : 0);
