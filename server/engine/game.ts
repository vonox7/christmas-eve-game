// The game engine. Network-free: inputs arrive as method calls, state leaves through onChange.
// Story steps are written as plain async code using the primitives below (say, task, listen …),
// which makes stations easy to read and lets tests run whole games in milliseconds.
import { HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, roleById, rolesFor, TRAITS, traitById } from "../content/cast.ts";
import { SONGS, VERSES } from "../content/bible.ts";
import { LINES, STATION_IDS, STATION_TITLES, type StationId, type StationScript } from "../content/scripts.ts";
import { characterOf, hasPlaceholder, render } from "./template.ts";
import { MOODS } from "../content/moods.ts";
import type { Current, Keepsake, Narrator, Player, SpokenLine, StoryContext, TaskSpec, TaskView, Voice } from "./types.ts";
import { pick, shuffle, speechMs, type Clock, type Rng } from "./util.ts";
import { STATIONS } from "./stations.ts";

export interface FamilyConfig {
  players: { name: string; photo?: string }[];
  memories: string[];
  notes: string;
}

export interface GameOptions {
  narrator: Narrator;
  clock: Clock;
  rng: Rng;
  config?: FamilyConfig;
  /** Whether a TV is connected that acknowledges spoken text. */
  tvConnected?: () => boolean;
  onChange?: (game: Game) => void;
  onLog?: (line: string) => void;
  /** Lines that will probably be read aloud soon (voices are rendered ahead). */
  onUpcoming?: (lines: SpokenLine[]) => void;
}

/**
 * Claude's moods for a station script ("moods": field name or option label → mood),
 * keyed by the text they belong to.
 */
export function scriptMoods(script: Record<string, unknown>): Map<string, string> {
  const s = script as Record<string, any>;
  const out = new Map<string, string>();
  for (const m of Array.isArray(s.moods) ? s.moods : []) {
    const field = String(m?.field ?? "").trim(), mood = String(m?.mood ?? "").trim();
    if (!field || !mood) continue;
    if (typeof s[field] === "string") out.set(s[field], mood);
    else if (s[field]?.greeting) out.set(s[field].greeting, mood);
    for (const k of ["ways_to_say", "solutions", "routes"]) for (const o of s[k] ?? []) if (o?.label === field && o.outcome) out.set(o.outcome, mood);
  }
  return out;
}

/** Who reads which field of a station script. Prompts are shown, not read. */
function scriptLines(script: Record<string, unknown>): SpokenLine[] {
  const out: SpokenLine[] = [];
  const s = script as Record<string, any>;
  const moods = scriptMoods(script);
  const line = (text: string, kind: Voice, who: string) => out.push({ text, kind, who, mood: moods.get(text) });
  for (const k of ["intro", "obstacle", "choir_text", "lantern_text", "closing"]) if (typeof s[k] === "string") line(s[k], "narrator", "Erzähler");
  for (const k of ["gabriel_entrance", "angel_entrance"]) if (typeof s[k] === "string") line(s[k], "gabriel", "Gabriel");
  if (typeof s.herod_entrance === "string") line(s.herod_entrance, "character", "König Herodes");
  for (const k of ["innkeeper1", "innkeeper2"]) if (s[k]?.greeting) line(s[k].greeting, "character", s[k].name);
  for (const k of ["ways_to_say", "solutions", "routes"]) for (const o of s[k] ?? []) if (o?.outcome) line(o.outcome, "narrator", "Erzähler");
  return out;
}

/** Rough human time per interaction, used to estimate how long a real evening takes. */
const HUMAN_MS: Record<string, number> = {
  vote: 14000, pack: 14000, beat: 16000, pass: 6000, guess: 16000, tap: 7000, find: 16000,
  listen: 14000, mishear: 7000, title: 5000, song: 150000,
};

const DEFAULT_TIMEOUT: Record<string, number> = {
  vote: 75000, pack: 75000, beat: 90000, pass: 40000, guess: 75000, tap: 60000, find: 75000,
};

interface Pending {
  id: string;
  resolve: (value: unknown) => void;
}

