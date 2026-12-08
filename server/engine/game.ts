// The game engine. Network-free: inputs arrive as method calls, state leaves through onChange.
// The story is a graph (server/story): run() walks it node by node. What a node means for the
// group (a vote, someone stepping forward, the dice, a challenge) is shown with the primitives
// below; what the answer does to the party is decided by the pure rules in story/rules.ts, the
// same rules the tests walk exhaustively.
//
// Every primitive is a journaled step: its result (and the random state after it) is recorded.
// A saved journal replays the story instantly up to where it stopped, which gives three things:
// continuing after a server restart, undo (cut the journal, replay) and exact repeatability.
import { HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, roleById, rolesFor, TRAITS, traitById, traitName } from "../content/cast.ts";
import { SONGS, VERSES } from "../content/bible.ts";
import { ARROWS, CHALLENGES, HERD_SIDES, MAX_ATTEMPTS, PASSWORDS, starPathLength, type ChallengeId } from "../content/challenges.ts";
import { MOODS } from "../content/moods.ts";
import type { History } from "../history.ts";
import { BLESSINGS, GRAPH, giftLine, revealLine, SCENES, START } from "../story/index.ts";
import { ITEMS, ITEMS_EACH, itemById } from "../story/items.ts";
import { apply, candidates, markFor, markWhy, nodeLines, openOptions, resolve, rollResult, rollSetup, startState, targets, type Graph, type RollSetup } from "../story/rules.ts";
import type { ItemId, Line, Option, Outcome, StoryNode, StoryState } from "../story/types.ts";
import { isSimple, type Current, type Herd, type Keepsake, type Player, type RollInfo, type SpokenLine, type TaskSpec, type TaskView, type Voice } from "./types.ts";
import { capitalize, pick, shuffle, speechMs, type Clock, type Rng } from "./util.ts";

/** One finished step: kind, result, random state afterwards. */
export interface Entry { k: string; v: unknown; r?: number }

/** Everything needed to rebuild a game (saved after every step). */
export interface Snapshot {
  v: 2;
  phase: Game["phase"];
  players: Omit<Player, "items" | "connected">[];
  seq: number;
  rng?: number;
  /** Random state when the story began. */
  storyRng?: number;
  journal: Entry[];
}

export interface GameOptions {
  clock: Clock;
  rng: Rng;
  /** Remembers used passwords and lines across evenings. */
  history?: History;
  /** Restore a saved game. */
  snapshot?: Snapshot;
  /** Another story graph (tests). */
  graph?: Graph;
  start?: string;
  /** Whether a TV is connected that acknowledges spoken text. */
  tvConnected?: () => boolean;
  onChange?: (game: Game) => void;
  /** After each finished step (the app saves the game here). */
  onStep?: (game: Game) => void;
  onLog?: (line: string) => void;
  /** Lines that will probably be read aloud soon (voices are rendered ahead). */
  onUpcoming?: (lines: SpokenLine[]) => void;
}

/** Rough human time per interaction, used to estimate how long a real evening takes. */
const HUMAN_MS: Record<string, number> = {
  vote: 14000, beat: 16000, pass: 6000, guess: 16000, tap: 7000, herd: 30000, sync: 9000, secret: 40000, route: 35000,
  spotlight: 12000, roll: 6000, item: 8000, dialogue: 15000, gift: 15000, memo: 8000, title: 5000, turn: 3500, dice: 4500, song: 150000,
};

const DEFAULT_TIMEOUT: Record<string, number> = {
  vote: 75000, beat: 90000, pass: 40000, guess: 75000, tap: 60000, herd: 60000, sync: 45000, secret: 150000, route: 150000,
  spotlight: 75000, roll: 60000, item: 60000, dialogue: 120000, gift: 120000,
};

/** With a TV, a line waits for the TV (voice finished, or someone tapped Weiter after reading it). */
const TV_LINE_MS = 10 * 60000;

/** Kinds of steps that undo jumps back to: the moments where someone answers. */
const UNDO_POINTS = new Set(["task", "song"]);

/** One sentence per challenge for the keepsake story: done, or done with heavenly help. */
const CHALLENGE_LOG: Record<ChallengeId, [string, string]> = {
  candles: ["Alle Kerzen leuchteten zugleich auf, und Gabriel fand sofort den Weg.", "Gabriel flog ein paar Runden um den Kirchturm, bis er das richtige Haus fand."],
  donkey: ["Mit vereinten Kräften kam der Esel über den Pass.", "Der Esel kam über den Pass, aber nur, weil er es selbst so wollte."],
  password: ["Das Losungswort wurde erraten, und die Tür ging auf.", "Das Losungswort wollte niemandem einfallen, aber die Tür ging trotzdem auf."],
  sheepCount: ["Die Größe der Herde wurde mit Hirtenblick geschätzt.", "Beim Schafeschätzen war man sich nicht ganz einig."],
  herding: ["Die unruhige Herde wurde gemeinsam zusammengehalten.", "Die Schafe liefen davon, aber der alte Hirtenhund holte sie alle zurück."],
  choir: ["Das Halleluja klang wie aus einem Mund.", "Das Halleluja klang eher wie ein Kanon, aber die Engel freuten sich trotzdem."],
  lantern: ["Die Laterne ging von Hand zu Hand.", "Die Laterne ging von Hand zu Hand."],
  starPath: ["Der Weg des Sterns wurde ohne einen einzigen Umweg gefunden.", "Den Weg des Sterns fand am Ende das älteste Kamel."],
};

