import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { castFor, clean, MAC_PREFS, macRate, macRole, pickMacVoice, retryWait, toWav, Voice } from "../../server/voice.ts";

const pcm = new Uint8Array([1, 0, 2, 0, 3, 0]);

function fakeApi(opts: { fail?: number; delay?: number; wav?: boolean } = {}) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  let failures = opts.fail ?? 0;
  const fakeFetch: typeof globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    if (opts.delay) await Bun.sleep(opts.delay);
    if (failures-- > 0) return new Response("overloaded", { status: 503 });
    const audio = opts.wav ? toWav(pcm) : pcm;
    return Response.json({ steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "audio", data: Buffer.from(audio).toString("base64") }] }] });
  }) as unknown as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls };
}

const tmp = () => mkdtempSync(join(tmpdir(), "voices-"));

describe("voice casting", () => {
  test("narrator, angel and characters sound different", () => {
    const voices = new Set([castFor("narrator").voice, castFor("gabriel").voice, castFor("character", "König Herodes").voice, castFor("character", "Wirt Benjamin").voice, castFor("character", "Wirtin Hanna").voice]);
    expect(voices.size).toBe(5);
    for (const k of ["narrator", "gabriel", "character", "player"] as const) expect(castFor(k).style).toContain("German");
  });
  test("a mood shapes one line but keeps the speaker's voice", () => {
    const plain = castFor("gabriel", "Gabriel");
    const soft = castFor("gabriel", "Gabriel", "flüsternd, geheimnisvoll");
    expect(soft.voice).toBe(plain.voice);
    expect(soft.style).toContain(plain.style);
    expect(soft.style).toContain("flüsternd, geheimnisvoll");
    expect(castFor("gabriel", "Gabriel", "  ").style).toBe(plain.style);
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: fakeApi().fetch });
    expect(v.key({ text: "Hallo", kind: "gabriel", mood: "leise" })).not.toBe(v.key({ text: "Hallo", kind: "gabriel" }));
  });
  test("clean removes quotes and squeezes whitespace", () => {
    expect(clean("  „Fürchte dich   nicht!“ ")).toBe("Fürchte dich nicht!");
  });
  test("raw PCM is wrapped as WAV, WAV stays as is", () => {
    const wav = toWav(pcm);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(wav.length).toBe(44 + pcm.length);
    expect(toWav(wav)).toBe(wav);
  });
});

describe("voice renderer", () => {
  test("is off without an API key", async () => {
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "", dir: tmp() });
    expect(v.enabled).toBe(false);
    expect(await v.get({ text: "Hallo", kind: "narrator" })).toBeNull();
  });

  test("without a key, plays the shipped lines and never asks Gemini", async () => {
    // A friend's laptop: voices/ came with the game, there is no key.
    const dir = tmp();
    const api = fakeApi();
    const maker = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir, fetch: api.fetch });
    const shippedLine = { text: "Fürchtet euch nicht!", kind: "gabriel" as const, who: "Gabriel" };
    expect(await maker.get(shippedLine)).toBeTruthy();
    const calls = api.calls.length;

    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "", dir, fetch: api.fetch, liveWaitMs: 5000 });
    expect(v.enabled).toBe(true);
    expect(v.canMake).toBe(false);
    expect(v.label).toContain("1 lines from voices/");
    expect(await v.get(shippedLine)).toBe(maker.file(maker.key(shippedLine)));
    // A missing line is read aloud at once, without waiting for a voice that cannot come.
    const started = Date.now();
    expect(await v.get({ text: "Diese Zeile fehlt.", kind: "narrator" })).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
    v.ahead([{ text: "Noch eine fehlt.", kind: "narrator" }]);
    v.warm([{ text: "Und noch eine.", kind: "narrator" }]);
    await v.idle(true);
    expect(api.calls.length).toBe(calls);
    expect(v.stats.missing).toBe(1);
  });

  test("sends the documented request and caches the result", async () => {
    const api = fakeApi();
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: api.fetch });
    const line = { text: "„Fürchtet euch nicht!“", kind: "gabriel" as const, who: "Gabriel" };
    const file = await v.get(line);
    expect(file).toBeTruthy();
    // Kept as Opus in WebM (EBML header), not as Gemini's WAV.
    expect(file!.endsWith(".webm")).toBe(true);
    expect([...new Uint8Array(await Bun.file(file!).arrayBuffer()).slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    const c = api.calls[0];
    expect(c.url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(c.headers["x-goog-api-key"]).toBe("k");
    expect(c.body.model).toBe("gemini-3.8-flash-tts");
    expect(c.body.response_format).toEqual({ type: "audio" });
    expect(c.body.generation_config.speech_config[0].voice).toBe(castFor("gabriel").voice);
    expect(c.body.input[0].content[0].text).toBe("Fürchtet euch nicht!");
    expect(c.body.input[0].content[0].annotations[0].type).toBe("speech_metadata");
    // Same line again: from disk, no second request.
    expect(await v.get(line)).toBe(file);
    expect(api.calls).toHaveLength(1);
    expect(v.stats.hits).toBe(1);
  });

  test("parallel requests for one line make a single API call", async () => {
    const api = fakeApi({ delay: 30 });
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: api.fetch });
    const line = { text: "Ein Stern!", kind: "narrator" as const };
    const [a, b] = await Promise.all([v.get(line), v.get(line)]);
    expect(a).toBe(b);
    expect(api.calls).toHaveLength(1);
  });

  test("renders ahead in the background, then plays from cache", async () => {
    const api = fakeApi({ delay: 5 });
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: api.fetch, concurrency: 2 });
    const lines = ["Eins.", "Zwei.", "Drei.", "Eins."].map((text) => ({ text, kind: "narrator" as const }));
    v.ahead(lines);
    await v.idle();
    expect(api.calls).toHaveLength(3);
    await v.get(lines[1]);
    expect(api.calls).toHaveLength(3);
    expect(v.stats.hits).toBe(1);
  });

  test("retries on overload, gives up quietly after four attempts", async () => {
    const ok = fakeApi({ fail: 1 });
    expect(await new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: ok.fetch, retryBaseMs: 10 }).get({ text: "Hallo", kind: "character", who: "Esel" })).toBeTruthy();
    expect(ok.calls).toHaveLength(2);
    const bad = fakeApi({ fail: 5 });
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: bad.fetch, liveWaitMs: 100, retryBaseMs: 10 });
    expect(await v.get({ text: "Hallo", kind: "character" })).toBeNull();
    await Bun.sleep(200); // the background attempts finish
    expect(bad.calls).toHaveLength(4);
    expect(v.stats.failed).toBe(1);
  });
});

