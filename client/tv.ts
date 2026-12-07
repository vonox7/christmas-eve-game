// The TV (laptop browser at /tv): shows the diorama and story, reads everything aloud and
// listens through the laptop microphone when someone is asked to speak.
import "@fontsource-variable/fraunces";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import { chime, initAudio, recognize, songRecording, tts, warmUpMicrophone, type VoiceKind } from "./audio.ts";
import { Diorama } from "./diorama.ts";
import { MOODS } from "../server/content/moods.ts";
import { DEMO, runDemo } from "./demo.ts";
import { connect, esc, medallion, type Connection, ROLE_COLORS } from "./net.ts";
import { donkeyIcon, hideouts, sheepFlock } from "./scene.ts";
import { ARROWS } from "../server/content/challenges.ts";
import type { ClientPlayer, ClientState, Current, TaskView } from "./types.ts";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const stage = $("#stage"), strip = $("#strip"), chapter = $("#chapter"), overlay = $("#overlay-scene"), statusLine = $("#status");
const diorama = new Diorama($("#box"));

let S: ClientState | null = null;
let P: Record<string, ClientPlayer> = {};
let effectsFor = "";
let stopListening: (() => void) | null = null;
let livePartial = "";
let songAudio: HTMLAudioElement | null = null;
let doneCount = 0;
let unlocked = false;

const net: Connection = DEMO ? { send() {} } : connect({ as: "tv", onState, onError: showError });
if (DEMO) { $("#unlock").hidden = true; void runDemo((s) => onState(s)); }

// ------------------------------------------------------------------ unlock (audio needs one click)
$("#unlock-btn").addEventListener("click", async () => {
  initAudio();
  unlocked = true;
  const mic = await warmUpMicrophone();
  $("#unlock").hidden = true;
  if (!mic) showError("Das Mikrofon hört gerade nicht zu. Bitte am Handy einen Vorschlag antippen.");
  if (S) { effectsFor = ""; runEffects(S.current); }
});

// ------------------------------------------------------------------ state
function onState(s: ClientState) {
  S = s;
  tts.server = s.voice;
  P = Object.fromEntries(s.players.map((p) => [p.id, p]));
  const scene = sceneId();
  void diorama.setScene(scene);
  document.body.classList.toggle("title-shown", s.current.kind === "title");
  // Keyboard help is for whoever runs the laptop: only on the setup screen.
  document.body.classList.toggle("setup", s.phase === "lobby");
  chapter.innerHTML = s.station && s.phase === "story" ? `Station ${s.station.index + 1} von 6 · <b>${esc(s.station.title)}</b>` : "";
  $("#paused").hidden = !s.paused;
  tts.pause(s.paused);
  renderStrip(s);
  renderStage(s);
  renderStatus(s);
  if (s.error) showError(s.error);
  if (!DEMO) runEffects(s.current);
}

function sceneId(): string {
  if (!S || S.phase === "lobby" || S.phase === "traits") return "lobby";
  if (S.phase === "end" && !S.station) return "stable";
  return S.station?.scene ?? "lobby";
}

const stepId = (c: Current) => ("id" in c ? c.id : c.kind);

// ------------------------------------------------------------------ status line (for the operator only)
function renderStatus(s: ClientState) {
  const v = s.status?.voice;
  if (!v) return;
  const voice = v.engine === "off" ? "voice off"
    : `voice ${v.engine}: ${v.queued} queued${v.warming ? `, ${v.warming} warm-up` : ""}${v.running ? `, ${v.running} rendering` : ""}, ${v.rendered} made, ${v.hits} cached${v.missing ? `, ${v.missing} without voice` : ""}${v.failed ? `, ${v.failed} failed` : ""}${v.waitingForLimit ? `, rate limit ${v.waitingForLimit}s` : ""}${v.engine === "gemini" ? (v.dayLimitUntil ? `, day limit until ${v.dayLimitUntil} (read aloud)` : `, ${v.today}/${v.perDay} today`) : ""}`;
  const c = s.current;
  const what = c.kind === "task" ? `task ${c.control}${c.attempt ? ` try ${c.attempt}` : ""}` : c.kind === "listen" ? `listen${c.mic ? " (mic on)" : ""}` : c.kind;
  statusLine.textContent = [`step ${s.status.step}`, what, s.paused ? "PAUSED" : "", s.status.saved ? `saved ${s.status.saved}` : "", s.canUndo ? "U = undo" : "", `narrator ${s.status.narrator}`, voice].filter(Boolean).join(" · ");
}

