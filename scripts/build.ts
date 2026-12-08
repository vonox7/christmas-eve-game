// Builds the whole game into one file that runs without Bun or the source: server, TV and phone
// pages, the voices and the emoji pictures. Saved games and keepsake stories go next to it.
//   bun run build          for this computer
//   bun run build --all    for Mac (Apple chips), Windows and Linux
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
const NAME = "die-reise-nach-bethlehem";
const ALL = ["bun-darwin-arm64", "bun-windows-x64", "bun-linux-x64"];
const here = `bun-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
const targets = process.argv.includes("--all") ? ALL : [here];

rmSync(DIST, { recursive: true, force: true });

for (const target of targets) {
  const out = join("dist", target === here && targets.length === 1 ? NAME : `${NAME}-${target.replace("bun-", "")}`);
  const proc = Bun.spawnSync(["bun", "build", "--compile", `--target=${target}`,
    // The same game wherever it is started: no .env or bunfig.toml from that folder is read.
    "--no-compile-autoload-dotenv", "--no-compile-autoload-bunfig",
    // Embedded with their folder names: the binary finds voices/<file> and emoji/<file> (server/paths.ts).
    "--asset", "public/voices", "--asset", "public/emoji",
    "server/index.ts", "--outfile", out], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1);
}
console.log(`\nVoices built in: ${readdirSync(join(ROOT, "public", "voices")).filter((f) => f.endsWith(".webm")).length}. Binaries in dist/:`);
for (const f of readdirSync(DIST)) console.log(`  dist/${f}  ${(Bun.file(join(DIST, f)).size / 1e6).toFixed(0)} MB`);
