import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { castFor, clean, makeVoices, retryWait, toWav, Voice, voiceKey } from "../../server/voice.ts";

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

// These save a voice, which needs ffmpeg. Only `bun run prerender` makes voices, so CI (which only
// builds the game) skips them; on the computer that makes voices they run.
const fast = { apiKey: "k", requestsPerMinute: 100000 };
const saves = Bun.which("ffmpeg") ? test : test.skip;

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
    expect(voiceKey({ text: "Hallo", kind: "gabriel", mood: "leise" })).not.toBe(voiceKey({ text: "Hallo", kind: "gabriel" }));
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

describe("the game's voices", () => {
  test("plays only what is in public/voices/, a missing line is read aloud, nothing is made", () => {
    const dir = tmp();
    const shippedLine = { text: "Fürchtet euch nicht!", kind: "gabriel" as const, who: "Gabriel" };
    expect(new Voice({ engine: "gemini", dir }).enabled).toBe(false); // no voices at all
    Bun.write(join(dir, `${voiceKey(shippedLine)}.webm`), "x");
    const v = new Voice({ engine: "gemini", dir });
    expect(v.enabled).toBe(true);
    const url = v.url(shippedLine);
    expect(url).toBe(`/voices/${voiceKey(shippedLine)}.webm`);
    expect(v.fileFor(url!)).toBe(join(dir, `${voiceKey(shippedLine)}.webm`));
    expect(v.url({ text: "Diese Zeile fehlt.", kind: "narrator" })).toBeNull();
    for (const bad of ["/voices/../x.webm", "/voices/abc.webm", "/emoji/1f35e.png"]) expect(v.fileFor(bad)).toBeUndefined();
    expect(v.stats).toEqual({ hits: 1, missing: 1 });
    expect(readdirSync(dir)).toHaveLength(1);
  });

  test("off means off", () => {
    const dir = tmp();
    Bun.write(join(dir, `${voiceKey({ text: "Hallo", kind: "narrator" })}.webm`), "x");
    const v = new Voice({ engine: "off", dir });
    expect(v.enabled).toBe(false);
    expect(v.url({ text: "Hallo", kind: "narrator" })).toBeNull();
  });
});

describe("making voices (bun run prerender)", () => {
  saves("sends the documented request and saves Opus, once per line", async () => {
    const api = fakeApi();
    const dir = tmp();
    const line = { text: "„Fürchtet euch nicht!“", kind: "gabriel" as const, who: "Gabriel" };
    const r = await makeVoices([line, line], { ...fast, dir, fetch: api.fetch });
    expect(r).toEqual({ made: 1, failed: 0, left: 0, dayLimitUntil: "" });
    // Kept as Opus in WebM (EBML header), not as Gemini's WAV.
    const file = join(dir, `${voiceKey(line)}.webm`);
    expect([...new Uint8Array(await Bun.file(file).arrayBuffer()).slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    const c = api.calls[0];
    expect(c.url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(c.headers["x-goog-api-key"]).toBe("k");
    expect(c.body.model).toBe("gemini-3.8-flash-tts");
    expect(c.body.response_format).toEqual({ type: "audio" });
    expect(c.body.generation_config.speech_config[0].voice).toBe(castFor("gabriel").voice);
    expect(c.body.input[0].content[0].text).toBe("Fürchtet euch nicht!");
    expect(c.body.input[0].content[0].annotations[0].type).toBe("speech_metadata");
    // Run again: nothing left to make, no request.
    expect((await makeVoices([line], { ...fast, dir, fetch: api.fetch })).made).toBe(0);
    expect(api.calls).toHaveLength(1);
    expect(new Voice({ engine: "gemini", dir }).url(line)).toBe(`/voices/${voiceKey(line)}.webm`);
    expect(file).toEndWith(".webm");
  });

  saves("retries on overload, gives up on a line after four attempts", async () => {
    const ok = fakeApi({ fail: 1 });
    expect((await makeVoices([{ text: "Hallo", kind: "character", who: "Esel" }], { ...fast, dir: tmp(), fetch: ok.fetch, retryBaseMs: 10 })).made).toBe(1);
    expect(ok.calls).toHaveLength(2);
    const bad = fakeApi({ fail: 5 });
    const r = await makeVoices([{ text: "Hallo", kind: "character" }], { ...fast, dir: tmp(), fetch: bad.fetch, retryBaseMs: 10 });
    expect(bad.calls).toHaveLength(4);
    expect(r).toEqual({ made: 0, failed: 1, left: 1, dayLimitUntil: "" });
  });

  saves("stays under the per-minute limit", async () => {
    const api = fakeApi();
    const started = Date.now();
    const r = await makeVoices(Array.from({ length: 6 }, (_, i) => ({ text: `Satz ${i}`, kind: "narrator" as const })), { apiKey: "k", dir: tmp(), fetch: api.fetch, requestsPerMinute: 4, rateWindowMs: 300, concurrency: 6 });
    expect(r.made).toBe(6);
    // 3 per window (one below the limit): the last ones wait for the next window.
    expect(Date.now() - started).toBeGreaterThanOrEqual(300);
  });

  saves("a 429 pauses all requests for as long as Gemini asks, then the line is made", async () => {
    let first = true;
    const calls: number[] = [];
    const fetch429 = (async () => {
      calls.push(Date.now());
      if (first) { first = false; return new Response(JSON.stringify({ error: { message: "Rate limit exceeded. Please retry in 0.4s or upgrade your tier." } }), { status: 429 }); }
      return Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", data: Buffer.from(pcm).toString("base64") }] }] });
    }) as unknown as typeof globalThis.fetch;
    const r = await makeVoices([{ text: "Hallo", kind: "narrator" }], { ...fast, dir: tmp(), fetch: fetch429 });
    expect(calls).toHaveLength(2);
    expect(calls[1] - calls[0]).toBeGreaterThanOrEqual(380);
    expect(r).toEqual({ made: 1, failed: 0, left: 0, dayLimitUntil: "" });
  });

  test("needs a key", async () => {
    await expect(makeVoices([{ text: "Hallo", kind: "narrator" }], { apiKey: "", dir: tmp() })).rejects.toThrow("GEMINI_API_KEY");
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

  test("a daily refusal stops everything; the rest comes next time", async () => {
    let calls = 0;
    const refuse = (async () => { calls++; return dayRefusal(); }) as unknown as typeof globalThis.fetch;
    const dir = tmp();
    const lines = ["Eins", "Zwei", "Drei", "Vier", "Fünf"].map((text) => ({ text, kind: "narrator" as const }));
    const r = await makeVoices(lines, { ...fast, dir, fetch: refuse, concurrency: 1 });
    expect(calls).toBe(1);
    expect(r.made).toBe(0);
    expect(r.failed).toBe(0);
    expect(r.left).toBe(5);
    expect(r.dayLimitUntil).not.toBe("");
    expect(readdirSync(dir)).toEqual([]); // nothing about the limit is kept on disk
  });
});