// ------------------------------------------------------------------ player strip
function renderStrip(s: ClientState) {
  const c = s.current;
  const active = new Set<string>();
  const done = new Set<string>();
  if (c.kind === "listen") active.add(c.speaker);
  if (c.kind === "say" && c.speakerId) active.add(c.speakerId);
  if (c.kind === "blessing") active.add(c.playerId);
  if (c.kind === "mishear") active.add(c.speaker);
  if (c.kind === "task") {
    if (c.control === "pass" && c.chain) active.add(c.chain[c.chain.length - 1]);
    else c.done.forEach((id) => done.add(id));
  }
  if (s.phase === "traits") s.players.filter((p) => p.trait).forEach((p) => done.add(p.id));
  // One plain row of name tags: whose turn it is shows in gold, who is done gets a tick.
  strip.innerHTML = s.players.map((p) => `
    <div class="who${active.has(p.id) ? " active" : ""}${done.has(p.id) ? " done" : ""}${p.connected ? "" : " away"}" style="--role:${ROLE_COLORS[p.roleId ?? ""] ?? "#8a8a8a"}">
      <b>${done.has(p.id) ? "✓ " : ""}${esc(p.name)}</b>
      <span>${esc(p.roleName ?? "")}</span>
    </div>`).join("");
}

// ------------------------------------------------------------------ stage
/** Replaces the stage content; keeps the card element (and its entry animation) for the same step. */
function show(key: string, cls: string, html: string) {
  const el = stage.firstElementChild as HTMLElement | null;
  if (el && el.dataset.k === key) {
    el.className = cls;
    el.innerHTML = html;
    return;
  }
  stage.innerHTML = `<div class="${cls}" data-k="${esc(key)}">${html}</div>`;
}

function setOverlay(key: string, html: string) {
  if (overlay.dataset.k === key) return;
  overlay.dataset.k = key;
  overlay.innerHTML = html;
}

