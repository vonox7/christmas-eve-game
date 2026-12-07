// Checks for the story graph, used by the tests:
// - validate(): the shape (every target exists, everything reachable, no loops, a free option
//   everywhere, clean texts)
// - explore(): for one party, walks every possible outcome (all options, every person, roll
//   success and failure, every item use, both challenge results) with the real rules, and
//   reports anything that would get the evening stuck.
import { rolesFor, TRAITS } from "../content/cast.ts";
import { pick, shuffle, type Rng } from "../engine/util.ts";
import { ITEMS, ITEMS_EACH } from "./items.ts";
import { apply, candidates, type Graph, nodeLines, openOptions, outcomes, targets } from "./rules.ts";
import type { Cond, Gendered, ItemId, Member, StoryNode, StoryState, TraitId } from "./types.ts";
import { startState } from "./rules.ts";

export const MAX_PATH = 220;

const texts = (t: Gendered) => (typeof t === "string" ? [t] : [t.m, t.f]);

/** Problems with the graph's shape and texts; empty when all is well. */
export function validate(graph: Graph, start: string): string[] {
  const errors: string[] = [];
  const ids = Object.keys(graph);
  for (const id of ids) {
    const n = graph[id];
    if (n.id !== id) errors.push(`${id}: id mismatch`);
    for (const t of targets(n)) if (!graph[t]) errors.push(`${id}: leads to missing node ${t}`);
    if ((n.kind === "vote" || n.kind === "dialogue") && !n.options.some((o) => !o.if)) errors.push(`${id}: every option has a condition`);
    if ((n.kind === "vote" || n.kind === "dialogue") && n.options.length < 2) errors.push(`${id}: fewer than two options`);
    for (const l of nodeLines(n)) {
      for (const t of texts(l.text)) {
        if (!t.trim()) errors.push(`${id}: empty line`);
        if (/stille\s+nacht/i.test(t)) errors.push(`${id}: "Stille Nacht" is not allowed`);
        if (/sahne|schlagobers/i.test(t)) errors.push(`${id}: no whipped-cream jokes`);
        if (/\{(?!actor\}|Actor\})[^}]*\}/.test(t)) errors.push(`${id}: unknown placeholder in "${t}"`);
        if (t.length > 260) errors.push(`${id}: line too long (${t.length})`);
      }
      if (typeof l.text !== "string" && (!l.text.m.trim() || !l.text.f.trim())) errors.push(`${id}: gendered line misses a form`);
    }
  }
  if (!graph[start]) return [...errors, `start node ${start} missing`];
  // Reachable from the start.
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !graph[id]) continue;
    seen.add(id);
    stack.push(...targets(graph[id]));
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`${id}: cannot be reached`);
  // No loops: the story always moves forward.
  const state = new Map<string, 1 | 2>();
  const visit = (id: string, trail: string[]): void => {
    if (state.get(id) === 2 || !graph[id]) return;
    if (state.get(id) === 1) { errors.push(`loop: ${[...trail, id].join(" → ")}`); return; }
    state.set(id, 1);
    for (const t of targets(graph[id])) visit(t, [...trail, id]);
    state.set(id, 2);
  };
  visit(start, []);
  // The end is reachable from everywhere.
  const ends = ids.filter((id) => graph[id].kind === "end");
  if (ends.length !== 1) errors.push(`expected exactly one end node, found ${ends.length}`);
  const leadsToEnd = new Set(ends);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of ids) if (!leadsToEnd.has(id) && targets(graph[id]).some((t) => leadsToEnd.has(t))) { leadsToEnd.add(id); grew = true; }
  }
  for (const id of ids) if (!leadsToEnd.has(id)) errors.push(`${id}: the end cannot be reached from here`);
  return errors;
}

export interface Exploration {
  /** Distinct (node, state) pairs looked at. */
  states: number;
  /** Paths that reached the end (counted with memo, so shared tails count once). */
  endings: number;
  longest: number;
  visited: Set<string>;
  /** "nodeId#optionIndex" for every option that was open at least once. */
  options: Set<string>;
  /** Flags set at the end of some path. */
  flags: Set<string>;
  errors: string[];
}

