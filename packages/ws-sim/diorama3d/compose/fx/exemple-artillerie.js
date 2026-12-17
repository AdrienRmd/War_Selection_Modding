/* compose/fx/exemple-artillerie.js — EXEMPLE (lane A) pour la lane C. */
DIO.fx({
  family: "artillerie",
  exemple: true,
  fx: {
    "art.cannon": {
      cls: "ball",
      proj: { shape: "sphere", len: 0.21, color: "dark", arc: 1.4, slow: 0.7, y0: 1.05, stay: true, bounce: 1, dust: 0.75 },
      muzzle: { flash: 0.9, smoke: 6, size: 1.0, life: 2.2, drift: [0, 0.2, 0.3], prims: [{ p: "recoil", d: -0.6, ms: 150, target: "body" }] },
      impact: [{ p: "dust", n: 8, size: 0.6, rise: 0.8 }],
      melee: [{ p: "dust", n: 6, size: 0.4 }],
    },
  },
});