/** All taps fall within the window: the group did it together. */
const together = (v: TaskView) => {
  const times = Object.values(v.result?.values ?? {}).map(Number);
  return times.length === v.assignees.length && Math.max(...times) - Math.min(...times) <= (v.windowMs ?? 3000);
};

/** The plurality of the group picked the right option. */
const groupRight = (v: TaskView) => v.result?.winner === String(v.answer);

interface Pending {
  id: string;
  resolve: (value: unknown) => void;
}

export class Game {
  readonly players: Player[] = [];
  phase: "lobby" | "traits" | "story" | "end" = "lobby";
  current: Current = { kind: "lobby" };
  paused = false;
  /** The chapter being played. */
  chapter?: { index: number; title: string; subtitle: string; scene: string };
  /** The party as the story sees it: items, flags, who is acting. */
  story: StoryState = startState([]);
  /** Sentences for the keepsake, per chapter. */
  readonly chapters: { title: string; lines: string[] }[] = [];
  readonly blessings: Record<string, string> = {};
  keepsake?: Keepsake;
  /** Test and tuning statistics. */
  readonly stats = {
    actsByChapter: {} as Record<number, Set<string>>,
    estimatedMs: 0,
    spoken: [] as { who: string; text: string }[],
    errors: [] as string[],
    failedAttempts: 0,
    /** Every node walked, in order. */
    path: [] as string[],
    rolls: 0,
    itemsUsed: 0,
  };

  private pending?: Pending;
  private pausedWaiters: (() => void)[] = [];
  private seq = 0;
  private stepSeq = 0;
  /** Step ids differ between game objects (after undo), so screens never mix up two steps. */
  private readonly prefix = `s${Date.now().toString(36).slice(-4)}${Math.floor(Math.random() * 1296).toString(36)}-`;
  private journal: Entry[] = [];
  private cursor = 0;
  private storyRng?: number;
  private dead = false;
  private stepStarted = 0;
  private logged = 0;
  /** Who got the lantern in which order: the star path is walked in that order. */
  private lanternChain?: string[];
  private readonly graph: Graph;

  constructor(private opts: GameOptions) {
    this.graph = opts.graph ?? GRAPH;
    const snap = opts.snapshot;
    if (snap) {
      this.seq = snap.seq;
      for (const p of snap.players) this.players.push({ ...p, packed: [...(p.packed ?? [])], items: [...(p.packed ?? [])], connected: !!p.bot });
      if (snap.rng !== undefined) this.rng.state = snap.rng;
      this.journal = structuredClone(snap.journal ?? []);
      this.storyRng = snap.storyRng;
      // A story that had begun continues from the setup phase: run() replays the journal.
      this.phase = snap.phase === "lobby" ? "lobby" : "traits";
      this.current = { kind: this.phase };
    }
  }

  get rng() { return this.opts.rng; }
  get clock() { return this.opts.clock; }
  /** True while a restored or undone game fast-forwards through its saved steps. */
  get replaying() { return this.cursor < this.journal.length; }
  get steps() { return this.journal.length; }
  /** Whether undo has somewhere to go back to. */
  get canUndo() { return Game.undoIndex(this.journal) >= 0; }

  /** Saved form of this game. */
  snapshot(): Snapshot {
    const players = this.players.map(({ connected: _c, items: _i, ...p }) => ({ ...p, packed: [...p.packed] }));
    return { v: 2, phase: this.phase, players, seq: this.seq, rng: this.rng.state, storyRng: this.storyRng, journal: this.journal };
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

  addPlayer(name: string, opts: { bot?: boolean } = {}): Player {
    if (this.phase !== "lobby") throw new Error("Das Spiel läuft schon.");
    if (this.players.length >= MAX_PLAYERS) throw new Error(`Höchstens ${MAX_PLAYERS} Mitspieler.`);
    const clean = name.trim().slice(0, 24) || `Spieler ${this.players.length + 1}`;
    if (this.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new Error("Dieser Name ist schon vergeben.");
    const p: Player = { id: `p${++this.seq}`, name: clean, bot: opts.bot, connected: true, packed: [], items: [] };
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
      p.packed = [];
      p.items = [];
    });
    this.phase = "traits";
    this.current = { kind: "traits" };
    // The beginning of the story is the same every evening: its voices can be made now.
    this.announceAhead(this.opts.start ?? START, 6);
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
    this.announce([{ text: revealLine(p.roleId, p.traitId), kind: "gabriel", who: "Gabriel", mood: MOODS.introduction },
      { text: BLESSINGS[p.traitId as keyof typeof BLESSINGS], kind: "gabriel", who: "Gabriel", mood: MOODS.blessing }]);
    this.changed();
  }

