// The rules of the story graph as pure functions: which options are open, who may step forward,
// how a roll is set up, what an outcome does to the party. The game, the bots and the tests all
// use these, so what the tests prove is what happens on the evening.
import { roleById, traitName } from "../content/cast.ts";
import { capitalize } from "../engine/util.ts";
import { itemById, MAX_ITEMS } from "./items.ts";
import type { Cond, Effect, Gender, Gendered, Help, ItemId, Line, Member, Option, Outcome, StoryNode, StoryState } from "./types.ts";

export type Graph = Record<string, StoryNode>;

export function startState(members: Member[]): StoryState {
  return { members: structuredClone(members), flags: [], acted: [], log: [], gifts: {}, marks: [] };
}

/** A copy that can be changed without touching the original (cheap: the tests copy millions). */
export function copyState(s: StoryState): StoryState {
  return {
    members: s.members.map((m) => ({ ...m, items: [...m.items] })),
    flags: [...s.flags], actor: s.actor, last: s.last, acted: [...s.acted], log: [...s.log], gifts: { ...s.gifts }, marks: [...s.marks],
  };
}

export function member(s: StoryState, id: string | undefined): Member | undefined {
  return s.members.find((m) => m.id === id);
}

export function genderOf(s: StoryState, id = s.actor): Gender {
  return roleById(member(s, id)?.roleId)?.gender ?? "m";
}

const groupOf = (m: Member | undefined) => roleById(m?.roleId)?.group;

/** Picks the form for the acting person and fills in {actor} ("der Hirte", "Maria" …). */
export function resolve(t: Gendered, s: StoryState, id = s.actor): string {
  const raw = typeof t === "string" ? t : t[genderOf(s, id)];
  const the = roleById(member(s, id)?.roleId)?.the ?? "jemand";
  return raw.replace(/\{actor\}/g, the).replace(/\{Actor\}/g, capitalize(the));
}

export function check(c: Cond, s: StoryState): boolean {
  const actor = member(s, s.actor);
  if ("item" in c) return s.members.some((m) => m.items.includes(c.item));
  if ("trait" in c) return s.members.some((m) => m.traitId === c.trait);
  if ("group" in c) return s.members.some((m) => groupOf(m) === c.group);
  if ("flag" in c) return s.flags.includes(c.flag);
  if ("players" in c) return s.members.length >= c.players;
  if ("actorItem" in c) return !!actor?.items.includes(c.actorItem);
  if ("actorTrait" in c) return actor?.traitId === c.actorTrait;
  if ("actorGroup" in c) return groupOf(actor) === c.actorGroup;
  if ("not" in c) return !check(c.not, s);
  if ("any" in c) return c.any.some((x) => check(x, s));
  return c.all.every((x) => check(x, s));
}

/** Indices of the options the group can choose right now. */
export function openOptions(options: Option[], s: StoryState): number[] {
  return options.map((o, i) => (!o.if || check(o.if, s) ? i : -1)).filter((i) => i >= 0);
}

/** Who may step forward. `auto` is set when the role decides (no vote). */
export function candidates(n: Extract<StoryNode, { kind: "spotlight" }>, s: StoryState): { auto?: string; ids: string[] } {
  if (n.group) {
    const m = s.members.find((x) => groupOf(x) === n.group);
    if (m) return { auto: m.id, ids: [m.id] };
  }
  let ids = s.members.map((m) => m.id);
  if (ids.length > 1 && s.last) ids = ids.filter((id) => id !== s.last);
  if (n.fresh) {
    const fresh = ids.filter((id) => !s.acted.includes(id));
    if (fresh.length) ids = fresh;
  }
  return { ids };
}

/** ▲ when trait, role or an item helps, ▼ when the trait's bad side gets in the way. */
export function markFor(help: Help | undefined, m: Member): "up" | "down" | "" {
  if (!help) return "";
  const good = help.traits?.includes(m.traitId) || (help.groups?.includes(groupOf(m)!) ?? false) || m.items.some((i) => help.items?.includes(i));
  const bad = help.hinder?.includes(m.traitId);
  return good && !bad ? "up" : bad && !good ? "down" : "";
}

