// Voice showcase (/voices): plays one sample line per speaker through the same /speak route
// the TV uses, so what you hear here is exactly what the family will hear.
import { esc } from "./net.ts";

interface Sample { kind: string; who?: string; when: string; text: string; voice: string; style: string; mood?: string }

const list = document.getElementById("list")!;
const status = document.getElementById("status")!;
const data = (await (await fetch("/voices.json")).json()) as { enabled: boolean; engine: "macos" | "gemini"; label: string; samples: Sample[] };

status.textContent = data.enabled
  ? `Stimmen: ${data.label}. Der erste Klick erzeugt den Satz, danach kommt er sofort aus dem Speicher.`
  : "Keine Stimme verfügbar. Im Terminal: bun run check-keys";

list.innerHTML = data.samples.map((s, i) => `
  <div class="row">
    <button class="play" data-i="${i}" ${data.enabled ? "" : "disabled"} aria-label="Abspielen">▶</button>
    <div>
      <div class="who">${esc(s.who ?? (s.kind === "narrator" ? "Erzähler" : s.kind))}<small>Stimme ${esc(s.voice)}</small></div>
      <div class="when">${esc(s.when)}</div>
      <p class="text">„${esc(s.text)}“</p>
      ${s.mood ? `<div class="mood"><b>Stimmung dieser Zeile:</b> ${esc(s.mood)}</div>` : ""}
      <div class="style"><b>${data.engine === "gemini" ? "Sprechanweisung an Gemini" : "Einstellung"}:</b> ${esc(s.style)}</div>
    </div>
  </div>`).join("");

let playing: HTMLAudioElement | null = null;
list.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".play");
  if (!b) return;
  playing?.pause();
  document.querySelectorAll(".play.on").forEach((x) => x.classList.remove("on"));
  const s = data.samples[Number(b.dataset.i)];
  playing = new Audio(`/speak?${new URLSearchParams({ kind: s.kind, who: s.who ?? "", text: s.text, ...(s.mood ? { mood: s.mood } : {}) })}`);
  b.classList.add("on");
  playing.onended = playing.onerror = () => b.classList.remove("on");
  void playing.play().catch(() => b.classList.remove("on"));
});
