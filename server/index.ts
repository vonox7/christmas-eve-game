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

const tv = `http://localhost:${app.server.port}/tv`;
console.log(`
  ★ Die Reise nach Bethlehem
  TV (this computer, Chrome): ${tv}
  Phones on the Wi-Fi:        http://${lanAddress()}:${app.server.port}
${env.BOTS ? `  Practice with ${env.BOTS} bots\n` : ""}`);
if (app.voice.canMake && app.voice.engine === "gemini" && !Bun.which("ffmpeg")) {
  console.log("  ffmpeg is missing, so no new Gemini voices can be saved (install ffmpeg).\n");
}

/** Chrome on this computer, as a command that opens a URL; undefined if it is not found. */
function chrome(): string[] | undefined {
  if (process.platform === "darwin") return ["open", "-a", "Google Chrome"];
  if (process.platform === "win32") return ["cmd", "/c", "start", "", "chrome"];
  const bin = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find((b) => Bun.which(b));
  return bin ? [bin] : undefined;
}

// Opens the TV page in Chrome, unless a TV page is already there: after a restart, an open TV
// page reconnects by itself within a few seconds, and a second one would speak every line twice.
if (!env.FAKE_TV && !env.NO_BROWSER) {
  setTimeout(() => {
    if (app.tvCount() > 0) return;
    const cmd = chrome();
    const ok = cmd && Bun.spawnSync([...cmd, tv], { stdout: "ignore", stderr: "ignore" }).exitCode === 0;
    if (!ok) console.log(`  Please open ${tv} in Chrome.\n`);
  }, 5000).unref();
}
