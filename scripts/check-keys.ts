// Says how many story lines have a voice in voices/ and, with a GEMINI_API_KEY, checks the key
// with two tiny real requests (paid, two of the day's 100).
//   bun run check-keys
// Keys come from .env in the project folder (Bun loads it automatically) or the environment.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { likelyLines } from "../server/app.ts";
import { Voice } from "../server/voice.ts";

let ok = true;

const shipped = new Voice({ apiKey: "" });
if (shipped.engine === "off") {
  console.log("Voices are off (VOICE_ENGINE=off): the TV shows every line to read aloud.");
  process.exit(0);
}
const lines = likelyLines();
const have = lines.filter((l) => shipped.cached(l)).length;
console.log(`${have === lines.length ? "✓" : "•"} Voices: ${have} of ${lines.length} story lines are in voices/${have < lines.length ? "; the others are shown on the TV to read aloud" : ""}.`);

// A fresh folder, so the two test lines really go to Gemini.
const voice = new Voice({ dir: mkdtempSync(join(tmpdir(), "voice-check-")) });
if (!voice.canMake) {
  console.log("  No GEMINI_API_KEY: fine for playing. Only to make missing lines (paid), add it to .env and run bun run prerender.");
} else {
  if (!Bun.which("ffmpeg")) { ok = false; console.log("✗ ffmpeg is missing: it saves Gemini's voices as Opus (on a Mac: brew install ffmpeg)."); }
  // Two real lines with the game's own voices (narrator and Gabriel): if these work, all do.
  for (const line of [
    { text: "Josef seufzt und holt den Esel aus dem Stall. Es geht nach Bethlehem.", kind: "narrator" as const },
    { text: "Frohe Weihnachten! Hört man mich?", kind: "gabriel" as const, who: "Gabriel", mood: "cheerful" },
  ]) {
    if (!ok) break;
    const started = Date.now();
    const file = await voice.get(line);
    if (file) console.log(`✓ Gemini (${voice.model}): ${line.kind} works (${((Date.now() - started) / 1000).toFixed(1)} s): ${file}`);
    else { ok = false; console.log(`✗ Gemini: ${line.kind} failed (error above). 429 "Free Tier": billing is not enabled for this key. 402 "credits are depleted": the prepaid balance is empty (top up in AI Studio, or check the key belongs to the billed project).`); }
  }
}

process.exit(ok ? 0 : 1);
