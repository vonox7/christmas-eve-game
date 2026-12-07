// State the server sends to TV and phones (see server/app.ts view()).
import type { Current, TaskView } from "../server/engine/types.ts";
export type { Current, TaskView };

export interface ClientTrait { id: string; name: string; sub: string; good: string; bad: string }

export interface ClientPlayer {
  id: string;
  name: string;
  photo?: string;
  bot: boolean;
  connected: boolean;
  item?: string;
  roleId?: string;
  roleName?: string;
  trait: ClientTrait | null;
  hand: (ClientTrait | undefined)[];
}

export interface ClientRole { id: string; name: string; info: string; group: string; takenBy: string | null }

export interface ClientState {
  t: "state";
  phase: "lobby" | "traits" | "story" | "end";
  paused: boolean;
  current: Current;
  lastTask: TaskView | null;
  station: { id: string; index: number; title: string; subtitle: string; scene: string } | null;
  players: ClientPlayer[];
  roles: ClientRole[];
  familyNames: string[];
  canStart: string | null;
  bibleLeft: number;
  keepsake: { title: string; story: string } | null;
  narrator: string;
  /** Natural voices available on the server. */
  voice: boolean;
  address: string;
  error: string;
  /** Whether undo has a step to go back to. */
  canUndo: boolean;
  /** Tiny line for whoever runs the laptop. */
  status: {
    step: number; phase: string; current: string; saved: string; narrator: string;
    voice: { engine: string; queued: number; warming: number; running: number; rendered: number; hits: number; missing: number; failed: number; waitingForLimit: number; today: number; perDay: number; dayLimitUntil: string };
  };
}
