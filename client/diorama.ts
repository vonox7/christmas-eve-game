// The Schattenbox: each paper layer of a scene is painted once into a canvas (paper colour,
// grain, light from above, a soft drop shadow, glowing windows and fire) and shown as a flat
// plane at its own depth inside a dark box frame. The camera drifts slowly, so the layers move
// against each other (parallax).
//
// Everything that looks like light is baked into the pictures. There are no real-time lights,
// shadow maps, bloom or particles: those flickered on the laptop's GPU. Per frame the GPU only
// draws a handful of textured rectangles.
import * as THREE from "three";
import { H, PALETTES, sceneLayers, W, type Palette } from "./scene.ts";

const UNIT = 1 / 100; // SVG pixels → world units
const FOV = 35;
const CAM_Z = (H * UNIT) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)); // near layer fills the frame
const DEPTH = { sky: -4.2, extra: -3.4, far: -2.4, mid: -1.2, near: 0 } as const;
/** Canvas pixels per SVG pixel: sharp on a 1080p TV, without huge textures on Retina screens. */
const RES = Math.min(1.5, Math.max(1, (window.screen.width * window.devicePixelRatio) / W));

/** Scale that makes a layer at depth z fill the frame (plus room for the camera drift). */
const fill = (z: number) => ((CAM_Z - z) / CAM_Z) * 1.06;

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return `#${c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + amount, 0, 1)).getHexString()}`;
}

function canvas(w = W * RES, h = H * RES): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return [c, c.getContext("2d")!];
}

/** Rasterises scene SVG (in 1920×1080 coordinates) with the given CSS. */
async function svgImage(inner: string, css: string): Promise<HTMLImageElement> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * RES}" height="${H * RES}"><style>${css}</style>${inner}</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const img = new Image();
  img.src = url;
  await img.decode();
  URL.revokeObjectURL(url);
  return img;
}

let grainPattern: CanvasPattern | undefined;
function grain(g: CanvasRenderingContext2D): CanvasPattern {
  if (grainPattern) return grainPattern;
  const [c, n] = canvas(256, 256);
  const img = n.createImageData(256, 256);
  let s = 12345;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = s >>> 24;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v > 127 ? 255 : 0;
    img.data[i + 3] = (v & 7) + 3;
  }
  n.putImageData(img, 0, 0);
  return (grainPattern = g.createPattern(c, "repeat")!);
}

