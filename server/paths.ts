// Where things are, from source (bun run start) or as a single binary (bun run build).
// In the binary, the voices and emoji pictures are embedded and read-only; saved games and
// keepsake stories go into the folder next to the binary.
import { dirname, join } from "node:path";

/** Running as the single binary made by `bun run build`. */
export const COMPILED = /\$bunfs|~BUN/.test(import.meta.dir);

const REPO = join(import.meta.dir, "..");

/** Writable home for state/, stories/ and bible.local.json. */
export const HOME = COMPILED ? dirname(process.execPath) : REPO;

/** The shipped voices (embedded in the binary). */
export const VOICES = COMPILED ? join(import.meta.dir, "voices") : join(REPO, "public", "voices");

/** A file from public/ (emoji, music), or undefined for anything outside it. Voices: see Voice. */
export function publicFile(path: string): string | undefined {
  const m = path.match(/^\/(emoji|music)\/([\w.-]+)$/) ?? (path === "/demo.json" ? [path, "", "demo.json"] : null);
  if (!m) return undefined;
  // The binary has emoji/ embedded (bun build --asset), not the recorded demo.
  if (COMPILED) return m[1] ? join(import.meta.dir, m[1], m[2]) : undefined;
  return join(REPO, "public", m[1], m[2]);
}
