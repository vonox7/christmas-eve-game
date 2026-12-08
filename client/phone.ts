// The phone: join, pick a role, a personality and two things to pack, then answer with big single
// taps. Everyone looks at the TV; the phone shows only what this person needs right now.
// Mama and Papa (by name) get a plain phone: only their own decisions, no menu, no Weiter.
import "@fontsource-variable/fraunces";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import { DEMO, runDemo } from "./demo.ts";
import { connect, cubeHtml, esc, medallion, type Connection } from "./net.ts";
import type { ClientPlayer, ClientState, Current, TaskView } from "./types.ts";
import { appleEmoji } from "./emoji.ts";

appleEmoji();
const app = document.getElementById("app")!;
const header = document.getElementById("me")!;
let S: ClientState | null = null;
let me: string | null = null;
let choosingRole = false;
let lastHtml = "";
let menuOpen = false;
const guesses: Record<string, number> = {};

const net: Connection = DEMO ? { send() {} } : connect({
  as: "phone",
  onState: (s) => { S = s; render(); },
  onYou: (id) => { me = id; render(); },
  onError: toast,
  onStatus: (on) => { document.getElementById("offline")!.hidden = on; },
});
if (DEMO) void runDemo((s, you) => { S = s; me = you; render(); });

const self = (): ClientPlayer | undefined => S?.players.find((p) => p.id === me);
const P = (id: string) => S?.players.find((p) => p.id === id);
const nameOf = (id: string) => P(id)?.name ?? "";
const LETTERS = "ABCDEF";

// ------------------------------------------------------------------ rendering
function render() {
  if (!S) return;
  const p = self();
  header.innerHTML = p
    ? `${medallion(p)}<div class="who"><b>${esc(p.name)}</b><small>${esc(p.roleName ?? "Noch ohne Rolle")}${p.trait ? ` · ${esc(p.trait.name)}` : ""}</small></div>${bag(p)}`
    : "";
  const helper = p && !p.simple;
  // Mama and Papa have no ⋯ button: the bag moves into its corner.
  document.body.classList.toggle("simple", !!p?.simple);
  const html = (menuOpen && helper ? menuScreen(S) : S.paused && p && S.phase === "story" ? pausedScreen(p) : screen(S, p)) + (helper && !menuOpen ? `<button class="menu-btn" data-act="menu" aria-label="Menü">⋯</button>` : "");
  if (html !== lastHtml) {
    const focused = document.activeElement as HTMLInputElement | null;
    const keep = focused?.classList.contains("name") ? focused.value : null;
    app.innerHTML = html;
    lastHtml = html;
    if (keep !== null) { const i = app.querySelector<HTMLInputElement>("input.name"); if (i) { i.value = keep; i.focus(); } }
  }
}

/** What this person carries, as small icons in the header. */
function bag(p: ClientPlayer) {
  if (!p.items.length || S?.phase === "lobby") return "";
  return `<div class="bag">${p.items.map((i) => `<span title="${esc(i.name)}">${i.icon}</span>`).join("")}</div>`;
}

function screen(s: ClientState, p: ClientPlayer | undefined): string {
  if (!p) return s.phase === "lobby" ? joinScreen() : rejoinScreen(s);
  if (s.phase === "lobby") return p.roleId && !choosingRole ? lobbyWait(s, p) : roleScreen(s, p);
  if (s.phase === "traits") return !p.trait ? traitScreen(s, p) : !p.packed.length ? itemScreen(s, p) : packedScreen(s, p);
  if (s.phase === "end" || s.current.kind === "end") return endScreen(s, p);
  return storyScreen(s, p);
}

function joinScreen() {
  return `<div class="kicker">Heiligabend</div><h1>Die Reise nach Bethlehem</h1>
    <div class="card"><p class="prompt">Wie heißt du?</p>
    <input class="name" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="Dein Name"></div>
    <button class="btn primary" data-act="join-typed">Mitspielen</button>`;
}

function rejoinScreen(s: ClientState) {
  const humans = s.players.filter((p) => !p.bot);
  return `<h1>Willkommen zurück!</h1><p class="lead">Das Spiel läuft schon. Wer bist du?</p>
    <div class="list">${humans.map((p) => `<button class="btn" data-act="rejoin" data-v="${p.id}">${medallion(p, "small")}${esc(p.name)}</button>`).join("")}</div>`;
}

