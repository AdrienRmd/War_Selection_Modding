/** Géométrie pure du hero « atlas » (refonte M4) — SANS three.js, testée
 *  (tests/hero3d-layout.test.ts). Le relief et la position des arcs sont
 *  déterministes : un même code de replay donne toujours le même arc, côté
 *  serveur comme côté client, et le relief ne change jamais d'une visite à
 *  l'autre (c'est une « carte », pas un fond aléatoire). */

/** Dimensions du plateau (unités monde). Plus large que le cadrage : le
 *  bord lointain se dissout dans le brouillard, jamais d'arête visible. */
export const TERRAIN_W = 30;
export const TERRAIN_D = 18;

/** Hash FNV-1a 32 bits (stable, sans dépendance). */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Générateur pseudo-aléatoire mulberry32 (0 ≤ x < 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lattice = (ix: number, iz: number) => (hash32(`${ix}:${iz}`) % 100000) / 100000;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Bruit de valeur 2D lissé (0..1). */
function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = lattice(ix, iz);
  const b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1);
  const d = lattice(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Altitude du relief en (x, z) monde, ∈ [0, ~3]. Trois « massifs »
 *  (un par région de récolte) sur un fBm à 4 octaves ; bords abaissés pour
 *  que le plateau se fonde dans le brouillard. */
export function heightAt(x: number, z: number): number {
  let amp = 1;
  let freq = 0.32;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoise(x * freq + 11.3, z * freq - 4.7);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  const base = sum / norm;
  let ridge = 0;
  for (const zone of Object.values(REGION_ZONES)) {
    const dx = (x - zone.x) / 2.6;
    const dz = (z - zone.z) / 1.9;
    ridge += 0.7 * Math.exp(-(dx * dx + dz * dz));
  }
  const ex = Math.abs(x) / (TERRAIN_W / 2);
  const ez = Math.abs(z) / (TERRAIN_D / 2);
  const edge = 1 - smooth(Math.min(1, Math.max(0, (Math.max(ex, ez) - 0.5) / 0.45)));
  return Math.max(0, (base * 1.5 + ridge - 0.45) * 1.9 * edge);
}

/** Centre de chaque région de récolte sur le plateau. Les massifs sont
 *  placés à droite du cadrage : la colonne de texte du hero (à gauche)
 *  reste calme et lisible. */
export const REGION_ZONES: Record<string, { x: number; z: number }> = {
  europe: { x: 1.2, z: -0.6 },
  "europe-2": { x: 4.6, z: 1.4 },
  asia: { x: 7.4, z: -1.6 },
};
const DEFAULT_ZONE = { x: 3.4, z: 0 };

export interface ArcSpec {
  code: string;
  /** Points de départ / arrivée [x, y, z] (y = altitude + décollement). */
  from: [number, number, number];
  to: [number, number, number];
  /** Hauteur de l'apex au-dessus du segment. */
  lift: number;
  /** Déphasage de l'impulsion (0..1). */
  phase: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Arc déterministe d'un replay : deux positions dans la zone de sa région,
 *  écartement et hauteur croissant avec la taille d'équipe. */
export function arcFor(code: string, region: string | null, teamSize: number): ArcSpec {
  const r = rng(hash32(code));
  const zone = (region && REGION_ZONES[region]) || DEFAULT_ZONE;
  const spread = 1.3 + clamp(teamSize, 1, 8) * 0.38;
  const angle = r() * Math.PI * 2;
  const cx = zone.x + (r() - 0.5) * 3.6;
  const cz = zone.z + (r() - 0.5) * 3.2;
  const hx = (Math.cos(angle) * spread) / 2;
  const hz = (Math.sin(angle) * spread * 0.6) / 2;
  const limX = 9;
  const limZ = 4.5;
  const ax = clamp(cx - hx, -limX, limX);
  const az = clamp(cz - hz, -limZ, limZ);
  const bx = clamp(cx + hx, -limX, limX);
  const bz = clamp(cz + hz, -limZ, limZ);
  const dist = Math.hypot(bx - ax, bz - az);
  return {
    code,
    from: [ax, heightAt(ax, az) + 0.04, az],
    to: [bx, heightAt(bx, bz) + 0.04, bz],
    lift: 0.6 + dist * 0.35,
    phase: r(),
  };
}

/** Point de l'arc à t ∈ [0,1] (parabole sur le segment). */
export function arcPoint(arc: ArcSpec, t: number): [number, number, number] {
  const [ax, ay, az] = arc.from;
  const [bx, by, bz] = arc.to;
  return [ax + (bx - ax) * t, ay + (by - ay) * t + 4 * arc.lift * t * (1 - t), az + (bz - az) * t];
}
