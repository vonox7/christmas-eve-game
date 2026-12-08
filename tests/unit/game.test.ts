// Engine rules, one at a time, without playing a whole evening.
import { describe, expect, test } from "bun:test";
import { TRAITS } from "../../server/content/cast.ts";
import { Bots } from "../../server/engine/bots.ts";
import { Game } from "../../server/engine/game.ts";
import { type Herd, isSimple, type TaskSpec, type TaskView } from "../../server/engine/types.ts";
import { makeClock, seededRng } from "../../server/engine/util.ts";
import { ITEMS, ITEMS_EACH } from "../../server/story/items.ts";
import type { Graph } from "../../server/story/rules.ts";
import { NAMES, simulate } from "../helpers.ts";

const ROLES = ["mary", "joseph", "shepherd", "magus", "shepherdess", "wise_woman", "shepherd_boy"];

function lobby(n: number, seed = 1, extra: Partial<ConstructorParameters<typeof Game>[0]> = {}) {
  const g = new Game({ clock: makeClock(0.001), rng: seededRng(seed), ...extra });
  for (let i = 0; i < n; i++) g.setRole(g.addPlayer(NAMES[i]).id, ROLES[i]);
  return g;
}

/** Cards and items for everyone, as the phones would pick them. */
function ready(g: Game) {
  g.startTraits();
  for (const p of g.players) {
    const taken = new Set(g.players.map((x) => x.traitId));
    g.pickTrait(p.id, p.hand!.find((t) => !taken.has(t))!);
    for (let k = 0; k < ITEMS_EACH; k++) g.pickItem(p.id, g.freeItems()[0]);
  }
}

/** Starts a task and returns its live view, plus the promise of its end. */
async function startTask(g: Game, spec: Omit<TaskSpec, "assignees"> & { assignees?: string[] }) {
  const done = g.task({ assignees: g.allIds(), timeoutMs: 60000, ...spec });
  await Bun.sleep(0); // steps start after a pause check
  return { view: g.current as TaskView, done };
}

describe("lobby", () => {
  test("names must be unique (also in other case), seats are limited", () => {
    const g = lobby(0);
    g.addPlayer("Anna");
    expect(() => g.addPlayer("anna")).toThrow("vergeben");
    for (const n of ["B", "C", "D", "E", "F", "G"]) g.addPlayer(n);
    expect(() => g.addPlayer("H")).toThrow("Höchstens 7");
  });
  test("start needs Maria and Josef and roles for all", () => {
    const g = lobby(0);
    const a = g.addPlayer("Anna");
    expect(g.canStart()).toContain("mindestens 2");
    const b = g.addPlayer("Ben");
    expect(g.canStart()).toContain("Rolle");
    g.setRole(a.id, "mary");
    g.setRole(b.id, "shepherd");
    expect(g.canStart()).toContain("Maria und Josef");
    expect(() => g.setRole(b.id, "mary")).toThrow("vergeben");
    g.setRole(b.id, "joseph");
    expect(g.canStart()).toBeNull();
  });
  test("roles on offer grow with the group", () => {
    expect(lobby(2).rolesOnOffer().map((r) => r.id)).toEqual(["mary", "joseph", "shepherd", "magus"]);
    expect(lobby(6).rolesOnOffer()).toHaveLength(6);
  });
  test("Mama and Papa get the simple phone", () => {
    for (const n of ["Mama", "papa", " PAPA "]) expect(isSimple(n)).toBe(true);
    for (const n of ["Mamamia", "Oma", "Papa Joe"]) expect(isSimple(n)).toBe(false);
    const g = lobby(0);
    const m = g.addPlayer("Mama");
    const v = g.addPlayer("Valentin");
    expect(g.simple(m.id)).toBe(true);
    expect(g.simple(v.id)).toBe(false);
  });
});