function roleScreen(s: ClientState, p: ClientPlayer) {
  return `<h1>Wen spielst du?</h1><p class="lead">Hallo ${esc(p.name)}! Such dir eine Figur aus.</p>
    <div class="list">${s.roles.map((r) => {
      const taken = r.takenBy && r.takenBy !== p.id;
      return `<button class="btn ${taken ? "taken" : ""}" ${taken ? "disabled" : ""} data-act="role" data-v="${r.id}">
        ${medallion({ id: r.id, name: r.name, roleId: r.id })}<span>${esc(r.name)}<span class="info">${taken ? `gespielt von ${esc(nameOf(r.takenBy!))}` : esc(r.info)}</span></span></button>`;
    }).join("")}</div>
    <button class="btn ghost" data-act="leave">Das bin nicht ich</button>`;
}

function lobbyWait(s: ClientState, p: ClientPlayer) {
  return `<div class="kicker">Gleich geht es los</div><h1>Du bist ${esc(p.roleName)}</h1>
    <p class="lead">Wenn alle da sind, startet die Geschichte am Fernseher.</p>
    <div class="people">${s.players.map((o) => `<div class="p">${medallion(o)}${esc(o.name)}<small>${esc(o.roleName ?? "…")}</small></div>`).join("")}</div>
    <button class="btn ghost" data-act="role-again">Andere Figur wählen</button>`;
}

function traitCard(t: NonNullable<ClientPlayer["trait"]>, cls = "", act = "") {
  return `<button class="trait ${cls}" ${act ? `data-act="${act}" data-v="${t.id}"` : "disabled"}>
    <h2>${esc(t.name)}</h2><div class="sub">${esc(t.sub)}</div>
    <div class="side good"><i>☀</i><span>${esc(t.good)}</span></div>
    <div class="side bad"><i>☁</i><span>${esc(t.bad)}</span></div></button>`;
}

function traitScreen(s: ClientState, p: ClientPlayer) {
  const taken = new Set(s.players.filter((o) => o.id !== p.id && o.trait).map((o) => o.trait!.id));
  return `<div class="kicker">Deine Persönlichkeit</div><h1>Welche Karte behältst du?</h1>
    <p class="lead">Die gute Seite hilft dir beim Würfeln, die schwache Seite macht es schwerer.</p>
    <div class="traits">${p.hand.filter(Boolean).map((t) => traitCard(t!, taken.has(t!.id) ? "taken" : "", taken.has(t!.id) ? "" : "trait")).join("")}</div>`;
}

function itemScreen(s: ClientState, p: ClientPlayer) {
  return `<div class="kicker">Vor der Reise</div><h1>Was packst du ein?</h1>
    <p class="lead">Such dir ein Ding aus. Jedes gibt es nur einmal, und jedes wird unterwegs gebraucht. Manchmal kann man es auch verschenken.</p>
    <div class="items">${s.items.map((i) => {
      const mine = p.packed.includes(i.id);
      const taken = !!i.takenBy && i.takenBy !== p.id;
      return `<button class="item ${mine ? "mine" : ""} ${taken ? "taken" : ""}" ${taken ? "disabled" : ""} data-act="item" data-v="${i.id}">
        <span class="icon">${i.icon}</span><b>${esc(i.name)}</b><small>${taken ? `hat ${esc(nameOf(i.takenBy!))}` : esc(i.info)}</small></button>`;
    }).join("")}</div>`;
}

function packedScreen(s: ClientState, p: ClientPlayer) {
  const left = s.players.filter((o) => !o.trait || !o.packed.length).map((o) => o.name);
  const items = s.items.filter((i) => p.packed.includes(i.id));
  return `<div class="kicker">Fertig gepackt</div>${traitCard(p.trait!, "mine")}
    <div class="packed">${items.map((i) => `<div class="item mine"><span class="icon">${i.icon}</span><b>${esc(i.name)}</b></div>`).join("")}</div>
    <p class="lead">${left.length ? `Wir warten noch auf ${esc(left.join(", "))}.` : "Gleich geht es los!"}</p>
    <button class="btn ghost" data-act="unpack">Doch etwas anderes einpacken</button>`;
}

