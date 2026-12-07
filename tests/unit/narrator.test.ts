import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { FALLBACK, SCHEMAS, STATION_IDS } from "../../server/content/scripts.ts";
import type { StoryContext } from "../../server/engine/types.ts";
import { seededRng } from "../../server/engine/util.ts";
import { ClaudeNarrator } from "../../server/narrator/claude.ts";
import { loadDrafts, normalize, OfflineNarrator } from "../../server/narrator/offline.ts";
import { SYSTEM } from "../../server/narrator/prompts.ts";
import { History } from "../../server/history.ts";

const ctx: StoryContext = {
  players: [
    { id: "p1", name: "Oma", role: "Maria", trait: { name: "Genießer", good: "isst gern", bad: "hat immer Hunger" } },
    { id: "p2", name: "Opa", role: "Josef" },
  ],
  memories: [], notes: "", log: ["Oma packte eine Decke ein."], keptMishears: [], steerBack: false, avoid: [],
};

describe("prepared texts", () => {
  test("every fallback script matches its schema", () => {
    for (const id of STATION_IDS) for (const s of FALLBACK[id]) expect(SCHEMAS[id].safeParse(s).success, id).toBe(true);
  });
  test("normalize tops up short lists and clamps numbers", () => {
    const base = structuredClone(FALLBACK.shepherds[0]);
    const s = normalize("shepherds", { ...base, hiding_places: ["Busch"], sheep: 500, hiding_place: 9 });
    expect(s.hiding_places).toHaveLength(6);
    expect(s.hiding_places[0]).toBe("Busch");
    expect(s.sheep).toBe(40);
    expect(s.hiding_place).toBe(5);
    const h = normalize("inn", { ...structuredClone(FALLBACK.inn[0]), price: 0.2 });
    expect(h.price).toBe(1);
  });
  test("loadDrafts keeps valid drafts and drops broken ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "drafts-"));
    const file = join(dir, "stations.json");
    writeFileSync(file, JSON.stringify({ manger: [FALLBACK.manger[0], { intro: 3 }], shepherds: "kaputt" }));
    const d = loadDrafts(file);
    expect(d.manger).toHaveLength(1);
    expect(d.shepherds).toEqual([]);
    expect(loadDrafts(join(dir, "fehlt.json"))).toEqual({});
    writeFileSync(file, "{nicht json");
    expect(loadDrafts(file)).toEqual({});
  });
});

describe("offline narrator", () => {
  const n = new OfflineNarrator(seededRng(4));
  test("a planned mishear always changes the sentence, and the answer is about what was heard", async () => {
    for (const said of ["Wir brauchen ein Zimmer.", "Okay", ""]) {
      const r = await n.speech({ stationId: "inn", character: "Wirt", role: "innkeeper", situation: "", speakerId: "p1", said, mishear: true }, ctx);
      expect(r.heard).not.toBe(said);
      expect(r.reply).toContain(r.heard.replace(/[.!?…]+$/, ""));
    }
  });
  test("without a mishear the answer never repeats what was said", async () => {
    const said = "Gibt es hier noch irgendwo ein Bett?";
    const r = await n.speech({ stationId: "inn", character: "Wirt", role: "innkeeper", situation: "", speakerId: "p1", said, mishear: false }, ctx);
    expect(r.heard).toBe(said);
    expect(r.reply).not.toContain(said);
    const prepared = await n.speech({ stationId: "inn", character: "Wirt", role: "innkeeper", situation: "", speakerId: "p1", said, mishear: false, preparedReply: "Leider nein." }, ctx);
    expect(prepared.reply).toBe("Leider nein.");
  });
  test("the same evening's stations are planned once, and the next evening gets other variants", async () => {
    const history = new History();
    const a = new OfflineNarrator(seededRng(1), history);
    const plan = await a.plan(ctx);
    for (const id of STATION_IDS) expect((await a.station(id, ctx)).intro).toBe((plan[id] as { intro: string }).intro);
    const b = new OfflineNarrator(seededRng(1), history);
    for (const id of STATION_IDS) expect((await b.station(id, ctx)).intro, id).not.toBe((plan[id] as { intro: string }).intro);
  });
  test("blessings are personal", async () => {
    const w = await n.wish("p1", "Ich schenke dir Plätzchen.", ctx);
    expect(w.blessing.startsWith("Oma")).toBe(true);
    expect(w.reply).toContain("Plätzchen");
  });
  test("keepsake retells the log", async () => {
    const k = await n.keepsake(ctx, { p1: "Oma: Segen." });
    expect(k.story).toContain("Decke");
    expect(k.story).toContain("Oma: Segen.");
  });
});