describe("personality cards", () => {
  for (const n of [2, 4, 7]) {
    test(`${n} players: three cards each, everyone can end up with a different one`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const g = lobby(n, seed);
        g.startTraits();
        for (const p of g.players) expect(p.hand).toHaveLength(3);
        if (n * 3 <= TRAITS.length) expect(new Set(g.players.flatMap((p) => p.hand!)).size).toBe(n * 3);
        // Worst case: everybody grabs a card someone else would need.
        for (const p of g.players) {
          const taken = new Set(g.players.map((x) => x.traitId));
          const free = p.hand!.filter((c) => !taken.has(c));
          expect(free.length, `seed ${seed}`).toBeGreaterThan(0);
          g.pickTrait(p.id, free[free.length - 1]);
        }
        expect(new Set(g.players.map((p) => p.traitId)).size).toBe(n);
      }
    });
  }
  test("cannot take a card that is not in your hand or already taken", () => {
    const g = lobby(7, 3);
    g.startTraits();
    const [a, b] = g.players;
    const notMine = TRAITS.map((t) => t.id).find((id) => !a.hand!.includes(id))!;
    expect(() => g.pickTrait(a.id, notMine)).toThrow("nicht");
    const shared = a.hand!.find((c) => b.hand!.includes(c));
    if (shared) {
      g.pickTrait(a.id, shared);
      expect(() => g.pickTrait(b.id, shared)).toThrow("schon");
    }
  });
});

describe("packing", () => {
  test("one thing each, every thing only once, another tap swaps, tap again to unpack", () => {
    const g = lobby(2);
    g.startTraits();
    const [a, b] = g.players;
    expect(() => g.pickItem(a.id, "seil")).toThrow("Karte");
    g.pickTrait(a.id, a.hand![0]);
    g.pickTrait(b.id, b.hand![0]);
    g.pickItem(a.id, "seil");
    expect(() => g.pickItem(b.id, "seil")).toThrow("schon jemand");
    g.pickItem(a.id, "brot");
    expect(a.packed).toEqual(["brot"]); // swapped: the rope is free again
    g.pickItem(b.id, "seil");
    expect(() => g.pickItem(a.id, "gibtsnicht")).toThrow();
    g.pickItem(a.id, "brot");
    expect(a.packed).toEqual([]);
    expect(g.allReady()).toBe(false);
    g.pickItem(a.id, "honig");
    expect(g.allReady()).toBe(true);
    expect(g.freeItems()).toHaveLength(ITEMS.length - 2);
  });
  test("seven players can always pack, and there is still a choice", () => {
    const g = lobby(7);
    ready(g);
    expect(g.allReady()).toBe(true);
    expect(g.freeItems()).toHaveLength(ITEMS.length - 7);
  });
});

