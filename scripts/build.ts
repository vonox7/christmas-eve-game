// Builds the whole game into one file that runs without Bun or the source: server, TV and phone
// pages, the voices and the emoji pictures. Saved games and keepsake stories go next to it.
//   bun run build          for this computer
//   bun run build --all    for Mac (Apple chips), Windows and Linux
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const NAME = "die-reise-nach-bethlehem";
const ALL = ["bun-darwin-arm64", "bun-windows-x64", "bun-linux-x64"];
const here = `bun-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
const targets = process.argv.includes("--all") ? ALL : [here];

const files = (dir: string, ext: string) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => join(dir, f));
const assets = [...files("voices", ".webm"), ...files("public/emoji", ".png")];

rmSync(join(ROOT, "dist"), { recursive: true, force: true });
for (const target of targets) {
  const out = join("dist", target === here && targets.length === 1 ? NAME : `${NAME}-${target.replace("bun-", "")}`);
  const proc = Bun.spawnSync(["bun", "build", "--compile", "--minify", `--target=${target}`, "--asset-naming=[name].[ext]",
    "server/index.ts", ...assets, "--outfile", out], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1);
}
console.log(`\n${assets.length} files built in (${files("voices", ".webm").length} voices). Binaries in dist/:`);
for (const f of readdirSync(join(ROOT, "dist"))) console.log(`  dist/${f}  ${(Bun.file(join(ROOT, "dist", f)).size / 1e6).toFixed(0)} MB`);
