// Schattenbox: layered paper-cut scenes as SVG shapes. The diorama (diorama.ts) paints each
// layer once into a picture and shows the pictures at different depths; sheepFlock() and
// herdField() are flat task overlays. Each station has its own palette.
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

/** The flock for the counting game (deterministic per count). While counting, the sheep stroll a little. */
/**
 * The counting field: far too many sheep to count, spread over a night meadow of their own. Where
 * each one stands is new for every task (seed); near ones are bigger, and they may overlap a little.
 */
export function sheepFlock(n: number, moving: boolean, seed: string): string {
  let h = 7;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = rng(h % 100000 + 1);
  const scale = (y: number) => 0.5 + (y - 420) / 600 * 0.55;
  const spots: [number, number][] = [];
  for (let tries = 0; spots.length < n && tries < 20000; tries++) {
    const x = 70 + r() * 1780, y = 420 + r() ** 0.8 * 610;
    // Keep a little room around each sheep (less when it gets crowded), so most stay in sight.
    const room = 78 * scale(y) * (tries > 8000 ? 0.6 : 1);
    if (spots.every(([a, b]) => Math.abs(a - x) > room * 1.25 || Math.abs(b - y) > room * 0.55)) spots.push([x, y]);
  }
  let out = "";
  spots.sort((a, b) => a[1] - b[1]).forEach(([x, y], i) => {
    const s = scale(y);
    const flip = r() > 0.5 ? 1 : -1;
    // Each sheep strolls a little in the direction it faces, then back, at its own pace.
    const walk = moving ? ` class="wander" style="--dx:${Math.round(flip * (20 + r() * 45))}px;--dy:${Math.round((r() - 0.5) * 14)}px;--dur:${(4 + r() * 6).toFixed(1)}s;--delay:${(r() * 2).toFixed(1)}s"` : "";
    out += `<g${walk}><g class="pop" style="animation-delay:${(i * 0.03).toFixed(2)}s"><g transform="translate(${Math.round(x)} ${Math.round(y)}) scale(${s.toFixed(2)})">${woolSheep(flip)}</g></g></g>`;
  });
  return `<svg class="overlay-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${FIELD_DEFS}${meadow(131, 400)}${out}</svg>`;
}

/** Night sky with stars, far hills and a meadow from `top` down (needs FIELD_DEFS). */
function meadow(seed: number, top: number): string {
  const r = rng(seed);
  let bg = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  for (let i = 0; i < 40; i++) bg += `<circle cx="${Math.round(r() * W)}" cy="${Math.round(r() * (top - 60))}" r="${(1 + r() * 2).toFixed(1)}" fill="#fff6d8" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`;
  bg += `<g fill="#152a20">${hills(top - 10, 45, 9, 6)}</g><rect y="${top}" width="${W}" height="${H - top}" fill="url(#meadow)"/>`;
  for (let i = 0; i < 70; i++) {
    const x = Math.round(r() * W), y = Math.round(top + 10 + r() * (H - top - 20)), k = 0.6 + (y - top) / (H - top);
    bg += `<path d="M${x - 9 * k} ${y} l${4 * k} ${-14 * k} M${x} ${y} l0 ${-18 * k} M${x + 9 * k} ${y} l${-4 * k} ${-14 * k}" stroke="#4d7d4a" stroke-width="${(2.5 * k).toFixed(1)}" stroke-linecap="round" opacity=".7"/>`;
  }
  return bg;
}

/** Shared gradients for the drawn sheep: each wool puff is lit from the upper left. */
export const WOOL_DEFS = `<defs><radialGradient id="wool" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fffdf6"/><stop offset=".6" stop-color="#f1e8d6"/><stop offset="1" stop-color="#d9ccb2"/></radialGradient></defs>`;

/**
 * A drawn sheep for the task overlays (needs WOOL_DEFS in the same SVG): a woolly body of puffs
 * with one outline around all of them, dark face and legs. Stands at the origin, faces right
 * (flip -1: left), about 115 wide and 90 tall. The two leg pairs (.la, .lb) swing when it runs.
 */
