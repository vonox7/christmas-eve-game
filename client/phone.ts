// The phone: join, pick a role and a personality, then answer with big single taps.
// Everyone looks at the TV; the phone shows only what this person needs right now.
import "@fontsource-variable/fraunces";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import { DEMO, runDemo } from "./demo.ts";
import { connect, esc, medallion, type Connection } from "./net.ts";
import type { ClientPlayer, ClientState, Current, TaskView } from "./types.ts";

const app = document.getElementById("app")!;
const header = document.getElementById("me")!;
let S: ClientState | null = null;
let me: string | null = null;
let typingName = false;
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
const nameOf = (id: string) => S?.players.find((p) => p.id === id)?.name ?? "";
const LETTERS = "ABCDEF";

// ------------------------------------------------------------------ rendering
function render() {
  if (!S) return;
  const p = self();
  header.innerHTML = p
    ? `${medallion(p)}<div class="who"><b>${esc(p.name)}</b><small>${esc(p.roleName ?? "Noch ohne Rolle")}${p.trait ? ` · ${esc(p.trait.name)}` : ""}</small></div>`
    : "";
  const html = (menuOpen && p ? menuScreen(S) : S.paused && p && S.phase === "story" ? pausedScreen(S) : screen(S, p)) + (p && !menuOpen ? `<button class="menu-btn" data-act="menu" aria-label="Menü">⋯</button>` : "");
  if (html !== lastHtml) {
    const focused = document.activeElement as HTMLInputElement | null;
    const keep = focused?.classList.contains("name") ? focused.value : null;
    app.innerHTML = html;
    lastHtml = html;
    if (keep !== null) { const i = app.querySelector<HTMLInputElement>("input.name"); if (i) { i.value = keep; i.focus(); } }
  }
}

function screen(s: ClientState, p: ClientPlayer | undefined): string {
  if (!p) return s.phase === "lobby" ? joinScreen(s) : rejoinScreen(s);
  if (s.phase === "lobby") return p.roleId && !choosingRole ? lobbyWait(s, p) : roleScreen(s, p);
  if (s.phase === "traits") return p.trait ? traitChosen(s, p) : traitScreen(s, p);
  if (s.phase === "end" || s.current.kind === "end") return endScreen(s, p);
  return storyScreen(s, p) + bibleButton(s, p);
}

