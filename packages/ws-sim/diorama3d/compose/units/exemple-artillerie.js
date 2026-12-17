/* compose/units/exemple-artillerie.js — lane A, EXEMPLE du contrat pour la
   lane C (artillerie). `exemple: true` : remplacé sans erreur par
   compose/units/artillerie.js. Montre : portage K.legacy + ajout v4. */
DIO.units({
  family: "artillerie",
  exemple: true,
  types: {
    "art.cannon": {
      label: ["canon", "canons"], ids: ["3/aw/cannon/elevation", "3/ee/cannon/elevation", "3/ew/cannon/elevation"],
      model(o, K) {
        K.legacy("cannon")(o);
        /* ajout v4 : 2 servants, dont un au refouloir de 2 m */
        for (const z of [1.1, -1.1]) {
          o.dark.push(K.box(0.28, 0.62, 0.42, -1.4, 0.31, z));
          o.camp.push(K.box(0.34, 0.92, 0.54, -1.4, 1.08, z));
          o.skin.push(K.box(0.28, 0.3, 0.28, -1.4, 1.72, z));
        }
        o.wwood.push(K.cyl(0.03, 0.03, 2.0, -1.0, 1.2, 1.1, 0, 0, -1.2, 5));
      },
    },
  },
});
