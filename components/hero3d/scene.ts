/** Scène three.js du hero « atlas » (refonte M4) — chargée UNIQUEMENT par
 *  import() dynamique depuis hero-canvas.tsx (three.js hors bundle initial).
 *  Un seul <canvas>, un seul WebGLRenderer, aucune texture réseau :
 *    - relief : PlaneGeometry déplacée sur heightAt(), shader « carte
 *      topographique » (courbes de niveau ambre anti-crénelées par fwidth,
 *      courbes maîtresses tous les 5 niveaux, quadrillage discret, brouillard
 *      vers le fond de page --ds-surface-1) ;
 *    - arcs : un tube fin par replay récent, impulsion lumineuse qui court du
 *      camp bleu au camp rouge (couleurs d'équipe DS), additif ;
 *    - impacts : points ronds pulsés aux extrémités.
 *  Boucle rAF via renderer.setAnimationLoop, suspendue par pause(). */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { TERRAIN_D, TERRAIN_W, arcPoint, heightAt, type ArcSpec } from "./layout";

/** Palette DS (docs/refonte/DS.md) — reprise en dur ici car un shader ne lit
 *  pas les variables CSS ; toute évolution des jetons se répercute ici. */
const PALETTE = {
  bg: "#0D1117", // = --ds-surface-1 (fond de page global depuis le 16/12/2026)
  surface1: "#0D1117",
  surface3: "#1B2330",
  /** Crêtes éclairées : ardoise dérivée de surface-3 (shader uniquement). */
  ridge: "#3A4658",
  amber400: "#FBBF24",
  amber500: "#F59E0B",
  teamBlue: "#4C8DFF",
  teamRed: "#FF5A5F",
};

const TERRAIN_VERT = /* glsl */ `
  varying float vH;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vDepth;
  void main() {
    vH = position.y;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mv = viewMatrix * world;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const TERRAIN_FRAG = /* glsl */ `
  uniform vec3 uBg;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec3 uRidge;
  uniform vec3 uLine;
  uniform vec3 uMajor;
  uniform float uTime;
  uniform float uSweep;
  uniform vec2 uHalf;
  varying float vH;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vDepth;
  float line(float v, float width) {
    float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4);
    return 1.0 - clamp(d / width, 0.0, 1.0);
  }
  void main() {
    vec3 n = normalize(vNormal);
    // lumière rasante d'ouest + contre-jour froid : le relief se lit
    float key = max(dot(n, normalize(vec3(-0.55, 0.62, 0.35))), 0.0);
    float rim = pow(1.0 - max(n.y, 0.0), 2.0);
    float lv = vH * 6.0;
    float land = smoothstep(0.015, 0.06, vH);
    float minor = line(lv, 0.85) * land;
    float major = line(lv / 4.0, 1.25) * land;
    float grid = max(line(vWorld.x, 0.55), line(vWorld.z, 0.55)) * 0.022;
    vec3 base = mix(uLow, uHigh, smoothstep(0.0, 1.2, vH));
    base = mix(base, uRidge, smoothstep(1.2, 3.2, vH));
    vec3 col = base * (0.22 + 0.95 * key) + uRidge * rim * 0.16;
    float sweep = exp(-pow((vWorld.x - uSweep) * 0.75, 2.0));
    col += uLine * minor * (0.2 + 0.3 * sweep);
    col += uMajor * major * (0.5 + 0.4 * sweep);
    col += vec3(grid) + uLine * sweep * 0.025;
    float fog = smoothstep(7.0, 16.5, vDepth);
    // bords du plateau fondus dans le fond : jamais d'arête visible
    vec2 e = abs(vWorld.xz) / uHalf;
    float edge = smoothstep(0.55, 0.92, max(e.x, e.y));
    col = mix(col, uBg, max(fog, edge));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const ARC_VERT = /* glsl */ `
  varying float vT;
  void main() {
    vT = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAG = /* glsl */ `
  uniform vec3 uFrom;
  uniform vec3 uTo;
  uniform vec3 uCore;
  uniform float uHead;
  uniform float uAlpha;
  varying float vT;
  void main() {
    float trail = smoothstep(uHead - 0.35, uHead, vT) * step(vT, uHead + 0.002);
    float head = exp(-pow((vT - uHead) * 26.0, 2.0));
    // ambre au centre, teinte d'équipe aux extrémités (bleu → rouge)
    vec3 tint = vT < 0.5 ? mix(uFrom, uCore, smoothstep(0.0, 0.3, vT))
                         : mix(uCore, uTo, smoothstep(0.7, 1.0, vT));
    vec3 col = tint * (0.3 + trail * 0.95) + vec3(1.0, 0.93, 0.78) * head * 1.4;
    float a = (0.26 + trail * 0.75 + head) * uAlpha;
    gl_FragColor = vec4(col * a, a);
    #include <colorspace_fragment>
  }
`;

const DOT_VERT = /* glsl */ `
  attribute vec3 color;
  attribute float phase;
  uniform float uTime;
  uniform float uScale;
  varying vec3 vColor;
  varying float vPulse;
  void main() {
    vColor = color;
    vPulse = 0.5 + 0.5 * sin(uTime * 2.2 + phase * 6.2831);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uScale * (1.0 + 0.7 * vPulse) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const DOT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vPulse;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    float core = smoothstep(0.18, 0.0, r);
    float ring = smoothstep(0.04, 0.0, abs(r - 0.36 * (0.6 + 0.4 * vPulse))) * 0.6;
    float a = core + ring;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, a);
    #include <colorspace_fragment>
  }