/** A fake Anthropic client: answers from a queue, or hangs until aborted. */
function fakeClient(answer: (body: Record<string, any>) => unknown | "hang" | Error) {
  const calls: { body: Record<string, any>; opts: Record<string, any> }[] = [];
  const client = {
    beta: {
      messages: {
        parse: (body: Record<string, any>, opts: { signal: AbortSignal }) => {
          calls.push({ body, opts });
          const a = answer(body);
          if (a === "hang") return new Promise((_, reject) => opts.signal.addEventListener("abort", () => reject(new Error("aborted"))));
          if (a instanceof Error) return Promise.reject(a);
          return Promise.resolve({ stop_reason: "end_turn", parsed_output: a });
        },
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

const fast = { speech: 50, wish: 50, station: 50, prefetch: 200, prefetchWait: 100, keepsake: 50 };

describe("claude narrator", () => {
  test("sends a cached system prompt, server-side fallbacks and structured output", async () => {
    const { client, calls } = fakeClient(() => ({ misheard: "Habt ihr ein Zimmermann?", reply: "Ein Zimmermann? Den habe ich!", mood: "verwirrt" }));
    const n = new ClaudeNarrator({ rng: seededRng(1), client, deadlines: fast });
    const r = await n.speech({ stationId: "inn", character: "Wirt", situation: "voll", speakerId: "p1", said: "Habt ihr ein Zimmer?", mishear: true }, ctx);
    expect(r.heard).toBe("Habt ihr ein Zimmermann?");
    const body = calls[0].body;
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.fallbacks).toBe("default");
    expect(body.betas).toContain("server-side-fallback-2026-07-01");
    expect(body.system[0].text).toBe(SYSTEM);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(body.output_config.effort).toBe("low");
    expect(body.output_config.format).toBeDefined();
    expect(body.messages[0].content).toContain("Habt ihr ein Zimmer?");
    expect(body.thinking).toBeUndefined();
  });

  test("errors and timeouts fall back to the prepared texts", async () => {
    for (const mode of ["hang", new Error("529 overloaded")] as const) {
      const { client } = fakeClient(() => mode);
      const n = new ClaudeNarrator({ rng: seededRng(1), client, deadlines: fast });
      const started = Date.now();
      const s = await n.station("manger", ctx);
      expect(SCHEMAS.manger.safeParse(s).success).toBe(true);
      const w = await n.wish("p1", "Ein Lied", ctx);
      expect(w.blessing.length).toBeGreaterThan(10);
      expect(Date.now() - started).toBeLessThan(1000);
      expect(n.calls.every((c) => !c.ok)).toBe(true);
    }
  });

  test("moods: Claude writes how each line is spoken, and the station schema asks for them", async () => {
    const { client, calls } = fakeClient((body) => !String(body.messages[0].content).includes("Situation:")
      ? { ...structuredClone(FALLBACK.star[0]), moods: [{ field: "intro", mood: "geheimnisvoll, leise" }] }
      : { misheard: "Habt ihr ein Zimmermann?", reply: "Ein Zimmermann? Den habe ich!", mood: "verwirrt, aber hilfsbereit." });
    const n = new ClaudeNarrator({ rng: seededRng(1), client, deadlines: fast });
    const r = await n.speech({ stationId: "inn", character: "Wirt", situation: "voll", speakerId: "p1", said: "Habt ihr ein Zimmer?", mishear: true }, ctx);
    expect(r.reply).toBe("Ein Zimmermann? Den habe ich!");
    expect(r.mood).toBe("verwirrt, aber hilfsbereit");
    expect(String(calls[0].body.messages[0].content)).toContain('"mood"');
    const st = (await n.station("star", ctx)) as Record<string, unknown>;
    expect(st.moods).toEqual([{ field: "intro", mood: "geheimnisvoll, leise" }]);
    expect(JSON.stringify(calls[1].body.output_config.format)).toContain("moods");
  });

  test("a mishear is guaranteed even if Claude repeats the sentence", async () => {
    const said = "Wir folgen dem Stern.";
    const { client } = fakeClient(() => ({ misheard: `„${said}“`, reply: "Ah, dem Stern!", mood: "x" }));
    const n = new ClaudeNarrator({ rng: seededRng(2), client, deadlines: fast });
    const r = await n.speech({ stationId: "star", character: "Herodes", role: "herod", situation: "", speakerId: "p1", said, mishear: true }, ctx);
    expect(r.heard).not.toBe(said);
    expect(r.reply).toContain(r.heard.replace(/[.!?…]+$/, ""));
  });

  test("a prefetched station is used instead of a second call", async () => {
    const script = structuredClone(FALLBACK.journey[1]);
    const { client, calls } = fakeClient(() => script);
    const n = new ClaudeNarrator({ rng: seededRng(3), client, deadlines: fast });
    n.prefetch("journey", ctx);
    n.prefetch("journey", ctx); // twice is fine
    const s = await n.station("journey", ctx);
    expect(calls).toHaveLength(1);
    expect(calls[0].body.output_config.effort).toBe("medium");
    expect(s.intro).toBe(script.intro);
  });

  test("a slow prefetch is not waited for forever", async () => {
    const { client } = fakeClient(() => "hang");
    const n = new ClaudeNarrator({ rng: seededRng(3), client, deadlines: { ...fast, prefetch: 5000, prefetchWait: 60 } });
    n.prefetch("star", ctx);
    const started = Date.now();
    const s = await n.station("star", ctx);
    expect(Date.now() - started).toBeLessThan(500);
    expect(SCHEMAS.star.safeParse(s).success).toBe(true);
  });

  test("the unwanted carol never comes through, even if Claude names it", async () => {
    const title = ["Stille", "Nacht"].join(" ");
    const { client } = fakeClient(() => ({ title: "Unser Abend", story: `Am Ende sangen alle ${title}.`, reply: `Wir singen ${title.toLowerCase()}!`, blessing: "Oma, alles Gute." }));
    const n = new ClaudeNarrator({ rng: seededRng(3), client, deadlines: fast });
    expect((await n.keepsake(ctx, {})).story).toBe("Am Ende sangen alle O du fröhliche.");
    expect((await n.wish("p1", "x", ctx)).reply).not.toMatch(/stille/i);
  });

  test("Claude's station output is normalized", async () => {
    const script = { ...structuredClone(FALLBACK.shepherds[0]), hiding_places: ["Busch", "Stein"], sheep: 3 };
    const { client } = fakeClient(() => script);
    const n = new ClaudeNarrator({ rng: seededRng(3), client, deadlines: fast });
    const s = await n.station("shepherds", ctx);
    expect(s.hiding_places).toHaveLength(6);
    expect(s.sheep).toBe(8);
  });
});
