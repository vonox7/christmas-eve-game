// HTTP + WebSocket wiring around the engine. Exported as a factory so tests can start a real
// server on a random port and drive it with WebSocket clients.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import { ROLES, roleById, traitById, traitName } from "./content/cast.ts";
import { VERSES } from "./content/bible.ts";
import { CHALLENGES } from "./content/challenges.ts";
import { MOODS } from "./content/moods.ts";
import { Bots } from "./engine/bots.ts";
import { Game, type Snapshot } from "./engine/game.ts";
import { isSimple, type SpokenLine } from "./engine/types.ts";
import { History } from "./history.ts";
import { makeClock, seededRng } from "./engine/util.ts";
import { BLESSINGS, giftLine, NODES, revealLine } from "./story/index.ts";
import { ITEMS, itemById, SONG_GIFT } from "./story/items.ts";
import { nodeLines, resolve, startState } from "./story/rules.ts";
import type { Gendered, TraitId } from "./story/types.ts";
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
  /** Game time scale: 1 = real time. */
  scale?: number;
  bots?: number;
  /** Bots also finish songs and tap Weiter (no TV needed). */
  fakeTv?: boolean;
  seed?: number;
  saveStories?: boolean;
  quiet?: boolean;
  /** Bun dev mode for the pages (hot reload). */
  dev?: boolean;
  /** Text-to-speech renderer (tests inject one with a fake API). */
  voice?: Voice;
  /**
   * Folder for the saved game and the history (state/). Without it nothing is saved
   * (tests, demo). With it, a restarted server continues where the game stopped, paused.
   */
  stateDir?: string;
  /** Render the voices of all story lines in the background at start (default: with stateDir). */
  warmVoices?: boolean;
}

/** What is saved to state/game.json after every step. */
interface SaveFile { v: 2; seed: number; tokens: [string, string][]; game: Snapshot; savedAt: string }

const KINDS: VoiceKind[] = ["narrator", "gabriel", "character", "player"];

type Client = { kind: "tv" | "phone"; token?: string; playerId?: string };

/** Every form of a text: both genders, and {actor} filled in for each role that fits. */
function forms(t: Gendered): string[] {
  const out = new Set<string>();
  for (const role of ROLES) {
    const s = startState([{ id: "x", roleId: role.id, traitId: "joker", items: [] }]);
    s.actor = "x";
    out.add(resolve(t, s));
  }
  return [...out];
}

/**
 * Every line the TV can speak, in story order: the beginning first, so with Gemini's daily
 * limit the first days cover the start of the evening. Introductions (13 cards × 7 roles) come
 * last; the ones of the evening's party are made as soon as the cards are picked.
 */
