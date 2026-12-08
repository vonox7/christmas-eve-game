// Makes the voices of every line the story can speak (all branches, both gender forms): the only
// place new voices are made. They go to public/voices/ (Opus, made with ffmpeg, kept in git); the game
// only plays what is there and shows a missing line to read aloud.
// Gemini makes about 100 lines a day (Tier 1), so this may take a few days: just run it again
// the next day, everything made so far stays.
//   bun run prerender
import { likelyLines } from "../server/app.ts";
import { makeVoices, Voice } from "../server/voice.ts";

if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
  console.log("Making voices needs GEMINI_API_KEY in .env (paid). Without it the game plays the lines in public/voices/.");
  process.exit(1);
}
if (!Bun.which("ffmpeg")) {
  console.log("Gemini's voices are saved as Opus, which needs ffmpeg (Mac: brew install ffmpeg).");
  process.exit(1);
}
const voice = new Voice();
const lines = likelyLines();
const missing = lines.filter((l) => !voice.cached(l));
const unique = new Set(missing.map((l) => voice.key(l))).size;
console.log(`Gemini (${voice.model}): ${lines.length} story lines, ${unique} to make.`);
if (!unique) process.exit(0);
// About 13 characters per second of speech; $0.00225 per 10 s of audio (2026 price).
const chars = missing.reduce((a, l) => a + l.text.length, 0);
console.log(`At most about $${((chars / 13 / 10) * 0.00225).toFixed(2)}. Gemini allows about 100 a day (Tier 1).`);

const started = Date.now();
let shown = started;
const r = await makeVoices(missing, {
  onLine: (p) => {
    if (Date.now() - shown < 10000) return;
    shown = Date.now();
    console.log(`  ${Math.round((Date.now() - started) / 1000)}s: ${p.made} made, ${p.left} to go${p.failed ? `, ${p.failed} failed` : ""}`);
  },
});
console.log(`Done after ${Math.round((Date.now() - started) / 1000)}s: ${r.made} made${r.failed ? `, ${r.failed} failed` : ""}.`);
if (r.dayLimitUntil) console.log(`Gemini's daily limit is reached (until ${r.dayLimitUntil}): ${r.left} lines still missing. Run it again then; nothing made so far is lost.`);
else if (r.left) console.log(`${r.left} lines still missing (errors above). Run it again.`);
else console.log("All story lines are ready. Commit the new files in public/voices/.");
process.exit(r.failed ? 1 : 0);
