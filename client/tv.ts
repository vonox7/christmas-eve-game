// The TV (laptop browser at /tv): shows the diorama and the story and reads it aloud. When a
// line has no voice (or a player says their own sentence), it asks to read it aloud and waits
// for Weiter on a helper's phone (or Enter on the laptop).
import "@fontsource-variable/fraunces";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import { chime, initAudio, songRecording, tts, type VoiceKind } from "./audio.ts";
import { Diorama } from "./diorama.ts";
import { MOODS } from "../server/content/moods.ts";
import { DEMO, runDemo } from "./demo.ts";
import { connect, cubeHtml, esc, medallion, type Connection, ROLE_COLORS } from "./net.ts";
import { donkeyIcon, herdField, sheepFlock } from "./scene.ts";
import { appleEmoji } from "./emoji.ts";
import qrcode from "qrcode-generator";
import { ARROWS } from "../server/content/challenges.ts";
import type { ClientPlayer, ClientState, Current, Herd, TaskView } from "./types.ts";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
appleEmoji();
const stage = $("#stage"), strip = $("#strip"), chapter = $("#chapter"), overlay = $("#overlay-scene"), statusLine = $("#status");
const diorama = new Diorama($("#box"));

let S: ClientState | null = null;
let P: Record<string, ClientPlayer> = {};
let effectsFor = "";
let songAudio: HTMLAudioElement | null = null;
let doneCount = 0;
let unlocked = false;

const net: Connection = DEMO ? { send() {} } : connect({ as: "tv", onState, onError: showError });
if (DEMO) { $("#unlock").hidden = true; void runDemo((s) => onState(s)); }

// ------------------------------------------------------------------ unlock (audio needs one click)
$("#unlock-btn").addEventListener("click", () => {
  initAudio();
  unlocked = true;
  $("#unlock").hidden = true;
  if (S) { effectsFor = ""; runEffects(S.current); }
});

// ------------------------------------------------------------------ state
function onState(s: ClientState) {
  S = s;
  tts.server = s.voice;
  P = Object.fromEntries(s.players.map((p) => [p.id, p]));
  void diorama.setScene(s.phase === "lobby" || s.phase === "traits" ? "lobby" : s.chapter?.scene ?? "lobby");
  document.body.classList.toggle("title-shown", s.current.kind === "title");
  // Keyboard help is for whoever runs the laptop: only on the setup screen.
  document.body.classList.toggle("setup", s.phase === "lobby");
  chapter.innerHTML = s.chapter && s.phase === "story" ? `Kapitel ${s.chapter.index} von 6 · <b>${esc(s.chapter.title)}</b>` : "";
  $("#paused").hidden = !s.paused;
  tts.pause(s.paused);
  const c = s.current;
  const badge = $("#readaloud");
  badge.hidden = !(("readAloud" in c) && c.readAloud);
  badge.textContent = c.kind === "say" && c.voice === "player" ? `${P[c.speakerId ?? ""]?.name ?? ""} liest vor` : "Bitte laut vorlesen";
  renderStrip(s);
  renderStage(s);
  renderStatus(s);
  if (s.error) showError(s.error);
  if (!DEMO) runEffects(c);
}

const stepId = (c: Current) => ("id" in c ? c.id : c.kind);

// ------------------------------------------------------------------ status line (for the operator only)
function renderStatus(s: ClientState) {
  const v = s.status?.voice;
  if (!v) return;
  const voice = v.engine === "off" ? "voice off"
    : `voice ${v.engine}: ${v.queued} queued${v.warming ? `, ${v.warming} warm-up` : ""}${v.running ? `, ${v.running} rendering` : ""}, ${v.rendered} made, ${v.hits} cached${v.missing ? `, ${v.missing} without voice` : ""}${v.failed ? `, ${v.failed} failed` : ""}${v.waitingForLimit ? `, rate limit ${v.waitingForLimit}s` : ""}${v.engine === "gemini" ? (v.dayLimitUntil ? `, day limit until ${v.dayLimitUntil} (read aloud)` : `, ${v.today}/${v.perDay} today`) : ""}`;
  const c = s.current;
  const what = c.kind === "task" ? `task ${c.control}${c.attempt ? ` try ${c.attempt}` : ""}` : c.kind;
  statusLine.textContent = [`step ${s.status.step}`, s.status.node, what, s.paused ? "PAUSED" : "", s.status.saved ? `saved ${s.status.saved}` : "", s.canUndo ? "U = undo" : "", voice].filter(Boolean).join(" · ");
}