  /** Packs an item, or unpacks it again when tapped twice. Every item exists only once. */
  pickItem(playerId: string, itemId: string) {
    const p = this.player(playerId);
    if (this.phase !== "traits") throw new Error("Jetzt wird nicht gepackt.");
    if (!p.traitId) throw new Error("Zuerst eine Karte wählen.");
    const item = itemById(itemId);
    if (!item) throw new Error("Das gibt es nicht.");
    if (p.packed.includes(item.id)) p.packed = p.packed.filter((i) => i !== item.id);
    else {
      if (this.players.some((o) => o.id !== p.id && o.packed.includes(item.id))) throw new Error("Das hat schon jemand eingepackt.");
      // A full bag: the new thing replaces the oldest one.
      p.packed = [...p.packed.slice(Math.max(0, p.packed.length - ITEMS_EACH + 1)), item.id];
      this.announce([{ text: giftLine(item.id), kind: "narrator", who: "Erzähler", mood: MOODS.gift }]);
    }
    p.items = [...p.packed];
    this.changed();
  }

  /** Items nobody has packed yet. */
  freeItems(): ItemId[] {
    const taken = new Set(this.players.flatMap((p) => p.packed));
    return ITEMS.map((i) => i.id).filter((i) => !taken.has(i));
  }

  /** A card and a thing for everyone: the story can start. */
  allReady() {
    return this.players.length > 0 && this.players.every((p) => p.traitId && p.packed.length === ITEMS_EACH);
  }

  // ---------------------------------------------------------------- story

  async run() {
    if (this.phase !== "traits" || !this.allReady()) throw new Error("Erst müssen alle eine Karte wählen und packen.");
    this.phase = "story";
    if (this.storyRng === undefined) this.storyRng = this.rng.state;
    else this.rng.state = this.storyRng;
    this.story = startState(this.orderedPlayers().map((p) => ({ id: p.id, roleId: p.roleId!, traitId: p.traitId as never, items: [...p.packed] })));
    this.sync();
    let id: string | null = this.opts.start ?? START;
    while (id) {
      const n: StoryNode | undefined = this.graph[id];
      if (!n) { this.stats.errors.push(`missing node ${id}`); break; }
      this.stats.path.push(id);
      this.announceAhead(id, 3);
      const outcome = await this.play(n);
      const step = apply(n, this.story, outcome);
      this.story = step.state;
      this.sync();
      for (const l of step.lines) await this.line(l);
      id = step.next;
    }
    this.phase = "end";
    // A finished evening has nothing to wait for (a game resumed after a restart starts paused).
    this.paused = false;
    this.keepsake = this.makeKeepsake();
    this.current = { kind: "end", id: this.nextId(), title: this.keepsake.title };
    this.changed();
  }

  /** Shows a node to the group and returns what happened. */
  private async play(n: StoryNode): Promise<Outcome> {
    const next: Outcome = { kind: "next" };
    switch (n.kind) {
      case "title": {
        this.chapter = { index: n.chapter, title: n.title, subtitle: n.subtitle, scene: SCENES[n.chapter] ?? "lobby" };
        this.chapters.push({ title: n.title, lines: [] });
        this.stats.actsByChapter[n.chapter] = new Set();
        await this.show({ kind: "title", id: this.nextId(), title: n.title, subtitle: n.subtitle, chapter: n.chapter, scene: this.chapter.scene, marks: [...this.story.marks] }, HUMAN_MS.title);
        return next;
      }
      case "party":
        for (const p of this.orderedPlayers()) await this.say("Gabriel", revealLine(p.roleId, p.traitId), "gabriel", p.id, MOODS.introduction);
        return next;
      case "say":
        for (const l of n.lines) await this.line(l);
        return next;
      case "branch": case "end":
        return next;
      case "song":
        await this.song(n.song);
        return next;
      case "verse":
        await this.verse(n.verse);
        return next;
      case "vote": {
        for (const l of n.lines ?? []) await this.line(l);
        const open = openOptions(n.options, this.story);
        const v = await this.task({ control: "vote", prompt: n.prompt, ...this.labels(n.options, open), assignees: this.allIds() });
        const index = open[Number(v.result!.winner)];
        await this.itemMoment(n.options[index]);
        return { kind: "option", index };
      }
      case "spotlight": {
        for (const l of n.lines ?? []) await this.line(l);
        const c = candidates(n, this.story);
        let who = c.auto ?? (c.ids.length === 1 ? c.ids[0] : undefined);
        if (!who) {
          const v = await this.task({
            control: "spotlight", prompt: n.prompt, assignees: this.allIds(), people: c.ids,
            options: c.ids.map((id) => this.player(id).name), marks: c.ids.map((id) => markFor(n.help, this.member(id))), why: c.ids.map((id) => markWhy(n.help, this.member(id))),
          });
          who = c.ids[Number(v.result!.winner)];
        }
        this.act(who);
        await this.show({ kind: "turn", id: this.nextId(), actor: who, prompt: n.prompt }, HUMAN_MS.turn);
        return { kind: "actor", id: who };
      }
      case "roll": return this.roll(n);
      case "dialogue": {
        for (const l of n.lines ?? []) await this.line(l);
        const actor = this.story.actor!;
        const open = openOptions(n.options, this.story);
        const v = await this.task({ control: "dialogue", prompt: n.prompt, character: n.character, actor, ...this.labels(n.options, open), assignees: [actor] });
        const index = open[Number(v.result!.winner)];
        this.act(actor);
        // The player reads their own sentence aloud; the TV shows it and does not speak it.
        await this.say(capitalize(roleById(this.member(actor).roleId)?.the ?? ""), resolve(n.options[index].label, this.story), "player", actor);
        return { kind: "option", index };
      }
      case "challenge":
        return { kind: "challenge", success: await this.challenge(n.challenge) };
      case "gifts": return this.gifts();
      case "blessings":
        for (const p of this.orderedPlayers()) {
          const text = BLESSINGS[p.traitId as keyof typeof BLESSINGS];
          this.blessings[p.id] = text;
          await this.blessing(p.id, text);
        }
        return next;
    }
  }

