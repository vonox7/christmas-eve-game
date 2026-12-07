// Engine rules, one at a time, without playing a whole game.
import { describe, expect, test } from "bun:test";
import { TRAITS } from "../../server/content/cast.ts";
import { Game, scriptMoods } from "../../server/engine/game.ts";
import type { TaskSpec, TaskView } from "../../server/engine/types.ts";
import { makeClock, seededRng } from "../../server/engine/util.ts";
import { OfflineNarrator } from "../../server/narrator/offline.ts";
import { NAMES } from "../helpers.ts";

function lobby(n: number, seed = 1) {
  const g = new Game({ narrator: new OfflineNarrator(seededRng(seed)), clock: makeClock(0.001), rng: seededRng(seed) });
  const roles = ["mary", "joseph", "shepherd", "magus", "shepherdess", "wise_woman", "shepherd_boy"];
  for (let i = 0; i < n; i++) g.setRole(g.addPlayer(NAMES[i]).id, roles[i]);
  return g;
}

/** Starts a task and returns its live view, plus the promise of its end. */
async function startTask(g: Game, spec: Omit<TaskSpec, "assignees"> & { assignees?: string[] }) {
  const done = g.task({ assignees: g.allIds(), timeoutMs: 60000, ...spec });
  await Bun.sleep(0); // steps start after a pause check
  return { view: g.current as TaskView, done };
}

