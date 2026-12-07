// Offline narrator: prepared drafts + hand-written fallbacks. Used when Claude is unavailable,
// as the safety net inside the Claude narrator, and in fast tests.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { traitById } from "../content/cast.ts";
import { offlineMishear } from "../content/mishear.ts";
import { FALLBACK, LIST_MINIMUMS, SCHEMAS, type StationId, type StationScript } from "../content/scripts.ts";
import type { Keepsake, Narrator, SpeechRequest, SpeechResult, StoryContext, WishResult } from "../engine/types.ts";
import { pick, type Rng } from "../engine/util.ts";

export const DRAFTS_FILE = join(import.meta.dir, "..", "..", "drafts", "stations.json");

/** Prepared drafts written by `bun run prepare-drafts`, validated per station. */
export function loadDrafts(file = DRAFTS_FILE): { [K in StationId]?: StationScript<K>[] } {
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown[]>;
    const out: Record<string, unknown[]> = {};
    for (const id of Object.keys(SCHEMAS) as StationId[]) {
      const list = Array.isArray(raw[id]) ? raw[id] : [];
      out[id] = list.flatMap((d) => {
        const r = SCHEMAS[id].safeParse(d);
        return r.success ? [normalize(id, r.data as StationScript)] : [];
      });
    }
    return out as { [K in StationId]?: StationScript<K>[] };
  } catch {
    return {};
  }
}

/** Tops up short lists and clamps numbers so the engine can rely on the shape. */
export function normalize<K extends StationId>(id: K, script: StationScript<K>): StationScript<K> {
  const base = FALLBACK[id][0] as Record<string, unknown>;
  const s = { ...(script as Record<string, unknown>) };
  for (const [key, min] of Object.entries(LIST_MINIMUMS)) {
    if (!(key in base)) continue;
    const list = Array.isArray(s[key]) ? [...(s[key] as unknown[])] : [];
    const extra = (base[key] as unknown[]).filter((x) => !list.some((y) => JSON.stringify(y) === JSON.stringify(x)));
    while (list.length < min && extra.length) list.push(extra.shift());
    s[key] = list.slice(0, min);
  }
  if (typeof s.price === "number") s.price = Math.min(50, Math.max(1, Math.round(s.price)));
  if (typeof s.sheep === "number") s.sheep = Math.min(40, Math.max(8, Math.round(s.sheep)));
  if (typeof s.hiding_place === "number") s.hiding_place = Math.min(5, Math.max(0, Math.round(s.hiding_place)));
  return s as StationScript<K>;
}

const CHARACTER_REPLIES = {
  kept: [
    "„{heard}“? Nun gut. Im Himmel nimmt man es, wie es kommt. Dann machen wir das eben so.",
    "Ah, „{heard}“! Eine ungewöhnliche Antwort. Aber ich werde sie weitergeben, Wort für Wort.",
    "„{heard}“ … Das schreibe ich mir auf. Das glaubt mir oben sonst keiner.",
  ],
  repaired: [
    "Ah, jetzt verstehe ich: „{said}“. Danke, das ist eine gute Antwort.",
    "„{said}“. Wunderbar. Genau das wollte ich hören.",
    "Jetzt ist der Empfang klar: „{said}“. So soll es sein.",
  ],
};

const BLESSINGS: Record<string, string> = {
  joker: "Möge dein Lachen auch an grauen Tagen nicht ausgehen, und mögen andere mit dir lachen.",
  bible: "Möge das Wort, das du so gut kennst, dir auch im kommenden Jahr Halt und Licht sein.",
  grumbler: "Möge unter deinem Brummen immer das warme Herz zu hören sein, das alle an dir lieben.",
  scaredy: "Möge dir in jeder dunklen Stunde jemand zurufen: Fürchte dich nicht.",
  foodie: "Möge dein Tisch immer gedeckt sein und dein Herz so offen wie deine Brotdose.",
  dreamer: "Mögest du weiter nach den Sternen schauen und dabei die Menschen neben dir sehen.",
  organizer: "Möge dein Plan aufgehen, und wenn nicht, möge der neue Plan noch besser sein.",
  animal_lover: "Mögen dich Esel, Schafe und Menschen gleichermaßen gern haben, so wie heute.",
  bargainer: "Möge dir das kommende Jahr reich schenken, was man mit keinem Geld bezahlen kann.",
  sleepyhead: "Mögest du ruhig schlafen, und mögest du für die wichtigen Momente immer wach sein.",
  chatterbox: "Mögen dir die Worte nie ausgehen, besonders die guten.",
  unlucky: "Möge das Glück dich im neuen Jahr öfter finden als die Pfützen.",
  stubborn: "Möge deine Ausdauer dich an jedes Ziel bringen, das dir am Herzen liegt.",
};

export class OfflineNarrator implements Narrator {
  readonly name: string = "offline";
  private drafts = loadDrafts();
  constructor(private rng: Rng) {}

  async station<K extends StationId>(id: K, _ctx: StoryContext): Promise<StationScript<K>> {
    const pool = [...((this.drafts[id] ?? []) as StationScript<K>[]), ...(FALLBACK[id] as StationScript<K>[])];
    return normalize(id, structuredClone(pick(this.rng, pool)));
  }

  async speech(req: SpeechRequest, _ctx: StoryContext): Promise<SpeechResult> {
    const heard = req.mishear ? offlineMishear(req.said, this.rng).heard : req.said;
    const fill = (t: string) => t.replace("{heard}", heard).replace("{said}", req.said);
    return {
      heard,
      replyKept: fill(pick(this.rng, CHARACTER_REPLIES.kept)),
      replyRepaired: fill(pick(this.rng, CHARACTER_REPLIES.repaired)),
    };
  }

  async wish(playerId: string, said: string, ctx: StoryContext): Promise<WishResult> {
    const p = ctx.players.find((x) => x.id === playerId);
    const traitId = p?.trait ? Object.entries(BLESSINGS).find(([k]) => traitById(k)?.name === p.trait!.name)?.[0] : undefined;
    return {
      reply: `Maria lächelt. „${said.replace(/[.!?]+$/, "")}. Danke, ${p?.name ?? "du"}. Das ist ein schönes Geschenk.“`,
      blessing: `${p?.name ?? "Du"}: ${BLESSINGS[traitId ?? ""] ?? "Möge das Licht dieser Nacht dich durch das ganze Jahr begleiten."}`,
    };
  }

  async keepsake(ctx: StoryContext, blessings: Record<string, string>): Promise<Keepsake> {
    const cast = ctx.players.map((p) => `${p.name} als ${p.role}${p.trait ? ` (${p.trait.name})` : ""}`).join(", ");
    const story = [
      `In dieser Weihnachtsnacht machten sich ${cast} auf den Weg nach Bethlehem.`,
      ...ctx.log.slice(-14),
      ctx.keptMishears.length ? `Gabriel verstand unterwegs so manches falsch: ${ctx.keptMishears.map((m) => `„${m}“`).join(", ")}.` : "",
      "Am Ende standen alle an der Krippe und wussten: Diese Nacht vergessen wir nicht.",
      ...Object.values(blessings),
    ].filter(Boolean).join("\n\n");
    return { title: "Unsere Reise nach Bethlehem", story };
  }
}