/** Flags and items a condition, help or effect looks at. */
function reads(c: Cond | undefined, flags: Set<string>, items: Set<string>) {
  if (!c) return;
  if ("flag" in c) flags.add(c.flag);
  if ("item" in c) items.add(c.item);
  if ("actorItem" in c) items.add(c.actorItem);
  if ("not" in c) reads(c.not, flags, items);
  if ("any" in c) c.any.forEach((x) => reads(x, flags, items));
  if ("all" in c) c.all.forEach((x) => reads(x, flags, items));
}

interface Relevance { flags: Set<string>; items: Set<string>; allItems: boolean }

/**
 * For every node: which flags and items can still make a difference from here on. Everything
 * else is left out when comparing states, which keeps the walk small and stays exact: a flag
 * nobody reads again cannot change where the story goes. (What is given at the manger does not
 * change the path either.)
 */
function relevance(graph: Graph): Map<string, Relevance> {
  const own = new Map<string, Relevance>();
  for (const n of Object.values(graph)) {
    const r: Relevance = { flags: new Set(), items: new Set(), allItems: false };
    const effects = [...(n.effects ?? [])];
    if (n.kind === "branch") n.cases.forEach((c) => reads(c.if, r.flags, r.items));
    if (n.kind === "vote" || n.kind === "dialogue") for (const o of n.options) { reads(o.if, r.flags, r.items); effects.push(...(o.effects ?? [])); }
    if (n.kind === "roll") { n.help.items?.forEach((i) => r.items.add(i)); effects.push(...(n.successEffects ?? []), ...(n.failEffects ?? [])); }
    if (n.kind === "challenge") effects.push(...(n.successEffects ?? []), ...(n.failEffects ?? []));
    for (const e of effects) {
      if ("lose" in e) r.items.add(e.lose);
      if ("gain" in e) r.items.add(e.gain);
      if ("loseOne" in e) r.allItems = true;
    }
    own.set(n.id, r);
  }
  // Add up along the graph (it has no loops), from the end backwards.
  const out = new Map<string, Relevance>();
  const get = (id: string): Relevance => {
    const hit = out.get(id);
    if (hit) return hit;
    const r: Relevance = { flags: new Set(own.get(id)!.flags), items: new Set(own.get(id)!.items), allItems: own.get(id)!.allItems };
    for (const t of targets(graph[id])) {
      const x = get(t);
      x.flags.forEach((f) => r.flags.add(f));
      x.items.forEach((i) => r.items.add(i));
      r.allItems ||= x.allItems;
    }
    out.set(id, r);
    return r;
  };
  for (const id of Object.keys(graph)) get(id);
  return out;
}

/** Whether the acting person, the one before, and who acted in this chapter can still matter. */
interface PersonUse { actor: boolean; last: boolean; acted: boolean }

function usesActor(n: StoryNode): boolean {
  const conds: (Cond | undefined)[] = n.kind === "vote" || n.kind === "dialogue" ? n.options.map((o) => o.if) : [];
  const actorCond = (c: Cond | undefined): boolean => !!c && ("actorItem" in c || "actorTrait" in c || "actorGroup" in c
    || ("not" in c && actorCond(c.not)) || ("any" in c && c.any.some(actorCond)) || ("all" in c && c.all.some(actorCond)));
  const effects = [...(n.effects ?? []), ...(n.kind === "vote" || n.kind === "dialogue" ? n.options.flatMap((o) => o.effects ?? []) : []),
    ...(n.kind === "roll" || n.kind === "challenge" ? [...(n.successEffects ?? []), ...(n.failEffects ?? [])] : [])];
  // The password holder is the acting person, and items found go to them.
  return n.kind === "dialogue" || n.kind === "roll" || (n.kind === "challenge" && n.challenge === "password")
    || conds.some(actorCond) || effects.some((e) => "gain" in e);
}

