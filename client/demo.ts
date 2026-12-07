// Demo mode (/tv?demo, /?demo): replays recorded states from public/demo.json instead of a live
// game, so every screen can be looked at. The left and right arrow keys step through; ?demo=5
// opens screen 5.
// Recorded with: bun run scripts/record-demo.ts
import type { ClientState } from "./types.ts";

export const DEMO = new URLSearchParams(location.search).has("demo");

interface Entry { key: string; state: ClientState; you: string | null }

export async function runDemo(show: (s: ClientState, you: string | null) => void) {
  const entries = (await (await fetch("/demo.json")).json()) as Entry[];
  const label = document.createElement("div");
  label.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99;font:13px/1.2 monospace;background:#000c;color:#fff;padding:4px 8px;border-radius:6px;pointer-events:none";
  document.body.append(label);
  let i = Number(new URLSearchParams(location.search).get("demo")) || 0;
  const go = (n: number) => {
    i = (n + entries.length) % entries.length;
    const e = entries[i];
    label.textContent = `← ${i} / ${entries.length - 1} · ${e.key} →`;
    // Reloading the page stays on this screen.
    history.replaceState(null, "", `?demo=${i}`);
    show(structuredClone(e.state), e.you);
  };
  // Captured first, so the pages' own arrow keys (song verses) do not react in the demo.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(i + (e.key === "ArrowRight" ? 1 : -1));
  }, true);
  Object.assign(window, { show: go, demoKeys: entries.map((e) => e.key) });
  go(i);
}