export function woolSheep(flip = 1): string {
  const puffs: [number, number, number][] = [[-32, -52, 17], [-16, -66, 19], [6, -70, 19], [26, -62, 17], [-22, -40, 19], [2, -42, 22], [24, -42, 18], [-47, -56, 8]];
  const circles = (extra: string) => puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"${extra}/>`).join("");
  const leg = (x: number, c: string) => `<rect x="${x - 4}" y="-34" width="8" height="34" rx="4" fill="${c}"/>`;
  // The face looks at the viewer: ears out to the sides, a tuft of wool on top, a light muzzle.
  const eyes = [-5, 5].map((x) => `<path class="eye-calm" d="M${x - 3} -2 Q${x} 1 ${x + 3} -2" fill="none" stroke="#f6efe2" stroke-width="1.7" stroke-linecap="round"/>`
    + `<g class="eye-open"><circle cx="${x}" cy="-2" r="2.9" fill="#f6efe2"/><circle cx="${x}" cy="-1.6" r="1.8" fill="#140f0c"/><circle cx="${x + .7}" cy="-2.4" r=".6" fill="#fff"/></g>`).join("");
  const head = `<g transform="translate(47 -60) rotate(6)">`
    + `<ellipse cx="-14" cy="-5" rx="9" ry="4" fill="#2b221d" stroke="#1c1512" stroke-width="2.5" transform="rotate(22 -14 -5)"/>`
    + `<ellipse cx="14" cy="-5" rx="9" ry="4" fill="#2b221d" stroke="#1c1512" stroke-width="2.5" transform="rotate(-22 14 -5)"/>`
    + `<path d="M0 -14 C9 -14 12 -7 11.5 1 C11 10 6 16 0 16 C-6 16 -11 10 -11.5 1 C-12 -7 -9 -14 0 -14Z" fill="#3a2f29" stroke="#1c1512" stroke-width="3"/>`
    + `<ellipse cx="0" cy="10" rx="6" ry="4" fill="#4d4038"/><circle cx="-2" cy="9.6" r=".9" fill="#1c1512"/><circle cx="2" cy="9.6" r=".9" fill="#1c1512"/>`
    + eyes
    + `<circle cx="-5" cy="-13" r="6" fill="url(#wool)"/><circle cx="3" cy="-15" r="6.5" fill="url(#wool)"/><circle cx="8.5" cy="-11" r="4.8" fill="url(#wool)"/></g>`;
  return `<g class="ws" transform="scale(${flip} 1)">`
    + `<g class="lb">${leg(-30, "#2b221d")}${leg(18, "#2b221d")}</g>`
    + `<g class="la">${leg(-20, "#3a2f29")}${leg(28, "#3a2f29")}</g>`
    + `<g stroke="#2e2620" stroke-width="7">${circles("")}</g><g fill="url(#wool)">${circles("")}</g>`
    + head + `</g>`;
}

/**
 * The herding field: a night meadow of its own with a fenced pen in the middle and sixteen sheep;
 * an arrow and the names of who guards it at each side. Each sheep is a group whose data-state
 * (wait, run, back, gone) the TV switches; the CSS moves it from the pen to its side and back
 * (tv.css, .hs).
 */
