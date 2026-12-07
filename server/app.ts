// HTTP + WebSocket wiring around the engine. Exported as a factory so tests can start a real
// server on a random port and drive it with WebSocket clients.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import { roleById, traitById } from "./content/cast.ts";
import { STATION_IDS, STATION_TITLES } from "./content/scripts.ts";
import { Bots } from "./engine/bots.ts";
import { fixedLines, Game, scriptLines, type FamilyConfig, type Snapshot } from "./engine/game.ts";
import { hasPlaceholder, render } from "./engine/template.ts";
import type { Narrator, SpokenLine } from "./engine/types.ts";
import { History, textKey } from "./history.ts";
import { makeClock, seededRng } from "./engine/util.ts";
import { ClaudeNarrator } from "./narrator/claude.ts";
import { OfflineNarrator, preparedScripts } from "./narrator/offline.ts";
import { storyPage, type StoryData } from "./story-page.ts";
import { castFor, SAMPLES, Voice } from "./voice.ts";
import type { Voice as VoiceKind } from "./engine/types.ts";
import tvPage from "../client/tv.html";
import phonePage from "../client/phone.html";
import voicesPage from "../client/voices.html";

const ROOT = join(import.meta.dir, "..");
const PUBLIC = join(ROOT, "public");

export interface AppOptions {
  port?: number;
  narrator?: "claude" | "offline";
  /** Game time scale: 1 = real time. */
  scale?: number;
  bots?: number;
  /** Bots also "speak" for humans and finish songs (no TV microphone needed). */
  fakeTv?: boolean;
  seed?: number;
  config?: FamilyConfig;
  saveStories?: boolean;
  quiet?: boolean;
  /** Bun dev mode for the pages (hot reload). */
  dev?: boolean;
  /** Text-to-speech renderer (tests inject one with a fake API). */
  voice?: Voice;
  /**
   * Folder for the saved game and the joke history (state/). Without it nothing is saved
   * (tests, demo). With it, a restarted server continues where the game stopped, paused.
   */
  stateDir?: string;
  /** Render the voices of all prepared lines in the background at start (default: with stateDir). */
  warmVoices?: boolean;
}

/** What is saved to state/game.json after every step. */
interface SaveFile { v: 1; seed: number; tokens: [string, string][]; game: Snapshot; savedAt: string }

const KINDS: VoiceKind[] = ["narrator", "gabriel", "character", "player"];

type Client = { kind: "tv" | "phone"; token?: string; playerId?: string };

export function loadConfig(): FamilyConfig {
  const file = join(ROOT, "family.json");
  if (!existsSync(file)) return { players: [], memories: [], notes: "" };
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return {
    players: (raw.players ?? []).filter((s: { name?: string }) => s.name?.trim()).map((s: { name: string; photo?: string }) => ({ name: s.name.trim(), photo: s.photo || undefined })),
    memories: raw.memories ?? [],
    notes: raw.notes ?? "",
  };
}

/**
 * Lines likely in any evening: the fixed texts and every prepared station, the variant the next
 * evening will most likely get first. Rendered in the background once; they stay in cache/voices/.
 */
export function likelyLines(history: History): SpokenLine[] {
  // Gemini makes only so many lines a day: first the fixed texts, then the version of every
  // station the next evening will use (the least used one), then the others.
  const lines: SpokenLine[] = [...fixedLines()];
  const later: SpokenLine[] = [];
  for (const id of STATION_IDS) {
    const used = history.list(`station:${id}`);
    const scripts = preparedScripts(id).sort((a, b) => used.indexOf(textKey(a.intro)) - used.indexOf(textKey(b.intro)));
    scripts.forEach((sc, i) => (i === 0 ? lines : later).push(...scriptLines(sc as Record<string, unknown>)));
  }
  lines.push(...later);
  return lines.map((l) => ({ ...l, text: render(l.text, []) })).filter((l) => !hasPlaceholder(l.text));
}

