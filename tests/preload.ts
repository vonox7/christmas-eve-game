// Runs before every test file (see bunfig.toml). Tests must never cost money: Bun loads .env
// for `bun test` too, so the real keys would otherwise be in reach. Here they are removed and
// every request that would leave this laptop fails loudly. Tests use injected fake clients.
for (const k of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) delete process.env[k];
process.env.VOICE_ENGINE = "off";
process.env.NARRATOR = "offline";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const realFetch = globalThis.fetch;
const guarded = ((input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!LOCAL.has(url.hostname)) {
    return Promise.reject(new Error(`Tests must not call outside services (paid APIs): ${url.hostname}. Inject a fake fetch or client.`));
  }
  return realFetch(input, init);
}) as typeof fetch;
globalThis.fetch = Object.assign(guarded, realFetch);