describe("tasks", () => {
  test("vote ignores invalid answers and strangers, resolves when all voted", async () => {
    const g = lobby(3);
    const { view, done } = await startTask(g, { control: "vote", prompt: "?", options: ["A", "B"] });
    const [a, b, c] = g.allIds();
    g.answer(a, view.id, 5);
    g.answer("nobody", view.id, 0);
    g.answer(a, "wrong-step", 0);
    expect(view.done).toEqual([]);
    g.answer(a, view.id, 1);
    g.answer(a, view.id, 0); // second vote does not count
    g.answer(b, view.id, 1);
    g.answer(c, view.id, 0);
    const r = await done;
    expect(r.result?.counts).toEqual([1, 2]);
    expect(r.result?.winner).toBe("1");
  });
  test("guess is clamped to the range", async () => {
    const g = lobby(2);
    const { view, done } = await startTask(g, { control: "guess", prompt: "?", min: 1, max: 50 });
    g.answer(g.allIds()[0], view.id, 999);
    g.answer(g.allIds()[1], view.id, "abc");
    g.answer(g.allIds()[1], view.id, -3);
    const r = await done;
    expect(Object.values(r.result!.values!)).toEqual([50, 1]);
  });
  test("gift: everyone picks from their own bag", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    const { view, done } = await startTask(g, { control: "gift", prompt: "?", own: { [a]: ["Seil", "Lied"], [b]: ["Lied"] } });
    g.answer(b, view.id, 1); // b has only one choice
    g.answer(a, view.id, 1);
    g.answer(b, view.id, 0);
    expect((await done).result!.values).toEqual({ [a]: 1, [b]: 0 });
  });
  test("roll: the dice are rolled when the acting person taps (one or two)", async () => {
    const g = lobby(2);
    const [a] = g.allIds();
    for (const mode of ["normal", "adv"] as const) {
      const { view, done } = await startTask(g, { control: "roll", prompt: "?", assignees: [a], roll: { need: 4, mode, bonus: 0, reasons: [] } });
      g.answer(a, view.id, 1);
      const dice = (await done).result!.dice!;
      expect(dice).toHaveLength(mode === "normal" ? 1 : 2);
      for (const d of dice) expect(d).toBeOneOf([1, 2, 3, 4, 5, 6]);
    }
  });
  test("lantern: only the holder passes, nobody gets it twice", async () => {
    const g = lobby(3);
    const [a, b, c] = g.allIds();
    const { view, done } = await startTask(g, { control: "pass", prompt: "?", holder: a });
    g.answer(b, view.id, c); // not the holder
    g.answer(a, view.id, a); // to oneself
    expect(view.chain).toEqual([a]);
    g.answer(a, view.id, b);
    g.answer(b, view.id, a); // already had it
    g.answer(b, view.id, c);
    await done;
    expect(view.chain).toEqual([a, b, c]);
  });
  test("a timeout fills in sensible answers so the story goes on", async () => {
    const g = lobby(3);
    const r = await g.task({ control: "vote", prompt: "?", options: ["Brot", "Decke"], assignees: g.allIds(), timeoutMs: 50 });
    expect(Object.keys(r.result!.values!)).toHaveLength(3);
    for (const v of Object.values(r.result!.values!)) expect([0, 1]).toContain(v as number);
    // Nobody decided about the item: roll the dice instead.
    const i = await g.task({ control: "item", prompt: "?", options: ["Würfeln", "Seil einsetzen"], assignees: [g.allIds()[0]], timeoutMs: 20 });
    expect(i.result!.winner).toBe("0");
  });
});

describe("reading aloud", () => {
  test("without a voice the TV asks to read aloud; Weiter (or the TV) moves on", async () => {
    const g = lobby(2, 1, { tvConnected: () => true });
    const said = g.say("Erzähler", "Es war einmal.");
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "say") throw new Error("no say");
    expect(c.readAloud).toBeUndefined();
    g.readAloud("other-step");
    expect(c.readAloud).toBeUndefined();
    g.readAloud(c.id);
    expect(c.readAloud).toBe(true);
    // With a TV there is no timer: it waits for Weiter.
    await Bun.sleep(30);
    expect(g.current).toBe(c);
    g.spoken(c.id);
    await said;
  });
  test("a player's own sentence is never voiced: it is read aloud from the start", async () => {
    const g = lobby(2, 1, { tvConnected: () => true });
    const said = g.say("Maria", "Hallo!", "player", g.allIds()[0]);
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "say") throw new Error("no say");
    expect(c.readAloud).toBe(true);
    g.spoken(c.id);
    await said;
  });
});

describe("sing-along", () => {
  test("next verse; after the last one the song ends", async () => {
    const g = lobby(2);
    const done = g.song("o_how_joyfully");
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "song") throw new Error("no song");
    g.previousVerse(c.id);
    expect(c.verse).toBe(0);
    g.continueSong(c.id);
    expect(c.verse).toBe(1);
    g.previousVerse(c.id);
    expect(c.verse).toBe(0);
    for (let i = 0; i < c.verses.length; i++) g.continueSong(c.id);
    await done;
    expect(c.verse).toBe(c.verses.length - 1);
  });
  test("ending early works from any verse", async () => {
    const g = lobby(2);
    const done = g.song("come_little_children");
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "song") throw new Error("no song");
    g.endSong(c.id);
    await done;
    g.continueSong("stale-id"); // a late tap from a phone does nothing
  });
});