export function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) return i.address;
  }
  return "localhost";
}

export function createApp(o: AppOptions = {}) {
  const config = o.config ?? loadConfig();
  const voice = o.voice ?? new Voice();
  const history = new History(o.stateDir && join(o.stateDir, "history.json"));
  const saveFile = o.stateDir && join(o.stateDir, "game.json");
  let savedAt = "";
  const sockets = new Set<ServerWebSocket<Client>>();
  const tokens = new Map<string, string>(); // token -> playerId
  let seed = o.seed ?? Date.now() % 100000;
  let game = undefined as unknown as Game;
  let bots: Bots | undefined;
  let narrator = undefined as unknown as Narrator;
  let running: Promise<void> | undefined;
  let lastError = "";
  /** The task that just ended stays visible while Gabriel comments on its result. */
  let lastTask: unknown;

  const tvCount = () => [...sockets].filter((s) => s.data.kind === "tv").length;

  /** A fresh game, or (with a snapshot) a saved one rebuilt: after a restart or an undo. */
  function newGame(snapshot?: Snapshot) {
    game?.dispose();
    if (!snapshot) {
      seed++;
      narrator = o.narrator === "offline" ? new OfflineNarrator(seededRng(seed * 7), history) : new ClaudeNarrator({ rng: seededRng(seed * 7), history });
    }
    narrator ??= o.narrator === "offline" ? new OfflineNarrator(seededRng(seed * 7), history) : new ClaudeNarrator({ rng: seededRng(seed * 7), history });
    game = new Game({
      narrator,
      clock: makeClock(o.scale ?? 1),
      rng: seededRng(seed),
      config,
      history,
      snapshot,
      tvConnected: () => !o.fakeTv && tvCount() > 0,
      onChange: (g) => {
        const c = g.current;
        if (c.kind === "task") lastTask = c;
        else if (c.kind !== "say" && c.kind !== "thinking") lastTask = undefined;
        bots?.react();
        schedule();
        // Lobby and card choices are saved as they happen; the story after every step.
        if (g.phase === "lobby" || g.phase === "traits") saveSoon();
        // The last card may be picked by a bot, so check for the start on every change.
        if (g.phase === "traits") queueMicrotask(maybeRun);
      },
      onStep: () => save(),
      onLog: (l) => !o.quiet && console.log(`  · ${l}`),
      onUpcoming: (lines) => voice.ahead(lines),
    });
    bots = new Bots(game, { rng: seededRng(seed * 3), speakForEveryone: o.fakeTv, autoSong: o.fakeTv, bibleRate: 0.05 });
    running = undefined;
    lastError = "";
    lastTask = undefined;
    if (!snapshot) {
      tokens.clear();
      for (let i = 0; i < (o.bots ?? 0); i++) game.addPlayer(`Testspieler ${i + 1}`, { bot: true });
      save();
    }
    schedule();
  }

  // ---------------------------------------------------------------- saving, resuming, undo

  function save() {
    if (!saveFile) return;
    const data: SaveFile = { v: 1, seed, tokens: [...tokens], game: game.snapshot(), savedAt: new Date().toISOString() };
    mkdirSync(o.stateDir!, { recursive: true });
    writeFileSync(`${saveFile}.tmp`, JSON.stringify(data));
    renameSync(`${saveFile}.tmp`, saveFile);
    savedAt = data.savedAt;
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  }

  /** Continues a saved game after a server restart. Paused, so everyone can get ready first. */
  function resume(): boolean {
    if (!saveFile || !existsSync(saveFile)) return false;
    try {
      const data = JSON.parse(readFileSync(saveFile, "utf8")) as SaveFile;
      if (data.v !== 1 || !data.game?.players?.length) return false;
      seed = data.seed;
      for (const [t, id] of data.tokens) tokens.set(t, id);
      newGame(data.game);
      if (data.game.phase === "story") game.paused = true;
      if (!o.quiet) console.log(`  Saved game found (${data.game.players.length} players, ${data.game.journal.length} steps, ${data.savedAt}). It continues paused: press Space on the TV.\n`);
      maybeRun();
      return true;
    } catch (e) {
      console.warn(`  Saved game could not be loaded, starting fresh: ${e instanceof Error ? e.message : e}`);
      return false;
    }
  }

  /** Back to the last moment someone answered: that question is asked again. */
  function undo() {
    if (game.phase !== "story" && game.phase !== "end") return;
    const snap = game.snapshot();
    const at = Game.undoIndex(snap.journal);
    if (at < 0) return;
    if (!o.quiet) console.log(`  ↶ undo: back to step ${at + 1} (${snap.journal[at].k})`);
    snap.journal = snap.journal.slice(0, at);
    snap.phase = "story";
    const wasPaused = game.paused;
    newGame(snap);
    // Whoever paused to go back gets time to get ready again.
    if (wasPaused) game.paused = true;
    save();
    maybeRun();
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const msg = JSON.stringify(view());
      for (const s of sockets) s.send(msg);
    });
  }

  function view() {
    const st = STATION_IDS[game.stationIndex];
    const taken = new Set(game.players.map((p) => p.name));
    return {
      t: "state",
      phase: game.phase,
      paused: game.paused,
      current: game.current,
      lastTask: game.current.kind !== "task" ? lastTask ?? null : null,
      station: st ? { id: st, index: game.stationIndex, ...STATION_TITLES[st] } : null,
      players: game.players.map((p) => ({
        id: p.id, name: p.name, photo: p.photo, bot: !!p.bot, connected: p.connected || !!p.bot, item: p.item,
        roleId: p.roleId, roleName: roleById(p.roleId)?.name,
        trait: traitById(p.traitId) ?? null,
        hand: (p.hand ?? []).map((id) => traitById(id)),
      })),
      roles: game.rolesOnOffer().map((r) => ({ ...r, takenBy: game.players.find((p) => p.roleId === r.id)?.id ?? null })),
      familyNames: config.players.filter((p) => !taken.has(p.name)).map((p) => p.name),
      canStart: startProblem(),
      bibleLeft: game.bibleAvailable,
      canUndo: game.canUndo,
      keepsake: game.keepsake ?? null,
      narrator: narrator.name,
      voice: voice.enabled,
      address: `http://${lanAddress()}:${server.port}`,
      error: lastError,
      status: {
        step: game.steps, phase: game.phase, current: game.current.kind, saved: savedAt ? savedAt.slice(11, 19) : "",
        narrator: narrator.name, voice: voice.status(),
      },
    };
  }

  /** Why the TV cannot start yet; roles still missing are handed out at the start. */
  function startProblem(): string | null {
    if (game.phase !== "lobby") return null;
    if (game.players.length < 2) return "Es braucht mindestens 2 Mitspieler.";
    const roleless = game.players.filter((p) => !p.roleId).length;
    const missing = ["mary", "joseph"].filter((r) => !game.players.some((p) => p.roleId === r));
    return missing.length > roleless ? "Maria und Josef müssen dabei sein." : null;
  }

  function start() {
    // Whoever has no role yet (bots, or someone who did not choose) gets the next free one.
    for (const b of game.players.filter((p) => !p.roleId)) {
      const free = game.rolesOnOffer().find((r) => !game.players.some((p) => p.roleId === r.id));
      if (free) game.setRole(b.id, free.id);
    }
    game.startTraits();
  }

  function maybeRun() {
    if (game.phase === "traits" && game.allTraitsPicked() && !running) {
      const g = game;
      running = g.run().then(() => {
        if (g === game && o.saveStories !== false && g.keepsake) saveStory(g);
      }).catch((e) => {
        // The TV shows a plain sentence; the details go to the laptop's terminal.
        lastError = "Hoppla, da ist etwas hängen geblieben. Bitte ein neues Spiel starten.";
        console.error("Game error:", e);
        schedule();
      });
    }
  }

  function saveStory(g: Game) {
    const dir = join(ROOT, "stories");
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toLocaleString("sv-SE").replace(/[: ]/g, "-");
    const data = storyData(g);
    writeFileSync(join(dir, `${stamp}.json`), JSON.stringify(data, null, 2));
    writeFileSync(join(dir, `${stamp}.html`), storyPage(data));
  }

  function storyData(g: Game): StoryData {
    return {
      title: g.keepsake!.title,
      story: g.keepsake!.story,
      players: g.orderedPlayers().map((p) => ({ name: p.name, role: roleById(p.roleId)?.name, trait: traitById(p.traitId)?.name })),
      blessings: Object.fromEntries(g.orderedPlayers().filter((p) => g.blessings[p.id]).map((p) => [p.name, g.blessings[p.id]])),
      mishears: g.keptMishears,
    };
  }

  function handle(ws: ServerWebSocket<Client>, raw: string) {
    let m: Record<string, any>;
    try { m = JSON.parse(raw); } catch { return; }
    const me = ws.data;
    const reply = (error: string) => ws.send(JSON.stringify({ t: "error", error }));
    try {
      switch (m.t) {
        case "hello": {
          me.kind = m.as === "tv" ? "tv" : "phone";
          if (me.kind === "phone" && m.token && tokens.has(m.token)) {
            me.token = m.token;
            me.playerId = tokens.get(m.token);
            game.setConnected(me.playerId!, true);
            ws.send(JSON.stringify({ t: "you", playerId: me.playerId }));
          }
          ws.send(JSON.stringify(view()));
          break;
        }
        case "join": {
          const fam = config.players.find((p) => p.name === m.name);
          const p = game.addPlayer(String(m.name ?? ""), { photo: fam?.photo });
          me.token = crypto.randomUUID();
          me.playerId = p.id;
          tokens.set(me.token, p.id);
          ws.send(JSON.stringify({ t: "you", playerId: p.id, token: me.token }));
          break;
        }
        case "rejoin": {
          const p = game.player(String(m.playerId));
          if (p.bot) return reply("Das ist ein Testspieler.");
          for (const [t, id] of tokens) if (id === p.id) tokens.delete(t);
          me.token = crypto.randomUUID();
          me.playerId = p.id;
          tokens.set(me.token, p.id);
          game.setConnected(p.id, true);
          ws.send(JSON.stringify({ t: "you", playerId: p.id, token: me.token }));
          break;
        }
        case "leave":
          if (me.playerId && game.phase === "lobby") game.removePlayer(me.playerId);
          me.playerId = undefined;
          ws.send(JSON.stringify({ t: "you", playerId: null }));
          break;
        case "role": if (me.playerId) game.setRole(me.playerId, String(m.roleId)); break;
        case "trait": if (me.playerId) { game.pickTrait(me.playerId, String(m.traitId)); maybeRun(); } break;
        case "answer": if (me.playerId) game.answer(me.playerId, String(m.stepId), m.value); break;
        case "suggest": if (me.playerId) game.suggest(me.playerId, String(m.stepId), String(m.text)); break;
        case "bible": if (me.playerId) game.bible(me.playerId); break;
        case "mic": game.mic(String(m.stepId), !!m.on, me.kind === "tv" ? undefined : me.playerId ?? "-"); break;
        case "continue": game.continueSong(String(m.stepId)); break;
        case "verse-back": game.previousVerse(String(m.stepId)); break;
        case "song-end": game.endSong(String(m.stepId)); break;
        // TV and game master
        case "spoken": game.spoken(String(m.stepId)); break;
        case "partial": game.partial(String(m.stepId), String(m.text ?? "")); break;
        case "heard": game.heard(String(m.stepId), String(m.text ?? "")); break;
        case "start": if (me.kind === "tv") start(); break;
        // Pause and undo also work from any phone that is part of the game (small menu).
        case "pause": if (me.kind === "tv" || me.playerId) game.setPaused(typeof m.on === "boolean" ? m.on : !game.paused); break;
        case "undo": if (me.kind === "tv" || me.playerId) undo(); break;
        case "skip": if (me.kind === "tv") game.skip(); break;
        case "reset": if (me.kind === "tv") newGame(); break;
      }
    } catch (e) {
      reply(e instanceof Error ? e.message : String(e));
    }
    maybeRun();
    schedule();
  }

  const server = Bun.serve<Client>({
    port: o.port ?? 3000,
    hostname: "0.0.0.0",
    development: o.dev ?? false,
    // The pages are bundled by Bun from client/*.html and their TypeScript.
    routes: {
      "/": phonePage,
      "/tv": tvPage,
      // The TV asks for each line's audio here; cached lines come straight from disk.
      "/speak": async (req: Request) => {
        const q = new URL(req.url).searchParams;
        const kind = KINDS.includes(q.get("kind") as VoiceKind) ? (q.get("kind") as VoiceKind) : "narrator";
        const text = q.get("text") ?? "";
        if (!voice.enabled) return new Response("No voice engine available (run: bun run check-keys).", { status: 503 });
        if (!text.trim()) return new Response("No text.", { status: 400 });
        const file = await voice.get({ text, kind, who: q.get("who") ?? "", mood: q.get("mood") ?? undefined });
        return file ? new Response(Bun.file(file), { headers: { "content-type": "audio/wav", "cache-control": "max-age=86400" } }) : new Response("Voice not available.", { status: 502 });
      },
      // Voice showcase: every speaker with voice, style and a sample line.
      "/voices": voicesPage,
      "/voices.json": () => Response.json({
        enabled: voice.enabled, engine: voice.engine, label: voice.label,
        samples: SAMPLES.map((x) => {
          if (voice.engine === "gemini") return { ...x, ...castFor(x.kind, x.who, x.mood) };
          const c = voice.macCast(x);
          return { ...x, voice: c.voice, style: `Tempo ${c.rate} Wörter pro Minute` };
        }),
      }),
      "/story": () => {
        if (!game.keepsake) return new Response("Die Geschichte entsteht gerade noch.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
        return new Response(storyPage(storyData(game)), { headers: { "content-type": "text/html; charset=utf-8" } });
      },
    },
    // WebSocket, family photos (photos/) and optional music (public/music/).
    async fetch(req, srv) {
      if (new URL(req.url).pathname === "/ws") {
        return srv.upgrade(req, { data: { kind: "phone" } }) ? undefined : new Response("upgrade failed", { status: 400 });
      }
      const path = decodeURIComponent(new URL(req.url).pathname).replace(/\.\.+/g, "");
      const file = path.startsWith("/photos/") ? Bun.file(join(ROOT, path)) : path.startsWith("/music/") || path === "/demo.json" ? Bun.file(join(PUBLIC, path)) : null;
      return file && (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
    },
    websocket: {
      open(ws) { sockets.add(ws); },
      message(ws, msg) { handle(ws, String(msg)); },
      close(ws) {
        sockets.delete(ws);
        if (ws.data.playerId) {
          const still = [...sockets].some((s) => s.data.playerId === ws.data.playerId);
          if (!still) game.setConnected(ws.data.playerId, false);
        }
        schedule();
      },
    },
  });

  if (!resume()) newGame();
  if (o.warmVoices ?? !!o.stateDir) voice.warm(likelyLines(history));
  // The status line shows the voice renderer's progress, which changes without game changes.
  let lastStatus = "";
  const statusTimer = setInterval(() => {
    const s = JSON.stringify(voice.status());
    if (s !== lastStatus) { lastStatus = s; schedule(); }
  }, 2000);
  return {
    server,
    get game() { return game; },
    get narrator() { return narrator; },
    get running() { return running; },
    voice,
    undo,
    stop: () => { clearInterval(statusTimer); game.dispose(); server.stop(true); },
  };
}
