// End to end over the real server: HTTP pages, WebSocket protocol, a scripted TV (acks speech,
// "hears" answers, finishes songs), two human phones, two bots, and a phone that reconnects.
import { afterAll, describe, expect, test } from "bun:test";
import { createApp } from "../../server/app.ts";
import { MOODS } from "../../server/content/moods.ts";
import { STATION_IDS } from "../../server/content/scripts.ts";
import { toWav, Voice } from "../../server/voice.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ClientState } from "../../client/types.ts";

type Msg = Record<string, any>;

class Client {
  ws!: WebSocket;
  state?: ClientState;
  you?: string | null;
  token?: string;
  errors: string[] = [];
  seen = new Set<string>();
  constructor(private url: string, private as: "tv" | "phone", private onState: (c: Client, s: ClientState) => void = () => {}) {}

  open(token?: string): Promise<void> {
    this.ws = new WebSocket(this.url);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as Msg;
      if (m.t === "state") { this.state = m as ClientState; this.onState(this, this.state); }
      if (m.t === "you") { this.you = m.playerId; if (m.token) this.token = m.token; }
      if (m.t === "error") this.errors.push(m.error);
    };
    return new Promise((r) => { this.ws.onopen = () => { this.send({ t: "hello", as: this.as, token }); r(); }; });
  }
  send(m: Msg) { this.ws.send(JSON.stringify(m)); }
  close() { this.ws.close(); }
  /** Runs fn once per step id. */
  once(id: string, fn: () => void) { if (!this.seen.has(id)) { this.seen.add(id); fn(); } }
}

const until = async (cond: () => boolean, ms = 30000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`Zeitüberschreitung bei: ${cond.toString().slice(0, 120)}`);
    await Bun.sleep(10);
  }
};

/** What a human does with their phone. */
function phoneBrain(c: Client, s: ClientState) {
  const me = s.players.find((p) => p.id === c.you);
  if (!me) return;
  if (s.phase === "traits" && !me.trait) {
    const taken = new Set(s.players.map((p) => p.trait?.id));
    const free = me.hand.find((t) => t && !taken.has(t.id));
    if (free) c.once(`trait-${free.id}`, () => c.send({ t: "trait", traitId: free.id }));
  }
  const cur = s.current;
  if (cur.kind !== "task" || !cur.assignees.includes(me.id) || cur.result) return;
  if (cur.control === "pass") {
    const chain = cur.chain ?? [];
    if (chain[chain.length - 1] !== me.id) return;
    const next = cur.assignees.find((id) => !chain.includes(id));
    if (next) c.once(`${cur.id}-${chain.length}`, () => c.send({ t: "answer", stepId: cur.id, value: next }));
    return;
  }
  if (cur.done.includes(me.id)) return;
  if (cur.control === "beat") {
    c.once(cur.id, () => { for (let i = 0; i < (cur.taps ?? 8); i++) c.send({ t: "answer", stepId: cur.id, value: 1 }); });
    return;
  }
  const value = cur.control === "guess" ? 17 : cur.control === "tap" ? 1 : (cur.options?.length ?? 1) - 1;
  c.once(cur.id, () => c.send({ t: "answer", stepId: cur.id, value }));
}

/** What the TV page does: read aloud (instantly), listen, finish songs. */
function tvBrain(c: Client, s: ClientState) {
  const cur = s.current;
  if (!("id" in cur)) return;
  c.once(cur.id, () => {
    if (cur.kind === "say" || cur.kind === "verse" || cur.kind === "blessing") setTimeout(() => c.send({ t: "spoken", stepId: cur.id }), 2);
    if (cur.kind === "listen") {
      c.send({ t: "partial", stepId: cur.id, text: "Wir suchen" });
      setTimeout(() => c.send({ t: "heard", stepId: cur.id, text: "Wir suchen ein Zimmer für die Nacht, bitte." }), 5);
    }
    if (cur.kind === "song") setTimeout(() => c.send({ t: "continue", stepId: cur.id }), 5);
  });
}

/** Stands in for the Gemini API: answers every request with a tiny WAV. */
let ttsCalls = 0;
const fakeGemini = (async () => {
  ttsCalls++;
  await Bun.sleep(2);
  return Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", data: Buffer.from(toWav(new Uint8Array(480))).toString("base64") }] }] });
}) as unknown as typeof fetch;

