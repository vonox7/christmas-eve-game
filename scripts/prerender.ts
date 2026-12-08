// Renders the voices of every line the story can speak (all branches, both gender forms) and
// waits until they are done. They stay in voices/ (Opus, made with ffmpeg, kept in git), so on the evening
// itself almost every line plays instantly and Gemini's limits are no problem.
// Gemini makes at most 100 lines a day (Tier 1), so this may take a few days: just run it again
// the next day, everything made so far stays. The server does the same in the background at every
// start, but keeps part of the day's allowance for the game.
//   bun run prerender
import { likelyLines } from "../server/app.ts";
import { Voice } from "../server/voice.ts";

const port = Number(process.env.PORT ?? 3000);
const serverUp = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(500) }).then(() => true, () => false);
if (serverUp) {
  console.log(`The game server is running (port ${port}) and already makes these voices in the background:\nits progress is in the tiny status line on the TV. Stop the server first to use the whole day's allowance here.`);
  process.exit(1);
}

const voice = new Voice({ warmReserve: 0 });
if (!voice.canMake) {
  console.log(voice.engine === "gemini" ? "Making voices needs GEMINI_API_KEY in .env (paid). Without it the game plays the lines in voices/." : "No voice engine available (run: bun run check-keys).");
  process.exit(1);
}
if (voice.engine === "gemini" && !Bun.which("ffmpeg")) {
  console.log("Gemini's voices are saved as Opus, which needs ffmpeg (Mac: brew install ffmpeg).");
  process.exit(1);
}
const lines = likelyLines();
voice.warm(lines);
const missing = voice.warmLeft;
const chars = lines.filter((l) => !voice.cached(l)).reduce((a, l) => a + l.text.length, 0);
console.log(`${voice.label}\n${lines.length} story lines, ${lines.length - missing} already made, ${missing} to go.`);
if (voice.engine === "gemini" && missing) {
  // About 13 characters per second of speech; $0.00225 per 10 s of audio (2026 price).
  console.log(`At most about $${((chars / 13 / 10) * 0.00225).toFixed(2)} for the missing ones; ${voice.status().perDay} lines a day at most.`);
}
const started = Date.now();
const timer = setInterval(() => {
  const s = voice.status();
  console.log(`  ${Math.round((Date.now() - started) / 1000)}s: ${s.rendered} made, ${s.warming} waiting, ${s.today}/${s.perDay} today${s.failed ? `, ${s.failed} failed` : ""}${s.waitingForLimit ? `, per-minute pause ${s.waitingForLimit}s` : ""}`);
}, 10000);
await voice.idle(true);
clearInterval(timer);
const s = voice.status();
const left = voice.warmLeft;
console.log(`Done after ${Math.round((Date.now() - started) / 1000)}s: ${s.rendered} made, ${s.failed} failed.`);
if (left) console.log(`Gemini's daily limit is reached (${s.dayLimitUntil ? `until ${s.dayLimitUntil}` : "until midnight Pacific time"}): ${left} lines still missing. Run it again then; nothing made so far is lost.`);
else console.log("All story lines are ready.");
process.exit(s.failed ? 1 : 0);