// ------------------------------------------------------------------ player strip
function renderStrip(s: ClientState) {
  const c = s.current;
  const active = new Set<string>();
  const done = new Set<string>();
  if (c.kind === "say" && c.speakerId) active.add(c.speakerId);
  if (c.kind === "blessing") active.add(c.playerId);
  if (c.kind === "turn" || c.kind === "dice") active.add(c.actor);
  if (c.kind === "task") {
    if (c.control === "pass" && c.chain) active.add(c.chain[c.chain.length - 1]);
    else if (c.actor) active.add(c.actor);
    else c.done.forEach((id) => done.add(id));
  }
  if (s.phase === "traits") s.players.filter((p) => p.trait && p.packed.length).forEach((p) => done.add(p.id));
  // One plain row of name tags: whose turn it is shows in gold, who is done gets a tick, and
  // what everyone carries.
  strip.innerHTML = s.players.map((p) => `
    <div class="who${active.has(p.id) ? " active" : ""}${done.has(p.id) ? " done" : ""}${p.connected ? "" : " away"}" style="--role:${ROLE_COLORS[p.roleId ?? ""] ?? "#8a8a8a"}">
      <b>${done.has(p.id) ? "✓ " : ""}${esc(p.name)}</b>
      <span>${esc(p.roleName ?? "")}${p.trait && s.phase !== "lobby" ? ` · ${esc(p.trait.name)}` : ""}</span>
      ${s.phase === "story" && p.items.length ? `<i class="bag">${p.items.map((i) => i.icon).join("")}</i>` : ""}
    </div>`).join("");
}

// ------------------------------------------------------------------ stage
/** Replaces the stage content; keeps the card element (and its entry animation) for the same step. */
let stageHtml = "";
function show(key: string, cls: string, html: string) {
  const el = stage.firstElementChild as HTMLElement | null;
  if (el && el.dataset.k === key) {
    el.className = cls;
    // Unchanged content stays as it is, so running animations (dice) do not start over.
    if (html !== stageHtml) el.innerHTML = html;
    stageHtml = html;
    return;
  }
  stage.innerHTML = `<div class="${cls}" data-k="${esc(key)}">${html}</div>`;
  stageHtml = html;
}

let recapTask = "", recapSay = "";

/** Moves the sheep on the herding field to their current state; a fetched sheep makes the dog bark. */
function syncHerd(h: Herd, fresh: boolean) {
  // A field that was just drawn (the TV page opened mid-game) puts every sheep straight where it is.
  if (fresh) overlay.classList.add("instant");
  h.sheep.forEach((x, i) => {
    const el = overlay.querySelector<SVGGElement>(`#hs${i}`);
    if (!el || el.dataset.state === x.state) return;
    if (x.state === "back" && !fresh) {
      const bark = overlay.querySelector<SVGTextElement>(`#bark${x.side}`);
      bark?.classList.remove("on");
      void bark?.getBoundingClientRect();
      bark?.classList.add("on");
    }
    // Mid-escape the sheep is moved by an animation: hold it where it is, then let the new state's
    // transition take it from there (back to the pen, or off the field).
    const fleeing = el.dataset.state === "run";
    if (fleeing) {
      el.style.transform = getComputedStyle(el).transform;
      el.style.animation = "none";
      void el.getBoundingClientRect();
    }
    el.dataset.state = x.state;
    if (fleeing) el.style.transform = el.style.animation = "";
  });
  if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.remove("instant")));
  // The side a sheep is running to lights up, so its guard knows it is their turn.
  h.sides.forEach((_, side) => overlay.querySelector(`#side${side}`)?.classList.toggle("alert", h.sheep.some((x) => x.side === side && x.state === "run")));
}

