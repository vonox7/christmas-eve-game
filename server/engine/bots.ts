// Bot players: fill empty seats in practice mode ("bun run probe") and drive every test game.
// Their choices come from a seeded random source, so every seed plays a different evening.
import type { Game } from "./game.ts";
import type { TaskView } from "./types.ts";
import { pick, type Rng } from "./util.ts";
import { ITEMS_EACH } from "../story/items.ts";

export interface BotOptions {
  rng: Rng;
  /** Also finish songs and tap Weiter for lines nobody voices (no TV). */
  autoSong?: boolean;
  /** How often a bot uses an item instead of rolling (0..1). */
  itemRate?: number;
  /** How often a bot enters the right direction on the star path (0..1). */
  routeSkill?: number;
  /** How often a bot fumbles a challenge try: late tap, wrong guess (0..1). */
  clumsy?: number;
  /** Delay before a bot answers, in game ms. */
  minDelay?: number;
  maxDelay?: number;
}

export class Bots {
  private handled = new Set<string>();
  constructor(private game: Game, private o: BotOptions) {}

  private delay() {
    const min = this.o.minDelay ?? 400;
    const max = this.o.maxDelay ?? 1800;
    return this.game.clock.sleep(min + this.o.rng() * (max - min));
  }

  private isBot(id: string) {
    return this.game.players.find((p) => p.id === id)?.bot ?? false;
  }

  private once(key: string, run: () => void | Promise<void>) {
    if (this.handled.has(key)) return;
    this.handled.add(key);
    void this.delay().then(run);
  }

  /** Call after every state change. */
  react() {
    const g = this.game;
    if (g.phase === "traits") return this.setup();
    const c = g.current;
    if (!("id" in c)) return;
    const key = (who: string) => `${c.id}:${who}`;

    if (c.kind === "task") {
      if (c.control === "route") {
        // Whoever's turn it is enters the next direction, usually the right one.
        const entries = c.entries ?? [];
        const turns = c.turns ?? c.assignees;
        const who = turns[entries.length % turns.length];
        if (!c.result && this.isBot(who) && entries.length < (c.route?.length ?? 0)) {
          const right = c.route![entries.length];
          this.once(key(`route:${entries.length}`), () => g.answer(who, c.id, this.o.rng() < (this.o.routeSkill ?? 0.93) ? right : Math.floor(this.o.rng() * (c.options?.length ?? 3))));
        }
        return;
      }
      if (c.control === "herd") return this.herd(c);
      for (const id of c.assignees) {
        if (!this.isBot(id) || c.done.includes(id)) continue;
        if (c.control === "pass") {
          const holder = c.chain![c.chain!.length - 1];
          if (holder !== id) continue;
          const open = c.assignees.filter((a) => !c.chain!.includes(a));
          if (open.length) this.once(key(`${id}:${c.chain!.length}`), () => g.answer(id, c.id, pick(this.o.rng, open)));
          continue;
        }
        const fumble = !!c.attempts && this.o.rng() < (this.o.clumsy ?? 0.2);
        this.once(key(id), async () => {
          const n = c.options?.length ?? 1;
          if (fumble && c.control === "sync") await g.clock.sleep(5000);
          switch (c.control) {
            case "vote": case "spotlight": case "dialogue":
              g.answer(id, c.id, Math.floor(this.o.rng() * n));
              break;
            case "item":
              g.answer(id, c.id, this.o.rng() < (this.o.itemRate ?? 0.4) ? 1 + Math.floor(this.o.rng() * (n - 1)) : 0);
              break;
            case "gift":
              g.answer(id, c.id, Math.floor(this.o.rng() * (c.own?.[id]?.length ?? 1)));
              break;
            case "secret":
              // Bots listen to each other's hints: mostly right.
              g.answer(id, c.id, c.answer !== undefined && !fumble && this.o.rng() < 0.75 ? c.answer : Math.floor(this.o.rng() * n));
              break;
            case "guess": {
              // Counting sheep: close, sometimes exact.
              const target = c.answer ?? 20;
              g.answer(id, c.id, target + (fumble ? 6 : Math.round((this.o.rng() - 0.5) * 4)));
              break;
            }
            case "beat":
              for (let i = 0; i < (c.taps ?? 8) - (fumble ? 4 : 0); i++) {
                g.answer(id, c.id, "tap");
                await g.clock.sleep(250);
              }
              break;
            default:
              g.answer(id, c.id, 1);
          }
        });
      }
    } else if (this.o.autoSong) {
      if (c.kind === "song") this.once(c.id, () => g.endSong(c.id));
      if ((c.kind === "say" || c.kind === "verse" || c.kind === "blessing") && c.readAloud) this.once(c.id, () => g.spoken(c.id));
    }
  }

  /** Herding: a bot guarding the side sends its dog after a short look; clumsy bots look away. */
  private herd(c: TaskView) {
    const g = this.game;
    const h = c.herd!;
    h.sheep.forEach((x, i) => {
      if (x.state !== "run") return;
      const guards = c.assignees.filter((id) => h.guard[id] === x.side && this.isBot(id));
      const k = `${c.id}:herd:${i}`;
      if (!guards.length || this.handled.has(k)) return;
      this.handled.add(k);
      if (this.o.rng() < (this.o.clumsy ?? 0.2)) return;
      const who = guards[i % guards.length];
      void g.clock.sleep(500 + this.o.rng() * 1500).then(() => g.answer(who, c.id, 1));
    });
  }

  /** Cards first, then two things each. */
  private setup() {
    const g = this.game;
    for (const p of g.players.filter((x) => x.bot)) {
      if (!p.traitId) {
        this.once(`trait:${p.id}`, () => {
          this.handled.delete(`trait:${p.id}`);
          if (p.traitId || g.phase !== "traits") return;
          const taken = new Set(g.players.map((x) => x.traitId));
          const free = (p.hand ?? []).filter((t) => !taken.has(t));
          if (free.length) {
            try { g.pickTrait(p.id, pick(this.o.rng, free)); } catch { /* raced with another pick; next react retries */ }
          }
        });
      } else if (p.packed.length < ITEMS_EACH) {
        const k = `item:${p.id}:${p.packed.length}`;
        this.once(k, () => {
          this.handled.delete(k);
          if (g.phase !== "traits" || p.packed.length >= ITEMS_EACH) return;
          const free = g.freeItems();
          if (free.length) {
            try { g.pickItem(p.id, pick(this.o.rng, free)); } catch { /* raced; next react retries */ }
          }
        });
      }
    }
  }
}