/** Why someone gets ▲ or ▼: "▲ Tierfreundin · ▲ 🍯 Honigtopf", or "" when nothing applies. */
export function markWhy(help: Help | undefined, m: Member): string {
  if (!help) return "";
  const up: string[] = [];
  if (help.traits?.includes(m.traitId)) up.push(traitName(m.traitId, m.roleId));
  if (help.groups?.includes(groupOf(m)!)) up.push(roleById(m.roleId)?.name ?? "");
  for (const i of m.items) if (help.items?.includes(i)) up.push(`${itemById(i)?.icon ?? ""} ${itemById(i)?.name ?? i}`);
  const down = help.hinder?.includes(m.traitId) ? [traitName(m.traitId, m.roleId)] : [];
  return [...up.map((x) => `▲ ${x}`), ...down.map((x) => `▼ ${x}`)].join(" · ");
}

export interface RollSetup {
  actor: string;
  need: number;
  /** adv: two dice, the better counts; dis: two dice, the worse counts. */
  mode: "adv" | "dis" | "normal";
  bonus: number;
  /** Items in the party that would make it work for sure. */
  items: { holder: string; item: ItemId }[];
}

export function rollSetup(n: Extract<StoryNode, { kind: "roll" }>, s: StoryState): RollSetup {
  const m = member(s, s.actor);
  if (!m) throw new Error(`roll ${n.id} without an acting person`);
  const adv = !!n.help.traits?.includes(m.traitId);
  const dis = !!n.help.hinder?.includes(m.traitId);
  const items = s.members.flatMap((x) => x.items.filter((i) => n.help.items?.includes(i)).map((item) => ({ holder: x.id, item })));
  return { actor: m.id, need: n.need, mode: adv === dis ? "normal" : adv ? "adv" : "dis", bonus: n.help.groups?.includes(groupOf(m)!) ? 1 : 0, items };
}

/** The value that counts, and whether it is enough. */
export function rollResult(setup: RollSetup, dice: number[]): { value: number; success: boolean } {
  const value = (setup.mode === "adv" ? Math.max(...dice) : setup.mode === "dis" ? Math.min(...dice) : dice[0]) + setup.bonus;
  return { value, success: value >= setup.need };
}

export function diceCount(setup: RollSetup) {
  return setup.mode === "normal" ? 1 : 2;
}

export function applyEffects(effects: Effect[] | undefined, s: StoryState): void {
  for (const e of effects ?? []) {
    if ("set" in e) { if (!s.flags.includes(e.set)) s.flags.push(e.set); }
    else if ("unset" in e) s.flags = s.flags.filter((f) => f !== e.unset);
    else if ("lose" in e) for (const m of s.members) m.items = m.items.filter((i) => i !== e.lose);
    else if ("loseOne" in e) {
      const most = [...s.members].sort((a, b) => b.items.length - a.items.length)[0];
      if (most?.items.length) most.items = most.items.slice(0, -1);
    } else if ("gain" in e) {
      if (s.members.some((m) => m.items.includes(e.gain))) continue;
      const actor = member(s, s.actor);
      const to = actor && actor.items.length < MAX_ITEMS ? actor : [...s.members].sort((a, b) => a.items.length - b.items.length)[0];
      if (to && to.items.length < MAX_ITEMS) to.items.push(e.gain);
    } else if ("log" in e) s.log.push(resolve(e.log, s));
  }
}

export interface Step {
  state: StoryState;
  next: string | null;
  /** Lines to read after the outcome (the branch's own words). */
  lines: Line[];
}