function storyScreen(s: ClientState, p: ClientPlayer): string {
  const c = s.current;
  switch (c.kind) {
    case "task": return taskScreen(c, p);
    case "song": {
      // Same verse as on the TV; the helpers turn the page.
      const lyrics = `<div class="card lyrics"><h2>${esc(c.title)}</h2><h3>Strophe ${c.verse + 1} von ${c.verses.length}</h3>${(c.verses[c.verse] ?? []).map(esc).join("<br>")}</div>`;
      if (p.simple) return lyrics;
      return `${lyrics}${c.verse < c.verses.length - 1
        ? `<button class="btn primary" data-act="song-next" data-step="${c.id}">Nächste Strophe</button>
           <button class="btn ghost" data-act="song-done" data-step="${c.id}">Das Lied ist zu Ende</button>`
        : `<button class="btn primary" data-act="song-done" data-step="${c.id}">Das Lied ist zu Ende</button>`}`;
    }
    case "blessing":
      if (c.playerId === p.id) return `<div class="kicker">Dein Segen</div><div class="card blessing-text">${esc(c.text)}</div>${readAloudFooter(c, p)}`;
      return watch(`Ein Segen für ${esc(nameOf(c.playerId))}`, `<div class="caption">${esc(c.text)}</div>${readAloudFooter(c, p)}`);
    case "say": {
      // A player's own sentence: big on their phone, so they can read it out.
      if (c.voice === "player" && c.speakerId === p.id) {
        return `<div class="kicker">Lies laut vor</div><div class="card read-own"><p class="prompt">„${esc(c.text)}“</p></div>${readAloudFooter(c, p)}`;
      }
      return watch("", `<div class="caption"><b>${esc(c.who)}</b>${esc(c.text)}</div>${readAloudFooter(c, p)}`);
    }
    case "verse": return watch("", `<div class="caption"><b>${esc(c.ref)}</b>${esc(c.text)}</div>${readAloudFooter(c, p)}`);
    case "turn":
      if (c.item) return c.actor === p.id ? `<div class="watch"><span class="tv">${c.item.icon}</span><h2>Dein Ding hilft!</h2><p class="lead"><b>${esc(c.item.name)}</b></p><p class="lead">${esc(c.prompt)}</p></div>` : watch(`${c.item.icon} ${esc(c.item.name)} von ${esc(nameOf(c.actor))}`, `<p class="lead">${esc(c.prompt)}</p>`);
      return c.actor === p.id ? `<div class="watch"><span class="tv">⭐</span><h2>Du bist dran!</h2><p class="lead">${esc(c.prompt)}</p></div>` : watch(`${esc(nameOf(c.actor))} ist dran`, `<p class="lead">${esc(c.prompt)}</p>`);
    case "dice": return diceScreen(c, p);
    case "memo": return watch("Schau auf den Fernseher!", `<p class="lead">${esc(c.prompt)}</p>`);
    case "title": return watch(`Kapitel ${c.chapter}: ${esc(c.title)}`, "");
    default: return watch("", "");
  }
}

/** Under a line nobody's voice reads: helpers tap Weiter once it was read aloud. */
function readAloudFooter(c: Extract<Current, { kind: "say" | "verse" | "blessing" }>, p: ClientPlayer) {
  if (!c.readAloud) return "";
  if (p.simple) return "";
  return `<p class="lead small">${c.kind === "say" && c.voice === "player" && c.speakerId !== p.id ? `${esc(nameOf(c.speakerId ?? ""))} liest vor.` : "Bitte laut vorlesen."}</p>
    <button class="btn primary weiter" data-act="spoken" data-step="${c.id}">Weiter ▶</button>`;
}

