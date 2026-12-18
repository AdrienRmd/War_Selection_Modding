/* compose/details/artillerie.js — m31 — PETITS DÉTAILS des types art.*
   Même contrat que details/infanterie.js (slots existants seulement).
   Priorité aux pièces les plus jouées : canons (rayons de roues, frettes,
   boulets, tonnelet de poudre, seau), catapulte/onagre (pierres, cordages),
   baliste (râtelier de carreaux), obusiers/canons modernes (obus debout,
   caisse marquée), chars (trappe, antenne, outils, bidons, maillons). */
DIO.details((() => {
  const PI = Math.PI;
  /* Frette (anneau) autour d'un fût : culasse (px, py), pente a, distance d. */
  const band = (o, K, slot, r, px, py, a, d, z = 0, h = 0.07) => o[slot].push(K.cyl(r, r, h, px + Math.cos(a) * d, py + Math.sin(a) * d, z, 0, 0, -PI / 2 + a, 10));
  /* Tonnelet de poudre (bois + 2 cercles d'acier). */
  const keg = (o, K, x, z, r = 0.2) => { o.wood.push(K.cyl(r, r, r * 2.1, x, r * 1.05, z, 0, 0, 0, 8)); for (const y of [0.35, 1.75]) o.steel.push(K.cyl(r * 1.04, r * 1.04, 0.04, x, r * y, z, 0, 0, 0, 8)); };
  /* Obus debout (n), en rang le long de z. */
  const shells = (o, K, x, z, n = 3, r = 0.08) => { for (let i = 0; i < n; i++) { o.steel.push(K.cyl(r, r, 0.36, x, 0.18, z + i * r * 2.3, 0, 0, 0, 6)); o.dark.push(K.cone(r, 0.14, x, 0.43, z + i * r * 2.3)); } };
  /* Caisse de munitions avec bande de camp. */
  const crate = (o, K, x, z, w = 0.7, ry = 0) => { o.wood.push(K.box(w, 0.36, 0.45, x, 0.18, z, 0, ry, 0)); o.camp.push(K.box(w + 0.02, 0.08, 0.47, x, 0.26, z, 0, ry, 0)); };
  /* Char : trappe de tourelle, antenne, coffre d'outils sur garde-boue, bidons arrière. */
  const tankKit = (o, K, p) => {
    o.steel.push(K.cyl(0.22, 0.22, 0.07, p.hx, p.hy, p.hz, 0, 0, 0, 8));
    K.rod(o.dark, p.ax, p.ay, p.az, p.ax - 0.35, p.ay + 1.5, p.az, 0.025);
    if (p.fy) { o.hide.push(K.box(0.7, 0.18, 0.28, p.fx, p.fy + 0.09, p.fz)); o.wood.push(K.box(0.9, 0.05, 0.08, p.fx + 0.2, p.fy + 0.03, -p.fz)); o.steel.push(K.box(0.3, 0.04, 0.12, p.fx + 0.75, p.fy + 0.03, -p.fz)); }
    if (p.rx) for (const z of [0.25, -0.05]) o.dark.push(K.box(0.14, 0.4, 0.26, p.rx, p.ry + 0.2, z));
  };

  return {
    family: "artillerie",
    details: {
      "art.cannon"(o, K) { // rayons, frettes + bourrelet de bouche, pile de boulets, tonnelet, seau
        for (const z of [0.58, -0.58]) K.spokes(o.dark, 0.62, 0, z, 0.12, 8, 0.62, 0.045);
        for (const [d, r] of [[0.25, 0.235], [1.05, 0.21], [2.12, 0.185]]) band(o, K, "steel", r, -0.55, 0.95, 0.07, d);
        K.pile(o.dark, 0.11, 0.95, -1.15);
        keg(o, K, -1.0, 1.35);
        o.dark.push(K.cyl(0.13, 0.11, 0.24, 0.85, 0.12, 1.2, 0, 0, 0, 8));
      },
      "art.handcannon"(o, K) { // mèche (bouts de corde), petite pile de balles
        o.hide.push(K.cyl(0.08, 0.08, 0.1, -0.15, 0.9, -0.33, PI / 2, 0, 0, 8));
        K.pile(o.dark, 0.06, -1.9, 0.55);
      },
      "art.bombard"(o, K) { // boulets de pierre, refouloir couché, coin de pointage ferré
        K.pile(o.grey, 0.24, 1.2, 1.25);
        o.wood.push(K.cyl(0.035, 0.035, 2.4, -0.2, 0.06, -1.1, 0, 0, PI / 2, 4));
        o.dark.push(K.cyl(0.12, 0.12, 0.18, 1.05, 0.06, -1.1, 0, 0, PI / 2, 8));
        o.steel.push(K.box(0.5, 0.06, 1.12, -0.9, 0.44, 0));
      },
      "art.catapult"(o, K) { // rayons de roues, cordages du treuil + de l'axe, pierres, panier
        for (const x of [0.95, -0.95]) for (const z of [0.78, -0.78]) K.spokes(o.wood, 0.48, x, z, 0.14, 6, 0.48, 0.05);
        o.hide.push(K.cyl(0.13, 0.13, 0.5, 0.25, 2.1, 0, PI / 2, 0, 0, 8));
        o.bone.push(K.cyl(0.17, 0.17, 0.9, -1.6, 0.85, 0, PI / 2, 0, 0, 8));
        o.steel.push(K.box(0.66, 0.06, 0.76, 1.62, 2.4, 0), K.box(0.66, 0.06, 0.76, 1.62, 2.7, 0));
        K.pile(o.grey, 0.17, -1.0, 1.35);
        o.hide.push(K.cyl(0.2, 0.16, 0.28, 0.4, 0.14, 1.35, 0, 0, 0, 8));
      },
      "art.onager"(o, K) { // pierres, cordes de l'écheveau, coin de calage
        K.pile(o.grey, 0.15, 1.6, 0.95);
        for (const z of [0.3, -0.3]) o.bone.push(K.cyl(0.26, 0.26, 0.08, -0.55, 0.38, z, PI / 2, 0, 0, 8));
        o.wood.push(K.box(0.3, 0.12, 0.3, -1.4, 0.06, 0.9, 0, 0.4, 0));
      },
      "art.ballista"(o, K) { // rayons, râtelier de carreaux (caisse + 4 fers), treuil
        for (const x of [0.8, -0.8]) for (const z of [0.6, -0.6]) K.spokes(o.wood, 0.42, x, z, 0.14, 6, 0.42, 0.045);
        o.wood.push(K.box(0.9, 0.3, 0.4, -0.6, 0.15, 1.15));
        for (let i = 0; i < 4; i++) o.steel.push(K.cyl(0.03, 0.03, 1.3, -0.6, 0.45, 1.02 + i * 0.09, 0, 0, PI / 2 - 0.1, 4));
        o.dark.push(K.cyl(0.1, 0.1, 0.7, -1.05, 1.58, 0, PI / 2, 0, 0, 8));
      },
      "art.springald"(o, K) { o.wood.push(K.box(0.8, 0.25, 0.35, -1.2, 0.13, 0.9)); for (let i = 0; i < 3; i++) o.steel.push(K.cyl(0.03, 0.03, 1.0, -1.2, 0.35, 0.8 + i * 0.1, 0, 0, PI / 2, 4)); },
      "art.mortar"(o, K) { keg(o, K, -1.2, -0.95, 0.22); o.steel.push(K.box(1.52, 0.06, 1.17, 0, 0.42, 0)); },
      "art.howitzer"(o, K) { // obus debout, caisse marquée, viseur, rayons d'acier
        for (const z of [0.72, -0.72]) K.spokes(o.steel, 0.62, 0, z, 0.16, 8, 0.62, 0.05);
        shells(o, K, -1.2, -1.6);
        crate(o, K, -2.8, 1.0);
        o.dark.push(K.box(0.2, 0.16, 0.08, 0.2, 1.75, 0.45));
      },
      "art.fieldgun"(o, K, v) { // obus debout, viseur, rayons d'acier, bande de camp du caisson
        const r = v === "leger" ? 0.44 : 0.55, zw = v === "leger" ? 0.5 : 0.62;
        for (const z of [zw, -zw]) K.spokes(o.steel, r, 0, z, 0.12, 8, r, 0.045);
        shells(o, K, -1.0, -1.7, 3, 0.07);
        if (v !== "leger") o.camp.push(K.box(0.92, 0.08, 0.62, -2.6, 0.52, 0.9));
        o.dark.push(K.box(0.18, 0.14, 0.07, 0.2, v === "leger" ? 1.2 : 1.5, 0.4));
      },
      "art.lightmortar"(o, K) { shells(o, K, -0.4, -0.45, 2, 0.06); },
      "art.volleygun"(o, K) { for (const z of [0.68, -0.68]) K.spokes(o.dark, 0.55, -0.2, z, 0.12, 8, 0.55, 0.045); crate(o, K, -1.9, 0.9, 0.5); },
      "art.bertha"(o, K) { shells(o, K, -2.6, 1.6, 3, 0.16); crate(o, K, -3.0, -1.5, 0.9, 0.3); },
      "art.tankmed"(o, K, v) {
        if (v === "amphibie") return tankKit(o, K, { hx: -0.2, hy: 1.68, hz: 0.15, ax: -0.4, ay: 1.65, az: -0.35 });
        tankKit(o, K, { hx: -0.6, hy: 1.93, hz: 0.3, ax: -0.9, ay: 1.9, az: -0.5, fx: -0.9, fy: 0.75, fz: 0.78, rx: -1.82, ry: 0.85 });
        for (let i = 0; i < 3; i++) o.dark.push(K.box(0.3, 0.05, 0.42, 1.25 + i * 0.12, 1.0 + i * 0.16, 0.45, 0, 0, -(PI / 2 - 0.9)));
        o.bone.push(K.cyl(0.07, 0.07, 0.08, 2.1, 0.95, 0.6, 0, 0, PI / 2, 8));
      },
      "art.tankheavy"(o, K, v) {
        if (v === "churchill") return tankKit(o, K, { hx: -0.1, hy: 2.42, hz: 0.2, ax: -0.3, ay: 2.38, az: -0.35, rx: -1.92, ry: 0.7 });
        tankKit(o, K, { hx: -0.8, hy: 2.23, hz: 0.35, ax: -1.0, ay: 2.2, az: -0.5, fx: -1.0, fy: 1.5, fz: 0.8, rx: -2.16, ry: 0.9 });
      },
      "art.tanklight"(o, K, v) {
        if (v === "tankette" || v === "aa") return;
        o.steel.push(K.cyl(0.18, 0.18, 0.06, -0.3, 2.4, 0, 0, 0, 0, 8)); // champignon de tourelle
        o.wood.push(K.box(1.0, 0.06, 0.1, 0, 1.63, 0.38)); // pelle-pioche
      },
      "art.tank1"(o, K, v) { if (!v) for (const z of [0.6, -0.6]) o.wood.push(K.box(0.24, 0.24, 0.4, -0.6, 1.78, z * 0.5)); }, // fascines du toit
      "art.wheeled"(o, K, v) { if (!v) K.rod(o.dark, -0.5, 1.3, -0.5, -0.8, 2.9, -0.5, 0.025); else if (v === "apc") K.rod(o.dark, -1.2, 1.85, -0.5, -1.5, 3.3, -0.5, 0.025); },
    },
  };
})());
