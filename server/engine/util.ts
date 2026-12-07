// Small injectable helpers: seeded randomness and a scalable clock, so the engine runs
// in real time on Christmas Eve and in milliseconds in tests.

export type Rng = (() => number) & { state?: number };

/**
 * Park–Miller minimal standard generator. Same seed, same game. Its `state` can be read and set,
 * so a saved game replays with exactly the same random choices.
 */
export function seededRng(seed: number): Rng {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  const next = (() => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  }) as Rng;
  Object.defineProperty(next, "state", { get: () => s, set: (v: number) => { s = v; }, enumerable: true });
  return next;
}

export function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

export function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Clock {
  /** Waits `ms` of game time. */
  sleep(ms: number): Promise<void>;
  /** Scale factor: 1 in real games, tiny in tests. */
  readonly scale: number;
}

export function makeClock(scale = 1): Clock {
  return {
    scale,
    sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms * scale))),
  };
}

/** Rough reading time for German text read aloud by the TV voice (~13 characters per second). */
export function speechMs(text: string): number {
  return Math.round(1200 + (text.length / 13) * 1000);
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