describe("Gemini's per-minute limit", () => {
  test("background lines never exceed the limit and keep room for live lines", async () => {
    const api = fakeApi();
    const v = new Voice({ engine: "gemini", macVoices: [], apiKey: "k", dir: tmp(), fetch: api.fetch, requestsPerMinute: 5, rateWindowMs: 300, concurrency: 5 });
    v.ahead(Array.from({ length: 6 }, (_, i) => ({ text: `Satz ${i}`, kind: "narrator" as const })));
    await Bun.sleep(100);
    expect(api.calls).toHaveLength(2); // 5 per window, minus 3 kept free for the TV
    expect(await v.get({ text: "Jetzt sofort", kind: "gabriel" })).toBeTruthy(); // a live line still gets through
    await v.idle();
    expect(api.calls).toHaveLength(7);
    expect(v.stats.failed).toBe(0);
  });
  test("a 429 pauses all requests for as long as Gemini asks, then the line is made", async () => {
    let first = true;
    const calls: number[] = [];
    const fetch429 = (async () => {
      calls.push(Date.now());
      if (first) { first = false; return new Response(JSON.stringify({ error: { message: "Rate limit exceeded. Please retry in 0.4s or upgrade your tier." } }), { status: 429 }); }
      return Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", data: Buffer.from(pcm).toString("base64") }] }] });
    }) as unknown as typeof globalThis.fetch;
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: fetch429 });
    v.ahead([{ text: "Hallo", kind: "narrator" }]);
    await v.idle();
    expect(calls).toHaveLength(2);
    expect(calls[1] - calls[0]).toBeGreaterThanOrEqual(380);
    expect(v.stats.failed).toBe(0);
    expect(v.stats.rendered).toBe(1);
  });
  test("when Gemini is too slow there is no stand-in voice; a repeat gets Gemini's version", async () => {
    const slow = fakeApi({ delay: 600 });
    const v = new Voice({ engine: "gemini", macVoices: ["Anna"], apiKey: "k", dir: tmp(), fetch: slow.fetch, requestsPerMinute: 100000, liveWaitMs: 200 });
    expect(await v.get({ text: "Frohe Weihnachten!", kind: "narrator" })).toBeNull();
    expect(v.stats.missing).toBe(1);
    await Bun.sleep(700);
    expect(await v.get({ text: "Frohe Weihnachten!", kind: "narrator" })).toBeTruthy();
    expect(slow.calls).toHaveLength(1);
  });
});

