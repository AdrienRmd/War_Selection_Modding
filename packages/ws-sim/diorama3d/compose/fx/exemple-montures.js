/* compose/fx/exemple-montures.js — EXEMPLE (lane A) pour la lane B. */
DIO.fx({
  family: "montures",
  exemple: true,
  fx: {
    "mon.hussar": {
      cls: "charge",
      melee: [{ p: "dust", n: 50, size: 0.8, rise: 1.2 }, { p: "splinters", n: 18, color: "wood", speed: 4 }, { p: "ring", r: 4, color: "stone" }, { p: "shake", v: [8.5, 520] }],
    },
  },
});