function renderStage(s: ClientState) {
  const c = s.current;
  const key = stepId(c);
  diorama.setDim(c.kind === "title" || c.kind === "thinking" || c.kind === "lobby" ? 1 : 0.8);
  const t = c.kind === "task" ? c : c.kind === "say" || c.kind === "thinking" ? s.lastTask : null;
  if (t?.control === "guess" && t.sheep) setOverlay(`sheep${t.id}`, sheepFlock(t.sheep, !t.result));
  else if (t?.control === "find") setOverlay(`find${t.id}${t.result ? "r" : ""}`, hideouts(t.options ?? [], t.result ? t.answer : undefined));
  else setOverlay("", "");

  switch (c.kind) {
    case "lobby": return show("lobby", "lobby", lobbyHtml(s));
    case "traits": return show("traits", "lobby", traitsHtml(s));
    case "title":
      return show(key, "title-card", `<div class="num">Station ${c.chapter} von 6</div><h1>${esc(c.title)}</h1><p>${esc(c.subtitle)}</p>`);
    case "say": {
      const recap = s.lastTask ? taskResultHtml(s.lastTask) : "";
      // What a player said is shown (never read aloud again), the answer is read.
      const quote = c.quote ? `<div class="quote"><b>${c.quote.misheard ? "Gabriel hat verstanden" : esc(P[c.quote.speakerId]?.name ?? "")}</b>„${esc(c.quote.text)}“</div>` : "";
      return show(key, "card caption", `${recap}${quote}<div class="tag ${c.voice}">${esc(c.who)}</div><p class="say ${c.voice}">${esc(c.text)}</p>`);
    }
    case "memo":
      return show(key, "card memo", `<p class="prompt">${esc(c.prompt)}</p><div class="arrows">${c.items.map((a, i) => `<span style="animation-delay:${0.5 + i * 0.7}s">${esc(a)}</span>`).join("")}</div>`);
    case "verse":
      return show(key, "card verse", `<p class="say">${esc(c.text)}</p><div class="ref">${esc(c.ref)}</div>`);
    case "thinking": {
      const recap = s.lastTask ? `<div class="card">${taskResultHtml(s.lastTask)}</div>` : "";
      return show(key, "thinking", `${recap}<div class="st">✦</div><p>${esc(c.text)}</p>`);
    }
    case "task": return renderTask(c);
    case "listen": {
      const p = P[c.speaker];
      const partial = livePartial || c.partial;
      return show(key, "card listen", `<h2>${esc(p?.name ?? "")}, du bist dran</h2>
        <p class="prompt">${esc(c.prompt)}</p>
        <div class="mic ${c.mic ? "" : "off"}">🎙</div>
        <div class="live">${c.mic && partial ? `„${esc(partial)}“` : ""}</div>
        <div class="suggest">${c.mic ? "Ich höre zu. Sprich jetzt laut zum Laptop." : "Wenn du bereit bist: am Handy auf „Jetzt sprechen“ tippen, oder eine Antwort antippen."}</div>`);
    }
    case "mishear":
      return show(key, "card mishear", `<div class="static">· · · RAUSCHEN · · ·</div>
        <div class="said">Gesagt: <s>${esc(c.said)}</s></div>
        <div class="heard">Gabriel versteht: „${highlight(c.said, c.heard)}“</div>`);
    case "song": {
      const v = c.verses[Math.min(c.verse, c.verses.length - 1)];
      return show(key, "card song", `<h2>${esc(c.title)}</h2><div class="vn">Strophe ${c.verse + 1} von ${c.verses.length}</div>
        <div class="lines">${v.map((l) => esc(l)).join("<br>")}</div>
        <p class="sub">${c.verse < c.verses.length - 1 ? "Weiter mit „Nächste Strophe“ am Handy" : "Letzte Strophe"}</p>`);
    }
    case "blessing": {
      const p = P[c.playerId];
      return show(key, "card blessing", `${p ? medallion(p, "big") : ""}<h2>Segen für ${esc(p?.name ?? "")}</h2><p class="say">${esc(c.text)}</p>`);
    }
    case "end":
      return show(key, "lobby end", `<div class="kicker">Frohe Weihnachten</div><h1>${esc(s.keepsake?.title ?? c.title)}</h1>
        <div class="join">Eure Geschichte von heute Abend könnt ihr jetzt am Handy nachlesen.</div>
        <div><button id="again">Neues Spiel</button></div>`);
  }
}

function lobbyHtml(s: ClientState) {
  const ready = !s.canStart;
  return `<div class="kicker">Heiligabend</div><h1>Die Reise nach Bethlehem</h1>
    <div class="join">Handys im WLAN öffnen:<b>${esc(s.address)}</b></div>
    <div class="status">${s.players.length ? `${s.players.length} ${s.players.length === 1 ? "Mitspieler" : "Mitspieler"} dabei. ` : "Noch niemand da. "}${esc(s.canStart ?? "Alle bereit!")}</div>
    <div><button id="start" ${ready ? "" : "disabled"}>Los geht's</button></div>`;
}

function traitsHtml(s: ClientState) {
  const left = s.players.filter((p) => !p.trait);
  return `<div class="kicker">Vor der Reise</div><h1>Wer seid ihr heute?</h1>
    <div class="join">Jeder zieht am Handy drei Karten und behält eine.<b class="plain">${left.length ? `Es fehlen noch ${left.length}` : "Alle haben gewählt"}</b></div>`;
}

const LETTERS = "ABCDEF";

