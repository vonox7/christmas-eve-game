// End to end over the real server: HTTP pages, WebSocket protocol, a scripted TV (acks speech,
// finishes songs), two human phones (one of them "Mama"), two bots, and a phone that reconnects.
import { afterAll, describe, expect, test } from "bun:test";
import { createApp } from "../../server/app.ts";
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
  if (s.phase === "traits") {
    if (!me.trait) {
      const taken = new Set(s.players.map((p) => p.trait?.id));
      const free = me.hand.find((t) => t && !taken.has(t.id));
      if (free) c.once(`trait-${free.id}`, () => c.send({ t: "trait", traitId: free.id }));
    } else if (!me.packed.length) {
      const free = s.items.find((i) => !i.takenBy);
      if (free) c.once(`item-${free.id}`, () => c.send({ t: "item", itemId: free.id }));
    }
    return;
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
  if (cur.control === "route") {
    const entries = cur.entries ?? [];
    const turns = cur.turns ?? cur.assignees;
    if (turns[entries.length % turns.length] === me.id && cur.route && entries.length < cur.route.length) {
      c.once(`${cur.id}-${entries.length}`, () => c.send({ t: "answer", stepId: cur.id, value: cur.route![entries.length] }));
    }
    return;
  }
  if (cur.control === "herd") {
    // Watch the TV: a sheep runs to my side, send the dog.
    cur.herd!.sheep.forEach((x, i) => {
      if (x.state === "run" && cur.herd!.guard[me.id] === x.side) c.once(`${cur.id}-sheep-${i}`, () => c.send({ t: "answer", stepId: cur.id, value: 1 }));
    });
    return;
  }
  if (cur.done.includes(me.id)) return;
  if (cur.control === "beat") {
    c.once(cur.id, () => { for (let i = 0; i < (cur.taps ?? 8); i++) c.send({ t: "answer", stepId: cur.id, value: 1 }); });
    return;
  }
  const n = cur.control === "gift" ? cur.own?.[me.id]?.length ?? 1 : cur.options?.length ?? 1;
  const value = cur.control === "guess" ? cur.answer ?? 17 : cur.control === "secret" ? cur.answer ?? 0 : cur.control === "tap" || cur.control === "roll" || cur.control === "sync" ? 1 : n - 1;
  c.once(cur.id, () => c.send({ t: "answer", stepId: cur.id, value }));
}

/** What the TV page does: read aloud (instantly, as if the voice played), finish songs. */
const heard: { text: string; voice: string; who: string; mood?: string }[] = [];
function tvBrain(c: Client, s: ClientState) {
  const cur = s.current;
  if (!("id" in cur)) return;
  c.once(cur.id, () => {
    if (cur.kind === "say") heard.push({ text: cur.text, voice: cur.voice, who: cur.who, mood: cur.mood });
    if (cur.kind === "say" || cur.kind === "verse" || cur.kind === "blessing") setTimeout(() => c.send({ t: "spoken", stepId: cur.id }), 2);
    if (cur.kind === "song") setTimeout(() => c.send({ t: "song-end", stepId: cur.id }), 5);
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
    port: 0, scale: 0.002, bots: 2, seed: 42, saveStories: false, quiet: true, voice,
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
    expect((await fetch(`${base}/../package.json`)).status).toBe(404);
  });

  test("a whole evening over WebSockets", async () => {
    const tv = new Client(wsUrl, "tv", tvBrain);
    const oma = new Client(wsUrl, "phone", phoneBrain);
    const opa = new Client(wsUrl, "phone", phoneBrain);
    await Promise.all([tv.open(), oma.open(), opa.open()]);
    await until(() => !!tv.state);
    expect(tv.state!.players.length).toBe(2); // the two bots

    oma.send({ t: "join", name: "Oma" });
    opa.send({ t: "join", name: "Mama" });
    await until(() => !!oma.you && !!opa.you);
    oma.send({ t: "role", roleId: "mary" });
    opa.send({ t: "role", roleId: "mary" }); // taken: must be refused
    await until(() => opa.errors.length > 0);
    expect(opa.errors[0]).toContain("vergeben");
    opa.send({ t: "role", roleId: "joseph" });
    await until(() => tv.state!.players.filter((p) => p.roleId).length === 2);
    expect(tv.state!.players.find((p) => p.id === opa.you)!.simple).toBe(true);
    expect(tv.state!.players.find((p) => p.id === oma.you)!.simple).toBe(false);

    // Phones cannot start the game; the TV can. Bots take the remaining roles.
    oma.send({ t: "start" });
    await Bun.sleep(30);
    expect(tv.state!.phase).toBe("lobby");
    // The bots need a moment to take their roles; under load that can be slow.
    await until(() => !tv.state!.canStart);
    tv.send({ t: "start" });
    // Cards and packing (one thing each), then the story starts by itself. Packing one thing is so
    // quick that the TV may never see the packing screen, so wait for the lobby to be over.
    await until(() => tv.state!.phase !== "lobby");
    expect(new Set(tv.state!.players.map((p) => p.roleId)).size).toBe(4);
    await until(() => tv.state!.phase === "story");
    for (const p of tv.state!.players) expect(p.packed, p.name).toHaveLength(1);
    expect(new Set(tv.state!.players.flatMap((p) => p.packed)).size).toBe(4);

    // Mama's phone has no operator buttons: the server ignores them too.
    await until(() => tv.state!.current.kind === "say" || tv.state!.current.kind === "task");
    const stepsBefore = app.game.steps;
    opa.send({ t: "pause", on: true });
    opa.send({ t: "undo" });
    await Bun.sleep(30);
    expect(app.game.paused).toBe(false);
    expect(app.game.steps).toBeGreaterThanOrEqual(stepsBefore);

    // Oma's phone drops out and comes back with its token.
    await until(() => (tv.state!.chapter?.index ?? 0) >= 2, 60000);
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
    for (let ch = 1; ch <= 6; ch++) for (const p of g.players) expect(g.stats.actsByChapter[ch].has(p.id), `${p.name} in chapter ${ch}`).toBe(true);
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
    const say = heard.find((x) => x.voice === "gabriel")!;
    const before = ttsCalls;
    // Gabriel's first line, asked for exactly as the TV does (with its mood).
    const audio = await fetch(`${base}/speak?${new URLSearchParams({ kind: say.voice, who: say.who, text: say.text, mood: say.mood ?? "" })}`);
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/webm");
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
    const opts = { port: 0, scale: 0.002, bots: 3, fakeTv: true, seed: 5, saveStories: false, quiet: true, voice: new Voice({ engine: "off" }), stateDir };
    const first = createApp(opts);
    const tv = new Client(`ws://localhost:${first.server.port}/ws`, "tv");
    await tv.open();
    await until(() => !!tv.state);
    tv.send({ t: "start" });
    await until(() => (tv.state?.chapter?.index ?? -1) >= 2, 60000);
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
