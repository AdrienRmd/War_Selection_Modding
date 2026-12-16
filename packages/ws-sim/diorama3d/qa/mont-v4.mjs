/* qa/mont-v4.mjs — banc LOCAL de la lane B (montures), en attendant le socle S0 / qa/types-v4.mjs.
 * Reproduit S2/S3 (part mon.), S5 (signatures, part mon.), S6/S7, P1/P2/P3/P5 (vitrines 256², cadrage famille r = 7,5 m),
 * E1 (erreurs JS de la page vitrine) + planche d'effets indicative (primitives P1 figées à t = 0,35 s).
 * Usage : OUT=<dossier> node qa/mont-v4.mjs   (aucun fichier hors OUT)
 */
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path"; import { createRequire } from "node:module";
const HERE = path.dirname(new URL(import.meta.url).pathname), ROOT = path.resolve(HERE, "..");
const OUT = process.env.OUT; if (!OUT) throw new Error("OUT requis");
fs.mkdirSync(OUT, { recursive: true });
const require = createRequire(import.meta.url);
const THREE = require(path.resolve(ROOT, "../../../node_modules/three/build/three.cjs"));
const UNITS = fs.readFileSync(path.join(ROOT, "compose/units/montures.js"), "utf8");
const FX = fs.readFileSync(path.join(ROOT, "compose/fx/montures.js"), "utf8");
const MAP = JSON.parse(fs.readFileSync(process.env.TYPES_MAP || process.env.HOME + "/missions/diorama-v4/types-map.json", "utf8"));
const res = { fails: [] }; const fail = (m) => { res.fails.push(m); console.log("FAIL", m); };