function joinScreen(s: ClientState) {
  if (typingName || !s.familyNames.length) {
    return `<div class="kicker">Heiligabend</div><h1>Die Reise nach Bethlehem</h1>
      <div class="card"><p class="prompt">Wie heißt du?</p>
      <input class="name" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="Dein Name"></div>
      <button class="btn primary" data-act="join-typed">Mitspielen</button>
      ${s.familyNames.length ? `<button class="btn ghost" data-act="names">Zurück zur Namensliste</button>` : ""}`;
  }
  return `<div class="kicker">Heiligabend</div><h1>Die Reise nach Bethlehem</h1>
    <p class="lead">Wer bist du?</p>
    <div class="list">${s.familyNames.map((n) => `<button class="btn" data-act="join" data-v="${esc(n)}">${esc(n)}</button>`).join("")}</div>
    <button class="btn ghost" data-act="type">Mein Name fehlt</button>`;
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
    <p class="lead">Jede hat eine gute und eine schwache Seite. Gabriel baut beides in die Geschichte ein.</p>
    <div class="traits">${p.hand.filter(Boolean).map((t) => traitCard(t!, taken.has(t!.id) ? "taken" : "", taken.has(t!.id) ? "" : "trait")).join("")}</div>`;
}

function traitChosen(s: ClientState, p: ClientPlayer) {
  const left = s.players.filter((o) => !o.trait).map((o) => o.name);
  return `<div class="kicker">Gewählt</div>${traitCard(p.trait!, "mine")}
    <p class="lead">${left.length ? `Wir warten noch auf ${esc(left.join(", "))}.` : "Gleich geht es los!"}</p>`;
}

function storyScreen(s: ClientState, p: ClientPlayer): string {
  const c = s.current;
  switch (c.kind) {
    case "task": return taskScreen(c, p);
    case "listen":
      if (c.speaker === p.id) {
        // The microphone only opens after this button: nobody gets recorded by surprise.
        if (c.mic) {
          return `<div class="card speak"><div class="kicker">Ich höre zu</div>
            <div class="mic live">🎙</div><p class="prompt">Sprich jetzt laut zum Laptop.</p>
            <div class="heard">${c.partial ? `„${esc(c.partial)}“` : "…"}</div></div>
            <button class="btn ghost" data-act="mic-off" data-step="${c.id}">Abbrechen</button>`;
        }
        return `<div class="card speak"><div class="kicker">Du bist dran!</div><p class="prompt">${esc(c.prompt)}</p></div>
          <div class="big-wrap"><button class="big mic-btn" data-act="mic-on" data-step="${c.id}">🎙<small>Jetzt sprechen</small></button></div>
          <p class="lead">Oder eine Antwort antippen:</p>
          <div class="list">${c.suggestions.map((t) => `<button class="btn" data-act="suggest" data-step="${c.id}" data-v="${esc(t)}">${esc(t)}</button>`).join("")}</div>`;
      }
      return watch(`${esc(nameOf(c.speaker))} ist dran.`, c.mic && c.partial ? `<div class="caption">„${esc(c.partial)}“</div>` : `<p class="lead">${esc(c.prompt)}</p>`);
    case "song":
      // Same verse as on the TV; anyone can turn the page.
      return `<div class="card lyrics"><h2>${esc(c.title)}</h2><h3>Strophe ${c.verse + 1} von ${c.verses.length}</h3>${(c.verses[c.verse] ?? []).map(esc).join("<br>")}</div>
        ${c.verse < c.verses.length - 1
          ? `<button class="btn primary" data-act="song-next" data-step="${c.id}">Nächste Strophe</button>
             <button class="btn ghost" data-act="song-done" data-step="${c.id}">Das Lied ist zu Ende</button>`
          : `<button class="btn primary" data-act="song-done" data-step="${c.id}">Das Lied ist zu Ende</button>`}`;
    case "blessing":
      if (c.playerId === p.id) return `<div class="kicker">Dein Segen</div><div class="card blessing-text">${esc(c.text)}</div>`;
      return watch(`Ein Segen für ${esc(nameOf(c.playerId))}`, esc(c.text));
    case "say": return watch("", `${c.quote ? `<div class="caption quote"><b>${c.quote.misheard ? "Gabriel hat verstanden" : esc(nameOf(c.quote.speakerId))}</b>„${esc(c.quote.text)}“</div>` : ""}<div class="caption"><b>${esc(c.who)}</b>${esc(c.text)}</div>`);
    case "memo": return watch("Schau auf den Fernseher!", `<p class="lead">${esc(c.prompt)}</p>`);
    case "verse": return watch("", `<div class="caption"><b>${esc(c.ref)}</b>${esc(c.text)}</div>`);
    case "title": return watch(`Station ${c.chapter}: ${esc(c.title)}`, "");
    case "mishear": return watch("Gabriel hat sich verhört!", `<div class="caption"><b>Gabriel versteht</b>„${esc(c.heard)}“</div>`);
    case "thinking": return watch(esc(c.text), "");
    default: return watch("", "");
  }
}

/** Small menu for whoever runs the evening: pause and undo, reachable from every phone. */
function menuScreen(s: ClientState) {
  return `<div class="kicker">Spielleitung</div><h1>Was möchtest du tun?</h1>
    <div class="list">
      <button class="btn primary" data-act="pause-toggle">${s.paused ? "▶ Weiterspielen" : "⏸ Pause"}</button>
      ${s.phase === "story" || s.phase === "end" ? `<button class="btn" data-act="undo" ${s.canUndo ? "" : "disabled"}>↶ Einen Schritt zurück<span class="info">Die letzte Frage oder Aufgabe kommt noch einmal.</span></button>` : ""}
      <button class="btn ghost" data-act="menu-close">Schließen</button>
    </div>`;
}

function pausedScreen(_s: ClientState) {
  return `<div class="watch"><span class="tv">⏸</span><h2>Pause</h2><p class="lead">Wir machen kurz Pause.</p></div>
    <button class="btn primary" data-act="pause-toggle">▶ Weiterspielen</button>`;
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

function taskScreen(c: TaskView, p: ClientPlayer): string {
  if (c.control === "secret" && c.secret?.holder === p.id && !c.result) {
    return `${attemptNote(c)}<div class="card secret"><div class="kicker">Nur du weißt es</div><p class="hint">Das Losungswort ist</p>
      <div class="word">${esc(c.secret.word)}</div>
      <p class="hint">Erklär es den anderen, ohne das Wort selbst zu sagen! Zum Beispiel: Wie sieht es aus? Wofür braucht man es?</p></div>`;
  }
  if (c.control === "route" && !c.result) return routeScreen(c, p);
  if (!c.assignees.includes(p.id)) return watch(c.prompt, "");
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
    case "vote": case "pack":
      if (c.done.includes(p.id)) return waitDone(c, c.control === "pack" ? "Eingepackt!" : "Deine Stimme zählt!");
      return `${prompt}<div class="${c.control === "pack" ? "grid2" : "list"}">${(c.options ?? []).map((o, i) =>
        `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}">${c.control === "vote" ? `<span class="letter">${LETTERS[i]}</span>` : ""}${esc(o)}</button>`).join("")}</div>`;
    case "find": {
      const clues = c.clues?.[p.id] ?? [];
      const hints = clues.length ? `<div class="card clues"><div class="kicker">Dein Hinweis</div>${clues.map((h) => `<p class="prompt">${esc(h)}</p>`).join("")}<p class="hint">Lies ihn laut vor!</p></div>` : "";
      if (c.done.includes(p.id)) return `${hints}${waitDone(c, "Gut geschaut!")}`;
      return `${attemptNote(c)}${hints}<p class="lead">Wo versteckt sich das Schaf? Einigt euch und tippt die Nummer.</p>
        <div class="num6">${(c.options ?? []).map((_, i) => `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}">${i + 1}</button>`).join("")}</div>`;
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
        <div class="list">${open.map((id) => { const o = S!.players.find((x) => x.id === id)!; return `<button class="btn" data-act="pass" data-step="${c.id}" data-v="${id}">${medallion(o, "small")}${esc(o.name)}</button>`; }).join("")}</div>`;
    }
    case "guess": {
      if (c.done.includes(p.id)) return waitDone(c, `Du sagst ${guesses[c.id] ?? ""}`);
      const v = (guesses[c.id] ??= c.start ?? 10);
      return `${prompt}<div class="card"><div class="stepper">
          <button class="btn" data-act="step" data-step="${c.id}" data-v="-1">−</button><div class="val">${v}</div>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="1">+</button>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="-5">−5</button><div></div>
          <button class="btn" data-act="step" data-step="${c.id}" data-v="5">+5</button></div></div>
        <button class="btn primary" data-act="guess" data-step="${c.id}">Fertig: ${v}</button>`;
    }
  }
}

