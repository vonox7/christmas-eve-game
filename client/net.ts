// Shared WebSocket client with automatic reconnect, plus small view helpers for TV and phones.
import type { ClientState, ClientPlayer } from "./types.ts";

export interface Connection {
  send(msg: Record<string, unknown>): void;
}

export function connect(o: {
  as: "tv" | "phone";
  onState?: (s: ClientState) => void;
  onYou?: (playerId: string | null) => void;
  onError?: (error: string) => void;
  onStatus?: (online: boolean) => void;
}): Connection {
  let ws: WebSocket;
  const queue: string[] = [];
  function open() {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.onopen = () => {
      o.onStatus?.(true);
      ws.send(JSON.stringify({ t: "hello", as: o.as, token: localStorage.getItem("bethlehem.token") || undefined }));
      while (queue.length) ws.send(queue.shift()!);
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.t === "state") o.onState?.(m as ClientState);
      else if (m.t === "you") {
        if (m.token) localStorage.setItem("bethlehem.token", m.token);
        if (m.playerId === null) localStorage.removeItem("bethlehem.token");
        o.onYou?.(m.playerId);
      } else if (m.t === "error") o.onError?.(m.error);
    };
    ws.onclose = () => {
      o.onStatus?.(false);
      // Quick retries: after a restart the server checks for a TV page within a second.
      setTimeout(open, 500);
    };
  }
  open();
  return {
    send(msg) {
      const s = JSON.stringify(msg);
      if (ws.readyState === WebSocket.OPEN) ws.send(s);
      else queue.push(s);
    },
  };
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"]/g, (c) => ENTITIES[c]);

/** Role colours, shared by TV and phones. */
export const ROLE_COLORS: Record<string, string> = {
  mary: "#4f7fd1", joseph: "#b8743a", shepherd: "#6f9e4f", magus: "#c9a227",
  shepherdess: "#4f9e86", wise_woman: "#b65a8c", shepherd_boy: "#8a7f4f",
};

export function initials(name: string): string {
  return String(name || "?").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

export function medallion(p: Pick<ClientPlayer, "id" | "name" | "roleId">, extra = ""): string {
  const color = ROLE_COLORS[p.roleId ?? ""] ?? "#8a8a8a";
  return `<div class="medal ${extra}" style="--role:${color}" data-id="${p.id}"><span>${esc(initials(p.name))}</span></div>`;
}

/** Which of the 3×3 spots carry a pip, per face. */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** A drawn die (styles in dice.css); its size is the font size around it. */
export function dieHtml(face: number, cls = "", style = ""): string {
  const on = PIPS[face] ?? [];
  return `<span class="d6 f${face} ${cls}"${style ? ` style="${style}"` : ""}>${Array.from({ length: 9 }, (_, i) => `<i${on.includes(i) ? ' class="on"' : ""}></i>`).join("")}</span>`;
}

/** Where each face sits on the cube (opposite faces add up to 7), and how to turn the cube to show it. */
const PLACE: Record<number, string> = {
  1: "translateZ(.5em)", 6: "rotateY(180deg) translateZ(.5em)",
  2: "rotateX(90deg) translateZ(.5em)", 5: "rotateX(-90deg) translateZ(.5em)",
  3: "rotateY(90deg) translateZ(.5em)", 4: "rotateY(-90deg) translateZ(.5em)",
};
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] };

/**
 * A 3D die (styles in dice.css). With a face it is thrown and rolls until that face points at
 * the viewer; without one it tumbles slowly, waiting to be rolled. A second die (spin 1) rolls in
 * from the other side and turns differently. Size = font size.
 */
export function cubeHtml(face: number | null, cls = "", delay = 0, spin = 0): string {
  const [x, y] = SHOW[face ?? 1];
  const faces = [1, 2, 3, 4, 5, 6].map((f) => dieHtml(f, "", `transform:${PLACE[f]}`)).join("");
  return `<span class="die3 ${face ? "throw" : "spin"} ${cls}" style="--x:${x}deg;--y:${y}deg;--d:${delay}s;--sx:${720 + spin * 180}deg;--sy:${540 - spin * 180}deg${spin % 2 ? ";--from:2.2em" : ""}">`
    + `<span class="shade"></span><span class="cube">${faces}</span></span>`;
}

