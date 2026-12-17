/* compose/fx/montures.js — lane B — effets d'attaque des types mon.* (diorama-v4)
 * Fragment de script : une seule instruction DIO.fx({...}). Couleurs = JETONS §3.5 uniquement.
 * Primitives §3.4 ; P2 (recoil, lunge, gas) = no-op déclarés côté moteur.
 * Écarts au contrat (signalés au rapport) :
 *  - variantes à classe différente dans la spec (elephant5:mitrailleuse = burst, camel:grenade/mitrailleuse,
 *    moto:sidecar_lg = grenade) : la règle « même cls » prime → la variante garde la classe du type et
 *    n'en change que les paramètres de tir (forme, arc, cadence, impact) ;
 *  - mon.elephant archers/fusils : rôle moteur = melee → pas de `proj` (le contrat l'interdit), volée non jouée ;
 *  - `launchSpread: "front"` (archer monté) : clé additionnelle, ignorée tant que le moteur ne la lit pas ;
 *  - mon.saber + sparks ×4, mon.hussar + sparks ×12 : sans eux, leurs signatures P1 seraient
 *    celles de mon.samurai et de mon.knight (même liste de primitives).
 */
DIO.fx({
  family: "montures",
  fx: {
    "mon.rider": {
      cls: "charge",
      roll: [{ p: "dust", n: 2, size: 0.4, back: 0.9, len: 1.6, rate: 1.8 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 20, size: 0.5, rise: 0.8, shape: "trail", life: 1.4 }, { p: "sparks", n: 6, speed: 2.5, dir: "fan" }],
    },
    "mon.horsearcher": {
      cls: "volley",
      roll: [{ p: "dust", n: 2, size: 0.4, back: 0.9, len: 1.8, rate: 1.9 }],
      proj: { shape: "shaft", len: 0.75, thick: 0.02, color: "arrow", arc: 4, slow: 0.9, y0: 2.3, stay: true, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, launchWindow: 0.22, launchSpread: "front" },
      muzzle: null,
      impact: [{ p: "dust", n: 2, size: 0.25 }],
      melee: [{ p: "dust", n: 12, size: 0.45, shape: "trail" }, { p: "sparks", n: 3, dir: "fan" }],
    },
    "mon.knight": {
      cls: "charge",
      roll: [{ p: "dust", n: 3, size: 0.55, back: 1.0, len: 2.2, rate: 1.6 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 40, size: 0.8, rise: 1.2, shape: "ring" }, { p: "splinters", n: 10, color: "wood", speed: 4 }, { p: "ring", r: 3, color: "choc" }, { p: "shake", v: [7.5, 480] }],
    },
    "mon.sipahi": {
      cls: "charge",
      roll: [{ p: "dust", n: 2, size: 0.45, back: 1.0, len: 2.0, rate: 1.8 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 24, size: 0.6 }, { p: "slash", d: 1.2, color: "steel", axis: "h" }, { p: "slash", d: 1.2, color: "steel", axis: "h", dt: 0.12 }, { p: "shake", v: [3, 260] }],
    },
    "mon.samurai": {
      cls: "charge",
      roll: [{ p: "dust", n: 2, size: 0.45, back: 1.0, len: 1.8, rate: 1.7 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 22, size: 0.6 }, { p: "slash", d: 1.6, color: "bone", axis: "v" }, { p: "shake", v: [3.5, 300] }],
    },
    "mon.cuirassier": {
      cls: "charge",
      roll: [{ p: "dust", n: 3, size: 0.5, back: 1.0, len: 2.2, rate: 1.6 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "flash", scale: 0.5, dt: -0.25, at: "from" }, { p: "smoke", n: 3, size: 0.6, life: 1.5, dt: -0.25, at: "from" }, { p: "dust", n: 30, size: 0.7 }, { p: "sparks", n: 10, dir: "fan" }, { p: "shake", v: [6, 420] }],
    },
    "mon.hussar": {
      cls: "charge",
      roll: [{ p: "dust", n: 3, size: 0.6, back: 1.0, len: 2.6, rate: 1.6 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 50, size: 0.85, rise: 1.4, shape: "ring" }, { p: "splinters", n: 18, color: "wood", speed: 5 }, { p: "ring", r: 4, color: "choc" }, { p: "sparks", n: 12, dir: "fwd", speed: 4 }, { p: "shake", v: [8.5, 520] }],
    },
    "mon.saber": {
      cls: "charge",
      roll: [{ p: "dust", n: 2, size: 0.45, back: 1.0, len: 2.0, rate: 1.8, color: "bone" }],
      muzzle: null,
      impact: [],
      melee: [{ p: "dust", n: 26, size: 0.5, color: "bone" }, { p: "slash", d: 1.0, color: "steel", axis: "h" }, { p: "sparks", n: 4, dir: "fan" }, { p: "shake", v: [2.5, 200] }],
    },
    "mon.dragoon": {
      cls: "musket",
      roll: [{ p: "dust", n: 2, size: 0.4, back: 0.9, len: 1.8, rate: 1.6 }],
      proj: { shape: "sphere", len: 0.1, thick: 0.05, color: "dark", arc: 1.4, slow: 0.65, y0: 2.2, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, launchWindow: 0.22 },
      muzzle: { flash: 0.5, smoke: 4, size: 0.7, life: 1.6, drift: [-0.6, 0, 0] },
      impact: [{ p: "dust", n: 3, size: 0.3 }],
      melee: [{ p: "dust", n: 14, size: 0.5 }, { p: "sparks", n: 5, dir: "fan" }, { p: "smoke", n: 2, size: 0.5, life: 1.0 }],
    },
    "mon.carbine": {
      cls: "rifle",
      roll: [{ p: "dust", n: 2, size: 0.4, back: 0.9, len: 1.8, rate: 1.7 }],
      proj: { shape: "tracer", len: 0.4, thick: 0.012, color: "tracer", arc: 0.4, slow: 0.4, y0: 2.2, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, launchWindow: 0.22 },
      muzzle: { flash: 0.35, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] },
      impact: [{ p: "dust", n: 2, size: 0.2 }],
      melee: [{ p: "dust", n: 18, size: 0.5, shape: "trail" }, { p: "ring", r: 1.5, color: "stone" }],
    },
    "mon.elephant": {
      cls: "trample",
      roll: [{ p: "dust", n: 3, size: 0.8, back: 1.8, len: 2.0, rate: 0.9, rise: 0.4 }],
      muzzle: null,
      impact: [],
      melee: [{ p: "ring", r: 5, color: "stone", life: 0.6 }, { p: "dust", n: 30, size: 0.9, rise: 2.0, shape: "col" }, { p: "shake", v: [5, 600], hz: 3.2 }],
    },
    "mon.elephant5": {
      cls: "mortar",
      roll: [{ p: "dust", n: 3, size: 0.8, back: 1.8, len: 2.0, rate: 0.9, rise: 0.4 }],
      proj: { shape: "shell", len: 0.35, thick: 0.14, color: "dark", arc: 26, slow: 1.6, y0: 4.0, stay: false, spin: 0, wobble: 0, bounce: 0, trail: "smoke", perShot: 1, gap: 0, spread: 0, launchWindow: 0.22 },
      muzzle: { flash: 0.7, smoke: 3, size: 0.8, life: 1.5, drift: [0, 0.3, 0] },
      impact: [{ p: "boom", scale: 0.8 }, { p: "crater", r: 1.0 }, { p: "dust", n: 8, size: 0.6 }],
      melee: [{ p: "ring", r: 3.5, color: "stone" }, { p: "dust", n: 20, size: 0.8 }, { p: "splinters", n: 6, color: "wood" }],
    },
    "mon.camel": {
      cls: "canister",
      roll: [{ p: "dust", n: 2, size: 0.45, back: 1.0, len: 1.8, rate: 1.4, color: "bone" }],
      proj: { shape: "pellet", len: 0.06, thick: 0.06, color: "stone", arc: 1, slow: 0.5, y0: 2.8, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 10, gap: 0, spread: 2.5, launchWindow: 0.22 },
      muzzle: { flash: 0.6, smoke: 5, size: 0.8, life: 2.0, drift: [0, 0, 0.3] },
      impact: [{ p: "dust", n: 1, size: 0.2 }],
      melee: [{ p: "dust", n: 10, size: 0.5 }, { p: "sparks", n: 4, dir: "fwd" }, { p: "smoke", n: 2, size: 0.6, life: 1.2 }],
    },
    "mon.tachanka": {
      cls: "burst",
      roll: [{ p: "dust", n: 4, size: 0.5, back: 1.6, len: 3.0, rate: 1.8 }],
      proj: { shape: "tracer", len: 0.45, thick: 0.014, color: "tracer", arc: 0.2, slow: 0.4, y0: 1.6, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 6, gap: 0.045, spread: 2.5, launchWindow: 0.22, rear: true },
      muzzle: { flash: 0.3, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] },
      impact: [{ p: "dust", n: 1, size: 0.2 }, { p: "sparks", n: 1, dir: "fan" }],
      melee: [{ p: "dust", n: 10, size: 0.45, shape: "trail", at: "from" }, { p: "splinters", n: 4, color: "wood" }],
    },
    "mon.moto": {
      cls: "rifle",
      roll: [{ p: "dust", n: 3, size: 0.35, back: 1.0, len: 2.4, rate: 2.2, color: "bone" }, { p: "smoke", n: 1, size: 0.22, y: 0.45, back: 0.9, len: 1.0, rise: 0.5, alpha: 0.3 }],
      proj: { shape: "tracer", len: 0.35, thick: 0.012, color: "tracer", arc: 0.3, slow: 0.3, y0: 1.5, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 2, gap: 0.1, spread: 0.8, launchWindow: 0.22 },
      muzzle: { flash: 0.3, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] },
      impact: [{ p: "dust", n: 2, size: 0.2 }],
      melee: [{ p: "dust", n: 6, size: 0.4, shape: "trail", color: "bone", at: "from" }, { p: "sparks", n: 2, dir: "fwd" }],
    },
  },
  variants: {
    "mon.horsearcher:arbalete": { proj: { color: "bolt", len: 0.55, thick: 0.03, arc: 2.6 } },
    "mon.knight:leger": { melee: [{ p: "dust", n: 28, size: 0.7, shape: "ring" }, { p: "splinters", n: 6, color: "wood" }, { p: "ring", r: 2.4, color: "choc" }, { p: "shake", v: [5.5, 380] }] },
    "mon.elephant:belier": { melee: [{ p: "ring", r: 5, color: "stone" }, { p: "dust", n: 30, size: 0.9, rise: 2.0 }, { p: "splinters", n: 12, color: "wood" }, { p: "shake", v: [5, 600], hz: 3.2 }] },
    "mon.elephant5:mitrailleuse": { proj: { shape: "tracer", len: 0.45, thick: 0.014, color: "tracer", arc: 0.3, slow: 0.4, y0: 4.2, trail: null, perShot: 6, gap: 0.05, spread: 2.0 }, muzzle: { flash: 0.3, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] }, impact: [{ p: "dust", n: 1, size: 0.2 }] },
    "mon.camel:grenade": { proj: { shape: "sphere", len: 0.15, thick: 0.15, color: "dark", arc: 6, slow: 1.0, trail: "spark", perShot: 1, spread: 0 }, impact: [{ p: "boom", scale: 0.4 }, { p: "dust", n: 6, size: 0.4 }] },
    "mon.camel:mitrailleuse": { proj: { shape: "tracer", len: 0.45, thick: 0.014, color: "tracer", arc: 0.2, slow: 0.4, y0: 2.6, perShot: 6, gap: 0.05, spread: 2.0 }, muzzle: { flash: 0.3, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] } },
    "mon.moto:sidecar_ac": { proj: { len: 0.7, thick: 0.04, arc: 0.4, perShot: 1, gap: 0, spread: 0 }, muzzle: { flash: 0.5, smoke: 0, size: 0, life: 0, drift: [0, 0, 0] }, impact: [{ p: "dust", n: 6, size: 0.4 }] },
    "mon.moto:sidecar_lg": { proj: { shape: "sphere", len: 0.15, thick: 0.15, color: "dark", arc: 5, slow: 1.0, perShot: 1, gap: 0, spread: 0 }, impact: [{ p: "boom", scale: 0.4 }, { p: "dust", n: 4, size: 0.3 }] },
  },
});