export class Game {
  readonly players: Player[] = [];
  phase: "lobby" | "traits" | "story" | "end" = "lobby";
  current: Current = { kind: "lobby" };
  paused = false;
  stationIndex = -1;
  readonly log: string[] = [];
  readonly keptMishears: string[] = [];
  readonly blessings: Record<string, string> = {};
  keepsake?: Keepsake;
  bibleLeft = 2;
  /** Test and tuning statistics. */
  readonly stats = {
    actsByStation: {} as Record<string, Set<string>>,
    mishearsByStation: {} as Record<string, number>,
    speechesByPlayer: {} as Record<string, number>,
    estimatedMs: 0,
    narratorMs: 0,
    spoken: [] as { who: string; text: string }[],
    errors: [] as string[],
  };
  readonly config: FamilyConfig;

  private pending?: Pending;
  private pausedWaiters: (() => void)[] = [];
  private pendingBible?: string;
  private steerBack = false;
  private seq = 0;
  private stationId?: StationId;

  constructor(private opts: GameOptions) {
    this.config = opts.config ?? { players: [], memories: [], notes: "" };
  }

  get narrator() { return this.opts.narrator; }
  get rng() { return this.opts.rng; }
  get clock() { return this.opts.clock; }

  // ---------------------------------------------------------------- lobby

  addPlayer(name: string, opts: { photo?: string; bot?: boolean } = {}): Player {
    if (this.phase !== "lobby") throw new Error("Das Spiel läuft schon.");
    if (this.players.length >= MAX_PLAYERS) throw new Error(`Höchstens ${MAX_PLAYERS} Mitspieler.`);
    const clean = name.trim().slice(0, 24) || `Spieler ${this.players.length + 1}`;
    if (this.players.some((p) => p.name === clean)) throw new Error("Dieser Name ist schon vergeben.");
    const p: Player = { id: `p${++this.seq}`, name: clean, photo: opts.photo, bot: opts.bot, connected: true, spoke: 0 };
    this.players.push(p);
    this.changed();
    return p;
  }

  removePlayer(id: string) {
    if (this.phase !== "lobby") return;
    const i = this.players.findIndex((p) => p.id === id);
    if (i >= 0) this.players.splice(i, 1);
    this.changed();
  }

  /** Roles on offer: the first n roles for n players, at least the classic four for a growing lobby. */
  rolesOnOffer() {
    return rolesFor(Math.max(this.players.length, 4));
  }

  setRole(playerId: string, roleId: string) {
    const p = this.player(playerId);
    if (this.phase !== "lobby") throw new Error("Rollen werden nur vor dem Start gewählt.");
    if (!this.rolesOnOffer().some((r) => r.id === roleId)) throw new Error("Diese Rolle gibt es nicht.");
    if (this.players.some((o) => o.id !== p.id && o.roleId === roleId)) throw new Error("Diese Rolle ist schon vergeben.");
    p.roleId = roleId;
    this.changed();
  }

  canStart(): string | null {
    if (this.players.length < MIN_PLAYERS) return `Es braucht mindestens ${MIN_PLAYERS} Mitspieler.`;
    if (this.players.some((p) => !p.roleId)) return "Noch nicht alle haben eine Rolle gewählt.";
    const roles = this.players.map((p) => p.roleId);
    if (!roles.includes("mary") || !roles.includes("joseph")) return "Maria und Josef müssen dabei sein.";
    return null;
  }

  /** Deal personality cards: three each, overlapping only when the deck is too small. */
  startTraits() {
    const why = this.canStart();
    if (why) throw new Error(why);
    const n = this.players.length;
    const deck = shuffle(this.rng, TRAITS.map((t) => t.id));
    const perPlayer = Math.min(HAND_SIZE, deck.length);
    const unique = Math.floor(deck.length / n) >= perPlayer;
    this.players.forEach((p, i) => {
      p.hand = unique
        ? deck.slice(i * perPlayer, i * perPlayer + perPlayer)
        : Array.from({ length: perPlayer }, (_, k) => deck[(i * perPlayer + k) % deck.length]);
      p.traitId = undefined;
    });
    this.phase = "traits";
    this.current = { kind: "traits" };
    this.opts.narrator.prefetch?.("annunciation", this.ctx());
    this.changed();
  }

