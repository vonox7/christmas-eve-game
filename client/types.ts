// State the server sends to TV and phones (see server/app.ts view()).
import type { Current, Herd, RollInfo, TaskView } from "../server/engine/types.ts";
export type { Current, Herd, RollInfo, TaskView };

export interface ClientTrait { id: string; name: string; sub: string; good: string; bad: string }

export interface ClientItem { id: string; name: string; icon: string }

export interface ClientPlayer {
  id: string;
  name: string;
  bot: boolean;
  connected: boolean;
  /** Mama and Papa: only their own decisions, no menu, no Weiter. */
  simple: boolean;
  roleId?: string;
  roleName?: string;
  trait: ClientTrait | null;
  hand: (ClientTrait | undefined)[];
  /** Item ids packed before the story. */
  packed: string[];
  /** What this player carries right now. */
  items: ClientItem[];
}

export interface ClientRole { id: string; name: string; info: string; group: string; takenBy: string | null }

export interface ClientState {
  t: "state";
  phase: "lobby" | "traits" | "story" | "end";
  paused: boolean;
  current: Current;
  lastTask: TaskView | null;
  chapter: { index: number; title: string; subtitle: string; scene: string } | null;
  /** Who is acting in the story right now. */
  actor: string | null;
  /** The big decisions so far ("Der Weg: Über den Pass"). */
  marks: string[];
  players: ClientPlayer[];
  roles: ClientRole[];
  /** While packing: every item and who took it. */
  items: (ClientItem & { info: string; takenBy: string | null })[];
  canStart: string | null;
  keepsake: { title: string; story: string } | null;
  /** Natural voices available on the server. */
  voice: boolean;
  address: string;
  error: string;
  /** Whether undo has a step to go back to. */
  canUndo: boolean;
  /** Tiny line for whoever runs the laptop. */
  status: {
    step: number; phase: string; current: string; saved: string; node: string;
    voice: { engine: string; queued: number; warming: number; running: number; rendered: number; hits: number; missing: number; failed: number; waitingForLimit: number; today: number; perDay: number; dayLimitUntil: string };
  };
}
