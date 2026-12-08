// Records one quick bot game and keeps one state per screen type in public/demo.json.
// The pages replay them with /tv?demo and /?demo, so every layout can be checked without playing.
//   bun run scripts/record-demo.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../server/app.ts";
import { Voice } from "../server/voice.ts";
import type { ClientState } from "../client/types.ts";

export interface DemoEntry { key: string; state: ClientState; you: string | null }

const app = createApp({
  port: 0, scale: 0.03, bots: 4, fakeTv: true, seed: 7, saveStories: false, quiet: true, voice: new Voice({ engine: "off" }),
});
const entries: DemoEntry[] = [];
const seen = new Set<string>();
const clone = (s: ClientState): ClientState => structuredClone(s);

function keyOf(s: ClientState): string {
  const c = s.current;
  switch (c.kind) {
    case "task":
      // Herding: sheep running, then some fetched back.
      if (c.control === "herd" && !c.result) return `task-herd${c.herd!.sheep.some((x) => x.state === "back") ? "-fetched" : c.herd!.sheep.some((x) => x.state === "run") ? "-running" : ""}`;
      return `task-${c.control}${c.attempt && c.attempt > 1 ? "-retry" : ""}${c.result ? "-result" : c.done.length || Object.keys(c.progress).length || (c.chain?.length ?? 0) > 1 ? "-running" : ""}`;
    case "say": return `say-${c.voice}${s.lastTask ? "-after-task" : ""}`;
    case "turn": return c.item ? "turn-item" : "turn";
    case "dice": return `dice${c.item ? "-item" : c.dice.length > 1 ? "-two" : ""}-${c.success ? "success" : "fail"}`;
    default: return s.phase === "end" ? `end-${c.kind}` : c.kind;
  }
}

/** Whose phone the demo shows: someone the step is waiting for. */
function youFor(s: ClientState): string | null {
  const c = s.current;
  if (c.kind === "task") {
    if (c.control === "pass") return c.chain?.at(-1) ?? c.holder ?? c.assignees[0];
    if (c.control === "route") { const turns = c.turns ?? c.assignees; return turns[(c.entries?.length ?? 0) % turns.length]; }
    return c.assignees.find((id) => !c.done.includes(id)) ?? c.assignees[0];
  }
  if (c.kind === "turn" || c.kind === "dice") return c.actor;
  if (c.kind === "say" && c.speakerId) return c.speakerId;
  if (c.kind === "blessing") return c.playerId;
  if (s.phase === "traits") return s.players.find((p) => !p.trait || !p.packed.length)?.id ?? s.players[0].id;
  return s.players[0]?.id ?? null;
}

function keep(key: string, s: ClientState, you = youFor(s)) {
  if (seen.has(key)) return;
  seen.add(key);
  const state = clone(s);
  // The recording runs fast; the herding field in the demo moves at the real game's speed.
  const h = state.current.kind === "task" ? state.current.herd : undefined;
  if (h) Object.assign(h, { runRealMs: h.runMs, restRealMs: h.restMs });
  entries.push({ key, state, you });
}

let started = false;
let finished!: () => void;
const done = new Promise<void>((r) => (finished = r));
const ws = new WebSocket(`ws://localhost:${app.server.port}/ws`);
ws.onopen = () => ws.send(JSON.stringify({ t: "hello", as: "tv" }));
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data));
  if (m.t !== "state") return;
  const s = m as ClientState;
  if (s.phase === "lobby") {
    keep("lobby-join", s, null);
    // A phone that joined and is choosing a role, and one waiting with a role.
    keep("lobby-choose-role", s);
    const w = clone(s);
    w.players[0].roleId = "mary"; w.players[0].roleName = "Maria";
    const r = w.roles.find((x) => x.id === "mary"); if (r) r.takenBy = w.players[0].id;
    keep("lobby-waiting", w);
    if (!started) { started = true; ws.send(JSON.stringify({ t: "start" })); }
    return;
  }
  if (s.phase === "traits") {
    keep("traits-choose", s);
    const packing = s.players.find((p) => p.trait && !p.packed.length);
    if (packing) keep("items-choose", s, packing.id);
    const packed = s.players.find((p) => p.packed.length);
    if (packed) keep("items-packed", s, packed.id);
    return;
  }
  keep(keyOf(s), s);
  if (s.paused) keep("pause", s);
  if (s.phase === "end" && s.keepsake) { keep("end-story", s); finished(); }
};

await Promise.race([done, Bun.sleep(120_000)]);
// A paused screen, made from the first story state.
const story = entries.find((e) => e.key === "say-narrator");
if (story) entries.push({ key: "pause", state: { ...clone(story.state), paused: true }, you: story.you });
// No voice for a line: the TV asks to read it aloud, helper phones show Weiter.
const gabriel = entries.find((e) => e.key === "say-gabriel");
if (gabriel && gabriel.state.current.kind === "say") {
  entries.push({ key: "say-read-aloud", state: { ...clone(gabriel.state), current: { ...gabriel.state.current, readAloud: true } }, you: gabriel.you });
}
// The password holder's phone.
const secret = entries.find((e) => e.key === "task-secret");
if (secret && secret.state.current.kind === "task") entries.push({ key: "task-secret-holder", state: clone(secret.state), you: secret.state.current.secret?.holder ?? null });
// The same screens on Mama's phone: no menu, no Weiter, no song buttons.
for (const key of ["say-read-aloud", "song", "task-vote", "task-spotlight", "task-roll"]) {
  const e = entries.find((x) => x.key === key);
  if (!e) continue;
  const state = clone(e.state);
  const me = state.players.find((p) => p.id === e.you) ?? state.players[0];
  me.name = "Mama";
  me.simple = true;
  entries.push({ key: `mama-${key}`, state, you: me.id });
}
ws.close();
app.stop();

const dir = join(import.meta.dir, "..", "public");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "demo.json"), JSON.stringify(entries));
console.log(`${entries.length} screens recorded:\n  ${entries.map((e) => e.key).join("\n  ")}`);
process.exit(0);