function renderTask(c: TaskView) {
  const key = c.id;
  const missing = c.assignees.filter((id) => !c.done.includes(id)).map((id) => P[id]?.name).filter(Boolean);
  const wait = c.result || !missing.length ? "" : `<div class="waiting">Es fehlen noch: ${missing.map(esc).join(", ")}</div>`;
  if (c.done.length > doneCount && c.done.length === c.assignees.length) chime("done");
  doneCount = c.done.length;
  const tries = c.attempt && c.attempt > 1 ? `<div class="try">Versuch ${c.attempt} von ${c.attempts ?? 3}</div>` : "";
  const verdict = c.result?.success === true ? `<div class="verdict ok">Geschafft!</div>` : c.result?.success === false ? `<div class="verdict no">${c.result.rescued ? "Mit himmlischer Hilfe!" : "Leider nicht!"}</div>` : "";
  switch (c.control) {
    case "sync": {
      const ppl = c.assignees.map((id) => P[id]).filter(Boolean);
      const body = /kerze/i.test(c.label ?? "")
        ? `<div class="candles">${ppl.map((p) => `<div class="candle ${c.done.includes(p.id) ? "lit" : ""}"><div class="flame"></div><div class="wax"></div>${esc(p.name)}</div>`).join("")}</div>`
        : `<div class="row">${ppl.map((p) => medallion(p, c.done.includes(p.id) ? "done big" : "big")).join("")}</div>`;
      return show(key, "card", `${tries}<p class="prompt">${esc(c.prompt)}</p>${body}${verdict || `<p class="sub">Zählt gemeinsam: eins, zwei, drei, und dann alle gleichzeitig „${esc(c.label ?? "Los")}“!</p>`}`);
    }
    case "secret":
      return show(key, "card", `${tries}<p class="prompt">${esc(P[c.secret?.holder ?? ""]?.name ?? "")} erklärt das Losungswort. Welches ist es?</p><div class="two-cols">${optionsHtml(c)}</div>
        ${verdict || `<div class="waiting">${c.done.length} von ${c.assignees.length} haben geraten</div>`}`);
    case "route": {
      const entries = c.entries ?? [];
      const turns = c.turns ?? c.assignees;
      const next = P[turns[entries.length % turns.length]];
      const boxes = (c.route ?? []).map((r, i) => {
        const e = entries[i];
        const cls = e === undefined ? (c.result ? "missing" : "") : e === r ? "ok" : "bad";
        return `<i class="${cls}">${e !== undefined ? esc(ARROWS[e]) : c.result ? esc(ARROWS[r]) : i + 1}</i>`;
      }).join("");
      return show(key, "card", `${tries}<p class="prompt">${esc(c.prompt)}</p><div class="path">${boxes}</div>
        ${verdict || `<div class="waiting">${next ? `${esc(next.name)} ist dran` : ""}</div>`}`);
    }
    case "tap": {
      const ppl = c.assignees.map((id) => P[id]).filter(Boolean);
      const body = /kerze/i.test(c.label ?? "")
        ? `<div class="candles">${ppl.map((p) => `<div class="candle ${c.done.includes(p.id) ? "lit" : ""}"><div class="flame"></div><div class="wax"></div>${esc(p.name)}</div>`).join("")}</div>`
        : `<div class="row">${ppl.map((p) => medallion(p, c.done.includes(p.id) ? "done big" : "big")).join("")}</div>`;
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${body}<p class="sub">Am Handy: „${esc(c.label ?? "Los")}“</p>${wait}`);
    }
    case "vote":
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${optionsHtml(c)}<div class="waiting">${c.done.length} von ${c.assignees.length} haben gewählt</div>`);
    case "pack":
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${optionsHtml(c, true)}${wait}`);
    case "beat": {
      const need = (c.taps ?? 8) * c.assignees.length;
      const have = c.limitMs
        ? Math.min(need, Object.values(c.progress).reduce((a, b) => a + b, 0))
        : c.assignees.reduce((a, id) => a + Math.min(c.progress[id] ?? 0, c.taps ?? 8), 0);
      const pct = 6 + 82 * (have / need);
      if (c.limitMs) {
        return show(key, "card", `${tries}<p class="prompt">${esc(c.prompt)}</p>
          <div class="road"><svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 18 Q25 6 50 12 T100 8" fill="none" stroke="#c9a77a" stroke-width="2.5" stroke-dasharray="3 2"/></svg>
          <div class="walker" style="left:${pct}%">${donkeyIcon()}</div><div class="goal">⛰</div></div>
          ${verdict || `<div class="countdown" data-ends="${c.endsAt ?? 0}"></div><div class="waiting">${have} von ${need} Schritten</div>`}`);
      }
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>
        <div class="road"><svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 18 Q25 6 50 12 T100 8" fill="none" stroke="#c9a77a" stroke-width="2.5" stroke-dasharray="3 2"/></svg>
        <div class="walker" style="left:${pct}%">${donkeyIcon()}</div><div class="goal">⛰</div></div>
        <div class="taps">${c.assignees.map((id) => `<div class="t">${esc(P[id]?.name ?? "")}<div class="dots">${Array.from({ length: c.taps ?? 8 }, (_, i) => `<i class="${i < (c.progress[id] ?? 0) ? "on" : ""}"></i>`).join("")}</div></div>`).join("")}</div>`);
    }
    case "pass": return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${ringHtml(c)}`);
    case "guess":
      if (c.sheep) return show(key, "card floating-prompt", `<p class="prompt">${esc(c.prompt)}</p><div class="sub">${c.done.length} von ${c.assignees.length} haben geschätzt</div>`);
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p><div class="answer-big">${c.result?.answer ?? "?"}</div>${c.result ? taskResultHtml(c) : wait}`);
    case "find":
      return show(key, "card floating-prompt", `${tries}<p class="prompt">${esc(c.prompt)}</p>${verdict || `<div class="sub">${c.clues ? "Jeder hat am Handy einen Hinweis. Lest sie vor! · " : ""}Tippt am Handy die Nummer · ${c.done.length} von ${c.assignees.length}</div>`}`);
  }
}