describe("challenges", () => {
  test("a missed challenge is tried again; after the third miss Gabriel helps (fail way)", async () => {
    const g = lobby(2);
    const tries: number[] = [];
    const ok = await g.tries("candles", (attempt) => { tries.push(attempt); return { control: "sync", prompt: "?", assignees: g.allIds(), timeoutMs: 20 }; }, () => false);
    expect(tries).toEqual([1, 2, 3]);
    expect(ok).toBe(false);
    expect(g.stats.failedAttempts).toBe(3);
  });
  test("star path: only the player whose turn it is may tap, a wrong turn ends the try", async () => {
    const g = lobby(3);
    const [a, b, c] = g.allIds();
    const { view, done } = await startTask(g, { control: "route", prompt: "?", options: ["←", "↑", "→"], route: [0, 2, 1], turns: [b, c, a] });
    g.answer(a, view.id, 0); // not a's turn
    expect(view.entries).toEqual([]);
    g.answer(b, view.id, 0);
    g.answer(c, view.id, 0); // wrong: should be 2
    const r = await done;
    expect(r.entries).toEqual([0, 0]);
  });
  test("shared beat goal: fast tappers make up for slow ones", async () => {
    const g = lobby(2);
    const [a] = g.allIds();
    const { view, done } = await startTask(g, { control: "beat", prompt: "?", taps: 3, limitMs: 60000 });
    for (let i = 0; i < 6; i++) g.answer(a, view.id, 1);
    await done;
    expect(view.progress[a]).toBe(6);
  });
  test("herding: the dog fetches a sheep running to its side; resting dogs and other sides do nothing", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    // Two sheep run left at once, one runs right; nobody guards the right side in time.
    const herd: Herd = {
      sides: ["Links", "Rechts"], guard: { [a]: 0, [b]: 1 }, at: [100, 100, 100], runMs: 3000, runRealMs: 0, restMs: 1500, restRealMs: 0, allowed: 2,
      sheep: [{ side: 0, state: "wait" }, { side: 0, state: "wait" }, { side: 1, state: "wait" }],
    };
    const { view, done } = await startTask(g, { control: "herd", prompt: "?", herd });
    g.answer(b, view.id, 1); // nothing runs yet: b's dog runs for nothing and rests
    while (herd.sheep[0].state === "wait") await Bun.sleep(1);
    g.answer(a, view.id, 1);
    g.answer(a, view.id, 1); // the dog is still on its way back
    expect(herd.sheep.map((x) => x.state)).toEqual(["back", "run", "run"]);
    expect(herd.sheep[0].by).toBe(a);
    expect(view.progress[a]).toBe(1);
    await done;
    expect(herd.sheep.map((x) => x.state)).toEqual(["back", "gone", "gone"]);
  });
  test("herding: the task ends as soon as every sheep is back", async () => {
    const g = lobby(2);
    const [a] = g.allIds();
    const herd: Herd = {
      sides: ["Links", "Rechts"], guard: { [a]: 0 }, at: [100], runMs: 600000, runRealMs: 0, restMs: 0, restRealMs: 0, allowed: 0,
      sheep: [{ side: 0, state: "wait" }],
    };
    const { view, done } = await startTask(g, { control: "herd", prompt: "?", herd });
    while (herd.sheep[0].state === "wait") await Bun.sleep(1);
    g.answer(a, view.id, 1);
    expect((await done).herd!.sheep[0].state).toBe("back");
  });
});