export function likelyLines(): SpokenLine[] {
  const out: SpokenLine[] = [];
  const add = (text: string, kind: SpokenLine["kind"], who: string, mood?: string) => out.push({ text, kind, who, mood });
  for (const n of NODES) {
    if (n.kind === "title") add(`${n.title}.`, "narrator", "Erzähler", MOODS.title);
    if (n.kind === "verse") add(VERSES[n.verse].text, "narrator", "Erzähler", MOODS.verse);
    for (const l of nodeLines(n)) if (l.voice !== "player") for (const t of forms(l.text)) add(t, l.voice, l.who, l.mood);
    if (n.kind === "challenge") {
      const c = CHALLENGES[n.challenge] as { intro?: string; fail: string[]; rescue: string; success: string[] };
      if (c.intro) add(c.intro, "gabriel", "Gabriel");
      for (const t of [...c.success, ...c.fail, c.rescue]) if (t) add(t, "gabriel", "Gabriel", MOODS.result);
    }
    if (n.kind === "gifts") {
      for (const i of ITEMS) add(giftLine(i.id), "narrator", "Erzähler", MOODS.gift);
      add(SONG_GIFT, "narrator", "Erzähler", MOODS.gift);
    }
    if (n.kind === "blessings") for (const b of Object.values(BLESSINGS)) add(b, "gabriel", "Gabriel", MOODS.blessing);
  }
  for (const r of ROLES) for (const t of Object.keys(BLESSINGS)) add(revealLine(r.id, t), "gabriel", "Gabriel", MOODS.introduction);
  const seen = new Set<string>();
  return out.filter((l) => {
    const k = `${l.kind}|${l.who}|${l.mood ?? ""}|${l.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) return i.address;
  }
  return "localhost";
}

export function createApp(o: AppOptions = {}) {
  const voice = o.voice ?? new Voice();
  const history = new History(o.stateDir && join(o.stateDir, "history.json"));
  const saveFile = o.stateDir && join(o.stateDir, "game.json");
  let savedAt = "";
  const sockets = new Set<ServerWebSocket<Client>>();
  const tokens = new Map<string, string>(); // token -> playerId
  let seed = o.seed ?? Date.now() % 100000;
  let game = undefined as unknown as Game;
  let bots: Bots | undefined;
  let running: Promise<void> | undefined;
  let lastError = "";
  /** The task that just ended stays visible while Gabriel comments on its result. */
  let lastTask: unknown;

  const tvCount = () => [...sockets].filter((s) => s.data.kind === "tv").length;

  /** A fresh game, or (with a snapshot) a saved one rebuilt: after a restart or an undo. */
  function newGame(snapshot?: Snapshot) {
    game?.dispose();
    if (!snapshot) seed++;
    game = new Game({
      clock: makeClock(o.scale ?? 1),
      rng: seededRng(seed),
      history,
      snapshot,
      tvConnected: () => !o.fakeTv && tvCount() > 0,
      onChange: (g) => {
        const c = g.current;
        if (c.kind === "task") lastTask = c;
        else if (c.kind !== "say" && c.kind !== "dice" && c.kind !== "turn") lastTask = undefined;
        bots?.react();
        schedule();
        // Lobby, cards and packing are saved as they happen; the story after every step.
        if (g.phase === "lobby" || g.phase === "traits") saveSoon();
        // The last thing may be packed by a bot, so check for the start on every change.
        if (g.phase === "traits") queueMicrotask(maybeRun);
      },
      onStep: () => save(),
      onLog: (l) => !o.quiet && console.log(`  · ${l}`),
      onUpcoming: (lines) => voice.ahead(lines),
    });
    bots = new Bots(game, { rng: seededRng(seed * 3), autoSong: o.fakeTv });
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
    const data: SaveFile = { v: 2, seed, tokens: [...tokens], game: game.snapshot(), savedAt: new Date().toISOString() };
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
      if (data.v !== 2 || !data.game?.players?.length) return false;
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
    const holders = new Map(game.players.flatMap((p) => p.packed.map((i) => [i, p.id] as const)));
    return {
      t: "state",
      phase: game.phase,
      paused: game.paused,
      current: game.current,
      lastTask: game.current.kind !== "task" ? lastTask ?? null : null,
      chapter: game.phase === "story" || game.phase === "end" ? game.chapter ?? null : null,
      actor: game.phase === "story" ? game.story.actor ?? null : null,
      marks: game.story.marks,
      players: game.orderedPlayers().map((p) => {
        const t = traitById(p.traitId);
        return {
          id: p.id, name: p.name, bot: !!p.bot, connected: p.connected || !!p.bot, simple: isSimple(p.name),
          roleId: p.roleId, roleName: roleById(p.roleId)?.name,
          trait: t ? { ...t, name: traitName(t.id, p.roleId) } : null,
          hand: (p.hand ?? []).map((id) => { const h = traitById(id); return h && { ...h, name: traitName(h.id, p.roleId) }; }),
          packed: p.packed,
          items: p.items.map((id) => { const i = itemById(id)!; return { id, name: i.name, icon: i.icon }; }),
        };
      }),
      roles: game.rolesOnOffer().map((r) => ({ ...r, takenBy: game.players.find((p) => p.roleId === r.id)?.id ?? null })),
      items: game.phase === "traits" ? ITEMS.map((i) => ({ id: i.id, name: i.name, icon: i.icon, info: i.info, takenBy: holders.get(i.id) ?? null })) : [],
      canStart: startProblem(),
      canUndo: game.canUndo,
      keepsake: game.keepsake ?? null,
      voice: voice.enabled,
      address: `http://${lanAddress()}:${server.port}`,
      error: lastError,
      status: {
        step: game.steps, phase: game.phase, current: game.current.kind, saved: savedAt ? savedAt.slice(11, 19) : "",
        node: game.stats.path.at(-1) ?? "", voice: voice.status(),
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
    if (game.phase === "traits" && game.allReady() && !running) {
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
      players: g.orderedPlayers().map((p) => ({ name: p.name, role: roleById(p.roleId)?.name, trait: traitName(p.traitId, p.roleId) })),
      blessings: Object.fromEntries(g.orderedPlayers().filter((p) => g.blessings[p.id]).map((p) => [p.name, g.blessings[p.id]])),
    };
  }

  function handle(ws: ServerWebSocket<Client>, raw: string) {
    let m: Record<string, any>;
    try { m = JSON.parse(raw); } catch { return; }
    const me = ws.data;
    const reply = (error: string) => ws.send(JSON.stringify({ t: "error", error }));
    /** The TV, or a phone of a player who is not on the simple screen. */
    const helper = () => me.kind === "tv" || (!!me.playerId && !game.simple(me.playerId));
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
          const p = game.addPlayer(String(m.name ?? ""));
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
        case "trait": if (me.playerId) game.pickTrait(me.playerId, String(m.traitId)); break;
        case "item": if (me.playerId) { game.pickItem(me.playerId, String(m.itemId)); maybeRun(); } break;
        case "answer": if (me.playerId) game.answer(me.playerId, String(m.stepId), m.value); break;
        case "continue": if (helper()) game.continueSong(String(m.stepId)); break;
        case "verse-back": if (helper()) game.previousVerse(String(m.stepId)); break;
        case "song-end": if (helper()) game.endSong(String(m.stepId)); break;
        // The TV finished a line, or a helper tapped Weiter after someone read it aloud.
        case "spoken": if (helper()) game.spoken(String(m.stepId)); break;
        case "readaloud": if (me.kind === "tv") game.readAloud(String(m.stepId)); break;
        case "start": if (me.kind === "tv") start(); break;
        // Pause and undo also work from the helpers' phones (small menu); not from Mama's and Papa's.
        case "pause": if (helper()) game.setPaused(typeof m.on === "boolean" ? m.on : !game.paused); break;
        case "undo": if (helper()) undo(); break;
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
        return file ? new Response(Bun.file(file), { headers: { "content-type": file.endsWith(".webm") ? "audio/webm" : "audio/wav", "cache-control": "max-age=86400" } }) : new Response("Voice not available.", { status: 502 });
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
    // WebSocket and optional music (public/music/).
    async fetch(req, srv) {
      if (new URL(req.url).pathname === "/ws") {
        return srv.upgrade(req, { data: { kind: "phone" } }) ? undefined : new Response("upgrade failed", { status: 400 });
      }
      const path = decodeURIComponent(new URL(req.url).pathname).replace(/\.\.+/g, "");
      const file = path.startsWith("/music/") || path.startsWith("/emoji/") || path === "/demo.json" ? Bun.file(join(PUBLIC, path)) : null;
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
  if (o.warmVoices ?? !!o.stateDir) voice.warm(likelyLines());
  // The status line shows the voice renderer's progress, which changes without game changes.
  let lastStatus = "";
  const statusTimer = setInterval(() => {
    const s = JSON.stringify(voice.status());
    if (s !== lastStatus) { lastStatus = s; schedule(); }
  }, 2000);
  return {
    server,
    get game() { return game; },
    get running() { return running; },
    voice,
    undo,
    stop: () => { clearInterval(statusTimer); game.dispose(); server.stop(true); },
  };
}