function diceScreen(c: Extract<Current, { kind: "dice" }>, p: ClientPlayer) {
  const mine = c.actor === p.id;
  const counted = c.roll.mode === "adv" ? Math.max(...c.dice) : c.roll.mode === "dis" ? Math.min(...c.dice) : c.dice[0];
  const keep = c.dice.indexOf(counted);
  const head = c.item
    ? `<span class="icon">${c.item.icon}</span><span class="used">${esc(c.item.name)} eingesetzt</span>`
    : c.dice.map((d, i) => cubeHtml(d, c.dice.length > 1 && i !== keep ? "dim" : "", i * 0.15, i)).join("");
  return `<div class="watch dice-res ${c.success ? "ok" : "no"}"><div class="faces">${head}</div>
    <h2>${c.success ? (mine ? "Geschafft!" : `${esc(nameOf(c.actor))} schafft es!`) : mine ? "Leider nicht!" : "Leider nicht!"}</h2>
    ${c.item ? "" : `<p class="lead">${c.roll.mode === "adv" ? "Der bessere Würfel zählt" : c.roll.mode === "dis" ? "Der schlechtere Würfel zählt" : "Gewürfelt"}: ${counted}${c.roll.bonus ? ` + ${c.roll.bonus} = ${c.value}` : ""}<br>Gebraucht: ${c.roll.need} oder mehr</p>`}</div>`;
}

/** Small menu for whoever runs the evening: pause and undo (not on Mama's and Papa's phones). */
function menuScreen(s: ClientState) {
  return `<div class="kicker">Spielleitung</div><h1>Was möchtest du tun?</h1>
    <div class="list">
      <button class="btn primary" data-act="pause-toggle">${s.paused ? "▶ Weiterspielen" : "⏸ Pause"}</button>
      ${s.phase === "story" || s.phase === "end" ? `<button class="btn" data-act="undo" ${s.canUndo ? "" : "disabled"}>↶ Einen Schritt zurück<span class="info">Die letzte Frage oder Aufgabe kommt noch einmal.</span></button>` : ""}
      <button class="btn ghost" data-act="menu-close">Schließen</button>
    </div>`;
}

function pausedScreen(p: ClientPlayer) {
  return `<div class="watch"><span class="tv">⏸</span><h2>Pause</h2><p class="lead">Wir machen kurz Pause.</p></div>
    ${p.simple ? "" : `<button class="btn primary" data-act="pause-toggle">▶ Weiterspielen</button>`}`;
}

const attemptNote = (c: TaskView) => c.attempt && c.attempt > 1 ? `<div class="kicker">Versuch ${c.attempt} von ${c.attempts ?? 3}</div>` : "";

function watch(title: string, body: string) {
  return `<div class="watch"><span class="tv">📺</span><h2>${title || "Schau zum Fernseher"}</h2></div>${body}`;
}

function waitDone(c: TaskView, text = "Danke!") {
  const missing = c.assignees.filter((id) => !c.done.includes(id)).map(nameOf);
  return `<div class="card done"><div class="check">✓</div><h2>${text}</h2>
    <p class="hint">${missing.length ? `Wir warten noch auf ${esc(missing.join(", "))}.` : "Alle sind fertig."}</p></div>`;
}

const tagged = (o: string, tag?: string) => `${tag ? `<span class="tagx">${esc(tag)}</span>` : ""}${esc(o)}`;

