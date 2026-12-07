import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { castFor, clean, MAC_PREFS, macRate, macRole, pickMacVoice, toWav, Voice } from "../../server/voice.ts";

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
    const v = new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: fakeApi().fetch });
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
    const v = new Voice({ engine: "gemini", apiKey: "", dir: tmp() });
    expect(v.enabled).toBe(false);
    expect(await v.get({ text: "Hallo", kind: "narrator" })).toBeNull();
  });

  test("sends the documented request and caches the result", async () => {
    const api = fakeApi();
    const v = new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: api.fetch });
    const line = { text: "„Fürchtet euch nicht!“", kind: "gabriel" as const, who: "Gabriel" };
    const file = await v.get(line);
    expect(file).toBeTruthy();
    expect(String.fromCharCode(...new Uint8Array(await Bun.file(file!).arrayBuffer()).slice(0, 4))).toBe("RIFF");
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
    const v = new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: api.fetch });
    const line = { text: "Ein Stern!", kind: "narrator" as const };
    const [a, b] = await Promise.all([v.get(line), v.get(line)]);
    expect(a).toBe(b);
    expect(api.calls).toHaveLength(1);
  });

  test("renders ahead in the background, then plays from cache", async () => {
    const api = fakeApi({ delay: 5 });
    const v = new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: api.fetch, concurrency: 2 });
    const lines = ["Eins.", "Zwei.", "Drei.", "Eins."].map((text) => ({ text, kind: "narrator" as const }));
    v.ahead(lines);
    await v.idle();
    expect(api.calls).toHaveLength(3);
    await v.get(lines[1]);
    expect(api.calls).toHaveLength(3);
    expect(v.stats.hits).toBe(1);
  });

  test("retries once on overload, gives up quietly after that", async () => {
    const ok = fakeApi({ fail: 1 });
    expect(await new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: ok.fetch }).get({ text: "Hallo", kind: "character", who: "Esel" })).toBeTruthy();
    expect(ok.calls).toHaveLength(2);
    const bad = fakeApi({ fail: 5 });
    const v = new Voice({ engine: "gemini", apiKey: "k", dir: tmp(), fetch: bad.fetch });
    expect(await v.get({ text: "Hallo", kind: "character" })).toBeNull();
    expect(v.stats.failed).toBe(1);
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