  pickTrait(playerId: string, traitId: string) {
    const p = this.player(playerId);
    if (this.phase !== "traits") throw new Error("Jetzt werden keine Karten gewählt.");
    if (!p.hand?.includes(traitId)) throw new Error("Diese Karte hast du nicht.");
    if (this.players.some((o) => o.id !== p.id && o.traitId === traitId)) throw new Error("Diese Karte hat schon jemand genommen.");
    p.traitId = traitId;
    // Overlapping hands: someone may lose their last free card. Give them a fresh one.
    for (const o of this.players) {
      if (o.traitId || !o.hand) continue;
      const taken = new Set(this.players.map((x) => x.traitId).filter(Boolean));
      if (o.hand.every((c) => taken.has(c))) {
        const free = TRAITS.map((t) => t.id).filter((c) => !taken.has(c) && !o.hand!.includes(c));
        if (free.length) o.hand = [...o.hand, pick(this.rng, free)];
      }
    }
    this.changed();
  }

  allTraitsPicked() {
    return this.players.length > 0 && this.players.every((p) => p.traitId);
  }

  // ---------------------------------------------------------------- story

  async run() {
    if (this.phase !== "traits" || !this.allTraitsPicked()) throw new Error("Erst müssen alle eine Karte wählen.");
    this.phase = "story";
    const gabriel = (text: string, mood: string): SpokenLine => ({ text, kind: "gabriel", who: "Gabriel", mood });
    this.announce([
      gabriel(LINES.welcome, MOODS.welcome),
      ...this.orderedPlayers().map((p) => gabriel(this.revealLine(p), MOODS.introduction)),
      ...STATION_IDS.map((id) => ({ text: `${STATION_TITLES[id].title}.`, kind: "narrator" as const, who: "Erzähler", mood: MOODS.title })),
      ...Object.values(VERSES).map((v) => ({ text: v.text, kind: "narrator" as const, who: "Erzähler", mood: MOODS.verse })),
      gabriel(LINES.repaired, MOODS.repaired), gabriel(LINES.kept, MOODS.kept), gabriel(LINES.end, MOODS.end),
      ...LINES.bibleReply.map((text) => gabriel(text, MOODS.bibleReply)),
    ]);
    await this.say("Gabriel", LINES.welcome, "gabriel", undefined, MOODS.welcome);
    for (const p of this.orderedPlayers()) await this.say("Gabriel", this.revealLine(p), "gabriel", undefined, MOODS.introduction);
    for (let i = 0; i < STATION_IDS.length; i++) {
      this.stationIndex = i;
      const id = STATION_IDS[i];
      this.stationId = id;
      this.stats.actsByStation[id] = new Set();
      this.stats.mishearsByStation[id] = 0;
      const t = STATION_TITLES[id];
      await this.show({ kind: "title", id: this.nextId(), title: t.title, subtitle: t.subtitle, chapter: i + 1 }, HUMAN_MS.title);
      const script = await this.thinking(this.opts.narrator.station(id, this.ctx()), "Gabriel blättert in seinen Notizen …");
      this.announce(scriptLines(script as Record<string, unknown>));
      this.moods = scriptMoods(script as Record<string, unknown>);
      this.steerBack = false;
      await STATIONS[id](this, script as never);
    }
    this.phase = "end";
    await this.say("Gabriel", LINES.end, "gabriel", undefined, MOODS.end);
    this.current = { kind: "end", id: this.nextId(), title: this.keepsake?.title ?? "Frohe Weihnachten" };
    this.changed();
  }

  /** Lets stations kick off drafting of the next station in quiet moments. */
  prefetchNext() {
    const next = STATION_IDS[this.stationIndex + 1];
    if (!next) return;
    const draft = this.opts.narrator.prefetch?.(next, this.ctx());
    // Once the next station is drafted, its voice lines can be rendered too.
    draft?.then((s) => s && this.announce(scriptLines(s as Record<string, unknown>))).catch(() => {});
  }

  /** Tells the voice renderer what is coming. Never affects the game itself. */
  announce(lines: SpokenLine[]) {
    if (!this.opts.onUpcoming) return;
    const ready = lines.map((l) => ({ ...l, text: render(l.text ?? "", this.players).trim() })).filter((l) => l.text && !hasPlaceholder(l.text));
    if (ready.length) this.opts.onUpcoming(ready);
  }