  /** Labels of the open options, with a small tag for options that are there because of something. */
  private labels(options: Option[], open: number[]) {
    return {
      options: open.map((i) => resolve(options[i].label, this.story)),
      tags: open.map((i) => options[i].tag ?? this.tagFor(options[i])),
    };
  }

  /** Who carries the item an option needs. */
  private itemHolder(o: Option): { id: string; item: NonNullable<ReturnType<typeof itemById>> } | undefined {
    const c = o.if;
    const item = c && ("item" in c ? itemById(c.item) : "actorItem" in c ? itemById(c.actorItem) : undefined);
    const holder = item && this.story.members.find((m) => m.items.includes(item.id));
    return item && holder ? { id: holder.id, item } : undefined;
  }

  /** The group chose what someone's item can do: that person and the item get a moment on the TV. */
  private async itemMoment(o: Option) {
    const h = this.itemHolder(o);
    if (!h) return;
    this.stats.itemsUsed++;
    this.act(h.id);
    await this.show({ kind: "turn", id: this.nextId(), actor: h.id, prompt: resolve(o.label, this.story), item: { icon: h.item.icon, name: h.item.name } }, HUMAN_MS.turn);
  }

  private tagFor(o: Option): string | undefined {
    const c = o.if;
    if (!c) return undefined;
    const h = this.itemHolder(o);
    if (h) return `${h.item.icon} ${h.item.name} · ${this.player(h.id).name}`;
    if ("item" in c || "actorItem" in c) return itemById("item" in c ? c.item : c.actorItem)?.name;
    if ("trait" in c) return traitById(c.trait)?.name;
    if ("actorTrait" in c) return traitName(c.actorTrait, this.member(this.story.actor!)?.roleId);
    return undefined;
  }

  /** The acting person tries something: use an item for sure, or roll the dice. */
  /**
   * The acting person tries something: use an item for sure, or roll the dice. After a miss the
   * group may send someone else to try once more.
   */
  private async roll(n: Extract<StoryNode, { kind: "roll" }>): Promise<Outcome> {
    for (const l of n.lines ?? []) await this.line(l);
    const first = this.story.actor!;
    const tried = [first];
    let actor = first;
    for (let attempt = 0; ; attempt++) {
      const r = await this.tryRoll(n, actor, attempt);
      const out = actor === first ? r : { ...r, actor };
      if (r.success) return out;
      const others = this.story.members.map((m) => m.id).filter((id) => !tried.includes(id));
      if (attempt > 0 || !others.length) return out;
      const again = await this.task({ control: "vote", prompt: "Nicht geschafft. Soll es noch jemand anderer probieren?", options: ["Ja, noch ein Versuch", "Nein, so lassen"], assignees: this.allIds() });
      if (Number(again.result!.winner) !== 0) return out;
      const v = await this.task({
        control: "spotlight", prompt: "Wer probiert es noch einmal?", assignees: this.allIds(), people: others,
        options: others.map((id) => this.player(id).name), marks: others.map((id) => markFor(n.help, this.member(id))), why: others.map((id) => markWhy(n.help, this.member(id))),
      });
      actor = others[Number(v.result!.winner)];
      tried.push(actor);
      await this.show({ kind: "turn", id: this.nextId(), actor, prompt: n.prompt }, HUMAN_MS.turn);
    }
  }

  private async tryRoll(n: Extract<StoryNode, { kind: "roll" }>, actor: string, attempt: number): Promise<Extract<Outcome, { kind: "roll" }>> {
    const setup = rollSetup(n, { ...this.story, actor });
    const info = this.rollInfo(setup);
    this.act(actor);
    if (setup.items.length) {
      const v = await this.task({
        control: "item", prompt: n.prompt, actor, roll: info, assignees: [actor],
        options: ["Würfeln", ...setup.items.map((it) => {
          const item = itemById(it.item)!;
          return `${item.icon} ${item.name} einsetzen${it.holder === actor ? "" : ` (von ${this.player(it.holder).name})`}`;
        })],
      });
      const k = Number(v.result!.winner);
      if (k > 0) {
        const it = setup.items[k - 1];
        const item = itemById(it.item)!;
        this.stats.itemsUsed++;
        this.addLog(resolve(`{Actor} setzte ${item.the} ein.`, this.story, actor));
        await this.show({ kind: "dice", id: this.nextId(), actor, dice: [], roll: info, value: 0, success: true, prompt: n.prompt, item: { holder: it.holder, name: item.name, icon: item.icon } }, HUMAN_MS.dice);
        return { kind: "roll", success: true, item: it };
      }
    }
    const v = await this.task({ control: "roll", prompt: n.prompt, actor, roll: info, label: "Würfeln", assignees: [actor] });
    // The practice round shows the same dice every time, so it can be explained.
    const fixed = n.dice?.[Math.min(attempt, n.dice.length - 1)];
    const dice = fixed ? v.result!.dice!.map(() => fixed) : v.result!.dice!;
    const r = rollResult(setup, dice);
    this.stats.rolls++;
    await this.show({ kind: "dice", id: this.nextId(), actor, dice, roll: info, value: r.value, success: r.success, prompt: n.prompt }, HUMAN_MS.dice);
    return { kind: "roll", success: r.success };
  }