function personUse(graph: Graph): Map<string, PersonUse> {
  const out = new Map<string, PersonUse>();
  const get = (id: string): PersonUse => {
    const hit = out.get(id);
    if (hit) return hit;
    const n = graph[id];
    const u: PersonUse = { actor: false, last: false, acted: false };
    out.set(id, u);
    if (n.kind === "title") return u; // a new chapter forgets all three
    if (n.kind === "spotlight") { u.last = true; u.acted = !!n.fresh; }
    u.actor = usesActor(n);
    for (const t of targets(n)) {
      const x = get(t);
      if (n.kind !== "spotlight") u.actor ||= x.actor; // a spotlight picks a new acting person
      if (n.kind !== "spotlight") u.last ||= x.last;
      u.acted ||= x.acted;
    }
    return u;
  };
  for (const id of Object.keys(graph)) get(id);
  return out;
}

function key(id: string, s: StoryState, rel: Relevance, use: PersonUse): string {
  const flags = s.flags.filter((f) => rel.flags.has(f)).sort().join(",");
  const items = s.members.map((m) => (rel.allItems ? m.items : m.items.filter((i) => rel.items.has(i))).join("+")).join("/");
  return `${id}|${flags}|${items}|${use.actor ? s.actor ?? "" : ""}|${use.last ? s.last ?? "" : ""}|${use.acted ? [...s.acted].sort().join(",") : ""}`;
}

/** Walks every possible outcome from the start for one party. */
export function explore(graph: Graph, start: string, members: Member[], limit = 2_000_000): Exploration {
  const r: Exploration = { states: 0, endings: 0, longest: 0, visited: new Set(), options: new Set(), flags: new Set(), errors: [] };
  const done = new Set<string>();
  const rel = relevance(graph);
  const use = personUse(graph);
  const walk = (id: string, s: StoryState, depth: number): void => {
    if (r.errors.length > 20 || r.states > limit) return;
    const n = graph[id];
    if (!n) { r.errors.push(`missing node ${id}`); return; }
    r.visited.add(id);
    if (depth > MAX_PATH) { r.errors.push(`path longer than ${MAX_PATH} at ${id}`); return; }
    r.longest = Math.max(r.longest, depth);
    for (const f of s.flags) r.flags.add(f);
    const k = key(id, s, rel.get(id)!, use.get(id)!);
    if (done.has(k)) return;
    done.add(k);
    r.states++;
    if (n.kind === "end") { r.endings++; return; }
    if ((n.kind === "dialogue" || n.kind === "roll") && !s.actor) { r.errors.push(`${id}: nobody is acting`); return; }
    if (n.kind === "vote" || n.kind === "dialogue") for (const i of openOptions(n.options, s)) r.options.add(`${id}#${i}`);
    if (n.kind === "spotlight" && !candidates(n, s).ids.length) { r.errors.push(`${id}: nobody may step forward`); return; }
    let outs;
    try { outs = outcomes(n, s); } catch (e) { r.errors.push(`${id}: ${(e as Error).message}`); return; }
    if (!outs.length) { r.errors.push(`${id}: stuck, no possible outcome`); return; }
    for (const o of outs) {
      let step;
      try { step = apply(n, s, o); } catch (e) { r.errors.push(`${id}: ${(e as Error).message}`); continue; }
      if (step.next === null) { r.errors.push(`${id}: ends without an end node`); continue; }
      walk(step.next, step.state, depth + 1);
    }
  };
  walk(start, startState(members), 0);
  if (r.states > limit) r.errors.push(`too many states (more than ${limit})`);
  if (!r.endings && !r.errors.length) r.errors.push("no path reaches the end");
  return r;
}

/** A party like the game makes it: the first n roles, distinct cards, two distinct items each. */
export function randomParty(rng: Rng, n: number, opts: { traits?: TraitId[]; items?: ItemId[][] } = {}): Member[] {
  const roles = rolesFor(n);
  const traits = opts.traits ?? (shuffle(rng, TRAITS.map((t) => t.id)).slice(0, n) as TraitId[]);
  const pool = shuffle(rng, ITEMS.map((i) => i.id));
  return roles.map((role, i) => ({
    id: `p${i + 1}`,
    roleId: role.id,
    traitId: traits[i] ?? (pick(rng, TRAITS).id as TraitId),
    items: opts.items?.[i] ?? pool.slice(i * ITEMS_EACH, i * ITEMS_EACH + ITEMS_EACH),
  }));
}
