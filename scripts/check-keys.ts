// Checks the voices with tiny real requests and says what works.
//   bun run check-keys
// Keys come from .env in the project folder (Bun loads it automatically) or the environment.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAC_PREFS, type MacRole, Voice } from "../server/voice.ts";

let ok = true;

// Voices
const voice = new Voice({ dir: mkdtempSync(join(tmpdir(), "voice-check-")) });
console.log(`Voices: ${voice.label}${voice.engine === "macos" ? " (set VOICE_ENGINE=gemini in .env for Gemini)" : ""}`);
if (voice.engine === "macos") {
  console.log(`  German voices on this Mac: ${voice.installed.join(", ") || "none"}`);
  for (const role of Object.keys(MAC_PREFS) as MacRole[]) {
    const kind = role === "narrator" || role === "gabriel" || role === "player" ? role : "character";
    const who = { herod: "König Herodes", donkey: "Esel", woman: "Wirtin", innkeeper: "Wirt", joseph: "Josef", other: "" }[role as string] ?? "";
    console.log(`  ${role.padEnd(10)} → ${voice.macCast({ text: "", kind, who }).voice}`);
  }
  if (!voice.installed.some((n) => /Premium|Enhanced/.test(n))) {
    console.log("  Tip: the free Premium/Enhanced voices sound much better. Download them once (free, from Apple):");
    console.log("  System Settings > Accessibility > Read & Speak > System voice > Manage Voices… > German:");
    console.log("  Anna, Petra, Helena, Yannick, Markus, Viktor, Martin (Premium or Enhanced). Then run this again.");
  }
}
if (!voice.enabled) {
  ok = false;
  console.log(voice.engine === "gemini" ? "✗ Voices: no GEMINI_API_KEY found. Add it to .env: GEMINI_API_KEY=..." : "✗ Voices: no German voice found on this Mac.");
} else {
  // Two real lines with the game's own voices (narrator and Gabriel): if these work, all do.
  for (const line of [
    { text: "Josef seufzt und holt den Esel aus dem Stall. Es geht nach Bethlehem.", kind: "narrator" as const },
    { text: "Frohe Weihnachten! Hört man mich?", kind: "gabriel" as const, who: "Gabriel", mood: "cheerful" },
  ]) {
    const started = Date.now();
    const file = await voice.get(line);
    if (file) console.log(`✓ Voices: ${line.kind} works (${((Date.now() - started) / 1000).toFixed(1)} s). Listen: afplay ${file}`);
    else { ok = false; console.log(`✗ Voices: ${line.kind} failed (error above).${voice.engine === "gemini" ? ' 429 "Free Tier": billing is not enabled for this key. 402 "credits are depleted": the prepaid balance is empty (top up in AI Studio, or check the key belongs to the billed project).' : ""}`); break; }
  }
}

process.exit(ok ? 0 : 1);