function optionsHtml(c: TaskView, grid = false) {
  const counts = c.result?.counts;
  const total = counts ? counts.reduce((a, b) => a + b, 0) || 1 : 1;
  const values = c.result?.values ?? {};
  return `<div class="opts ${grid ? "grid6" : ""}">${(c.options ?? []).map((o, i) => {
    const win = c.result?.winner === String(i);
    const faces = grid && c.result ? Object.entries(values).filter(([, v]) => v === i).map(([id]) => P[id] && medallion(P[id])).join("") : "";
    return `<div class="opt ${win ? "win" : ""}">${counts ? `<div class="bar" style="width:${(counts[i] / total) * 100}%"></div>` : ""}
      <span class="letter">${LETTERS[i]}</span><span>${esc(o)}</span>${counts ? `<span class="cnt">${counts[i]}</span>` : ""}${faces ? `<span class="faces">${faces}</span>` : ""}</div>`;
  }).join("")}</div>`;
}

function ringHtml(c: TaskView) {
  const ids = c.assignees;
  const chain = c.chain ?? [];
  const pos = (i: number) => {
    const a = (i / ids.length) * Math.PI * 2 - Math.PI / 2;
    return [50 + 42 * Math.cos(a), 50 + 40 * Math.sin(a)];
  };
  const at = (id: string) => pos(ids.indexOf(id));
  const lines = chain.slice(1).map((id, i) => {
    const [x1, y1] = at(chain[i]), [x2, y2] = at(id);
    return `<line x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%" stroke="#e2b04a" stroke-width="4" stroke-dasharray="8 8" stroke-linecap="round"/>`;
  }).join("");
  const holder = chain[chain.length - 1];
  const [hx, hy] = holder ? at(holder) : [50, 50];
  const meds = ids.map((id, i) => {
    const [x, y] = pos(i);
    const p = P[id];
    return p ? medallion(p, `${chain.includes(id) ? "had" : ""} ${id === holder ? "holder" : ""}`).replace('style="', `style="left:${x}%;top:${y}%;`) : "";
  }).join("");
  return `<div class="ring"><svg>${lines}</svg>${meds}<div class="lantern" style="left:${hx}%;top:${hy}%">🪔</div></div>
    <div class="waiting">${holder && !c.result ? `Die Laterne ist bei ${esc(P[holder]?.name ?? "")}` : ""}</div>`;
}