describe("server end to end", () => {
  const voice = new Voice({ engine: "gemini", macVoices: [], requestsPerMinute: 100000, apiKey: "test", dir: mkdtempSync(join(tmpdir(), "voices-")), fetch: fakeGemini, concurrency: 4 });
  const app = createApp({
    port: 0, narrator: "offline", scale: 0.002, bots: 2, seed: 42, saveStories: false, quiet: true, voice,
    config: { players: [{ name: "Oma" }, { name: "Opa" }], memories: ["Der Baum fiel 1998 um."], notes: "" },
  });
  const base = `http://localhost:${app.server.port}`;
  const wsUrl = `ws://localhost:${app.server.port}/ws`;
  afterAll(() => app.stop());

  test("pages are served and bundled", async () => {
    for (const path of ["/", "/tv"]) {
      const res = await fetch(base + path);
      expect(res.status).toBe(200);
      const html = await res.text();
      const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
      expect(script, path).toBeTruthy();
      const js = await fetch(new URL(script!, base));
      expect(js.status).toBe(200);
      expect((await js.text()).length).toBeGreaterThan(1000);
    }
    const voices = await (await fetch(`${base}/voices.json`)).json();
    expect(voices.enabled).toBe(true);
    expect(voices.samples.length).toBeGreaterThan(5);
    for (const x of voices.samples) expect(x.style).toContain("German");
    expect((await fetch(`${base}/voices`)).status).toBe(200);
    expect((await fetch(`${base}/story`)).status).toBe(404); // not written yet
    expect((await fetch(`${base}/photos/../package.json`)).status).toBe(404);
  });

  test("a whole evening over WebSockets", async () => {
    const tv = new Client(wsUrl, "tv", tvBrain);
    const oma = new Client(wsUrl, "phone", phoneBrain);
    const opa = new Client(wsUrl, "phone", phoneBrain);
    await Promise.all([tv.open(), oma.open(), opa.open()]);
    await until(() => !!tv.state);
    expect(tv.state!.familyNames).toEqual(["Oma", "Opa"]);
    expect(tv.state!.players.length).toBe(2); // the two bots

    oma.send({ t: "join", name: "Oma" });
    opa.send({ t: "join", name: "Opa" });
    await until(() => !!oma.you && !!opa.you);
    oma.send({ t: "role", roleId: "mary" });
    opa.send({ t: "role", roleId: "mary" }); // taken: must be refused
    await until(() => opa.errors.length > 0);
    expect(opa.errors[0]).toContain("vergeben");
    opa.send({ t: "role", roleId: "joseph" });
    await until(() => tv.state!.players.filter((p) => p.roleId).length === 2);
    expect(tv.state!.familyNames).toEqual([]);

    // Phones cannot start the game; the TV can. Bots take the remaining roles.
    oma.send({ t: "start" });
    await Bun.sleep(30);
    expect(tv.state!.phase).toBe("lobby");
    tv.send({ t: "start" });
    await until(() => tv.state!.phase === "story");
    expect(new Set(tv.state!.players.map((p) => p.roleId)).size).toBe(4);

    // Oma's phone drops out and comes back with its token.
    await until(() => (tv.state!.station?.index ?? 0) >= 1, 60000);
    const token = oma.token!;
    const omaId = oma.you!;
    oma.close();
    await until(() => tv.state!.players.find((p) => p.id === omaId)?.connected === false);
    const oma2 = new Client(wsUrl, "phone", phoneBrain);
    await oma2.open(token);
    await until(() => oma2.you === omaId);

    await until(() => tv.state!.phase === "end" && tv.state!.current.kind === "end", 60000);
    const g = app.game;
    expect(g.stats.errors).toEqual([]);
    for (const id of STATION_IDS) for (const p of g.players) expect(g.stats.actsByStation[id].has(p.id), `${p.name} in ${id}`).toBe(true);
    expect(tv.state!.keepsake?.title).toBeTruthy();

    const page = await fetch(`${base}/story`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Oma");
    expect(html).toContain(tv.state!.keepsake!.title.replace(/&/g, "&amp;"));

    // Voices: lines were rendered ahead during the game, and the TV gets audio for any line.
    await voice.idle();
    expect(voice.stats.ahead).toBeGreaterThan(30);
    expect(voice.stats.failed).toBe(0);
    const say = g.stats.spoken.find((x) => x.who === "Gabriel")!;
    const before = ttsCalls;
    // The welcome line, asked for exactly as the TV does (with its mood).
    const audio = await fetch(`${base}/speak?${new URLSearchParams({ kind: "gabriel", who: "Gabriel", text: say.text, mood: MOODS.welcome })}`);
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/wav");
    expect(ttsCalls).toBe(before); // was rendered ahead: straight from the cache
    expect((await fetch(`${base}/speak?kind=gabriel&text=`)).status).toBe(400);

    // A new game resets everything.
    tv.send({ t: "reset" });
    await until(() => tv.state!.phase === "lobby" && tv.state!.players.length === 2);
    for (const c of [tv, opa, oma2]) c.close();
  }, 90000);
});

describe("saved game", () => {
  test("a restarted server continues where it stopped (paused), and undo goes back", async () => {
    const stateDir = mkdtempSync(join(tmpdir(), "state-"));
    const opts = { port: 0, narrator: "offline" as const, scale: 0.002, bots: 3, fakeTv: true, seed: 5, saveStories: false, quiet: true, voice: new Voice({ engine: "off" }), stateDir, config: { players: [], memories: [], notes: "" } };
    const first = createApp(opts);
    const tv = new Client(`ws://localhost:${first.server.port}/ws`, "tv");
    await tv.open();
    await until(() => !!tv.state);
    tv.send({ t: "start" });
    await until(() => (tv.state?.station?.index ?? -1) >= 2, 60000);
    const names = tv.state!.players.map((p) => p.name);
    const steps = first.game.steps;
    tv.close();
    first.stop();

    // "Server restart": same state folder.
    const second = createApp(opts);
    const tv2 = new Client(`ws://localhost:${second.server.port}/ws`, "tv");
    await tv2.open();
    await until(() => tv2.state?.phase === "story");
    expect(tv2.state!.paused).toBe(true);
    expect(tv2.state!.players.map((p) => p.name)).toEqual(names);
    await Bun.sleep(30);
    expect(second.game.steps).toBeGreaterThanOrEqual(steps);
    expect(second.game.steps).toBeLessThanOrEqual(steps + 1);

    // Undo goes back to the last answered moment; then play on to the end.
    tv2.send({ t: "pause" });
    await until(() => second.game.steps > steps + 5, 60000);
    tv2.send({ t: "pause", on: true });
    await until(() => tv2.state?.paused === true);
    const before = second.game.steps;
    tv2.send({ t: "undo" });
    await until(() => second.game.steps < before);
    await Bun.sleep(50);
    expect(second.game.paused).toBe(true);
    tv2.send({ t: "pause", on: false });
    await until(() => tv2.state?.phase === "end" && tv2.state.current.kind === "end", 60000);
    expect(second.game.stats.errors).toEqual([]);
    tv2.close();
    second.stop();
  }, 90000);
});