function taskScreen(c: TaskView, p: ClientPlayer): string {
  if (c.control === "secret" && c.secret?.holder === p.id && !c.result) {
    return `${attemptNote(c)}<div class="card secret"><div class="kicker">Nur du weißt es</div><p class="hint">Das Losungswort ist</p>
      <div class="word">${esc(c.secret.word)}</div>
      <p class="hint">Erklär es den anderen, ohne das Wort selbst zu sagen! Zum Beispiel: Wie sieht es aus? Wofür braucht man es?</p></div>`;
  }
  if (c.control === "route" && !c.result) return routeScreen(c, p);
  if (!c.assignees.includes(p.id)) {
    if (c.actor && (c.control === "roll" || c.control === "item" || c.control === "dialogue")) return watch(`${esc(nameOf(c.actor))} ist dran`, `<p class="lead">${esc(c.prompt)}</p>`);
    return watch(c.prompt, "");
  }
  if (c.result) return watch(c.result.success === false ? "Das war noch nichts." : "", "");
  const prompt = `${attemptNote(c)}<div class="card"><p class="prompt">${esc(c.prompt)}</p></div>`;
  switch (c.control) {
    case "sync":
      if (c.done.includes(p.id)) return waitDone(c, "Angezündet!");
      return `${prompt}<p class="lead">Zählt gemeinsam bis drei, dann tippen alle gleichzeitig.</p><div class="big-wrap"><button class="big" data-act="tap" data-step="${c.id}">${esc(c.label ?? "Jetzt!")}</button></div>`;
    case "secret":
      if (c.done.includes(p.id)) return waitDone(c, "Geraten!");
      return `${prompt}<p class="lead">Hör gut zu, was ${esc(nameOf(c.secret?.holder ?? ""))} erklärt:</p>
        <div class="list">${(c.options ?? []).map((o, i) => `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}"><span class="letter">${LETTERS[i]}</span>${esc(o)}</button>`).join("")}</div>`;
    case "tap":
      if (c.done.includes(p.id)) return waitDone(c);
      return `${prompt}<div class="big-wrap"><button class="big" data-act="tap" data-step="${c.id}">${esc(c.label ?? "Los")}</button></div>`;
    case "vote":
      if (c.done.includes(p.id)) return waitDone(c, "Deine Stimme zählt!");
      return `${prompt}<div class="list">${(c.options ?? []).map((o, i) =>
        `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}"><span class="letter">${LETTERS[i]}</span><span>${tagged(o, c.tags?.[i])}</span></button>`).join("")}</div>`;
    case "spotlight":
      if (c.done.includes(p.id)) return waitDone(c, "Deine Stimme zählt!");
      return `${prompt}${c.marks?.some(Boolean) ? `<p class="lead small">▲ hilft · ▼ macht es schwerer</p>` : ""}<div class="list">${(c.people ?? []).map((id, i) => {
        const o = P(id);
        const mark = c.marks?.[i];
        const why = c.why?.[i];
        return `<button class="btn person" data-act="pick" data-step="${c.id}" data-v="${i}">${o ? medallion(o, "small") : ""}<span>${esc(o?.name ?? "")}<span class="info">${esc(o?.roleName ?? "")}${o?.trait ? ` · ${esc(o.trait.name)}` : ""}</span>${why ? `<span class="info why ${mark}">${esc(why)}</span>` : ""}</span></button>`;
      }).join("")}</div>`;
    case "dialogue":
      return `<div class="card"><div class="kicker">Du sprichst mit ${esc(c.character ?? "")}</div><p class="prompt">${esc(c.prompt)}</p></div>
        <p class="lead small">Such dir aus, was du sagst. Dann liest du es laut vor.</p>
        <div class="list">${(c.options ?? []).map((o, i) => `<button class="btn say-opt" data-act="pick" data-step="${c.id}" data-v="${i}"><span>${tagged(`„${o}“`, c.tags?.[i])}</span></button>`).join("")}</div>`;
    case "item":
      return `${prompt}${rollInfo(c)}<p class="lead small">Ein passendes Ding macht es sicher. Dafür ist es dann weg.</p>
        <div class="list">${(c.options ?? []).map((o, i) => `<button class="btn ${i === 0 ? "" : "use"}" data-act="pick" data-step="${c.id}" data-v="${i}">${i === 0 ? "🎲 " : ""}${esc(o)}</button>`).join("")}</div>`;
    case "roll":
      if (c.done.includes(p.id)) return waitDone(c, "Die Würfel rollen …");
      return `${prompt}${rollInfo(c)}<div class="big-wrap"><button class="big roll" data-act="tap" data-step="${c.id}">${cubeHtml(null)}<small>Würfeln</small></button></div>`;
    case "gift":
      if (c.done.includes(p.id)) return waitDone(c, "Wie schön!");
      return `${prompt}<div class="list">${(c.own?.[p.id] ?? []).map((o, i) => `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}">${esc(o)}</button>`).join("")}</div>`;
    case "herd": {
      const h = c.herd!;
      const side = h.guard[p.id] ?? 0;
      const where = h.sides[side] ?? "";
      return `${attemptNote(c)}<div class="card herd-side"><div class="kicker">Du passt auf</div>
          <div class="side"><span class="arrow">${["←", "→", "↑", "↓"][side] ?? ""}</span>${esc(where)}</div></div>
        <div class="big-wrap"><button class="big dog${Date.now() < dogRestUntil ? " rest" : ""}" data-dog="${c.id}" data-rest="${h.restRealMs}">🐕<small>Hund los!</small></button></div>
        <p class="lead">Schau auf den Fernseher! Läuft ein Schaf nach ${esc(where.toLowerCase())}, tipp auf den Hund.</p>`;
    }
    case "beat": {
      const n = c.progress[p.id] ?? 0, need = c.taps ?? 8;
      if (c.limitMs) {
        // Shared goal: everyone keeps tapping until the donkey is over the pass.
        const all = Object.values(c.progress).reduce((a, b) => a + b, 0), goal = need * c.assignees.length;
        return `${prompt}<div class="big-wrap"><button class="big" data-beat="${c.id}">${esc(c.label ?? "Tipp!")}<small>${Math.min(all, goal)} von ${goal}</small></button></div>
          <p class="lead">Alle zusammen! Jeder Tipper zählt.</p>`;
      }
      if (c.done.includes(p.id)) return waitDone(c, "Hü! Geschafft!");
      return `${prompt}<div class="big-wrap"><button class="big" data-beat="${c.id}">${esc(c.label ?? "Tipp!")}<small>${n} von ${need}</small></button></div>
        <div class="pips">${Array.from({ length: need }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</div>`;
    }
    case "route": return routeScreen(c, p);
    case "pass": {
      const chain = c.chain ?? [];
      const holder = chain[chain.length - 1];
      if (holder !== p.id) {
        return chain.includes(p.id)
          ? waitDone(c, "Weitergegeben!")
          : watch(`Die Laterne ist bei ${esc(nameOf(holder))}`, `<p class="lead">Gleich kommt sie vielleicht zu dir.</p>`);
      }
      const open = c.assignees.filter((id) => !chain.includes(id));
      return `<div class="card"><div class="kicker">Du hast die Laterne!</div><p class="prompt">An wen gibst du sie weiter?</p></div>
        <div class="list">${open.map((id) => { const o = P(id)!; return `<button class="btn" data-act="pass" data-step="${c.id}" data-v="${id}">${medallion(o, "small")}${esc(o.name)}</button>`; }).join("")}</div>`;
    }
    case "guess": {
      if (c.done.includes(p.id)) return waitDone(c, `Du sagst ${guesses[c.id] ?? ""}`);
      const v = (guesses[c.id] ??= c.start ?? 10);
      return `${prompt}<div class="card"><div class="stepper">
          <button class="btn" data-act="step" data-step="${c.id}" data-v="-1">−</button><div class="val">${v}</div>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="1">+</button>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="-10">−10</button><div></div>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="10">+10</button></div></div>
        <button class="btn primary" data-act="guess" data-step="${c.id}">Fertig: ${v}</button>`;
    }
  }
}