  private rollInfo(setup: RollSetup): RollInfo {
    const m = this.member(setup.actor);
    const role = roleById(m.roleId);
    const reasons: string[] = [];
    if (setup.mode === "adv") reasons.push(`${traitName(m.traitId, m.roleId)}: 2 Würfel, der bessere zählt`);
    if (setup.mode === "dis") reasons.push(`${traitName(m.traitId, m.roleId)}: 2 Würfel, der schlechtere zählt`);
    if (setup.bonus) reasons.push(`${role?.name ?? ""}: +${setup.bonus}`);
    return { need: setup.need, mode: setup.mode, bonus: setup.bonus, reasons };
  }

  private async gifts(): Promise<Outcome> {
    const own: Record<string, string[]> = {};
    for (const m of this.story.members) own[m.id] = [...m.items.map((i) => `${itemById(i)?.icon ?? ""} ${itemById(i)?.name ?? i}`.trim()), "🎵 Ein Lied"];
    this.announce(this.story.members.flatMap((m) => [...m.items, ""].map((i) => ({ text: giftLine(i as ItemId | ""), kind: "narrator" as Voice, who: "Erzähler", mood: MOODS.gift }))));
    const v = await this.task({ control: "gift", prompt: "Was schenkst du dem Kind?", own, assignees: this.allIds() });
    const gifts: Record<string, ItemId | ""> = {};
    for (const m of this.story.members) gifts[m.id] = m.items[Number(v.result!.values?.[m.id] ?? 0)] ?? "";
    for (const p of this.orderedPlayers()) {
      this.act(p.id);
      await this.say("Erzähler", giftLine(gifts[p.id]), "narrator", p.id, MOODS.gift);
    }
    return { kind: "gifts", gifts };
  }

  /** A line of the story, in the form for the acting person. */
  private async line(l: Line) {
    await this.say(l.who, resolve(l.text, this.story), l.voice, l.voice === "player" ? this.story.actor : undefined, l.mood);
  }

  // ---------------------------------------------------------------- challenges

  private async challenge(key: ChallengeId): Promise<boolean> {
    const all = this.allIds();
    switch (key) {
      case "candles":
        return this.tries(key, () => ({ control: "sync", prompt: "Zündet eure Kerzen an, alle gleichzeitig!", label: "Kerze anzünden", windowMs: 3000, assignees: all }), together);
      case "choir":
        return this.tries(key, () => ({ control: "sync", prompt: "Halleluja! Alle gleichzeitig!", label: "Halleluja!", windowMs: 3000, assignees: all }), together);
      case "donkey":
        // A shared goal against the clock: fast tappers make up for slow ones.
        return this.tries(key, () => ({ control: "beat", prompt: "Tippt alle so schnell ihr könnt, damit der Esel über den Pass kommt!", label: "Hü!", taps: 8, limitMs: 15000, assignees: all }),
          (v) => Object.values(v.progress).reduce((a, b) => a + b, 0) >= (v.taps ?? 8) * v.assignees.length);
      case "password": {
        // One person knows the word and explains it, the others guess.
        const holder = this.story.actor ?? this.orderedPlayers()[0].id;
        const word = this.fresh("password", PASSWORDS);
        const others = shuffle(this.rng, PASSWORDS.filter((w) => w !== word)).slice(0, 3);
        const guessers = all.filter((id) => id !== holder);
        return this.tries(key, () => {
          const options = shuffle(this.rng, [word, ...others]);
          return { control: "secret", prompt: `Welches Wort meint ${this.player(holder).name}?`, options, answer: options.indexOf(word), secret: { holder, word }, assignees: guessers.length ? guessers : all };
        }, groupRight);
      }
      case "sheepCount":
        return this.tries(key, () => {
          // Far too many to count: the group estimates, and five off is still good.
          const sheep = 35 + Math.floor(this.rng() * 36);
          return { control: "guess", prompt: "Wie viele Schafe sind es? Schätzt!", min: 1, max: 150, start: 40, answer: sheep, sheep, range: 5, assignees: all };
        }, (v) => Object.values(v.result?.values ?? {}).some((x) => Math.abs(Number(x) - v.answer!) <= v.range!));
      case "herding":
        // Everyone guards a side of the field; a sheep that reaches the edge is gone.
        return this.tries(key, () => ({ control: "herd", prompt: "Treibt die Schafe zurück in den Pferch!", label: "Wuff!", herd: this.makeHerd(all), assignees: all }),
          (v) => v.herd!.sheep.filter((x) => x.state === "gone").length <= v.herd!.allowed);
      case "lantern": {
        const first = this.story.members.find((m) => roleById(m.roleId)?.group === "magus")?.id ?? all[0];
        const v = await this.task({ control: "pass", prompt: "Gib die Laterne an jemanden weiter, der sie noch nicht hatte.", holder: first, assignees: all });
        this.lanternChain = v.chain?.length ? v.chain : all;
        this.addLog(CHALLENGE_LOG.lantern[0]);
        await this.say("Gabriel", CHALLENGES.lantern.success[0], "gabriel", undefined, MOODS.result);
        return true;
      }
      case "starPath": {
        // The star shows the way; the group taps it in turn, in the order the lantern went round.
        const route = Array.from({ length: starPathLength(all.length) }, () => Math.floor(this.rng() * ARROWS.length));
        const turns = this.lanternChain ?? all;
        return this.tries(key, () => ({ control: "route", prompt: "Tippt den Weg des Sterns ein, jeder einen Schritt, der Reihe nach!", options: ARROWS, route, turns, assignees: all }),
          (v) => v.entries?.length === route.length && v.entries.every((d, i) => d === route[i]),
          () => this.show({ kind: "memo", id: this.nextId(), prompt: "Merkt euch den Weg des Sterns!", items: route.map((d) => ARROWS[d]) }, 3000 + 900 * route.length));
      }
    }
  }