function routeScreen(c: TaskView, p: ClientPlayer) {
  const entries = c.entries ?? [];
  const turns = c.turns ?? c.assignees;
  const who = turns[entries.length % turns.length];
  const path = `<div class="path">${(c.route ?? []).map((_, i) => `<i class="${i < entries.length ? "on" : ""}">${i < entries.length ? esc(c.options?.[entries[i]] ?? "") : i + 1}</i>`).join("")}</div>`;
  if (who !== p.id) return `${attemptNote(c)}${watch(`${esc(nameOf(who))} ist dran`, `${path}<p class="lead">Helft mit: Wohin geht es als Nächstes?</p>`)}`;
  return `${attemptNote(c)}<div class="card"><div class="kicker">Du bist dran!</div><p class="prompt">Schritt ${entries.length + 1}: Wohin zeigt der Stern?</p></div>${path}
    <div class="arrows">${(c.options ?? []).map((o, i) => `<button class="btn" data-act="pick" data-step="${c.id}" data-v="${i}">${esc(o)}</button>`).join("")}</div>`;
}

function bibleButton(s: ClientState, p: ClientPlayer) {
  if (p.trait?.id !== "bible" || s.bibleLeft <= 0 || s.phase !== "story") return "";
  return `<button class="bible" data-act="bible">„So steht's aber nicht geschrieben!“<small>noch ${s.bibleLeft}× möglich</small></button>`;
}

function endScreen(s: ClientState, p: ClientPlayer) {
  return `<div class="kicker">Frohe Weihnachten</div><h1>${esc(s.keepsake?.title ?? "Ihr seid angekommen")}</h1>
    <p class="lead">Danke fürs Mitspielen, ${esc(p.name)}!</p>
    <a class="btn primary" href="/story" style="text-decoration:none">Unsere Geschichte lesen</a>`;
}

// ------------------------------------------------------------------ input
function current(): Current | undefined { return S?.current; }

app.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!b || !S) return;
  const v = b.dataset.v ?? "";
  const step = b.dataset.step ?? "";
  switch (b.dataset.act) {
    case "join": net.send({ t: "join", name: v }); break;
    case "type": typingName = true; lastHtml = ""; render(); app.querySelector<HTMLInputElement>("input.name")?.focus(); break;
    case "names": typingName = false; lastHtml = ""; render(); break;
    case "join-typed": {
      const name = app.querySelector<HTMLInputElement>("input.name")?.value.trim();
      if (name) net.send({ t: "join", name });
      break;
    }
    case "rejoin": net.send({ t: "rejoin", playerId: v }); break;
    case "leave": net.send({ t: "leave" }); break;
    case "role": choosingRole = false; net.send({ t: "role", roleId: v }); break;
    case "role-again": choosingRole = true; render(); break;
    case "trait": net.send({ t: "trait", traitId: v }); break;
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
    case "suggest": net.send({ t: "suggest", stepId: step, text: v }); buzz(); break;
    case "song-next": net.send({ t: "continue", stepId: step }); break;
    case "song-done": net.send({ t: "song-end", stepId: step }); break;
    case "bible": net.send({ t: "bible" }); buzz(); break;
    case "mic-on": net.send({ t: "mic", stepId: step, on: true }); buzz(); break;
    case "mic-off": net.send({ t: "mic", stepId: step, on: false }); break;
    case "menu": menuOpen = true; render(); break;
    case "menu-close": menuOpen = false; render(); break;
    case "pause-toggle": net.send({ t: "pause", on: !S.paused }); menuOpen = false; render(); break;
    case "undo":
      if (confirm("Einen Schritt zurückgehen? Die letzte Frage oder Aufgabe kommt dann noch einmal.")) net.send({ t: "undo" });
      menuOpen = false; render();
      break;
  }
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
  if (e.key === "Enter" && (e.target as HTMLElement).classList.contains("name")) {
    const name = (e.target as HTMLInputElement).value.trim();
    if (name) net.send({ t: "join", name });
  }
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