/** Long names: the side labels shrink until they fit on the field. */
function fitHerdLabels() {
  overlay.querySelectorAll<SVGTextElement>(".lbl.side").forEach((el) => {
    const max = el.id === "side0" || el.id === "side1" ? 760 : 1700;
    const w = el.getBBox().width;
    if (w > max) el.style.fontSize = `${Math.floor(44 * max / w)}px`;
  });
}

/** Replaces the task overlay; true when it was drawn anew. */
function setOverlay(key: string, html: string): boolean {
  if (overlay.dataset.k === key) return false;
  overlay.dataset.k = key;
  overlay.innerHTML = html;
  // Herding and counting have a field of their own that covers the scene, and need the whole screen.
  document.body.classList.toggle("herding", key.startsWith("herd") || key.startsWith("sheep"));
  if (key.startsWith("herd")) fitHerdLabels();
  return true;
}

function renderStage(s: ClientState) {
  const c = s.current;
  const key = stepId(c);
  diorama.setDim(c.kind === "title" || c.kind === "lobby" ? 1 : 0.8);
  const t = c.kind === "task" ? c : c.kind === "say" ? s.lastTask : null;
  if (t?.control === "guess" && t.sheep) setOverlay(`sheep${t.id}`, sheepFlock(t.sheep, !t.result, t.id));
  else if (t?.control === "herd" && t.herd) {
    const h = t.herd;
    const guards = h.sides.map((_, side) => t.assignees.filter((id) => h.guard[id] === side).map((id) => P[id]?.name ?? ""));
    const fresh = setOverlay(`herd${t.id}`, herdField(h.sheep.map((x) => x.side), guards, h.runRealMs, h.pace));
    syncHerd(h, fresh);
  }
  else setOverlay("", "");

  switch (c.kind) {
    case "lobby": return show("lobby", "lobby", lobbyHtml(s));
    case "traits": return show("traits", "lobby", traitsHtml(s));
    case "title":
      return show(key, "title-card", `<div class="num">Kapitel ${c.chapter} von 6</div><h1>${esc(c.title)}</h1><p>${esc(c.subtitle)}</p>`);
    case "say": {
      // The verdict of the last task shows with the first line after it, not with every line that follows.
      if (s.lastTask && s.lastTask.id !== recapTask) { recapTask = s.lastTask.id; recapSay = c.id; }
      const recap = s.lastTask && c.id === recapSay ? taskResultHtml(s.lastTask) : "";
      if (c.voice === "player") {
        const p = P[c.speakerId ?? ""];
        return show(key, "card caption own", `<div class="tag player">${esc(p?.name ?? "")} als ${esc(c.who)}</div><p class="say player">„${esc(c.text)}“</p>`);
      }
      return show(key, "card caption", `${recap}<div class="tag ${c.voice}">${esc(c.who)}</div><p class="say ${c.voice}">${esc(c.text)}</p>`);
    }
    case "turn": {
      const p = P[c.actor];
      if (c.item) return show(key, "card turn", `${p ? medallion(p, "big") : ""}<h2>${esc(p?.name ?? "")}</h2><div class="used"><span>${c.item.icon}</span>${esc(c.item.name)}</div><p class="prompt">${esc(c.prompt)}</p>`);
      return show(key, "card turn", `${p ? medallion(p, "big") : ""}<h2>${esc(p?.name ?? "")}</h2><div class="role">${esc(p?.roleName ?? "")}${p?.trait ? ` · ${esc(p.trait.name)}` : ""}</div><p class="prompt">${esc(c.prompt)}</p>`);
    }
    case "dice": return show(key, `card dice ${c.success ? "ok" : "no"}`, diceHtml(c));
    case "memo":
      return show(key, "card memo", `<p class="prompt">${esc(c.prompt)}</p><div class="arrows">${c.items.map((a, i) => `<span style="animation-delay:${0.5 + i * 0.7}s">${esc(a)}</span>`).join("")}</div>`);
    case "verse":
      return show(key, "card verse", `<p class="say">${esc(c.text)}</p><div class="ref">${esc(c.ref)}</div>`);
    case "task": return renderTask(c);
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


function diceHtml(c: Extract<Current, { kind: "dice" }>) {
  const p = P[c.actor];
  const who = `${p ? medallion(p) : ""}<b>${esc(p?.name ?? "")}</b>`;
  if (c.item) {
    return `<div class="who-row">${who}</div><p class="prompt">${esc(c.prompt)}</p>
      <div class="used"><span>${c.item.icon}</span>${esc(c.item.name)} eingesetzt${c.item.holder !== c.actor ? ` (von ${esc(P[c.item.holder]?.name ?? "")})` : ""}</div>
      <div class="verdict ok">Das klappt sicher!</div>`;
  }
  const counted = c.roll.mode === "adv" ? Math.max(...c.dice) : c.roll.mode === "dis" ? Math.min(...c.dice) : c.dice[0];
  // With two dice only one counts (the first one with that value).
  const keep = c.dice.indexOf(counted);
  const faces = c.dice.map((d, i) => cubeHtml(d, c.dice.length > 1 && i !== keep ? "dim" : "", i * 0.15, i)).join("");
  return `<div class="who-row">${who}</div><p class="prompt">${esc(c.prompt)}</p>
    <div class="dice-row">${faces}</div>
    <div class="sum">${c.roll.mode === "adv" ? "Der bessere Würfel zählt" : c.roll.mode === "dis" ? "Der schlechtere Würfel zählt" : "Gewürfelt"}: <b>${counted}</b>${c.roll.bonus ? ` + ${c.roll.bonus} = <b>${c.value}</b>` : ""} · gebraucht: ${c.roll.need} oder mehr</div>
    <div class="verdict ${c.success ? "ok" : "no"}">${c.success ? "Geschafft!" : "Leider nicht!"}</div>`;
}

function lobbyHtml(s: ClientState) {
  const ready = !s.canStart;
  return `<div class="kicker">Heiligabend</div><h1>Die Reise nach Bethlehem</h1>
    <div class="join qr-join">${qrSvg(s.address)}<span>Mit der Handy-Kamera den Code scannen<br><small>(im selben WLAN)</small></span></div>
    <div class="status">${s.players.length ? `${s.players.length} Mitspieler dabei. ` : "Noch niemand da. "}${esc(s.canStart ?? "Alle bereit!")}</div>
    <div><button id="start" ${ready ? "" : "disabled"}>Los geht's</button></div>`;
}

/** The join address as a QR code (dark on white, so every phone camera reads it). */
function qrSvg(url: string) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}

function traitsHtml(s: ClientState) {
  const left = s.players.filter((p) => !p.trait || !p.packed.length);
  return `<div class="kicker">Vor der Reise</div><h1>Wer seid ihr heute?</h1>
    <div class="join">Jeder zieht am Handy drei Karten, behält eine und packt ein Ding ein.<b class="plain">${left.length ? `Es fehlen noch ${left.length}` : "Alle sind bereit"}</b></div>`;
}

const LETTERS = "ABCDEF";

function renderTask(c: TaskView) {
  const key = c.id;
  const missing = c.assignees.filter((id) => !c.done.includes(id)).map((id) => P[id]?.name).filter(Boolean);
  const wait = c.result || !missing.length ? "" : `<div class="waiting">Es fehlen noch: ${missing.map(esc).join(", ")}</div>`;
  if (c.done.length > doneCount && c.done.length === c.assignees.length && c.assignees.length > 1) chime("done");
  doneCount = c.done.length;
  const tries = c.attempt && c.attempt > 1 ? `<div class="try">Versuch ${c.attempt} von ${c.attempts ?? 3}</div>` : "";
  const verdict = c.result?.success === true ? `<div class="verdict ok">Geschafft!</div>` : c.result?.success === false ? `<div class="verdict no">${c.result.rescued ? "Mit himmlischer Hilfe!" : "Leider nicht!"}</div>` : "";
  const actor = c.actor ? P[c.actor] : undefined;
  const actorRow = actor ? `<div class="who-row">${medallion(actor)}<b>${esc(actor.name)}</b><span>${esc(actor.roleName ?? "")}${actor.trait ? ` · ${esc(actor.trait.name)}` : ""}</span></div>` : "";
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
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p><div class="row">${ppl.map((p) => medallion(p, c.done.includes(p.id) ? "done big" : "big")).join("")}</div><p class="sub">Am Handy: „${esc(c.label ?? "Los")}“</p>${wait}`);
    }
    case "vote":
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${optionsHtml(c)}<div class="waiting">${c.done.length} von ${c.assignees.length} haben gewählt</div>`);
    case "spotlight":
      return show(key, "card people", `<p class="prompt">${esc(c.prompt)}</p>${peopleHtml(c)}<div class="waiting">${c.done.length} von ${c.assignees.length} haben gewählt${c.marks?.some(Boolean) ? " · ▲ hilft · ▼ macht es schwerer" : ""}</div>`);
    case "dialogue":
      return show(key, "card", `${actorRow}<p class="prompt">${esc(c.prompt)}</p><div class="sub">${esc(actor?.name ?? "")} sucht am Handy aus, was ${esc(actor?.roleName ?? "")} zu ${esc(c.character ?? "")} sagt.</div>`);
    case "item":
      return show(key, "card", `${actorRow}<p class="prompt">${esc(c.prompt)}</p>${rollInfoHtml(c)}<div class="sub">${esc(actor?.name ?? "")} entscheidet am Handy:</div><div class="item-opts">${(c.options ?? []).map((o) => `<span>${esc(o)}</span>`).join("")}</div>`);
    case "roll":
      return show(key, "card", `${actorRow}<p class="prompt">${esc(c.prompt)}</p>${rollInfoHtml(c)}<div class="dice-row">${cubeHtml(null)}</div><div class="sub">${esc(actor?.name ?? "")} würfelt am Handy.</div>`);
    case "gift":
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p><div class="row">${c.assignees.map((id) => P[id] && medallion(P[id], c.done.includes(id) ? "done big" : "big")).join("")}</div><div class="sub">Jeder sucht am Handy aus, was er dem Kind schenkt.</div>${wait}`);
    case "beat": {
      const need = (c.taps ?? 8) * c.assignees.length;
      const have = c.limitMs
        ? Math.min(need, Object.values(c.progress).reduce((a, b) => a + b, 0))
        : c.assignees.reduce((a, id) => a + Math.min(c.progress[id] ?? 0, c.taps ?? 8), 0);
      const pct = 6 + 82 * (have / need);
      // While the donkey walks, only it, the steps and the clock change: the card keeps its size and
      // the donkey glides on instead of being drawn anew at every tap.
      const card = stage.firstElementChild as HTMLElement | null;
      const walker = card?.dataset.k === key ? card.querySelector<HTMLElement>(".walker") : null;
      if (walker && !verdict && card!.querySelector(".countdown")) {
        walker.style.left = `${pct}%`;
        card!.querySelector<HTMLElement>(".countdown")!.dataset.ends = String(c.endsAt ?? 0);
        card!.querySelector(".waiting")!.textContent = `${have} von ${need} Schritten`;
        return;
      }
      return show(key, "card", `${tries}<p class="prompt">${esc(c.prompt)}</p>
        <div class="road"><svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 18 Q25 6 50 12 T100 8" fill="none" stroke="#c9a77a" stroke-width="2.5" stroke-dasharray="3 2"/></svg>
        <div class="walker" style="left:${pct}%">${donkeyIcon()}</div><div class="goal">⛰</div></div>
        ${verdict || `<div class="countdown" data-ends="${c.endsAt ?? 0}">${countdownText(c.endsAt ?? 0)}</div><div class="waiting">${have} von ${need} Schritten</div>`}`);
    }
    case "pass": return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p>${ringHtml(c)}`);
    case "guess":
      if (c.sheep) return show(key, "card floating-prompt", `${tries}<p class="prompt">${esc(c.prompt)}</p>${verdict ? `${verdict}${guessesHtml(c)}` : `<div class="sub">${c.done.length} von ${c.assignees.length} haben geschätzt</div>`}`);
      return show(key, "card", `<p class="prompt">${esc(c.prompt)}</p><div class="answer-big">${c.result?.answer ?? "?"}</div>${c.result ? taskResultHtml(c) : wait}`);
    case "herd": {
      const h = c.herd!;
      const back = h.sheep.filter((x) => x.state === "back").length, gone = h.sheep.filter((x) => x.state === "gone").length;
      // One flat card, so the label of the far side of the field stays visible below it.
      return show(key, "card floating-prompt herd-card", `<p class="prompt">${esc(c.prompt)}</p><div class="sub herd-line">${tries}${verdict}<span>Zurückgeholt: <b>${back}</b> von ${h.sheep.length} · ${h.allowed ? `Entwischt: <b>${gone}</b> (höchstens ${h.allowed})` : gone ? `<b>${gone === 1 ? "Eines ist entwischt!" : `${gone} sind entwischt!`}</b>` : "Keines darf entwischen!"}</span></div>`);
    }
  }
}