/** Compact result shown while Gabriel comments on it. */
function taskResultHtml(t: TaskView): string {
  if (!t.result) return "";
  if (t.result.success !== undefined) return `<div class="verdict ${t.result.success ? "ok" : "no"}">${t.result.success ? "Geschafft!" : t.result.rescued ? "Mit himmlischer Hilfe!" : "Leider nicht!"}</div>`;
  if (t.control === "vote") return optionsHtml(t);
  if (t.control === "guess" && t.result.answer !== undefined) {
    const vals = t.result.values ?? {};
    const best = Math.min(...Object.values(vals).map((v) => Math.abs(Number(v) - t.result!.answer!)));
    return `<div class="guess-res">${Object.entries(vals).map(([id, v]) => `<div class="g ${Math.abs(Number(v) - t.result!.answer!) === best ? "best" : ""}"><b>${esc(v)}</b>${esc(P[id]?.name ?? "")}</div>`).join("")}</div>`;
  }
  if (t.control === "pack") return optionsHtml(t, true);
  return "";
}

/** Marks the words Gabriel got wrong. */
function highlight(said: string, heard: string): string {
  const known = new Set(said.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-zäöüß]/g, "")));
  return heard.split(/(\s+)/).map((w) => {
    const k = w.toLowerCase().replace(/[^a-zäöüß]/g, "");
    return k && !known.has(k) ? `<mark>${esc(w)}</mark>` : esc(w);
  }).join("");
}

// ------------------------------------------------------------------ effects: speak, listen, sing
function runEffects(c: Current) {
  // A listen step has two phases: waiting for the button, then the open microphone.
  const id = c.kind === "listen" ? `${c.id}:${c.mic ? "mic" : "wait"}` : stepId(c);
  if (S?.paused) {
    // Paused: the microphone closes; speech is paused by tts.pause and resumes where it was.
    if (stopListening) { stopListening(); stopListening = null; if (c.kind === "listen") effectsFor = ""; }
    return;
  }
  if (id === effectsFor) return;
  // Leaving a step: stop what belonged to it.
  if (stopListening && !(c.kind === "listen" && c.mic)) { stopListening(); stopListening = null; }
  if (songAudio && c.kind !== "song") { songAudio.pause(); songAudio = null; }
  if (!unlocked) return; // the click overlay calls us again
  effectsFor = id;
  livePartial = "";
  doneCount = c.kind === "task" ? c.done.length : 0;

  const speakAndAck = async (text: string, voice: VoiceKind, who: string, mood = "") => {
    if ((await tts.speak(text, voice, who, mood)) === "missing") await readAloud(text, id);
    if (effectsFor === id) net.send({ t: "spoken", stepId: id });
  };

  switch (c.kind) {
    case "say": return void speakAndAck(c.text, c.voice, c.who, c.mood);
    case "verse": return void speakAndAck(c.text, "narrator", "Erzähler", MOODS.verse);
    case "blessing": return void speakAndAck(c.text, "gabriel", "Gabriel", MOODS.blessing);
    case "title": return void tts.speak(`${c.title}.`, "narrator", "Erzähler", MOODS.title);
    case "mishear":
      chime("mishear");
      diorama.wobble();
      return void tts.speak(`Gabriel versteht: ${c.heard}`, "gabriel", "Gabriel", MOODS.misheard);
    case "listen": if (c.mic) startListening(c.id); return;
    case "song":
      void songRecording(c.songId).then((a) => { if (effectsFor === id) songAudio = a; else a?.pause(); });
      return;
  }
}

/** No voice for this line: someone reads it aloud. Waits a calm reading time (not while paused). */
async function readAloud(text: string, id: string) {
  const badge = $("#readaloud");
  badge.hidden = false;
  badge.dataset.id = id;
  let left = 2500 + text.length * 75;
  while (left > 0 && effectsFor === id) {
    await new Promise((r) => setTimeout(r, 200));
    if (!S?.paused) left -= 200;
  }
  if (badge.dataset.id === id) badge.hidden = true;
}

/** R: the line once more (or the read-aloud hint again). */
async function repeat(text: string, voice: VoiceKind, who: string) {
  const id = effectsFor;
  if ((await tts.speak(text, voice, who)) === "missing") await readAloud(text, id);
}