/** What is needed, and what helps or hinders, in plain words. */
function rollInfo(c: TaskView) {
  if (!c.roll) return "";
  return `<div class="card rollinfo"><b>Gebraucht: ${c.roll.need} oder mehr</b>${c.roll.reasons.map((r) => `<div>${esc(r)}</div>`).join("")}</div>`;
}

function routeScreen(c: TaskView, p: ClientPlayer) {
  const entries = c.entries ?? [];
  const turns = c.turns ?? c.assignees;
  const who = turns[entries.length % turns.length];
  const path = `<div class="path">${(c.route ?? []).map((_, i) => `<i class="${i < entries.length ? "on" : ""}">${i < entries.length ? esc(c.options?.[entries[i]] ?? "") : i + 1}</i>`).join("")}</div>`;
  if (who !== p.id) return `${attemptNote(c)}${watch(`${esc(nameOf(who))} ist dran`, `${path}<p class="lead">Helft mit: Wohin geht es als Nächstes?</p>`)}`;
  return `${attemptNote(c)}<div class="card"><div class="kicker">Du bist dran!</div><p class="prompt">Schritt ${entries.length + 1}: Wohin zeigt der Stern?</p></div>${path}
    <div class="arrows">${(c.options ?? []).map((o, i) => `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}" aria-label="${esc(o)}">${arrowSvg(o)}</button>`).join("")}</div>`;
}

