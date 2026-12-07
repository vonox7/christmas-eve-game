// The game engine. Network-free: inputs arrive as method calls, state leaves through onChange.
// Story steps are written as plain async code using the primitives below (say, task, listen …),
// which makes stations easy to read and lets tests run whole games in milliseconds.
//
// Every primitive is a journaled step: its result (and the random state after it) is recorded.
// A saved journal replays the story instantly up to where it stopped, which gives three things:
// continuing after a server restart, undo (cut the journal, replay) and exact repeatability.
import { HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, roleById, rolesFor, TRAITS, traitById } from "../content/cast.ts";
import { SONGS, VERSES } from "../content/bible.ts";
import { CHALLENGES, MAX_ATTEMPTS, type ChallengeId } from "../content/challenges.ts";
import { LINES, STATION_IDS, STATION_TITLES, type StationId, type StationScript } from "../content/scripts.ts";
import { characterOf, hasPlaceholder, render } from "./template.ts";
import { MOODS } from "../content/moods.ts";
import type { History } from "../history.ts";
import type { CharacterRole, Current, Keepsake, Narrator, Player, SpokenLine, StoryContext, TaskSpec, TaskView, Voice } from "./types.ts";
import { pick, shuffle, speechMs, type Clock, type Rng } from "./util.ts";
import { STATIONS } from "./stations.ts";

export interface FamilyConfig {
  players: { name: string; photo?: string }[];
  memories: string[];
  notes: string;
}

/** One finished step: kind, result, random state afterwards. */
export interface Entry { k: string; v: unknown; r?: number }

/** Everything needed to rebuild a game (saved after every step). */
export interface Snapshot {
  v: 1;
  phase: Game["phase"];
  players: Player[];
  seq: number;
  rng?: number;
  /** Random state when the story began. */
  storyRng?: number;
  journal: Entry[];
}

export interface GameOptions {
  narrator: Narrator;
  clock: Clock;
  rng: Rng;
  config?: FamilyConfig;
  /** Remembers used jokes across evenings. */
  history?: History;
  /** Restore a saved game. */
  snapshot?: Snapshot;
  /** Whether a TV is connected that acknowledges spoken text. */
  tvConnected?: () => boolean;
  onChange?: (game: Game) => void;
  /** After each finished step (the app saves the game here). */
  onStep?: (game: Game) => void;
  onLog?: (line: string) => void;
  /** Lines that will probably be read aloud soon (voices are rendered ahead). */
  onUpcoming?: (lines: SpokenLine[]) => void;
}