/* Kit K (copie conforme des fabriques v3 de build.mjs, §3.3) — sérialisé tel quel vers la page. */
const KSRC = String.raw`(THREE) => {
  const _E = new THREE.Euler(), _Q = new THREE.Quaternion(), _S = new THREE.Vector3(), _P = new THREE.Vector3();
  const part = (geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => geo.applyMatrix4(new THREE.Matrix4().compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(sx, sy, sz)));
  const box = (w, h, d, x, y, z, rx, ry, rz) => part(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  const cyl = (r0, r1, h, x, y, z, rx, ry, rz, seg = 6) => part(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz);
  const cone = (r, h, x, y, z, rx, ry, rz) => part(new THREE.ConeGeometry(r, h, 6), x, y, z, rx, ry, rz);
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => part(new THREE.SphereGeometry(r, 8, 6), x, y, z, 0, 0, 0, sx, sy, sz);
  const arc = (R, tube, x, y, z, rx, ry, rz, sy = 1) => part(new THREE.TorusGeometry(R, tube, 4, 12, Math.PI), x, y, z, rx, ry, rz, 1, sy, 1);
  const SLOTS = ["camp","dark","skin","hide","grey","bone","wood","steel","wwood","wsteel"];
  function man(o, y0 = 0, rider = false, raiseRight = false) {
    if (!rider) o.dark.push(box(0.28, 0.62, 0.42, 0, 0.31, 0));
    o.camp.push(box(0.34, 0.92, 0.54, 0, y0 + 1.08, 0));
    o.camp.push(raiseRight ? box(0.18, 0.62, 0.16, -0.02, y0 + 1.86, 0.36) : box(0.2, 0.62, 0.16, 0.05, y0 + 1.12, 0.36));
    o.camp.push(box(0.2, 0.62, 0.16, 0.05, y0 + 1.12, -0.36));
    o.skin.push(box(0.28, 0.3, 0.28, 0, y0 + 1.72, 0));
  }
  function horse(o, s = 1, caparison = false) {
    const H = [], D = [], C = [];
    H.push(box(1.75, 0.7, 0.62, 0, 1.25, 0)); H.push(box(0.36, 0.78, 0.34, 0.86, 1.62, 0, 0, 0, -0.55)); H.push(box(0.64, 0.28, 0.28, 1.2, 1.96, 0, 0, 0, -0.35));
    for (const [x, z] of [[0.66, 0.2], [0.66, -0.2], [-0.66, 0.2], [-0.66, -0.2]]) H.push(box(0.16, 0.95, 0.16, x, 0.47, z));
    D.push(cyl(0.04, 0.1, 0.62, -0.98, 1.2, 0, 0, 0, 0.6)); D.push(box(0.5, 0.1, 0.66, -0.05, 1.62, 0));
    if (caparison) C.push(box(1.9, 0.42, 0.7, -0.05, 1.12, 0));
    const S = new THREE.Matrix4().makeScale(s, s, s);
    for (const g of H) o.hide.push(g.applyMatrix4(S)); for (const g of D) o.dark.push(g.applyMatrix4(S)); for (const g of C) o.camp.push(g.applyMatrix4(S));
  }
  function barrel(arr, rB, rM, len, px, py, pz, a, seg = 10) { arr.push(cyl(rM, rB, len, px + Math.cos(a) * len / 2, py + Math.sin(a) * len / 2, pz, 0, 0, -Math.PI / 2 + a, seg)); }
  function wheel(arr, r, x, z, w = 0.14, seg = 10) { arr.push(cyl(r, r, w, x, r, z, Math.PI / 2, 0, 0, seg), cyl(r * 0.22, r * 0.22, w * 1.6, x, r, z, Math.PI / 2, 0, 0, 6)); }
  function wheels(o, xs, zs, r = 0.48) { for (const x of xs) for (const z of zs) o.dark.push(cyl(r, r, 0.14, x, r, z, Math.PI / 2, 0, 0, 10)); }
  return { THREE, part, box, cyl, cone, ball, arc, barrel, wheel, wheels, man, horse, SLOTS, legacy: () => () => {} };
}`;
const makeK = eval(KSRC);
const collect = () => { const D = { u: null, f: null, units(x) { D.u = x; }, fx(x) { D.f = x; } }; return D; };
const D = collect();
vm.runInNewContext(UNITS, { DIO: D, Math }); vm.runInNewContext(FX, { DIO: D, Math });
const T = D.u.types, F = D.f.fx, V = D.f.variants || {};
/* S2/S3 — mapping lane B = types-map */
const mine = Object.fromEntries(Object.entries(MAP).filter(([k, v]) => v[0] === "B"));
const diffMap = [];
for (const [k, v] of Object.entries(mine)) { if (!T[k]) diffMap.push("absent " + k); else if (JSON.stringify(T[k].ids) !== JSON.stringify(v.slice(2))) diffMap.push("ids " + k); }
for (const k of Object.keys(T)) { if (!mine[k]) diffMap.push("en trop " + k); if (!k.startsWith("mon.")) fail("préfixe " + k); if (typeof T[k].model !== "function") fail("model " + k); if (["sx", "sz", "aspect"].some((p) => T[k].fall && p in T[k].fall)) fail("emprise " + k); }
const allIds = Object.values(T).flatMap((t) => t.ids.map((i) => i.split(":")[0]));
if (new Set(allIds).size !== allIds.length) fail("doublon d'id");
for (const i of Object.values(T).flatMap((t) => t.ids)) if (i.includes(":") && !/^[a-z0-9_]+$/.test(i.split(":")[1])) fail("variante " + i);
res.S2S3 = { types: Object.keys(T).length, ids: allIds.length, diffMap };
if (diffMap.length) fail("mapping " + diffMap.join(","));
/* S6/S7 */
const grep = (UNITS + FX).split("\n").filter((l) => /#[0-9a-fA-F]{3,6}\b|0x[0-9a-fA-F]{6}|rgb\(/.test(l));
if (grep.length) fail("S6 " + grep.length);
const TOK = new Set(["dark", "steel", "wood", "bone", "hide", "stone", "ink", "smoke", "fire", "fire2", "spark", "choc", "tracer", "arrow", "bolt", "crater"]);
const PRIM = { dust: 1, sparks: 1, splinters: 1, smoke: 1, flash: 1, boom: 1, crater: 1, shake: 1, ring: 1, slash: 1, fire: 1, stream: 1, gas: 2, recoil: 2, lunge: 2 };
const CLS = new Set("volley flat pellet musket rifle burst stream lob ball shell mortar rocket grenade canister gas blast melee pikes charge trample ram".split(" "));
const SHAPES = new Set(["shaft", "sphere", "rock", "shell", "pellet", "tracer", "none"]);
const SHOOTERS = new Set(["mon.horsearcher", "mon.dragoon", "mon.carbine", "mon.elephant5", "mon.camel", "mon.tachanka", "mon.moto"]); // rôle shooter|siege (rangeBandV4)
const S7 = [];
const chkFx = (k, e) => {
  if (e.cls && !CLS.has(e.cls)) S7.push(k + " cls");
  for (const p of [...(e.impact || []), ...(e.melee || [])]) { if (!PRIM[p.p]) S7.push(k + " prim " + p.p); if (p.color && !TOK.has(p.color)) S7.push(k + " color " + p.color); }
  if (e.proj) { if (e.proj.color && !TOK.has(e.proj.color)) S7.push(k + " pcolor"); if (e.proj.shape && !SHAPES.has(e.proj.shape)) S7.push(k + " shape"); }
};
for (const k of Object.keys(T)) { const e = F[k]; if (!e) { fail("S4 fx " + k); continue; } if (!e.melee || !e.melee.length) fail("S4 melee " + k); if (SHOOTERS.has(k) !== !!e.proj) fail("S4 proj " + k); chkFx(k, e); }
for (const [k, e] of Object.entries(V)) { const [t] = k.split(":"); if (!T[t]) S7.push("variante orpheline " + k); if (e.cls && e.cls !== F[t].cls) S7.push("cls variante " + k); chkFx(k, e); }
if (S7.length) fail("S7 " + S7.join(","));
/* S5 — signature §2.0, primitives P1 seules */
const sig = (e) => { const p = e.proj || {}; const P1 = (l) => (l || []).filter((x) => PRIM[x.p] === 1).map((x) => x.p).sort().join("+");
  return [e.cls, p.shape || "-", p.trail || "-", e.muzzle ? "M" : "-", p.perShot || 0, Math.round(p.arc || 0), Math.round((p.slow || 0) * 10), P1(e.impact), P1(e.melee)].join("|"); };
res.S5 = Object.fromEntries(Object.keys(T).map((k) => [k, sig(F[k])]));
const sigs = Object.values(res.S5); if (new Set(sigs).size !== sigs.length) fail("S5 signatures en double");
/* P5 — triangles par type (et variante) */
const tris = (k, v) => { const o = Object.fromEntries(makeK(THREE).SLOTS.map((s) => [s, []])); T[k].model(o, makeK(THREE), v); let n = 0;
  for (const s in o) for (const g of o[s]) n += (g.index ? g.index.count : g.attributes.position.count) / 3; return n; };
res.P5 = {};
for (const [k, t] of Object.entries(T)) for (const v of [null, ...new Set(t.ids.filter((i) => i.includes(":")).map((i) => i.split(":")[1]))]) {
  const n = tris(k, v), cap = /elephant|camel/.test(k) ? 2600 : /tachanka|moto/.test(k) ? 4000 : 1800; res.P5[k + (v ? ":" + v : "")] = n; if (n > cap) fail(`P5 ${k}:${v} ${n} > ${cap}`); }
console.log("statique", JSON.stringify({ S2S3: res.S2S3, fails: res.fails.length }));

/* ── Vitrines (navigateur) ───────────────────────────────────────── */
const threeUrl = "file://" + path.resolve(ROOT, "../../../node_modules/three/build/three.module.js");
const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#20242b"><script type="importmap">{"imports":{"three":"${threeUrl}"}}</script>
<script type="module">
import * as THREE from "three";
const K = (${KSRC})(THREE);
const DIO = { u: null, f: null, units(x) { this.u = x; }, fx(x) { this.f = x; } };
${UNITS}
${FX}
const R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); R.setSize(256, 256);
const RT = new THREE.WebGLRenderTarget(256, 256); RT.texture.colorSpace = THREE.SRGBColorSpace;
const BG = 0x20242b, std = (c, r, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const MAT = { camp: std(0x3b82f6, 0.75), dark: std(0x30343b, 0.5, 0.35), skin: std(0x8a7a66, 0.9), hide: std(0x5c4430, 0.85), grey: std(0x928b80, 0.95), bone: std(0xd6cfbf, 0.8), wood: std(0x6b5335, 0.9), steel: std(0x9aa0a8, 0.4, 0.6) };
MAT.wwood = MAT.wood; MAT.wsteel = MAT.steel;
const TOKC = { dark: 0x30343b, steel: 0x9aa0a8, wood: 0x6b5335, bone: 0xd6cfbf, hide: 0x5c4430, stone: 0x6e6a62, ink: 0x8b96a5, smoke: 0x8b96a5, fire: 0xfbbf24, fire2: 0xf59e0b, spark: 0xffe9a6, choc: 0xffc46b, tracer: 0xfff2c8, arrow: 0xe8dfc8, bolt: 0xb9bec6, crater: 0x0b0f15 };
const scene0 = () => { const s = new THREE.Scene(); s.background = new THREE.Color(BG); s.add(new THREE.HemisphereLight(0xdfe8f5, 0x3a3328, 1.1)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(4, 9, 6); s.add(d); return s; };
const group = (type, v) => { const o = Object.fromEntries(K.SLOTS.map((s) => [s, []])); DIO.u.types[type].model(o, K, v); const g = new THREE.Group();
  for (const s of K.SLOTS) for (const geo of o[s]) g.add(new THREE.Mesh(geo, MAT[s])); return g; };
/* Rendu figé des primitives P1 (aperçu de lane : pas le moteur FXCORE). Déterministe. */
const hr = (s, i) => { const x = Math.sin(s * 127.1 + i * 311.7) * 43758.5453; return x - Math.floor(x); };
const fxGroup = (type, v) => { const e = { ...DIO.u && DIO.f.fx[type], ...(v ? DIO.f.variants[type + ":" + v] || {} : {}) }; const g = new THREE.Group(); const X = 2.2;
  const prims = [...(e.melee || []), ...(e.impact || [])]; let sd = 1;
  for (const p of prims) { sd++; const col = TOKC[p.color] || (p.p === "sparks" ? TOKC.spark : p.p === "smoke" ? TOKC.ink : p.p === "splinters" ? TOKC.wood : p.p === "ring" ? TOKC.choc : p.p === "slash" ? TOKC.bone : TOKC.stone);
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: p.p === "smoke", opacity: 0.6, side: THREE.DoubleSide });
    const n = Math.min(p.n || 1, 60);
    if (p.p === "dust" || p.p === "smoke") for (let i = 0; i < n; i++) { const sz = (p.size || 0.4) * (0.5 + hr(sd, i)); const b = new THREE.Mesh(new THREE.IcosahedronGeometry(sz * 0.5, 0), m);
      const a = hr(sd, i + 99) * 6.28, r = p.shape === "ring" ? 1.6 : p.shape === "trail" ? 0.4 : 0.8 * hr(sd, i + 7);
      b.position.set(p.shape === "trail" ? X - 3 * hr(sd, i + 5) : X + Math.cos(a) * r, (p.rise || 0.8) * hr(sd, i + 3) + sz * 0.3, Math.sin(a) * r); g.add(b); }
    if (p.p === "sparks") for (let i = 0; i < n; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), m); const a = (hr(sd, i) - 0.5) * (p.dir === "fwd" ? 0.6 : 3);
      b.position.set(X + Math.cos(a) * (p.speed || 3) * 0.3, p.dir === "down" ? 0.2 : 1.2 + hr(sd, i + 1) * 0.8, Math.sin(a) * (p.speed || 3) * 0.3); g.add(b); }
    if (p.p === "splinters") for (let i = 0; i < n; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06), m); b.position.set(X + (hr(sd, i) - 0.3) * 2, 0.5 + hr(sd, i + 2) * 2, (hr(sd, i + 4) - 0.5) * 2); b.rotation.set(hr(sd, i) * 3, hr(sd, i + 1) * 3, 0); g.add(b); }
    if (p.p === "ring") { const b = new THREE.Mesh(new THREE.RingGeometry(p.r * 0.85, p.r, 32), m); b.rotation.x = -Math.PI / 2; b.position.set(X, 0.05, 0); g.add(b); }
    if (p.p === "slash") { const b = new THREE.Mesh(new THREE.TorusGeometry(p.d / 2, 0.05, 4, 16, Math.PI), m); b.position.set(X - 0.4 + (p.delay ? 0.3 : 0), 2.6, 0.4); if (p.axis !== "v") b.rotation.x = Math.PI / 2; g.add(b); }
    if (p.p === "boom" || p.p === "flash") { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 * (p.scale || 0.5), 1), new THREE.MeshBasicMaterial({ color: TOKC.fire })); b.position.set(X + 1, 1, 0); g.add(b); }
    if (p.p === "crater") { const b = new THREE.Mesh(new THREE.CircleGeometry(p.r, 16), new THREE.MeshBasicMaterial({ color: TOKC.crater })); b.rotation.x = -Math.PI / 2; b.position.set(X + 1, 0.03, 0); g.add(b); }
  }
  if (e.proj) { const p = e.proj; const n = Math.min(p.perShot || 1, 10); for (let i = 0; i < n; i++) { const L = p.shape === "tracer" || p.shape === "shaft" ? p.len : p.thick;
    const b = new THREE.Mesh(p.shape === "tracer" || p.shape === "shaft" ? new THREE.BoxGeometry(Math.max(L, 0.1) * 1.5, 0.06, 0.06) : new THREE.IcosahedronGeometry(Math.max(p.thick, 0.06) * 1.3, 0), new THREE.MeshBasicMaterial({ color: TOKC[p.color] || TOKC.tracer }));
    b.position.set(1.5 + i * 0.5, (p.y0 || 2) + Math.min(p.arc, 6) * 0.15 + (hr(9, i) - 0.5) * 0.3, (hr(3, i) - 0.5) * (p.spread || 0)); g.add(b); } }
  if (e.muzzle && e.muzzle.smoke) for (let i = 0; i < e.muzzle.smoke; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(e.muzzle.size * 0.4, 0), new THREE.MeshBasicMaterial({ color: TOKC.ink, transparent: true, opacity: 0.55 })); b.position.set(0.8 + hr(4, i), 2 + hr(5, i) * 0.6, hr(6, i) - 0.5); g.add(b); }
  return g; };