  /**
   * The herding field: sides handed out, sixteen sheep. The first ones stroll off one by one; then
   * they come quicker and faster, at the end two at once. None may get away.
   */
  private makeHerd(ids: string[]): Herd {
    const n = Math.min(HERD_SIDES.length, Math.max(2, ids.length));
    const guard: Record<string, number> = {};
    shuffle(this.rng, [...ids]).forEach((id, i) => (guard[id] = i % n));
    // Every side gets at least three sheep; the rest at random.
    const count = 16;
    const sides = shuffle(this.rng, [...Array.from({ length: n * 3 }, (_, i) => i % n), ...Array.from({ length: count - n * 3 }, () => Math.floor(this.rng() * n))]);
    const at: number[] = [], pace: number[] = [];
    for (let i = 0, t = 2500; i < count; i++) {
      const p = i / (count - 1);
      at.push(t);
      pace.push(1 - 0.5 * p);
      // Gaps shrink from about 3 seconds to half a second; late on, a sheep often runs with the one before.
      const pair = p > 0.55 && this.rng() < 0.45 && sides[i + 1] !== sides[i];
      t += pair ? 0 : Math.round(3000 - 2400 * p + this.rng() * 600);
    }
    const runMs = 5000, restMs = 1200;
    return {
      sides: HERD_SIDES.slice(0, n), guard, sheep: sides.map((side) => ({ side, state: "wait" })), at, pace,
      runMs, runRealMs: Math.round(runMs * this.clock.scale), restMs, restRealMs: Math.round(restMs * this.clock.scale), allowed: 0,
    };
  }

  /** Game time of the running herd (it stands still while paused) and each dog's last run. */
  private herdTime = 0;
  private herdRest: Record<string, number> = {};

  /** Lets the sheep run off at their times; ends the task when every sheep is back or gone. */
  private async herdDriver(v: TaskView) {
    const h = v.herd!;
    this.herdTime = 0;
    this.herdRest = {};
    const tick = 100;
    // Starts before the task waits for input, so check only after the first tick.
    for (;;) {
      await this.clock.sleep(tick);
      if (this.pending?.id !== v.id || this.dead) return;
      if (this.paused) continue;
      this.herdTime += tick;
      let moved = false;
      h.sheep.forEach((x, i) => {
        if (x.state === "wait" && this.herdTime >= h.at[i]) { x.state = "run"; moved = true; }
        else if (x.state === "run" && this.herdTime >= h.at[i] + h.runMs * (h.pace?.[i] ?? 1)) { x.state = "gone"; moved = true; }
      });
      if (moved) this.changed();
      // Done when every sheep is back, or as soon as more got away than allowed.
      if (h.sheep.every((x) => x.state === "back" || x.state === "gone") || h.sheep.filter((x) => x.state === "gone").length > h.allowed) return this.resolvePending(v.id);
    }
  }

  private herdTap(c: TaskView, playerId: string) {
    const h = c.herd!;
    const side = h.guard[playerId];
    if (side === undefined) return;
    // The dog needs a moment after each run: tapping all the time does not help.
    const last = this.herdRest[playerId];
    if (last !== undefined && this.herdTime - last < h.restMs) return;
    this.herdRest[playerId] = this.herdTime;
    this.act(playerId);
    // The dog fetches the sheep on this side that ran off first.
    const i = h.sheep.findIndex((x) => x.state === "run" && x.side === side);
    if (i < 0) return;
    h.sheep[i].state = "back";
    h.sheep[i].by = playerId;
    c.progress[playerId] = (c.progress[playerId] ?? 0) + 1;
    if (h.sheep.every((x) => x.state === "back" || x.state === "gone")) this.resolvePending(c.id);
  }