describe("Gemini's daily limit", () => {
  const dayRefusal = () => new Response(JSON.stringify({ error: { message: "Rate limit exceeded for model gemini-3.8-flash-tts (limit: 100 requests per day on Tier 1). Please retry in 15h9m19s or upgrade your tier.", code: "too_many_requests" } }), { status: 429 });

  test("reads Gemini's wait times", () => {
    expect(retryWait("Please retry in 0.4s or upgrade")).toBe(400);
    expect(retryWait("Please retry in 15h9m19s or upgrade")).toBe((15 * 3600 + 9 * 60 + 19) * 1000);
    expect(retryWait("retry in 2m")).toBe(120000);
    expect(retryWait("retry in 500ms")).toBe(500);
    expect(retryWait("no hint")).toBeUndefined();
  });

  test("a daily refusal stops all requests, also after a restart, and no line is retried", async () => {
    const dir = tmp();
    let calls = 0;
    const refuse = (async () => { calls++; return dayRefusal(); }) as unknown as typeof globalThis.fetch;
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir, fetch: refuse });
    v.ahead([{ text: "Eins", kind: "narrator" }, { text: "Zwei", kind: "narrator" }, { text: "Drei", kind: "narrator" }, { text: "Vier", kind: "narrator" }]);
    await v.idle();
    expect(calls).toBeLessThanOrEqual(3); // only the ones already on their way
    expect(v.stats.failed).toBe(0);
    expect(v.status().dayLimitUntil).not.toBe("");
    expect(await v.get({ text: "Fünf", kind: "gabriel" })).toBeNull(); // the TV shows it to read aloud, at once
    const before = calls;
    const restarted = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir, fetch: refuse });
    expect(await restarted.get({ text: "Sechs", kind: "gabriel" })).toBeNull();
    expect(calls).toBe(before);
  });

  test("the warm-up leaves part of the day for the game and does not wait for tomorrow", async () => {
    const api = fakeApi();
    const v = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "k", dir: tmp(), fetch: api.fetch, requestsPerDay: 5, warmReserve: 2, concurrency: 1 });
    v.warm(Array.from({ length: 6 }, (_, i) => ({ text: `Vorrat ${i}`, kind: "narrator" as const })));
    await v.idle(true);
    expect(api.calls).toHaveLength(3);
    expect(v.warmLeft).toBe(3);
    expect(await v.get({ text: "Im Spiel", kind: "gabriel" })).toBeTruthy(); // the game still gets its lines
    expect(v.status().today).toBe(4);
  });
});

describe("macOS voices", () => {
  const installed = ["Anna (German (Germany))", "Grandpa (German (Germany))", "Reed (German (Germany))", "Yannick (Premium)", "Helena (Enhanced)"];
  test("each speaker gets the best installed German voice, by full name", () => {
    expect(pickMacVoice(MAC_PREFS.gabriel, installed)).toBe("Yannick (Premium)");
    expect(pickMacVoice(MAC_PREFS.donkey, installed)).toBe("Grandpa (German (Germany))");
    expect(pickMacVoice(MAC_PREFS.narrator, installed)).toBe("Anna (German (Germany))");
    expect(pickMacVoice(MAC_PREFS.woman, installed)).toBe("Helena (Enhanced)");
    // Never a bare name: "Flo" alone would be the English Flo.
    expect(pickMacVoice(["Flo"], ["Flo (German (Germany))"])).toBe("Flo (German (Germany))");
    expect(pickMacVoice(["Petra (Premium)"], ["Anna (German (Germany))", "Markus (Enhanced)"])).toBe("Markus (Enhanced)");
  });
  test("roles and moods", () => {
    expect(macRole("character", "König Herodes")).toBe("herod");
    expect(macRole("character", "Wirtin Hanna")).toBe("woman");
    expect(macRole("character", "Wirt Benjamin")).toBe("innkeeper");
    expect(macRole("character", "Esel")).toBe("donkey");
    expect(macRate("narrator", "solemn and slow")).toBeLessThan(macRate("narrator"));
    expect(macRate("gabriel", "cheerful")).toBeGreaterThan(macRate("gabriel"));
  });
  test("the cache key follows voice and speed, and off means off", () => {
    const v = new Voice({ engine: "macos", macVoices: installed, dir: tmp() });
    expect(v.enabled).toBe(true);
    expect(v.key({ text: "Hallo", kind: "gabriel", mood: "solemn" })).not.toBe(v.key({ text: "Hallo", kind: "gabriel" }));
    expect(new Voice({ engine: "off", dir: tmp() }).enabled).toBe(false);
    expect(new Voice({ engine: "macos", macVoices: [], dir: tmp() }).enabled).toBe(false);
  });
  test.skipIf(process.platform !== "darwin")("renders a real line with say", async () => {
    const v = new Voice({ engine: "macos", dir: tmp() });
    const file = await v.get({ text: "-v Frohe Weihnachten!", kind: "narrator" });
    expect(file).toBeTruthy();
    const bytes = new Uint8Array(await Bun.file(file!).arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(bytes.length).toBeGreaterThan(10000);
  });
});