const VIEWS = { profil: [Math.PI / 2, 1.45], tq: [0.9, 0.95] };
const shot = (obj, view, r = 7.5, ty = 2.2) => { const s = scene0(); s.add(obj); const [th, ph] = VIEWS[view];
  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100); cam.position.set(r * Math.sin(ph) * Math.cos(th), ty + r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)); cam.lookAt(0, ty, 0);
  R.setRenderTarget(RT); R.render(s, cam); const px = new Uint8Array(256 * 256 * 4); R.readRenderTargetPixels(RT, 0, 0, 256, 256, px); R.setRenderTarget(null); R.render(s, cam);
  let b = ""; for (let i = 0; i < px.length; i += 0x8000) b += String.fromCharCode.apply(null, px.subarray(i, i + 0x8000)); return btoa(b); };
window.__mont = { types: () => Object.keys(DIO.u.types), variants: (t) => [...new Set(DIO.u.types[t].ids.filter((i) => i.includes(":")).map((i) => i.split(":")[1]))],
  vitrine: (t, v, view) => shot(group(t, v), view), fx: (t, v) => { const g = new THREE.Group(); g.add(group(t, v)); g.add(fxGroup(t, v)); return shot(g, "tq", 10, 2.0); } };
window.__ready = true;
</script>`;
const PAGE = path.join(OUT, "vitrine-montures.html"); fs.writeFileSync(PAGE, html);
const pw = createRequire("/home/ubuntu/AEIC/package.json")("playwright");
import zlib from "node:zlib";
/* Encodeur PNG minimal (RGBA 8 bits) — pas de dépendance. */
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
class PNG { constructor({ width, height }) { this.width = width; this.height = height; this.data = Buffer.alloc(width * height * 4); }
  static sync = { write: (p) => { const raw = Buffer.alloc((p.width * 4 + 1) * p.height); for (let y = 0; y < p.height; y++) p.data.copy(raw, y * (p.width * 4 + 1) + 1, y * p.width * 4, (y + 1) * p.width * 4);
    const h = Buffer.alloc(13); h.writeUInt32BE(p.width, 0); h.writeUInt32BE(p.height, 4); h[8] = 8; h[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", h), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]); } }; }
const b = await pw.chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
const pg = await b.newPage({ viewport: { width: 256, height: 256 } }); const errs = [];
pg.on("pageerror", (e) => errs.push("pageerror " + e.message)); pg.on("console", (m) => m.type() === "error" && errs.push("console " + m.text()));
await pg.goto("file://" + PAGE); await pg.waitForFunction(() => window.__ready, null, { timeout: 30000 });
const types = await pg.evaluate(() => __mont.types());
const dec = (s) => Buffer.from(s, "base64");
const img = {}, VIEWS = ["profil", "tq"];
for (const t of types) for (const v of VIEWS) img[t + "|" + v] = dec(await pg.evaluate(([t, v]) => __mont.vitrine(t, null, v), [t, v]));
const bg = img[types[0] + "|profil"].subarray(0, 3);
const isFg = (p, i) => Math.max(Math.abs(p[i] - bg[0]), Math.abs(p[i + 1] - bg[1]), Math.abs(p[i + 2] - bg[2])) > 12;
const mask = (p) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (isFg(p, i)) n++; return n; };
const Dab = (a, b2) => { let u = 0, d = 0; for (let i = 0; i < a.length; i += 4) { const fa = isFg(a, i), fb = isFg(b2, i); if (fa || fb) { u++; if (Math.max(Math.abs(a[i] - b2[i]), Math.abs(a[i + 1] - b2[i + 1]), Math.abs(a[i + 2] - b2[i + 2])) > 24) d++; } } return [u ? d / u : 0, d]; };
/* P2 déterminisme, P3 masque */
res.P2 = {}; res.P3 = {};
for (const t of types) { const again = dec(await pg.evaluate((t) => __mont.vitrine(t, null, "tq"), t)); res.P2[t] = Dab(img[t + "|tq"], again)[1] === 0 && Buffer.compare(img[t + "|tq"], again) === 0 ? 0 : Buffer.compare(img[t + "|tq"], again) === 0 ? 0 : "diff";
  if (res.P2[t] !== 0) fail("P2 " + t); const m = Math.max(...VIEWS.map((v) => mask(img[t + "|" + v]))); res.P3[t] = m; if (m < 1500) fail("P3 " + t + " " + m); }
/* P1 pairwise */
res.P1 = [];
for (let i = 0; i < types.length; i++) for (let j = i + 1; j < types.length; j++) { let best = [0, 0];
  for (const v of VIEWS) { const r = Dab(img[types[i] + "|" + v], img[types[j] + "|" + v]); if (r[0] > best[0]) best = r; }
  res.P1.push({ a: types[i], b: types[j], D: +best[0].toFixed(3), px: best[1] }); if (best[0] < 0.10 || best[1] < 400) fail(`P1 ${types[i]}~${types[j]} D=${best[0].toFixed(3)} px=${best[1]}`); }
res.P1.sort((x, y) => x.D - y.D);
/* P4 (rapporté) : variantes vs autres types */
res.P4 = [];
for (const t of types) for (const v of await pg.evaluate((t) => __mont.variants(t), t)) { let worst = { D: 9 };
  const vi = Object.fromEntries(await Promise.all(VIEWS.map(async (w) => [w, dec(await pg.evaluate(([t, v, w]) => __mont.vitrine(t, v, w), [t, v, w]))])));
  for (const o of types) if (o !== t) { let best = 0; for (const w of VIEWS) best = Math.max(best, Dab(vi[w], img[o + "|" + w])[0]); if (best < worst.D) worst = { D: +best.toFixed(3), vs: o }; }
  res.P4.push({ tv: t + ":" + v, ...worst }); }
/* planches PNG (contact vitrines + effets) */
const sheet = async (name, list) => { if (!PNG) return; const cols = 5, rows = Math.ceil(list.length / cols), p = new PNG({ width: cols * 256, height: rows * 256 });
  list.forEach((buf, k) => { const cx = (k % cols) * 256, cy = Math.floor(k / cols) * 256; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const s = ((255 - y) * 256 + x) * 4, d = ((cy + y) * p.width + cx + x) * 4; buf.copy(p.data, d, s, s + 4); } });
  fs.writeFileSync(path.join(OUT, name), PNG.sync.write(p)); };
await sheet("vitrine-montures-tq.png", types.map((t) => img[t + "|tq"]));
await sheet("vitrine-montures-profil.png", types.map((t) => img[t + "|profil"]));
const fxl = []; for (const t of types) fxl.push(dec(await pg.evaluate((t) => __mont.fx(t, null), t)));
await sheet("fx-montures.png", fxl);
const fxv = []; res.fxVariants = []; for (const t of types) for (const v of await pg.evaluate((t) => __mont.variants(t), t)) { fxv.push(dec(await pg.evaluate(([t, v]) => __mont.fx(t, v), [t, v]))); res.fxVariants.push(t + ":" + v); }
await sheet("fx-montures-variantes.png", fxv);
/* distinction des effets : pixel-diff pairwise des planches fx (indicatif) */
res.FXD = []; for (let i = 0; i < types.length; i++) for (let j = i + 1; j < types.length; j++) res.FXD.push({ a: types[i], b: types[j], D: +Dab(fxl[i], fxl[j])[0].toFixed(3) });
res.FXD.sort((x, y) => x.D - y.D);
res.E1 = errs; if (errs.length) fail("E1 " + errs.join(" | "));
await b.close();
res.types = types;
fs.writeFileSync(path.join(OUT, "scores.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ fails: res.fails, P1low: res.P1.slice(0, 8), P3: res.P3, P4: res.P4, FXlow: res.FXD.slice(0, 5), E1: errs.length }, null, 0));
process.exit(res.fails.length ? 1 : 0);