  /**
   * A task the group can fail. Up to three tries; after a miss Gabriel says why and the group
   * tries again. After the third miss Gabriel helps (the story takes the "fail" way).
   */
  async tries(id: ChallengeId, make: (attempt: number) => TaskSpec, ok: (v: TaskView) => boolean, before?: (attempt: number) => Promise<void>): Promise<boolean> {
    const lines = CHALLENGES[id] as { intro?: string; fail: string[]; rescue: string; success: string[] };
    if (lines.intro) await this.say("Gabriel", lines.intro, "gabriel");
    for (let attempt = 1; ; attempt++) {
      await before?.(attempt);
      const view = await this.task({ ...make(attempt), attempt, attempts: MAX_ATTEMPTS }, ok);
      const success = ok(view);
      view.result!.success = success;
      if (success) {
        this.addLog(CHALLENGE_LOG[id][0]);
        await this.say("Gabriel", this.fresh(`success:${id}`, lines.success), "gabriel", undefined, MOODS.result);
        return true;
      }
      this.stats.failedAttempts++;
      if (attempt >= MAX_ATTEMPTS) {
        view.result!.rescued = true;
        this.addLog(CHALLENGE_LOG[id][1]);
        await this.say("Gabriel", lines.rescue, "gabriel", undefined, MOODS.result);
        return false;
      }
      await this.say("Gabriel", lines.fail[Math.min(attempt - 1, lines.fail.length - 1)], "gabriel", undefined, MOODS.result);
    }
  }

  // ---------------------------------------------------------------- primitives

  async say(who: string, text: string, voice: Voice = "narrator", speakerId?: string, mood?: string) {
    const clean = this.text(text);
    if (!clean) return;
    await this.step("say", async () => {
      const id = this.nextId();
      // A player's own sentence is never spoken by the TV: they read it themselves.
      this.current = { kind: "say", id, who, voice, text: clean, speakerId, mood, readAloud: voice === "player" || undefined };
      this.stats.spoken.push({ who, text: clean });
      const ms = speechMs(clean);
      this.stats.estimatedMs += ms;
      this.changed();
      await this.wait(id, this.tv() ? TV_LINE_MS : ms);
      return null;
    });
  }

  async verse(key: keyof typeof VERSES) {
    const v = VERSES[key];
    await this.step("verse", async () => {
      const id = this.nextId();
      this.current = { kind: "verse", id, ref: v.ref, text: v.text };
      const ms = speechMs(v.text) + 2000;
      this.stats.estimatedMs += ms;
      this.changed();
      await this.wait(id, this.tv() ? TV_LINE_MS : ms);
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

  /** Runs a task. With judge, the result says right away whether it worked, so the TV shows the verdict with it. */
  async task(spec: TaskSpec, judge?: (v: TaskView) => boolean): Promise<TaskView> {
    return this.step("task", async () => {
      const id = this.nextId();
      const view: TaskView = { ...spec, kind: "task", id, prompt: this.text(spec.prompt), done: [], progress: {}, chain: spec.holder ? [spec.holder] : undefined };
      if (spec.control === "route") view.entries = [];
      this.current = view;
      this.answers = {};
      this.stats.estimatedMs += spec.control === "pass" ? HUMAN_MS.pass * spec.assignees.length : HUMAN_MS[spec.control];
      this.changed();
      // The herd ends by itself once every sheep is back or gone; the timeout is only a safety net.
      const timeout = spec.herd ? 10 * 60000
        : spec.limitMs ?? spec.timeoutMs ?? DEFAULT_TIMEOUT[spec.control] * (spec.control === "pass" ? Math.max(1, spec.assignees.length - 1) : 1);
      if (spec.control === "herd") void this.herdDriver(view);
      await this.wait(id, timeout);
      this.fillMissing(view);
      view.result = this.result(view);
      if (spec.answer !== undefined) view.result!.answer = spec.answer;
      if (judge) {
        view.result!.success = judge(view);
        if (!view.result!.success && spec.attempt && spec.attempt >= (spec.attempts ?? 1)) view.result!.rescued = true;
      }
      this.changed();
      return view;
    });
  }

  /** Raw answers of the current task. */
  answers: Record<string, number | string> = {};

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
      await this.wait(id, this.tv() ? TV_LINE_MS : ms);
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
      case "herd":
        this.herdTap(c, playerId);
        break;
      case "vote": case "secret": case "spotlight": case "item": case "dialogue": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n >= (c.options?.length ?? 0)) return;
        this.markDone(c, playerId, n);
        break;
      }
      case "gift": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n >= (c.own?.[playerId]?.length ?? 0)) return;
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
      case "tap": case "roll":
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

  /** The TV finished reading a text aloud, or someone tapped Weiter after reading it. */
  spoken(stepId: string) {
    const c = this.current;
    if (this.paused || !("id" in c) || c.id !== stepId) return;
    if (c.kind === "say" || c.kind === "verse" || c.kind === "blessing") this.resolvePending(stepId);
  }

