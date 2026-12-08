// Proves the guard in tests/preload.ts: tests cannot reach Gemini (or any other paid service).
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeVoices, Voice } from "../../server/voice.ts";

test("no API keys and no voices by default", () => {
  expect(process.env.GEMINI_API_KEY).toBeUndefined();
  expect(process.env.ANTHROPIC_API_KEY).toBeUndefined();
  expect(new Voice().enabled).toBe(false);
});

test("requests to Gemini and other services fail before leaving the laptop", async () => {
  await expect(fetch("https://generativelanguage.googleapis.com/v1beta/interactions", { method: "POST" })).rejects.toThrow("Tests must not call");
  await expect(fetch("https://api.anthropic.com/v1/messages", { method: "POST" })).rejects.toThrow("Tests must not call");
  // Even with a key, making a voice ends at the guard (counted as a failed line, nothing saved).
  const r = await makeVoices([{ text: "Hallo", kind: "narrator" }], { apiKey: "not-a-real-key", dir: mkdtempSync(join(tmpdir(), "voices-")) });
  expect(r).toMatchObject({ made: 0, failed: 1 });
});
