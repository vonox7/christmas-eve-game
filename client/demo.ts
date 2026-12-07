// Demo mode (/tv?demo, /?demo): replays recorded states from public/demo.json instead of a live
// game, so every screen can be looked at. Page Up/Down steps through; ?demo=5 opens screen 5.
// Recorded with: bun run scripts/record-demo.ts
import type { ClientState } from "./types.ts";

export const DEMO = new URLSearchParams(location.search).has("demo");

interface Entry { key: string; state: ClientState; you: string | null }

export async function runDemo(show: (s: ClientState, you: string | null) => void) {
  const entries = (await (await fetch("/demo.json")).json()) as Entry[];
  const label = document.createElement("div");
  label.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99;font:12px/1.2 monospace;background:#000c;color:#fff;padding:3px 7px;border-radius:4px;pointer-events:none";
  document.body.append(label);
  let i = Number(new URLSearchParams(location.search).get("demo")) || 0;
  const go = (n: number) => {
    i = (n + entries.length) % entries.length;
    const e = entries[i];
    label.textContent = `${i} / ${entries.length - 1} · ${e.key}`;
    show(structuredClone(e.state), e.you);
  };
  window.addEventListener("keydown", (e) => {
    if (e.key === "PageDown") go(i + 1);
    if (e.key === "PageUp") go(i - 1);
  });
  Object.assign(window, { show: go, demoKeys: entries.map((e) => e.key) });
  go(i);
}