  /** The TV has no voice for this line: show "read aloud" and a Weiter button on the phones. */
  readAloud(stepId: string) {
    const c = this.current;
    if ((c.kind === "say" || c.kind === "verse" || c.kind === "blessing") && c.id === stepId && !c.readAloud) {
      c.readAloud = true;
      this.changed();
    }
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

  // ---------------------------------------------------------------- helpers

  allIds() {
    return this.orderedPlayers().map((p) => p.id);
  }

  orderedPlayers() {
    const order = ["mary", "joseph", "shepherd", "magus", "shepherdess", "wise_woman", "shepherd_boy"];
    return [...this.players].sort((a, b) => order.indexOf(a.roleId ?? "") - order.indexOf(b.roleId ?? ""));
  }

  simple(playerId: string) {
    const p = this.players.find((x) => x.id === playerId);
    return !!p && isSimple(p.name);
  }

  /** A line nobody heard in an earlier round, if there is one. */
  fresh(category: string, items: readonly string[]): string {
    // While replaying the line is never shown, and the history must not count it twice.
    return this.opts.history && !this.replaying ? this.opts.history.fresh(category, items, this.rng) : pick(this.rng, items);
  }

  addLog(line: string) {
    const ch = this.chapters.at(-1);
    if (ch) ch.lines.push(line);
    if (!this.replaying) this.opts.onLog?.(line);
  }

  /** Guards against stray template syntax reaching the TV. */
  text(t: string): string {
    const out = (t ?? "").trim();
    if (/\{[A-Za-z_]+\}/.test(out)) this.stats.errors.push(`leftover placeholder: ${out}`);
    return out;
  }

  player(id: string): Player {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new Error("Unbekannter Mitspieler.");
    return p;
  }

  private member(id: string) {
    const m = this.story.members.find((x) => x.id === id);
    if (!m) throw new Error(`no member ${id}`);
    return m;
  }

  nextId() {
    return `${this.prefix}${++this.stepSeq}`;
  }

  act(playerId: string) {
    if (this.chapter) this.stats.actsByChapter[this.chapter.index]?.add(playerId);
  }

  /** Carries the story's view of the party back to the players (items) and the keepsake (log). */
  private sync() {
    for (const m of this.story.members) {
      const p = this.players.find((x) => x.id === m.id);
      if (p) p.items = [...m.items];
    }
    while (this.logged < this.story.log.length) this.addLog(this.story.log[this.logged++]);
  }

  /** Tells the voice renderer what is coming: the lines of the next few nodes, every branch. */
  private announceAhead(from: string, depth: number) {
    if (!this.opts.onUpcoming || this.replaying || this.dead) return;
    const out: SpokenLine[] = [];
    const seen = new Set<string>();
    let level = [from];
    for (let d = 0; d < depth && level.length; d++) {
      const nextLevel: string[] = [];
      for (const id of level) {
        const n = this.graph[id];
        if (!n || seen.has(id)) continue;
        seen.add(id);
        for (const l of nodeLines(n)) out.push({ text: resolve(l.text, this.story), kind: l.voice, who: l.who, mood: l.mood });
        if (n.kind === "challenge") {
          const c = CHALLENGES[n.challenge] as { intro?: string; fail: string[]; rescue: string; success: string[] };
          for (const t of [c.intro, ...c.success, ...c.fail, c.rescue]) if (t) out.push({ text: t, kind: "gabriel", who: "Gabriel", mood: t === c.intro ? undefined : MOODS.result });
        }
        nextLevel.push(...targets(n));
      }
      level = nextLevel;
    }
    this.announce(out.filter((l) => l.kind !== "player"));
  }

  announce(lines: SpokenLine[]) {
    if (!this.opts.onUpcoming || this.replaying || this.dead) return;
    const ready = lines.map((l) => ({ ...l, text: (l.text ?? "").trim() })).filter((l) => l.text && !/\{[A-Za-z_]+\}/.test(l.text));
    if (ready.length) this.opts.onUpcoming(ready);
  }

  /** The keepsake: what happened in each chapter, and what everyone gave the child. */
  private makeKeepsake(): Keepsake {
    const paras = this.chapters.filter((c) => c.lines.length).map((c) => `${c.title}. ${c.lines.join(" ")}`);
    const gifts = this.orderedPlayers().map((p) => {
      const g = this.story.gifts[p.id];
      const who = roleById(p.roleId)?.the ?? p.name;
      return g ? `${who} schenkte ${itemById(g)?.the ?? g}` : `${who} schenkte ein Lied`;
    });
    if (gifts.length) paras.push(`${capitalize(gifts.join(", "))}.`);
    return { title: "Unsere Reise nach Bethlehem", story: paras.join("\n\n") };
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
    if (c.control === "sync" || c.control === "beat" || c.control === "route" || c.control === "herd") return;
    for (const a of c.assignees) {
      if (c.done.includes(a)) continue;
      switch (c.control) {
        case "vote": case "secret": case "spotlight": case "dialogue":
          this.answers[a] = Math.floor(this.rng() * (c.options?.length ?? 1));
          break;
        case "guess": this.answers[a] = c.start ?? 10; break;
        case "roll": case "tap": this.answers[a] = 1; break;
        // Nobody decided: roll the dice, give the first thing in the bag.
        default: this.answers[a] = 0;
      }
    }
  }

  private result(c: TaskView): TaskView["result"] {
    if (c.control === "vote" || c.control === "secret" || c.control === "spotlight" || c.control === "item" || c.control === "dialogue") {
      const counts = (c.options ?? []).map((_, i) => Object.values(this.answers).filter((v) => v === i).length);
      const max = Math.max(...counts);
      const top = counts.map((n, i) => (n === max ? i : -1)).filter((i) => i >= 0);
      return { counts, winner: String(pick(this.rng, top)), values: { ...this.answers } };
    }
    if (c.control === "roll") {
      const dice = Array.from({ length: c.roll?.mode === "normal" ? 1 : 2 }, () => 1 + Math.floor(this.rng() * 6));
      return { dice, values: { ...this.answers } };
    }
    return { values: { ...this.answers } };
  }
}
