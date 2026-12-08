// Start: bun run start   (practice with bots: bun run probe)
import { join } from "node:path";
import { createApp, lanAddress } from "./app.ts";

const env = process.env;
const app = createApp({
  port: Number(env.PORT ?? 3000),
  scale: env.FAST ? 0.15 : 1,
  bots: Number(env.BOTS ?? 0),
  fakeTv: !!env.FAKE_TV,
  dev: !!env.DEV,
  // Practice runs with bots do not overwrite the saved real game.
  stateDir: join(import.meta.dir, "..", env.BOTS ? "state/practice" : "state"),
});

const ip = lanAddress();
console.log(`
  ★ Die Reise nach Bethlehem
  TV (this laptop, Chrome):  http://localhost:${app.server.port}/tv
  Phones on the Wi-Fi:       http://${ip}:${app.server.port}
  Voice check:               http://localhost:${app.server.port}/voices
${env.BOTS ? `  Practice with ${env.BOTS} bots\n` : ""}`);
const v = app.voice;
const voiceNote = v.engine === "macos" ? ", made on the spot"
  : !v.canMake ? ""
  : `, kept in voices/${Bun.which("ffmpeg") ? "" : "; ffmpeg is missing, so no new ones can be saved (brew install ffmpeg)"}`;
console.log(v.enabled ? `  Voices: ${v.label}${voiceNote}\n` : `  Voices: ${v.engine === "off" ? "off" : v.engine === "gemini" ? "voices/ is empty and no GEMINI_API_KEY" : "no German macOS voice found"}: the TV asks to read the lines aloud. Run: bun run check-keys\n`);
