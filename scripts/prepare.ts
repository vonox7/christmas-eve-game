// Thinks ahead before Christmas Eve: drafts several variants per station with high effort and
// stores them in drafts/stations.json. The live game uses them as inspiration for Claude and as
// the offline fallback. Drafts use placeholders ({Mary}, {Joseph}, {shepherd}, {magus}) instead of names.
//   bun run prepare-drafts         3 variants per station
//   VARIANTS=5 bun run prepare-drafts
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { FALLBACK, SCHEMAS, STATION_IDS, STATION_TITLES, type StationId } from "../server/content/scripts.ts";
import { hasPlaceholder } from "../server/engine/template.ts";
import { DRAFTS_FILE, loadDrafts, normalize } from "../server/narrator/offline.ts";
import { SYSTEM } from "../server/narrator/prompts.ts";

const VARIANTS = Number(process.env.VARIANTS ?? 3);
const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
const client = new Anthropic();

const ALLOWED = /\{(Mary|Joseph|shepherd|Shepherd|magus|Magus|name)\}/g;

function prompt(id: StationId, n: number) {
  const t = STATION_TITLES[id];
  return `Wir bereiten das Spiel vor. Die Namen der Mitspielenden kennen wir noch nicht.
Schreibe Entwurf Nummer ${n + 1} für die Station „${t.title}“ (${t.subtitle}), Feldschlüssel: ${id}.
Ausnahme von der Platzhalter-Regel, nur für diese Vorbereitung: Verwende keine Vornamen von Mitspielenden, sondern nur Figuren: Maria und Josef direkt, {shepherd} für „der Hirte“ (am Satzanfang {Shepherd}) und {magus} für „der Sterndeuter“ (am Satzanfang {Magus}). Keine anderen Platzhalter${id === "manger" ? " außer {name} in gift_prompt" : ""}.
Jeder Entwurf soll eine eigene Idee haben (anderes Hindernis, anderer Wirt, andere Verstecke, andere Wege). Bisherige Entwürfe zum Abgrenzen:
${JSON.stringify(FALLBACK[id])}`;
}

async function draft(id: StationId, n: number) {
  const started = Date.now();
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: prompt(id, n) }],
    output_config: { effort: "high", format: betaZodOutputFormat(SCHEMAS[id]) },
  });
  if (!res.parsed_output) throw new Error(`stop_reason ${res.stop_reason}`);
  const s = normalize(id, res.parsed_output as never);
  const leftovers = JSON.stringify(s).replace(ALLOWED, "");
  if (hasPlaceholder(leftovers)) throw new Error(`unknown placeholder in ${leftovers.slice(0, 200)}`);
  console.log(`  ✓ ${id} #${n + 1} (${Math.round((Date.now() - started) / 1000)} s)`);
  return s;
}

const existing = loadDrafts();
const out: Record<string, unknown[]> = {};
console.log(`Drafting ${VARIANTS} variants per station (${MODEL}, effort high) …`);
await Promise.all(STATION_IDS.map(async (id) => {
  const results = await Promise.allSettled(Array.from({ length: VARIANTS }, (_, n) => draft(id, n)));
  out[id] = [...(existing[id] ?? []), ...results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : (console.warn(`  ✗ ${id}: ${r.reason}`), [])))];
}));
mkdirSync(dirname(DRAFTS_FILE), { recursive: true });
writeFileSync(DRAFTS_FILE, JSON.stringify(out, null, 2));
console.log(`Saved: ${DRAFTS_FILE} (${Object.values(out).reduce((a, l) => a + l.length, 0)} drafts)`);
