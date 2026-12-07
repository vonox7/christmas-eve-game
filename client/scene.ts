// Schattenbox: layered paper-cut scenes as SVG shapes. The diorama (diorama.ts) paints each
// layer once into a picture and shows the pictures at different depths; sheepFlock() and
// hideouts() are flat task overlays. Each station has its own palette.
export const W = 1920, H = 1080;

export interface Palette { sky: [string, string]; far: string; mid: string; near: string; glow: string; stars: boolean }

export const PALETTES: Record<string, Palette> = {
  lobby:    { sky: ["#0d1b3d", "#2a3f74"], far: "#22335f", mid: "#17254a", near: "#0d1630", glow: "#ffd98a", stars: true },
  nazareth: { sky: ["#1d2152", "#6a4f8f"], far: "#4a3f78", mid: "#2f2859", near: "#1b1838", glow: "#ffe2a0", stars: true },
  road:      { sky: ["#f2a65a", "#f6d59a"], far: "#d98a5b", mid: "#a65a44", near: "#5d3026", glow: "#fff1c2", stars: false },
  town:    { sky: ["#0f1d40", "#3b4f86"], far: "#2b3b6b", mid: "#1c2850", near: "#101834", glow: "#ffcf73", stars: true },
  field:     { sky: ["#0b1a2e", "#25476a"], far: "#1f3c4f", mid: "#173041", near: "#0c1d28", glow: "#fff4c9", stars: true },
  desert:   { sky: ["#2a1745", "#c06c5a"], far: "#8d4f5c", mid: "#5e2f4c", near: "#33182f", glow: "#ffe6a8", stars: true },
  stable:    { sky: ["#141032", "#3d2a5c"], far: "#3a2b55", mid: "#2a1d3d", near: "#170f24", glow: "#ffd27a", stars: true },
};

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Smooth hills across the width. */
function hills(y: number, amp: number, seed: number, bumps = 5): string {
  const r = rng(seed);
  const pts: [number, number][] = [];
  for (let i = 0; i <= bumps; i++) pts.push([(W / bumps) * i, y - r() * amp]);
  let d = `M0 ${H} L0 ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx} ${y0} ${mx} ${y1} ${x1} ${y1}`;
  }
  return `<path d="${d} L${W} ${H} Z"/>`;
}

function dunes(y: number, amp: number, seed: number): string {
  const r = rng(seed);
  let d = `M0 ${H} L0 ${y}`;
  let x = 0;
  while (x < W) {
    const w = 260 + r() * 260, h = amp * (0.5 + r());
    d += ` Q${x + w * 0.35} ${y - h} ${x + w} ${y - r() * amp * 0.3}`;
    x += w;
  }
  return `<path d="${d} L${W} ${H} Z"/>`;
}

const house = (x: number, y: number, w: number, h: number, win = true): string =>
  `<rect x="${x}" y="${y - h}" width="${w}" height="${h}"/>` +
  `<rect x="${x - 6}" y="${y - h - 10}" width="${w + 12}" height="12"/>` +
  (win ? `<rect class="win" x="${x + w * 0.28}" y="${y - h * 0.68}" width="${w * 0.18}" height="${h * 0.22}" rx="3"/>` : "") +
  `<path class="cut" d="M${x + w * 0.6} ${y} v${-h * 0.42} a${w * 0.12} ${w * 0.12} 0 0 1 ${w * 0.24} 0 v${h * 0.42}z"/>`;

const palm = (x: number, y: number, s: number): string => {
  let d = `<path d="M${x} ${y} q${10 * s} ${-90 * s} ${-6 * s} ${-180 * s} l${10 * s} 0 q${22 * s} ${90 * s} ${8 * s} ${180 * s}z"/>`;
  const tx = x, ty = y - 180 * s;
  for (const [dx, dy] of [[-90, 10], [-70, -40], [0, -60], [70, -40], [95, 15], [40, 30], [-40, 30]]) {
    d += `<path d="M${tx} ${ty} q${dx * 0.5 * s} ${(dy - 40) * s} ${dx * s} ${dy * s} q${-dx * 0.4 * s} ${-20 * s} ${-dx * s} ${-dy * s}z"/>`;
  }
  return d;
};