/** After the estimate: how many there were, and everyone's guess (green: close enough). */
function guessesHtml(c: TaskView) {
  const values = c.result?.values ?? {};
  const range = c.range ?? 0;
  const rows = c.assignees.filter((id) => values[id] !== undefined).map((id) => {
    const v = Number(values[id]);
    const ok = Math.abs(v - c.answer!) <= range;
    return `<span class="guess ${ok ? "ok" : ""}">${ok ? "✓ " : ""}${esc(P[id]?.name ?? "")}: <b>${v}</b></span>`;
  });
  return `<div class="sub">Es waren <b>${c.answer}</b> Schafe. Richtig ist alles von ${c.answer! - range} bis ${c.answer! + range}.</div><div class="guesses">${rows.join("")}</div>`;
}

function rollInfoHtml(c: TaskView) {
  if (!c.roll) return "";
  return `<div class="rollinfo"><b>Gebraucht: ${c.roll.need} oder mehr</b>${c.roll.reasons.map((r) => `<span>${esc(r)}</span>`).join("")}</div>`;
}

function peopleHtml(c: TaskView) {
  const counts = c.result?.counts;
  return `<div class="people-pick" style="--cols:${Math.min(4, c.people?.length ?? 1)}">${(c.people ?? []).map((id, i) => {
    const p = P[id];
    const mark = c.marks?.[i];
    const win = c.result?.winner === String(i);
    const why = c.why?.[i];
    return `<div class="pp ${win ? "win" : ""}">${p ? medallion(p, "big") : ""}
      <b>${esc(p?.name ?? "")}</b><span>${esc(p?.roleName ?? "")}${p?.trait ? ` · ${esc(p.trait.name)}` : ""} ${(p?.items ?? []).map((x) => x.icon).join(" ")}</span>
      ${why ? `<span class="why ${mark}">${esc(why)}</span>` : ""}${counts ? `<span class="cnt">${counts[i]}</span>` : ""}</div>`;
  }).join("")}</div>`;
}

