// Says how many story lines have a voice in public/voices/ and, with a GEMINI_API_KEY, checks the key
// with two tiny real requests (paid, two of the day's 100).
//   bun run check-keys
// Keys come from .env in the project folder (Bun loads it automatically) or the environment.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { likelyLines } from "../server/app.ts";
import { makeVoices, Voice } from "../server/voice.ts";

const shipped = new Voice();
if (shipped.engine === "off") {
  console.log("Voices are off (VOICE_ENGINE=off): the TV shows every line to read aloud.");
  process.exit(0);
}
const lines = likelyLines();
const have = lines.filter((l) => shipped.cached(l)).length;
console.log(`${have === lines.length ? "✓" : "•"} Voices: ${have} of ${lines.length} story lines are in public/voices/${have < lines.length ? "; the others are shown on the TV to read aloud" : ""}.`);

if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
  console.log("  No GEMINI_API_KEY: fine for playing. Only to make missing lines (paid), add it to .env and run bun run prerender.");
  process.exit(0);
}
if (!Bun.which("ffmpeg")) {
  console.log("✗ ffmpeg is missing: it saves Gemini's voices as Opus (on a Mac: brew install ffmpeg).");
  process.exit(1);
}
// Two real lines with the game's own voices (narrator and Gabriel), into a fresh folder so they
// really go to Gemini: if these work, all do.
const started = Date.now();
const r = await makeVoices([
  { text: "Josef seufzt und holt den Esel aus dem Stall. Es geht nach Bethlehem.", kind: "narrator" },
  { text: "Frohe Weihnachten! Hört man mich?", kind: "gabriel", who: "Gabriel", mood: "cheerful" },
], { dir: mkdtempSync(join(tmpdir(), "voice-check-")), concurrency: 1 });
if (r.made === 2) console.log(`✓ Gemini (${shipped.model}) works: 2 test lines in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
else console.log(`✗ Gemini failed${r.dayLimitUntil ? `: daily limit reached until ${r.dayLimitUntil}` : " (error above)"}. 429 "Free Tier": billing is not enabled for this key. 402 "credits are depleted": the prepaid balance is empty (top up in AI Studio, or check the key belongs to the billed project).`);
process.exit(r.made === 2 ? 0 : 1);
