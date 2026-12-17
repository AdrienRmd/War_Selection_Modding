/* compose/fx/infanterie.js — lane A — effets d'attaque des types inf.*
   Données seulement (classes §2.0, primitives §3.4, jetons §3.5). */
DIO.fx({
  family: "infanterie",
  fx: {
    "inf.stone": {
      cls: "melee",
      proj: { shape: "pellet", len: 0.06, color: "stone", arc: 3, slow: 0.7, y0: 2.2, stay: true, perShot: 1 },
      impact: [{ p: "dust", n: 4, size: 0.25, rise: 0.3 }],
      melee: [{ p: "dust", n: 10, size: 0.35, rise: 0.6, color: "stone" }],
    },
    "inf.sword": {
      cls: "melee",
      melee: [{ p: "sparks", n: 14, dir: "fan", speed: 3, up: 1.2 }, { p: "flash", scale: 0.5 }],
    },
    "inf.spear": {
      cls: "melee",
      melee: [{ p: "sparks", n: 8, dir: "fwd", speed: 4, lat: 0.4 }, { p: "dust", n: 6, size: 0.35 }],
    },
    "inf.ashigaru": {
      cls: "pikes",
      melee: [{ p: "splinters", n: 12, color: "wood", rise: 1.0 }, { p: "dust", n: 8, size: 0.3, rise: 0.25 }],
    },
    "inf.samurai": {
      cls: "melee",
      melee: [{ p: "slash", d: 1.4, color: "bone", life: 0.15, axis: "h" }, { p: "sparks", n: 6, dir: "fan", speed: 2.5 }],
    },
    "inf.pike": {
      cls: "pikes",
      melee: [{ p: "splinters", n: 24, color: "wood", back: true, speed: 3.5 }, { p: "shake", v: [2.2, 220] }, { p: "ring", r: 3, color: "wood", wall: true, life: 0.5 }],
    },
    "inf.halberd": {
      cls: "melee",
      melee: [{ p: "sparks", n: 10, dir: "down", speed: 2 }, { p: "dust", n: 8, size: 0.4 }],
    },
    "inf.shock": {
      cls: "melee",
      melee: [{ p: "sparks", n: 18, dir: "fan", speed: 3.5 }, { p: "dust", n: 14, size: 0.5, rise: 0.9 }, { p: "shake", v: [1.2, 140] }],
    },
    "inf.janissary": {
      cls: "melee",
      melee: [{ p: "slash", d: 0.9, color: "steel", life: 0.15, axis: "h" }, { p: "sparks", n: 8, dir: "fan", speed: 2.5 }],
    },
    "inf.archer": {
      cls: "volley",
      proj: { shape: "shaft", len: 0.8, thick: 0.022, color: "arrow", arc: 6, slow: 1, y0: 1.6, stay: true, perShot: 1 },
      impact: [{ p: "dust", n: 2, size: 0.25, rise: 0.2 }],
      melee: [{ p: "dust", n: 6, size: 0.3 }, { p: "sparks", n: 4, dir: "fan", speed: 2 }],
    },
    "inf.longbow": {
      cls: "volley",
      proj: { shape: "shaft", len: 0.95, thick: 0.024, color: "arrow", arc: 11, slow: 1.25, y0: 1.7, stay: true, perShot: 1, launchWindow: 0.06 },
      impact: [{ p: "dust", n: 3, size: 0.25, rise: 0.2 }],
      melee: [{ p: "dust", n: 6, size: 0.3 }, { p: "sparks", n: 3, dir: "fan", speed: 2 }],
    },
    "inf.crossbow": {
      cls: "flat",
      proj: { shape: "shaft", len: 0.6, thick: 0.03, color: "bolt", arc: 3.2, slow: 0.85, y0: 1.35, stay: true, perShot: 1 },
      impact: [{ p: "dust", n: 2, size: 0.2, rise: 0.15 }, { p: "splinters", n: 2, color: "wood", speed: 1.5 }],
      melee: [{ p: "dust", n: 5, size: 0.3 }, { p: "sparks", n: 4, dir: "fwd", speed: 2 }],
    },
    "inf.musket": {
      cls: "musket",
      proj: { shape: "tracer", len: 0.55, thick: 0.018, color: "tracer", arc: 1.2, slow: 0.6, y0: 1.5, perShot: 1 },
      muzzle: { flash: 0.6, smoke: 6, size: 0.9, life: 2.0, drift: [0, 0.15, 0.45] },
      impact: [{ p: "dust", n: 3, size: 0.3, rise: 0.3 }],
      melee: [{ p: "dust", n: 7, size: 0.35 }, { p: "sparks", n: 5, dir: "fwd", speed: 2.5 }],
    },
    "inf.grenadier": {
      cls: "grenade",
      proj: { shape: "sphere", len: 0.15, color: "dark", arc: 4.5, slow: 1, y0: 2.2, trail: "spark", perShot: 1 },
      impact: [{ p: "boom", scale: 0.45 }, { p: "dust", n: 10, size: 0.45, rise: 1.2 }, { p: "crater", r: 0.5 }],
      melee: [{ p: "dust", n: 8, size: 0.35 }, { p: "sparks", n: 5, dir: "fan", speed: 2 }],
    },
    "inf.melee5": {
      cls: "melee",
      melee: [{ p: "dust", n: 12, size: 0.4, shape: "trail" }, { p: "sparks", n: 6, dir: "fwd", speed: 3.5 }, { p: "lunge", d: 0.4, ms: 200, ranks: 3 }],
    },
    "inf.rifle": {
      cls: "rifle",
      proj: { shape: "tracer", len: 0.4, thick: 0.012, color: "tracer", arc: 0.3, slow: 0.35, y0: 1.5, perShot: 1 },
      muzzle: { flash: 0.35 },
      impact: [{ p: "dust", n: 2, size: 0.18, rise: 0.7 }],
      melee: [{ p: "dust", n: 6, size: 0.3 }, { p: "sparks", n: 6, dir: "fwd", speed: 3 }],
    },
    "inf.sniper": {
      cls: "rifle",
      proj: { shape: "tracer", len: 1.2, thick: 0.015, color: "tracer", arc: 0, slow: 0.3, y0: 0.35, perShot: 1 },
      muzzle: { flash: 0.3 },
      impact: [{ p: "dust", n: 6, size: 0.3, rise: 1.2 }],
      melee: [{ p: "dust", n: 4, size: 0.25 }],
    },
    "inf.smg": {
      cls: "burst",
      proj: { shape: "tracer", len: 0.3, thick: 0.012, color: "tracer", arc: 0.2, slow: 0.4, y0: 1.35, perShot: 4, gap: 0.05, spread: 1.5 },
      muzzle: { flash: 0.25, each: true },
      impact: [{ p: "dust", n: 1, size: 0.18, rise: 0.4 }],
      melee: [{ p: "dust", n: 6, size: 0.3 }, { p: "sparks", n: 7, dir: "fan", speed: 2.5 }],
    },
    "inf.mg": {
      cls: "burst",
      proj: { shape: "tracer", len: 0.5, thick: 0.014, color: "tracer", arc: 0.2, slow: 0.4, y0: 0.6, perShot: 8, gap: 0.04, spread: 3 },
      muzzle: { flash: 0.3, each: true },
      impact: [{ p: "dust", n: 1, size: 0.2, rise: 0.3, shape: "trail" }],
      melee: [{ p: "dust", n: 5, size: 0.3 }, { p: "sparks", n: 3, dir: "fan", speed: 2 }],
    },
    "inf.antitank": {
      cls: "flat",
      proj: { shape: "tracer", len: 0.7, thick: 0.04, color: "tracer", arc: 0.4, slow: 0.4, y0: 0.35, perShot: 1 },
      muzzle: { flash: 0.7, prims: [{ p: "dust", n: 6, size: 0.5, rise: 0.3, at: "from" }] },
      impact: [{ p: "dust", n: 5, size: 0.35, rise: 0.8 }, { p: "sparks", n: 6, dir: "fan", speed: 3 }],
      melee: [{ p: "dust", n: 4, size: 0.3 }, { p: "sparks", n: 2, dir: "fan", speed: 2 }],
    },
    "inf.flame": {
      cls: "stream",
      proj: { shape: "none", len: 0.1, color: "fire", arc: 0.5, slow: 0.5, y0: 1.0, perShot: 1 },
      muzzle: { prims: [{ p: "stream", len: 8, n: 20, life: 0.9, k: [0.15, 0.7] }] },
      impact: [{ p: "fire", n: 8, size: 0.5, life: 1.5 }, { p: "smoke", n: 4, size: 0.9, life: 2 }],
      melee: [{ p: "fire", n: 10, size: 0.5, life: 1.2 }, { p: "smoke", n: 3, size: 0.8, life: 1.6 }],
    },
    "inf.handram": {
      cls: "ram",
      melee: [{ p: "splinters", n: 16, color: "wood", speed: 3 }, { p: "dust", n: 10, size: 0.45 }, { p: "shake", v: [0.8, 120] }, { p: "recoil", d: -0.5, ms: 250, target: "body" }],
    },
  },
  variants: {
    "inf.stone:fronde": { cls: "pellet" },
    "inf.crossbow:repetition": { proj: { perShot: 3, gap: 0.07, len: 0.4, arc: 2.4 } },
    "inf.mg:leger": { proj: { perShot: 5, y0: 0.35 } },
    "inf.antitank:faust": {
      proj: { shape: "shell", len: 0.3, thick: 0.1, color: "dark", arc: 2, slow: 0.6, y0: 1.7, trail: "smoke", boom: 0.5, crater: 0.6 },
      muzzle: { flash: 0.5, prims: [{ p: "smoke", n: 5, size: 0.8, life: 1.6, drift: [0, 0.2, 0], at: "from" }] },
      impact: [{ p: "boom", scale: 0.5 }, { p: "dust", n: 6, size: 0.4, rise: 1 }],
    },
    "inf.flame:armure": { muzzle: { prims: [{ p: "stream", len: 8, n: 24, life: 1.0, k: [0.18, 0.8] }] } },
  },
});
