// The story graph: its shape, its texts, and an exhaustive walk over every possible evening.
// For every party size, every card is tried in every role, and every item in someone's bag; for
// each party every outcome is followed (all options, every person, roll success and failure,
// every item use, both challenge results). Nothing may get stuck, and every node and option
// must be reachable by some party.
//
// `bun test` runs a light sample (about 5% of the parties, a few seconds). The full walk, with the
// coverage check, runs with STORY_FULL=1 (`bun run test:full`).
import { describe, expect, test } from "bun:test";
import { rolesFor, TRAITS } from "../../server/content/cast.ts";
import { seededRng } from "../../server/engine/util.ts";
import { explore, randomParty, validate } from "../../server/story/check.ts";
import { BLESSINGS, GRAPH, NODES, revealLine, START } from "../../server/story/index.ts";
import { ITEMS } from "../../server/story/items.ts";
import { apply, candidates, markFor, nodeLines, openOptions, resolve, rollResult, rollSetup, startState } from "../../server/story/rules.ts";
import type { ItemId, Member, StoryNode, TraitId } from "../../server/story/types.ts";

const TRAIT_IDS = TRAITS.map((t) => t.id) as TraitId[];
const ITEM_IDS = ITEMS.map((i) => i.id);
const FULL = !!process.env.STORY_FULL;
/** In light mode only every `step`-th party is walked; the offset moves per player count. */
const sample = (i: number, step: number, offset = 0) => FULL || (i + offset) % step === 0;

/** Party k of 13: role i gets card (k + i) mod 13 and items rotated the same way. */
function rotated(n: number, k: number, items: "two" | "none" = "two"): Member[] {
  return rolesFor(n).map((role, i) => ({
    id: `p${i + 1}`,
    roleId: role.id,
    traitId: TRAIT_IDS[(k + i) % TRAIT_IDS.length],
    items: items === "none" ? [] : [ITEM_IDS[(2 * k + 2 * i) % ITEM_IDS.length], ITEM_IDS[(2 * k + 2 * i + 1) % ITEM_IDS.length]].filter((x, j, a) => a.indexOf(x) === j),
  }));
}

/** Items must be unique in a party; with 7 players and rotation they are. */
function uniqueItems(m: Member[]) {
  const all = m.flatMap((x) => x.items);
  return new Set(all).size === all.length;
}

