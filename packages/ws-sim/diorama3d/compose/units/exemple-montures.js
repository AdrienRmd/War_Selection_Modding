/* compose/units/exemple-montures.js — lane A, EXEMPLE du contrat pour la
   lane B (montures). `exemple: true` : priorité basse, remplacé sans erreur
   dès que compose/units/montures.js déclare le même type (la lane B peut
   alors supprimer ce fichier). Montre : K.horse + K.man monté + variante. */
DIO.units({
  family: "montures",
  exemple: true,
  types: {
    "mon.hussar": {
      label: ["hussard ailé", "hussards ailés"], ids: ["3/ee/husaria"],
      glyph: "M3 12 L12 3 M3 3 Q1 7 3 11 M5 2 Q3 6 5 10",
      model(o, K) {
        K.horse(o, 1);
        K.man(o, 0.95, true);
        o.steel.push(K.box(0.4, 0.52, 0.6, 0, 1.84, 0), K.ball(0.2, 0, 2.72, 0));
        /* AILES : 2 arcs verticaux dans le dos + 12 plumes */
        for (const z of [0.22, -0.22]) {
          o.wwood.push(K.arc(0.7, 0.035, -0.45, 2.75, z, 0, 0, Math.PI * 0.55, 1));
          for (let k = 0; k < 6; k++) {
            const a = 0.35 + k * 0.4;
            o.bone.push(K.box(0.05, 0.26, 0.03, -0.45 - Math.cos(a) * 0.74, 2.75 + Math.sin(a) * 0.74, z, 0, 0, a));
          }
        }
        /* lance 5 m + flamme de camp, peau de léopard */
        o.wwood.push(K.cyl(0.04, 0.05, 5.0, 1.6, 2.05, 0.4, 0, 0, -Math.PI / 2 + 0.1, 5));
        o.camp.push(K.box(0.5, 0.25, 0.02, 3.5, 2.45, 0.4));
        o.hide.push(K.box(0.42, 0.5, 0.06, -0.05, 2.0, -0.32));
      },
    },
  },
});