`;

interface ArcObject {
  spec: ArcSpec;
  mesh: Mesh<TubeGeometry, ShaderMaterial>;
  born: number;
  /** Durée d'un cycle d'impulsion (s). */
  period: number;
}

export interface AtlasScene {
  setArcs(arcs: ArcSpec[]): void;
  /** Rend une image puis s'arrête (affichage fixe). */
  renderOnce(): void;
  play(): void;
  pause(): void;
  dispose(): void;
}

export interface AtlasOptions {
  /** Plafond du ratio de pixels (DS : 1,5). */
  maxDpr?: number;
  onFirstFrame?: () => void;
}

export function createAtlasScene(canvas: HTMLCanvasElement, opts: AtlasOptions = {}): AtlasScene {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  });
  renderer.setClearColor(new Color(PALETTE.bg), 1);
  const dpr = () => Math.min(window.devicePixelRatio || 1, opts.maxDpr ?? 1.5);

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 16 / 9, 0.1, 80);
  const target = new Vector3(2.6, 0.1, 0.4);

  /* ---------- relief ---------- */
  const seg = window.innerWidth < 700 ? [180, 108] : [260, 156];
  const geo = new PlaneGeometry(TERRAIN_W, TERRAIN_D, seg[0], seg[1]);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const terrainMat = new ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    uniforms: {
      uBg: { value: new Color(PALETTE.bg) },
      uLow: { value: new Color(PALETTE.surface1) },
      uRidge: { value: new Color(PALETTE.ridge) },
      uHigh: { value: new Color(PALETTE.surface3) },
      uLine: { value: new Color(PALETTE.amber500) },
      uMajor: { value: new Color(PALETTE.amber400) },
      uTime: { value: 0 },
      uSweep: { value: -10 },
      uHalf: { value: [TERRAIN_W / 2, TERRAIN_D / 2] },
    },
  });
  const terrain = new Mesh(geo, terrainMat);
  scene.add(terrain);

  /* ---------- arcs + impacts ---------- */
  const arcGroup = new Group();
  scene.add(arcGroup);
  let arcs: ArcObject[] = [];
  const dotGeo = new BufferGeometry();
  const dotMat = new ShaderMaterial({
    vertexShader: DOT_VERT,
    fragmentShader: DOT_FRAG,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const dots = new Points(dotGeo, dotMat);
  scene.add(dots);
  const blue = new Color(PALETTE.teamBlue);
  const red = new Color(PALETTE.teamRed);
  const core = new Color(PALETTE.amber400);

  function rebuildDots() {
    const n = arcs.length * 2;
    const p = new Float32Array(n * 3);
    const c = new Float32Array(n * 3);
    const ph = new Float32Array(n);
    arcs.forEach((a, i) => {
      p.set(a.spec.from, i * 6);
      p.set(a.spec.to, i * 6 + 3);
      c.set([blue.r, blue.g, blue.b, red.r, red.g, red.b], i * 6);
      ph[i * 2] = a.spec.phase;
      ph[i * 2 + 1] = (a.spec.phase + 0.5) % 1;
    });
    dotGeo.setAttribute("position", new BufferAttribute(p, 3));
    dotGeo.setAttribute("color", new BufferAttribute(c, 3));
    dotGeo.setAttribute("phase", new BufferAttribute(ph, 1));
    dotGeo.computeBoundingSphere();
  }

  function makeArc(spec: ArcSpec, born: number): ArcObject {
    const pts = Array.from({ length: 24 }, (_, i) => new Vector3(...arcPoint(spec, i / 23)));
    const tube = new TubeGeometry(new CatmullRomCurve3(pts), 64, 0.02, 5, false);
    const mat = new ShaderMaterial({
      vertexShader: ARC_VERT,
      fragmentShader: ARC_FRAG,
      uniforms: {
        uFrom: { value: blue },
        uTo: { value: red },
        uCore: { value: core },
        uHead: { value: 0 },
        uAlpha: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const mesh = new Mesh(tube, mat);
    arcGroup.add(mesh);
    return { spec, mesh, born, period: 3.2 + spec.phase * 2.4 };
  }

  let clock = 0;
  function setArcs(next: ArcSpec[]) {
    const keep = new Map(arcs.map((a) => [a.spec.code, a]));
    const out: ArcObject[] = [];
    for (const spec of next) {
      const existing = keep.get(spec.code);
      if (existing) {
        out.push(existing);
        keep.delete(spec.code);
      } else {
        out.push(makeArc(spec, clock));
      }
    }
    for (const gone of keep.values()) {
      arcGroup.remove(gone.mesh);
      gone.mesh.geometry.dispose();
      gone.mesh.material.dispose();
    }
    arcs = out;
    rebuildDots();
  }

  /* ---------- cadrage ---------- */
  let width = 0;
  let height = 0;
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setPixelRatio(dpr());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait (mobile) : on recule pour garder le plateau entier lisible.
    camera.fov = camera.aspect < 1 ? 52 : 34;
    camera.updateProjectionMatrix();
    dotMat.uniforms.uScale.value = h * renderer.getPixelRatio() * 0.42;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let pointerX = 0;
  let pointerY = 0;
  const onPointer = (e: PointerEvent) => {
    pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
    pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  function frame(t: number) {
    clock = t;
    const orbit = t * 0.03;
    const portrait = camera.aspect < 1;
    // Portrait (mobile) : vue plongeante recentrée sur les massifs, le texte
    // occupe le bas du hero ; paysage : massifs à droite de la colonne texte.
    const tx = portrait ? 3.6 : target.x;
    camera.position.set(
      tx - (portrait ? 0.4 : 1.2) + Math.sin(orbit) * 1.8 + pointerX * 0.45,
      (portrait ? 10.5 : 5.6) - pointerY * 0.3,
      target.z + (portrait ? 6.2 : 9.6) + Math.cos(orbit) * 0.7,
    );
    camera.lookAt(tx, target.y, portrait ? target.z + 3.4 : target.z);
    terrainMat.uniforms.uTime.value = t;
    terrainMat.uniforms.uSweep.value = ((t * 0.9) % 26) - 13;
    dotMat.uniforms.uTime.value = t;
    for (const a of arcs) {
      const age = t - a.born;
      const u = a.mesh.material.uniforms;
      u.uAlpha.value = Math.min(1, age / 1.2);
      u.uHead.value = (((t + a.spec.phase * a.period) / a.period) % 1) * 1.35;
    }
    renderer.render(scene, camera);
  }

  let running = false;
  let start = performance.now();
  let pausedAt = 0;
  let first = true;
  const loop = () => {
    frame((performance.now() - start) / 1000);
    if (first) {
      first = false;
      opts.onFirstFrame?.();
    }
  };

  return {
    setArcs,
    renderOnce() {
      resize();
      // instant fixe choisi pour montrer des impulsions à mi-course
      for (const a of arcs) a.born = -10;
      frame(7.5);
      if (first) {
        first = false;
        opts.onFirstFrame?.();
      }
    },
    play() {
      if (running) return;
      running = true;
      if (pausedAt) start += performance.now() - pausedAt;
      renderer.setAnimationLoop(loop);
    },
    pause() {
      if (!running) return;
      running = false;
      pausedAt = performance.now();
      renderer.setAnimationLoop(null);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointer);
      for (const a of arcs) {
        a.mesh.geometry.dispose();
        a.mesh.material.dispose();
      }
      geo.dispose();
      terrainMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      renderer.dispose();
    },
  };
}