describe("story graph: shape", () => {
  test("is valid: targets exist, all reachable, no loops, a free option everywhere, clean texts", () => {
    expect(validate(GRAPH, START)).toEqual([]);
  });
  test("is big enough and has six chapters", () => {
    expect(NODES.length).toBeGreaterThan(100);
    expect(new Set(NODES.map((n) => n.id)).size).toBe(NODES.length);
    expect(NODES.filter((n) => n.kind === "title").map((n) => (n as { chapter: number }).chapter)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  test("every item and every card matters somewhere", () => {
    const text = JSON.stringify(NODES);
    for (const i of ITEM_IDS) expect(text).toContain(`"${i}"`);
    for (const t of TRAIT_IDS) expect(text).toContain(`"${t}"`);
  });
  test("decisions carry into later chapters", () => {
    const chapterOf = (id: string) => Number(id.match(/^c(\d)\./)?.[1] ?? 0);
    const setIn = new Map<string, number>();
    const readIn = new Map<string, number[]>();
    for (const n of NODES) {
      const s = JSON.stringify(n);
      for (const m of s.matchAll(/"set":"(\w+)"/g)) setIn.set(m[1], Math.min(setIn.get(m[1]) ?? 9, chapterOf(n.id)));
      for (const m of s.matchAll(/"flag":"(\w+)"/g)) readIn.set(m[1], [...(readIn.get(m[1]) ?? []), chapterOf(n.id)]);
    }
    const carried = [...readIn].filter(([f, chs]) => chs.some((c) => c > (setIn.get(f) ?? 9)));
    expect(carried.map(([f]) => f).sort()).toEqual(expect.arrayContaining(["boy_friend", "donkey_friend", "early", "frozen", "herod_suspicious", "inn_friend", "joseph_plan"]));
  });
  test("spoken texts: no player names possible, gendered lines complete, blessings and introductions for everyone", () => {
    for (const n of NODES) for (const l of nodeLines(n)) for (const t of typeof l.text === "string" ? [l.text] : [l.text.m, l.text.f]) {
      expect(t).not.toMatch(/\{name\}|Testspieler|Mama|Papa/);
    }
    for (const t of TRAIT_IDS) expect(BLESSINGS[t]).toBeTruthy();
    for (const r of rolesFor(7)) for (const t of TRAIT_IDS) expect(revealLine(r.id, t)).toMatch(/^[A-ZÄÖÜ]/);
    expect(revealLine("mary", "dreamer")).toStartWith("Maria, unsere Träumerin.");
    expect(revealLine("shepherd", "dreamer")).toStartWith("Der Hirte, unser Träumer.");
    expect(revealLine("shepherd", "sleepyhead")).toStartWith("Der Hirte, unsere Schlafmütze.");
    expect(revealLine("wise_woman", "joker")).toStartWith("Die Sterndeuterin, unser Spaßvogel.");
  });
});

describe("story graph: every possible evening", () => {
  const visited = new Set<string>();
  const options = new Set<string>();
  const flags = new Set<string>();
  let parties = 0;
  let states = 0;
  const run = (party: Member[]) => {
    const r = explore(GRAPH, START, party);
    if (r.errors.length) throw new Error(`party ${JSON.stringify(party)}:\n${r.errors.join("\n")}`);
    r.visited.forEach((v) => visited.add(v));
    r.options.forEach((o) => options.add(o));
    r.flags.forEach((f) => flags.add(f));
    parties++;
    states += r.states;
  };

  for (const n of [2, 3, 4, 5, 6, 7]) {
    test(`${n} players: every card in every role, every item in a bag, all outcomes`, () => {
      for (let k = 0; k < TRAIT_IDS.length; k++) {
        const party = rotated(n, k);
        if (uniqueItems(party) && sample(k, n <= 4 ? 6 : 13, n)) run(party);
      }
    }, 120000);
    test(`${n} players: everything lost (no items at all)`, () => {
      for (let k = 0; k < TRAIT_IDS.length; k += 4) if (sample(k / 4, 4, n)) run(rotated(n, k, "none"));
    }, 60000);
  }
  test("random parties of 2 to 4 (the usual family evening)", () => {
    const rng = seededRng(2412);
    for (let i = 0; i < 150; i++) {
      const party = randomParty(rng, 2 + (i % 3));
      if (sample(i, 20)) run(party);
    }
  }, 120000);
  test.if(FULL)("coverage: every node and every option is reached by some party", () => {
    const missing = NODES.map((n) => n.id).filter((id) => !visited.has(id));
    expect(missing).toEqual([]);
    const allOptions = NODES.flatMap((n) => (n.kind === "vote" || n.kind === "dialogue" ? n.options.map((_, i) => `${n.id}#${i}`) : []));
    expect(allOptions.filter((o) => !options.has(o))).toEqual([]);
    for (const f of ["donkey_friend", "inn_friend", "boy_friend", "herod_knows", "herod_suspicious", "cozy", "ox_friend"]) expect(flags.has(f)).toBe(true);
    console.log(`  full story check: ${parties} parties, ${states.toLocaleString("en")} states, ${visited.size} nodes, ${options.size} options`);
  });
});

describe("story rules", () => {
  const party = (): Member[] => [
    { id: "a", roleId: "mary", traitId: "dreamer", items: ["seil", "honig"] },
    { id: "b", roleId: "joseph", traitId: "grumbler", items: ["brot"] },
    { id: "c", roleId: "shepherd", traitId: "scaredy", items: [] },
  ];
  const node = <K extends StoryNode["kind"]>(id: string) => GRAPH[id] as Extract<StoryNode, { kind: K }>;

  test("rolls: advantage, disadvantage, role bonus, items", () => {
    const s = startState(party());
    const roll = { id: "r", kind: "roll", prompt: "", need: 4, success: "x", fail: "y",
      help: { traits: ["dreamer"], hinder: ["scaredy"], groups: ["joseph"], items: ["seil"] } } as Extract<StoryNode, { kind: "roll" }>;
    s.actor = "a";
    expect(rollSetup(roll, s)).toMatchObject({ mode: "adv", bonus: 0, items: [{ holder: "a", item: "seil" }] });
    expect(rollResult(rollSetup(roll, s), [1, 5])).toEqual({ value: 5, success: true });
    s.actor = "c";
    expect(rollSetup(roll, s).mode).toBe("dis");
    expect(rollResult(rollSetup(roll, s), [6, 2])).toEqual({ value: 2, success: false });
    s.actor = "b";
    expect(rollSetup(roll, s)).toMatchObject({ mode: "normal", bonus: 1 });
    expect(rollResult(rollSetup(roll, s), [3])).toEqual({ value: 4, success: true });
    // Using the rope: success for sure, and the rope is gone.
    const step = apply(roll, s, { kind: "roll", success: false, item: { holder: "a", item: "seil" } });
    expect(step.next).toBe("x");
    expect(step.state.members[0].items).toEqual(["honig"]);
  });

  test("items: lose, lose one, find (at most three), and conditions see them", () => {
    const s = startState(party());
    const ford = node<"vote">("c2.ford");
    expect(openOptions(ford.options, s)).toEqual([0, 1]); // rope yes, money no
    // Using the rope at the river keeps it; giving it to Jakob does not.
    expect(apply(ford, s, { kind: "option", index: 1 }).state.members[0].items).toEqual(["seil", "honig"]);
    const jakob = node<"vote">("c4.jakob");
    const gift = jakob.options.findIndex((o) => o.if && "item" in o.if && o.if.item === "seil");
    const after = apply(jakob, s, { kind: "option", index: gift }).state;
    expect(after.members[0].items).toEqual(["honig"]);
    expect(openOptions(ford.options, after)).toEqual([0]);
    const bad = { id: "l", kind: "say", lines: [], next: "x", effects: [{ loseOne: true }] } as StoryNode;
    const slip = apply(bad, s, { kind: "next" }).state;
    expect(slip.members[0].items).toEqual(["seil"]); // the fullest bag loses its last thing
    const maid = { id: "m", kind: "say", lines: [], next: "x", effects: [{ gain: "brot" }, { gain: "decke" }, { gain: "wolle" }, { gain: "salbe" }] } as StoryNode;
    const found = apply(maid, { ...s, actor: "c" }, { kind: "next" }).state;
    expect(found.members.map((m) => m.items)).toEqual([["seil", "honig"], ["brot"], ["decke", "wolle", "salbe"]]); // bread exists already
  });

  test("spotlight: not twice in a row, fresh means someone new in this chapter, roles decide when there", () => {
    const s = startState(party());
    const pick = { id: "p", kind: "spotlight", prompt: "", next: "x" } as Extract<StoryNode, { kind: "spotlight" }>;
    expect(candidates(pick, s).ids).toEqual(["a", "b", "c"]);
    const s1 = apply(pick, s, { kind: "actor", id: "b" }).state;
    expect(candidates(pick, s1).ids).toEqual(["a", "c"]);
    expect(() => apply(pick, s1, { kind: "actor", id: "b" })).toThrow();
    const fresh = { ...pick, fresh: true };
    const s2 = apply(pick, s1, { kind: "actor", id: "a" }).state;
    expect(candidates(fresh, s2).ids).toEqual(["c"]);
    expect(candidates({ ...pick, group: "joseph" }, s2)).toEqual({ auto: "b", ids: ["b"] });
    expect(candidates({ ...pick, group: "magus" }, s2).auto).toBeUndefined();
    const chapter = apply(node<"title">("c2.title"), s2, { kind: "next" }).state;
    expect(chapter.acted).toEqual([]);
    expect(markFor({ traits: ["dreamer"] }, s.members[0])).toBe("up");
    expect(markFor({ hinder: ["grumbler"] }, s.members[1])).toBe("down");
    expect(markFor({ items: ["brot"] }, s.members[1])).toBe("up");
  });

  test("texts follow the role of the acting person", () => {
    const s = startState(party());
    s.actor = "c";
    expect(resolve("Da stolpert {actor}.", s)).toBe("Da stolpert der Hirte.");
    expect(resolve({ m: "Er lacht.", f: "Sie lacht." }, s)).toBe("Er lacht.");
    s.actor = "a";
    expect(resolve({ m: "Er lacht.", f: "Sie lacht." }, s)).toBe("Sie lacht.");
    expect(resolve("{Actor} lacht.", s)).toBe("Maria lacht.");
  });

  test("options that need something show only when it is there", () => {
    const s = startState(party());
    s.actor = "a";
    const mary = node<"dialogue">("c1.mary_answer");
    const open = openOptions(mary.options, s).map((i) => mary.options[i].label);
    expect(open).toContain("Das hab ich doch schon geträumt!");
    expect(open).not.toContain("Hilfe, ein Engel in der Stube!");
    const items: ItemId[] = s.members.flatMap((m) => m.items);
    expect(items).toEqual(["seil", "honig", "brot"]);
  });
});