const sheep = (x: number, y: number, s: number, flip = 1): string => {
  const c = (cx: number, cy: number, r: number) => `<circle cx="${x + cx * s * flip}" cy="${y + cy * s}" r="${r * s}"/>`;
  return `<g class="sheep">${c(0, 0, 22)}${c(-20, 4, 18)}${c(20, 4, 18)}${c(-8, -14, 17)}${c(12, -12, 17)}` +
    `<ellipse cx="${x + 38 * s * flip}" cy="${y - 4 * s}" rx="${13 * s}" ry="${10 * s}"/>` +
    `<rect x="${x - 18 * s}" y="${y + 14 * s}" width="${5 * s}" height="${20 * s}"/><rect x="${x + 12 * s}" y="${y + 14 * s}" width="${5 * s}" height="${20 * s}"/></g>`;
};

const donkey = (x: number, y: number, s: number, rider = true): string => {
  const p = (d: string) => `<path d="${d}"/>`;
  let g = `<ellipse cx="${x}" cy="${y - 70 * s}" rx="${62 * s}" ry="${30 * s}"/>`;
  for (const lx of [-44, -28, 26, 42]) g += `<rect x="${x + lx * s}" y="${y - 50 * s}" width="${8 * s}" height="${50 * s}"/>`;
  g += p(`M${x + 50 * s} ${y - 84 * s} l${30 * s} ${-44 * s} l${22 * s} ${10 * s} l${-24 * s} ${44 * s}z`);
  g += `<ellipse cx="${x + 92 * s}" cy="${y - 118 * s}" rx="${22 * s}" ry="${12 * s}" transform="rotate(25 ${x + 92 * s} ${y - 118 * s})"/>`;
  g += p(`M${x + 78 * s} ${y - 132 * s} l${-4 * s} ${-34 * s} l${10 * s} ${30 * s}z M${x + 88 * s} ${y - 132 * s} l${6 * s} ${-32 * s} l${4 * s} ${34 * s}z`);
  g += p(`M${x - 60 * s} ${y - 78 * s} q${-22 * s} ${10 * s} ${-18 * s} ${40 * s}`).replace("/>", ` fill="none" stroke-width="${5 * s}" class="tail"/>`);
  if (rider) g += p(`M${x - 22 * s} ${y - 96 * s} q${10 * s} ${-70 * s} ${26 * s} ${-74 * s} q${18 * s} ${10 * s} ${20 * s} ${74 * s}z`) + `<circle cx="${x + 6 * s}" cy="${y - 182 * s}" r="${16 * s}"/>` + p(`M${x - 12 * s} ${y - 188 * s} q${18 * s} ${-26 * s} ${36 * s} ${0} l${4 * s} ${50 * s} l${-40 * s} 0z`);
  return `<g>${g}</g>`;
};

const walker = (x: number, y: number, s: number): string =>
  `<path d="M${x - 22 * s} ${y} l${10 * s} ${-110 * s} q${12 * s} ${-14 * s} ${24 * s} 0 l${10 * s} ${110 * s}z"/>` +
  `<circle cx="${x}" cy="${y - 128 * s}" r="${15 * s}"/>` +
  `<rect x="${x + 26 * s}" y="${y - 150 * s}" width="${5 * s}" height="${150 * s}" transform="rotate(6 ${x} ${y})"/>`;

const camel = (x: number, y: number, s: number): string => {
  let g = `<ellipse cx="${x}" cy="${y - 110 * s}" rx="${70 * s}" ry="${32 * s}"/>`;
  g += `<ellipse cx="${x - 24 * s}" cy="${y - 138 * s}" rx="${24 * s}" ry="${26 * s}"/><ellipse cx="${x + 20 * s}" cy="${y - 136 * s}" rx="${22 * s}" ry="${24 * s}"/>`;
  for (const lx of [-50, -34, 30, 46]) g += `<rect x="${x + lx * s}" y="${y - 90 * s}" width="${8 * s}" height="${90 * s}"/>`;
  g += `<path d="M${x + 58 * s} ${y - 118 * s} q${40 * s} ${-10 * s} ${44 * s} ${-70 * s} l${16 * s} 0 q${4 * s} ${70 * s} ${-50 * s} ${92 * s}z"/>`;
  g += `<ellipse cx="${x + 116 * s}" cy="${y - 190 * s}" rx="${22 * s}" ry="${11 * s}"/>`;
  g += `<path d="M${x - 30 * s} ${y - 160 * s} l${14 * s} ${-50 * s} l${14 * s} ${50 * s}z"/><circle cx="${x - 16 * s}" cy="${y - 216 * s}" r="${11 * s}"/>`;
  return `<g>${g}</g>`;
};