function radial(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, strength: number) {
  const grad = g.createRadialGradient(x * RES, y * RES, 0, x * RES, y * RES, r * RES);
  const c = new THREE.Color(color);
  const rgba = (a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
  grad.addColorStop(0, rgba(strength));
  grad.addColorStop(0.35, rgba(strength * 0.45));
  grad.addColorStop(1, rgba(0));
  g.fillStyle = grad;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
}

interface Circle { cls: string; x: number; y: number; r: number }
function circles(svg: string): Circle[] {
  const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`, "image/svg+xml");
  return Array.from(doc.querySelectorAll("circle")).map((el) => ({
    cls: `${el.getAttribute("class") ?? ""} ${el.parentElement?.getAttribute("class") ?? ""}`,
    x: Number(el.getAttribute("cx")), y: Number(el.getAttribute("cy")), r: Number(el.getAttribute("r")),
  }));
}

function skyCanvas(p: Palette, id: string): HTMLCanvasElement {
  const [c, g] = canvas();
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, p.sky[0]);
  grad.addColorStop(1, p.sky[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  if (p.stars) {
    let seed = id.length * 97 + id.charCodeAt(0);
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * W, y = rnd() * H * 0.62, r = 1 + rnd() * rnd() * 3.2;
      radial(g, x, y, r * 3, "#fff6dc", 0.35 + rnd() * 0.5);
      g.fillStyle = "#fffaf0";
      g.beginPath();
      g.arc(x * RES, y * RES, r * 0.45 * RES, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

/** One paper layer: coloured shapes with grain and light from above, a soft drop shadow, glows. */
async function paperCanvas(svg: string, color: string, glow: string): Promise<HTMLCanvasElement> {
  const css = `*{fill:${color};stroke:none} .tail{fill:none;stroke:${color}} .cut{fill:${shade(color, -0.12)}}` +
    ` .sheep,.sheep *{fill:${shade(color, 0.22)}} .win{fill:${glow}} .fire,.fire *{fill:#ffad42}`;
  const glowCss = `*{fill:none;stroke:none} .win{fill:${glow}} .fire,.fire *{fill:#ff9a3c}`;
  const [shapes, glowing] = await Promise.all([svgImage(svg, css), svgImage(svg, glowCss)]);

  // Paper: the shapes, then grain and a light gradient painted only onto the shapes.
  const [paper, pg] = canvas();
  pg.drawImage(shapes, 0, 0);
  pg.globalCompositeOperation = "source-atop";
  const light = pg.createLinearGradient(0, 0, 0, paper.height);
  light.addColorStop(0, "rgba(255,240,215,.12)");
  light.addColorStop(0.45, "rgba(255,240,215,0)");
  light.addColorStop(1, "rgba(0,0,0,.22)");
  pg.fillStyle = light;
  pg.fillRect(0, 0, paper.width, paper.height);
  pg.fillStyle = grain(pg);
  pg.fillRect(0, 0, paper.width, paper.height);

  // Final layer: the paper with its shadow on whatever lies behind, then the glow on top.
  const [out, g] = canvas();
  g.shadowColor = "rgba(0,0,0,.55)";
  g.shadowBlur = 30 * RES;
  g.shadowOffsetX = 8 * RES;
  g.shadowOffsetY = 14 * RES;
  g.drawImage(paper, 0, 0);
  g.shadowColor = "transparent";
  g.globalCompositeOperation = "lighter";
  g.filter = `blur(${20 * RES}px)`;
  g.drawImage(glowing, 0, 0);
  g.filter = `blur(${6 * RES}px)`;
  g.drawImage(glowing, 0, 0);
  g.filter = "none";
  return out;
}

/** Sun, the big star and their halos (behind the far hills). */
async function extraCanvas(svg: string, p: Palette): Promise<HTMLCanvasElement> {
  const [c, g] = canvas();
  g.globalCompositeOperation = "lighter";
  for (const k of circles(svg)) {
    if (k.cls.includes("sun")) {
      radial(g, k.x, k.y, k.r * 4, "#ffe9b0", 0.55);
    } else if (k.cls.includes("halo")) {
      radial(g, k.x, k.y, k.r * 2.6, p.glow, 0.7);
    }
  }
  g.globalCompositeOperation = "source-over";
  const star = await svgImage(svg, `*{fill:none;stroke:none} .sun{fill:#fff3c4} .bigstar path{fill:#fff8e2}`);
  g.shadowColor = "#fff2c0";
  g.shadowBlur = 24 * RES;
  g.drawImage(star, 0, 0);
  return c;
}

/** Window light and the manger's glow: soft light spots just in front of the middle layer. */
function glowdotCanvas(svg: string, p: Palette): HTMLCanvasElement | undefined {
  const dots = circles(svg).filter((k) => k.cls.includes("glowdot"));
  if (!dots.length) return undefined;
  const [c, g] = canvas();
  g.globalCompositeOperation = "lighter";
  for (const k of dots) radial(g, k.x, k.y, k.r * 2.4, p.glow, 0.6);
  return c;
}

/** The dark box frame, with a soft shadow falling inwards onto the scene. */
function frameCanvas(size: { w: number; h: number }, hole: { w: number; h: number }): HTMLCanvasElement {
  const px = 100; // canvas pixels per world unit
  const [c, g] = canvas(size.w * px, size.h * px);
  const x0 = (c.width - hole.w * px) / 2, y0 = (c.height - hole.h * px) / 2;
  const path = new Path2D();
  path.rect(0, 0, c.width, c.height);
  path.rect(x0, y0, hole.w * px, hole.h * px);
  g.shadowColor = "rgba(0,0,0,.75)";
  g.shadowBlur = 50;
  g.shadowOffsetX = 14;
  g.shadowOffsetY = 20;
  g.fillStyle = "#1a120c";
  g.fill(path, "evenodd");
  g.shadowColor = "transparent";
  // A thin lighter inner edge, like the cut edge of cardboard.
  g.strokeStyle = "rgba(255,220,170,.10)";
  g.lineWidth = 3;
  g.strokeRect(x0 - 1.5, y0 - 1.5, hole.w * px + 3, hole.h * px + 3);
  return c;
}

/** Textured plane; the canvas is premultiplied and drawn with matching blending (no dark fringes). */
function plane(c: HTMLCanvasElement, width: number, height: number, renderer: THREE.WebGLRenderer, additive = false) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.premultiplyAlpha = true;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
}

interface Built { group: THREE.Group; layers: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]; halo?: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> }

