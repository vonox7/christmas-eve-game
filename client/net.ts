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
  let retry = 0;
  const queue: string[] = [];
  function open() {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.onopen = () => {
      retry = 0;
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
      setTimeout(open, Math.min(4000, 400 * 2 ** retry++));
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

export function medallion(p: Pick<ClientPlayer, "id" | "name" | "photo" | "roleId">, extra = ""): string {
  const color = ROLE_COLORS[p.roleId ?? ""] ?? "#8a8a8a";
  const face = p.photo ? `<img src="/photos/${encodeURIComponent(p.photo)}" alt="">` : `<span>${esc(initials(p.name))}</span>`;
  return `<div class="medal ${extra}" style="--role:${color}" data-id="${p.id}">${face}</div>`;
}
