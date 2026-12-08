// Start: bun run start   (practice with bots: bun run probe)
import { join } from "node:path";
import { createApp } from "./app.ts";
import { HOME } from "./paths.ts";

const env = process.env;
const app = createApp({
  port: Number(env.PORT ?? 3000),
  scale: env.FAST ? 0.15 : 1,
  bots: Number(env.BOTS ?? 0),
  fakeTv: !!env.FAKE_TV,
  dev: !!env.DEV,
  // Practice runs with bots do not overwrite the saved real game.
  stateDir: join(HOME, env.BOTS ? "state/practice" : "state"),
});

const tv = `http://localhost:${app.server.port}/tv`;
console.log(`Die Reise nach Bethlehem: ${tv}${env.BOTS ? ` (practice, ${env.BOTS} bots)` : ""}`);
if (app.voice.canMake && !Bun.which("ffmpeg")) console.log("ffmpeg is missing: no new Gemini voices can be saved.");

/** Chrome on this computer, as a command that opens a URL; undefined if it is not found. */
function chrome(): string[] | undefined {
  if (process.platform === "darwin") return ["open", "-a", "Google Chrome"];
  if (process.platform === "win32") return ["cmd", "/c", "start", "", "chrome"];
  const bin = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find((b) => Bun.which(b));
  return bin ? [bin] : undefined;
}

// Opens the TV page in Chrome, unless a TV page is already there: after a restart, an open TV
// page reconnects by itself within half a second, and a second one would speak every line twice.
if (!env.FAKE_TV && !env.NO_BROWSER) {
  setTimeout(() => {
    if (app.tvCount() > 0) return;
    const cmd = chrome();
    const ok = cmd && Bun.spawnSync([...cmd, tv], { stdout: "ignore", stderr: "ignore" }).exitCode === 0;
    if (!ok) console.log(`Please open ${tv} in Chrome.`);
  }, 1000).unref();
}
