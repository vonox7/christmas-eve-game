// Start: bun run start   (practice with bots: bun run probe)
import { join } from "node:path";
import { createApp, lanAddress } from "./app.ts";

const env = process.env;
// Free by default: the prepared texts. NARRATOR=claude in .env turns on the live (paid) Claude narrator.
const narrator = env.NARRATOR === "claude" ? "claude" : "offline";
const app = createApp({
  port: Number(env.PORT ?? 3000),
  narrator,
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
  Narrator: ${narrator === "claude" ? "Claude (live, prepared drafts as a safety net)" : "prepared texts (free, offline; NARRATOR=claude for the live Claude narrator)"}${env.BOTS ? ` · ${env.BOTS} bots` : ""}
`);
console.log(app.voice.enabled ? `  Voices: ${app.voice.label}, cached in cache/voices/\n` : `  Voices: ${app.voice.engine === "gemini" ? "GEMINI_API_KEY missing" : "no German macOS voice found"}, the TV falls back to Chrome's voice. Run: bun run check-keys\n`);