describe("lobby", () => {
  test("names must be unique, seats are limited", () => {
    const g = lobby(0);
    g.addPlayer("Anna");
    expect(() => g.addPlayer("Anna")).toThrow("vergeben");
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
        expect(g.allTraitsPicked()).toBe(true);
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
  test("beat needs the given number of taps per player", async () => {
    const g = lobby(2);
    const { view, done } = await startTask(g, { control: "beat", prompt: "?", taps: 3 });
    const [a, b] = g.allIds();
    for (let i = 0; i < 5; i++) g.answer(a, view.id, 1);
    expect(view.progress[a]).toBe(3);
    expect(view.done).toEqual([a]);
    for (let i = 0; i < 3; i++) g.answer(b, view.id, 1);
    await done;
    expect(view.done).toEqual([a, b]);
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
    const r = await g.task({ control: "pack", prompt: "?", options: ["Brot", "Decke"], assignees: g.allIds(), timeoutMs: 50 });
    expect(Object.keys(r.result!.values!)).toHaveLength(3);
    for (const v of Object.values(r.result!.values!)) expect([0, 1]).toContain(v as number);
  });
  test("answer to reveal travels with the result", async () => {
    const g = lobby(2);
    const r = await g.task({ control: "find", prompt: "?", options: ["a", "b", "c"], answer: 2, assignees: g.allIds(), timeoutMs: 20 });
    expect(r.result?.answer).toBe(2);
  });
});

describe("speaking", () => {
  test("a suggestion tapped on the phone counts as said, but only from the speaker", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    const said = g.listen(a, "Sag was", ["Hallo Wirt", "Guten Abend"], "Wirt");
    await Bun.sleep(0);
    const c = g.current as { id: string };
    g.suggest(b, c.id, "Hallo Wirt");
    g.suggest(a, c.id, "Etwas anderes");
    g.suggest(a, c.id, "Guten Abend");
    expect(await said).toBe("Guten Abend");
  });
  test("silence falls back to the first suggestion", async () => {
    const g = lobby(2);
    const said = g.listen(g.allIds()[0], "Sag was", ["Hallo Wirt"], "Wirt");
    await Bun.sleep(0);
    g.heard((g.current as { id: string }).id, "   ");
    expect(await said).toBe("Hallo Wirt");
  });
});

describe("moods", () => {
  test("Claude's moods are matched to fields, innkeepers and answer options", () => {
    const m = scriptMoods({
      intro: "Es war Nacht.", innkeeper1: { name: "Benjamin", greeting: "Voll!" },
      routes: [{ label: "Links", outcome: "Sie gingen links." }],
      moods: [{ field: "intro", mood: "leise" }, { field: "innkeeper1", mood: "genervt" }, { field: "Links", mood: "zuversichtlich" }, { field: "gibtsnicht", mood: "x" }],
    });
    expect([...m]).toEqual([["Es war Nacht.", "leise"], ["Voll!", "genervt"], ["Sie gingen links.", "zuversichtlich"]]);
    expect(scriptMoods({ intro: "x" }).size).toBe(0);
  });
});

describe("sing-along", () => {
  test("any phone turns to the next verse; after the last one the song ends", async () => {
    const g = lobby(2);
    const done = g.song("o_how_joyfully");
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "song") throw new Error("no song");
    expect(c.verse).toBe(0);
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
  test("a missed challenge is tried again, and the third try always counts", async () => {
    const g = lobby(2);
    const tries: number[] = [];
    const run = g.challenge("candles", (attempt) => { tries.push(attempt); return { control: "sync", prompt: "?", assignees: g.allIds(), timeoutMs: 20 }; }, () => false);
    const v = await run;
    expect(tries).toEqual([1, 2, 3]);
    expect(v.result?.success).toBe(false);
    expect(v.result?.rescued).toBe(true);
    expect(g.log.at(-1)).toContain("himmlischer Hilfe");
  });
  test("taps together pass, taps far apart do not", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    const { view, done } = await startTask(g, { control: "sync", prompt: "?", windowMs: 3000 });
    g.answer(a, view.id, 1);
    g.answer(b, view.id, 1);
    const r = await done;
    const t = Object.values(r.result!.values!).map(Number);
    expect(Math.max(...t) - Math.min(...t)).toBeLessThan(3000);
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
  test("lost sheep hints: the first try leaves two places open, later tries only one", async () => {
    const { sheepClues } = await import("../../server/content/challenges.ts");
    const places = ["Hinter dem Busch", "Am Brunnen", "Unter dem Olivenbaum", "Hinter dem Felsen", "Beim Lagerfeuer", "Im Heuhaufen"];
    for (const n of [2, 3, 7]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const first = sheepClues(places, 2, ids, 1, [0, 1, 2, 3, 4, 5]);
      const later = sheepClues(places, 2, ids, 2, [0, 1, 2, 3, 4, 5]);
      for (const id of ids) expect(first[id].length).toBeGreaterThan(0);
      expect(new Set(Object.values(first).flat()).size).toBe(4);
      expect(new Set(Object.values(later).flat()).size).toBe(5);
      expect(Object.values(later).flat().join(" ")).not.toContain("olivenbaum");
    }
  });
});

describe("speaking: the microphone waits for the button", () => {
  test("only the speaker (or the TV) opens the microphone", async () => {
    const g = lobby(2);
    const [a, b] = g.allIds();
    const said = g.listen(a, "Sag was", ["Hallo"], "Wirt");
    await Bun.sleep(0);
    const c = g.current;
    if (c.kind !== "listen") throw new Error("no listen");
    expect(c.mic).toBe(false);
    g.mic(c.id, true, b);
    expect(c.mic).toBe(false);
    g.mic(c.id, true, a);
    expect(c.mic).toBe(true);
    g.heard(c.id, "Guten Abend");
    expect(await said).toBe("Guten Abend");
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
    const { simulate } = await import("../helpers.ts");
    const { Bots } = await import("../../server/engine/bots.ts");
    const done = await simulate({ players: 3, seed: 4 });
    const snap = done.snapshot();
    expect(snap.journal.length).toBeGreaterThan(50);

    // Restore the finished game: it replays without waiting and ends identically.
    const replay = new Game({ narrator: new OfflineNarrator(seededRng(99)), clock: makeClock(1), rng: seededRng(1), snapshot: structuredClone(snap) });
    const started = Date.now();
    await replay.run();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(replay.phase).toBe("end");
    expect(replay.log).toEqual(done.log);
    expect(replay.keptMishears).toEqual(done.keptMishears);
    expect(replay.players.map((p) => p.item)).toEqual(done.players.map((p) => p.item));
    expect(replay.keepsake).toEqual(done.keepsake);

    // Undo: cut at the last answered step; the game continues live exactly there.
    const at = Game.undoIndex(snap.journal);
    expect(["task", "listen", "song"]).toContain(snap.journal[at].k);
    const cut = { ...structuredClone(snap), journal: snap.journal.slice(0, at) };
    let bots: InstanceType<typeof Bots> | undefined;
    const again = new Game({ narrator: new OfflineNarrator(seededRng(5)), clock: makeClock(0.0005), rng: seededRng(1), snapshot: cut, onChange: () => bots?.react() });
    bots = new Bots(again, { rng: seededRng(8), speakForEveryone: true, autoSong: true });
    const kinds: string[] = [];
    const watch = setInterval(() => kinds.push(again.current.kind), 0);
    await again.run();
    clearInterval(watch);
    expect(again.phase).toBe("end");
    expect(again.log.slice(0, 5)).toEqual(done.log.slice(0, 5));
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