function startListening(id: string) {
  chime("start");
  let lastSent = 0;
  let silent = 0;
  const loop = () => {
    stopListening = recognize({
      onPartial: (t) => {
        livePartial = t;
        const el = stage.querySelector(".live");
        if (el) el.textContent = t ? `„${t}“` : "";
        if (Date.now() - lastSent > 400) { lastSent = Date.now(); net.send({ t: "partial", stepId: id, text: t }); }
      },
      onFinal: (t) => {
        stopListening = null;
        if (effectsFor !== `${id}:mic`) return;
        if (t) net.send({ t: "heard", stepId: id, text: t });
        else if (++silent < 2) loop(); // a short pause before speaking is fine
        else { showError("Ich habe nichts gehört. Bitte am Handy noch einmal „Jetzt sprechen“ tippen."); net.send({ t: "mic", stepId: id, on: false }); }
      },
      onError: () => { showError("Das Mikrofon hört gerade nicht zu. Bitte am Handy eine Antwort antippen."); net.send({ t: "mic", stepId: id, on: false }); },
    });
    stage.querySelector(".mic")?.classList.remove("off");
  };
  loop();
}

// ------------------------------------------------------------------ keyboard and buttons
document.addEventListener("keydown", (e) => {
  if (!S || (e.target as HTMLElement).tagName === "INPUT") return;
  const c = S.current;
  switch (e.key) {
    case " ": e.preventDefault(); net.send({ t: "pause" }); break;
    case "n": case "N": tts.cancel(); stopListening?.(); stopListening = null; net.send({ t: "skip" }); break;
    case "r": case "R":
      if (c.kind === "say") void repeat(c.text, c.voice, c.who);
      if (c.kind === "verse") void repeat(c.text, "narrator", "Erzähler");
      if (c.kind === "blessing") void repeat(c.text, "gabriel", "Gabriel");
      break;
    case "u": case "U":
      if (S.canUndo && confirm("Einen Schritt zurück? Die letzte Frage oder Aufgabe kommt noch einmal.")) { tts.cancel(); net.send({ t: "undo" }); }
      break;
    case "m": case "M":
      if (c.kind === "listen") net.send({ t: "mic", stepId: c.id, on: !c.mic });
      break;
    case "t": case "T":
      if (c.kind === "listen") {
        const text = prompt(`Was hat ${P[c.speaker]?.name ?? "jemand"} gesagt?`);
        if (text) { stopListening?.(); stopListening = null; net.send({ t: "heard", stepId: c.id, text }); }
      }
      break;
    case "Enter":
      if (c.kind === "lobby" && !S.canStart) net.send({ t: "start" });
      if (c.kind === "song") net.send({ t: "song-end", stepId: c.id });
      break;
    case "ArrowRight":
      if (c.kind === "song") net.send({ t: "continue", stepId: c.id });
      break;
    case "ArrowLeft":
      if (c.kind === "song") net.send({ t: "verse-back", stepId: c.id });
      break;
  }
});

stage.addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).id;
  if (id === "start") net.send({ t: "start" });
  if (id === "again" && confirm("Ein neues Spiel beginnen?")) net.send({ t: "reset" });
});

$("#paused-new").addEventListener("click", () => {
  if (confirm("Das gespeicherte Spiel verwerfen und ein neues beginnen?")) net.send({ t: "reset" });
});

let errorTimer: ReturnType<typeof setTimeout> | undefined;
function showError(msg: string) {
  let el = document.querySelector<HTMLElement>(".error");
  if (!el) { el = document.createElement("div"); el.className = "error"; document.body.appendChild(el); }
  el.textContent = msg;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => el?.remove(), 6000);
}

// Countdown for timed tasks (the donkey on the pass). Runs locally from the server's end time.
setInterval(() => {
  const el = document.querySelector<HTMLElement>(".countdown");
  if (!el || S?.paused) return;
  const left = Math.max(0, Math.ceil((Number(el.dataset.ends) - Date.now()) / 1000));
  el.textContent = Number(el.dataset.ends) ? `Noch ${left} Sekunden` : "";
}, 250);