function optionsHtml(c: TaskView) {
  const counts = c.result?.counts;
  const total = counts ? counts.reduce((a, b) => a + b, 0) || 1 : 1;
  return `<div class="opts">${(c.options ?? []).map((o, i) => {
    const win = c.result?.winner === String(i);
    const tag = c.tags?.[i];
    return `<div class="opt ${win ? "win" : ""}">${counts ? `<div class="bar" style="width:${(counts[i] / total) * 100}%"></div>` : ""}
      <span class="letter">${LETTERS[i]}</span><span>${tag ? `<span class="tagx">${esc(tag)}</span>` : ""}${esc(o)}</span>${counts ? `<span class="cnt">${counts[i]}</span>` : ""}</div>`;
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
  return "";
}

// ------------------------------------------------------------------ effects: speak, sing
function runEffects(c: Current) {
  const id = stepId(c);
  if (S?.paused || id === effectsFor) return;
  if (songAudio && c.kind !== "song") { songAudio.pause(); songAudio = null; }
  if (!unlocked) return; // the click overlay calls us again
  effectsFor = id;
  doneCount = c.kind === "task" ? c.done.length : 0;

  /** Speak; without a voice, ask to read it aloud and wait for Weiter (no timer). */
  const speak = async (text: string, voice: VoiceKind, who: string, mood = "") => {
    const r = await tts.speak(text, voice, who, mood);
    if (effectsFor !== id) return;
    if (r === "played") net.send({ t: "spoken", stepId: id });
    else if (r === "missing") net.send({ t: "readaloud", stepId: id });
  };

  switch (c.kind) {
    case "say":
      // A player's own sentence: they read it themselves.
      if (c.voice === "player") { chime("turn"); return; }
      return void speak(c.text, c.voice, c.who, c.mood);
    case "verse": return void speak(c.text, "narrator", "Erzähler", MOODS.verse);
    case "blessing": return void speak(c.text, "gabriel", "Gabriel", MOODS.blessing);
    case "title": return void tts.speak(`${c.title}.`, "narrator", "Erzähler", MOODS.title);
    case "turn": return chime("turn");
    case "dice":
      if (c.item) return chime("good");
      chime("dice");
      setTimeout(() => { if (effectsFor === id) chime(c.success ? "good" : "bad"); }, 900);
      return;
    case "song":
      void songRecording(c.songId).then((a) => { if (effectsFor === id) songAudio = a; else a?.pause(); });
      return;
  }
}

/** R: the line once more. */
async function repeat(text: string, voice: VoiceKind, who: string) {
  const id = effectsFor;
  if ((await tts.speak(text, voice, who)) === "missing" && effectsFor === id) net.send({ t: "readaloud", stepId: id });
}

// ------------------------------------------------------------------ keyboard and buttons
document.addEventListener("keydown", (e) => {
  if (!S || (e.target as HTMLElement).tagName === "INPUT") return;
  const c = S.current;
  switch (e.key) {
    case " ": e.preventDefault(); net.send({ t: "pause" }); break;
    case "n": case "N": tts.cancel(); net.send({ t: "skip" }); break;
    case "r": case "R":
      if (c.kind === "say" && c.voice !== "player") void repeat(c.text, c.voice, c.who);
      if (c.kind === "verse") void repeat(c.text, "narrator", "Erzähler");
      if (c.kind === "blessing") void repeat(c.text, "gabriel", "Gabriel");
      break;
    case "u": case "U":
      if (S.canUndo && confirm("Einen Schritt zurück? Die letzte Frage oder Aufgabe kommt noch einmal.")) { tts.cancel(); net.send({ t: "undo" }); }
      break;
    case "Enter":
      if (c.kind === "lobby" && !S.canStart) net.send({ t: "start" });
      if (c.kind === "song") net.send({ t: "song-end", stepId: c.id });
      // Weiter after a line was read aloud.
      if ((c.kind === "say" || c.kind === "verse" || c.kind === "blessing") && c.readAloud) net.send({ t: "spoken", stepId: c.id });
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
function countdownText(ends: number) {
  return ends ? `Noch ${Math.max(0, Math.ceil((ends - Date.now()) / 1000))} Sekunden` : "";
}
setInterval(() => {
  const el = document.querySelector<HTMLElement>(".countdown");
  if (!el || S?.paused) return;
  const text = countdownText(Number(el.dataset.ends));
  if (el.textContent !== text) el.textContent = text;
}, 250);