const stable = (x: number, y: number, s: number): string =>
  `<path d="M${x - 260 * s} ${y - 300 * s} L${x} ${y - 430 * s} L${x + 260 * s} ${y - 300 * s} L${x + 240 * s} ${y - 284 * s} L${x} ${y - 400 * s} L${x - 240 * s} ${y - 284 * s}z"/>` +
  `<rect x="${x - 230 * s}" y="${y - 300 * s}" width="${22 * s}" height="${300 * s}"/><rect x="${x + 208 * s}" y="${y - 300 * s}" width="${22 * s}" height="${300 * s}"/>` +
  `<rect x="${x - 240 * s}" y="${y - 120 * s}" width="${480 * s}" height="${14 * s}"/>` +
  `<path d="M${x - 70 * s} ${y - 40 * s} l${140 * s} 0 l${-20 * s} ${-50 * s} l${-100 * s} 0z"/>` +
  `<rect x="${x - 60 * s}" y="${y - 40 * s}" width="${10 * s}" height="${40 * s}"/><rect x="${x + 50 * s}" y="${y - 40 * s}" width="${10 * s}" height="${40 * s}"/>`;

const fire = (x: number, y: number): string =>
  `<g class="fire"><path d="M${x - 30} ${y} q-6 -40 14 -70 q2 30 16 36 q6 -30 -4 -58 q36 30 30 92z"/></g>`;

const bigStar = (x: number, y: number, s: number): string =>
  `<g class="bigstar"><circle cx="${x}" cy="${y}" r="${80 * s}" class="halo"/>` +
  `<path d="M${x} ${y - 50 * s} L${x + 10 * s} ${y - 10 * s} L${x + 50 * s} ${y} L${x + 10 * s} ${y + 10 * s} L${x} ${y + 70 * s} L${x - 10 * s} ${y + 10 * s} L${x - 50 * s} ${y} L${x - 10 * s} ${y - 10 * s}z"/></g>`;

export interface Layers { far: string; mid: string; near: string; extra: string }

export function sceneLayers(id: string): Layers {
  switch (id) {
    case "nazareth":
      return {
        far: hills(760, 120, 3, 4),
        mid: hills(880, 60, 8, 6) + house(380, 870, 160, 150) + house(560, 880, 120, 110) + house(1240, 870, 200, 170) + house(1460, 880, 130, 120) + palm(1700, 900, 1.2),
        near: hills(1000, 40, 12, 7) + palm(180, 1040, 1.6),
        extra: `<circle class="glowdot" cx="1340" cy="760" r="90"/>`,
      };
    case "road":
      return {
        far: hills(700, 180, 21, 3),
        mid: hills(860, 80, 22, 5) + palm(300, 860, 1) + palm(1600, 850, 0.9),
        near: `<path d="M0 1080 L0 990 Q600 930 960 960 T1920 940 L1920 1080z"/>` + donkey(820, 980, 1.4) + walker(1080, 980, 1.3),
        extra: `<circle class="sun" cx="1500" cy="420" r="110"/>`,
      };
    case "town":
      return {
        far: hills(720, 90, 31, 4) + house(520, 700, 90, 80, false) + house(640, 690, 110, 100, false) + house(1260, 700, 100, 90, false),
        mid: hills(880, 50, 33, 6) + house(240, 880, 180, 200) + house(460, 880, 140, 150) + house(640, 880, 200, 230) + house(1100, 880, 170, 180) + house(1310, 880, 220, 240) + house(1580, 880, 150, 160),
        near: `<path d="M0 1080 L0 1000 L1920 1010 L1920 1080z"/>` + walker(860, 1010, 1.1) + donkey(1000, 1010, 1, true),
        extra: "",
      };
    case "field": {
      let flock = "";
      const r = rng(44);
      for (let i = 0; i < 7; i++) flock += sheep(160 + i * 230 + r() * 60, 940 + r() * 40, 1.2, r() > 0.5 ? 1 : -1);
      return {
        far: hills(760, 130, 41, 4),
        mid: hills(890, 60, 42, 6),
        near: hills(1000, 30, 43, 8) + flock + fire(1700, 1000),
        extra: "",
      };
    }
    case "desert":
      return {
        far: dunes(780, 120, 51),
        mid: dunes(880, 70, 52) + camel(700, 900, 1.2) + camel(980, 905, 1.1) + camel(1240, 910, 1.0),
        near: dunes(1010, 40, 53) + palm(1700, 1040, 1.3),
        extra: bigStar(1500, 220, 1.2),
      };
    case "stable":
      return {
        far: hills(760, 100, 61, 4) + house(240, 760, 90, 70, false) + house(360, 760, 110, 90, false),
        mid: hills(900, 40, 62, 5) + stable(960, 960, 1.2),
        near: `<path d="M0 1080 L0 1010 Q960 980 1920 1010 L1920 1080z"/>` + sheep(560, 1000, 1.1, 1) + donkey(1400, 1040, 1, false),
        extra: bigStar(960, 200, 1.4) + `<circle class="glowdot" cx="960" cy="905" r="140"/>`,
      };
    default:
      return {
        far: hills(780, 140, 71, 4),
        mid: hills(900, 70, 72, 6) + house(1400, 900, 140, 120) + palm(1640, 910, 1),
        near: hills(1010, 30, 73, 8),
        extra: bigStar(1460, 230, 1),
      };
  }
}