/** Who reads which field of a station script. Prompts are shown, not read. */
export function scriptLines(script: Record<string, unknown>): SpokenLine[] {
  const out: SpokenLine[] = [];
  const s = script as Record<string, any>;
  const moods = scriptMoods(script);
  const line = (text: string, kind: Voice, who: string) => out.push({ text, kind, who, mood: moods.get(text) });
  for (const k of ["intro", "obstacle", "choir_text", "lantern_text", "closing"]) if (typeof s[k] === "string") line(s[k], "narrator", "Erzähler");
  for (const k of ["gabriel_entrance", "angel_entrance"]) if (typeof s[k] === "string") line(s[k], "gabriel", "Gabriel");
  if (typeof s.herod_entrance === "string") line(s.herod_entrance, "character", "König Herodes");
  for (const k of ["innkeeper1", "innkeeper2"]) if (s[k]?.greeting) line(s[k].greeting, "character", s[k].name);
  for (const k of ["ways_to_say", "solutions", "routes"]) for (const o of s[k] ?? []) if (o?.outcome) line(o.outcome, "narrator", "Erzähler");
  // Prepared replies to the suggestions (offline scripts): spoken by the station's character.
  const who: Record<string, [Voice, string]> = {
    replies: [s.mary_question ? "gabriel" : s.shepherd_prompt ? "gabriel" : "character", s.mary_question || s.shepherd_prompt ? "Gabriel" : s.donkey_prompt ? "Der Esel" : s.herod_prompt ? "König Herodes" : "Erzähler"],
    replies1: ["character", s.innkeeper1?.name ?? "Wirt"],
    replies2: ["character", s.innkeeper2?.name ?? "Wirtin"],
  };
  for (const [k, [kind, name]] of Object.entries(who)) for (const r of Array.isArray(s[k]) ? s[k] : []) if (typeof r === "string") line(r, kind, name);
  return out;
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

/** Every fixed line of a game with this cast, in about the order it is spoken. */
export function fixedLines(): SpokenLine[] {
  const gabriel = (text: string, mood?: string): SpokenLine => ({ text, kind: "gabriel", who: "Gabriel", mood });
  const out: SpokenLine[] = [gabriel(LINES.welcome, MOODS.welcome)];
  STATION_IDS.forEach((id, i) => {
    out.push({ text: `${STATION_TITLES[id].title}.`, kind: "narrator", who: "Erzähler", mood: MOODS.title });
    const v = Object.values(VERSES)[i];
    if (v) out.push({ text: v.text, kind: "narrator", who: "Erzähler", mood: MOODS.verse });
  });
  out.push({ text: VERSES.closing.text, kind: "narrator", who: "Erzähler", mood: MOODS.verse });
  for (const c of Object.values(CHALLENGES) as { intro?: string; fail: string[]; rescue: string; success: string[] }[]) {
    if (c.intro) out.push(gabriel(c.intro));
    for (const t of [...c.success, ...c.fail, c.rescue]) out.push(gabriel(t, MOODS.result));
  }
  out.push(gabriel(LINES.end, MOODS.end), ...LINES.bibleReply.map((t) => gabriel(t, MOODS.bibleReply)));
  return out;
}

/** Rough human time per interaction, used to estimate how long a real evening takes. */
const HUMAN_MS: Record<string, number> = {
  vote: 14000, pack: 14000, beat: 16000, pass: 6000, guess: 16000, tap: 7000, find: 25000,
  sync: 9000, secret: 40000, route: 25000, memo: 8000,
  listen: 20000, mishear: 7000, title: 5000, song: 150000,
};

const DEFAULT_TIMEOUT: Record<string, number> = {
  vote: 75000, pack: 75000, beat: 90000, pass: 40000, guess: 75000, tap: 60000, find: 120000,
  sync: 45000, secret: 150000, route: 120000,
};

/** Kinds of steps that undo jumps back to: the moments where someone answers. */
const UNDO_POINTS = new Set(["task", "listen", "song"]);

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
    failedAttempts: 0,
  };
  readonly config: FamilyConfig;

  private pending?: Pending;
  private pausedWaiters: (() => void)[] = [];
  private pendingBible?: string;
  private steerBack = false;
  private seq = 0;
  private stepSeq = 0;
  /** Step ids differ between game objects (after undo), so screens never mix up two steps. */
  private readonly prefix = `s${Date.now().toString(36).slice(-4)}${Math.floor(Math.random() * 1296).toString(36)}-`;
  private stationId?: StationId;
  private journal: Entry[] = [];
  private cursor = 0;
  private storyRng?: number;
  private dead = false;
  private stepStarted = 0;

  constructor(private opts: GameOptions) {
    this.config = opts.config ?? { players: [], memories: [], notes: "" };
    const snap = opts.snapshot;
    if (snap) {
      this.seq = snap.seq;
      for (const p of snap.players) this.players.push({ ...p, connected: !!p.bot, spoke: 0, item: undefined });
      if (snap.rng !== undefined) this.rng.state = snap.rng;
      this.journal = structuredClone(snap.journal ?? []);
      this.storyRng = snap.storyRng;
      // A story that had begun continues from the trait phase: run() replays the journal.
      this.phase = snap.phase === "lobby" ? "lobby" : "traits";
      this.current = { kind: this.phase };
    }
  }

  get narrator() { return this.opts.narrator; }
  get rng() { return this.opts.rng; }
  get clock() { return this.opts.clock; }
  get history() { return this.opts.history; }
  /** True while a restored or undone game fast-forwards through its saved steps. */
  get replaying() { return this.cursor < this.journal.length; }
  get steps() { return this.journal.length; }
  /** Whether undo has somewhere to go back to. */
  get canUndo() { return Game.undoIndex(this.journal) >= 0; }

  /** Saved form of this game. */
  snapshot(): Snapshot {
    const players = this.players.map(({ connected: _c, spoke: _s, item: _i, ...p }) => ({ ...p, connected: false, spoke: 0 }));
    return { v: 1, phase: this.phase, players, seq: this.seq, rng: this.rng.state, storyRng: this.storyRng, journal: this.journal };
  }

  /** Where undo cuts the journal: the last finished moment someone answered. -1 if none. */
  static undoIndex(journal: Entry[]): number {
    for (let i = journal.length - 1; i >= 0; i--) if (UNDO_POINTS.has(journal[i].k)) return i;
    return -1;
  }

  /** Stops this game object for good (it is being replaced after undo or a reset). */
  dispose() {
    this.dead = true;
    this.pausedWaiters.splice(0).forEach((r) => r());
  }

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
    // Names and roles are known now: the whole fixed part of the evening can be voiced already.
    this.announce([...fixedLines()]);
    void this.planAhead();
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
    this.announce([{ text: this.revealLine(p), kind: "gabriel", who: "Gabriel", mood: MOODS.introduction }]);
    this.changed();
  }

  allTraitsPicked() {
    return this.players.length > 0 && this.players.every((p) => p.traitId);
  }

  /** Narrators that can plan the whole evening do so now, so every line can be voiced early. */
  private async planAhead() {
    const plan = await this.opts.narrator.plan?.(this.ctx()).catch(() => undefined);
    if (!plan) return;
    for (const id of STATION_IDS) if (plan[id]) this.announce(scriptLines(plan[id] as Record<string, unknown>));
  }

  // ---------------------------------------------------------------- story

  async run() {
    if (this.phase !== "traits" || !this.allTraitsPicked()) throw new Error("Erst müssen alle eine Karte wählen.");
    this.phase = "story";
    if (this.storyRng === undefined) this.storyRng = this.rng.state;
    else this.rng.state = this.storyRng;
    this.announce([
      { text: LINES.welcome, kind: "gabriel", who: "Gabriel", mood: MOODS.welcome },
      ...this.orderedPlayers().map((p) => ({ text: this.revealLine(p), kind: "gabriel" as const, who: "Gabriel", mood: MOODS.introduction })),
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
      const script = await this.narrate(`station:${id}`, () => this.opts.narrator.station(id, this.ctx()), "Gabriel blättert in seinen Notizen …");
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
    if (this.replaying) return;
    const next = STATION_IDS[this.stationIndex + 1];
    if (!next) return;
    const draft = this.opts.narrator.prefetch?.(next, this.ctx());
    // Once the next station is drafted, its voice lines can be rendered too.
    draft?.then((s) => s && this.announce(scriptLines(s as Record<string, unknown>))).catch(() => {});
  }

  /** Tells the voice renderer what is coming. Never affects the game itself. */
  announce(lines: SpokenLine[]) {
    if (!this.opts.onUpcoming || this.replaying || this.dead) return;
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

  async say(who: string, text: string, voice: Voice = "narrator", speakerId?: string, mood?: string, quote?: { speakerId: string; text: string; misheard?: boolean }) {
    const clean = this.text(text);
    if (!clean) return;
    const r = await this.step("say", async () => {
      const id = this.nextId();
      this.current = { kind: "say", id, who, voice, text: clean, speakerId, mood: mood ?? this.moodFor(text), quote };
      this.stats.spoken.push({ who, text: clean });
      this.stats.estimatedMs += speechMs(clean);
      this.changed();
      const ms = speechMs(clean);
      await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
      // A Bible interjection pressed during this line comes right after it.
      const bible = this.pendingBible;
      this.pendingBible = undefined;
      return { bible };
    });
    if (r.bible) await this.bibleInterjection(r.bible);
  }

  async verse(key: keyof typeof VERSES) {
    const v = VERSES[key];
    await this.step("verse", async () => {
      const id = this.nextId();
      this.current = { kind: "verse", id, ref: v.ref, text: v.text };
      const ms = speechMs(v.text) + 2000;
      this.stats.estimatedMs += ms;
      this.changed();
      await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
      return null;
    });
  }

  async show(current: Current, ms: number) {
    await this.step("show", async () => {
      this.current = current;
      this.stats.estimatedMs += ms;
      this.changed();
      await this.wait("id" in current ? current.id : this.nextId(), ms);
      return null;
    });
  }

  /** A narrator call: shows "Gabriel denkt …" while it runs; its result is journaled. */
  async narrate<T>(kind: string, work: () => Promise<T>, text: string): Promise<T> {
    return this.step(kind, () => this.thinking(work(), text));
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
    return this.step("task", async () => {
      const id = this.nextId();
      const view: TaskView = { ...spec, kind: "task", id, prompt: this.text(spec.prompt), done: [], progress: {}, chain: spec.holder ? [spec.holder] : undefined };
      view.options = spec.options?.map((o) => this.text(o));
      if (spec.control === "route") view.entries = [];
      this.current = view;
      this.answers = {};
      this.stats.estimatedMs += spec.control === "pass" ? HUMAN_MS.pass * spec.assignees.length : HUMAN_MS[spec.control];
      this.changed();
      const timeout = spec.limitMs ?? spec.timeoutMs ?? DEFAULT_TIMEOUT[spec.control] * (spec.control === "pass" ? Math.max(1, spec.assignees.length - 1) : 1);
      await this.wait(id, timeout);
      this.fillMissing(view);
      view.result = this.result(view);
      if (spec.answer !== undefined) view.result!.answer = spec.answer;
      this.changed();
      return view;
    });
  }

  /**
   * A task the group can fail. Up to three tries; after a miss Gabriel says why and the group
   * tries again. The third try always counts, so the evening never gets stuck.
   */
  async challenge(id: ChallengeId, make: (attempt: number) => TaskSpec, ok: (v: TaskView) => boolean, before?: (attempt: number) => Promise<void>): Promise<TaskView> {
    const lines = CHALLENGES[id] as { intro?: string; fail: string[]; rescue: string; success: string[] };
    if (lines.intro) await this.say("Gabriel", lines.intro, "gabriel");
    for (let attempt = 1; ; attempt++) {
      await before?.(attempt);
      const view = await this.task({ ...make(attempt), attempt, attempts: MAX_ATTEMPTS });
      const success = ok(view);
      view.result!.success = success;
      if (success) {
        this.addLog(`${this.challengeName(id)}: geschafft${attempt > 1 ? ` im ${attempt}. Versuch` : ""}.`);
        await this.say("Gabriel", this.fresh(`success:${id}`, lines.success), "gabriel", undefined, MOODS.result);
        return view;
      }
      this.stats.failedAttempts++;
      if (attempt >= MAX_ATTEMPTS) {
        view.result!.rescued = true;
        this.addLog(`${this.challengeName(id)}: erst mit himmlischer Hilfe geschafft.`);
        await this.say("Gabriel", lines.rescue, "gabriel", undefined, MOODS.result);
        return view;
      }
      await this.say("Gabriel", lines.fail[Math.min(attempt - 1, lines.fail.length - 1)], "gabriel", undefined, MOODS.result);
    }
  }

  private challengeName(id: ChallengeId): string {
    return { candles: "Die Kerzen für Gabriel", donkey: "Der Esel am Pass", password: "Das Losungswort", lostSheep: "Das verlorene Schaf", choir: "Der Engelchor", starPath: "Der Weg des Sterns" }[id];
  }

  /** Raw answers of the current task. */
  answers: Record<string, number | string> = {};

  /** Someone speaks: the microphone opens only after they press "Jetzt sprechen". */
  async listen(speakerId: string, prompt: string, suggestions: string[], character: string): Promise<string> {
    const sugg = suggestions.map((s) => this.text(s)).filter(Boolean);
    const heard = await this.step("listen", async () => {
      const id = this.nextId();
      this.current = { kind: "listen", id, speaker: speakerId, prompt: this.text(prompt), suggestions: sugg, partial: "", character, mic: false };
      this.stats.estimatedMs += HUMAN_MS.listen;
      this.changed();
      // With a TV there is no hurry: the speaker presses the button when ready.
      return ((await this.wait(id, this.tv() ? 240000 : 45000)) as string | undefined) ?? "";
    });
    const p = this.player(speakerId);
    p.spoke++;
    this.stats.speechesByPlayer[p.id] = (this.stats.speechesByPlayer[p.id] ?? 0) + 1;
    this.act(p.id);
    const text = heard.trim() || sugg[0] || "…";
    this.addLog(`${p.name} (${characterOf(p)}) sagte zu ${character}: „${text}“`);
    return text;
  }

  /**
   * A speaking moment: the speaker says something (or taps a suggestion), Gabriel passes it on
   * (sometimes misheard, and the mishear always stays), and the character answers what it heard.
   */
  async speech(args: { speakerId: string; prompt: string; suggestions: string[]; replies?: string[]; character: string; role: CharacterRole; situation: string; mishear: boolean; voice?: Voice }) {
    const said = await this.listen(args.speakerId, args.prompt, args.suggestions, args.character);
    const i = args.suggestions.map((s) => this.text(s)).indexOf(said);
    const preparedReply = i >= 0 && args.replies?.[i] ? this.text(args.replies[i]) : undefined;
    const req = { stationId: this.stationId!, character: args.character, role: args.role, situation: args.situation, speakerId: args.speakerId, said, mishear: args.mishear, preparedReply };
    const r = await this.narrate("speech", () => this.opts.narrator.speech(req, this.ctx()), `${args.character} hört zu …`);
    const voice = args.voice ?? "character";
    const heard = this.text(r.heard);
    const misheard = args.mishear && heard && heard.trim() !== said.trim();
    this.announce([{ text: `Gabriel versteht: ${heard}`, kind: "gabriel", who: "Gabriel", mood: MOODS.misheard }, { text: r.reply, kind: voice, who: args.character, mood: r.mood }]);
    if (misheard) {
      this.stats.mishearsByStation[this.stationId!] = (this.stats.mishearsByStation[this.stationId!] ?? 0) + 1;
      this.keptMishears.push(heard);
      if (!this.replaying) this.opts.history?.mark("heard", heard);
      this.addLog(`Gabriel verstand stattdessen „${heard}“, und so blieb es.`);
      await this.show({ kind: "mishear", id: this.nextId(), speaker: args.speakerId, said, heard }, HUMAN_MS.mishear);
    }
    await this.say(args.character, r.reply, voice, undefined, r.mood, misheard ? { speakerId: args.speakerId, text: heard, misheard: true } : { speakerId: args.speakerId, text: said });
    return { said, heard: misheard ? heard : said };
  }

  async song(songId: keyof typeof SONGS) {
    const s = SONGS[songId];
    await this.step("song", async () => {
      const id = this.nextId();
      this.current = { kind: "song", id, songId: s.id, title: s.title, verses: s.verses, verse: 0 };
      this.stats.estimatedMs += HUMAN_MS.song;
      this.changed();
      await this.wait(id, 6 * 60000);
      return null;
    });
  }

  async blessing(playerId: string, text: string) {
    const clean = this.text(text);
    await this.step("blessing", async () => {
      const id = this.nextId();
      this.current = { kind: "blessing", id, playerId, text: clean };
      const ms = speechMs(clean) + 1500;
      this.stats.estimatedMs += ms;
      this.changed();
      await this.wait(id, this.tv() ? ms * 1.3 + 12000 : ms);
      return null;
    });
  }

  // ---------------------------------------------------------------- inputs (phones, TV, bots)

  answer(playerId: string, stepId: string, value: number | string) {
    const c = this.current;
    if (this.paused || c.kind !== "task" || c.id !== stepId || c.result) return;
    if (c.control === "route") return this.routeAnswer(c, playerId, value);
    if (!c.assignees.includes(playerId)) return;
    switch (c.control) {
      case "beat": {
        if (c.limitMs) {
          // One shared goal: whoever taps, the donkey moves.
          const need = (c.taps ?? 8) * c.assignees.length;
          c.progress[playerId] = (c.progress[playerId] ?? 0) + 1;
          this.act(playerId);
          if (!c.done.includes(playerId)) c.done.push(playerId);
          if (Object.values(c.progress).reduce((a, b) => a + b, 0) >= need) this.resolvePending(stepId);
          break;
        }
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
      case "vote": case "find": case "pack": case "secret": {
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
      case "sync":
        // When each person tapped, in game time since the task appeared.
        this.markDone(c, playerId, Math.round((Date.now() - this.stepStarted) / this.clock.scale));
        break;
      case "tap":
        this.markDone(c, playerId, 1);
        break;
    }
    this.changed();
  }

  private routeAnswer(c: TaskView, playerId: string, value: number | string) {
    const entries = c.entries!;
    const turns = c.turns ?? c.assignees;
    const n = Number(value);
    if (turns[entries.length % turns.length] !== playerId || !Number.isInteger(n) || n < 0 || n >= (c.options?.length ?? 0)) return;
    entries.push(n);
    this.act(playerId);
    if (!c.done.includes(playerId)) c.done.push(playerId);
    // A wrong turn ends the try at once; the full path ends it too.
    if (n !== c.route![entries.length - 1] || entries.length >= c.route!.length) this.resolvePending(c.id);
    this.changed();
  }

  /** Final text from the TV's speech recognition (or a bot, or a typed answer). */
  heard(stepId: string, text: string) {
    if (!this.paused && this.current.kind === "listen" && this.current.id === stepId) this.resolvePending(stepId, text);
  }

  partial(stepId: string, text: string) {
    if (this.current.kind === "listen" && this.current.id === stepId) {
      this.current.partial = text.slice(0, 300);
      this.changed();
    }
  }

  /** The speaker pressed "Jetzt sprechen" (or the TV operator did, or the microphone gave up). */
  mic(stepId: string, on: boolean, playerId?: string) {
    const c = this.current;
    if (this.paused || c.kind !== "listen" || c.id !== stepId) return;
    if (playerId && playerId !== c.speaker) return;
    c.mic = on;
    if (on) c.partial = "";
    this.changed();
  }

  /** The speaker tapped one of the suggestions on their phone. */
  suggest(playerId: string, stepId: string, text: string) {
    const c = this.current;
    if (!this.paused && c.kind === "listen" && c.id === stepId && c.speaker === playerId && c.suggestions.includes(text)) this.resolvePending(stepId, text);
  }

  /** TV finished reading a text aloud. */
  spoken(stepId: string) {
    if (!this.paused) this.resolvePending(stepId);
  }

  /** Next verse (from any phone or the TV); after the last verse the song ends. */
  continueSong(stepId: string) {
    const c = this.current;
    if (this.paused || c.kind !== "song" || c.id !== stepId) return;
    if (c.verse < c.verses.length - 1) { c.verse++; this.changed(); } else this.resolvePending(stepId);
  }

  previousVerse(stepId: string) {
    const c = this.current;
    if (c.kind === "song" && c.id === stepId && c.verse > 0) { c.verse--; this.changed(); }
  }

  endSong(stepId: string) {
    if (!this.paused && this.current.kind === "song" && this.current.id === stepId) this.resolvePending(stepId);
  }

  bible(playerId: string) {
    const p = this.player(playerId);
    if (p.traitId !== "bible" || this.bibleLeft <= 0 || this.pendingBible || this.phase !== "story" || this.current.kind !== "say") return;
    this.pendingBible = p.id;
    this.changed();
  }

  /** Bible interjections still possible, counting one that is about to come. */
  get bibleAvailable() {
    return this.bibleLeft - (this.pendingBible ? 1 : 0);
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

  /** A line nobody heard in an earlier round, if there is one. */
  fresh(category: string, items: readonly string[]): string {
    // While replaying the line is never shown, and the history must not count it twice.
    return this.opts.history && !this.replaying ? this.opts.history.fresh(category, items, this.rng) : pick(this.rng, items);
  }

  /** Personality colour for a station intro (offline narrator only; Claude writes its own). */
  traitLine(lines: Record<string, string[]>): string {
    if (this.opts.narrator.name !== "offline") return "";
    const candidates = this.players.filter((p) => p.traitId && lines[p.traitId]);
    if (!candidates.length) return "";
    const p = pick(this.rng, candidates);
    return render(this.fresh(`trait:${p.traitId}`, lines[p.traitId!]), this.players, { character: characterOf(p) });
  }

  addLog(line: string) {
    this.log.push(line);
    if (!this.replaying) this.opts.onLog?.(line);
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
      avoid: this.opts.history?.list("heard").slice(-40) ?? [],
    };
  }

  player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new Error("Unbekannter Mitspieler.");
    return p;
  }

  nextId() {
    return `${this.prefix}${++this.stepSeq}`;
  }

  act(playerId: string) {
    if (this.stationId) this.stats.actsByStation[this.stationId]?.add(playerId);
  }

  // ---------------------------------------------------------------- internals

  /**
   * Runs one journaled step. While replaying, the saved result comes back at once (nothing is
   * shown or waited for) and the random state is restored, so the code around it does exactly
   * what it did the first time.
   */
  private async step<T>(kind: string, live: () => Promise<T>): Promise<T> {
    await this.alive();
    if (this.cursor < this.journal.length) {
      const e = this.journal[this.cursor++];
      if (e.k !== kind) throw new Error(`Saved game does not fit the story at step ${this.cursor}: saved ${e.k}, story ${kind}`);
      if (e.r !== undefined) this.rng.state = e.r;
      if (!this.replaying) this.changed();
      return e.v as T;
    }
    this.stepStarted = Date.now();
    const v = await live();
    await this.alive();
    this.journal.push({ k: kind, v, r: this.rng.state });
    this.cursor = this.journal.length;
    this.opts.onStep?.(this);
    return v;
  }

  /** A replaced game object stops here for good. */
  private async alive() {
    if (this.dead) await new Promise<never>(() => {});
  }

  private tv() {
    return this.opts.tvConnected?.() ?? false;
  }

  private changed() {
    if (!this.dead && !this.replaying) this.opts.onChange?.(this);
  }

  private async whilePaused() {
    while (this.paused && !this.dead) await new Promise<void>((r) => this.pausedWaiters.push(r));
  }

  /**
   * Waits for input on step `id`, or for the timeout (game time), whichever comes first.
   * Time stands still while the game is paused.
   */
  private async wait(id: string, timeoutMs: number): Promise<unknown> {
    const value = await new Promise<unknown>((resolve) => {
      this.pending = { id, resolve };
      void this.timer(id, timeoutMs);
    });
    await this.whilePaused();
    await this.alive();
    return value;
  }

  private async timer(id: string, ms: number) {
    let left = ms;
    const c = this.current;
    const setEnd = () => { if (c.kind === "task" && c.limitMs) { c.endsAt = Date.now() + left * this.clock.scale; this.changed(); } };
    setEnd();
    let wasPaused = this.paused;
    while (left > 0) {
      // Quarter-second steps in real time; in fast tests bigger game-time steps keep it quick.
      const chunk = Math.min(Math.max(250, 25 / this.clock.scale), left);
      await this.clock.sleep(chunk);
      if (this.pending?.id !== id || this.dead) return;
      if (!this.paused) left -= chunk;
      if (wasPaused && !this.paused) setEnd();
      wasPaused = this.paused;
    }
    this.resolvePending(id);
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
    if (c.control === "pass" && c.chain) {
      for (const a of c.assignees) if (!c.chain.includes(a)) c.chain.push(a);
      return;
    }
    // Challenges count missing answers as misses; beat and route keep what happened.
    if (c.control === "sync" || c.control === "beat" || c.control === "route") return;
    for (const a of c.assignees) {
      if (c.done.includes(a)) continue;
      if (c.control === "vote" || c.control === "find" || c.control === "pack" || c.control === "secret") this.answers[a] = Math.floor(this.rng() * (c.options?.length ?? 1));
      else if (c.control === "guess") this.answers[a] = c.start ?? 10;
      else this.answers[a] = 0;
    }
  }

  private result(c: TaskView): TaskView["result"] {
    if (c.control === "vote" || c.control === "find" || c.control === "secret") {
      const counts = (c.options ?? []).map((_, i) => Object.values(this.answers).filter((v) => v === i).length);
      const max = Math.max(...counts);
      const top = counts.map((n, i) => (n === max ? i : -1)).filter((i) => i >= 0);
      return { counts, winner: String(pick(this.rng, top)), values: { ...this.answers } };
    }
    return { values: { ...this.answers } };
  }

  private async bibleInterjection(pid: string) {
    const p = this.player(pid);
    this.bibleLeft--;
    this.steerBack = true;
    this.act(pid);
    await this.say(capital(characterOf(p)), LINES.bibleInterjection, "player", pid, MOODS.bibleInterjection);
    await this.say("Gabriel", this.fresh("bibleReply", LINES.bibleReply), "gabriel", undefined, MOODS.bibleReply);
  }
}

function capital(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export type { StationScript };