  revealLine(p: Player): string {
    const t = traitById(p.traitId)!;
    return `${capital(characterOf(p))}, heute gespielt von ${p.name}: ${t.name}. ${t.good} Aber: ${t.bad}`;
  }

  // ---------------------------------------------------------------- primitives used by stations

  /** Moods Claude wrote for the current station's lines, by their text. */
  private moods = new Map<string, string>();

  private moodFor(text: string): string | undefined {
    if (this.moods.has(text)) return this.moods.get(text);
    for (const [t, m] of this.moods) if (t && text.startsWith(t)) return m;
    return undefined;
  }

  async say(who: string, text: string, voice: Voice = "narrator", speakerId?: string, mood?: string) {
    const clean = this.text(text);
    if (!clean) return;
    await this.whilePaused();
    const id = this.nextId();
    this.current = { kind: "say", id, who, voice, text: clean, speakerId, mood: mood ?? this.moodFor(text) };
    this.stats.spoken.push({ who, text: clean });
    this.stats.estimatedMs += speechMs(clean);
    this.changed();
    const ms = speechMs(clean);
    await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
    await this.bibleInterjection();
  }

  async verse(key: keyof typeof VERSES) {
    const v = VERSES[key];
    await this.whilePaused();
    const id = this.nextId();
    this.current = { kind: "verse", id, ref: v.ref, text: v.text };
    this.stats.estimatedMs += speechMs(v.text) + 2000;
    this.changed();
    const ms = speechMs(v.text) + 2000;
    await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
  }

  async show(current: Current, ms: number) {
    await this.whilePaused();
    this.current = current;
    this.stats.estimatedMs += ms;
    this.changed();
    await this.wait("id" in current ? current.id : this.nextId(), ms);
  }

  /** Shows "Gabriel denkt …" while a narrator call is still running. */
  async thinking<T>(work: Promise<T>, text: string): Promise<T> {
    let settled = false;
    const started = Date.now();
    work.finally(() => { settled = true; }).catch(() => {});
    await Promise.resolve();
    if (!settled) {
      this.current = { kind: "thinking", id: this.nextId(), text };
      this.changed();
    }
    const out = await work;
    this.stats.narratorMs += Date.now() - started;
    return out;
  }

  async task(spec: TaskSpec): Promise<TaskView> {
    await this.whilePaused();
    const id = this.nextId();
    const view: TaskView = { ...spec, kind: "task", id, prompt: this.text(spec.prompt), done: [], progress: {}, chain: spec.holder ? [spec.holder] : undefined };
    view.options = spec.options?.map((o) => this.text(o));
    this.current = view;
    this.answers = {};
    this.stats.estimatedMs += spec.control === "pass" ? HUMAN_MS.pass * spec.assignees.length : HUMAN_MS[spec.control];
    this.changed();
    const timeout = spec.timeoutMs ?? DEFAULT_TIMEOUT[spec.control] * (spec.control === "pass" ? Math.max(1, spec.assignees.length - 1) : 1);
    await this.wait(id, timeout);
    this.fillMissing(view);
    view.result = this.result(view);
    if (spec.answer !== undefined) view.result!.answer = spec.answer;
    this.changed();
    return view;
  }

  /** Raw answers of the current task. */
  answers: Record<string, number | string> = {};

  async listen(speakerId: string, prompt: string, suggestions: string[], character: string): Promise<string> {
    await this.whilePaused();
    const id = this.nextId();
    const sugg = suggestions.map((s) => this.text(s)).filter(Boolean);
    this.current = { kind: "listen", id, speaker: speakerId, prompt: this.text(prompt), suggestions: sugg, partial: "", character };
    this.stats.estimatedMs += HUMAN_MS.listen;
    this.changed();
    const heard = (await this.wait(id, 45000)) as string | undefined;
    const p = this.player(speakerId);
    p.spoke++;
    this.stats.speechesByPlayer[p.id] = (this.stats.speechesByPlayer[p.id] ?? 0) + 1;
    this.act(p.id);
    const text = (heard ?? "").trim() || sugg[0] || "…";
    this.addLog(`${p.name} (${characterOf(p)}) sagte zu ${character}: „${text}“`);
    return text;
  }

