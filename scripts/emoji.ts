// Copies the Apple picture of every emoji the game uses into public/emoji/, so TV and phones
// (iPhone, Android, Mac) all show the same pictures, also offline. Run after adding an emoji:
//   bun run emoji
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SRC = join(ROOT, "node_modules", "emoji-datasource-apple");
const OUT = join(ROOT, "public", "emoji");
/** Symbols the game uses as plain text, not as pictures. */
const TEXT = new Set(["©", "®", "™", "↔", "↕", "▶", "◀", "‼", "⁉"]);

if (!existsSync(SRC)) throw new Error("Missing emoji-datasource-apple: run bun install");

export const EMOJI_RE = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?|[\u{1F3FB}-\u{1F3FF}])*/gu;
const keyOf = (s: string) => [...s].map((c) => c.codePointAt(0)!.toString(16)).filter((h) => h !== "fe0f").join("-");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|html)$/.test(f) ? [p] : [];
  });
}

const used = new Set<string>();
for (const f of [...files(join(ROOT, "client")), ...files(join(ROOT, "server"))]) {
  for (const m of readFileSync(f, "utf8").matchAll(EMOJI_RE)) if (!TEXT.has(m[0])) used.add(m[0]);
}

interface Entry { unified: string; non_qualified: string | null; image: string; has_img_apple: boolean }
const data = JSON.parse(readFileSync(join(SRC, "emoji.json"), "utf8")) as Entry[];
const byKey = new Map<string, Entry>();
for (const e of data) {
  for (const u of [e.unified, e.non_qualified]) if (u) byKey.set(u.toLowerCase().split("-").filter((h) => h !== "fe0f").join("-"), e);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const keys: string[] = [];
for (const e of [...used].sort()) {
  const key = keyOf(e);
  const entry = byKey.get(key);
  if (!entry?.has_img_apple) { console.log(`  no Apple picture for ${e} (${key})`); continue; }
  copyFileSync(join(SRC, "img", "apple", "64", entry.image), join(OUT, `${key}.png`));
  keys.push(key);
}
writeFileSync(join(ROOT, "client", "emoji-list.ts"), `// Made by scripts/emoji.ts: the emoji that have an Apple picture in public/emoji/.\nexport const EMOJI_KEYS = new Set(${JSON.stringify(keys)});\n`);
console.log(`${keys.length} emoji: ${[...used].join(" ")}`);