/** What an outcome at a node does: the new state and where the story goes. */
export function apply(n: StoryNode, s0: StoryState, o: Outcome): Step {
  const s = copyState(s0);
  applyEffects(n.effects, s);
  const go = (next: string | null, lines: Line[] = []): Step => ({ state: s, next, lines });
  switch (n.kind) {
    case "title":
      // A new chapter: everyone gets a fresh chance to step forward.
      s.actor = undefined;
      s.last = undefined;
      s.acted = [];
      return go(n.next);
    case "party": case "say": case "song": case "verse": case "blessings":
      return go(n.next);
    case "end":
      return go(null);
    case "branch":
      return go(n.cases.find((c) => check(c.if, s0))?.next ?? n.else);
    case "vote": case "dialogue": {
      if (o.kind !== "option") throw new Error(`${n.id}: expected an option`);
      if (!openOptions(n.options, s0).includes(o.index)) throw new Error(`${n.id}: option ${o.index} is not open`);
      const opt = n.options[o.index];
      if (n.kind === "vote" && n.mark) s.marks.push(`${n.mark}: ${resolve(opt.label, s)}`);
      applyEffects(opt.effects, s);
      return go(opt.next, opt.lines);
    }
    case "spotlight": {
      if (o.kind !== "actor") throw new Error(`${n.id}: expected a person`);
      const c = candidates(n, s0);
      if (!c.ids.includes(o.id)) throw new Error(`${n.id}: ${o.id} may not step forward`);
      s.actor = o.id;
      s.last = o.id;
      if (!s.acted.includes(o.id)) s.acted.push(o.id);
      return go(n.next);
    }
    case "roll": {
      if (o.kind !== "roll") throw new Error(`${n.id}: expected a roll`);
      if (o.actor && o.actor !== s.actor) {
        if (!member(s, o.actor)) throw new Error(`${n.id}: ${o.actor} is not in the party`);
        s.actor = o.actor;
        s.last = o.actor;
        if (!s.acted.includes(o.actor)) s.acted.push(o.actor);
      }
      if (o.item) {
        const holder = member(s, o.item.holder);
        if (!holder?.items.includes(o.item.item) || !n.help.items?.includes(o.item.item)) throw new Error(`${n.id}: ${o.item.item} cannot be used`);
        holder.items = holder.items.filter((i) => i !== o.item!.item);
      }
      const ok = o.success || !!o.item;
      applyEffects(ok ? n.successEffects : n.failEffects, s);
      return go(ok ? n.success : n.fail, (ok ? n.successLines : n.failLines) ?? []);
    }
    case "challenge": {
      if (o.kind !== "challenge") throw new Error(`${n.id}: expected a challenge result`);
      applyEffects(o.success ? n.successEffects : n.failEffects, s);
      return go(o.success ? n.success : n.fail);
    }
    case "gifts": {
      if (o.kind !== "gifts") throw new Error(`${n.id}: expected gifts`);
      for (const m of s.members) {
        const g = o.gifts[m.id] ?? "";
        if (g && !m.items.includes(g)) throw new Error(`${n.id}: ${m.id} has no ${g}`);
        s.gifts[m.id] = g;
        if (g) m.items = m.items.filter((i) => i !== g);
      }
      return go(n.next);
    }
  }
}

/** Every outcome that can happen at a node in this state (for the tests that walk all paths). */
export function outcomes(n: StoryNode, s: StoryState): Outcome[] {
  switch (n.kind) {
    case "vote": case "dialogue": return openOptions(n.options, s).map((index) => ({ kind: "option", index }));
    case "spotlight": return candidates(n, s).ids.map((id) => ({ kind: "actor", id }));
    case "roll": {
      const setup = rollSetup(n, s);
      const out: Outcome[] = [{ kind: "roll", success: true }, { kind: "roll", success: false }];
      // Using an item: which one does not change the path, but who loses what does.
      for (const it of setup.items) out.push({ kind: "roll", success: true, item: it });
      return out;
    }
    case "challenge": return [{ kind: "challenge", success: true }, { kind: "challenge", success: false }];
    case "gifts": return [{ kind: "gifts", gifts: Object.fromEntries(s.members.map((m) => [m.id, m.items[0] ?? ""])) }];
    default: return [{ kind: "next" }];
  }
}

/** Every spoken line of a node, all branches and forms (for preparing voices and for tests). */
export function nodeLines(n: StoryNode): Line[] {
  const out: Line[] = [];
  if ("lines" in n && n.lines) out.push(...n.lines);
  if (n.kind === "vote" || n.kind === "dialogue") for (const o of n.options) out.push(...(o.lines ?? []));
  if (n.kind === "roll") out.push(...(n.successLines ?? []), ...(n.failLines ?? []));
  return out;
}

/** All ids a node can lead to. */
export function targets(n: StoryNode): string[] {
  switch (n.kind) {
    case "vote": case "dialogue": return n.options.map((o) => o.next);
    case "roll": case "challenge": return [n.success, n.fail];
    case "branch": return [...n.cases.map((c) => c.next), n.else];
    case "end": return [];
    default: return [n.next];
  }
}

export function itemLabel(id: ItemId) {
  return itemById(id)?.name ?? id;
}