  /**
   * A speaking moment: listen, optional planned mishear (reveal, keep-or-repair vote,
   * everybody taps to repair), then the character answers.
   */
  async speech(args: { speakerId: string; prompt: string; suggestions: string[]; character: string; situation: string; mishear: boolean; voice?: Voice }) {
    const said = await this.listen(args.speakerId, args.prompt, args.suggestions, args.character);
    const req = { stationId: this.stationId!, character: args.character, situation: args.situation, speakerId: args.speakerId, said, mishear: args.mishear };
    const r = await this.thinking(this.opts.narrator.speech(req, this.ctx()), `${args.character} lauscht …`);
    const voice = args.voice ?? "character";
    this.announce([
      { text: `Gabriel versteht: ${r.heard}`, kind: "gabriel", who: "Gabriel", mood: MOODS.misheard },
      { text: r.replyKept, kind: voice, who: args.character, mood: r.moodKept },
      { text: r.replyRepaired, kind: voice, who: args.character, mood: r.moodRepaired },
    ]);
    if (!args.mishear || !r.heard || r.heard.trim() === said.trim()) {
      await this.say(args.character, r.replyRepaired, voice, undefined, r.moodRepaired);
      return { said, heard: said, kept: false };
    }
    this.stats.mishearsByStation[this.stationId!] = (this.stats.mishearsByStation[this.stationId!] ?? 0) + 1;
    await this.show({ kind: "mishear", id: this.nextId(), speaker: args.speakerId, said, heard: this.text(r.heard) }, HUMAN_MS.mishear);
    const vote = await this.task({ control: "vote", prompt: "Gabriel hat sich verhört! Lassen wir das so?", assignees: this.allIds(), options: ["So lassen, wird lustig!", "Reparieren!"] });
    const kept = vote.result?.winner === "0";
    if (kept) {
      this.keptMishears.push(this.text(r.heard));
      this.addLog(`Gabriel verstand stattdessen „${r.heard}“, und alle ließen es so.`);
      await this.say("Gabriel", LINES.kept, "gabriel", undefined, MOODS.kept);
      await this.say(args.character, r.replyKept, voice, undefined, r.moodKept);
    } else {
      await this.task({ control: "tap", prompt: "Richte Gabriels Antenne aus!", label: "Antenne ausrichten", assignees: this.allIds() });
      await this.say("Gabriel", LINES.repaired, "gabriel", undefined, MOODS.repaired);
      await this.say(args.character, r.replyRepaired, voice, undefined, r.moodRepaired);
    }
    return { said, heard: r.heard, kept };
  }

  async song(songId: keyof typeof SONGS) {
    await this.whilePaused();
    const s = SONGS[songId];
    const id = this.nextId();
    this.current = { kind: "song", id, songId: s.id, title: s.title, verses: s.verses, verse: 0 };
    this.stats.estimatedMs += HUMAN_MS.song;
    this.changed();
    await this.wait(id, 6 * 60000);
  }

  async blessing(playerId: string, text: string) {
    const id = this.nextId();
    const clean = this.text(text);
    this.current = { kind: "blessing", id, playerId, text: clean };
    this.stats.estimatedMs += speechMs(clean) + 1500;
    this.changed();
    const ms = speechMs(clean) + 1500;
    await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
  }

  // ---------------------------------------------------------------- inputs (phones, TV, bots)