describe("the story on a small graph", () => {
  // Someone steps forward, tries something (item or dice), and says something.
  const graph: Graph = {
    s: { id: "s", kind: "title", chapter: 1, title: "T", subtitle: "", next: "who" },
    who: { id: "who", kind: "spotlight", prompt: "Wer?", help: { items: ["seil"] }, next: "try" },
    try: { id: "try", kind: "roll", prompt: "Klappt es?", need: 4, help: { items: ["seil"], traits: ["dreamer"] }, success: "talk", fail: "talk" },
    talk: { id: "talk", kind: "dialogue", character: "Wirt", prompt: "Was sagst du?", options: [{ label: { m: "Ich bin müde.", f: "Ich bin auch müde." }, next: "end" }] },
    end: { id: "end", kind: "end" },
  };
  async function play(seed: number, itemRate: number) {
    let bots: Bots | undefined;
    const g = new Game({ clock: makeClock(0.0005), rng: seededRng(seed), graph, start: "s", onChange: () => bots?.react() });
    bots = new Bots(g, { rng: seededRng(seed), itemRate, autoSong: true });
    for (let i = 0; i < 3; i++) g.setRole(g.addPlayer(NAMES[i], { bot: true }).id, ROLES[i]);
    g.startTraits();
    for (let i = 0; i < 2000 && !g.allReady(); i++) await g.clock.sleep(50);
    // Make sure someone has the rope.
    const holder = g.players.find((p) => p.packed.includes("seil"));
    if (!holder) g.pickItem(g.players[0].id, "seil");
    await g.run();
    return g;
  }
  test("using the rope: sure success, and the rope is gone", async () => {
    const g = await play(3, 1);
    expect(g.stats.errors).toEqual([]);
    expect(g.stats.itemsUsed).toBe(1);
    expect(g.players.some((p) => p.items.includes("seil"))).toBe(false);
    expect(g.chapters[0].lines.join(" ")).toContain("das Seil ein");
  });
  test("rolling instead: the rope stays, and the sentence fits the role", async () => {
    const g = await play(4, 0);
    // One roll, or two when the group sent someone else after a miss.
    expect([1, 2]).toContain(g.stats.rolls);
    expect(g.players.some((p) => p.items.includes("seil"))).toBe(true);
    const own = g.stats.spoken.at(-1)!;
    expect(["Ich bin müde.", "Ich bin auch müde."]).toContain(own.text);
    const actor = g.story.actor!;
    expect(own.text).toBe(g.player(actor).roleId === "mary" ? "Ich bin auch müde." : "Ich bin müde.");
  });
});

describe("pause, save, undo", () => {
  test("time stands still while paused, and inputs wait", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    g.setPaused(true);
    const { view, done } = await startTask(g, { control: "tap", prompt: "?", timeoutMs: 30 });
    await Bun.sleep(20); // the timeout (30 game ms × 0.001) would long be over
    g.answer(a, view.id, 1);
    expect(view.done).toEqual([]);
    g.setPaused(false);
    g.answer(a, view.id, 1);
    g.answer(b, view.id, 1);
    expect((await done).done).toEqual([a, b]);
  });

  test("a saved game replays to the same point, and undo asks the last question again", async () => {
    const done = await simulate({ players: 3, seed: 4 });
    const snap = done.snapshot();
    expect(snap.journal.length).toBeGreaterThan(100);
    expect(snap.players.every((p) => p.packed.length === ITEMS_EACH)).toBe(true);

    // Restore the finished game: it replays without waiting and ends identically.
    const replay = new Game({ clock: makeClock(1), rng: seededRng(1), snapshot: structuredClone(snap) });
    const started = Date.now();
    await replay.run();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(replay.phase).toBe("end");
    expect(replay.stats.path).toEqual(done.stats.path);
    expect(replay.story).toEqual(done.story);
    expect(replay.players.map((p) => p.items)).toEqual(done.players.map((p) => p.items));
    expect(replay.keepsake).toEqual(done.keepsake);

    // Undo: cut at the last answered step; the game continues live exactly there.
    const at = Game.undoIndex(snap.journal);
    expect(["task", "song"]).toContain(snap.journal[at].k);
    const cut = { ...structuredClone(snap), journal: snap.journal.slice(0, at) };
    let bots: Bots | undefined;
    const again = new Game({ clock: makeClock(0.0005), rng: seededRng(1), snapshot: cut, onChange: () => bots?.react() });
    bots = new Bots(again, { rng: seededRng(8), autoSong: true });
    await again.run();
    expect(again.phase).toBe("end");
    expect(again.stats.path.slice(0, 50)).toEqual(done.stats.path.slice(0, 50));
  });

  test("a stopped game object never continues", async () => {
    const g = lobby(2);
    const t = g.task({ control: "tap", prompt: "?", assignees: g.allIds(), timeoutMs: 10 });
    await Bun.sleep(0);
    g.dispose();
    const r = await Promise.race([t.then(() => "went on"), Bun.sleep(60).then(() => "stopped")]);
    expect(r).toBe("stopped");
  });
});

// Keep the helper used even when a test above is skipped.
void ready;