async function buildScene(id: string, renderer: THREE.WebGLRenderer): Promise<Built> {
  const p = PALETTES[id] ?? PALETTES.lobby;
  const L = sceneLayers(id);
  const [extra, far, mid, near] = await Promise.all([
    extraCanvas(L.extra, p), paperCanvas(L.far, p.far, p.glow), paperCanvas(L.mid, p.mid, p.glow), paperCanvas(L.near, p.near, p.glow),
  ]);
  const group = new THREE.Group();
  const layers: Built["layers"] = [];
  const put = (c: HTMLCanvasElement, z: number, order: number, additive = false) => {
    const f = fill(z) * (z === DEPTH.sky ? 1.1 : 1);
    const m = plane(c, W * UNIT * f, H * UNIT * f, renderer, additive);
    m.position.z = z;
    m.renderOrder = order;
    group.add(m);
    layers.push(m);
    return m;
  };
  put(skyCanvas(p, id), DEPTH.sky, 0);
  put(extra, DEPTH.extra, 1);
  put(far, DEPTH.far, 2);
  put(mid, DEPTH.mid, 3);
  const dots = glowdotCanvas(L.extra, p);
  const halo = dots ? put(dots, DEPTH.mid + 0.1, 4, true) : undefined;
  put(near, DEPTH.near, 5);
  return { group, layers, halo };
}

function dispose(b: Built) {
  for (const m of b.layers) {
    m.geometry.dispose();
    m.material.map?.dispose();
    m.material.dispose();
  }
}

export class Diorama {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 100);
  private fade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private frame: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private current?: Built;
  private sceneId = "";
  private timer = new THREE.Timer();
  private dim = 1;
  private dimTarget = 1;
  private shake = 0;
  private switching: Promise<void> = Promise.resolve();

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // The canvases already hold the final colours: no colour conversion, no tone mapping.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor("#000");
    host.appendChild(this.renderer.domElement);

    this.camera.position.set(0, 0, CAM_Z);
    this.scene.add(this.camera);

    // The box: a dark frame just in front of the scene, large enough to cover any camera drift.
    const hole = { w: W * UNIT * 0.935, h: H * UNIT * 0.9 };
    this.frame = plane(frameCanvas({ w: 26, h: 15 }, hole), 26, 15, this.renderer);
    this.frame.position.z = 0.45;
    this.frame.renderOrder = 10;
    this.scene.add(this.frame);

    // Black veil in front of the camera for scene changes.
    this.fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 1, depthTest: false, depthWrite: false }));
    this.fade.position.z = -0.5;
    this.fade.renderOrder = 999;
    this.camera.add(this.fade);

    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private resize() {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Keep the whole 16:9 box visible on any screen shape.
    const fitH = THREE.MathUtils.degToRad(FOV);
    this.camera.fov = w / h < 16 / 9 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fitH / 2) * (16 / 9) / (w / h))) : FOV;
    this.camera.updateProjectionMatrix();
  }

  /** Switch to a scene (lobby, nazareth, road, town, field, desert, stable). */
  setScene(id: string): Promise<void> {
    if (id === this.sceneId) return this.switching;
    this.sceneId = id;
    this.switching = this.switching.then(async () => {
      const [next] = await Promise.all([buildScene(id, this.renderer), this.current ? this.animateFade(1, 900) : undefined]);
      if (this.sceneId !== id) return dispose(next);
      if (this.current) { this.scene.remove(this.current.group); dispose(this.current); }
      this.current = next;
      this.scene.add(next.group);
      this.camera.position.set(0.6, -0.3, CAM_Z + 1.2);
      await this.animateFade(0, 1400);
    });
    return this.switching;
  }

  /** Dims the box a little while text cards sit on top of it (0..1). */
  setDim(v: number) { this.dimTarget = v; }

  /** A short wobble, for Gabriel's bad reception. */
  wobble() { this.shake = 1; }

  private animateFade(to: number, ms: number): Promise<void> {
    const from = this.fade.material.opacity;
    const start = performance.now();
    return new Promise((resolve) => {
      const step = () => {
        const t = Math.min(1, (performance.now() - start) / ms);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        this.fade.material.opacity = from + (to - from) * e;
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      step();
    });
  }

  private tick() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const t = this.timer.getElapsed();
    // Slow drift towards the resting position, plus a gentle sway: parallax between the layers.
    const target = new THREE.Vector3(Math.sin(t * 0.07) * 0.45, Math.cos(t * 0.05) * 0.2, CAM_Z + Math.sin(t * 0.03) * 0.25);
    this.camera.position.lerp(target, 1 - Math.exp(-dt * 0.6));
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.2);
      this.camera.position.x += Math.sin(t * 60) * 0.05 * this.shake;
      this.camera.rotation.z = Math.sin(t * 45) * 0.01 * this.shake;
    } else this.camera.rotation.z = 0;
    this.camera.lookAt(0, 0, -1.5);

    this.dim += (this.dimTarget - this.dim) * (1 - Math.exp(-dt * 2));
    const light = 0.6 + 0.4 * this.dim;
    if (this.current) {
      for (const m of this.current.layers) m.material.color.setScalar(light);
      // The window and manger light breathes very slowly (no flicker).
      this.current.halo?.material.color.setScalar(light * (0.85 + 0.15 * Math.sin(t * 0.6)));
    }
    this.renderer.render(this.scene, this.camera);
  }
}
