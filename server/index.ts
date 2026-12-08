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
console.log(app.voice.enabled ? `  Voices: ${app.voice.label}${app.voice.engine === "gemini" ? `, kept in cache/voices/${Bun.which("ffmpeg") ? "" : "; ffmpeg is missing, so no new ones can be saved (brew install ffmpeg)"}` : ", made on the spot"}\n` : `  Voices: ${app.voice.engine === "off" ? "off" : app.voice.engine === "gemini" ? "GEMINI_API_KEY missing" : "no German macOS voice found"}: the TV asks to read the lines aloud. Run: bun run check-keys\n`);
