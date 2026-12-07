// Offline narrator: prepared drafts + hand-written fallbacks. Used when Claude is unavailable,
// as the safety net inside the Claude narrator, and in fast tests.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { traitById } from "../content/cast.ts";
import { offlineMishear } from "../content/mishear.ts";
import { FALLBACK, LIST_MINIMUMS, SCHEMAS, type StationId, type StationScript } from "../content/scripts.ts";
import type { CharacterRole, Keepsake, Narrator, SpeechRequest, SpeechResult, StoryContext, WishResult } from "../engine/types.ts";
import { pick, type Rng } from "../engine/util.ts";
import { History, textKey } from "../history.ts";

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

/** Every prepared variant of a station (drafts first), normalized. */
export function preparedScripts<K extends StationId>(id: K, drafts = loadDrafts()): StationScript<K>[] {
  return [...((drafts[id] ?? []) as StationScript<K>[]), ...(FALLBACK[id] as StationScript<K>[])].map((s) => normalize(id, structuredClone(s)));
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

/**
 * Answers when Gabriel misheard: the character reacts to the misheard sentence. That is the gag,
 * so here (and only here) the words are quoted.
 */
const MISHEARD_REPLIES: Record<CharacterRole, string[]> = {
  gabriel: [
    "„{heard}“? Das ist eine ungewöhnliche Antwort. Ich gebe sie trotzdem genau so nach oben weiter.",
    "„{heard}“ … Gut, das schreibe ich mir so auf. Oben werden sie staunen.",
    "„{heard}“! Davon steht in meinen Unterlagen nichts. Aber es gefällt mir.",
    "Aha, „{heard}“. Ich nicke jetzt einmal, als hätte ich alles verstanden.",
  ],
  donkey: [
    "„{heard}“? Ich bin nur ein Esel, aber so etwas habe ich noch nie gehört. Na gut, ich gehe. Aus reiner Neugier.",
    "Hast du gerade „{heard}“ gesagt? Das ist das Netteste, was man mir je gesagt hat. Glaube ich.",
    "„{heard}“. Hm. Darüber muss ich nachdenken. Am besten im Gehen.",
  ],
  innkeeper: [
    "„{heard}“? Was soll denn das heißen? Nein, nein, voll ist voll.",
    "Wie bitte, „{heard}“? Das ist das Seltsamste, was ich heute gehört habe. Und ich hatte schon einen Gast mit einem Kamel im Zimmer.",
    "„{heard}“ … So redet man also in Nazareth? Bei uns in Bethlehem sagt man einfach Gute Nacht.",
  ],
  host: [
    "„{heard}“? Ach, ihr seid ja ganz durcheinander vor Müdigkeit. Kommt herein, hinten im Stall ist es warm.",
    "„{heard}“, sagst du? Das habe ich noch nie gehört, aber es klingt freundlich. Kommt mit!",
  ],
  herod: [
    "„{heard}“? Wie geheimnisvoll. Ich lasse sofort meine Schriftgelehrten nachschlagen, was das bedeutet.",
    "Soso, „{heard}“. Ich merke mir das. Ich merke mir alles.",
    "„{heard}“ … Ist das eine Geheimsprache aus dem Morgenland? Sehr verdächtig. Und sehr interessant.",
  ],
};

/** Answers to free speech (no suggestion tapped), without repeating what was said. */
const FREE_REPLIES: Record<CharacterRole, string[]> = {
  gabriel: ["Schön gesagt. Genau so soll es sein.", "Das richte ich oben aus, Wort für Wort.", "Da wird sich der ganze Himmel freuen.", "Danke. Das hat gutgetan, nach dem langen Flug."],
  donkey: ["Na gut. Weil du so nett fragst. Aber oben will ich eine Pause.", "Hm. Überzeugend. Ich gehe, aber nur ganz langsam.", "Das hat mir noch keiner gesagt. Also gut, auf geht's."],
  innkeeper: ["Das glaube ich euch ja. Aber es ist wirklich alles voll. Versucht es weiter hinten in der Gasse.", "Ich würde ja gern, aber ich habe keinen Platz, nicht einmal für eine Maus.", "Tut mir leid, so leid. Aber mein Haus platzt aus allen Nähten."],
  host: ["Kommt herein, kommt herein. Hinten im Stall ist Platz für euch.", "Das passt schon. Einen warmen Platz findet man bei mir immer.", "Ich bringe euch gleich eine Decke und etwas Warmes zu trinken."],
  herod: ["Wie interessant. Gebt mir Bescheid, sobald ihr mehr wisst.", "Soso. Ich bin ganz Ohr, wie ihr seht.", "Wunderbar. Wir bleiben in Verbindung, meine Freunde."],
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
  /** Which variant each station gets this evening, chosen once. */
  private chosen = new Map<StationId, StationScript>();
  private history: History;

  constructor(private rng: Rng, history?: History) {
    this.history = history ?? new History();
  }

  /** The prepared variant for a station: one nobody played before, when possible. */
  private choose<K extends StationId>(id: K): StationScript<K> {
    if (!this.chosen.has(id)) {
      const pool = [...((this.drafts[id] ?? []) as StationScript<K>[]), ...(FALLBACK[id] as StationScript<K>[])];
      const pickd = this.history.fresh(`station:${id}`, pool, this.rng, (s) => textKey((s as { intro: string }).intro));
      this.chosen.set(id, normalize(id, structuredClone(pickd)) as StationScript);
    }
    return structuredClone(this.chosen.get(id)) as StationScript<K>;
  }

  async plan(_ctx: StoryContext) {
    return Object.fromEntries((Object.keys(SCHEMAS) as StationId[]).map((id) => [id, this.choose(id)]));
  }

  async station<K extends StationId>(id: K, _ctx: StoryContext): Promise<StationScript<K>> {
    return this.choose(id);
  }

  async speech(req: SpeechRequest, _ctx: StoryContext): Promise<SpeechResult> {
    const role: CharacterRole = req.role ?? "gabriel";
    if (req.mishear) {
      const m = offlineMishear(req.said, this.rng, (key) => this.history.seen("mishear", key));
      if (m.key) this.history.mark("mishear", m.key);
      const reply = this.history.fresh(`misheard:${role}`, MISHEARD_REPLIES[role], this.rng).replace("{heard}", m.heard.replace(/[.!?…]+$/, ""));
      return { heard: m.heard, reply };
    }
    return { heard: req.said, reply: req.preparedReply ?? this.history.fresh(`reply:${role}`, FREE_REPLIES[role], this.rng) };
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