export function herdField(sheepSides: number[], guards: string[][], runRealMs: number, pace?: number[]): string {
  const ARROW = ["←", "→", "↑", "↓"];
  const label: [number, number, string][] = [[36, 560, "start"], [1884, 560, "end"], [960, 380, "middle"], [960, 1056, "middle"]];
  const bark: [number, number][] = [[330, 640], [1590, 640], [1220, 470], [1220, 930]];
  const r = rng(77);
  const cx = 960, cy = 690, rx = 390, ry = 140;
  // Sky, far hills and the meadow.
  let bg = meadow(77, 340);
  // The pen: trampled ground, then a wooden fence whose front half is drawn over the sheep.
  bg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#4b4a2c" opacity=".55"/>`;
  const fence = (front: boolean) => {
    const sweep = front ? 0 : 1; // left to right over the top (back) or the bottom (front)
    let g = "";
    for (const lift of [20, 40]) g += `<path d="M${cx - rx} ${cy - lift} A${rx} ${ry} 0 0 ${sweep} ${cx + rx} ${cy - lift}" fill="none" stroke="#7a5532" stroke-width="7" stroke-linecap="round"/>`;
    for (let a = 0; a < 360; a += 20) {
      const sin = Math.sin(a * Math.PI / 180);
      if ((sin > 0.01) !== front) continue;
      const x = cx + rx * Math.cos(a * Math.PI / 180), y = cy + ry * sin;
      g += `<rect x="${(x - 5).toFixed(1)}" y="${(y - 52).toFixed(1)}" width="10" height="54" rx="3" fill="#8a6238" stroke="#2c1c0e" stroke-width="2.5"/>`;
    }
    return `<g opacity="${front ? 0.92 : 1}">${g}</g>`;
  };
  let sheepOut = "";
  // How a sheep escapes: a startled moment, a trot to the fence and a jump over it, a bend, a short
  // look back, then on to its side of the field (tv.css, @keyframes flee).
  const edge = (x: number, y: number, side: number): number => side < 2
    ? cx + (side ? 1 : -1) * rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2))
    : cy + (side === 3 ? 1 : -1) * ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  sheepSides.forEach((side, i) => {
    // Three rows in the pen (5, 6, 5 sheep; more go on in rows of six).
    const row = i < 5 ? 0 : i < 11 ? 1 : i < 16 ? 2 : 3 + Math.floor((i - 16) / 6);
    const first = [0, 5, 11, 16][Math.min(row, 3)] + Math.max(0, row - 3) * 6, cnt = row === 1 ? 6 : 5;
    const px = cx - 28 + (i - first - (cnt - 1) / 2) * 110, py = 628 + row * 60;
    const [ex, ey, es, ox, oy] = side === 0 ? [190, py, 1, -220, py]
      : side === 1 ? [1730, py, 1, 2140, py]
      : side === 2 ? [480 + px * 0.5, 482, 0.6, 480 + px * 0.5, 390]
      : [px, 978, 1.15, px, 1220];
    const e = edge(px, py, side), dir = side === 0 || side === 2 ? -1 : 1;
    // a: just inside the fence, c: just outside after the jump, b: halfway on, off to one side.
    const [ax, ay, cX, cY] = side < 2 ? [e - dir * 34, py, e + dir * 46, py] : [px, e - dir * 14, px, e + dir * 34];
    const bend = (r() - 0.5) * 140;
    const [bx, by] = side < 2 ? [(cX + ex) / 2, (cY + ey) / 2 + bend * 0.6] : [(cX + ex) / 2 + bend, (cY + ey) / 2];
    const bs = (1 + es) / 2;
    const flip = side === 0 ? -1 : side === 1 ? 1 : i % 2 ? 1 : -1;
    const v = (k: string, n: number) => `--${k}:${Math.round(n)}px`;
    sheepOut += `<g class="hs" id="hs${i}" data-state="wait" style="${[v("px", px), v("py", py), v("ax", ax), v("ay", ay), v("jx", (ax + cX) / 2), v("jy", (ay + cY) / 2 - 46), v("cx", cX), v("cy", cY), v("bx", bx), v("by", by), v("ex", ex), v("ey", ey), v("ox", ox), v("oy", oy)].join(";")};--bs:${bs};--es:${es};--i:${i};--run:${Math.round(runRealMs * (pace?.[i] ?? 1))}ms">`
      + `<ellipse class="shadow" cx="0" cy="0" rx="48" ry="9" fill="#000" opacity=".3"/><g class="bob">${woolSheep(flip)}</g></g>`;
  });
  let labels = "";
  guards.forEach((names, i) => {
    const [x, y, anchor] = label[i];
    labels += `<text x="${x}" y="${y}" class="lbl side" id="side${i}" style="text-anchor:${anchor}"><tspan class="arrow">${ARROW[i]}</tspan> ${names.join(", ").replace(/[<&]/g, "")}</text>`;
    labels += `<text x="${bark[i][0]}" y="${bark[i][1]}" class="bark" id="bark${i}">Wuff!</text>`;
  });
  return `<svg class="overlay-svg herd" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="--run:${runRealMs}ms">${FIELD_DEFS}${bg}${fence(false)}${sheepOut}${fence(true)}${labels}</svg>`;
}

/** Wool, night sky and meadow gradients for the drawn fields. */
const FIELD_DEFS = WOOL_DEFS.replace("</defs>", `<linearGradient id="sky" gradientUnits="userSpaceOnUse" x2="0" y2="340"><stop offset="0" stop-color="#0a1330"/><stop offset="1" stop-color="#243a68"/></linearGradient>`
  + `<linearGradient id="meadow" x2="0" y2="1"><stop offset="0" stop-color="#1b3424"/><stop offset="1" stop-color="#2f5934"/></linearGradient></defs>`);

/** Small donkey silhouette for the TV's progress road. */
export function donkeyIcon() {
  return `<svg viewBox="-80 -200 200 205" xmlns="http://www.w3.org/2000/svg">${donkey(0, 0, 0.95, true)}</svg>`;
}