/** A drawn arrow, so it sits exactly in the middle of its button (font arrows sit too low). */
function arrowSvg(o: string) {
  const turn = { "←": -90, "↑": 0, "→": 90 }[o];
  if (turn === undefined) return esc(o);
  return `<svg viewBox="0 0 40 40" width="56" height="56" aria-hidden="true"><g transform="rotate(${turn} 20 20)"><path d="M20 34V8M9 18L20 7l11 11" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
}

function endScreen(s: ClientState, p: ClientPlayer) {
  return `<div class="kicker">Frohe Weihnachten</div><h1>${esc(s.keepsake?.title ?? "Ihr seid angekommen")}</h1>
    <p class="lead">Danke fürs Mitspielen, ${esc(p.name)}!</p>
    <a class="btn primary" href="/story" style="text-decoration:none">Unsere Geschichte lesen</a>`;
}

// ------------------------------------------------------------------ input
function current(): Current | undefined { return S?.current; }

function join() {
  const name = app.querySelector<HTMLInputElement>("input.name")?.value.trim();
  if (name) net.send({ t: "join", name });
}

app.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!b || !S) return;
  const v = b.dataset.v ?? "";
  const step = b.dataset.step ?? "";
  switch (b.dataset.act) {
    case "join-typed": join(); break;
    case "rejoin": net.send({ t: "rejoin", playerId: v }); break;
    case "leave": net.send({ t: "leave" }); break;
    case "role": choosingRole = false; net.send({ t: "role", roleId: v }); break;
    case "role-again": choosingRole = true; render(); break;
    case "trait": net.send({ t: "trait", traitId: v }); break;
    case "item": net.send({ t: "item", itemId: v }); buzz(); break;
    case "unpack": for (const id of self()?.packed ?? []) net.send({ t: "item", itemId: id }); break;
    case "tap": net.send({ t: "answer", stepId: step, value: 1 }); buzz(); break;
    case "pick": net.send({ t: "answer", stepId: step, value: Number(v) }); buzz(); break;
    case "pass": net.send({ t: "answer", stepId: step, value: v }); buzz(); break;
    case "step": {
      const c = current();
      if (c?.kind !== "task") break;
      guesses[step] = Math.min(c.max ?? 99, Math.max(c.min ?? 0, (guesses[step] ?? c.start ?? 10) + Number(v)));
      render();
      break;
    }
    case "guess": net.send({ t: "answer", stepId: step, value: guesses[step] }); buzz(); break;
    case "spoken": net.send({ t: "spoken", stepId: step }); buzz(); break;
    case "song-next": net.send({ t: "continue", stepId: step }); break;
    case "song-done": net.send({ t: "song-end", stepId: step }); break;
    case "menu": menuOpen = true; render(); break;
    case "menu-close": menuOpen = false; render(); break;
    case "pause-toggle": net.send({ t: "pause", on: !S.paused }); menuOpen = false; render(); break;
    case "undo":
      if (confirm("Einen Schritt zurückgehen? Die letzte Frage oder Aufgabe kommt dann noch einmal.")) net.send({ t: "undo" });
      menuOpen = false; render();
      break;
  }
});

// The herding dog: one tap sends it, then it needs a moment to come back (the server agrees).
let dogRestUntil = 0;
app.addEventListener("pointerdown", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-dog]");
  if (!b || Date.now() < dogRestUntil) return;
  e.preventDefault();
  const rest = Math.max(300, Number(b.dataset.rest) || 0);
  dogRestUntil = Date.now() + rest;
  b.classList.add("rest");
  setTimeout(() => b.classList.remove("rest"), rest);
  net.send({ t: "answer", stepId: b.dataset.dog!, value: 1 });
  buzz(30);
});

// Beat taps use pointerdown: faster, and a re-render between down and up cannot swallow them.
app.addEventListener("pointerdown", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-beat]");
  if (!b) return;
  e.preventDefault();
  b.classList.add("hit");
  setTimeout(() => b.classList.remove("hit"), 90);
  net.send({ t: "answer", stepId: b.dataset.beat!, value: 1 });
  buzz(15);
});

app.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.target as HTMLElement).classList.contains("name")) join();
});

function buzz(ms = 25) { navigator.vibrate?.(ms); }

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(msg: string) {
  let el = document.querySelector<HTMLElement>(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; document.body.appendChild(el); }
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el?.remove(), 3500);
}
