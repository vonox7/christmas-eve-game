// Five complete games with the real Claude narrator and bot players, run in parallel.
// Writes a readable transcript per game to playthroughs/ and prints how long players would
// have waited for Gabriel. Game time runs faster than real time (SCALE, default 0.1), so
// background drafting gets proportionally less time than on Christmas Eve: waits shown
// here are an upper bound.
//   bun run durchspielen            5 games: 4, 4, 2, 7 and 3 players
//   SCALE=1 bun run durchspielen    real time (about 25 minutes)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { roleById, traitById } from "../server/content/cast.ts";
import { STATION_IDS } from "../server/content/scripts.ts";
import { hasPlaceholder } from "../server/engine/template.ts";
import { seededRng } from "../server/engine/util.ts";
import { ClaudeNarrator } from "../server/narrator/claude.ts";
import { simulate } from "../tests/helpers.ts";

const COUNTS = (process.env.SPIELER ?? "4,4,2,7,3").split(",").map(Number);
const SCALE = Number(process.env.SCALE ?? 0.1);
const OUT = join(import.meta.dir, "..", "playthroughs");
mkdirSync(OUT, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

const config = {
  players: [],
  memories: ["Der Weihnachtsbaum fiel einmal mitten in der Bescherung um.", "Opa backt jedes Jahr zu viele Plätzchen."],
  notes: "Eine Familie mit Großeltern um die 70. Alle mögen Tiere.",
};

console.log(`${COUNTS.length} games with Claude as narrator (time scale ${SCALE}) …`);
const results = await Promise.all(COUNTS.map(async (players, i) => {
  const seed = 100 + i;
  const narrator = new ClaudeNarrator({ rng: seededRng(seed * 7) });
  const started = Date.now();
  const game = await simulate({ players, seed, narrator, scale: SCALE, config, bots: { bibleRate: 0.05 } });
  const wall = (Date.now() - started) / 1000;
  const failed = narrator.calls.filter((c) => !c.ok);
  const problems = [
    ...game.stats.errors,
    ...game.stats.spoken.filter((s) => hasPlaceholder(s.text) || /undefined|null|NaN/.test(s.text)).map((s) => `Technical text: ${s.text}`),
    ...game.stats.spoken.filter((s) => /stille\s+nacht/i.test(s.text)).map((s) => `Banned carol: ${s.text}`),
    ...STATION_IDS.slice(0, 5).filter((id) => game.stats.mishearsByStation[id] !== 1).map((id) => `No mishear in ${id}`),
  ];
  const md = [
    `# Playthrough ${i + 1}: ${players} players`,
    "",
    `Total wait for Gabriel: ${(game.stats.narratorMs / 1000).toFixed(1)} s · estimated play time: ${Math.round(game.stats.estimatedMs / 60000)} min · run time: ${wall.toFixed(0)} s`,
    "",
    "## Cast",
    ...game.orderedPlayers().map((p) => `- ${p.name}: ${roleById(p.roleId)?.name}, ${traitById(p.traitId)?.name}, packs ${p.item}`),
    "",
    "## Claude calls",
    "| Kind | ms | ok |",
    "|---|---:|---|",
    ...narrator.calls.map((c) => `| ${c.kind} | ${c.ms} | ${c.ok ? "yes" : `no: ${c.error}`} |`),
    "",
    problems.length ? `## Problems\n${problems.map((p) => `- ${p}`).join("\n")}\n` : "## Problems\nNone.\n",
    "## What the TV read aloud",
    ...game.stats.spoken.map((s) => `**${s.who}:** ${s.text}\n`),
    "## Keepsake page",
    `### ${game.keepsake?.title}`,
    game.keepsake?.story ?? "",
  ].join("\n");
  writeFileSync(join(OUT, `${stamp}-run-${i + 1}.md`), md);
  const byKind: Record<string, number[]> = {};
  for (const c of narrator.calls.filter((c) => c.ok)) (byKind[c.kind.split(":")[0]] ??= []).push(c.ms);
  return { run: i + 1, players, waitS: game.stats.narratorMs / 1000, calls: narrator.calls.length, failed: failed.length, problems: problems.length, byKind };
}));

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
console.table(results.map((r) => ({
  Run: r.run, Players: r.players, "Wait (s)": r.waitS.toFixed(1), Calls: r.calls, Failed: r.failed, Problems: r.problems,
  "Reply median (ms)": median(r.byKind.speech ?? []), "Station median (ms)": median(r.byKind.station ?? []),
})));
console.log(`Transcripts: ${OUT}`);
