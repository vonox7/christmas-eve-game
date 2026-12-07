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
  port: 0, narrator: "offline", scale: 0.03, bots: 4, fakeTv: true, seed: 7, saveStories: false, quiet: true, voice: new Voice({ engine: "off" }),
  config: { players: [{ name: "Oma" }, { name: "Opa" }, { name: "Mama" }], memories: [], notes: "" },
});
const entries: DemoEntry[] = [];
const seen = new Set<string>();
const clone = (s: ClientState): ClientState => structuredClone(s);

function keyOf(s: ClientState): string {
  const c = s.current;
  switch (c.kind) {
    case "task": return `task-${c.control}${c.attempt && c.attempt > 1 ? "-retry" : ""}${c.result ? "-result" : c.done.length || Object.keys(c.progress).length || (c.chain?.length ?? 0) > 1 ? "-running" : ""}`;
    case "say": return `say-${c.voice}${s.lastTask ? "-after-task" : ""}${c.quote ? "-quote" : ""}`;
    case "listen": return `listen${c.mic ? "-mic" : ""}${c.partial ? "-partial" : ""}`;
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
  if (c.kind === "listen") return c.speaker;
  if (c.kind === "blessing") return c.playerId;
  if (s.phase === "traits") return s.players.find((p) => !p.trait)?.id ?? s.players[0].id;
  return s.players[0]?.id ?? null;
}

function keep(key: string, s: ClientState, you = youFor(s)) {
  if (seen.has(key)) return;
  seen.add(key);
  entries.push({ key, state: clone(s), you });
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
    const chosen = s.players.find((p) => p.trait);
    if (chosen) keep("trait-chosen", s, chosen.id);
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
const say = entries.find((e) => e.key === "say-gabriel-after-task");
if (say) entries.push({ key: "thinking", state: { ...clone(say.state), current: { kind: "thinking", id: "demo-thinking", text: "Gabriel blättert in seinen Notizen …" } }, you: say.you });
// The speaker pressed "Jetzt sprechen" (bots never do), the password holder's phone, the menu.
const listen = entries.find((e) => e.key === "listen");
if (listen && listen.state.current.kind === "listen") {
  entries.push({ key: "listen-mic", state: { ...clone(listen.state), current: { ...listen.state.current, mic: true, partial: "Wir suchen ein Zimmer für" } }, you: listen.you });
}
const secret = entries.find((e) => e.key === "task-secret");
if (secret && secret.state.current.kind === "task") entries.push({ key: "task-secret-holder", state: clone(secret.state), you: secret.state.current.secret?.holder ?? null });
ws.close();
app.stop();

const dir = join(import.meta.dir, "..", "public");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "demo.json"), JSON.stringify(entries));
console.log(`${entries.length} screens recorded:\n  ${entries.map((e) => e.key).join("\n  ")}`);
process.exit(0);
