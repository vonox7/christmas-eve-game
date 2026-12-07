// Proves the guard in tests/preload.ts: tests cannot reach Gemini or Claude.
import { expect, test } from "bun:test";
import Anthropic from "@anthropic-ai/sdk";
import { Voice } from "../../server/voice.ts";

test("no API keys and no voice engine by default", () => {
  expect(process.env.GEMINI_API_KEY).toBeUndefined();
  expect(process.env.ANTHROPIC_API_KEY).toBeUndefined();
  expect(new Voice().enabled).toBe(false);
});

test("requests to Gemini and Claude fail before leaving the laptop", async () => {
  await expect(fetch("https://generativelanguage.googleapis.com/v1beta/interactions", { method: "POST" })).rejects.toThrow("Tests must not call");
  const claude = new Anthropic({ apiKey: "not-a-real-key", maxRetries: 0 });
  const sent = Promise.resolve().then(() => claude.messages.create({ model: "claude-opus-5-5", max_tokens: 5, messages: [{ role: "user", content: "hi" }] }));
  await expect(sent).rejects.toThrow("Connection to api.anthropic.com failed");
  const gemini = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "not-a-real-key" });
  expect(await gemini.get({ text: "Hallo", kind: "narrator" })).toBeNull();
});
