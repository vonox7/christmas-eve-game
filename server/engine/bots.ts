// Bot players: fill empty seats in practice mode ("bun run probe") and drive every test game.
import type { Game } from "./game.ts";
import { pick, type Rng } from "./util.ts";

const PHRASES = [
  "Wir brauchen dringend ein Zimmer für die Nacht.",
  "Bitte, lieber Esel, nur noch ein kleines Stück.",
  "Wo finden wir das Kind?",
  "Ich schenke dir meine Laterne.",
  "Der Stern zeigt uns den Weg.",
  "Gibt es hier vielleicht noch einen Platz im Stall?",
  "Danke für die gute Nachricht!",
  "",
];

export interface BotOptions {
  rng: Rng;
  /** Also answer listen steps of human players (simulated TV speech recognition). */
  speakForEveryone?: boolean;
  /** Finish songs automatically. */
  autoSong?: boolean;
  /** Probability per say step that a Bibelfest bot interjects. */
  bibleRate?: number;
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

  /** Call after every state change. */
  react() {
    const g = this.game;
    if (g.phase === "traits") {
      for (const p of g.players.filter((x) => x.bot && !x.traitId)) {
        const key = `trait:${p.id}`;
        if (this.handled.has(key)) continue;
        this.handled.add(key);
        this.delay().then(() => {
          this.handled.delete(key);
          if (p.traitId || g.phase !== "traits") return;
          const taken = new Set(g.players.map((x) => x.traitId));
          const free = (p.hand ?? []).filter((c) => !taken.has(c));
          if (free.length) {
            try { g.pickTrait(p.id, pick(this.o.rng, free)); } catch { /* raced with another pick; next react retries */ }
          }
        });
      }
      return;
    }
    const c = g.current;
    if (!("id" in c)) return;
    const stepKey = (who: string) => `${c.id}:${who}`;

    if (c.kind === "task") {
      if (c.control === "route") {
        // Whoever's turn it is enters the next direction, usually the right one.
        const entries = c.entries ?? [];
        const turns = c.turns ?? c.assignees;
        const who = turns[entries.length % turns.length];
        const key = stepKey(`route:${entries.length}`);
        if (!c.result && this.isBot(who) && !this.handled.has(key) && entries.length < (c.route?.length ?? 0)) {
          this.handled.add(key);
          const right = c.route![entries.length];
          this.delay().then(() => g.answer(who, c.id, this.o.rng() < 0.85 ? right : Math.floor(this.o.rng() * (c.options?.length ?? 3))));
        }
        return;
      }
      for (const id of c.assignees) {
        if (!this.isBot(id) || c.done.includes(id)) continue;
        if (c.control === "pass") {
          const holder = c.chain![c.chain!.length - 1];
          if (holder !== id || this.handled.has(stepKey(`${id}:${c.chain!.length}`))) continue;
          this.handled.add(stepKey(`${id}:${c.chain!.length}`));
          const open = c.assignees.filter((a) => !c.chain!.includes(a));
          if (open.length) this.delay().then(() => g.answer(id, c.id, pick(this.o.rng, open)));
          continue;
        }
        if (this.handled.has(stepKey(id))) continue;
        this.handled.add(stepKey(id));
        this.delay().then(async () => {
          switch (c.control) {
            case "vote": case "pack":
              g.answer(id, c.id, Math.floor(this.o.rng() * (c.options?.length ?? 1)));
              break;
            case "find": case "secret":
              // Bots listen to each other's hints: mostly right.
              g.answer(id, c.id, c.answer !== undefined && this.o.rng() < 0.7 ? c.answer : Math.floor(this.o.rng() * (c.options?.length ?? 1)));
              break;
            case "guess": {
              const min = c.min ?? 1, max = c.max ?? 50;
              g.answer(id, c.id, Math.round(min + this.o.rng() * (max - min)));
              break;
            }
            case "beat":
              for (let i = 0; i < (c.taps ?? 8); i++) {
                g.answer(id, c.id, "tap");
                await g.clock.sleep(250);
              }
              break;
            default:
              g.answer(id, c.id, 1);
          }
        });
      }
    } else if (c.kind === "listen") {
      if ((this.isBot(c.speaker) || this.o.speakForEveryone) && !this.handled.has(c.id)) {
        this.handled.add(c.id);
        this.delay().then(() => {
          const r = this.o.rng();
          if (r < 0.4 && c.suggestions.length) g.suggest(c.speaker, c.id, pick(this.o.rng, c.suggestions));
          else g.heard(c.id, pick(this.o.rng, PHRASES));
        });
      }
    } else if (c.kind === "song") {
      if (this.o.autoSong && !this.handled.has(c.id)) {
        this.handled.add(c.id);
        this.delay().then(() => g.endSong(c.id));
      }
    } else if (c.kind === "say") {
      const bibleBot = g.players.find((p) => p.bot && p.traitId === "bible");
      if (bibleBot && !this.handled.has(c.id) && this.o.rng() < (this.o.bibleRate ?? 0)) {
        this.handled.add(c.id);
        g.bible(bibleBot.id);
      }
    }
  }
}