/** Sheep to count, scattered over the field (deterministic per count). */
/** The flock for the counting game. While counting, the sheep wander about (harder to count). */
export function sheepFlock(n: number, moving = false): string {
  const r = rng(n * 131 + 7);
  const placed: [number, number][] = [];
  let out = "";
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, tries = 0;
    do {
      x = 140 + r() * (W - 280);
      y = 560 + r() * 420;
      tries++;
    } while (tries < 60 && placed.some(([a, b]) => Math.abs(a - x) < 110 && Math.abs(b - y) < 70));
    placed.push([x, y]);
    const s = 0.75 + (y - 560) / 420 * 0.6;
    const flip = r() > 0.5 ? 1 : -1;
    // Each sheep strolls a bit in the direction it faces, then back, at its own pace.
    const walk = moving ? ` class="wander" style="--dx:${Math.round(flip * (90 + r() * 240))}px;--dy:${Math.round((r() - 0.5) * 60)}px;--dur:${(4 + r() * 6).toFixed(1)}s;--delay:${(r() * 2).toFixed(1)}s"` : "";
    out += `<g${walk}><g class="pop" style="animation-delay:${(i * 0.06).toFixed(2)}s">${sheep(x, y, s, flip)}</g></g>`;
  }
  return `<svg class="overlay-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><g fill="#f4efe2" stroke="#2a2a2a" stroke-width="2.5">${out}</g></svg>`;
}

/** Six numbered hiding places across the field; reveal shows the sheep. */
export function hideouts(options: string[], reveal?: number): string {
  const spots: [number, number][] = [[300, 560], [760, 520], [1180, 560], [1620, 540], [520, 860], [1400, 860]];
  const shapes: ((x: number, y: number) => string)[] = [
    (x, y) => `<path d="M${x - 110} ${y + 40} q20 -110 110 -120 q90 10 110 120z"/>`,
    (x, y) => `<rect x="${x - 30}" y="${y - 120}" width="60" height="160" rx="8"/><circle cx="${x}" cy="${y - 150}" r="90"/>`,
    (x, y) => `<path d="M${x - 130} ${y + 40} l40 -100 l60 30 l50 -70 l60 140z"/>`,
    (x, y) => `<ellipse cx="${x}" cy="${y}" rx="130" ry="70"/>`,
    (x, y) => `<path d="M${x - 120} ${y + 40} q0 -80 60 -80 q20 -50 70 -20 q60 -10 70 50 q40 20 40 50z"/>`,
    (x, y) => `<rect x="${x - 110}" y="${y - 70}" width="220" height="110" rx="14"/>`,
  ];
  let out = "";
  options.slice(0, 6).forEach((label, i) => {
    const [x, y] = spots[i];
    const found = reveal === i;
    out += `<g class="spot ${found ? "found" : reveal !== undefined ? "miss" : ""}">
      ${found ? `<g fill="#f4efe2" stroke="#2a2a2a" stroke-width="3" class="pop">${sheep(x + 60, y - 30, 1.3)}</g>` : ""}
      <g class="hide" fill="#1c2f2a">${shapes[i](x, y)}</g>
      <circle cx="${x}" cy="${y - 10}" r="46" class="num-bg"/><text x="${x}" y="${y + 8}" class="num">${i + 1}</text>
      <text x="${x}" y="${y + 92}" class="lbl">${String(label).replace(/[<&]/g, "")}</text></g>`;
  });
  return `<svg class="overlay-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${out}</svg>`;
}

/** Small donkey silhouette for the TV's progress road. */
export function donkeyIcon() {
  return `<svg viewBox="-80 -200 200 205" xmlns="http://www.w3.org/2000/svg">${donkey(0, 0, 0.95, true)}</svg>`;
}
