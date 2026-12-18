/* compose/details/montures.js — m31 — PETITS DÉTAILS des types mon.*
   Même contrat que details/infanterie.js (slots existants seulement).
   Cheval de base (K.horse / steed) : corps 1,75 × 0,7 × 0,62 à y 1,25·s,
   encolure inclinée, tête à (1,2 ; 1,96)·s, selle à 1,57·s ; le cavalier
   (K.man rider) n'a PAS de jambes : on les ajoute (cuisse + botte +
   étrier), avec rênes, sabots, crinière, paquetage — c'est ce qui fait
   lire « cavalier en selle » au lieu de « buste posé sur un cheval ». */
DIO.details((() => {
  const PI = Math.PI;
  /* Harnachement commun : s = échelle du cheval, mane = slot de crinière,
     legs = slot des jambes (null : déjà présentes), y0 = assise du cavalier. */
  const tack = (o, K, s, p = {}) => {
    const mane = p.mane || "dark", legs = p.legs === undefined ? "dark" : p.legs;
    for (const [x, z] of [[0.66, 0.2], [0.66, -0.2], [-0.66, 0.2], [-0.66, -0.2]]) o.dark.push(K.box(0.19 * s, 0.13 * s, 0.19 * s, x * s, 0.065 * s, z * s)); // sabots
    K.rod(o[mane], 0.53 * s, 1.56 * s, 0, 0.9 * s, 2.08 * s, 0, 0.09 * s, 0.07 * s); // crinière
    o.dark.push(K.box(0.08 * s, 0.3 * s, 0.32 * s, 1.36 * s, 1.92 * s, 0)); // muserolle
    const hy = p.handY || 1.57 * s + 0.3;
    for (const z of [0.15, -0.15]) K.rod(o.dark, 1.38 * s, 1.96 * s, z * s, 0.28, hy, z * 1.7, 0.03); // rênes
    if (legs) for (const z of [1, -1]) {
      const zs = z * (0.31 * s + 0.08);
      K.rod(o[legs], 0.02, 1.6 * s, z * 0.2, 0.3, 1.5 * s, zs, 0.17); // cuisse
      K.rod(o[p.boots || "dark"], 0.3, 1.5 * s, zs, 0.16, 0.98 * s, zs + z * 0.02, 0.15); // botte
      o.steel.push(K.box(0.2, 0.04, 0.12, 0.18, 0.92 * s, zs + z * 0.02)); // étrier
    }
    if (p.bags !== false) {
      for (const z of [1, -1]) o.hide.push(K.box(0.3 * s, 0.28 * s, 0.1 * s, -0.62 * s, 1.36 * s, z * 0.36 * s)); // fontes / sacoches
      o.grey.push(K.cyl(0.07 * s, 0.07 * s, 0.56 * s, -0.5 * s, 1.72 * s, 0, PI / 2, 0, 0, 6)); // couverture roulée
    }
  };
  /* Flamme (pennon) sous la pointe d'une lance : point d'attache (x, y, z), pente a. */
  const pennon = (o, K, x, y, z, a = 0, w = 0.5) => { o.camp.push(K.box(w, 0.13, 0.02, x, y - 0.07, z, 0, 0, a), K.box(w * 0.7, 0.1, 0.02, x - w * 0.12, y - 0.18, z, 0, 0, a)); };
  /* Pompons de camp sur le poitrail (sipahi, samouraï). */
  const tassels = (o, K, s, slot = "camp") => { for (const z of [0.2, 0, -0.2]) o[slot].push(K.ball(0.07 * s, 0.78 * s, 1.22 * s, z * s)); };

  return {
    family: "montures",
    details: {
      "mon.rider"(o, K) { tack(o, K, 0.82); },
      "mon.horsearcher"(o, K, v) { // + étui d'arc, empennages au carquois de hanche, pompon
        const s = 0.86;
        tack(o, K, s, { mane: "dark" });
        for (const [dx, dz] of [[-0.03, 0.02], [0.03, -0.02], [0, 0.05]]) o.bone.push(K.box(0.04, 0.14, 0.035, -0.72 + dx, 1.76, 0.49 + dz, 0.25, 0, 0.5));
        if (v !== "arbalete") o.hide.push(K.box(0.55, 0.26, 0.08, -0.42, 1.25, -0.42, 0, 0, 0.45));
        o.camp.push(K.ball(0.07, 1.0 * s, 2.0 * s, 0));
      },
      "mon.knight"(o, K, v) { // jambières d'acier, chanfrein, flamme de lance, bandes héraldiques
        tack(o, K, 1, { legs: "steel", boots: "steel", bags: v === "leger" });
        o.steel.push(K.box(0.52, 0.05, 0.22, 1.22, 2.11, 0, 0, 0, -0.35), K.cone(0.04, 0.2, 1.08, 2.24, 0, 0, 0, -0.35)); // chanfrein + pointe
        pennon(o, K, 2.05, 2.19, 0.4, 0.12);
        if (v !== "leger") for (const x of [-0.55, 0.4]) for (const z of [0.36, -0.36]) o.bone.push(K.box(0.14, 0.42, 0.02, x, 1.12, z));
      },
      "mon.sipahi"(o, K) { tack(o, K, 1, { mane: "bone" }); tassels(o, K, 1); o.camp.push(K.cyl(0.015, 0.05, 0.42, -0.1, 3.42, 0, 0, 0, 0.6, 4)); }, // crin au cimier
      "mon.samurai"(o, K, v) { // pompons de croupe (shirigai) de camp, crinière claire sur robe sombre
        const s = 0.9;
        tack(o, K, s, { mane: "bone" });
        for (const z of [0.3, -0.3]) for (const x of [-0.55, -0.25]) o.camp.push(K.ball(0.07 * s, x * s, 1.5 * s, z * s));
        if (v !== "ronin") tassels(o, K, s);
      },
      "mon.cuirassier"(o, K) { tack(o, K, 1, { legs: null }); plumeTop(o, K, -0.05, 3.0); },
      "mon.hussar"(o, K) { tack(o, K, 1, { mane: "dark", boots: "bone" }); o.dark.push(K.box(0.62, 0.05, 0.06, -0.1, 1.55, -0.46, 0, 0, 0.35)); }, // sabre au fourreau
      "mon.saber"(o, K, v) { tack(o, K, 0.88); if (v !== "age6") o.camp.push(K.box(0.2, 0.06, 0.2, 0, 1.57 * 0.88 - 0.62 + 2.17, 0)); }, // calot de camp du papakha
      "mon.dragoon"(o, K) { tack(o, K, 0.95); },
      "mon.carbine"(o, K, v) { // fanion de lance (2 bandes), sabretache
        tack(o, K, 0.95);
        o.hide.push(K.box(0.04, 0.3, 0.22, -0.05, 1.4, -0.42));
        if (v !== "garde") o.bone.push(K.box(0.45, 0.08, 0.025, 0.32, 1.57 * 0.95 - 0.62 + 3.62, 0.43, 0, 0, -0.25)); // fanion bicolore
      },
      "mon.elephant"(o, K, v) { // anneaux de chevilles, frontal de camp liseré, sangles, cloche, embouts de défenses, étendard
        for (const [x, z] of [[1.05, 0.55], [1.05, -0.55], [-1.05, 0.55], [-1.05, -0.55]]) o.steel.push(K.cyl(0.4, 0.4, 0.1, x, 0.3, z, 0, 0, 0, 8));
        if (v !== "armure") {
          o.camp.push(K.box(0.06, 0.62, 0.72, 2.27, 3.08, 0));
          o.bone.push(K.box(0.07, 0.06, 0.74, 2.28, 2.78, 0), K.box(0.07, 0.06, 0.74, 2.28, 3.38, 0));
          for (const x of [0.3, -0.9]) o.dark.push(K.box(0.1, 1.84, 1.74, x, 2.5, 0)); // sangles du bât
        }
        o.bone.push(K.box(1.72, 0.05, 0.04, -0.2, 3.4, 0.96), K.box(1.72, 0.05, 0.04, -0.2, 3.4, -0.96)); // liseré du tapis
        o.steel.push(K.ball(0.13, 1.95, 2.18, 0)); // cloche
        for (const z of [0.3, -0.3]) o.steel.push(K.cone(0.05, 0.16, 3.05, 2.42, z, 0, 0, -1.15)); // embouts de défenses
        o.wood.push(K.cyl(0.035, 0.035, 1.3, -0.95, 5.8, 0, 0, 0, 0, 4));
        o.camp.push(K.box(0.62, 0.36, 0.02, -0.64, 6.25, 0));
      },
      "mon.elephant5"(o, K) { // anneaux, sacs de sable sur la plate-forme, antenne-fanion
        for (const [x, z] of [[1.05, 0.55], [1.05, -0.55], [-1.05, 0.55], [-1.05, -0.55]]) o.steel.push(K.cyl(0.4, 0.4, 0.1, x, 0.3, z, 0, 0, 0, 8));
        for (const z of [0.7, -0.7]) o.hide.push(K.box(0.5, 0.22, 0.3, -1.15, 3.63, z));
        o.dark.push(K.cyl(0.02, 0.02, 1.5, -1.3, 4.3, 0.8, 0, 0, 0, 4));
        o.camp.push(K.box(0.4, 0.22, 0.02, -1.1, 4.92, 0.8));
      },
      "mon.camel"(o, K) { // sacoches, pompons de camp au cou, licol
        for (const z of [1, -1]) o.hide.push(K.box(0.4, 0.34, 0.1, -0.55, 1.85, z * 0.36));
        for (const y of [2.15, 2.35]) o.camp.push(K.ball(0.07, 1.1 - (y - 2.15) * 0.6, y, 0.14));
        o.dark.push(K.box(0.06, 0.26, 0.28, 1.6, 2.6, 0));
      },
      "mon.tachanka"(o, K) { // rayons des roues, palonnier, caisse de bandes
        for (const x of [-0.75, 0.55]) for (const z of [0.62, -0.62]) K.spokes(o.dark, 0.45, x, z, 0.1, 6);
        o.wood.push(K.box(0.08, 0.08, 1.2, 1.95, 0.85, 0));
        o.dark.push(K.box(0.4, 0.25, 0.3, -0.9, 1.35, 0.35));
      },
      "mon.moto"(o, K) { // phare, garde-boue, plaque
        o.bone.push(K.cyl(0.09, 0.09, 0.08, 0.98, 1.08, 0, 0, 0, PI / 2, 8));
        for (const x of [0.75, -0.75]) o.camp.push(K.box(0.5, 0.04, 0.16, x, 0.68, 0));
      },
    },
  };
  function plumeTop(o, K, x, y) { o.bone.push(K.cyl(0.015, 0.05, 0.4, x - 0.1, y + 0.1, 0, 0, 0, 0.7, 4)); }
})());