  answer(playerId: string, stepId: string, value: number | string) {
    const c = this.current;
    if (c.kind !== "task" || c.id !== stepId || !c.assignees.includes(playerId)) return;
    switch (c.control) {
      case "beat": {
        if (c.done.includes(playerId)) return;
        c.progress[playerId] = (c.progress[playerId] ?? 0) + 1;
        if (c.progress[playerId] >= (c.taps ?? 8)) this.markDone(c, playerId, c.progress[playerId]);
        break;
      }
      case "pass": {
        const chain = c.chain!;
        const holder = chain[chain.length - 1];
        const target = String(value);
        if (playerId !== holder || !c.assignees.includes(target) || chain.includes(target)) return;
        chain.push(target);
        this.act(playerId);
        if (!c.done.includes(playerId)) c.done.push(playerId);
        if (c.assignees.every((a) => chain.includes(a))) {
          if (!c.done.includes(target)) c.done.push(target);
          this.act(target);
          this.resolvePending(stepId);
        }
        break;
      }
      case "vote": case "find": case "pack": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n >= (c.options?.length ?? 0)) return;
        this.markDone(c, playerId, n);
        break;
      }
      case "guess": {
        const n = Math.round(Number(value));
        if (!Number.isFinite(n)) return;
        this.markDone(c, playerId, Math.min(c.max ?? 99, Math.max(c.min ?? 0, n)));
        break;
      }
      case "tap":
        this.markDone(c, playerId, 1);
        break;
    }
    this.changed();
  }

  /** Final text from the TV's speech recognition (or a bot, or a typed answer). */
  heard(stepId: string, text: string) {
    if (this.current.kind === "listen" && this.current.id === stepId) this.resolvePending(stepId, text);
  }

  partial(stepId: string, text: string) {
    if (this.current.kind === "listen" && this.current.id === stepId) {
      this.current.partial = text.slice(0, 300);
      this.changed();
    }
  }

  /** The speaker tapped one of the suggestions on their phone. */
  suggest(playerId: string, stepId: string, text: string) {
    const c = this.current;
    if (c.kind === "listen" && c.id === stepId && c.speaker === playerId && c.suggestions.includes(text)) this.resolvePending(stepId, text);
  }

  /** TV finished reading a text aloud. */
  spoken(stepId: string) {
    this.resolvePending(stepId);
  }

  /** Next verse (from any phone or the TV); after the last verse the song ends. */
  continueSong(stepId: string) {
    const c = this.current;
    if (c.kind !== "song" || c.id !== stepId) return;
    if (c.verse < c.verses.length - 1) { c.verse++; this.changed(); } else this.resolvePending(stepId);
  }

  previousVerse(stepId: string) {
    const c = this.current;
    if (c.kind === "song" && c.id === stepId && c.verse > 0) { c.verse--; this.changed(); }
  }

  endSong(stepId: string) {
    if (this.current.kind === "song" && this.current.id === stepId) this.resolvePending(stepId);
  }

  bible(playerId: string) {
    const p = this.player(playerId);
    if (p.traitId !== "bible" || this.bibleLeft <= 0 || this.pendingBible || this.phase !== "story") return;
    this.bibleLeft--;
    this.pendingBible = p.id;
    this.changed();
  }

  /** Game master: skip whatever is being waited for. */
  skip() {
    if (this.pending) this.resolvePending(this.pending.id);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) this.pausedWaiters.splice(0).forEach((r) => r());
    this.changed();
  }

  setConnected(playerId: string, connected: boolean) {
    const p = this.players.find((x) => x.id === playerId);
    if (p) { p.connected = connected; this.changed(); }
  }

  // ---------------------------------------------------------------- helpers for stations

  allIds() {
    return this.players.map((p) => p.id);
  }

  orderedPlayers() {
    const order = ["mary", "joseph", "shepherd", "magus", "shepherdess", "wise_woman", "shepherd_boy"];
    return [...this.players].sort((a, b) => order.indexOf(a.roleId ?? "") - order.indexOf(b.roleId ?? ""));
  }

  /** Who speaks next: a player of the wanted role group or trait, else whoever spoke least. */
  speakerFor(prefer: { groups?: string[]; traits?: string[]; exclude?: string[] } = {}): Player {
    const pool = this.players.filter((p) => !prefer.exclude?.includes(p.id));
    const list = pool.length ? pool : this.players;
    const least = (ps: Player[]) => [...ps].sort((a, b) => a.spoke - b.spoke || this.players.indexOf(a) - this.players.indexOf(b))[0];
    for (const g of prefer.groups ?? []) {
      const hit = list.filter((p) => roleById(p.roleId)?.group === g);
      if (hit.length) return least(hit);
    }
    for (const t of prefer.traits ?? []) {
      const hit = list.filter((p) => p.traitId === t);
      if (hit.length) return least(hit);
    }
    return least(list);
  }

  playerWithTrait(traitId: string) {
    return this.players.find((p) => p.traitId === traitId);
  }

  /** Personality colour for a station intro (offline narrator only; Claude writes its own). */
  traitLine(lines: Record<string, string[]>): string {
    if (this.opts.narrator.name !== "offline") return "";
    const candidates = this.players.filter((p) => p.traitId && lines[p.traitId]);
    if (!candidates.length) return "";
    const p = pick(this.rng, candidates);
    return render(pick(this.rng, lines[p.traitId!]), this.players, { character: characterOf(p) });
  }

  addLog(line: string) {
    this.log.push(line);
    this.opts.onLog?.(line);
  }

  /** Renders placeholders; guards against stray template syntax reaching the TV. */
  text(t: string, extra: Record<string, string> = {}): string {
    const out = render(t ?? "", this.players, extra).trim();
    if (hasPlaceholder(out)) this.stats.errors.push(`leftover placeholder: ${out}`);
    return out;
  }

  ctx(): StoryContext {
    return {
      players: this.orderedPlayers().map((p) => {
        const t = traitById(p.traitId);
        return { id: p.id, name: p.name, role: roleById(p.roleId)?.name ?? "Gast", trait: t && { name: t.name, good: t.good, bad: t.bad }, item: p.item };
      }),
      memories: this.config.memories,
      notes: this.config.notes,
      log: [...this.log],
      keptMishears: [...this.keptMishears],
      steerBack: this.steerBack,
    };
  }

  player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new Error("Unbekannter Mitspieler.");
    return p;
  }

  nextId() {
    return `s${++this.seq}`;
  }

  act(playerId: string) {
    if (this.stationId) this.stats.actsByStation[this.stationId]?.add(playerId);
  }

  // ---------------------------------------------------------------- internals

  private tv() {
    return this.opts.tvConnected?.() ?? false;
  }

  private changed() {
    this.opts.onChange?.(this);
  }

  private async whilePaused() {
    while (this.paused) await new Promise<void>((r) => this.pausedWaiters.push(r));
  }

  /** Waits for input on step `id`, or for the timeout (game time), whichever comes first. */
  private async wait(id: string, timeoutMs: number): Promise<unknown> {
    const value = await new Promise<unknown>((resolve) => {
      this.pending = { id, resolve };
      this.clock.sleep(timeoutMs).then(() => this.resolvePending(id));
    });
    await this.whilePaused();
    return value;
  }

  private resolvePending(id: string, value?: unknown) {
    if (this.pending?.id !== id) return;
    const p = this.pending;
    this.pending = undefined;
    p.resolve(value);
  }

  private markDone(c: TaskView, playerId: string, value: number | string) {
    if (c.done.includes(playerId)) return;
    c.done.push(playerId);
    this.answers[playerId] = value;
    this.act(playerId);
    if (c.assignees.every((a) => c.done.includes(a))) this.resolvePending(c.id);
  }

  /** Players who never answered get a sensible default so the story can go on. */
  private fillMissing(c: TaskView) {
    for (const a of c.assignees) {
      if (c.control === "pass") continue;
      if (c.done.includes(a)) continue;
      if (c.control === "vote" || c.control === "find" || c.control === "pack") this.answers[a] = Math.floor(this.rng() * (c.options?.length ?? 1));
      else if (c.control === "guess") this.answers[a] = c.start ?? 10;
      else this.answers[a] = 0;
    }
    if (c.control === "pass" && c.chain) {
      for (const a of c.assignees) if (!c.chain.includes(a)) c.chain.push(a);
    }
  }

  private result(c: TaskView): TaskView["result"] {
    if (c.control === "vote") {
      const counts = (c.options ?? []).map((_, i) => Object.values(this.answers).filter((v) => v === i).length);
      const max = Math.max(...counts);
      const top = counts.map((n, i) => (n === max ? i : -1)).filter((i) => i >= 0);
      return { counts, winner: String(pick(this.rng, top)) };
    }
    return { values: { ...this.answers } };
  }

  private async bibleInterjection() {
    const pid = this.pendingBible;
    if (!pid) return;
    this.pendingBible = undefined;
    const p = this.player(pid);
    this.steerBack = true;
    this.act(pid);
    await this.say(capital(characterOf(p)), LINES.bibleInterjection, "player", pid, MOODS.bibleInterjection);
    await this.say("Gabriel", pick(this.rng, LINES.bibleReply), "gabriel", undefined, MOODS.bibleReply);
  }
}

function capital(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export type { StationScript };
