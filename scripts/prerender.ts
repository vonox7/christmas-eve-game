// Renders the voices of every line that is likely to come up on any evening (fixed texts and all
// prepared stations) and waits until they are done. They stay in cache/voices/, so on the evening
// itself almost every line plays instantly and Gemini's per-minute limit is no problem.
// The server does the same in the background at every start; this script just shows progress.
//   bun run prerender
import { join } from "node:path";
import { likelyLines } from "../server/app.ts";
import { History } from "../server/history.ts";
import { Voice } from "../server/voice.ts";

const voice = new Voice();
if (!voice.enabled) {
  console.log("No voice engine available (run: bun run check-keys).");
  process.exit(1);
}
const lines = likelyLines(new History(join(import.meta.dir, "..", "state", "history.json")));
const chars = lines.reduce((a, l) => a + l.text.length, 0);
console.log(`${voice.label}\n${lines.length} lines, ${chars} characters.`);
if (voice.engine === "gemini") {
  // About 13 characters per second of speech; $0.00225 per 10 s of audio (2026 price).
  console.log(`At most about $${((chars / 13 / 10) * 0.00225).toFixed(2)} if nothing is cached yet (cached lines cost nothing).`);
}
voice.warm(lines);
const started = Date.now();
const timer = setInterval(() => {
  const s = voice.status();
  console.log(`  ${Math.round((Date.now() - started) / 1000)}s: ${s.warming} waiting, ${s.running} rendering, ${s.rendered} made, ${s.failed} failed${s.waitingForLimit ? `, rate limit pause ${s.waitingForLimit}s` : ""}`);
}, 10000);
await voice.idle(true);
clearInterval(timer);
console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s: ${voice.stats.rendered} rendered, ${voice.stats.failed} failed, the rest was already cached.`);
process.exit(voice.stats.failed ? 1 : 0);
